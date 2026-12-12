use serde::Serialize;
use std::{
    collections::HashMap,
    io,
    mem::{MaybeUninit, size_of},
    net::{Ipv4Addr, Ipv6Addr},
    ptr::{addr_of, null_mut},
    slice,
};
use windows::Win32::{
    Foundation::{ERROR_BUFFER_OVERFLOW, ERROR_NO_DATA},
    NetworkManagement::{
        IpHelper::{
            GAA_FLAG_INCLUDE_ALL_INTERFACES, GAA_FLAG_INCLUDE_GATEWAYS, GetAdaptersAddresses,
            GetIfTable2, IF_TYPE_ETHERNET_CSMACD, IF_TYPE_IEEE80211, IP_ADAPTER_ADDRESSES_LH,
            MIB_IF_ROW2, MIB_IF_TABLE2,
        },
        Ndis::{
            IF_OPER_STATUS, IfOperStatusDormant as OPER_DORMANT, IfOperStatusDown as OPER_DOWN,
            IfOperStatusLowerLayerDown as OPER_LOWER_LAYER_DOWN,
            IfOperStatusNotPresent as OPER_NOT_PRESENT, IfOperStatusUp as OPER_UP,
            NET_IF_ADMIN_STATUS_DOWN,
        },
    },
    Networking::WinSock::{
        AF_INET, AF_INET6, AF_UNSPEC, SOCKADDR_IN, SOCKADDR_IN6, SOCKET_ADDRESS,
    },
};

// windows 0.52 declares a return value here, but the Win32 API returns void.
#[link(name = "iphlpapi")]
unsafe extern "system" {
    fn FreeMibTable(memory: *const core::ffi::c_void);
}

#[derive(Serialize)]
pub struct NetworkInterface {
    pub id: String,
    name: String,
    description: String,
    #[serde(rename = "type")]
    kind: &'static str,
    #[serde(rename = "isPhysical")]
    pub is_physical: bool,
    pub status: &'static str,
    pub ipv4: Option<String>,
    pub gateway: Option<String>,
    pub dns: Vec<String>,
}

#[derive(Default)]
struct Addresses {
    ipv4: Option<String>,
    gateway: Option<String>,
    dns: Vec<String>,
}

struct InterfaceTable(*mut MIB_IF_TABLE2);

impl Drop for InterfaceTable {
    fn drop(&mut self) {
        // Windows owns this allocation and requires FreeMibTable.
        unsafe { FreeMibTable(self.0.cast()) };
    }
}

fn with_interface_rows<T>(read: impl FnOnce(&[MIB_IF_ROW2]) -> T) -> io::Result<T> {
    let mut table = null_mut();
    // Windows allocates the table and returns ownership on success.
    unsafe { GetIfTable2(&mut table) }.map_err(io::Error::other)?;
    let table = InterfaceTable(table);
    // Table is an inline variable-length array. The bindings declare its first row.
    let rows: &[MIB_IF_ROW2] = unsafe {
        slice::from_raw_parts(
            addr_of!((*table.0).Table).cast(),
            (*table.0).NumEntries as usize,
        )
    };
    Ok(read(rows))
}

fn interface_id(row: &MIB_IF_ROW2) -> String {
    format!("{:?}", row.InterfaceGuid).to_ascii_lowercase()
}

pub fn list_interfaces() -> io::Result<Vec<NetworkInterface>> {
    let mut addresses = read_addresses()?;
    let mut interfaces: Vec<_> = with_interface_rows(|rows| {
        rows.iter()
            .map(|row| {
                // LUID is only used to join these two live snapshots. Persist InterfaceGuid.
                let addresses = addresses
                    .remove(&unsafe { row.InterfaceLuid.Value })
                    .unwrap_or_default();
                NetworkInterface {
                    id: interface_id(row),
                    name: utf16(&row.Alias),
                    description: utf16(&row.Description),
                    kind: interface_type(row.Type),
                    is_physical: is_physical_interface(row.InterfaceAndOperStatusFlags._bitfield),
                    status: interface_status(
                        row.AdminStatus == NET_IF_ADMIN_STATUS_DOWN,
                        row.OperStatus,
                    ),
                    ipv4: addresses.ipv4,
                    gateway: addresses.gateway,
                    dns: addresses.dns,
                }
            })
            .collect()
    })?;
    interfaces.sort_by(|left, right| left.name.cmp(&right.name).then(left.id.cmp(&right.id)));
    Ok(interfaces)
}

pub fn read_counters() -> io::Result<HashMap<String, (u64, u64)>> {
    with_interface_rows(|rows| {
        rows.iter()
            .filter(|row| row.AdminStatus != NET_IF_ADMIN_STATUS_DOWN && row.OperStatus == OPER_UP)
            .map(|row| (interface_id(row), (row.InOctets, row.OutOctets)))
            .collect()
    })
}

