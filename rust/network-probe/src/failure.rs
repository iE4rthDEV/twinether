//! Only explicitly tagged remote/network failures may drive route control.
//! Setup/bind/configuration errors default to local_error, including unknown OS errors.
use std::{error::Error, fmt, io};
#[derive(Debug)]
struct NetworkFailure(io::Error);
impl fmt::Display for NetworkFailure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}
impl Error for NetworkFailure {}
#[derive(Debug)]
struct ConnectDenied(io::Error);
impl fmt::Display for ConnectDenied {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}
impl Error for ConnectDenied {}
/// Used only after socket creation, interface selection and source bind succeeded.
/// WinSock access denial at this point proves this path cannot open the endpoint TCP flow;
/// it does not claim an ISP outage or a lost packet. Setup/bind access denial stays local.
pub fn connect(error: io::Error) -> io::Error {
    if error.raw_os_error() == Some(10013) {
        io::Error::new(error.kind(), ConnectDenied(error))
    } else {
        transport(error)
    }
}
pub fn reason(error: &io::Error) -> Option<&'static str> {
    error
        .get_ref()
        .is_some_and(|e| e.is::<ConnectDenied>())
        .then_some("connect_denied")
}
pub fn remote(error: io::Error) -> io::Error {
    io::Error::new(error.kind(), NetworkFailure(error))
}
pub fn transport(error: io::Error) -> io::Error {
    match error.kind() {
        io::ErrorKind::TimedOut
        | io::ErrorKind::WouldBlock
        | io::ErrorKind::ConnectionRefused
        | io::ErrorKind::ConnectionReset
        | io::ErrorKind::ConnectionAborted
        | io::ErrorKind::BrokenPipe
        | io::ErrorKind::UnexpectedEof
        | io::ErrorKind::HostUnreachable
        | io::ErrorKind::NetworkUnreachable => remote(error),
        _ => error,
    }
}
pub fn classification(error: &io::Error) -> &'static str {
    if error
        .get_ref()
        .is_some_and(|e| e.is::<NetworkFailure>() || e.is::<ConnectDenied>())
    {
        "network_failure"
    } else {
        "local_error"
    }
}
pub fn remote_chain(error: &(dyn Error + 'static)) -> bool {
    if error.is::<NetworkFailure>() || error.is::<ConnectDenied>() {
        return true;
    }
    error.source().is_some_and(remote_chain)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn winsock_access_denial_is_actionable_only_in_the_connect_stage() {
        assert_eq!(
            classification(&io::Error::from_raw_os_error(10013)),
            "local_error"
        );
        assert_eq!(
            classification(&transport(io::Error::from_raw_os_error(10013))),
            "local_error"
        );
        let denied = connect(io::Error::from_raw_os_error(10013));
        assert_eq!(classification(&denied), "network_failure");
        assert_eq!(reason(&denied), Some("connect_denied"));
        assert_eq!(
            classification(&connect(io::Error::from_raw_os_error(5))),
            "local_error"
        );
        assert_eq!(
            classification(&connect(io::ErrorKind::AddrNotAvailable.into())),
            "local_error"
        );
    }
    #[test]
    fn local_timeout_and_network_timeout_have_different_meanings() {
        assert_eq!(
            classification(&io::ErrorKind::TimedOut.into()),
            "local_error"
        );
        assert_eq!(
            classification(&transport(io::ErrorKind::TimedOut.into())),
            "network_failure"
        );
        assert_eq!(
            classification(&transport(io::ErrorKind::AddrNotAvailable.into())),
            "local_error"
        );
        assert_eq!(
            classification(&io::Error::other("TLS initialization failed")),
            "local_error"
        );
    }
}
