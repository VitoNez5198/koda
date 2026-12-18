pub fn format_autostart_command(exe_path: &str, start_minimized: bool) -> String {
    if start_minimized {
        format!("\"{exe_path}\" --minimized")
    } else {
        format!("\"{exe_path}\"")
    }
}

#[cfg(windows)]
pub fn apply_windows_autostart(enable: bool, start_minimized: bool) -> Result<(), String> {
    use windows::core::w;
    use windows::Win32::Foundation::ERROR_FILE_NOT_FOUND;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    let subkey = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let value_name = w!("Koda");
    let mut hkey = HKEY::default();

    unsafe {
        let open_err = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            subkey,
            None,
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE,
            None,
            &mut hkey,
            None,
        );
        if open_err.is_err() {
            return Err(format!(
                "No se pudo abrir la clave de inicio de Windows: {:?}",
                open_err
            ));
        }

        let result = if enable {
            let exe = std::env::current_exe()
                .map_err(|e| format!("No se pudo obtener la ruta del ejecutable: {e}"))?;
            let exe_str = exe.to_string_lossy();
            let cmd = format_autostart_command(&exe_str, start_minimized);
            let mut wide: Vec<u16> = cmd.encode_utf16().collect();
            wide.push(0);
            let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            let set_err = RegSetValueExW(hkey, value_name, None, REG_SZ, Some(bytes));
            if set_err.is_err() {
                Err(format!(
                    "No se pudo guardar el inicio automático en Windows: {:?}",
                    set_err
                ))
            } else {
                Ok(())
            }
        } else {
            let del_err = RegDeleteValueW(hkey, value_name);
            if del_err.is_ok() || del_err == ERROR_FILE_NOT_FOUND {
                Ok(())
            } else {
                Err(format!(
                    "No se pudo quitar el inicio automático de Windows: {:?}",
                    del_err
                ))
            }
        };

        let _ = RegCloseKey(hkey);
        result
    }
}

#[cfg(not(windows))]
pub fn apply_windows_autostart(_enable: bool, _start_minimized: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::format_autostart_command;

    #[test]
    fn autostart_command_formats_normal_and_minimized() {
        let exe = r"C:\Users\victor\AppData\Local\Koda\Koda.exe";
        assert_eq!(
            format_autostart_command(exe, false),
            r#""C:\Users\victor\AppData\Local\Koda\Koda.exe""#
        );
        assert_eq!(
            format_autostart_command(exe, true),
            r#""C:\Users\victor\AppData\Local\Koda\Koda.exe" --minimized"#
        );
    }
}
