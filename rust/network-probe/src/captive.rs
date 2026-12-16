use crate::{Cancellable, binding, http};
use std::{
    io::{self, Read, Write},
    net::{Ipv4Addr, SocketAddrV4},
    time::{Duration, Instant},
};

pub const HOST: &str = "www.msftconnecttest.com";
pub const ENDPOINT: &str = "http://www.msftconnecttest.com/connecttest.txt";
const EXPECTED: &[u8] = b"Microsoft Connect Test";

#[derive(Debug, PartialEq)]
pub struct Detection {
    pub status: &'static str,
    pub reason: &'static str,
    pub http_status: u16,
    pub portal_hostname: Option<String>,
}

pub fn detect(stream: &mut impl Read) -> io::Result<Detection> {
    let response = http::read_response(stream, 4096)?;
    let (status, reason) = match response.code {
        200 if response.body == EXPECTED => ("not_detected", "expected_content"),
        301 | 302 | 303 | 307 | 308 if response.redirect_location => {
            ("login_required", "http_redirect")
        }
        511 => ("login_required", "network_authentication_required"),
        200 => ("unknown", "unexpected_content"),
        _ => ("unknown", "unexpected_http_status"),
    };
    Ok(Detection {
        status,
        reason,
        http_status: response.code,
        portal_hostname: response.redirect_hostname.filter(|value| value != HOST),
    })
}

pub fn request(
    source: Ipv4Addr,
    index: u32,
    endpoint: Ipv4Addr,
    current: impl Fn() -> bool,
) -> io::Result<Detection> {
    request_at(source, index, SocketAddrV4::new(endpoint, 80), current)
}

