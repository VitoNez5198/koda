use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, Wry};

pub const TRAY_ID: &str = "koda-tray";
pub const EVENT_MEDIA_CONTROL: &str = "koda-media-control";
const TRAY_CLICK_DEBOUNCE: Duration = Duration::from_millis(350);

pub struct DesktopState {
    minimize_to_tray: AtomicBool,
    quitting: AtomicBool,
    tray_toggle_item: Mutex<Option<MenuItem<Wry>>>,
    last_tray_click: Mutex<Option<Instant>>,
}

impl Default for DesktopState {
    fn default() -> Self {
        Self {
            minimize_to_tray: AtomicBool::new(true),
            quitting: AtomicBool::new(false),
            tray_toggle_item: Mutex::new(None),
            last_tray_click: Mutex::new(None),
        }
    }
}

impl DesktopState {
    pub fn set_minimize_to_tray(&self, enabled: bool) {
        self.minimize_to_tray.store(enabled, Ordering::Relaxed);
    }

    pub fn should_minimize_to_tray(&self) -> bool {
        !self.quitting.load(Ordering::Relaxed) && self.minimize_to_tray.load(Ordering::Relaxed)
    }

    pub fn mark_quitting(&self) {
        self.quitting.store(true, Ordering::Relaxed);
    }

    pub fn should_handle_tray_click(&self) -> bool {
        let now = Instant::now();
        if let Ok(mut guard) = self.last_tray_click.lock() {
            if let Some(prev) = *guard {
                if now.duration_since(prev) < TRAY_CLICK_DEBOUNCE {
                    return false;
                }
            }
            *guard = Some(now);
        }
        true
    }
}

pub fn format_autostart_command(exe_path: &str, start_minimized: bool) -> String {
    if start_minimized {
        format!("\"{exe_path}\" --minimized")
    } else {
        format!("\"{exe_path}\"")
    }
}

pub fn format_tray_tooltip(title: &str, artist: &str) -> String {
    let clean_title = title.trim();
    let clean_artist = artist.trim();
    let raw = if clean_title.is_empty() {
        "Koda".to_string()
    } else if clean_artist.is_empty() {
        format!("Koda — {clean_title}")
    } else {
        format!("Koda — {clean_title} · {clean_artist}")
    };

    const MAX_CHARS: usize = 120;
    if raw.chars().count() <= MAX_CHARS {
        return raw;
    }
    let truncated: String = raw.chars().take(MAX_CHARS - 1).collect();
    format!("{truncated}…")
}

pub fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        #[cfg(windows)]
        taskbar::ensure_buttons(app);
    }
}

pub fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        if visible && !minimized {
            #[cfg(windows)]
            taskbar::mark_hidden(app);
            let _ = window.hide();
        } else {
            show_main_window(app);
        }
    }
}

