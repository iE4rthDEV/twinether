use crate::discovery;
use serde::Serialize;
use std::{
    collections::hash_map::RandomState,
    hash::{BuildHasher, Hasher},
    io,
    net::{Ipv4Addr, SocketAddrV4, UdpSocket},
    time::{Duration, Instant},
};
use time::OffsetDateTime;

const TIMEOUT: Duration = Duration::from_millis(750);
const NAME: &[u8] = b"\x07example\x03com\x00";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsHealth {
    interface_id: String,
    source_ip: Option<String>,
    server: Option<String>,
    probe_name: &'static str,
    status: &'static str,
    latency_ms: Option<u32>,
    checked_at: i64,
    response_code: Option<u8>,
}

pub fn probe_interface(id: &str) -> io::Result<DnsHealth> {
    let adapter = discovery::list_interfaces()?
        .into_iter()
        .find(|adapter| adapter.id.eq_ignore_ascii_case(id))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "Interface not found"))?;
    let source = adapter
        .ipv4
        .as_deref()
        .and_then(|ip| ip.parse::<Ipv4Addr>().ok());
    // Probe the first configured IPv4 resolver, not the OS/default resolver.
    let server = adapter
        .dns
        .iter()
        .find_map(|ip| ip.parse::<Ipv4Addr>().ok());
    let mut health = DnsHealth {
        interface_id: adapter.id,
        source_ip: adapter.ipv4,
        server: server.map(|ip| ip.to_string()),
        probe_name: "example.com",
        status: "error",
        latency_ms: None,
        checked_at: 0,
        response_code: None,
    };
    if adapter.status == "unknown" {
        health.status = "unknown";
    } else if adapter.status != "connected" {
        health.status = "disconnected";
    } else if source.is_none() {
        health.status = "no_ipv4";
    } else if adapter.dns.is_empty() {
        health.status = "no_dns";
    } else if server.is_none() {
        health.status = "unsupported";
    } else {
        let started = Instant::now();
        match query(source.unwrap(), SocketAddrV4::new(server.unwrap(), 53)) {
            Ok((code, has_answer, truncated)) => {
                health.response_code = Some(code);
                health.status = if truncated {
                    "truncated"
                } else if code == 0 && has_answer {
                    "reachable"
                } else {
                    "resolution_failed"
                };
                health.latency_ms = Some(started.elapsed().as_millis() as u32);
            }
            Err(error) => {
                health.status = match error.kind() {
                    io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => "no_reply",
                    _ => "error",
                };
            }
        }
    }
    health.checked_at = (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64;
    Ok(health)
}

fn query(source: Ipv4Addr, server: SocketAddrV4) -> io::Result<(u8, bool, bool)> {
    let id = RandomState::new().build_hasher().finish() as u16;
    let query = question(id);
    let socket = UdpSocket::bind((source, 0))?;
    socket.set_write_timeout(Some(TIMEOUT))?;
    // connect filters incoming datagrams to this exact DNS server and port.
    socket.connect(server)?;
    socket.send(&query)?;
    let deadline = Instant::now() + TIMEOUT;
    let mut buffer = [0u8; 4096];
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(io::ErrorKind::TimedOut.into());
        }
        socket.set_read_timeout(Some(remaining))?;
        let bytes = socket.recv(&mut buffer)?;
        if let Some(response) = response(&buffer[..bytes], id) {
            return Ok(response);
        }
        // Ignore unrelated/malformed replies without extending the deadline.
    }
}

fn question(id: u16) -> Vec<u8> {
    let mut packet = Vec::from(id.to_be_bytes());
    packet.extend_from_slice(&[0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0]);
    packet.extend_from_slice(NAME);
    packet.extend_from_slice(&[0, 1, 0, 1]); // A, IN
    packet
}

fn word(packet: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(packet.get(at..at + 2)?.try_into().ok()?))
}

// DNS compression may jump backwards. Limit hops and name length so malformed
// packets cannot loop or allocate without a bound.
fn name(packet: &[u8], start: usize) -> Option<(Vec<u8>, usize)> {
    let mut at = start;
    let mut end = None;
    let mut result = Vec::new();
    for _ in 0..128 {
        let length = *packet.get(at)?;
        if length & 0xc0 == 0xc0 {
            let next = word(packet, at)? & 0x3fff;
            end.get_or_insert(at + 2);
            at = next as usize;
        } else if length == 0 {
            return Some((result, end.unwrap_or(at + 1)));
        } else {
            if length > 63 {
                return None;
            }
            at += 1;
            result.extend(
                packet
                    .get(at..at + length as usize)?
                    .iter()
                    .map(u8::to_ascii_lowercase),
            );
            result.push(b'.');
            if result.len() > 254 {
                return None;
            }
            at += length as usize;
        }
    }
    None
}

