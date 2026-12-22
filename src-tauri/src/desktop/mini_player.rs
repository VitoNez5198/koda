use super::DesktopState;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

pub const MINI_PLAYER_LABEL: &str = "mini-player";
pub const EVENT_MINI_PLAYER_VISIBILITY: &str = "koda-mini-player-visibility";
pub const EVENT_MINI_PLAYER_QUEUE_LAYOUT: &str = "koda-mini-player-queue-layout";
const DEFAULT_WIDTH: f64 = 320.0;
const DEFAULT_HEIGHT: f64 = 64.0;
const QUEUE_GAP_LOGICAL: f64 = 8.0;
const SCREEN_MARGIN_PX: i32 = 20;
const POSITION_SAVE_DEBOUNCE: Duration = Duration::from_millis(350);
const PROGRAMMATIC_MOVE_SUPPRESS: Duration = Duration::from_millis(160);
const POSITION_FILENAME: &str = "mini-player-pos.json";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum QueueDirection {
    Up,
    Down,
    Left,
    Right,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueLayoutPayload {
    pub open: bool,
    pub direction: QueueDirection,
}

pub fn normalize_style(style: &str) -> &'static str {
    match style {
        "card" => "card",
        "cover" => "cover",
        _ => "capsule",
    }
}

pub fn size_for_style(style: &str) -> (f64, f64) {
    match normalize_style(style) {
        "card" => (296.0, 106.0),
        "cover" => (168.0, 168.0),
        _ => (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    }
}

pub fn queue_dimensions_for_style(style: &str) -> (f64, f64, bool) {
    match normalize_style(style) {
        "card" => (296.0, 206.0, false),
        "cover" => (236.0, 168.0, true),
        _ => (320.0, 236.0, false),
    }
}

pub fn total_size_for_state(style: &str, queue_open: bool) -> (f64, f64) {
    let (pw, ph) = size_for_style(style);
    if !queue_open {
        return (pw, ph);
    }
    let (qw, qh, horizontal) = queue_dimensions_for_style(style);
    if horizontal {
        (pw + QUEUE_GAP_LOGICAL + qw, ph)
    } else {
        (pw, ph + QUEUE_GAP_LOGICAL + qh)
    }
}

pub fn default_direction_for_style(style: &str) -> QueueDirection {
    if normalize_style(style) == "cover" {
        QueueDirection::Left
    } else {
        QueueDirection::Up
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct SavedPosition {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WorkRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl WorkRect {
    fn contains_point(&self, px: i32, py: i32) -> bool {
        px >= self.x && px < self.x + self.width && py >= self.y && py < self.y + self.height
    }

    fn intersects_rect(&self, rx: i32, ry: i32, rw: i32, rh: i32) -> bool {
        rx < self.x + self.width
            && rx + rw > self.x
            && ry < self.y + self.height
            && ry + rh > self.y
    }

    fn clamp_window(&self, x: i32, y: i32, win_w: i32, win_h: i32) -> SavedPosition {
        let max_x = (self.x + self.width - win_w).max(self.x);
        let max_y = (self.y + self.height - win_h).max(self.y);
        SavedPosition {
            x: x.clamp(self.x, max_x),
            y: y.clamp(self.y, max_y),
        }
    }
}

pub fn default_bottom_right_position(
    work: WorkRect,
    win_w: i32,
    win_h: i32,
    margin: i32,
) -> SavedPosition {
    let raw_x = work.x + work.width - win_w - margin;
    let raw_y = work.y + work.height - win_h - margin;
    work.clamp_window(raw_x, raw_y, win_w, win_h)
}

fn find_monitor_for_rect<'a>(
    pos: SavedPosition,
    monitors: &'a [WorkRect],
    primary: &'a WorkRect,
    win_w: i32,
    win_h: i32,
) -> &'a WorkRect {
    let center_x = pos.x + win_w / 2;
    let center_y = pos.y + win_h / 2;
    monitors
        .iter()
        .find(|m| m.contains_point(center_x, center_y))
        .or_else(|| {
            monitors
                .iter()
                .find(|m| m.intersects_rect(pos.x, pos.y, win_w, win_h))
        })
        .unwrap_or(primary)
}

pub fn clamp_position_to_monitors(
    saved: Option<SavedPosition>,
    monitors: &[WorkRect],
    primary: WorkRect,
    win_w: i32,
    win_h: i32,
    margin: i32,
) -> SavedPosition {
    if let Some(pos) = saved {
        let center_x = pos.x + win_w / 2;
        let center_y = pos.y + win_h / 2;
        if let Some(target) = monitors
            .iter()
            .find(|m| m.contains_point(center_x, center_y))
            .or_else(|| {
                monitors
                    .iter()
                    .find(|m| m.intersects_rect(pos.x, pos.y, win_w, win_h))
            })
        {
            return target.clamp_window(pos.x, pos.y, win_w, win_h);
        }
    }

    default_bottom_right_position(primary, win_w, win_h, margin)
}

pub fn anchor_from_outer(
    outer: SavedPosition,
    style: &str,
    queue_open: bool,
    dir: QueueDirection,
    scale: f64,
) -> SavedPosition {
    if !queue_open {
        return outer;
    }
    let (qw, qh, _) = queue_dimensions_for_style(style);
    let q_offset_x = ((qw + QUEUE_GAP_LOGICAL) * scale).round() as i32;
    let q_offset_y = ((qh + QUEUE_GAP_LOGICAL) * scale).round() as i32;
    match dir {
        QueueDirection::Up => SavedPosition {
            x: outer.x,
            y: outer.y + q_offset_y,
        },
        QueueDirection::Left => SavedPosition {
            x: outer.x + q_offset_x,
            y: outer.y,
        },
        QueueDirection::Down | QueueDirection::Right => outer,
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResolvedWindowLayout {
    pub outer_x: i32,
    pub outer_y: i32,
    pub anchor: SavedPosition,
    pub logical_w: f64,
    pub logical_h: f64,
    pub direction: QueueDirection,
}

pub fn compute_window_layout(
    saved_anchor: Option<SavedPosition>,
    style: &str,
    queue_open: bool,
    monitors: &[WorkRect],
    primary: WorkRect,
    scale: f64,
) -> ResolvedWindowLayout {
    let normalized = normalize_style(style);
    let (pw, ph) = size_for_style(normalized);
    let pw_phys = (pw * scale).round() as i32;
    let ph_phys = (ph * scale).round() as i32;

    let anchor =
        clamp_position_to_monitors(saved_anchor, monitors, primary, pw_phys, ph_phys, SCREEN_MARGIN_PX);

    if !queue_open {
        return ResolvedWindowLayout {
            outer_x: anchor.x,
            outer_y: anchor.y,
            anchor,
            logical_w: pw,
            logical_h: ph,
            direction: default_direction_for_style(normalized),
        };
    }

    let target = find_monitor_for_rect(anchor, monitors, &primary, pw_phys, ph_phys);
    let (qw, qh, horizontal) = queue_dimensions_for_style(normalized);
    let (total_w, total_h) = total_size_for_state(normalized, true);
    let total_w_phys = (total_w * scale).round() as i32;
    let total_h_phys = (total_h * scale).round() as i32;

    let (direction, raw_outer_x, raw_outer_y) = if horizontal {
        let q_offset_x = ((qw + QUEUE_GAP_LOGICAL) * scale).round() as i32;
        let fits_right = anchor.x + total_w_phys <= target.x + target.width;
        let fits_left = anchor.x - q_offset_x >= target.x;
        let dir = if fits_right {
            QueueDirection::Right
        } else if fits_left {
            QueueDirection::Left
        } else {
            let space_right = (target.x + target.width) - (anchor.x + pw_phys);
            let space_left = anchor.x - target.x;
            if space_right >= space_left {
                QueueDirection::Right
            } else {
                QueueDirection::Left
            }
        };
        let ox = if dir == QueueDirection::Left {
            anchor.x - q_offset_x
        } else {
            anchor.x
        };
        (dir, ox, anchor.y)
    } else {
        let q_offset_y = ((qh + QUEUE_GAP_LOGICAL) * scale).round() as i32;
        let fits_down = anchor.y + total_h_phys <= target.y + target.height;
        let fits_up = anchor.y - q_offset_y >= target.y;
        let dir = if fits_up && !fits_down {
            QueueDirection::Up
        } else if fits_down && !fits_up {
            QueueDirection::Down
        } else {
            let space_above = anchor.y - target.y;
            let space_below = (target.y + target.height) - (anchor.y + ph_phys);
            if space_above >= space_below {
                QueueDirection::Up
            } else {
                QueueDirection::Down
            }
        };
        let oy = if dir == QueueDirection::Up {
            anchor.y - q_offset_y
        } else {
            anchor.y
        };
        (dir, anchor.x, oy)
    };

    let clamped_outer = target.clamp_window(raw_outer_x, raw_outer_y, total_w_phys, total_h_phys);
    let final_anchor = anchor_from_outer(clamped_outer, normalized, true, direction, scale);

    ResolvedWindowLayout {
        outer_x: clamped_outer.x,
        outer_y: clamped_outer.y,
        anchor: final_anchor,
        logical_w: total_w,
        logical_h: total_h,
        direction,
    }
}

fn position_file_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(POSITION_FILENAME))
}

fn load_saved_position(app: &AppHandle) -> Option<SavedPosition> {
    let path = position_file_path(app)?;
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str::<SavedPosition>(&raw).ok()
}

fn save_position_to_disk(app: &AppHandle, pos: SavedPosition) {
    let Some(path) = position_file_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&pos) {
        let _ = std::fs::write(path, json);
    }
}

pub fn flush_position(app: &AppHandle) {
    let state = app.state::<DesktopState>();
    let live_anchor = app
        .get_webview_window(MINI_PLAYER_LABEL)
        .filter(|win| win.is_visible().unwrap_or(false))
        .and_then(|win| {
            let pos = win.outer_position().ok()?;
            let scale = win.scale_factor().unwrap_or(1.0);
            let style = state.get_mini_player_style();
            let queue_open = state.is_mini_player_queue_open();
            let dir = state.get_mini_player_queue_dir();
            Some(anchor_from_outer(
                SavedPosition { x: pos.x, y: pos.y },
                &style,
                queue_open,
                dir,
                scale,
            ))
        });

    if let Some(anchor) = live_anchor {
        state.set_mini_player_pos(anchor);
        save_position_to_disk(app, anchor);
    } else if let Some(anchor) = state.get_mini_player_pos() {
        save_position_to_disk(app, anchor);
    }
}

fn notify_visibility(app: &AppHandle, visible: bool) {
    let _ = app.emit(EVENT_MINI_PLAYER_VISIBILITY, visible);
}

fn monitor_to_work_rect(monitor: &tauri::Monitor) -> WorkRect {
    let area = monitor.work_area();
    WorkRect {
        x: area.position.x,
        y: area.position.y,
        width: area.size.width as i32,
        height: area.size.height as i32,
    }
}

fn collect_monitors(app: &AppHandle) -> Option<(Vec<WorkRect>, WorkRect)> {
    let monitors: Vec<WorkRect> = app
        .available_monitors()
        .ok()
        .unwrap_or_default()
        .iter()
        .map(monitor_to_work_rect)
        .collect();

    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| monitor_to_work_rect(&m))
        .or_else(|| monitors.first().copied())?;

    Some((monitors, primary))
}

