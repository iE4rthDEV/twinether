use std::{
    io::{self, Read},
    net::Ipv4Addr,
};

const MAX_RESPONSE: usize = 16 * 1024;
const MAX_BODY: usize = 64;

fn invalid(message: &str) -> io::Error {
    crate::failure::remote(io::Error::new(io::ErrorKind::InvalidData, message))
}

fn public_ip(body: &[u8]) -> io::Result<Ipv4Addr> {
    if body.len() > MAX_BODY {
        return Err(invalid("IP response body is too large"));
    }
    let ip: Ipv4Addr = std::str::from_utf8(body)
        .map_err(io::Error::other)?
        .trim()
        .parse()
        .map_err(io::Error::other)?;
    let octets = ip.octets();
    if ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_documentation()
        || octets[0] == 0
        || octets[0] >= 224
        || (octets[0] == 100 && (64..=127).contains(&octets[1]))
        || (octets[0] == 198 && (18..=19).contains(&octets[1]))
    {
        return Err(invalid("Endpoint did not return a public IPv4"));
    }
    Ok(ip)
}

fn chunked(mut data: &[u8], limit: usize) -> io::Result<Option<Vec<u8>>> {
    let mut body = Vec::new();
    loop {
        let (offset, size) = match httparse::parse_chunk_size(data)
            .map_err(|_| invalid("Invalid HTTP chunk size"))?
        {
            httparse::Status::Partial => return Ok(None),
            httparse::Status::Complete(parsed) => parsed,
        };
        data = &data[offset..];
        let size = usize::try_from(size).map_err(io::Error::other)?;
        if size == 0 {
            // Ignore valid bounded trailer headers; they cannot change the body.
            let mut headers = [httparse::EMPTY_HEADER; 16];
            return match httparse::parse_headers(data, &mut headers).map_err(io::Error::other)? {
                httparse::Status::Partial => Ok(None),
                httparse::Status::Complete(_) => Ok(Some(body)),
            };
        }
        if size > limit - body.len() {
            return Err(invalid("Chunked IP response is too large"));
        }
        if data.len() < size + 2 {
            return Ok(None);
        }
        if &data[size..size + 2] != b"\r\n" {
            return Err(invalid("Invalid chunk terminator"));
        }
        body.extend_from_slice(&data[..size]);
        data = &data[size + 2..];
    }
}

pub struct Response {
    pub code: u16,
    pub redirect_location: bool,
    pub redirect_hostname: Option<String>,
    pub body: Vec<u8>,
}

pub fn dns_hostname(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 253
        && value.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
        && value.parse::<Ipv4Addr>().is_err()
}

fn redirect_hostname(location: &str) -> Option<String> {
    let (scheme, target) = location.split_once("://")?;
    if !scheme.eq_ignore_ascii_case("https") && !scheme.eq_ignore_ascii_case("http") {
        return None;
    }
    let authority = target.split(['/', '?', '#']).next()?;
    let host = if let Some((host, port)) = authority.split_once(':') {
        if !port.bytes().all(|b| b.is_ascii_digit()) || port.parse::<u16>().ok()? == 0 {
            return None;
        }
        host
    } else {
        authority
    };
    // Reject userinfo, escaped authority, IP literals and ambiguous names.
    let host = host.strip_suffix('.').unwrap_or(host);
    (host.contains('.') && dns_hostname(host)).then(|| host.to_ascii_lowercase())
}

