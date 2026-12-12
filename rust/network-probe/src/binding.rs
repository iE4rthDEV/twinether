use socket2::{Domain, Protocol, Socket, Type};
use std::{
    io::{self, Read, Write},
    net::{Ipv4Addr, SocketAddrV4, TcpStream, UdpSocket},
    os::windows::io::AsRawSocket,
    time::{Duration, Instant},
};
use windows::{
    Win32::{
        NetworkManagement::{
            IpHelper::{
                ConvertInterfaceGuidToLuid, ConvertInterfaceLuidToIndex, GetBestRoute2,
                MIB_IPFORWARD_ROW2,
            },
            Ndis::NET_LUID_LH,
        },
        Networking::WinSock::{
            AF_INET, IP_UNICAST_IF, IPPROTO_IP, SOCKADDR_IN, SOCKADDR_INET, SOCKET,
            WSAGetLastError, getsockopt, setsockopt,
        },
    },
    core::{GUID, PSTR},
};

pub fn interface_index(id: &str) -> io::Result<u32> {
    let guid =
        GUID::from_u128(u128::from_str_radix(&id.replace('-', ""), 16).map_err(io::Error::other)?);
    let mut luid = NET_LUID_LH::default();
    let mut index = 0;
    // Windows fills these stack values; no pointer escapes this call.
    unsafe {
        ConvertInterfaceGuidToLuid(&guid, &mut luid).map_err(io::Error::other)?;
        ConvertInterfaceLuidToIndex(&luid, &mut index).map_err(io::Error::other)?;
    }
    Ok(index)
}

fn address(ip: Ipv4Addr) -> SOCKADDR_INET {
    let mut addr = SOCKADDR_IN::default();
    addr.sin_family = AF_INET;
    addr.sin_addr.S_un.S_addr = u32::from_ne_bytes(ip.octets());
    SOCKADDR_INET { Ipv4: addr }
}

pub fn route_index(source: Option<Ipv4Addr>, index: u32, destination: Ipv4Addr) -> io::Result<u32> {
    let source = source.map(address);
    let destination = address(destination);
    let mut route = MIB_IPFORWARD_ROW2::default();
    let mut best_source = SOCKADDR_INET::default();
    // A lookup only: this never changes the routing table or Interface Metric.
    unsafe {
        GetBestRoute2(
            None,
            index,
            source.as_ref().map(|v| v as *const _),
            &destination,
            0,
            &mut route,
            &mut best_source,
        )
        .map_err(io::Error::other)?;
    }
    Ok(route.InterfaceIndex)
}

fn set_interface(socket: &Socket, index: u32) -> io::Result<()> {
    if index == 0 {
        return Err(io::Error::other(
            "Interface index 0 would allow default routing",
        ));
    }
    let handle = SOCKET(socket.as_raw_socket() as usize);
    // IP_UNICAST_IF takes an index in NETWORK byte order, not the host order.
    let encoded = index.to_be_bytes();
    if unsafe { setsockopt(handle, IPPROTO_IP.0, IP_UNICAST_IF, Some(&encoded)) } != 0 {
        return Err(io::Error::from_raw_os_error(unsafe { WSAGetLastError() }.0));
    }
    // Windows returns this option in host order, unlike the setter input.
    let mut observed = [0u8; 4];
    let mut length = observed.len() as i32;
    // The output buffer is exactly one DWORD, and remains alive for the call.
    if unsafe {
        getsockopt(
            handle,
            IPPROTO_IP.0,
            IP_UNICAST_IF,
            PSTR(observed.as_mut_ptr()),
            &mut length,
        )
    } != 0
    {
        return Err(io::Error::from_raw_os_error(unsafe { WSAGetLastError() }.0));
    }
    if length != 4 || u32::from_ne_bytes(observed) != index {
        return Err(io::Error::other(format!(
            "IP_UNICAST_IF readback mismatch: requested={index}, encoded={encoded:?}, observed={observed:?}, length={length}"
        )));
    }
    Ok(())
}

