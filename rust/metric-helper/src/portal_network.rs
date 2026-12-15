//! Read-only evidence for evaluating a Portal DNS profile.
use crate::{discovery, state::canon_guid, win};
use serde_json::{Value, json};
use std::{io, mem::size_of, net::Ipv4Addr, ptr::null_mut};
use windows::{
    Win32::{
        Foundation::HANDLE,
        NetworkManagement::{
            IpHelper::{ConvertInterfaceGuidToLuid, ConvertInterfaceLuidToIndex},
            Ndis::NET_LUID_LH,
            WiFi::{
                WLAN_CONNECTION_ATTRIBUTES, WlanCloseHandle, WlanFreeMemory, WlanOpenHandle,
                WlanQueryInterface, wlan_interface_state_connected,
                wlan_intf_opcode_current_connection,
            },
        },
        System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RRF_RT_REG_SZ, RegGetValueW},
    },
    core::{GUID, PCWSTR, w},
};

struct WlanClient(HANDLE);

impl Drop for WlanClient {
    fn drop(&mut self) {
        unsafe { WlanCloseHandle(self.0, None) };
    }
}

fn check_wlan(code: u32) -> io::Result<()> {
    if code == 0 {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(code as i32))
    }
}

fn current_connection(guid: &GUID) -> io::Result<WLAN_CONNECTION_ATTRIBUTES> {
    let mut version = 0;
    let mut handle = HANDLE::default();
    check_wlan(unsafe { WlanOpenHandle(2, None, &mut version, &mut handle) })?;
    let client = WlanClient(handle);
    let mut bytes = 0;
    let mut data = null_mut();
    check_wlan(unsafe {
        WlanQueryInterface(
            client.0,
            guid,
            wlan_intf_opcode_current_connection,
            None,
            &mut bytes,
            &mut data,
            None,
        )
    })?;
    if data.is_null() {
        return Err(io::Error::other("Windows returned no connection data"));
    }
    // Windows owns the buffer. Copy only after validating its size, then release it.
    let attributes = (bytes as usize >= size_of::<WLAN_CONNECTION_ATTRIBUTES>())
        .then(|| unsafe { data.cast::<WLAN_CONNECTION_ATTRIBUTES>().read() });
    unsafe { WlanFreeMemory(data) };
    attributes
        .filter(|a| a.isState == wlan_interface_state_connected)
        .ok_or_else(|| io::Error::other("Wi-Fi connection could not be confirmed"))
}

fn dhcp_dns(interface: &str, ipv4: &str) -> io::Result<Vec<Ipv4Addr>> {
    let key: Vec<u16> =
        format!(r"SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\{{{interface}}}")
            .encode_utf16()
            .chain(Some(0))
            .collect();
    let read = |name, flags, data, size: &mut u32| unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(key.as_ptr()),
            name,
            flags,
            None,
            Some(data),
            Some(size),
        )
        .map_err(io::Error::other)
    };
    let read_number = |name| {
        let mut value = 0u32;
        let mut size = size_of::<u32>() as u32;
        read(
            name,
            RRF_RT_REG_DWORD,
            (&mut value as *mut u32).cast(),
            &mut size,
        )?;
        Ok::<_, io::Error>(value)
    };
    let read_text = |name| {
        let mut buffer = [0u16; 256];
        let mut size = size_of::<[u16; 256]>() as u32;
        read(name, RRF_RT_REG_SZ, buffer.as_mut_ptr().cast(), &mut size)?;
        let end = buffer
            .iter()
            .position(|ch| *ch == 0)
            .unwrap_or(buffer.len());
        String::from_utf16(&buffer[..end]).map_err(io::Error::other)
    };
    let expiry = read_number(w!("LeaseTerminatesTime"))?;
    if read_number(w!("EnableDHCP"))? != 1
        || u64::from(expiry) <= crate::now()
        || read_text(w!("DhcpIPAddress"))? != ipv4
    {
        return Err(io::Error::other("no current DHCP lease for selected IPv4"));
    }
    read_text(w!("DhcpNameServer"))?
        .split(|ch: char| ch.is_ascii_whitespace() || ch == ',')
        .filter(|part| !part.is_empty())
        .map(|part| part.parse().map_err(io::Error::other))
        .collect()
}

pub fn inspect(interface: &str, dns: &str) -> io::Result<Value> {
    let interface =
        canon_guid(interface).ok_or_else(|| io::Error::other("invalid interface GUID"))?;
    let dns: Ipv4Addr = dns.parse().map_err(io::Error::other)?;
    let guid = GUID::from_u128(
        u128::from_str_radix(&interface.replace('-', ""), 16).map_err(io::Error::other)?,
    );
    let mut luid = NET_LUID_LH::default();
    let mut index = 0;
    unsafe {
        ConvertInterfaceGuidToLuid(&guid, &mut luid).map_err(io::Error::other)?;
        ConvertInterfaceLuidToIndex(&luid, &mut index).map_err(io::Error::other)?;
    }
    let before = current_connection(&guid)?.wlanAssociationAttributes;
    let adapter = discovery::list_interfaces()?
        .into_iter()
        .find(|item| {
            item.is_physical
                && item.status == "connected"
                && canon_guid(&item.id).as_deref() == Some(interface.as_str())
        })
        .ok_or_else(|| io::Error::other("selected Wi-Fi adapter is not connected"))?;
    let (route_index, source) = win::best_ipv4_route(dns)?;
    let dhcp_servers = adapter
        .ipv4
        .as_deref()
        .and_then(|ip| dhcp_dns(&interface, ip).ok());
    let after = current_connection(&guid)?.wlanAssociationAttributes;
    let length = before.dot11Ssid.uSSIDLength as usize;
    let ssid_bytes = before
        .dot11Ssid
        .ucSSID
        .get(..length)
        .filter(|bytes| !bytes.is_empty())
        .ok_or_else(|| io::Error::other("invalid SSID from Windows"))?;
    if after.dot11Ssid.uSSIDLength as usize != length
        || after.dot11Ssid.ucSSID.get(..length) != Some(ssid_bytes)
        || before.dot11Bssid != after.dot11Bssid
    {
        return Err(io::Error::other("Wi-Fi changed during observation"));
    }
    let access_point = after
        .dot11Bssid
        .map(|octet| format!("{octet:02x}"))
        .join(":");
    Ok(json!({
        "interfaceId": interface,
        "ssid": std::str::from_utf8(ssid_bytes).map_err(io::Error::other)?,
        "accessPoint": access_point,
        "dhcpDnsServers": dhcp_servers,
        // GetAdaptersAddresses reports effective DNS separately from the lease.
        "effectiveDnsServers": adapter.dns,
        "dnsRouteVerified": index != 0 && index == route_index && source.is_some()
            && adapter.ipv4.as_deref().and_then(|ip| ip.parse().ok()) == source,
    }))
}
