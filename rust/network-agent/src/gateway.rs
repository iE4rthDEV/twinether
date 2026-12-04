use crate::discovery;
use serde::Serialize;
use std::{io, mem::size_of, net::Ipv4Addr};
use time::OffsetDateTime;
use windows::Win32::{
    Foundation::HANDLE,
    NetworkManagement::IpHelper::{
        ICMP_ECHO_REPLY, IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho2Ex,
    },
};

const TIMEOUT_MS: u32 = 750;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GatewayHealth {
    interface_id: String,
    source_ip: Option<String>,
    gateway: Option<String>,
    status: &'static str,
    latency_ms: Option<u32>,
    checked_at: i64,
    error_code: Option<u32>,
}

struct IcmpHandle(HANDLE);
impl Drop for IcmpHandle {
    fn drop(&mut self) {
        // This handle was created by IcmpCreateFile and belongs to this scope.
        let _ = unsafe { IcmpCloseHandle(self.0) };
    }
}

fn target(
    status: &str,
    source: Option<&str>,
    gateway: Option<&str>,
) -> Result<(Ipv4Addr, Ipv4Addr), &'static str> {
    if status == "unknown" {
        return Err("unknown");
    }
    if status != "connected" {
        return Err("disconnected");
    }
    let source = source.ok_or("no_ipv4")?.parse().map_err(|_| "no_ipv4")?;
    let gateway = gateway
        .ok_or("no_gateway")?
        .parse()
        .map_err(|_| "unsupported")?;
    Ok((source, gateway))
}

// A timeout is evidence of no echo reply, not evidence that the Internet is down.
fn outcome(code: u32) -> &'static str {
    match code {
        0 => "reachable",
        11010 => "no_reply", // IP_REQ_TIMED_OUT
        11002..=11005 => "unreachable",
        _ => "error",
    }
}

pub fn probe_interface(id: &str) -> io::Result<GatewayHealth> {
    let adapter = discovery::list_interfaces()?
        .into_iter()
        .find(|adapter| adapter.id.eq_ignore_ascii_case(id))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "Interface not found"))?;
    let mut health = GatewayHealth {
        interface_id: adapter.id,
        source_ip: adapter.ipv4,
        gateway: adapter.gateway,
        status: "error",
        latency_ms: None,
        checked_at: 0,
        error_code: None,
    };
    match target(
        adapter.status,
        health.source_ip.as_deref(),
        health.gateway.as_deref(),
    ) {
        Err(status) => health.status = status,
        Ok((source, destination)) => {
            let (code, latency) = echo(source, destination)?;
            health.status = outcome(code);
            health.latency_ms = latency;
            health.error_code = (code != 0).then_some(code);
        }
    }
    health.checked_at = (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64;
    Ok(health)
}

fn echo(source: Ipv4Addr, destination: Ipv4Addr) -> io::Result<(u32, Option<u32>)> {
    // RAII closes the Windows handle even if this function returns early.
    let handle = IcmpHandle(unsafe { IcmpCreateFile() }.map_err(io::Error::other)?);
    let data = b"TwinEther";
    // u64 gives the native reply struct its required alignment on our x64 target.
    // Extra space covers reply data, ICMP error bytes and IO_STATUS_BLOCK.
    let bytes = size_of::<ICMP_ECHO_REPLY>() + data.len() + 8 + 32;
    let mut reply = vec![0u64; bytes.div_ceil(size_of::<u64>())];
    let source = u32::from_ne_bytes(source.octets());
    let destination = u32::from_ne_bytes(destination.octets());
    // Synchronous call: no event or callback. Both buffers remain alive until it
    // returns; Windows may write only within the supplied reply allocation.
    let replies = unsafe {
        IcmpSendEcho2Ex(
            handle.0,
            HANDLE::default(),
            None,
            None,
            source,
            destination,
            data.as_ptr().cast(),
            data.len() as u16,
            None,
            reply.as_mut_ptr().cast(),
            (reply.len() * size_of::<u64>()) as u32,
            TIMEOUT_MS,
        )
    };
    if replies == 0 {
        let code = io::Error::last_os_error().raw_os_error().unwrap_or(11050) as u32;
        // A failed API call must never turn into a successful zero-ms ping.
        return Ok((if code == 0 { 11050 } else { code }, None));
    }
    // The call returned at least one reply; read the first aligned native header.
    let first = unsafe { &*reply.as_ptr().cast::<ICMP_ECHO_REPLY>() };
    if first.Status == 0 && first.Address != destination {
        return Ok((11050, None));
    }
    Ok((
        first.Status,
        (first.Status == 0).then_some(first.RoundTripTime),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn does_not_probe_disconnected_or_unconfigured_interfaces() {
        assert_eq!(
            target("disconnected", Some("192.0.2.2"), Some("192.0.2.1")),
            Err("disconnected")
        );
        assert_eq!(target("connected", None, Some("192.0.2.1")), Err("no_ipv4"));
        assert_eq!(
            target("connected", Some("192.0.2.2"), None),
            Err("no_gateway")
        );
        assert_eq!(
            target("connected", Some("192.0.2.2"), Some("fe80::1")),
            Err("unsupported")
        );
    }

    #[test]
    fn distinguishes_missing_echo_from_unreachable_and_local_failure() {
        assert_eq!(outcome(0), "reachable");
        assert_eq!(outcome(11010), "no_reply");
        assert_eq!(outcome(11003), "unreachable");
        assert_eq!(outcome(5), "error");
    }
}
