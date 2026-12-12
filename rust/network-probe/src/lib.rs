pub mod binding;
pub mod captive;
pub mod dns;
pub mod failure;
pub mod http;
pub mod routes;

use native_tls::TlsConnector;
use std::{
    io::{self, Read, Write},
    net::{Ipv4Addr, SocketAddrV4, ToSocketAddrs},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

pub const HOST: &str = "api.ipify.org";
pub const ENDPOINT: &str = "https://api.ipify.org/";

pub fn resolve_endpoint() -> io::Result<Ipv4Addr> {
    let (sender, receiver) = mpsc::sync_channel(1);
    thread::spawn(move || {
        let result = (HOST, 443).to_socket_addrs().and_then(|addresses| {
            addresses
                .filter_map(|address| match address.ip() {
                    std::net::IpAddr::V4(ip) => Some(ip),
                    _ => None,
                })
                .next()
                .ok_or_else(|| io::Error::other("Endpoint has no IPv4 address"))
        });
        let _ = sender.send(result);
    });
    receiver
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "OS DNS lookup timed out"))?
}

struct Cancellable<'a, T, F> {
    inner: T,
    current: &'a F,
}
impl<T, F: Fn() -> bool> Cancellable<'_, T, F> {
    fn check(&self) -> io::Result<()> {
        if (self.current)() {
            Ok(())
        } else {
            Err(io::Error::new(
                io::ErrorKind::ConnectionAborted,
                "Probe was cancelled",
            ))
        }
    }
}
impl<T: Read, F: Fn() -> bool> Read for Cancellable<'_, T, F> {
    fn read(&mut self, bytes: &mut [u8]) -> io::Result<usize> {
        self.check()?;
        self.inner.read(bytes)
    }
}
impl<T: Write, F: Fn() -> bool> Write for Cancellable<'_, T, F> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.check()?;
        self.inner.write(bytes)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.check()?;
        self.inner.flush()
    }
}

pub struct Client(TlsConnector);
impl Client {
    pub fn new() -> io::Result<Self> {
        TlsConnector::new().map(Self).map_err(io::Error::other)
    }

    // Latency starts at TCP connect and ends after validating the HTTPS body.
    // It excludes DNS lookup and is explicitly not an ICMP RTT.
    pub fn https_latency(
        &self,
        source: Ipv4Addr,
        index: u32,
        endpoint: Ipv4Addr,
        current: impl Fn() -> bool,
    ) -> io::Result<u32> {
        if !current() {
            return Err(io::ErrorKind::ConnectionAborted.into());
        }
        let started = Instant::now();
        let deadline = started + Duration::from_secs(8);
        let tcp = binding::connect(
            source,
            index,
            SocketAddrV4::new(endpoint, 443),
            Duration::from_secs(3),
        )?;
        let transport = binding::DeadlineStream {
            stream: tcp,
            deadline,
        };
        let mut tls = self
            .0
            .connect(
                HOST,
                Cancellable {
                    inner: transport,
                    current: &current,
                },
            )
            .map_err(|error| {
                if Instant::now() >= deadline {
                    failure::remote(io::Error::new(
                        io::ErrorKind::TimedOut,
                        "TLS deadline expired",
                    ))
                } else {
                    match error {
                        native_tls::HandshakeError::Failure(error) => {
                            let remote = failure::remote_chain(&error);
                            let error = io::Error::other(format!("TLS handshake failed: {error}"));
                            if remote {
                                failure::remote(error)
                            } else {
                                error
                            }
                        }
                        native_tls::HandshakeError::WouldBlock(_) => {
                            io::Error::new(io::ErrorKind::WouldBlock, "TLS handshake would block")
                        }
                    }
                }
            })?;
        write!(
            tls,
            "GET / HTTP/1.1\r\nHost: {HOST}\r\nConnection: close\r\nAccept: text/plain\r\nAccept-Encoding: identity\r\nUser-Agent: TwinEther/0.1\r\n\r\n"
        )?;
        tls.flush().map_err(failure::transport)?;
        http::read_public_ip(&mut tls).map_err(|error| {
            // Parsing/body rejection is tagged in http.rs; raw transport IO is classified here.
            if failure::classification(&error) == "network_failure" {
                error
            } else {
                failure::transport(error)
            }
        })?;
        Ok(started.elapsed().as_millis() as u32)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::Cursor,
        sync::atomic::{AtomicBool, Ordering},
    };
    #[test]
    fn cancellation_prevents_more_io_between_tls_or_http_steps() {
        let active = AtomicBool::new(true);
        let current = || active.load(Ordering::SeqCst);
        let mut transport = Cancellable {
            inner: Cursor::new(Vec::<u8>::new()),
            current: &current,
        };
        transport.write_all(b"ok").unwrap();
        active.store(false, Ordering::SeqCst);
        assert_eq!(
            transport.write(b"GET").unwrap_err().kind(),
            io::ErrorKind::ConnectionAborted
        );
        assert_eq!(
            transport.read(&mut [0u8; 1]).unwrap_err().kind(),
            io::ErrorKind::ConnectionAborted
        );
        assert_eq!(transport.inner.into_inner(), b"ok");
    }
}
