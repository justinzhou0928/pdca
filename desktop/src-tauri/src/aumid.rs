//! Register this app's notification identity for the current Windows user.
//!
//! Windows resolves a toast's AppUserModelID through `HKCU\Software\Classes\AppUserModelId`.
//! Installed builds get the same ID from their Start menu shortcut; the registry entry keeps
//! notifications working for portable builds too, without administrator rights or an install.

use std::{fs, path::Path};

// Sign-extended predefined handle (HKEY_CURRENT_USER == (HKEY)(LONG)0x80000001).
const HKEY_CURRENT_USER: isize = -2_147_483_647;
const KEY_WRITE: u32 = 0x20006;
const REG_SZ: u32 = 1;
const REG_DWORD: u32 = 4;
const ERROR_SUCCESS: i32 = 0;
const ICON: &[u8] = include_bytes!("../icons/icon.ico");

#[link(name = "advapi32")]
unsafe extern "system" {
    fn RegCreateKeyExW(
        hkey: isize,
        subkey: *const u16,
        reserved: u32,
        class: *mut u16,
        options: u32,
        desired: u32,
        security: *mut core::ffi::c_void,
        result: *mut isize,
        disposition: *mut u32,
    ) -> i32;
    fn RegSetValueExW(
        hkey: isize,
        value_name: *const u16,
        reserved: u32,
        value_type: u32,
        data: *const u8,
        size: u32,
    ) -> i32;
    fn RegCloseKey(hkey: isize) -> i32;
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn set_string(hkey: isize, name: &str, value: &str) -> i32 {
    let name = wide(name);
    let data = wide(value);
    unsafe {
        RegSetValueExW(
            hkey,
            name.as_ptr(),
            0,
            REG_SZ,
            data.as_ptr() as *const u8,
            (data.len() * 2) as u32,
        )
    }
}

fn set_dword(hkey: isize, name: &str, value: u32) -> i32 {
    let name = wide(name);
    let data = value.to_le_bytes();
    unsafe { RegSetValueExW(hkey, name.as_ptr(), 0, REG_DWORD, data.as_ptr(), 4) }
}

/// Best-effort per-user registration; failure is logged by the caller but never blocks startup.
pub fn register(identifier: &str, data_dir: &Path) -> Result<(), String> {
    let icon_path = data_dir.join("icon.ico");
    if fs::read(&icon_path).ok().as_deref() != Some(ICON) {
        fs::write(&icon_path, ICON).map_err(|error| format!("无法写入通知图标：{error}"))?;
    }
    let icon_uri = icon_path.to_string_lossy().into_owned();
    let subkey = wide(&format!("Software\\Classes\\AppUserModelId\\{identifier}"));
    let mut hkey: isize = 0;
    let status = unsafe {
        RegCreateKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            std::ptr::null_mut(),
            0,
            KEY_WRITE,
            std::ptr::null_mut(),
            &mut hkey,
            std::ptr::null_mut(),
        )
    };
    if status != ERROR_SUCCESS {
        return Err(format!("无法创建通知身份注册表项（{status}）"));
    }
    let mut error = None;
    let status = set_string(hkey, "DisplayName", "PDCA 工作台");
    if status != ERROR_SUCCESS {
        error = Some(format!("无法写入通知名称（{status}）"));
    }
    if error.is_none() {
        let status = set_string(hkey, "IconUri", &icon_uri);
        if status != ERROR_SUCCESS {
            error = Some(format!("无法写入通知图标路径（{status}）"));
        }
    }
    if error.is_none() {
        let status = set_dword(hkey, "ShowInSettings", 1);
        if status != ERROR_SUCCESS {
            error = Some(format!("无法写入通知设置项（{status}）"));
        }
    }
    unsafe {
        RegCloseKey(hkey);
    }
    match error {
        Some(error) => Err(error),
        None => Ok(()),
    }
}
