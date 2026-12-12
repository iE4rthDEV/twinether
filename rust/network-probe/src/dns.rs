use crate::binding;
use std::{
    collections::{HashSet, hash_map::RandomState},
    hash::{BuildHasher, Hasher},
    io,
    net::{Ipv4Addr, SocketAddrV4},
    time::{Duration, Instant},
};

const TIMEOUT: Duration = Duration::from_millis(750);

#[derive(Debug, PartialEq, Eq)]
pub struct Answer {
    pub code: u8,
    pub truncated: bool,
    pub addresses: Vec<Ipv4Addr>,
}

pub fn query(
    source: Ipv4Addr,
    index: u32,
    server: SocketAddrV4,
    hostname: &str,
    current: impl Fn() -> bool,
) -> io::Result<Answer> {
    if !current() {
        return Err(io::ErrorKind::ConnectionAborted.into());
    }
    let id = RandomState::new().build_hasher().finish() as u16;
    let request = question(id, hostname)?;
    let socket = binding::udp_socket(source, index)?;
    socket.set_write_timeout(Some(TIMEOUT))?;
    socket.connect(server).map_err(crate::failure::transport)?;
    if binding::route_index(Some(source), index, *server.ip())? != index {
        return Err(io::Error::other(
            "DNS route did not retain the selected interface",
        ));
    }
    socket.send(&request).map_err(crate::failure::transport)?;
    let deadline = Instant::now() + TIMEOUT;
    let mut buffer = [0u8; 4096];
    loop {
        if !current() {
            return Err(io::ErrorKind::ConnectionAborted.into());
        }
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(crate::failure::remote(io::ErrorKind::TimedOut.into()));
        }
        socket.set_read_timeout(Some(remaining))?;
        let bytes = socket
            .recv(&mut buffer)
            .map_err(crate::failure::transport)?;
        if let Some(answer) = response(&buffer[..bytes], id, hostname) {
            return Ok(answer);
        }
    }
}

fn question(id: u16, hostname: &str) -> io::Result<Vec<u8>> {
    let mut packet = Vec::from(id.to_be_bytes());
    packet.extend_from_slice(&[0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0]);
    let hostname = hostname.trim_end_matches('.');
    if hostname.is_empty() || hostname.len() > 253 || !hostname.is_ascii() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    for label in hostname.split('.') {
        if label.is_empty() || label.len() > 63 {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        packet.push(label.len() as u8);
        packet.extend_from_slice(label.as_bytes());
    }
    packet.extend_from_slice(&[0, 0, 1, 0, 1]);
    Ok(packet)
}

fn word(packet: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(packet.get(at..at + 2)?.try_into().ok()?))
}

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

