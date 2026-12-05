use std::{
    ffi::c_void,
    io,
    net::Ipv4Addr,
    ptr,
    sync::atomic::{AtomicU64, Ordering},
};
use windows::Win32::{
    Foundation::{BOOLEAN, HANDLE},
    NetworkManagement::IpHelper::{
        CancelMibChangeNotify2, GetBestRoute2, MIB_IPFORWARD_ROW2, MIB_NOTIFICATION_TYPE,
        MIB_UNICASTIPADDRESS_ROW, NotifyRouteChange2, NotifyUnicastIpAddressChange,
    },
    Networking::WinSock::{AF_INET, SOCKADDR_IN, SOCKADDR_INET},
};

static EPOCH: AtomicU64 = AtomicU64::new(0);
pub fn epoch() -> u64 {
    EPOCH.load(Ordering::SeqCst)
}
unsafe extern "system" fn route_changed(
    _: *const c_void,
    _: *const MIB_IPFORWARD_ROW2,
    _: MIB_NOTIFICATION_TYPE,
) {
    EPOCH.fetch_add(1, Ordering::SeqCst);
}
unsafe extern "system" fn address_changed(
    _: *const c_void,
    _: *const MIB_UNICASTIPADDRESS_ROW,
    _: MIB_NOTIFICATION_TYPE,
) {
    EPOCH.fetch_add(1, Ordering::SeqCst);
}

pub struct Watcher {
    route: HANDLE,
    address: HANDLE,
}
impl Watcher {
    pub fn new() -> io::Result<Self> {
        let mut route = HANDLE::default();
        let mut address = HANDLE::default();
        // Callbacks touch only a process-lifetime atomic. They never dereference
        // caller context/Windows rows, take locks, or cancel their own notification.
        unsafe {
            NotifyRouteChange2(
                AF_INET,
                Some(route_changed),
                ptr::null(),
                BOOLEAN(0),
                &mut route,
            )
        }
        .map_err(io::Error::other)?;
        if let Err(error) = unsafe {
            NotifyUnicastIpAddressChange(
                AF_INET,
                Some(address_changed),
                None,
                BOOLEAN(0),
                &mut address,
            )
        } {
            let _ = unsafe { CancelMibChangeNotify2(route) };
            return Err(io::Error::other(error));
        }
        Ok(Self { route, address })
    }
}
impl Drop for Watcher {
    fn drop(&mut self) {
        // Drop runs on the worker, never inside either callback (avoids deadlock).
        unsafe {
            let _ = CancelMibChangeNotify2(self.route);
            let _ = CancelMibChangeNotify2(self.address);
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Selection {
    pub index: u32,
    pub source: Ipv4Addr,
    next_hop: Ipv4Addr,
    prefix: Ipv4Addr,
    prefix_length: u8,
    metric: u32,
}
fn ip(address: SOCKADDR_INET) -> io::Result<Ipv4Addr> {
    // The family tag is checked before reading the IPv4 arm of this Win32 union.
    unsafe {
        if address.si_family != AF_INET {
            return Err(io::Error::other("Route is not IPv4"));
        }
        Ok(Ipv4Addr::from(
            address.Ipv4.sin_addr.S_un.S_addr.to_ne_bytes(),
        ))
    }
}
pub fn select(endpoint: Ipv4Addr) -> io::Result<Selection> {
    select_route(None, 0, endpoint)
}

pub fn select_from(source: Ipv4Addr, index: u32, endpoint: Ipv4Addr) -> io::Result<Selection> {
    if index == 0 || source.is_unspecified() {
        return Err(io::Error::other(
            "A concrete source and interface are required",
        ));
    }
    select_route(Some(source), index, endpoint)
}

fn select_route(
    source_ip: Option<Ipv4Addr>,
    index: u32,
    endpoint: Ipv4Addr,
) -> io::Result<Selection> {
    let mut address = SOCKADDR_IN::default();
    address.sin_family = AF_INET;
    address.sin_addr.S_un.S_addr = u32::from_ne_bytes(endpoint.octets());
    let mut route = MIB_IPFORWARD_ROW2::default();
    let mut source = SOCKADDR_INET::default();
    let source_address = source_ip.map(|ip| {
        let mut address = SOCKADDR_IN::default();
        address.sin_family = AF_INET;
        address.sin_addr.S_un.S_addr = u32::from_ne_bytes(ip.octets());
        SOCKADDR_INET { Ipv4: address }
    });
    unsafe {
        GetBestRoute2(
            None,
            index,
            source_address.as_ref().map(|address| address as *const _),
            &SOCKADDR_INET { Ipv4: address },
            0,
            &mut route,
            &mut source,
        )
    }
    .map_err(io::Error::other)?;
    Ok(Selection {
        index: route.InterfaceIndex,
        source: ip(source)?,
        next_hop: ip(route.NextHop)?,
        prefix: ip(route.DestinationPrefix.Prefix)?,
        prefix_length: route.DestinationPrefix.PrefixLength,
        metric: route.Metric,
    })
}

// Snapshot comparison alone misses A -> B -> A route changes. The notification
// epoch also invalidates such probes, even if the ending snapshot looks equal.
pub fn unchanged(
    before: &Selection,
    after: &Selection,
    epoch_before: u64,
    epoch_after: u64,
) -> bool {
    before == after && epoch_before == epoch_after
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample(index: u32) -> Selection {
        Selection {
            index,
            source: Ipv4Addr::new(192, 0, 2, 2),
            next_hop: Ipv4Addr::new(192, 0, 2, 1),
            prefix: Ipv4Addr::UNSPECIFIED,
            prefix_length: 0,
            metric: 1,
        }
    }
    #[test]
    fn changed_route_or_notification_invalidates_an_otherwise_successful_probe() {
        let before = sample(7);
        assert!(unchanged(&before, &before, 1, 1));
        assert!(!unchanged(&before, &sample(8), 1, 1));
        assert!(!unchanged(&before, &before, 1, 3));
        let mut changed = before.clone();
        changed.source = Ipv4Addr::new(192, 0, 2, 3);
        assert!(!unchanged(&before, &changed, 1, 1));
    }
    #[test]
    fn windows_route_watcher_can_register_and_release_without_admin() {
        drop(Watcher::new().unwrap());
    }
}