pub fn connect(
    source: Ipv4Addr,
    index: u32,
    destination: SocketAddrV4,
    timeout: Duration,
) -> io::Result<TcpStream> {
    if source.is_unspecified() {
        return Err(io::Error::other("A concrete source IPv4 is required"));
    }
    let socket = Socket::new(Domain::IPV4, Type::STREAM, Some(Protocol::TCP))?;
    set_interface(&socket, index)?;
    socket.bind(&SocketAddrV4::new(source, 0).into())?;
    socket
        .connect_timeout(&destination.into(), timeout)
        .map_err(crate::failure::connect)?;
    let stream: TcpStream = socket.into();
    if stream.local_addr()?.ip() != source {
        return Err(io::Error::other(
            "Connected socket did not retain the requested source IPv4",
        ));
    }
    // Fail closed: never retry an unsuccessful bound request as an unbound one.
    if route_index(Some(source), index, *destination.ip())? != index {
        return Err(io::Error::other(
            "Constrained route lookup returned a different Interface",
        ));
    }
    Ok(stream)
}

pub fn udp_socket(source: Ipv4Addr, index: u32) -> io::Result<UdpSocket> {
    if source.is_unspecified() {
        return Err(io::Error::other("A concrete source IPv4 is required"));
    }
    let socket = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    set_interface(&socket, index)?;
    socket.bind(&SocketAddrV4::new(source, 0).into())?;
    Ok(socket.into())
}

#[derive(Debug)]
pub struct DeadlineStream {
    pub stream: TcpStream,
    pub deadline: Instant,
}
impl DeadlineStream {
    fn remaining(&self) -> io::Result<Duration> {
        self.deadline
            .checked_duration_since(Instant::now())
            .filter(|duration| !duration.is_zero())
            .ok_or_else(|| io::ErrorKind::TimedOut.into())
    }
}
impl Read for DeadlineStream {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.stream.set_read_timeout(Some(self.remaining()?))?;
        self.stream.read(buffer).map_err(crate::failure::transport)
    }
}
impl Write for DeadlineStream {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.stream.set_write_timeout(Some(self.remaining()?))?;
        self.stream.write(buffer).map_err(crate::failure::transport)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.stream.flush()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{net::TcpListener, thread};

    #[test]
    fn loopback_connection_retains_source_and_unicast_option_without_admin() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let destination = match listener.local_addr().unwrap() {
            std::net::SocketAddr::V4(v4) => v4,
            _ => unreachable!(),
        };
        let index = route_index(None, 0, Ipv4Addr::LOCALHOST).unwrap();
        let stream = connect(
            Ipv4Addr::LOCALHOST,
            index,
            destination,
            Duration::from_secs(1),
        )
        .unwrap();
        let (_, peer) = listener.accept().unwrap();
        assert_eq!(peer.ip(), Ipv4Addr::LOCALHOST);
        assert_eq!(stream.local_addr().unwrap().ip(), Ipv4Addr::LOCALHOST);
    }

    #[test]
    fn invalid_interface_or_source_never_falls_back_to_default() {
        assert!(udp_socket(Ipv4Addr::LOCALHOST, 0).is_err());
        assert!(udp_socket(Ipv4Addr::UNSPECIFIED, 1).is_err());
        let target = SocketAddrV4::new(Ipv4Addr::LOCALHOST, 9);
        assert!(connect(Ipv4Addr::LOCALHOST, 0, target, Duration::from_millis(100)).is_err());
        assert!(
            connect(
                Ipv4Addr::LOCALHOST,
                u32::MAX,
                target,
                Duration::from_millis(100)
            )
            .is_err()
        );
        assert!(connect(Ipv4Addr::UNSPECIFIED, 1, target, Duration::from_millis(100)).is_err());
    }

    #[test]
    fn read_deadline_bounds_a_silent_peer() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let stream = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (_peer, _) = listener.accept().unwrap();
        let mut stream = DeadlineStream {
            stream,
            deadline: Instant::now() + Duration::from_millis(100),
        };
        let error = stream.read(&mut [0u8; 1]).unwrap_err();
        assert!(matches!(
            error.kind(),
            io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
        ));
        thread::sleep(Duration::from_millis(10));
        assert_eq!(
            stream.read(&mut [0u8; 1]).unwrap_err().kind(),
            io::ErrorKind::TimedOut
        );
    }
}
