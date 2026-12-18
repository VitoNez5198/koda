use super::{show_main_window, toggle_main_window, DesktopState, EVENT_MEDIA_CONTROL};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

pub const TRAY_ID: &str = "koda-tray";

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

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "tray_show", "Abrir Koda", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let toggle_item = MenuItem::with_id(app, "tray_toggle", "Reproducir", true, None::<&str>)?;
    let prev_item = MenuItem::with_id(app, "tray_prev", "Anterior", true, None::<&str>)?;
    let next_item = MenuItem::with_id(app, "tray_next", "Siguiente", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "tray_quit", "Salir de Koda", true, None::<&str>)?;

    app.state::<DesktopState>()
        .set_tray_toggle_item(toggle_item.clone());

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
                super::mini_player::flush_position(app);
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

pub fn update_playback_state(
    app: &tauri::AppHandle,
    state: &DesktopState,
    is_playing: bool,
    title: &str,
    artist: &str,
) {
    let tooltip = format_tray_tooltip(title, artist);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(&tooltip));
    }
    state.set_tray_playing(is_playing);
}

#[cfg(test)]
mod tests {
    use super::format_tray_tooltip;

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