fn response(packet: &[u8], id: u16, hostname: &str) -> Option<Answer> {
    if packet.len() < 12 || word(packet, 0)? != id {
        return None;
    }
    let flags = word(packet, 2)?;
    if flags & 0xf800 != 0x8000 || word(packet, 4)? != 1 {
        return None;
    }
    let (question_name, mut at) = name(packet, 12)?;
    let expected = format!("{}.", hostname.trim_end_matches('.').to_ascii_lowercase()).into_bytes();
    if question_name != expected || word(packet, at)? != 1 || word(packet, at + 2)? != 1 {
        return None;
    }
    at += 4;
    let mut answer = Answer {
        code: (flags & 15) as u8,
        truncated: flags & 0x0200 != 0,
        addresses: Vec::new(),
    };
    if answer.truncated {
        return Some(answer);
    }
    let answers = word(packet, 6)? as usize;
    let records = answers + word(packet, 8)? as usize + word(packet, 10)? as usize;
    if records > 256 {
        return None;
    }
    let mut aliases = Vec::new();
    let mut addresses = Vec::new();
    for record in 0..records {
        let (owner, next) = name(packet, at)?;
        at = next;
        let kind = word(packet, at)?;
        let class = word(packet, at + 2)?;
        let length = word(packet, at + 8)? as usize;
        at += 10;
        let data = packet.get(at..at + length)?;
        if record < answers && class == 1 {
            if kind == 1 && length == 4 {
                addresses.push((owner, Ipv4Addr::new(data[0], data[1], data[2], data[3])));
            } else if kind == 5 {
                let (target, end) = name(packet, at)?;
                if end != at + length {
                    return None;
                }
                aliases.push((owner, target));
            }
        }
        at += length;
    }
    let mut names = HashSet::from([expected]);
    for _ in 0..aliases.len() {
        let mut changed = false;
        for (owner, target) in &aliases {
            if names.contains(owner) {
                changed |= names.insert(target.clone());
            }
        }
        if !changed {
            break;
        }
    }
    if answer.code == 0 {
        answer.addresses = addresses
            .into_iter()
            .filter_map(|(owner, ip)| names.contains(&owner).then_some(ip))
            .collect();
    }
    Some(answer)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{net::UdpSocket, thread};
    fn answer() -> Vec<u8> {
        let mut packet = question(123, "api.ipify.org").unwrap();
        packet[2] = 0x81;
        packet[3] = 0x80;
        packet[7] = 1;
        packet.extend_from_slice(&[0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 1]);
        packet
    }
    #[test]
    fn validates_transaction_question_bounds_and_error_codes() {
        let packet = answer();
        assert_eq!(
            response(&packet, 123, "api.ipify.org").unwrap().addresses,
            [Ipv4Addr::new(192, 0, 2, 1)]
        );
        assert!(response(&packet, 124, "api.ipify.org").is_none());
        assert!(response(&packet, 123, "example.com").is_none());
        for size in 0..packet.len() {
            assert!(response(&packet[..size], 123, "api.ipify.org").is_none());
        }
        for code in [2, 3, 5] {
            let mut failure = packet.clone();
            failure[3] = 0x80 | code;
            let result = response(&failure, 123, "api.ipify.org").unwrap();
            assert_eq!(result.code, code);
            assert!(result.addresses.is_empty());
        }
        let mut truncated = packet;
        truncated[2] |= 2;
        assert!(
            response(&truncated, 123, "api.ipify.org")
                .unwrap()
                .truncated
        );
        assert_eq!(name(&[0xc0, 0], 0), None);
        assert_eq!(name(&[0xc0, 0xff], 0), None);
    }
    #[test]
    fn bound_dns_uses_selected_source_and_ignores_wrong_transaction() {
        let server = UdpSocket::bind("127.0.0.1:0").unwrap();
        server
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        let target = match server.local_addr().unwrap() {
            std::net::SocketAddr::V4(v4) => v4,
            _ => unreachable!(),
        };
        let responder = thread::spawn(move || {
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
        let index = binding::route_index(None, 0, Ipv4Addr::LOCALHOST).unwrap();
        let result = query(Ipv4Addr::LOCALHOST, index, target, "api.ipify.org", || true).unwrap();
        assert_eq!(result.addresses, [Ipv4Addr::new(192, 0, 2, 1)]);
        responder.join().unwrap();
    }
    #[test]
    fn silent_dns_times_out_and_cancelled_dns_never_sends() {
        let server = UdpSocket::bind("127.0.0.1:0").unwrap();
        let target = match server.local_addr().unwrap() {
            std::net::SocketAddr::V4(v4) => v4,
            _ => unreachable!(),
        };
        let index = binding::route_index(None, 0, Ipv4Addr::LOCALHOST).unwrap();
        let error =
            query(Ipv4Addr::LOCALHOST, index, target, "api.ipify.org", || true).unwrap_err();
        assert!(matches!(
            error.kind(),
            io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
        ));
        assert_eq!(
            query(Ipv4Addr::LOCALHOST, index, target, "api.ipify.org", || {
                false
            })
            .unwrap_err()
            .kind(),
            io::ErrorKind::ConnectionAborted
        );
    }
    #[test]
    fn cname_answers_are_followed_but_unrelated_addresses_are_ignored() {
        let mut packet = question(123, "api.ipify.org").unwrap();
        packet[2] = 0x81;
        packet[3] = 0x80;
        packet[7] = 2;
        let target = b"\x04edge\x07example\x00";
        packet.extend_from_slice(&[0xc0, 0x0c, 0, 5, 0, 1, 0, 0, 0, 60, 0, target.len() as u8]);
        packet.extend_from_slice(target);
        packet.extend_from_slice(target);
        packet.extend_from_slice(&[0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 9]);
        assert_eq!(
            response(&packet, 123, "api.ipify.org").unwrap().addresses,
            [Ipv4Addr::new(192, 0, 2, 9)]
        );
        let mut unrelated = question(123, "api.ipify.org").unwrap();
        unrelated[2] = 0x81;
        unrelated[3] = 0x80;
        unrelated[7] = 1;
        unrelated.extend_from_slice(target);
        unrelated.extend_from_slice(&[0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 9]);
        assert!(
            response(&unrelated, 123, "api.ipify.org")
                .unwrap()
                .addresses
                .is_empty()
        );
    }
}