fn apply_window_layout(app: &AppHandle, window: &WebviewWindow) -> QueueLayoutPayload {
    let state = app.state::<DesktopState>();
    let style = state.get_mini_player_style();
    let queue_open = state.is_mini_player_queue_open();
    let saved_anchor = state
        .get_mini_player_pos()
        .or_else(|| load_saved_position(app));
    let scale = window.scale_factor().unwrap_or(1.0);

    let Some((monitors, primary)) = collect_monitors(app) else {
        let dir = state.get_mini_player_queue_dir();
        let (lw, lh) = total_size_for_state(&style, queue_open);
        let _ = window.set_size(LogicalSize::new(lw, lh));
        let payload = QueueLayoutPayload {
            open: queue_open,
            direction: dir,
        };
        let _ = app.emit(EVENT_MINI_PLAYER_QUEUE_LAYOUT, &payload);
        return payload;
    };

    let layout = compute_window_layout(saved_anchor, &style, queue_open, &monitors, primary, scale);
    state.set_mini_player_queue_dir(layout.direction);
    state.set_mini_player_pos(layout.anchor);
    state.suppress_mini_move_for(PROGRAMMATIC_MOVE_SUPPRESS);

    let _ = window.set_size(LogicalSize::new(layout.logical_w, layout.logical_h));
    let _ = window.set_position(PhysicalPosition::new(layout.outer_x, layout.outer_y));

    let payload = QueueLayoutPayload {
        open: queue_open,
        direction: layout.direction,
    };
    let _ = app.emit(EVENT_MINI_PLAYER_QUEUE_LAYOUT, &payload);
    payload
}

