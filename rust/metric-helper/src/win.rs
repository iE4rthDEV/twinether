//! Win32 side: elevation check, trusted ProgramData directory, interface table, Set/verify.
use crate::plan::Iface;
use crate::state::canon_guid;
use std::{
    ffi::c_void,
    io,
    net::Ipv4Addr,
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::{Path, PathBuf},
    ptr,
};
use windows::{
    Win32::{
        Foundation::{BOOLEAN, CloseHandle, HANDLE, HLOCAL, LocalFree, PSID},
        NetworkManagement::{
            IpHelper::{
                GetBestRoute2, GetIpForwardTable2, GetIpInterfaceEntry, GetIpInterfaceTable,
                MIB_IPFORWARD_ROW2, MIB_IPFORWARD_TABLE2, MIB_IPINTERFACE_ROW,
                MIB_IPINTERFACE_TABLE, SetIpInterfaceEntry,
            },
            Ndis::NET_LUID_LH,
        },
        Networking::WinSock::{AF_INET, SOCKADDR_IN, SOCKADDR_INET},
        Security::{
            Authorization::{
                ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW,
                GetNamedSecurityInfoW, SDDL_REVISION_1, SE_FILE_OBJECT,
            },
            GetTokenInformation, OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR,
            SECURITY_ATTRIBUTES, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation,
        },
        Storage::FileSystem::CreateDirectoryW,
        System::{
            Com::CoTaskMemFree,
            Threading::{GetCurrentProcess, OpenProcessToken},
        },
        UI::Shell::{FOLDERID_ProgramData, KF_FLAG_DEFAULT, SHGetKnownFolderPath},
    },
    core::{GUID, PCWSTR},
};

// windows 0.52 declares a return value here, but the Win32 API returns void.
#[link(name = "iphlpapi")]
unsafe extern "system" {
    fn FreeMibTable(memory: *const c_void);
    fn ConvertInterfaceLuidToGuid(luid: *const NET_LUID_LH, guid: *mut GUID) -> u32;
}

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
/// Protected DACL: Administrators and SYSTEM full control, Users read only.
const DIR_SDDL: &str = "D:PAI(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)(A;OICI;FRFX;;;BU)";
const SID_ADMINISTRATORS: &str = "S-1-5-32-544";
const SID_SYSTEM: &str = "S-1-5-18";

pub struct Live {
    pub iface: Iface,
    pub luid: NET_LUID_LH,
    pub index: u32,
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

fn wide_path(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}

pub fn is_elevated() -> bool {
    let mut token = HANDLE::default();
    // Query our own process token only.
    unsafe {
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut returned = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(ptr::addr_of_mut!(elevation).cast()),
            size_of::<TOKEN_ELEVATION>() as u32,
            &mut returned,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

/// Machine-wide ProgramData from the known-folder API. Never from an environment variable:
/// an elevated process may inherit values a lower-privileged process could have chosen.
pub fn program_data() -> io::Result<PathBuf> {
    let text = unsafe {
        let raw = SHGetKnownFolderPath(&FOLDERID_ProgramData, KF_FLAG_DEFAULT, HANDLE::default())
            .map_err(io::Error::other)?;
        let text = raw.to_string().map_err(io::Error::other);
        CoTaskMemFree(Some(raw.0.cast_const().cast()));
        text?
    };
    Ok(PathBuf::from(text))
}

fn owner_sid(path: &Path) -> io::Result<String> {
    let wide = wide_path(path);
    let mut owner = PSID::default();
    let mut descriptor = PSECURITY_DESCRIPTOR::default();
    unsafe {
        GetNamedSecurityInfoW(
            PCWSTR(wide.as_ptr()),
            SE_FILE_OBJECT,
            OWNER_SECURITY_INFORMATION,
            Some(&mut owner),
            None,
            None,
            None,
            &mut descriptor,
        )
        .map_err(io::Error::other)?;
        let mut text = windows::core::PWSTR::null();
        let converted = ConvertSidToStringSidW(owner, &mut text);
        let out = converted
            .map_err(io::Error::other)
            .and_then(|_| text.to_string().map_err(io::Error::other));
        if !text.is_null() {
            let _ = LocalFree(HLOCAL(text.0.cast()));
        }
        let _ = LocalFree(HLOCAL(descriptor.0));
        out
    }
}

/// Returns `<ProgramData>\TwinEther`, creating it atomically with a protected DACL.
/// An existing directory is accepted only if it is a real directory (not a junction or
/// symlink) owned by Administrators or SYSTEM; otherwise refuse (possible squatting).
pub fn trusted_dir() -> io::Result<PathBuf> {
    trusted_dir_under(&program_data()?)
}

pub fn trusted_dir_under(base: &Path) -> io::Result<PathBuf> {
    let dir = base.join("TwinEther");
    match std::fs::symlink_metadata(&dir) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let sddl = wide(DIR_SDDL);
            let mut descriptor = PSECURITY_DESCRIPTOR::default();
            unsafe {
                ConvertStringSecurityDescriptorToSecurityDescriptorW(
                    PCWSTR(sddl.as_ptr()),
                    SDDL_REVISION_1,
                    &mut descriptor,
                    None,
                )
                .map_err(io::Error::other)?;
                let attributes = SECURITY_ATTRIBUTES {
                    nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
                    lpSecurityDescriptor: descriptor.0,
                    bInheritHandle: false.into(),
                };
                let created = CreateDirectoryW(PCWSTR(wide_path(&dir).as_ptr()), Some(&attributes));
                let _ = LocalFree(HLOCAL(descriptor.0));
                created.map_err(io::Error::other)?;
            }
        }
        Err(e) => return Err(e),
        Ok(meta) => {
            if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                return Err(io::Error::other("data directory is not a plain directory"));
            }
        }
    }
    let owner = owner_sid(&dir)?;
    if owner != SID_ADMINISTRATORS && owner != SID_SYSTEM {
        return Err(io::Error::other(format!(
            "data directory is not owned by Administrators or SYSTEM (owner {owner})"
        )));
    }
    Ok(dir)
}

