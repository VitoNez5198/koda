pub mod autostart;
pub mod mini_player;
#[cfg(windows)]
pub mod taskbar;
pub mod tray;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::menu::MenuItem;
use tauri::{Manager, Wry};

pub const EVENT_MEDIA_CONTROL: &str = "koda-media-control";
const TRAY_CLICK_DEBOUNCE: Duration = Duration::from_millis(350);

pub struct DesktopState {
    minimize_to_tray: AtomicBool,
    mini_player_enabled: AtomicBool,
    main_inactive: AtomicBool,
    quitting: AtomicBool,
    tray_toggle_item: Mutex<Option<MenuItem<Wry>>>,
    last_tray_click: Mutex<Option<Instant>>,
    mini_player_pos: Mutex<Option<mini_player::SavedPosition>>,
    last_mini_pos_save: Mutex<Option<Instant>>,
    suppress_mini_move_until: Mutex<Option<Instant>>,
    mini_player_style: Mutex<String>,
    mini_player_queue_open: AtomicBool,
    mini_player_queue_dir: Mutex<mini_player::QueueDirection>,
}

impl Default for DesktopState {
    fn default() -> Self {
        Self {
            minimize_to_tray: AtomicBool::new(false),
            mini_player_enabled: AtomicBool::new(false),
            main_inactive: AtomicBool::new(false),
            quitting: AtomicBool::new(false),
            tray_toggle_item: Mutex::new(None),
            last_tray_click: Mutex::new(None),
            mini_player_pos: Mutex::new(None),
            last_mini_pos_save: Mutex::new(None),
            suppress_mini_move_until: Mutex::new(None),
            mini_player_style: Mutex::new("capsule".to_string()),
            mini_player_queue_open: AtomicBool::new(false),
            mini_player_queue_dir: Mutex::new(mini_player::QueueDirection::Up),
        }
    }
}

impl DesktopState {
    pub fn set_minimize_to_tray(&self, enabled: bool) {
        self.minimize_to_tray.store(enabled, Ordering::Relaxed);
    }

    pub fn set_mini_player_enabled(&self, enabled: bool) {
        self.mini_player_enabled.store(enabled, Ordering::Relaxed);
    }

    pub fn is_mini_player_enabled(&self) -> bool {
        self.mini_player_enabled.load(Ordering::Relaxed)
    }

    pub fn set_main_inactive(&self, inactive: bool) -> bool {
        self.main_inactive.swap(inactive, Ordering::Relaxed)
    }

    pub fn is_main_inactive(&self) -> bool {
        self.main_inactive.load(Ordering::Relaxed)
    }

    pub fn should_minimize_to_tray(&self) -> bool {
        !self.quitting.load(Ordering::Relaxed) && self.minimize_to_tray.load(Ordering::Relaxed)
    }

    pub fn mark_quitting(&self) {
        self.quitting.store(true, Ordering::Relaxed);
    }

    pub fn is_quitting(&self) -> bool {
        self.quitting.load(Ordering::Relaxed)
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

    pub fn set_tray_toggle_item(&self, item: MenuItem<Wry>) {
        if let Ok(mut slot) = self.tray_toggle_item.lock() {
            *slot = Some(item);
        }
    }

    pub fn set_tray_playing(&self, is_playing: bool) {
        if let Ok(slot) = self.tray_toggle_item.lock() {
            if let Some(item) = slot.as_ref() {
                let _ = item.set_text(if is_playing { "Pausar" } else { "Reproducir" });
            }
        }
    }

    pub fn get_mini_player_pos(&self) -> Option<mini_player::SavedPosition> {
        self.mini_player_pos.lock().ok().and_then(|g| *g)
    }

    pub fn set_mini_player_pos(&self, pos: mini_player::SavedPosition) {
        if let Ok(mut guard) = self.mini_player_pos.lock() {
            *guard = Some(pos);
        }
    }

    pub fn get_mini_player_style(&self) -> String {
        self.mini_player_style
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| "capsule".to_string())
    }

    pub fn set_mini_player_style(&self, style: &str) {
        if let Ok(mut guard) = self.mini_player_style.lock() {
            *guard = style.to_string();
        }
    }

    pub fn is_mini_player_queue_open(&self) -> bool {
        self.mini_player_queue_open.load(Ordering::Relaxed)
    }

    pub fn set_mini_player_queue_open(&self, open: bool) {
        self.mini_player_queue_open.store(open, Ordering::Relaxed);
    }

    pub fn get_mini_player_queue_dir(&self) -> mini_player::QueueDirection {
        self.mini_player_queue_dir
            .lock()
            .map(|g| *g)
            .unwrap_or(mini_player::QueueDirection::Up)
    }

    pub fn set_mini_player_queue_dir(&self, dir: mini_player::QueueDirection) {
        if let Ok(mut guard) = self.mini_player_queue_dir.lock() {
            *guard = dir;
        }
    }

    pub fn suppress_mini_move_for(&self, duration: Duration) {
        if let Ok(mut guard) = self.suppress_mini_move_until.lock() {
            *guard = Some(Instant::now() + duration);
        }
    }

    pub fn is_mini_move_suppressed(&self) -> bool {
        self.suppress_mini_move_until
            .lock()
            .ok()
            .and_then(|g| *g)
            .is_some_and(|until| Instant::now() < until)
    }

