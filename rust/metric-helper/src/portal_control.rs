use crate::{auto_native, state::canon_guid, win};
use serde_json::{Value, json};
use std::{
    fs, io,
    net::Ipv4Addr,
    os::windows::process::CommandExt,
    path::{Component, PathBuf},
    process::{Command, ExitCode},
};
use windows::Win32::System::SystemInformation::{GetSystemDirectoryW, GetWindowsDirectoryW};

const SCRIPT: &str = include_str!("portal_control.ps1");

fn system_path(read: unsafe fn(Option<&mut [u16]>) -> u32) -> io::Result<PathBuf> {
    let mut buffer = [0; 1024];
    let length = unsafe { read(Some(&mut buffer)) } as usize;
    if length == 0 || length >= buffer.len() {
        return Err(io::Error::other("Windows directory unavailable"));
    }
    Ok(PathBuf::from(
        String::from_utf16(&buffer[..length]).map_err(io::Error::other)?,
    ))
}

fn invalid() -> io::Error {
    io::Error::other("INVALID_PORTAL_PROFILE")
}

fn network_identity(interface: &str, ssid_hex: &str) -> io::Result<(String, String)> {
    let interface = canon_guid(interface).ok_or_else(invalid)?;
    if ssid_hex.is_empty()
        || ssid_hex.len() > 64
        || ssid_hex.len() % 2 != 0
        || !ssid_hex.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err(invalid());
    }
    let bytes = (0..ssid_hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&ssid_hex[i..i + 2], 16).map_err(|_| invalid()))
        .collect::<io::Result<Vec<_>>>()?;
    let ssid = String::from_utf8(bytes).map_err(|_| invalid())?;
    Ok((interface, ssid))
}

fn profile(args: &[&str]) -> io::Result<Value> {
    let [interface, hostname, dns, access_points, ssid_hex] = args else {
        return Err(invalid());
    };
    let (interface, ssid) = network_identity(interface, ssid_hex)?;
    if hostname.len() > 253
        || hostname.parse::<Ipv4Addr>().is_ok()
        || !hostname.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
    {
        return Err(invalid());
    }
    let dns: Ipv4Addr = dns.parse().map_err(|_| invalid())?;
    if dns.is_unspecified() || dns.is_loopback() || dns.is_broadcast() || dns.is_multicast() {
        return Err(invalid());
    }
    let mut addresses = Vec::new();
    for address in access_points.split(',') {
        let mac: Vec<_> = address.split(':').collect();
        if mac.len() != 6
            || !mac
                .iter()
                .all(|part| part.len() == 2 && part.bytes().all(|b| b.is_ascii_hexdigit()))
            || addresses.len() >= 16
        {
            return Err(invalid());
        }
        let address = address.to_ascii_lowercase();
        if addresses.contains(&address) {
            return Err(invalid());
        }
        addresses.push(address);
    }
    Ok(json!({
        "interfaceId": interface, "hostname": hostname.to_ascii_lowercase(),
        "dnsServer": dns.to_string(), "accessPoints": addresses, "ssid": ssid
    }))
}

fn execute(command: &str, args: &[&str]) -> io::Result<()> {
    if command == "portal-check-install" && args.is_empty() {
        auto_native::protected_install()?;
        println!("true");
        return Ok(());
    }
    if command == "portal-status" && args.is_empty() {
        let dir = win::program_data()?.join("TwinEther");
        let path = dir.join("portal-status.json");
        let status = match fs::symlink_metadata(&path) {
            Ok(_) => {
                auto_native::audit_path(&dir)?;
                auto_native::audit_path(&path)?;
                serde_json::from_str::<Value>(&fs::read_to_string(&path)?)
                    .map_err(io::Error::other)?
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                json!({"phase":"off","profile":null,"profiles":[],"enabled":false})
            }
            Err(e) => return Err(e),
        };
        println!("{status}");
        return Ok(());
    }
    let profile = if command == "portal-configure" {
        profile(args)?
    } else if matches!(command, "portal-delete" | "portal-hosts-start") {
        let [interface, ssid] = args else {
            return Err(invalid());
        };
        let (interface, ssid) = network_identity(interface, ssid)?;
        json!({"interfaceId":interface,"ssid":ssid})
    } else {
        if !args.is_empty() {
            return Err(invalid());
        }
        Value::Null
    };
    let read_only = command == "portal-hosts-inspect";
    if !read_only && !win::is_elevated() {
        return Err(io::Error::other("NOT_ELEVATED"));
    }
    let dir = if read_only {
        win::program_data()?.join("TwinEther")
    } else {
        auto_native::protected_install()?;
        let dir = win::trusted_dir()?;
        auto_native::audit_path(&dir)?;
        dir
    };
    let windows = system_path(GetWindowsDirectoryW)?;
    let system = system_path(GetSystemDirectoryW)?;
    let Some(Component::Prefix(drive)) = windows.components().next() else {
        return Err(io::Error::other("Windows drive unavailable"));
    };
    let powershell = system.join("WindowsPowerShell/v1.0/powershell.exe");
    let hosts = system.join("drivers/etc/hosts");
    let helper = std::env::current_exe()?;
    let agent = helper.with_file_name("network-agent.exe");
    if matches!(command, "portal-hosts-start" | "portal-hosts-confirm") {
        auto_native::audit_path(&agent)?;
    }
    let module_path = system.join("WindowsPowerShell/v1.0/Modules");
    let output = Command::new(powershell)
        .env_clear()
        .env("SystemRoot", &windows)
        .env("SystemDrive", drive.as_os_str())
        .env("ProgramData", win::program_data()?)
        .env("WINDIR", &windows)
        .env("PATH", &system)
        // Windows PowerShell uses PATHEXT even for our absolute executable path.
        .env("PATHEXT", ".EXE")
        .env("PSModulePath", &module_path)
        .env("TE_PORTAL_SYSTEM_MODULES", &module_path)
        .env("TEMP", &dir)
        .env("TMP", &dir)
        .env("TE_PORTAL_ROOT", &dir)
        .env("TE_PORTAL_HELPER", helper)
        .env("TE_PORTAL_HOSTS", hosts)
        .env("TE_PORTAL_AGENT", agent)
        .env("TE_PORTAL_COMMAND", command)
        .env("TE_PORTAL_PROFILE", profile.to_string())
        .current_dir(if read_only { &system } else { &dir })
        .creation_flags(0x08000000)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            SCRIPT,
        ])
        .output()?;
    if !output.status.success() {
        return Err(io::Error::other(
            String::from_utf8_lossy(&output.stderr).trim().to_owned(),
        ));
    }
    if read_only {
        print!("{}", String::from_utf8_lossy(&output.stdout));
    }
    Ok(())
}

pub fn run(command: &str, args: &[&str]) -> ExitCode {
    match execute(command, args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