fn response(packet: &[u8], id: u16) -> Option<(u8, bool, bool)> {
    if packet.len() < 12 || word(packet, 0)? != id {
        return None;
    }
    let flags = word(packet, 2)?;
    // QR=response, standard opcode; exactly our one question.
    if flags & 0xf800 != 0x8000 || word(packet, 4)? != 1 {
        return None;
    }
    let (qname, mut at) = name(packet, 12)?;
    if qname != b"example.com." || word(packet, at)? != 1 || word(packet, at + 2)? != 1 {
        return None;
    }
    at += 4;
    if flags & 0x0200 != 0 {
        // A valid but truncated reply is neither a successful lookup nor silence.
        return Some(((flags & 0x000f) as u8, false, true));
    }
    let answers = word(packet, 6)? as usize;
    let records = answers + word(packet, 8)? as usize + word(packet, 10)? as usize;
    if records > 256 {
        return None;
    }
    let mut has_answer = false;
    for index in 0..records {
        let (_, next) = name(packet, at)?;
        at = next;
        let kind = word(packet, at)?;
        let class = word(packet, at + 2)?;
        let length = word(packet, at + 8)? as usize;
        at += 10;
        packet.get(at..at + length)?;
        if index < answers && kind == 1 && class == 1 && length == 4 {
            has_answer = true;
        }
        at += length;
    }
    Some(((flags & 0x000f) as u8, has_answer, false))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer() -> Vec<u8> {
        let mut packet = question(123);
        packet[2] = 0x81;
        packet[3] = 0x80;
        packet[7] = 1;
        packet.extend_from_slice(&[0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 1]);
        packet
    }

    #[test]
    fn validates_transaction_question_and_full_answer() {
        let packet = answer();
        assert_eq!(response(&packet, 123), Some((0, true, false)));
        assert_eq!(response(&packet, 124), None);
        for length in 0..packet.len() {
            assert_eq!(response(&packet[..length], 123), None);
        }
        let mut wrong = packet.clone();
        wrong[13] = b'x';
        assert_eq!(response(&wrong, 123), None);
        wrong = packet;
        wrong[2] |= 2; // TC
        assert_eq!(response(&wrong, 123), Some((0, false, true)));
    }

    #[test]
    fn reports_dns_errors_without_claiming_success_and_bounds_compression_loops() {
        let mut packet = question(123);
        packet[2] = 0x81;
        packet[3] = 0x83; // NXDOMAIN
        for code in [2, 3, 5] {
            packet[3] = 0x80 | code;
            assert_eq!(response(&packet, 123), Some((code, false, false)));
        }
        assert_eq!(name(&[0xc0, 0], 0), None);
        assert_eq!(name(&[0xc0, 0xff], 0), None);
    }

    #[test]
    fn silent_dns_server_times_out_instead_of_returning_healthy() {
        let server = UdpSocket::bind("127.0.0.1:0").unwrap();
        let target = match server.local_addr().unwrap() {
            std::net::SocketAddr::V4(v4) => v4,
            _ => unreachable!(),
        };
        let error = query(Ipv4Addr::LOCALHOST, target).unwrap_err();
        assert!(matches!(
            error.kind(),
            io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
        ));
    }

    #[test]
    fn udp_probe_uses_bound_source_and_ignores_wrong_transaction() {
        let server = UdpSocket::bind("127.0.0.1:0").unwrap();
        server
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        let target = match server.local_addr().unwrap() {
            std::net::SocketAddr::V4(v4) => v4,
            _ => unreachable!(),
        };
        let responder = std::thread::spawn(move || {
            let mut request = [0u8; 512];
            let (_, peer) = server.recv_from(&mut request).unwrap();
            assert_eq!(peer.ip(), Ipv4Addr::LOCALHOST);
            let id = word(&request, 0).unwrap();
            let mut packet = answer();
            packet[..2].copy_from_slice(&id.wrapping_add(1).to_be_bytes());
            server.send_to(&packet, peer).unwrap();
            packet[..2].copy_from_slice(&id.to_be_bytes());
            server.send_to(&packet, peer).unwrap();
        });
        assert_eq!(
            query(Ipv4Addr::LOCALHOST, target).unwrap(),
            (0, true, false)
        );
        responder.join().unwrap();
    }
}
