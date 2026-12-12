//! Narrow Win32 transport boundary. Handles are owned here or transferred into File once.
use std::{
    ffi::c_void,
    fs::File,
    io,
    os::windows::{
        fs::MetadataExt,
        io::{AsRawHandle, FromRawHandle},
    },
    path::{Path, PathBuf},
    ptr,
};
type Handle = *mut c_void;
#[link(name = "kernel32")]
unsafe extern "system" {
    fn CreateMutexW(a: *const c_void, owner: i32, name: *const u16) -> Handle;
    fn WaitForSingleObject(h: Handle, ms: u32) -> u32;
    fn ReleaseMutex(h: Handle) -> i32;
    fn CloseHandle(h: Handle) -> i32;
    fn GetCurrentProcess() -> Handle;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
    fn GetProcessId(h: Handle) -> u32;
    fn QueryFullProcessImageNameW(h: Handle, flags: u32, name: *mut u16, size: *mut u32) -> i32;
    fn CreateNamedPipeW(
        name: *const u16,
        mode: u32,
        pipe_mode: u32,
        instances: u32,
        out: u32,
        input: u32,
        timeout: u32,
        sa: *const SecurityAttributes,
    ) -> Handle;
    fn ConnectNamedPipe(h: Handle, overlapped: *mut c_void) -> i32;
    fn GetNamedPipeClientProcessId(h: Handle, pid: *mut u32) -> i32;
    fn GetNamedPipeServerProcessId(h: Handle, pid: *mut u32) -> i32;
    fn LocalFree(h: Handle) -> Handle;
}
#[link(name = "advapi32")]
unsafe extern "system" {
    fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
    fn GetTokenInformation(
        token: Handle,
        class: u32,
        info: *mut c_void,
        len: u32,
        needed: *mut u32,
    ) -> i32;
    fn ConvertSidToStringSidW(sid: Handle, out: *mut *mut u16) -> i32;
    fn ConvertStringSecurityDescriptorToSecurityDescriptorW(
        text: *const u16,
        revision: u32,
        out: *mut Handle,
        size: *mut u32,
    ) -> i32;
    fn GetNamedSecurityInfoW(
        name: *const u16,
        kind: u32,
        info: u32,
        owner: *mut Handle,
        group: *mut Handle,
        dacl: *mut Handle,
        sacl: *mut Handle,
        sd: *mut Handle,
    ) -> u32;
    fn GetAce(acl: Handle, index: u32, ace: *mut Handle) -> i32;
}
#[repr(C)]
struct SecurityAttributes {
    length: u32,
    descriptor: Handle,
    inherit: i32,
}
#[repr(C)]
struct SidAndAttributes {
    sid: Handle,
    attributes: u32,
}
#[repr(C)]
struct TokenGroups {
    count: u32,
    first: SidAndAttributes,
}
#[repr(C)]
struct Acl {
    revision: u8,
    reserved: u8,
    size: u16,
    count: u16,
    reserved2: u16,
}
#[repr(C)]
struct Ace {
    kind: u8,
    flags: u8,
    size: u16,
    mask: u32,
    sid: u32,
}
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}
pub struct Process(Handle);
impl Drop for Process {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}
impl Process {
    pub fn open(pid: u32) -> io::Result<Self> {
        let h = unsafe { OpenProcess(0x1000 | 0x100000, 0, pid) };
        if h.is_null() {
            Err(io::Error::last_os_error())
        } else {
            Ok(Self(h))
        }
    }
    pub fn alive(&self) -> bool {
        unsafe { WaitForSingleObject(self.0, 0) == 258 }
    }
    pub fn pid(&self) -> u32 {
        unsafe { GetProcessId(self.0) }
    }
    fn path(&self) -> io::Result<PathBuf> {
        let mut name = vec![0u16; 32768];
        let mut len = name.len() as u32;
        if unsafe { QueryFullProcessImageNameW(self.0, 0, name.as_mut_ptr(), &mut len) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(PathBuf::from(String::from_utf16_lossy(
            &name[..len as usize],
        )))
    }
}
pub struct RouteLock(Handle);
impl RouteLock {
    pub fn acquire() -> io::Result<Self> {
        let h = unsafe {
            CreateMutexW(
                ptr::null(),
                0,
                wide("Global\\TwinEther.RouteControl.v1").as_ptr(),
            )
        };
        if h.is_null() {
            return Err(io::Error::last_os_error());
        }
        match unsafe { WaitForSingleObject(h, 0) } {
            0 | 0x80 => Ok(Self(h)),
            _ => {
                unsafe {
                    CloseHandle(h);
                }
                Err(io::Error::other("AUTO_SESSION_ACTIVE"))
            }
        }
    }
}
impl Drop for RouteLock {
    fn drop(&mut self) {
        unsafe {
            ReleaseMutex(self.0);
            CloseHandle(self.0);
        }
    }
}
unsafe fn sid_text(sid: Handle) -> io::Result<String> {
    let mut text = ptr::null_mut();
    if unsafe { ConvertSidToStringSidW(sid, &mut text) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let mut len = 0;
    unsafe {
        while *text.add(len) != 0 {
            len += 1;
        }
    }
    let result = unsafe { String::from_utf16_lossy(std::slice::from_raw_parts(text, len)) };
    unsafe {
        LocalFree(text.cast());
    }
    Ok(result)
}
fn logon(process: Handle) -> io::Result<String> {
    let mut token = ptr::null_mut();
    if unsafe { OpenProcessToken(process, 8, &mut token) } == 0 {
        return Err(io::Error::last_os_error());
    }
    let _token = Process(token);
    let mut needed = 0;
    unsafe {
        GetTokenInformation(token, 2, ptr::null_mut(), 0, &mut needed);
    }
    if needed == 0 || needed > 65536 {
        return Err(io::Error::other("TOKEN_INVALID"));
    }
    let mut buffer = vec![0u64; (needed as usize).div_ceil(8)];
    if unsafe { GetTokenInformation(token, 2, buffer.as_mut_ptr().cast(), needed, &mut needed) }
        == 0
    {
        return Err(io::Error::last_os_error());
    }
    let groups = unsafe { &*buffer.as_ptr().cast::<TokenGroups>() };
    for group in unsafe { std::slice::from_raw_parts(&groups.first, groups.count as usize) } {
        if group.attributes & 0xc0000000 == 0xc0000000 {
            return unsafe { sid_text(group.sid) };
        }
    }
    Err(io::Error::other("LOGON_SID_MISSING"))
}
pub fn validate_owner(owner: &Process) -> io::Result<()> {
    if !owner.alive()
        || owner.path()?.canonicalize()? != std::env::current_exe()?.canonicalize()?
        || logon(owner.0)? != logon(unsafe { GetCurrentProcess() })?
    {
        return Err(io::Error::other("OWNER_MISMATCH"));
    }
    Ok(())
}
fn privileged_sid(s: &str) -> bool {
    matches!(
        s,
        "S-1-5-18"
            | "S-1-5-32-544"
            | "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464"
    )
}
/// Audit owner, every effective allow ACE, and every ancestor down from Program Files.
/// A digest alone cannot protect a user-writable executable or its DLL search directory.
pub fn protected_install() -> io::Result<()> {
    use windows::Win32::{
        Foundation::HANDLE,
        System::Com::CoTaskMemFree,
        UI::Shell::{FOLDERID_ProgramFiles, KF_FLAG_DEFAULT, SHGetKnownFolderPath},
    };
    let root = unsafe {
        let raw = SHGetKnownFolderPath(&FOLDERID_ProgramFiles, KF_FLAG_DEFAULT, HANDLE::default())
            .map_err(io::Error::other)?;
        let text = raw.to_string().map_err(io::Error::other);
        CoTaskMemFree(Some(raw.0.cast_const().cast()));
        PathBuf::from(text?)
    };
    let exe = std::env::current_exe()?;
    if !exe.starts_with(&root) {
        return Err(io::Error::other("PROTECTED_INSTALL_REQUIRED"));
    }
    for path in exe.ancestors().take_while(|p| p.starts_with(&root)) {
        audit_path(path)?;
    }
    Ok(())
}
pub fn audit_path(path: &Path) -> io::Result<()> {
    if std::fs::symlink_metadata(path)?.file_attributes() & 0x400 != 0 {
        return Err(io::Error::other("REPARSE_POINT_REFUSED"));
    }
    let mut owner = ptr::null_mut();
    let mut dacl = ptr::null_mut();
    let mut sd = ptr::null_mut();
    let name = wide(&path.to_string_lossy());
    let rc = unsafe {
        GetNamedSecurityInfoW(
            name.as_ptr(),
            1,
            1 | 4,
            &mut owner,
            ptr::null_mut(),
            &mut dacl,
            ptr::null_mut(),
            &mut sd,
        )
    };
    if rc != 0 {
        return Err(io::Error::from_raw_os_error(rc as i32));
    }
    let result = (|| {
        if !privileged_sid(&unsafe { sid_text(owner)? }) || dacl.is_null() {
            return Err(io::Error::other("UNTRUSTED_ACL"));
        }
        let acl = unsafe { &*dacl.cast::<Acl>() };
        for index in 0..acl.count as u32 {
            let mut raw = ptr::null_mut();
            if unsafe { GetAce(dacl, index, &mut raw) } == 0 {
                return Err(io::Error::last_os_error());
            }
            let ace = unsafe { &*raw.cast::<Ace>() };
            if ace.flags & 8 != 0 || ace.kind == 1 {
                continue;
            } // inherit-only / deny
            if ace.kind != 0 {
                return Err(io::Error::other("UNSUPPORTED_ACL"));
            }
            if ace.mask & 0x500d0156 != 0
                && !privileged_sid(&unsafe { sid_text(ptr::addr_of!(ace.sid).cast_mut().cast())? })
            {
                return Err(io::Error::other("USER_WRITABLE_HELPER"));
            }
        }
        Ok(())
    })();
    unsafe {
        LocalFree(sd);
    }
    result
}
pub fn pipe_name(session: &str) -> String {
    format!("\\\\.\\pipe\\TwinEther.Auto.{session}")
}
pub fn server(session: &str, direction: u32) -> io::Result<File> {
    let sid = logon(unsafe { GetCurrentProcess() })?;
    // Exact read/write rights, excluding FILE_CREATE_PIPE_INSTANCE (0x4).
    let sddl = wide(&format!(
        "D:P(A;;GA;;;BA)(A;;GA;;;SY)(A;;0x00120083;;;{sid})"
    ));
    let mut sd = ptr::null_mut();
    if unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            1,
            &mut sd,
            ptr::null_mut(),
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    let sa = SecurityAttributes {
        length: size_of::<SecurityAttributes>() as u32,
        descriptor: sd,
        inherit: 0,
    };
    let handle = unsafe {
        CreateNamedPipeW(
            wide(&pipe_name(session)).as_ptr(),
            direction | 0x80000,
            8,
            1,
            16384,
            16384,
            1000,
            &sa,
        )
    };
    unsafe {
        LocalFree(sd);
    }
    if handle as isize == -1 {
        return Err(io::Error::last_os_error());
    }
    Ok(unsafe { File::from_raw_handle(handle) })
}
pub fn accept(pipe: File, expected: u32) -> io::Result<File> {
    if unsafe { ConnectNamedPipe(pipe.as_raw_handle(), ptr::null_mut()) } == 0
        && io::Error::last_os_error().raw_os_error() != Some(535)
    {
        return Err(io::Error::last_os_error());
    }
    let mut pid = 0;
    if unsafe { GetNamedPipeClientProcessId(pipe.as_raw_handle(), &mut pid) } == 0
        || pid != expected
    {
        return Err(io::Error::other("PIPE_CLIENT_MISMATCH"));
    }
    Ok(pipe)
}
pub fn connect(session: &str, expected: &Process, access: u32) -> io::Result<File> {
    use std::os::windows::fs::OpenOptionsExt;
    let pipe = std::fs::OpenOptions::new()
        .access_mode(0x120080 | access)
        .share_mode(3)
        .security_qos_flags(0x10000)
        .open(pipe_name(session))?;
    let mut pid = 0;
    if unsafe { GetNamedPipeServerProcessId(pipe.as_raw_handle(), &mut pid) } == 0
        || pid != expected.pid()
        || !expected.alive()
    {
        return Err(io::Error::other("PIPE_SERVER_MISMATCH"));
    }
    Ok(pipe)
}
pub fn elevate(args: &str) -> io::Result<Process> {
    use windows::{
        Win32::UI::{
            Shell::{
                SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW,
            },
            WindowsAndMessaging::SW_HIDE,
        },
        core::PCWSTR,
    };
    let exe = wide(&std::env::current_exe()?.to_string_lossy());
    let verb = wide("runas");
    let args = wide(args);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        lpVerb: PCWSTR(verb.as_ptr()),
        lpFile: PCWSTR(exe.as_ptr()),
        lpParameters: PCWSTR(args.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    unsafe { ShellExecuteExW(&mut info) }.map_err(|error| {
        if error.code().0 as u32 & 0xffff == 1223 {
            io::Error::other("UAC_CANCELLED")
        } else {
            io::Error::other(error)
        }
    })?;
    Ok(Process(info.hProcess.0 as Handle))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        sync::mpsc,
        time::{Duration, Instant},
    };
    #[test]
    fn pipe_peer_ids_and_first_instance_are_enforced_without_admin() {
        let session = format!("test-{}", std::process::id());
        let pipe = server(&session, 3).unwrap();
        assert!(
            server(&session, 3).is_err(),
            "pipe squatting must fail closed"
        );
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let mut pipe = accept(pipe, std::process::id()).unwrap();
            let mut b = [0u8; 1];
            pipe.read_exact(&mut b).unwrap();
            pipe.write_all(&b).unwrap();
            tx.send(b).unwrap();
        });
        let owner = Process::open(std::process::id()).unwrap();
        let started = Instant::now();
        let mut client = loop {
            match connect(&session, &owner, 3) {
                Ok(p) => break p,
                Err(e) => {
                    assert!(started.elapsed() < Duration::from_secs(2), "{e}");
                    std::thread::sleep(Duration::from_millis(10));
                }
            }
        };
        client.write_all(b"x").unwrap();
        let mut b = [0u8; 1];
        client.read_exact(&mut b).unwrap();
        assert_eq!(&b, b"x");
        assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), b);
    }
    #[test]
    fn unprotected_build_cannot_open_auto_elevation_path() {
        assert!(protected_install().is_err());
        assert!(audit_path(&std::env::current_exe().unwrap()).is_err());
    }
}