fn request_at(
    source: Ipv4Addr,
    index: u32,
    endpoint: SocketAddrV4,
    current: impl Fn() -> bool,
) -> io::Result<Detection> {
    if !current() {
        return Err(io::ErrorKind::ConnectionAborted.into());
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    let stream = binding::connect(source, index, endpoint, Duration::from_secs(2))?;
    let mut stream = Cancellable {
        inner: binding::DeadlineStream { stream, deadline },
        current: &current,
    };
    write!(
        stream,
        "GET /connecttest.txt HTTP/1.1\r\nHost: {HOST}\r\nConnection: close\r\nAccept: text/plain\r\nAccept-Encoding: identity\r\nUser-Agent: TwinEther/0.1\r\n\r\n"
    )?;
    stream.flush()?;
    let detection = detect(&mut stream)?;
    if !current() {
        return Err(io::ErrorKind::ConnectionAborted.into());
    }
    Ok(detection)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{net::TcpListener, thread};

    #[test]
    fn only_returns_a_dns_hostname_without_redirect_details() {
        for (location, expected) in [
            (
                "HTTPS://Portal.EXAMPLE:443/login?token=secret#client",
                Some("portal.example"),
            ),
            ("https://user:secret@portal.example/login", None),
            ("https://portal.example@different.example/login", None),
            ("https://portal.example\\user/login", None),
            ("https://portal.example%2fother/login", None),
            ("/login?token=secret", None),
            ("//portal.example/login", None),
            ("https://192.0.2.1/login", None),
            ("http://www.msftconnecttest.com/login", None),
        ] {
            let raw = format!("HTTP/1.1 302 Found\r\nLocation: {location}\r\n\r\n");
            let detection = detect(&mut raw.as_bytes()).unwrap();
            assert_eq!(detection.portal_hostname.as_deref(), expected);
            assert!(!format!("{detection:?}").contains("secret"));
        }
        let raw = b"HTTP/1.1 511 Authentication Required\r\nLocation: https://portal.example/login\r\n\r\n";
        assert_eq!(detect(&mut raw.as_slice()).unwrap().portal_hostname, None);
    }

    #[test]
    fn validates_exact_content_redirects_and_explicit_authentication_without_following_locations() {
        for (raw, status) in [
            (
                "HTTP/1.1 200 OK\r\nContent-Length: 22\r\n\r\nMicrosoft Connect Test",
                "not_detected",
            ),
            (
                "HTTP/1.1 302 Found\r\nLocation: /login?secret=never-return-this\r\nContent-Length: 999999\r\n\r\n",
                "login_required",
            ),
            (
                "HTTP/1.1 307 Redirect\r\nLocation: https://portal.example/login\r\n\r\n",
                "login_required",
            ),
            (
                "HTTP/1.1 511 Network Authentication Required\r\n\r\n",
                "login_required",
            ),
            ("HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n", "unknown"),
            (
                "HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nerror",
                "unknown",
            ),
            ("HTTP/1.1 503 Unavailable\r\n\r\n", "unknown"),
            ("HTTP/1.1 302 Found\r\n\r\n", "unknown"),
            (
                "HTTP/1.1 302 Found\r\nLocation: javascript:bad\r\n\r\n",
                "unknown",
            ),
        ] {
            assert_eq!(detect(&mut raw.as_bytes()).unwrap().status, status, "{raw}");
        }
    }

    #[test]
    fn refuses_malformed_truncated_oversized_or_ambiguous_responses() {
        for raw in [
            "HTTP/1.1 200 OK\r\nContent-Length: 22\r\n\r\nMicrosoft",
            "HTTP/1.1 200 OK\r\nContent-Length: 999999\r\n\r\n",
            "HTTP/1.1 200 OK\r\nContent-Length: 22\r\nTransfer-Encoding: chunked\r\n\r\n",
            "HTTP/1.1 302 Found\r\nLocation: /one\r\nLocation: /two\r\n\r\n",
            "HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\n\r\n",
            "garbage",
        ] {
            assert!(detect(&mut raw.as_bytes()).is_err(), "{raw}");
        }
        assert!(detect(&mut vec![b'x'; 17000].as_slice()).is_err());
        let raw = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n16\r\nMicrosoft Connect Test\r\n0\r\n\r\n";
        assert_eq!(detect(&mut raw.as_slice()).unwrap().status, "not_detected");
    }

    #[test]
    fn bound_tcp_fixture_exercises_portal_expiry_and_recovery_without_following_redirects() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let target = match listener.local_addr().unwrap() {
            std::net::SocketAddr::V4(value) => value,
            _ => unreachable!(),
        };
        let server = thread::spawn(move || {
            for response in [
                "HTTP/1.1 200 OK\r\nContent-Length: 22\r\n\r\nMicrosoft Connect Test",
                "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/login\r\n\r\n",
                "HTTP/1.1 200 OK\r\nContent-Length: 22\r\n\r\nMicrosoft Connect Test",
            ] {
                let (mut stream, peer) = listener.accept().unwrap();
                assert_eq!(peer.ip(), Ipv4Addr::LOCALHOST);
                stream
                    .set_read_timeout(Some(Duration::from_secs(2)))
                    .unwrap();
                let mut request = [0u8; 2048];
                let mut count = 0;
                while !request[..count].windows(4).any(|w| w == b"\r\n\r\n") {
                    assert!(count < request.len(), "fixture request too large");
                    let read = stream.read(&mut request[count..]).unwrap();
                    assert!(read > 0, "request ended before headers");
                    count += read;
                }
                assert!(
                    std::str::from_utf8(&request[..count])
                        .unwrap()
                        .starts_with("GET /connecttest.txt HTTP/1.1")
                );
                stream.write_all(response.as_bytes()).unwrap();
            }
        });
        let index = binding::route_index(None, 0, Ipv4Addr::LOCALHOST).unwrap();
        for status in ["not_detected", "login_required", "not_detected"] {
            assert_eq!(
                request_at(Ipv4Addr::LOCALHOST, index, target, || true)
                    .unwrap()
                    .status,
                status
            );
        }
        server.join().unwrap();
        assert!(request_at(Ipv4Addr::LOCALHOST, 0, target, || true).is_err());
        assert!(request_at(Ipv4Addr::LOCALHOST, index, target, || false).is_err());
    }
}