pub fn handle_window_close_requested(window: &tauri::Window, api: &tauri::CloseRequestApi) {
    if window.label() != "main" {
        return;
    }
    let state = window.state::<DesktopState>();
    if state.should_minimize_to_tray() {
        api.prevent_close();
        #[cfg(windows)]
        taskbar::mark_hidden(window.app_handle());
        let _ = window.hide();
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "tray_show", "Abrir Koda", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let toggle_item = MenuItem::with_id(app, "tray_toggle", "Reproducir", true, None::<&str>)?;
    let prev_item = MenuItem::with_id(app, "tray_prev", "Anterior", true, None::<&str>)?;
    let next_item = MenuItem::with_id(app, "tray_next", "Siguiente", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "tray_quit", "Salir de Koda", true, None::<&str>)?;

    if let Ok(mut slot) = app.state::<DesktopState>().tray_toggle_item.lock() {
        *slot = Some(toggle_item.clone());
    }

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &sep1,
            &toggle_item,
            &prev_item,
            &next_item,
            &sep2,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Koda")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray_show" => show_main_window(app),
            "tray_toggle" => {
                let _ = app.emit(EVENT_MEDIA_CONTROL, "toggle");
            }
            "tray_prev" => {
                let _ = app.emit(EVENT_MEDIA_CONTROL, "prev");
            }
            "tray_next" => {
                let _ = app.emit(EVENT_MEDIA_CONTROL, "next");
            }
            "tray_quit" => {
                app.state::<DesktopState>().mark_quitting();
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } => {
                let app = tray.app_handle();
                if app.state::<DesktopState>().should_handle_tray_click() {
                    toggle_main_window(app);
                }
            }
            TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn setup_desktop(app: &tauri::App) -> tauri::Result<()> {
    setup_tray(app)?;

    #[cfg(windows)]
    taskbar::init(app);

    if std::env::args().any(|arg| arg == "--minimized") {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.hide();
        }
    }

    Ok(())
}

#[cfg(windows)]
fn apply_windows_autostart(enable: bool, start_minimized: bool) -> Result<(), String> {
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
fn apply_windows_autostart(_enable: bool, _start_minimized: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub fn sync_desktop_settings(
    state: tauri::State<'_, DesktopState>,
    minimize_to_tray: bool,
    start_with_windows: bool,
    start_minimized: bool,
    update_autostart: bool,
) -> Result<(), String> {
    state.set_minimize_to_tray(minimize_to_tray);
    if update_autostart {
        apply_windows_autostart(start_with_windows, start_minimized)?;
    }
    Ok(())
}

#[tauri::command]
pub fn sync_native_playback_state(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    is_playing: bool,
    title: String,
    artist: String,
) -> Result<(), String> {
    let tooltip = format_tray_tooltip(&title, &artist);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(&tooltip));
    }

    if let Ok(slot) = state.tray_toggle_item.lock() {
        if let Some(item) = slot.as_ref() {
            let _ = item.set_text(if is_playing { "Pausar" } else { "Reproducir" });
        }
    }

    #[cfg(windows)]
    taskbar::update_play_state(&app, is_playing);

    Ok(())
}

#[cfg(windows)]
mod taskbar {
    use super::EVENT_MEDIA_CONTROL;
    use std::cell::RefCell;
    use std::ffi::c_void;
    use std::panic::{self, AssertUnwindSafe};
    use std::sync::atomic::{AtomicU32, Ordering};
    use tauri::{Emitter, Manager};
    use windows::core::w;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, TRUE, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CreateBitmap, CreateDIBSection, DeleteObject,
        DIB_RGB_COLORS, HBITMAP, HDC,
    };
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
    };
    use windows::Win32::UI::Shell::{
        DefSubclassProc, ITaskbarList3, RemoveWindowSubclass, SetWindowSubclass, THBF_ENABLED,
        THBN_CLICKED, THB_FLAGS, THB_ICON, THB_TOOLTIP, THUMBBUTTON, TaskbarList,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, DestroyIcon, HICON, ICONINFO, RegisterWindowMessageW, WM_COMMAND,
        WM_NCDESTROY,
    };

    const BTN_PREV: u32 = 1001;
    const BTN_TOGGLE: u32 = 1002;
    const BTN_NEXT: u32 = 1003;
    const SUBCLASS_ID: usize = 0x4B4F_4441;

    static TASKBAR_CREATED_MSG: AtomicU32 = AtomicU32::new(0);

    thread_local! {
        static TASKBAR: RefCell<Option<TaskbarController>> = const { RefCell::new(None) };
    }

    #[derive(Clone, Copy)]
    enum GlyphKind {
        Prev,
        Play,
        Pause,
        Next,
    }

    #[derive(Clone, Copy)]
    struct TaskbarIcons {
        prev: HICON,
        play: HICON,
        pause: HICON,
        next: HICON,
    }

    impl TaskbarIcons {
        fn destroy(self) {
            unsafe {
                for icon in [self.prev, self.play, self.pause, self.next] {
                    if !icon.is_invalid() {
                        let _ = DestroyIcon(icon);
                    }
                }
            }
        }
    }

    struct TaskbarController {
        app: tauri::AppHandle,
        hwnd: HWND,
        list: ITaskbarList3,
        icons: TaskbarIcons,
        buttons_added: bool,
        is_playing: bool,
    }

    fn point_in_triangle(
        px: f32,
        py: f32,
        ax: f32,
        ay: f32,
        bx: f32,
        by: f32,
        cx: f32,
        cy: f32,
    ) -> bool {
        let d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
        let d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
        let d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
        let has_neg = d1 < 0.0 || d2 < 0.0 || d3 < 0.0;
        let has_pos = d1 > 0.0 || d2 > 0.0 || d3 > 0.0;
        !(has_neg && has_pos)
    }

    fn in_rect(px: f32, py: f32, x0: f32, y0: f32, x1: f32, y1: f32) -> bool {
        px >= x0 && px <= x1 && py >= y0 && py <= y1
    }

    fn sample_glyph(kind: GlyphKind, x: f32, y: f32) -> bool {
        match kind {
            GlyphKind::Prev => {
                in_rect(x, y, 0.21, 0.24, 0.30, 0.76)
                    || point_in_triangle(x, y, 0.33, 0.50, 0.77, 0.23, 0.77, 0.77)
            }
            GlyphKind::Play => point_in_triangle(x, y, 0.30, 0.20, 0.80, 0.50, 0.30, 0.80),
            GlyphKind::Pause => {
                in_rect(x, y, 0.24, 0.22, 0.41, 0.78) || in_rect(x, y, 0.59, 0.22, 0.76, 0.78)
            }
            GlyphKind::Next => {
                point_in_triangle(x, y, 0.23, 0.23, 0.67, 0.50, 0.23, 0.77)
                    || in_rect(x, y, 0.70, 0.24, 0.79, 0.76)
            }
        }
    }

    fn create_glyph_icon(kind: GlyphKind) -> HICON {
        const SIZE: i32 = 32;
        const SS: usize = 4;

        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: SIZE,
                biHeight: -SIZE,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        unsafe {
            let mut bits_ptr: *mut c_void = std::ptr::null_mut();
            let hbm_color: HBITMAP = match CreateDIBSection(
                Some(HDC::default()),
                &bmi,
                DIB_RGB_COLORS,
                &mut bits_ptr,
                None,
                0,
            ) {
                Ok(bmp) => bmp,
                Err(_) => return HICON::default(),
            };

            if bits_ptr.is_null() {
                let _ = DeleteObject(hbm_color.into());
                return HICON::default();
            }

            let pixel_count = (SIZE * SIZE) as usize;
            let pixels = std::slice::from_raw_parts_mut(bits_ptr as *mut u32, pixel_count);
            for py in 0..SIZE {
                for px in 0..SIZE {
                    let mut hits = 0u32;
                    for sy in 0..SS {
                        for sx in 0..SS {
                            let fx = (px as f32 + (sx as f32 + 0.5) / SS as f32) / SIZE as f32;
                            let fy = (py as f32 + (sy as f32 + 0.5) / SS as f32) / SIZE as f32;
                            if sample_glyph(kind, fx, fy) {
                                hits += 1;
                            }
                        }
                    }
                    let alpha = ((hits * 255) / (SS * SS) as u32) as u8;
                    let a = alpha as u32;
                    // BGRA premultiplicado blanco puro
                    pixels[(py * SIZE + px) as usize] = (a << 24) | (a << 16) | (a << 8) | a;
                }
            }

            let hbm_mask = CreateBitmap(SIZE, SIZE, 1, 1, None);
            let info = ICONINFO {
                fIcon: TRUE,
                xHotspot: 0,
                yHotspot: 0,
                hbmMask: hbm_mask,
                hbmColor: hbm_color,
            };
            let icon = CreateIconIndirect(&info).unwrap_or_default();

            let _ = DeleteObject(hbm_mask.into());
            let _ = DeleteObject(hbm_color.into());
            icon
        }
    }

    fn write_tooltip(dst: &mut [u16; 260], text: &str) {
        dst.fill(0);
        for (idx, code) in text.encode_utf16().take(259).enumerate() {
            dst[idx] = code;
        }
    }

    fn make_button(id: u32, icon: HICON, tip: &str) -> THUMBBUTTON {
        let mut btn = THUMBBUTTON {
            dwMask: THB_FLAGS | THB_ICON | THB_TOOLTIP,
            iId: id,
            iBitmap: 0,
            hIcon: icon,
            szTip: [0; 260],
            dwFlags: THBF_ENABLED,
        };
        write_tooltip(&mut btn.szTip, tip);
        btn
    }

    fn create_taskbar_list() -> Option<ITaskbarList3> {
        unsafe {
            let list: ITaskbarList3 =
                match CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER) {
                    Ok(instance) => instance,
                    Err(_) => {
                        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                        CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER).ok()?
                    }
                };
            if list.HrInit().is_err() {
                return None;
            }
            Some(list)
        }
    }

    fn toggle_icon(icons: TaskbarIcons, is_playing: bool) -> (HICON, &'static str) {
        if is_playing {
            (icons.pause, "Pausar")
        } else {
            (icons.play, "Reproducir")
        }
    }

    fn apply_add_buttons(
        list: &ITaskbarList3,
        hwnd: HWND,
        icons: TaskbarIcons,
        is_playing: bool,
    ) -> bool {
        let (toggle_icon, toggle_tip) = toggle_icon(icons, is_playing);
        let buttons = [
            make_button(BTN_PREV, icons.prev, "Anterior"),
            make_button(BTN_TOGGLE, toggle_icon, toggle_tip),
            make_button(BTN_NEXT, icons.next, "Siguiente"),
        ];
        unsafe { list.ThumbBarAddButtons(hwnd, &buttons).is_ok() }
    }

    fn apply_update_toggle(
        list: &ITaskbarList3,
        hwnd: HWND,
        icons: TaskbarIcons,
        is_playing: bool,
    ) -> bool {
        let (toggle_icon, toggle_tip) = toggle_icon(icons, is_playing);
        let buttons = [make_button(BTN_TOGGLE, toggle_icon, toggle_tip)];
        unsafe { list.ThumbBarUpdateButtons(hwnd, &buttons).is_ok() }
    }

    fn sync_buttons_without_holding_borrow(recreate_list: bool) {
        let snapshot = TASKBAR.with(|cell| {
            let Ok(mut slot) = cell.try_borrow_mut() else {
                return None;
            };
            let ctrl = slot.as_mut()?;
            if recreate_list {
                ctrl.buttons_added = false;
            }
            if ctrl.buttons_added {
                return None;
            }
            Some((ctrl.hwnd, ctrl.list.clone(), ctrl.icons, ctrl.is_playing))
        });

        let Some((hwnd, mut list, icons, is_playing)) = snapshot else {
            return;
        };

        let fresh_list = if recreate_list {
            create_taskbar_list()
        } else {
            None
        };
        if let Some(ref fresh) = fresh_list {
            list = fresh.clone();
        }

        let added = apply_add_buttons(&list, hwnd, icons, is_playing);

        TASKBAR.with(|cell| {
            if let Ok(mut slot) = cell.try_borrow_mut() {
                if let Some(ctrl) = slot.as_mut() {
                    if let Some(fresh) = fresh_list {
                        ctrl.list = fresh;
                    }
                    ctrl.buttons_added = added;
                }
            }
        });
    }

    unsafe extern "system" fn subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _uid_subclass: usize,
        _ref_data: usize,
    ) -> LRESULT {
        let result = panic::catch_unwind(AssertUnwindSafe(|| {
            let created_msg = TASKBAR_CREATED_MSG.load(Ordering::Relaxed);
            if created_msg != 0 && msg == created_msg {
                sync_buttons_without_holding_borrow(true);
                return unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) };
            }

            if msg == WM_COMMAND {
                let code = ((wparam.0 >> 16) & 0xffff) as u32;
                if code == THBN_CLICKED {
                    let id = (wparam.0 & 0xffff) as u32;
                    let action = match id {
                        BTN_PREV => Some("prev"),
                        BTN_TOGGLE => Some("toggle"),
                        BTN_NEXT => Some("next"),
                        _ => None,
                    };
                    if let Some(action) = action {
                        let app_handle = TASKBAR.with(|cell| {
                            cell.try_borrow()
                                .ok()
                                .and_then(|slot| slot.as_ref().map(|c| c.app.clone()))
                        });
                        if let Some(app) = app_handle {
                            let _ = app.emit(EVENT_MEDIA_CONTROL, action);
                        }
                        return LRESULT(0);
                    }
                }
            } else if msg == WM_NCDESTROY {
                let removed = TASKBAR.with(|cell| {
                    cell.try_borrow_mut()
                        .ok()
                        .and_then(|mut slot| slot.take())
                });
                unsafe {
                    let _ = RemoveWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID);
                }
                if let Some(ctrl) = removed {
                    ctrl.icons.destroy();
                }
            }

            unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
        }));

        match result {
            Ok(lres) => lres,
            Err(_) => unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) },
        }
    }

    pub fn init(app: &tauri::App) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let Ok(raw_hwnd) = window.hwnd() else {
            return;
        };
        let hwnd = HWND(raw_hwnd.0 as *mut c_void);
        let Some(list) = create_taskbar_list() else {
            return;
        };

        let icons = TaskbarIcons {
            prev: create_glyph_icon(GlyphKind::Prev),
            play: create_glyph_icon(GlyphKind::Play),
            pause: create_glyph_icon(GlyphKind::Pause),
            next: create_glyph_icon(GlyphKind::Next),
        };

        let created_msg = unsafe { RegisterWindowMessageW(w!("TaskbarButtonCreated")) };
        TASKBAR_CREATED_MSG.store(created_msg, Ordering::Relaxed);

        let buttons_added = apply_add_buttons(&list, hwnd, icons, false);
        let controller = TaskbarController {
            app: app.handle().clone(),
            hwnd,
            list,
            icons,
            buttons_added,
            is_playing: false,
        };

        TASKBAR.with(|cell| {
            if let Ok(mut slot) = cell.try_borrow_mut() {
                *slot = Some(controller);
            }
        });

        unsafe {
            let _ = SetWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID, 0);
        }
    }

    pub fn mark_hidden(app: &tauri::AppHandle) {
        let _ = app.run_on_main_thread(|| {
            TASKBAR.with(|cell| {
                if let Ok(mut slot) = cell.try_borrow_mut() {
                    if let Some(ctrl) = slot.as_mut() {
                        ctrl.buttons_added = false;
                    }
                }
            });
        });
    }

    pub fn ensure_buttons(app: &tauri::AppHandle) {
        let _ = app.run_on_main_thread(|| {
            sync_buttons_without_holding_borrow(false);
        });
    }

    pub fn update_play_state(app: &tauri::AppHandle, is_playing: bool) {
        let _ = app.run_on_main_thread(move || {
            let snapshot = TASKBAR.with(|cell| {
                let Ok(mut slot) = cell.try_borrow_mut() else {
                    return None;
                };
                let ctrl = slot.as_mut()?;
                ctrl.is_playing = is_playing;
                Some((
                    ctrl.hwnd,
                    ctrl.list.clone(),
                    ctrl.icons,
                    ctrl.buttons_added,
                ))
            });

            let Some((hwnd, list, icons, buttons_added)) = snapshot else {
                return;
            };

            if !buttons_added {
                let added = apply_add_buttons(&list, hwnd, icons, is_playing);
                if added {
                    TASKBAR.with(|cell| {
                        if let Ok(mut slot) = cell.try_borrow_mut() {
                            if let Some(ctrl) = slot.as_mut() {
                                ctrl.buttons_added = true;
                            }
                        }
                    });
                }
            } else {
                let _ = apply_update_toggle(&list, hwnd, icons, is_playing);
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::{format_autostart_command, format_tray_tooltip};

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

    #[test]
    fn tray_tooltip_handles_empty_and_truncation() {
        assert_eq!(format_tray_tooltip("", ""), "Koda");
        assert_eq!(format_tray_tooltip("The Feels", ""), "Koda — The Feels");
        assert_eq!(
            format_tray_tooltip("The Feels", "TWICE"),
            "Koda — The Feels · TWICE"
        );
        let long_title = "A".repeat(140);
        let tooltip = format_tray_tooltip(&long_title, "Artista");
        assert_eq!(tooltip.chars().count(), 120);
        assert!(tooltip.ends_with('…'));
    }
}