fn parse_response(bytes: &[u8], eof: bool, limit: usize) -> io::Result<Option<Response>> {
    if bytes.len() > MAX_RESPONSE {
        return Err(invalid("HTTP response exceeds the size limit"));
    }
    let mut headers = [httparse::EMPTY_HEADER; 32];
    let mut response = httparse::Response::new(&mut headers);
    let offset = match response.parse(bytes).map_err(io::Error::other)? {
        httparse::Status::Partial if eof => return Err(invalid("Truncated HTTP headers")),
        httparse::Status::Partial => return Ok(None),
        httparse::Status::Complete(offset) => offset,
    };
    let code = response
        .code
        .ok_or_else(|| invalid("Missing HTTP status"))?;
    let mut length = None;
    let mut transfer = None;
    let mut location = None;
    let mut location_hostname = None;
    for header in response.headers.iter() {
        if header.name.eq_ignore_ascii_case("location") {
            if location.is_some() {
                return Err(invalid("Duplicate Location"));
            }
            let value = std::str::from_utf8(header.value)
                .map_err(io::Error::other)?
                .trim();
            location = Some(
                !value.is_empty()
                    && !value
                        .bytes()
                        .any(|b| b.is_ascii_whitespace() || b.is_ascii_control())
                    && (value.starts_with('/')
                        || value.to_ascii_lowercase().starts_with("http://")
                        || value.to_ascii_lowercase().starts_with("https://")
                        || !value.contains(':')),
            );
            if matches!(code, 301 | 302 | 303 | 307 | 308) && location == Some(true) {
                location_hostname = redirect_hostname(value);
            }
        }
        if header.name.eq_ignore_ascii_case("content-length") {
            if length.is_some() {
                return Err(invalid("Duplicate Content-Length"));
            }
            let value = std::str::from_utf8(header.value)
                .map_err(io::Error::other)?
                .trim();
            let parsed = value.parse::<usize>().map_err(io::Error::other)?;
            if code == 200 && parsed > limit {
                return Err(invalid("Content-Length exceeds the body limit"));
            }
            length = Some(parsed);
        }
        if header.name.eq_ignore_ascii_case("transfer-encoding") {
            if transfer.is_some() {
                return Err(invalid("Duplicate Transfer-Encoding"));
            }
            transfer = Some(header.value);
        }
        if code == 200
            && header.name.eq_ignore_ascii_case("content-encoding")
            && !header.value.eq_ignore_ascii_case(b"identity")
        {
            return Err(invalid(
                "Compressed responses are not supported by this spike",
            ));
        }
    }
    if transfer.is_some_and(|value| length.is_some() || !value.eq_ignore_ascii_case(b"chunked")) {
        return Err(invalid("Unsupported or ambiguous HTTP framing"));
    }
    let complete = |body: Vec<u8>| {
        Some(Response {
            code,
            redirect_location: location.unwrap_or(false),
            redirect_hostname: location_hostname.clone(),
            body,
        })
    };
    // A diagnostic only needs non-200 headers; never follow a redirect or read
    // an arbitrary portal page, cookie, or credential-bearing Location into IPC.
    if code != 200 {
        return Ok(complete(Vec::new()));
    }
    let body = &bytes[offset..];
    if let Some(transfer) = transfer {
        if length.is_some() || !transfer.eq_ignore_ascii_case(b"chunked") {
            return Err(invalid("Unsupported or ambiguous HTTP framing"));
        }
        return match chunked(body, limit)? {
            Some(body) => Ok(complete(body)),
            None if eof => Err(invalid("Truncated chunked response")),
            None => Ok(None),
        };
    }
    if let Some(length) = length {
        if body.len() >= length {
            return Ok(complete(body[..length].to_vec()));
        }
        if eof {
            return Err(invalid("Truncated HTTP body"));
        }
    } else if eof {
        if body.len() > limit {
            return Err(invalid("HTTP body exceeds the limit"));
        }
        return Ok(complete(body.to_vec()));
    } else if body.len() > limit {
        return Err(invalid("IP response body is too large"));
    }
    Ok(None)
}

pub fn read_response(stream: &mut impl Read, body_limit: usize) -> io::Result<Response> {
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 1024];
    loop {
        let read = stream.read(&mut buffer)?;
        bytes.extend_from_slice(&buffer[..read]);
        if let Some(response) =
            parse_response(&bytes, read == 0, body_limit).map_err(crate::failure::remote)?
        {
            return Ok(response);
        }
    }
}

#[cfg(test)]
fn parse(bytes: &[u8], eof: bool) -> io::Result<Option<Ipv4Addr>> {
    match parse_response(bytes, eof, MAX_BODY)? {
        Some(response) if response.code == 200 => public_ip(&response.body).map(Some),
        Some(_) => Err(invalid(
            "HTTPS endpoint did not return HTTP 200; redirects are not followed",
        )),
        None => Ok(None),
    }
}

pub fn read_public_ip(stream: &mut impl Read) -> io::Result<Ipv4Addr> {
    let response = read_response(stream, MAX_BODY)?;
    if response.code != 200 {
        return Err(invalid("HTTPS endpoint did not return HTTP 200"));
    }
    public_ip(&response.body).map_err(crate::failure::remote)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_framed_or_chunked_ip_only_when_complete() {
        let plain = b"HTTP/1.1 200 OK\r\nContent-Length: 7\r\n\r\n8.8.8.8";
        assert_eq!(
            read_public_ip(&mut plain.as_slice()).unwrap(),
            Ipv4Addr::new(8, 8, 8, 8)
        );
        let chunked = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n4\r\n8.8.\r\n3\r\n8.8\r\n0\r\n\r\n";
        assert_eq!(
            read_public_ip(&mut chunked.as_slice()).unwrap(),
            Ipv4Addr::new(8, 8, 8, 8)
        );
        for end in 0..plain.len() {
            assert!(parse(&plain[..end], true).is_err());
        }
        assert!(parse(&chunked[..chunked.len() - 1], true).is_err());
    }
    #[test]
    fn refuses_redirects_malformed_or_ambiguous_framing_and_private_ips() {
        for value in [
            "HTTP/1.1 302 Found\r\nContent-Length: 7\r\n\r\n8.8.8.8",
            "HTTP/1.1 200 OK\r\nContent-Length: 7\r\nContent-Length: 7\r\n\r\n8.8.8.8",
            "HTTP/1.1 200 OK\r\nContent-Length: 7\r\nTransfer-Encoding: chunked\r\n\r\n8.8.8.8",
            "HTTP/1.1 200 OK\r\nContent-Length: 999999\r\n\r\n8.8.8.8",
            "HTTP/1.1 200 OK\r\n\r\n127.0.0.1",
            "HTTP/1.1 200 OK\r\n\r\n10.0.0.1",
            "HTTP/1.1 200 OK\r\n\r\n<html>login</html>",
        ] {
            assert!(parse(value.as_bytes(), true).is_err(), "{value}");
        }
        assert!(parse(&vec![b'x'; MAX_RESPONSE + 1], false).is_err());
    }
}