pub fn set_style(app: &AppHandle, style: &str) {
    let normalized = normalize_style(style);
    app.state::<DesktopState>().set_mini_player_style(normalized);

    if let Some(window) = app.get_webview_window(MINI_PLAYER_LABEL) {
        let _ = apply_window_layout(app, &window);
    }
}

pub fn set_queue_open(app: &AppHandle, open: bool) -> QueueLayoutPayload {
    let state = app.state::<DesktopState>();
    state.set_mini_player_queue_open(open);

    if let Some(window) = app.get_webview_window(MINI_PLAYER_LABEL) {
        return apply_window_layout(app, &window);
    }

    let style = state.get_mini_player_style();
    let dir = default_direction_for_style(&style);
    state.set_mini_player_queue_dir(dir);
    QueueLayoutPayload {
        open,
        direction: dir,
    }
}

pub fn get_queue_layout(app: &AppHandle) -> QueueLayoutPayload {
    let state = app.state::<DesktopState>();
    QueueLayoutPayload {
        open: state.is_mini_player_queue_open(),
        direction: state.get_mini_player_queue_dir(),
    }
}

pub fn show(app: &AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(MINI_PLAYER_LABEL) {
        let _ = apply_window_layout(app, &window);
        let _ = window.unminimize();
        let _ = window.show();
        notify_visibility(app, true);
        return Ok(());
    }

    let state = app.state::<DesktopState>();
    let style = state.get_mini_player_style();
    let queue_open = state.is_mini_player_queue_open();
    let (w, h) = total_size_for_state(&style, queue_open);

    let window = WebviewWindowBuilder::new(
        app,
        MINI_PLAYER_LABEL,
        WebviewUrl::App("index.html?window=mini-player".into()),
    )
    .title("Koda Mini")
    .inner_size(w, h)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .visible(false)
    .focused(false)
    .additional_browser_args(crate::WEBVIEW_ADDITIONAL_BROWSER_ARGS)
    .build()
    .map_err(|e| format!("No se pudo crear el mini reproductor: {e}"))?;

    let _ = apply_window_layout(app, &window);
    let _ = window.show();
    notify_visibility(app, true);
    Ok(())
}