pub fn guid_of(luid: &NET_LUID_LH) -> Option<String> {
    let mut guid = GUID::zeroed();
    // Pure lookup; the pointers are valid for the duration of the call.
    if unsafe { ConvertInterfaceLuidToGuid(luid, &mut guid) } != 0 {
        return None;
    }
    canon_guid(&format!("{guid:?}"))
}

/// Lowest IPv4 default-route metric per interface index.
fn default_routes() -> io::Result<Vec<(u32, u32)>> {
    let mut table: *mut MIB_IPFORWARD_TABLE2 = ptr::null_mut();
    unsafe { GetIpForwardTable2(AF_INET, &mut table) }.map_err(io::Error::other)?;
    let mut lowest: Vec<(u32, u32)> = Vec::new();
    // Windows owns the table until FreeMibTable.
    unsafe {
        let t = &*table;
        for r in std::slice::from_raw_parts(t.Table.as_ptr(), t.NumEntries as usize) {
            let a: &SOCKADDR_INET = &r.DestinationPrefix.Prefix;
            if r.DestinationPrefix.PrefixLength != 0
                || a.si_family != AF_INET
                || a.Ipv4.sin_addr.S_un.S_addr != 0
            {
                continue;
            }
            match lowest.iter_mut().find(|(i, _)| *i == r.InterfaceIndex) {
                Some(entry) => entry.1 = entry.1.min(r.Metric),
                None => lowest.push((r.InterfaceIndex, r.Metric)),
            }
        }
        FreeMibTable(table.cast());
    }
    Ok(lowest)
}

/// Joins the IP interface table, default routes and Discovery's Physical/Connected view.
pub fn read_live(discovered: &[(String, bool, bool)]) -> io::Result<Vec<Live>> {
    let routes = default_routes()?;
    let mut table: *mut MIB_IPINTERFACE_TABLE = ptr::null_mut();
    unsafe { GetIpInterfaceTable(AF_INET, &mut table) }.map_err(io::Error::other)?;
    let mut out = Vec::new();
    unsafe {
        let t = &*table;
        for r in std::slice::from_raw_parts(t.Table.as_ptr(), t.NumEntries as usize) {
            let Some(guid) = guid_of(&r.InterfaceLuid) else {
                continue;
            };
            let route = routes.iter().find(|(i, _)| *i == r.InterfaceIndex);
            let (physical, connected) = discovered
                .iter()
                .find(|(id, _, _)| *id == guid)
                .map_or((false, false), |(_, p, c)| (*p, *c));
            out.push(Live {
                iface: Iface {
                    guid,
                    metric: r.Metric,
                    automatic: r.UseAutomaticMetric.as_bool(),
                    route_metric: route.map_or(0, |(_, m)| *m),
                    physical,
                    connected,
                    has_default: route.is_some(),
                },
                luid: r.InterfaceLuid,
                index: r.InterfaceIndex,
            });
        }
        FreeMibTable(table.cast());
    }
    Ok(out)
}

pub fn apply(luid: NET_LUID_LH, automatic: bool, metric: u32) -> io::Result<()> {
    let mut row = MIB_IPINTERFACE_ROW::default();
    row.Family = AF_INET;
    row.InterfaceLuid = luid;
    unsafe { GetIpInterfaceEntry(&mut row) }.map_err(io::Error::other)?;
    row.UseAutomaticMetric = BOOLEAN(automatic as u8);
    row.Metric = metric;
    // Kept as a defensive measure; the spike proved it is not required on this machine.
    row.SitePrefixLength = 0;
    unsafe { SetIpInterfaceEntry(&mut row) }.map_err(io::Error::other)
}

pub fn read_one(luid: NET_LUID_LH) -> io::Result<(u32, bool)> {
    let mut row = MIB_IPINTERFACE_ROW::default();
    row.Family = AF_INET;
    row.InterfaceLuid = luid;
    unsafe { GetIpInterfaceEntry(&mut row) }.map_err(io::Error::other)?;
    Ok((row.Metric, row.UseAutomaticMetric.as_bool()))
}

/// Interface index Windows picks for traffic to `endpoint`.
pub fn best_index(endpoint: Ipv4Addr) -> io::Result<u32> {
    best_ipv4_route(endpoint).map(|(index, _)| index)
}

pub fn best_ipv4_route(endpoint: Ipv4Addr) -> io::Result<(u32, Option<Ipv4Addr>)> {
    let mut address = SOCKADDR_IN::default();
    address.sin_family = AF_INET;
    address.sin_addr.S_un.S_addr = u32::from_ne_bytes(endpoint.octets());
    let mut route = MIB_IPFORWARD_ROW2::default();
    let mut source = SOCKADDR_INET::default();
    unsafe {
        GetBestRoute2(
            None,
            0,
            None,
            &SOCKADDR_INET { Ipv4: address },
            0,
            &mut route,
            &mut source,
        )
    }
    .map_err(io::Error::other)?;
    let source = (unsafe { source.si_family } == AF_INET)
        .then(|| Ipv4Addr::from(unsafe { source.Ipv4.sin_addr.S_un.S_addr }.to_ne_bytes()));
    Ok((route.InterfaceIndex, source))
}