    pub fn should_flush_mini_pos(&self, debounce: Duration) -> bool {
        let now = Instant::now();
        if let Ok(mut guard) = self.last_mini_pos_save.lock() {
            if let Some(prev) = *guard {
                if now.duration_since(prev) < debounce {
                    return false;
                }
            }
            *guard = Some(now);
            return true;
        }
        false
    }
}

pub fn on_main_hidden_or_minimized(app: &tauri::AppHandle) {
    let state = app.state::<DesktopState>();
    let was_inactive = state.set_main_inactive(true);
    if !was_inactive && state.is_mini_player_enabled() && !state.is_quitting() {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = mini_player::show(&handle);
        });
    }
}

pub fn on_main_restored(app: &tauri::AppHandle) {
    let _ = app.state::<DesktopState>().set_main_inactive(false);
    mini_player::hide(app);
}

pub fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        #[cfg(windows)]
        taskbar::ensure_buttons(app);
    }
    on_main_restored(app);
}

pub fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        if visible && !minimized {
            #[cfg(windows)]
            taskbar::mark_hidden(app);
            let _ = window.hide();
            on_main_hidden_or_minimized(app);
        } else {
            show_main_window(app);
        }
    }
}

pub fn handle_window_close_requested(window: &tauri::Window, api: &tauri::CloseRequestApi) {
    let state = window.state::<DesktopState>();
    if window.label() == mini_player::MINI_PLAYER_LABEL {
        if !state.is_quitting() {
            api.prevent_close();
            mini_player::hide(window.app_handle());
        }
        return;
    }
    if window.label() != "main" {
        return;
    }
    mini_player::flush_position(window.app_handle());
    state.mark_quitting();
    for (label, other) in window.app_handle().webview_windows() {
        if label != "main" {
            let _ = other.destroy();
        }
    }
}

pub fn handle_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            handle_window_close_requested(window, api);
        }
        tauri::WindowEvent::Moved(pos) => {
            if window.label() == mini_player::MINI_PLAYER_LABEL {
                mini_player::handle_moved(window, pos);
            }
        }
        tauri::WindowEvent::Resized(size) if window.label() == "main" => {
            let minimized =
                window.is_minimized().unwrap_or(false) || (size.width == 0 && size.height == 0);
            let visible = window.is_visible().unwrap_or(true);
            if minimized || !visible {
                let state = window.state::<DesktopState>();
                if minimized
                    && visible
                    && !state.is_main_inactive()
                    && state.should_minimize_to_tray()
                {
                    #[cfg(windows)]
                    taskbar::mark_hidden(window.app_handle());
                    let _ = window.hide();
                }
                on_main_hidden_or_minimized(window.app_handle());
            } else {
                on_main_restored(window.app_handle());
            }
        }
        tauri::WindowEvent::Focused(true) if window.label() == "main" => {
            let minimized = window.is_minimized().unwrap_or(false);
            let visible = window.is_visible().unwrap_or(false);
            if !minimized && visible {
                on_main_restored(window.app_handle());
            }
        }
        _ => {}
    }
}

pub fn setup_desktop(app: &tauri::App) -> tauri::Result<()> {
    tray::setup(app)?;

    #[cfg(windows)]
    taskbar::init(app);

    if std::env::args().any(|arg| arg == "--minimized") {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.hide();
            app.state::<DesktopState>().set_main_inactive(true);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn sync_desktop_settings(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    minimize_to_tray: bool,
    start_with_windows: bool,
    start_minimized: bool,
    mini_player_enabled: bool,
    mini_player_style: Option<String>,
    update_autostart: bool,
) -> Result<(), String> {
    state.set_minimize_to_tray(minimize_to_tray);
    state.set_mini_player_enabled(mini_player_enabled);
    if let Some(style) = mini_player_style.as_deref() {
        mini_player::set_style(&app, style);
    }

    if !mini_player_enabled {
        mini_player::hide(&app);
    } else if state.is_main_inactive() {
        let _ = mini_player::show(&app);
    }

    if update_autostart {
        autostart::apply_windows_autostart(start_with_windows, start_minimized)?;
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
    tray::update_playback_state(&app, &state, is_playing, &title, &artist);

    #[cfg(windows)]
    taskbar::update_play_state(&app, is_playing);

    Ok(())
}

#[tauri::command]
pub async fn set_mini_player_visible(app: tauri::AppHandle, visible: bool) -> Result<bool, String> {
    if visible {
        mini_player::show(&app)?;
        Ok(true)
    } else {
        mini_player::hide(&app);
        Ok(false)
    }
}

#[tauri::command]
pub fn expand_main_from_mini_player(app: tauri::AppHandle) {
    mini_player::expand_main(&app);
}

#[tauri::command]
pub fn set_mini_player_queue_open(
    app: tauri::AppHandle,
    open: bool,
) -> mini_player::QueueLayoutPayload {
    mini_player::set_queue_open(&app, open)
}

#[tauri::command]
pub fn get_mini_player_queue_layout(app: tauri::AppHandle) -> mini_player::QueueLayoutPayload {
    mini_player::get_queue_layout(&app)
}