pub fn hide(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MINI_PLAYER_LABEL) {
        if window.is_visible().unwrap_or(false) {
            flush_position(app);
            let _ = window.hide();
            notify_visibility(app, false);
        }
    }
}

pub fn expand_main(app: &AppHandle) {
    super::show_main_window(app);
}

pub fn handle_moved(window: &tauri::Window, pos: &PhysicalPosition<i32>) {
    if window.label() != MINI_PLAYER_LABEL {
        return;
    }
    if !window.is_visible().unwrap_or(false) {
        return;
    }
    let app = window.app_handle();
    let state = app.state::<DesktopState>();
    if state.is_mini_move_suppressed() {
        return;
    }

    let scale = window.scale_factor().unwrap_or(1.0);
    let style = state.get_mini_player_style();
    let queue_open = state.is_mini_player_queue_open();
    let dir = state.get_mini_player_queue_dir();
    let anchor = anchor_from_outer(
        SavedPosition { x: pos.x, y: pos.y },
        &style,
        queue_open,
        dir,
        scale,
    );

    state.set_mini_player_pos(anchor);
    if state.should_flush_mini_pos(POSITION_SAVE_DEBOUNCE) {
        save_position_to_disk(app, anchor);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        clamp_position_to_monitors, compute_window_layout, default_bottom_right_position,
        size_for_style, total_size_for_state, QueueDirection, SavedPosition, WorkRect,
    };

    #[test]
    fn size_for_style_returns_expected_dimensions() {
        assert_eq!(size_for_style("capsule"), (320.0, 64.0));
        assert_eq!(size_for_style("card"), (296.0, 106.0));
        assert_eq!(size_for_style("cover"), (168.0, 168.0));
        assert_eq!(size_for_style("unknown"), (320.0, 64.0));
        assert_eq!(total_size_for_state("capsule", true), (320.0, 308.0));
        assert_eq!(total_size_for_state("card", true), (296.0, 320.0));
        assert_eq!(total_size_for_state("cover", true), (412.0, 168.0));
    }

    #[test]
    fn default_bottom_right_respects_work_area_and_margin() {
        let work = WorkRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };
        assert_eq!(
            default_bottom_right_position(work, 320, 64, 20),
            SavedPosition { x: 1580, y: 956 }
        );
    }

    #[test]
    fn clamp_keeps_valid_saved_position_inside_monitor() {
        let primary = WorkRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };
        let secondary = WorkRect {
            x: 1920,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let monitors = [primary, secondary];

        assert_eq!(
            clamp_position_to_monitors(
                Some(SavedPosition { x: 2100, y: 300 }),
                &monitors,
                primary,
                320,
                64,
                20
            ),
            SavedPosition { x: 2100, y: 300 }
        );

        assert_eq!(
            clamp_position_to_monitors(
                Some(SavedPosition { x: 3700, y: 1050 }),
                &monitors,
                primary,
                320,
                64,
                20
            ),
            SavedPosition { x: 3520, y: 1016 }
        );
    }

    #[test]
    fn clamp_falls_back_to_primary_when_saved_monitor_disconnected() {
        let primary = WorkRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };
        let monitors = [primary];

        assert_eq!(
            clamp_position_to_monitors(
                Some(SavedPosition { x: 2500, y: 400 }),
                &monitors,
                primary,
                320,
                64,
                20
            ),
            SavedPosition { x: 1580, y: 956 }
        );
    }

    #[test]
    fn vertical_queue_opens_up_when_near_bottom_and_preserves_anchor() {
        let primary = WorkRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };
        let bottom_anchor = SavedPosition { x: 1580, y: 956 };
        let layout = compute_window_layout(
            Some(bottom_anchor),
            "capsule",
            true,
            &[primary],
            primary,
            1.0,
        );
        assert_eq!(layout.direction, QueueDirection::Up);
        assert_eq!(layout.anchor, bottom_anchor);
        assert_eq!(layout.outer_x, 1580);
        assert_eq!(layout.outer_y, 956 - (236 + 8));
        assert_eq!((layout.logical_w, layout.logical_h), (320.0, 308.0));
    }

    #[test]
    fn vertical_queue_opens_down_when_near_top() {
        let primary = WorkRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };
        let top_anchor = SavedPosition { x: 1580, y: 24 };
        let layout =
            compute_window_layout(Some(top_anchor), "card", true, &[primary], primary, 1.0);
        assert_eq!(layout.direction, QueueDirection::Down);
        assert_eq!(layout.anchor, top_anchor);
        assert_eq!(layout.outer_x, 1580);
        assert_eq!(layout.outer_y, 24);
        assert_eq!((layout.logical_w, layout.logical_h), (296.0, 320.0));
    }

    #[test]
    fn cover_queue_opens_left_when_near_right_edge_and_right_when_near_left() {
        let primary = WorkRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1040,
        };

        let right_anchor = SavedPosition { x: 1732, y: 852 };
        let right_layout =
            compute_window_layout(Some(right_anchor), "cover", true, &[primary], primary, 1.0);
        assert_eq!(right_layout.direction, QueueDirection::Left);
        assert_eq!(right_layout.anchor, right_anchor);
        assert_eq!(right_layout.outer_x, 1732 - (236 + 8));
        assert_eq!(right_layout.outer_y, 852);

        let left_anchor = SavedPosition { x: 24, y: 852 };
        let left_layout =
            compute_window_layout(Some(left_anchor), "cover", true, &[primary], primary, 1.0);
        assert_eq!(left_layout.direction, QueueDirection::Right);
        assert_eq!(left_layout.anchor, left_anchor);
        assert_eq!(left_layout.outer_x, 24);
        assert_eq!(left_layout.outer_y, 852);
    }
}