fn read_addresses() -> io::Result<HashMap<u64, Addresses>> {
    let mut size = 15 * 1024;
    for _ in 0..3 {
        // Allocate whole elements for alignment, even though Windows counts bytes.
        let mut buffer = vec![
            MaybeUninit::<IP_ADAPTER_ADDRESSES_LH>::uninit();
            (size as usize).div_ceil(size_of::<IP_ADAPTER_ADDRESSES_LH>())
        ];
        let first = buffer.as_mut_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
        let result = unsafe {
            GetAdaptersAddresses(
                AF_UNSPEC.0 as u32,
                GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_INCLUDE_ALL_INTERFACES,
                None,
                Some(first),
                &mut size,
            )
        };
        if result == ERROR_BUFFER_OVERFLOW.0 {
            continue;
        }
        if result == ERROR_NO_DATA.0 {
            return Ok(HashMap::new());
        }
        if result != 0 {
            return Err(io::Error::from_raw_os_error(result as i32));
        }

        let mut result = HashMap::new();
        let mut next = first;
        // Windows guarantees these nodes and their links are valid in the live buffer.
        // We copy each address into an owned String before dropping the buffer.
        unsafe {
            while let Some(node) = next.as_ref() {
                let mut addresses = Addresses::default();
                let mut unicast = node.FirstUnicastAddress;
                while let Some(entry) = unicast.as_ref() {
                    if let Some((true, ip)) = socket_ip(entry.Address) {
                        addresses.ipv4 = Some(ip);
                        break;
                    }
                    unicast = entry.Next;
                }
                let mut gateway = node.FirstGatewayAddress;
                while let Some(entry) = gateway.as_ref() {
                    if let Some((ipv4, ip)) = socket_ip(entry.Address) {
                        if ipv4 || addresses.gateway.is_none() {
                            addresses.gateway = Some(ip);
                        }
                        if ipv4 {
                            break;
                        }
                    }
                    gateway = entry.Next;
                }
                let mut dns = node.FirstDnsServerAddress;
                while let Some(entry) = dns.as_ref() {
                    if let Some((_, ip)) = socket_ip(entry.Address)
                        && !addresses.dns.contains(&ip)
                    {
                        addresses.dns.push(ip);
                    }
                    dns = entry.Next;
                }
                result.insert(node.Luid.Value, addresses);
                next = node.Next;
            }
        }
        return Ok(result);
    }
    Err(io::Error::from_raw_os_error(ERROR_BUFFER_OVERFLOW.0 as i32))
}

unsafe fn socket_ip(address: SOCKET_ADDRESS) -> Option<(bool, String)> {
    let length = usize::try_from(address.iSockaddrLength).ok()?;
    if address.lpSockaddr.is_null() || length < size_of::<u16>() {
        return None;
    }
    // The caller obtained the pointer from Windows and still owns the address buffer.
    unsafe {
        match *address.lpSockaddr.cast::<u16>() {
            family if family == AF_INET.0 && length >= size_of::<SOCKADDR_IN>() => {
                let address = &*address.lpSockaddr.cast::<SOCKADDR_IN>();
                Some((
                    true,
                    Ipv4Addr::from(address.sin_addr.S_un.S_addr.to_ne_bytes()).to_string(),
                ))
            }
            family if family == AF_INET6.0 && length >= size_of::<SOCKADDR_IN6>() => {
                let address = &*address.lpSockaddr.cast::<SOCKADDR_IN6>();
                let ip = Ipv6Addr::from(address.sin6_addr.u.Byte);
                let scope = address.Anonymous.sin6_scope_id;
                let text = if scope == 0 {
                    ip.to_string()
                } else {
                    format!("{ip}%{scope}")
                };
                Some((false, text))
            }
            _ => None,
        }
    }
}

fn utf16(value: &[u16]) -> String {
    String::from_utf16_lossy(value.split(|unit| *unit == 0).next().unwrap_or_default())
}

fn is_physical_interface(flags: u8) -> bool {
    // MIB_IF_ROW2 declares HardwareInterface and FilterInterface as its first two bits.
    const HARDWARE_INTERFACE: u8 = 1 << 0;
    const FILTER_INTERFACE: u8 = 1 << 1;
    flags & (HARDWARE_INTERFACE | FILTER_INTERFACE) == HARDWARE_INTERFACE
}

fn interface_type(kind: u32) -> &'static str {
    match kind {
        IF_TYPE_IEEE80211 => "wifi",
        IF_TYPE_ETHERNET_CSMACD => "ethernet",
        _ => "other",
    }
}

fn interface_status(admin_down: bool, status: IF_OPER_STATUS) -> &'static str {
    if admin_down {
        return "disabled";
    }
    match status {
        OPER_UP => "connected",
        OPER_DOWN | OPER_DORMANT | OPER_LOWER_LAYER_DOWN | OPER_NOT_PRESENT => "disconnected",
        _ => "unknown",
    }
}

#[cfg(test)]
#[path = "discovery_tests.rs"]
mod tests;
