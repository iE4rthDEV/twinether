use super::{OPER_DOWN, OPER_UP, interface_status, interface_type, is_physical_interface};
use windows::Win32::NetworkManagement::{
    IpHelper::{IF_TYPE_ETHERNET_CSMACD, IF_TYPE_IEEE80211},
    Ndis::IfOperStatusUnknown,
};

#[test]
fn adapter_type_comes_from_windows_if_type() {
    assert_eq!(interface_type(IF_TYPE_IEEE80211), "wifi");
    assert_eq!(interface_type(IF_TYPE_ETHERNET_CSMACD), "ethernet");
    assert_eq!(interface_type(0), "other");
}

#[test]
fn admin_down_is_distinct_from_disconnection() {
    assert_eq!(interface_status(false, OPER_UP), "connected");
    assert_eq!(interface_status(true, OPER_DOWN), "disabled");
    assert_eq!(interface_status(false, OPER_DOWN), "disconnected");
    assert_eq!(interface_status(false, IfOperStatusUnknown), "unknown");
}

#[test]
fn filter_rows_are_not_physical_adapters() {
    assert!(is_physical_interface(0b0101));
    assert!(!is_physical_interface(0b0011));
    assert!(!is_physical_interface(0b0010));
    assert!(!is_physical_interface(0));
}
