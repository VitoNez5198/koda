use crate::auth;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, State, Url};
use tokio::process::Command;

const CREATE_NO_WINDOW: u32 = 0x08000000;
const STREAM_TTL: Duration = Duration::from_secs(25 * 60);
const VISITOR_TTL: Duration = Duration::from_secs(30 * 60);

static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static PING_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static VISITOR_CACHE: OnceLock<tokio::sync::RwLock<Option<(String, Instant)>>> = OnceLock::new();

fn shared_client() -> &'static reqwest::Client {
    HTTP_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

fn ping_client() -> &'static reqwest::Client {
    PING_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[derive(Default)]
pub struct StreamCache {
    entries: Mutex<HashMap<(String, String), (String, Option<u64>, Option<String>, Instant)>>,
}

#[derive(Default)]
pub struct LyricsCache {
    entries: Mutex<HashMap<(String, u64), YtmLyricsResult>>,
}

#[derive(Default)]
pub struct TrackInfoCache(pub tokio::sync::Mutex<HashMap<String, YtmTrackInfo>>);

#[derive(Default)]
pub struct ArtistPageCache(pub tokio::sync::Mutex<HashMap<String, YtmArtistPage>>);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmLyricLine {
    pub time_sec: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmLyricsResult {
    pub synced: bool,
    pub source: String,
    pub lines: Vec<YtmLyricLine>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmTrack {
    pub id: String,
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_sec: u64,
    pub thumbnail_url: Option<String>,
    pub playlist_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_browse_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album_browse_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub set_video_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmArtistLink {
    pub name: String,
    pub browse_id: Option<String>,
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmTrackInfo {
    pub video_id: String,
    pub title: String,
    pub artists: Vec<YtmArtistLink>,
    pub artist_name: String,
    pub artist_browse_id: Option<String>,
    pub artist_subtitle: Option<String>,
    pub artist_thumbnail_url: Option<String>,
    pub artist_bio: Option<String>,
    pub album_name: Option<String>,
    pub album_browse_id: Option<String>,
    pub album_subtitle: Option<String>,
    pub album_thumbnail_url: Option<String>,
    pub genre: Option<String>,
    pub year: Option<u32>,
    pub duration_sec: u64,
    pub track_url: String,
    pub artist_url: Option<String>,
    pub album_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmCard {
    pub id: String,
    pub browse_id: String,
    pub title: String,
    pub subtitle: String,
    pub category: String,
    pub thumbnail_url: Option<String>,
    pub pinned_likes: bool,
    #[serde(default)]
    pub editable: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmTopResult {
    pub title: String,
    pub subtitle: String,
    pub kind: String,
    pub thumbnail_url: Option<String>,
    pub video_id: Option<String>,
    pub browse_id: Option<String>,
    pub sub_tracks: Vec<YtmTrack>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmSearchMoreItem {
    pub kind: String,
    pub card: Option<YtmCard>,
    pub track: Option<YtmTrack>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmSearchResult {
    pub top_result: Option<YtmTopResult>,
    pub songs: Vec<YtmTrack>,
    pub albums: Vec<YtmCard>,
    pub playlists: Vec<YtmCard>,
    pub artists: Vec<YtmCard>,
    pub videos: Vec<YtmTrack>,
    pub more_results: Vec<YtmSearchMoreItem>,
    pub continuation_token: Option<String>,
    pub visitor_data: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmLibraryResult {
    pub connected: bool,
    pub playlists: Vec<YtmCard>,
    pub albums: Vec<YtmCard>,
    pub artists: Vec<YtmCard>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmHomeShelfItem {
    pub kind: String,
    pub card: Option<YtmCard>,
    pub track: Option<YtmTrack>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmHomeShelf {
    pub id: String,
    pub title: String,
    pub layout: String,
    pub items: Vec<YtmHomeShelfItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmHomeResult {
    pub quick_picks: Vec<YtmTrack>,
    pub mixes: Vec<YtmCard>,
    pub shelves: Vec<YtmHomeShelf>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmHistorySection {
    pub title: String,
    pub tracks: Vec<YtmTrack>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmHistoryResult {
    pub connected: bool,
    pub sections: Vec<YtmHistorySection>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmPlaylistDetail {
    pub browse_id: String,
    pub title: String,
    pub subtitle: String,
    pub thumbnail_url: Option<String>,
    pub tracks: Vec<YtmTrack>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_browse_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default)]
    pub editable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub privacy: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmPlaylistAddedItem {
    pub video_id: String,
    pub set_video_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmArtistTrack {
    pub track: YtmTrack,
    pub play_count_text: Option<String>,
    pub play_count_score: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmArtistCard {
    pub id: String,
    pub browse_id: String,
    pub title: String,
    pub subtitle: String,
    pub category: String,
    pub thumbnail_url: Option<String>,
    pub year: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmArtistShelf {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub more_browse_id: Option<String>,
    pub more_params: Option<String>,
    pub items: Vec<YtmArtistCard>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmArtistPage {
    pub browse_id: String,
    pub name: String,
    pub description: Option<String>,
    pub monthly_listeners: Option<String>,
    pub subscribers: Option<String>,
    pub banner_url: Option<String>,
    pub avatar_url: Option<String>,
    pub top_songs: Vec<YtmArtistTrack>,
    pub songs_browse_id: Option<String>,
    pub songs_params: Option<String>,
    pub shelves: Vec<YtmArtistShelf>,
    #[serde(default)]
    pub subscribed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedStream {
    pub url: String,
    pub quality_label: String,
    pub duration_sec: Option<u64>,
    pub thumbnail_url: Option<String>,
}

async fn send_innertube_once(
    app: &AppHandle,
    url: &str,
    payload: &Value,
) -> Result<(reqwest::Response, bool), String> {
    let client = shared_client();
    let mut req = client
        .post(url)
        .header("Origin", auth::YTM_ORIGIN)
        .header("Referer", format!("{}/", auth::YTM_ORIGIN))
        .header("X-Origin", auth::YTM_ORIGIN)
        .header("X-Youtube-Client-Name", "67")
        .header("X-Youtube-Client-Version", auth::YTM_CLIENT_VERSION)
        .header("User-Agent", auth::EDGE_USER_AGENT);

    let mut had_session = false;
    if let Some(session) = auth::load_session(app) {
        had_session = true;
        let auth_header =
            auth::build_authorization_header(&session.cookie_header, &session.sapisid);
        let auth_user = session.auth_user_str().to_string();
        req = req
            .header("Cookie", session.cookie_header)
            .header("Authorization", auth_header)
            .header("X-Goog-AuthUser", auth_user);
    }

    let resp = req
        .json(payload)
        .send()
        .await
        .map_err(|e| format!("Error conectando con YouTube Music: {e}"))?;

    let set_cookies: Vec<String> = resp
        .headers()
        .get_all(reqwest::header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok().map(|s| s.to_string()))
        .collect();
    if !set_cookies.is_empty() {
        auth::update_session_cookies(app, &set_cookies);
    }

    Ok((resp, had_session))
}

async fn innertube_post_with_visitor(
    app: &AppHandle,
    endpoint: &str,
    mut payload: Value,
    visitor_data: Option<&str>,
) -> Result<Value, String> {
    if let Some(obj) = payload.as_object_mut() {
        let mut client_ctx = json!({
            "clientName": "WEB_REMIX",
            "clientVersion": auth::YTM_CLIENT_VERSION,
            "hl": "es"
        });
        if let Some(vd) = visitor_data.filter(|s| !s.is_empty()) {
            if let Some(ctx_obj) = client_ctx.as_object_mut() {
                ctx_obj.insert("visitorData".to_string(), json!(vd));
            }
        }
        obj.insert("context".to_string(), json!({ "client": client_ctx }));
    }

    let url = format!(
        "{}/youtubei/v1/{}?prettyPrint=false",
        auth::YTM_ORIGIN,
        endpoint
    );

    let (mut resp, had_session) = send_innertube_once(app, &url, &payload).await?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED && had_session {
        if auth::try_refresh_session_after_unauthorized(app).await {
            let (retry_resp, _) = send_innertube_once(app, &url, &payload).await?;
            resp = retry_resp;
        } else {
            return Err(
                "Tu sesión de Google expiró. Vuelve a iniciar sesión para continuar.".to_string(),
            );
        }
    }

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED && had_session {
        return Err(
            "Tu sesión de Google expiró. Vuelve a iniciar sesión para continuar.".to_string(),
        );
    }

    if !resp.status().is_success() {
        return Err(format!("YouTube Music respondió con estado {}", resp.status()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("Respuesta inválida de YouTube Music: {e}"))
}

async fn innertube_post(app: &AppHandle, endpoint: &str, payload: Value) -> Result<Value, String> {
    innertube_post_with_visitor(app, endpoint, payload, None).await
}

fn extract_runs_text(val: &Value) -> Option<String> {
    if let Some(simple) = val.get("simpleText").and_then(|v| v.as_str()) {
        let t = simple.trim();
        if !t.is_empty() {
            return Some(t.to_string());
        }
    }
    if let Some(runs) = val.get("runs").and_then(|v| v.as_array()) {
        let joined: String = runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
            .collect();
        let t = joined.trim();
        if !t.is_empty() {
            return Some(t.to_string());
        }
    }
    None
}

fn normalize_url(raw: &str) -> String {
    if raw.starts_with("//") {
        format!("https:{raw}")
    } else {
        raw.to_string()
    }
}

fn upgrade_thumbnail_url(raw: &str) -> String {
    let normalized = normalize_url(raw);
    if normalized.contains("lh3.googleusercontent.com") || normalized.contains("yt3.ggpht.com") {
        if let Some(slash_idx) = normalized.rfind('/') {
            let tail = &normalized[slash_idx..];
            if let Some(eq_rel) = tail.find("=w").or_else(|| tail.find("=s")) {
                let prefix = &normalized[..slash_idx + eq_rel];
                return format!("{prefix}=w800-h800-l90-rj");
            }
        }
    }
    if normalized.contains("i.ytimg.com") || normalized.contains("i9.ytimg.com") {
        let base = normalized.split('?').next().unwrap_or(&normalized);
        if base.ends_with("/default.jpg")
            || base.ends_with("/mqdefault.jpg")
            || base.ends_with("/hqdefault.jpg")
        {
            if let Some(slash_idx) = base.rfind('/') {
                let prefix = &base[..slash_idx];
                return format!("{prefix}/sddefault.jpg");
            }
        }
        return base.to_string();
    }
    normalized
}

fn extract_best_thumbnail(val: &Value) -> Option<String> {
    let thumbs = val
        .get("musicThumbnailRenderer")
        .and_then(|m| m.get("thumbnail"))
        .and_then(|t| t.get("thumbnails"))
        .or_else(|| val.get("thumbnail").and_then(|t| t.get("thumbnails")))
        .or_else(|| val.get("thumbnails"))
        .and_then(|t| t.as_array())?;

    thumbs
        .iter()
        .enumerate()
        .max_by_key(|(idx, t)| {
            let w = t.get("width").and_then(|v| v.as_u64()).unwrap_or(0);
            (w, *idx)
        })
        .and_then(|(_, t)| t.get("url"))
        .and_then(|u| u.as_str())
        .map(upgrade_thumbnail_url)
}

fn extract_banner_thumbnail(val: &Value) -> Option<String> {
    let thumbs = val
        .get("musicThumbnailRenderer")
        .and_then(|m| m.get("thumbnail"))
        .and_then(|t| t.get("thumbnails"))
        .or_else(|| val.get("thumbnail").and_then(|t| t.get("thumbnails")))
        .or_else(|| val.get("thumbnails"))
        .and_then(|t| t.as_array())?;

    let raw = thumbs
        .iter()
        .enumerate()
        .max_by_key(|(idx, t)| {
            let w = t.get("width").and_then(|v| v.as_u64()).unwrap_or(0);
            (w, *idx)
        })
        .and_then(|(_, t)| t.get("url"))
        .and_then(|u| u.as_str())?;

    let normalized = normalize_url(raw);
    if normalized.contains("lh3.googleusercontent.com") || normalized.contains("yt3.ggpht.com") {
        if let Some(slash_idx) = normalized.rfind('/') {
            let tail = &normalized[slash_idx..];
            if let Some(eq_rel) = tail.find("=w").or_else(|| tail.find("=s")) {
                let prefix = &normalized[..slash_idx + eq_rel];
                return Some(format!("{prefix}=w1920-h800-p-l90-rj"));
            }
        }
    }
    Some(normalized)
}

fn parse_duration_str(text: &str) -> u64 {
    let clean = text.trim();
    if clean.is_empty() || !clean.contains(':') {
        return 0;
    }
    let parts: Vec<&str> = clean.split(':').collect();
    if parts.len() == 2 {
        let Ok(mins) = parts[0].trim().parse::<u64>() else {
            return 0;
        };
        let Ok(secs) = parts[1].trim().parse::<u64>() else {
            return 0;
        };
        if secs < 60 {
            return mins * 60 + secs;
        }
        return 0;
    }
    if parts.len() == 3 {
        let Ok(hrs) = parts[0].trim().parse::<u64>() else {
            return 0;
        };
        let Ok(mins) = parts[1].trim().parse::<u64>() else {
            return 0;
        };
        let Ok(secs) = parts[2].trim().parse::<u64>() else {
            return 0;
        };
        if mins < 60 && secs < 60 {
            return hrs * 3600 + mins * 60 + secs;
        }
    }
    0
}

fn extract_watch_video_id(val: &Value) -> Option<String> {
    if let Some(vid) = val
        .get("playlistItemData")
        .and_then(|p| p.get("videoId"))
        .and_then(|v| v.as_str())
    {
        return Some(vid.to_string());
    }

    if let Some(vid) = val
        .get("overlay")
        .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
        .and_then(|m| m.get("content"))
        .and_then(|c| c.get("musicPlayButtonRenderer"))
        .and_then(|p| p.get("playNavigationEndpoint"))
        .and_then(|n| n.get("watchEndpoint"))
        .and_then(|w| w.get("videoId"))
        .and_then(|v| v.as_str())
    {
        return Some(vid.to_string());
    }

    if let Some(cols) = val.get("flexColumns").and_then(|c| c.as_array()) {
        for col in cols {
            if let Some(runs) = col
                .get("musicResponsiveListItemFlexColumnRenderer")
                .and_then(|r| r.get("text"))
                .and_then(|t| t.get("runs"))
                .and_then(|r| r.as_array())
            {
                for run in runs {
                    if let Some(vid) = run
                        .get("navigationEndpoint")
                        .and_then(|n| n.get("watchEndpoint"))
                        .and_then(|w| w.get("videoId"))
                        .and_then(|v| v.as_str())
                    {
                        return Some(vid.to_string());
                    }
                }
            }
        }
    }

    val.get("navigationEndpoint")
        .and_then(|n| n.get("watchEndpoint"))
        .and_then(|w| w.get("videoId"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn extract_page_type(nav: &Value) -> Option<&str> {
    nav.get("browseEndpoint")
        .and_then(|b| b.get("browseEndpointContextSupportedConfigs"))
        .and_then(|c| c.get("browseEndpointContextMusicConfig"))
        .and_then(|m| m.get("pageType"))
        .and_then(|p| p.as_str())
}

fn parse_list_item_track(renderer: &Value, default_playlist: &str) -> Option<YtmTrack> {
    let video_id = extract_watch_video_id(renderer)?;
    let cols = renderer.get("flexColumns").and_then(|c| c.as_array())?;

    let title = cols
        .first()
        .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Sin título".to_string());

    let mut artist_parts: Vec<String> = Vec::new();
    let mut album = String::new();
    let mut artist_browse_id: Option<String> = None;
    let mut album_browse_id: Option<String> = None;
    let mut duration_sec = renderer
        .get("fixedColumns")
        .and_then(|c| c.as_array())
        .and_then(|arr| {
            arr.iter().find_map(|col| {
                col.get("musicResponsiveListItemFixedColumnRenderer")
                    .and_then(|r| r.get("text"))
                    .and_then(extract_runs_text)
                    .map(|s| parse_duration_str(&s))
                    .filter(|&d| d > 0)
            })
        })
        .unwrap_or(0);

    if let Some(runs) = cols
        .get(1)
        .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(|t| t.get("runs"))
        .and_then(|r| r.as_array())
    {
        for run in runs {
            let Some(text) = run.get("text").and_then(|t| t.as_str()) else {
                continue;
            };
            let trimmed = text.trim();
            if trimmed.is_empty() || trimmed == "•" || trimmed == "·" || trimmed == "," || trimmed == "&" {
                continue;
            }
            if let Some(nav) = run.get("navigationEndpoint") {
                let nav_bid = nav
                    .get("browseEndpoint")
                    .and_then(|b| b.get("browseId"))
                    .and_then(|id| id.as_str())
                    .map(normalize_browse_id)
                    .filter(|id| !id.is_empty());
                match extract_page_type(nav) {
                    Some("MUSIC_PAGE_TYPE_ARTIST") => {
                        if artist_browse_id.is_none() {
                            artist_browse_id = nav_bid;
                        }
                        artist_parts.push(trimmed.to_string());
                    }
                    Some("MUSIC_PAGE_TYPE_ALBUM") => {
                        if album_browse_id.is_none() {
                            album_browse_id = nav_bid;
                        }
                        if album.is_empty() {
                            album = trimmed.to_string();
                        }
                    }
                    _ => {}
                }
            }
        }

        if duration_sec == 0 {
            for col in cols.iter().skip(1) {
                if let Some(col_runs) = col
                    .get("musicResponsiveListItemFlexColumnRenderer")
                    .and_then(|r| r.get("text"))
                    .and_then(|t| t.get("runs"))
                    .and_then(|r| r.as_array())
                {
                    for run in col_runs.iter().rev() {
                        if let Some(text) = run.get("text").and_then(|t| t.as_str()) {
                            let parsed = parse_duration_str(text);
                            if parsed > 0 {
                                duration_sec = parsed;
                                break;
                            }
                        }
                    }
                }
                if duration_sec > 0 {
                    break;
                }
            }
        }

        if artist_parts.is_empty() {
            let raw_line = cols
                .get(1)
                .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
                .and_then(|r| r.get("text"))
                .and_then(extract_runs_text)
                .unwrap_or_default();
            let segments: Vec<&str> = raw_line
                .split("•")
                .map(|s| s.trim())
                .filter(|s| {
                    !s.is_empty()
                        && *s != "Canción"
                        && *s != "Song"
                        && *s != "Video"
                        && parse_duration_str(s) == 0
                })
                .collect();
            if let Some(first) = segments.first() {
                artist_parts.push((*first).to_string());
            }
            if album.is_empty() && segments.len() > 1 {
                album = segments[1].to_string();
            }
        }
    }

    if let Some(col2_runs) = cols
        .get(2)
        .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(|t| t.get("runs"))
        .and_then(|r| r.as_array())
    {
        for run in col2_runs {
            if let Some(nav) = run.get("navigationEndpoint") {
                if extract_page_type(nav) == Some("MUSIC_PAGE_TYPE_ALBUM") && album_browse_id.is_none() {
                    album_browse_id = nav
                        .get("browseEndpoint")
                        .and_then(|b| b.get("browseId"))
                        .and_then(|id| id.as_str())
                        .map(normalize_browse_id)
                        .filter(|id| !id.is_empty());
                }
            }
        }
    }

    if album.is_empty() {
        if let Some(col2) = cols
            .get(2)
            .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
            .and_then(|r| r.get("text"))
            .and_then(extract_runs_text)
        {
            album = col2;
        }
    }

    let thumbnail_url = renderer.get("thumbnail").and_then(extract_best_thumbnail);
    let set_video_id = extract_set_video_id(renderer);

    Some(YtmTrack {
        id: video_id.clone(),
        video_id,
        title,
        artist: if artist_parts.is_empty() {
            "YouTube Music".to_string()
        } else {
            artist_parts.join(", ")
        },
        album,
        duration_sec,
        thumbnail_url,
        playlist_name: default_playlist.to_string(),
        artist_browse_id,
        album_browse_id,
        set_video_id,
    })
}

fn value_contains_any_key(val: &Value, keys: &[&str]) -> bool {
    match val {
        Value::Object(map) => {
            if keys.iter().any(|k| map.contains_key(*k)) {
                return true;
            }
            map.values().any(|child| value_contains_any_key(child, keys))
        }
        Value::Array(arr) => arr.iter().any(|child| value_contains_any_key(child, keys)),
        _ => false,
    }
}

fn find_remove_action_set_video_id(val: &Value) -> Option<String> {
    match val {
        Value::Object(map) => {
            if map.get("action").and_then(|v| v.as_str()) == Some("ACTION_REMOVE_VIDEO") {
                if let Some(id) = map.get("setVideoId").and_then(|v| v.as_str()) {
                    let clean = id.trim();
                    if !clean.is_empty() {
                        return Some(clean.to_string());
                    }
                }
            }
            for child in map.values() {
                if let Some(found) = find_remove_action_set_video_id(child) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => {
            for child in arr {
                if let Some(found) = find_remove_action_set_video_id(child) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

fn extract_set_video_id(renderer: &Value) -> Option<String> {
    if let Some(id) = renderer
        .pointer("/playlistItemData/playlistSetVideoId")
        .and_then(|v| v.as_str())
    {
        let clean = id.trim();
        if !clean.is_empty() {
            return Some(clean.to_string());
        }
    }
    renderer.get("menu").and_then(find_remove_action_set_video_id)
}

fn normalize_browse_id(raw: &str) -> String {
    if raw.starts_with("VL")
        || raw.starts_with("FE")
        || raw.starts_with("MPRE")
        || raw.starts_with("UC")
    {
        raw.to_string()
    } else if raw.starts_with("PL") || raw.starts_with("RD") || raw.starts_with("LM") {
        format!("VL{raw}")
    } else {
        raw.to_string()
    }
}

fn parse_two_row_track(renderer: &Value, default_playlist: &str) -> Option<YtmTrack> {
    let nav = renderer.get("navigationEndpoint")?;
    if nav.get("browseEndpoint").is_some() {
        return None;
    }
    if matches!(
        extract_page_type(nav),
        Some("MUSIC_PAGE_TYPE_ALBUM")
            | Some("MUSIC_PAGE_TYPE_PLAYLIST")
            | Some("MUSIC_PAGE_TYPE_ARTIST")
    ) {
        return None;
    }

    let video_id = nav
        .get("watchEndpoint")
        .and_then(|w| w.get("videoId"))
        .and_then(|v| v.as_str())?
        .to_string();

    let title = renderer.get("title").and_then(extract_runs_text)?;
    let subtitle = renderer
        .get("subtitle")
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "YouTube Music".to_string());

    let sub_lower = subtitle.trim().to_lowercase();
    if sub_lower.starts_with("álbum")
        || sub_lower.starts_with("album")
        || sub_lower.starts_with("ep ")
        || sub_lower == "ep"
        || sub_lower.starts_with("playlist")
    {
        return None;
    }

    let segments: Vec<&str> = subtitle
        .split(['•', '·'])
        .map(|s| s.trim())
        .filter(|s| {
            !s.is_empty()
                && *s != "Canción"
                && *s != "Song"
                && *s != "Video"
                && *s != "Sencillo"
                && *s != "Single"
        })
        .collect();

    let mut artist_browse_id: Option<String> = None;
    let mut album_browse_id: Option<String> = None;
    if let Some(runs) = renderer
        .get("subtitle")
        .and_then(|s| s.get("runs"))
        .and_then(|r| r.as_array())
    {
        for run in runs {
            if let Some(nav) = run.get("navigationEndpoint") {
                let nav_bid = nav
                    .get("browseEndpoint")
                    .and_then(|b| b.get("browseId"))
                    .and_then(|id| id.as_str())
                    .map(normalize_browse_id)
                    .filter(|id| !id.is_empty());
                match extract_page_type(nav) {
                    Some("MUSIC_PAGE_TYPE_ARTIST") if artist_browse_id.is_none() => {
                        artist_browse_id = nav_bid;
                    }
                    Some("MUSIC_PAGE_TYPE_ALBUM") if album_browse_id.is_none() => {
                        album_browse_id = nav_bid;
                    }
                    _ => {}
                }
            }
        }
    }

    let artist = segments
        .first()
        .copied()
        .unwrap_or("YouTube Music")
        .to_string();
    let album = segments.get(1).copied().unwrap_or("").to_string();
    let thumbnail_url = renderer
        .get("thumbnailRenderer")
        .and_then(extract_best_thumbnail);

    Some(YtmTrack {
        id: video_id.clone(),
        video_id,
        title,
        artist,
        album,
        duration_sec: 0,
        thumbnail_url,
        playlist_name: default_playlist.to_string(),
        artist_browse_id,
        album_browse_id,
        set_video_id: None,
    })
}

fn parse_two_row_card(renderer: &Value, default_category: &str) -> Option<YtmCard> {
    let title = renderer.get("title").and_then(extract_runs_text)?;
    let subtitle = renderer
        .get("subtitle")
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "YouTube Music".to_string());

    let nav = renderer.get("navigationEndpoint");
    let browse_id = nav
        .and_then(|n| n.get("browseEndpoint"))
        .and_then(|b| b.get("browseId"))
        .and_then(|id| id.as_str())
        .map(normalize_browse_id)
        .or_else(|| {
            renderer
                .get("thumbnailOverlay")
                .and_then(|o| o.get("musicItemThumbnailOverlayRenderer"))
                .and_then(|m| m.get("content"))
                .and_then(|c| c.get("musicPlayButtonRenderer"))
                .and_then(|p| p.get("playNavigationEndpoint"))
                .and_then(|n| n.get("watchPlaylistEndpoint"))
                .and_then(|w| w.get("playlistId"))
                .and_then(|id| id.as_str())
                .map(normalize_browse_id)
        })?;

    let category = match nav.and_then(extract_page_type) {
        Some("MUSIC_PAGE_TYPE_ALBUM") => "album".to_string(),
        Some("MUSIC_PAGE_TYPE_ARTIST") => "artist".to_string(),
        Some("MUSIC_PAGE_TYPE_PLAYLIST") => "playlist".to_string(),
        _ => default_category.to_string(),
    };

    let thumbnail_url = renderer
        .get("thumbnailRenderer")
        .and_then(extract_best_thumbnail);

    let pinned_likes = browse_id == "VLLM";
    let editable = !pinned_likes
        && browse_id != "VLSE"
        && category == "playlist"
        && browse_id.starts_with("VL")
        && renderer
            .get("menu")
            .map(|menu| {
                value_contains_any_key(menu, &["deletePlaylistEndpoint", "playlistEditorEndpoint"])
            })
            .unwrap_or(false);

    Some(YtmCard {
        id: browse_id.clone(),
        browse_id,
        title,
        subtitle,
        category,
        thumbnail_url,
        pinned_likes,
        editable,
    })
}

fn parse_list_item_card(renderer: &Value, default_category: &str) -> Option<YtmCard> {
    let browse_id = renderer
        .get("navigationEndpoint")
        .and_then(|n| n.get("browseEndpoint"))
        .and_then(|b| b.get("browseId"))
        .and_then(|id| id.as_str())
        .map(normalize_browse_id)?;

    let cols = renderer.get("flexColumns").and_then(|c| c.as_array())?;
    let title = cols
        .first()
        .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(extract_runs_text)?;

    let subtitle = cols
        .get(1)
        .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "YouTube Music".to_string());

    let category = match renderer.get("navigationEndpoint").and_then(extract_page_type) {
        Some("MUSIC_PAGE_TYPE_ALBUM") => "album".to_string(),
        Some("MUSIC_PAGE_TYPE_ARTIST") => "artist".to_string(),
        Some("MUSIC_PAGE_TYPE_PLAYLIST") => "playlist".to_string(),
        _ => default_category.to_string(),
    };

    let thumbnail_url = renderer.get("thumbnail").and_then(extract_best_thumbnail);

    Some(YtmCard {
        id: browse_id.clone(),
        browse_id,
        title,
        subtitle,
        category,
        thumbnail_url,
        pinned_likes: false,
        editable: false,
    })
}

fn collect_keyed_objects<'a>(val: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match val {
        Value::Object(map) => {
            if let Some(found) = map.get(key) {
                out.push(found);
            }
            for child in map.values() {
                collect_keyed_objects(child, key, out);
            }
        }
        Value::Array(arr) => {
            for child in arr {
                collect_keyed_objects(child, key, out);
            }
        }
        _ => {}
    }
}

fn parse_library_artists_page(val: &Value, seen: &mut HashSet<String>, out: &mut Vec<YtmCard>) {
    let mut push_card = |mut card: YtmCard| {
        if let Some(stripped) = card.browse_id.strip_prefix("MPLA") {
            card.browse_id = stripped.to_string();
        }
        if card.browse_id.is_empty() || card.browse_id.starts_with("FEmusic") {
            return;
        }
        card.id = card.browse_id.clone();
        card.category = "artist".to_string();
        card.editable = false;
        card.pinned_likes = false;
        if seen.insert(card.browse_id.clone()) {
            out.push(card);
        }
    };

    let mut list_items = Vec::new();
    collect_keyed_objects(val, "musicResponsiveListItemRenderer", &mut list_items);
    for item in list_items {
        if let Some(card) = parse_list_item_card(item, "artist") {
            push_card(card);
        }
    }

    let mut two_rows = Vec::new();
    collect_keyed_objects(val, "musicTwoRowItemRenderer", &mut two_rows);
    for item in two_rows {
        if let Some(card) = parse_two_row_card(item, "artist") {
            push_card(card);
        }
    }
}

#[tauri::command]
pub async fn get_ytm_library(app: AppHandle) -> Result<YtmLibraryResult, String> {
    if auth::load_session(&app).is_none() {
        return Ok(YtmLibraryResult {
            connected: false,
            playlists: Vec::new(),
            albums: Vec::new(),
            artists: Vec::new(),
        });
    }

    let (playlists_res, albums_res, artists_res) = tokio::join!(
        innertube_post(&app, "browse", json!({ "browseId": "FEmusic_liked_playlists" })),
        innertube_post(&app, "browse", json!({ "browseId": "FEmusic_liked_albums" })),
        innertube_post(
            &app,
            "browse",
            json!({ "browseId": "FEmusic_library_corpus_artists" })
        ),
    );

    let mut playlists: Vec<YtmCard> = Vec::new();
    let mut seen_playlists: HashSet<String> = HashSet::new();

    if let Ok(json_val) = playlists_res {
        let mut two_rows = Vec::new();
        collect_keyed_objects(&json_val, "musicTwoRowItemRenderer", &mut two_rows);
        for item in two_rows {
            if let Some(card) = parse_two_row_card(item, "playlist") {
                if card.browse_id.starts_with("FEmusic") {
                    continue;
                }
                if seen_playlists.insert(card.browse_id.clone()) {
                    playlists.push(card);
                }
            }
        }
    }

    if !seen_playlists.contains("VLLM") {
        playlists.insert(
            0,
            YtmCard {
                id: "VLLM".to_string(),
                browse_id: "VLLM".to_string(),
                title: "Tus Me Gusta".to_string(),
                subtitle: "Playlist · YouTube Music".to_string(),
                category: "playlist".to_string(),
                thumbnail_url: None,
                pinned_likes: true,
                editable: false,
            },
        );
    } else if let Some(pos) = playlists.iter().position(|p| p.browse_id == "VLLM") {
        let mut likes = playlists.remove(pos);
        likes.pinned_likes = true;
        playlists.insert(0, likes);
    }

    let mut albums: Vec<YtmCard> = Vec::new();
    let mut seen_albums: HashSet<String> = HashSet::new();

    if let Ok(json_val) = albums_res {
        let mut two_rows = Vec::new();
        collect_keyed_objects(&json_val, "musicTwoRowItemRenderer", &mut two_rows);
        for item in two_rows {
            if let Some(mut card) = parse_two_row_card(item, "album") {
                card.category = "album".to_string();
                if seen_albums.insert(card.browse_id.clone()) {
                    albums.push(card);
                }
            }
        }
    }

    let mut artists: Vec<YtmCard> = Vec::new();
    let mut seen_artists: HashSet<String> = HashSet::new();

    if let Ok(json_val) = artists_res {
        let visitor_data = json_val
            .pointer("/responseContext/visitorData")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        parse_library_artists_page(&json_val, &mut seen_artists, &mut artists);
        let mut next_token = extract_continuation_token(&json_val);
        for _ in 0..2 {
            let Some(token) = next_token.take() else {
                break;
            };
            let Ok(page) = innertube_post_with_visitor(
                &app,
                "browse",
                json!({ "continuation": token }),
                visitor_data.as_deref(),
            )
            .await
            else {
                break;
            };
            parse_library_artists_page(&page, &mut seen_artists, &mut artists);
            next_token = extract_continuation_token(&page);
        }
    }

    Ok(YtmLibraryResult {
        connected: true,
        playlists,
        albums,
        artists,
    })
}

fn extract_continuation_token(val: &Value) -> Option<String> {
    let mut conts = Vec::new();
    collect_keyed_objects(val, "nextContinuationData", &mut conts);
    for c in conts {
        if let Some(tok) = c.get("continuation").and_then(|v| v.as_str()) {
            if !tok.is_empty() {
                return Some(tok.to_string());
            }
        }
    }

    let mut cmds = Vec::new();
    collect_keyed_objects(val, "continuationCommand", &mut cmds);
    for c in cmds {
        if let Some(tok) = c.get("token").and_then(|v| v.as_str()) {
            if !tok.is_empty() {
                return Some(tok.to_string());
            }
        }
    }
    None
}

fn is_personal_mix_shelf(title: &str, layout: &str, items: &[YtmHomeShelfItem]) -> bool {
    if layout != "cards" {
        return false;
    }
    let lower = title.trim().to_lowercase();
    if ["mixes para ti", "mixed for you", "mixes diarios", "tus mixes"]
        .iter()
        .any(|k| lower.contains(k))
    {
        return true;
    }
    let mix_card_count = items
        .iter()
        .filter_map(|item| item.card.as_ref())
        .filter(|card| {
            let t = card.title.to_lowercase();
            t.contains("mix") || t.contains("supermix")
        })
        .count();
    mix_card_count >= 2
}

fn classify_home_shelf_priority(
    title: &str,
    layout: &str,
    items: &[YtmHomeShelfItem],
) -> Option<u8> {
    let lower = title.trim().to_lowercase();
    if lower.starts_with("lo nuevo de ")
        || lower.starts_with("nuevo de ")
        || lower.starts_with("new from ")
        || lower.starts_with("presentando")
        || lower.starts_with("destacado:")
        || lower.starts_with("featured:")
        || ["podcast", "episodio", "audiolibro", "comedia"]
            .iter()
            .any(|k| lower.contains(k))
    {
        return None;
    }

    if is_personal_mix_shelf(title, layout, items)
        || lower.contains("volver a escuchar")
        || lower.contains("listen again")
    {
        return Some(0);
    }

    if [
        "selecciones rápidas",
        "quick picks",
        "mixes de canciones",
        "de tu biblioteca",
        "from your library",
        "favoritos olvidados",
        "forgotten favorites",
        "en repetición",
        "on repeat",
    ]
    .iter()
    .any(|k| lower.contains(k))
    {
        return Some(1);
    }

    if [
        "para ti",
        "for you",
        "recomendad",
        "recommended",
        "porque escuchaste",
        "because you listened",
        "similares a",
        "similar to",
        "descubrir",
        "discover",
        "tus artistas",
        "mix",
    ]
    .iter()
    .any(|k| lower.contains(k))
    {
        return Some(2);
    }

    if [
        "éxitos",
        "charts",
        "tendencias",
        "trending",
        "nuevos lanzamientos",
        "new releases",
        "populares",
    ]
    .iter()
    .any(|k| lower.contains(k))
        || lower.starts_with("top ")
    {
        return Some(4);
    }

    Some(3)
}

fn parse_home_shelves(pages: &[Value]) -> Vec<YtmHomeShelf> {
    let mut ranked: Vec<(u8, YtmHomeShelf)> = Vec::new();
    let mut seen_titles: HashSet<String> = HashSet::new();

    for page in pages {
        let mut raw_carousels = Vec::new();
        collect_keyed_objects(page, "musicCarouselShelfRenderer", &mut raw_carousels);

        for carousel in raw_carousels {
            let title = carousel
                .get("header")
                .and_then(|h| h.get("musicCarouselShelfBasicHeaderRenderer"))
                .and_then(|b| b.get("title"))
                .and_then(extract_runs_text)
                .unwrap_or_else(|| "Recomendados".to_string());

            let title_key = title.to_lowercase();
            if !seen_titles.insert(title_key.clone()) {
                continue;
            }

            let Some(contents) = carousel.get("contents").and_then(|c| c.as_array()) else {
                continue;
            };

            let has_list_items = contents
                .iter()
                .any(|c| c.get("musicResponsiveListItemRenderer").is_some());

            let mut items: Vec<YtmHomeShelfItem> = Vec::new();
            let layout = if has_list_items {
                let mut seen_vids = HashSet::new();
                for entry in contents {
                    let Some(r) = entry.get("musicResponsiveListItemRenderer") else {
                        continue;
                    };
                    let Some(track) = parse_list_item_track(r, &title) else {
                        continue;
                    };
                    if seen_vids.insert(track.video_id.clone()) {
                        items.push(YtmHomeShelfItem {
                            kind: "track".to_string(),
                            card: None,
                            track: Some(track),
                        });
                        if items.len() >= 20 {
                            break;
                        }
                    }
                }
                "tracks"
            } else {
                let mut seen_cards = HashSet::new();
                let mut seen_vids = HashSet::new();
                for entry in contents {
                    let Some(r) = entry.get("musicTwoRowItemRenderer") else {
                        continue;
                    };
                    if let Some(track) = parse_two_row_track(r, &title) {
                        if seen_vids.insert(track.video_id.clone()) {
                            items.push(YtmHomeShelfItem {
                                kind: "track".to_string(),
                                card: None,
                                track: Some(track),
                            });
                        }
                    } else if let Some(card) = parse_two_row_card(r, "mix") {
                        if card.browse_id.starts_with("FEmusic") {
                            continue;
                        }
                        if seen_cards.insert(card.browse_id.clone()) {
                            items.push(YtmHomeShelfItem {
                                kind: "card".to_string(),
                                card: Some(card),
                                track: None,
                            });
                        }
                    }
                    if items.len() >= 24 {
                        break;
                    }
                }
                "cards"
            };

            if items.len() < 2 {
                continue;
            }

            let Some(tier) = classify_home_shelf_priority(&title, layout, &items) else {
                continue;
            };

            ranked.push((
                tier,
                YtmHomeShelf {
                    id: String::new(),
                    title,
                    layout: layout.to_string(),
                    items,
                },
            ));
            if ranked.len() >= 18 {
                break;
            }
        }
        if ranked.len() >= 18 {
            break;
        }
    }

    ranked.sort_by_key(|(tier, _)| *tier);
    ranked
        .into_iter()
        .take(10)
        .enumerate()
        .map(|(idx, (_, mut shelf))| {
            shelf.id = format!("shelf-{}", idx + 1);
            shelf
        })
        .collect()
}

fn has_personal_mixes_shelf(pages: &[Value]) -> bool {
    let current = parse_home_shelves(pages);
    current.len() >= 10
        && current
            .iter()
            .any(|s| is_personal_mix_shelf(&s.title, &s.layout, &s.items))
}

#[tauri::command]
pub async fn get_ytm_home(app: AppHandle) -> Result<YtmHomeResult, String> {
    let page1 = innertube_post(&app, "browse", json!({ "browseId": "FEmusic_home" })).await?;
    let visitor_data = page1
        .get("responseContext")
        .and_then(|r| r.get("visitorData"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let mut pages = vec![page1];
    for _ in 0..4 {
        if pages.len() >= 2 && has_personal_mixes_shelf(&pages) {
            break;
        }
        let Some(token) = pages.last().and_then(extract_continuation_token) else {
            break;
        };
        let Ok(next_page) = innertube_post_with_visitor(
            &app,
            "browse",
            json!({ "continuation": token }),
            visitor_data.as_deref(),
        )
        .await
        else {
            break;
        };
        pages.push(next_page);
    }

    let shelves = parse_home_shelves(&pages);

    let mut mixes: Vec<YtmCard> = Vec::new();
    let mut seen_mix_ids: HashSet<String> = HashSet::new();
    for shelf in &shelves {
        if !shelf.title.to_lowercase().contains("mix") || shelf.layout != "cards" {
            continue;
        }
        for item in &shelf.items {
            if let Some(card) = &item.card {
                if seen_mix_ids.insert(card.browse_id.clone()) {
                    mixes.push(card.clone());
                }
            }
        }
    }
    if mixes.len() < 16 {
        for shelf in &shelves {
            if shelf.layout != "cards" {
                continue;
            }
            for item in &shelf.items {
                if let Some(card) = &item.card {
                    if card.category != "artist" && seen_mix_ids.insert(card.browse_id.clone()) {
                        mixes.push(card.clone());
                        if mixes.len() >= 16 {
                            break;
                        }
                    }
                }
            }
            if mixes.len() >= 16 {
                break;
            }
        }
    }

    let mut candidate_order: Vec<String> = Vec::new();
    let mut track_by_id: HashMap<String, YtmTrack> = HashMap::new();
    let mut listen_again_ids: HashSet<String> = HashSet::new();

    for shelf in &shelves {
        let lower_title = shelf.title.to_lowercase();
        let is_listen_again =
            lower_title.contains("volver a escuchar") || lower_title.contains("listen again");
        for item in &shelf.items {
            if let Some(track) = &item.track {
                if is_listen_again {
                    listen_again_ids.insert(track.video_id.clone());
                }
                if !track_by_id.contains_key(&track.video_id) {
                    candidate_order.push(track.video_id.clone());
                    track_by_id.insert(track.video_id.clone(), track.clone());
                }
            }
        }
    }

    let mut history_counts: HashMap<String, usize> = HashMap::new();
    if auth::load_session(&app).is_some() {
        if let Ok(hist_val) =
            innertube_post(&app, "browse", json!({ "browseId": "FEmusic_history" })).await
        {
            let mut hist_items = Vec::new();
            collect_keyed_objects(&hist_val, "musicResponsiveListItemRenderer", &mut hist_items);
            for item in hist_items {
                if let Some(track) = parse_list_item_track(item, "Más reproducidas") {
                    *history_counts.entry(track.video_id.clone()).or_insert(0) += 1;
                    if let Some(existing) = track_by_id.get_mut(&track.video_id) {
                        if existing.duration_sec == 0 && track.duration_sec > 0 {
                            existing.duration_sec = track.duration_sec;
                        }
                        if existing.thumbnail_url.is_none() && track.thumbnail_url.is_some() {
                            existing.thumbnail_url = track.thumbnail_url.clone();
                        }
                    } else {
                        candidate_order.push(track.video_id.clone());
                        track_by_id.insert(track.video_id.clone(), track);
                    }
                }
            }
        }

        if candidate_order.len() < 8 {
            if let Ok(likes_val) =
                innertube_post(&app, "browse", json!({ "browseId": "VLLM" })).await
            {
                let mut likes_items = Vec::new();
                collect_keyed_objects(
                    &likes_val,
                    "musicResponsiveListItemRenderer",
                    &mut likes_items,
                );
                for item in likes_items {
                    if let Some(track) = parse_list_item_track(item, "Tus Me Gusta") {
                        if let Some(existing) = track_by_id.get_mut(&track.video_id) {
                            if existing.duration_sec == 0 && track.duration_sec > 0 {
                                existing.duration_sec = track.duration_sec;
                            }
                            if existing.thumbnail_url.is_none() && track.thumbnail_url.is_some() {
                                existing.thumbnail_url = track.thumbnail_url.clone();
                            }
                        } else {
                            candidate_order.push(track.video_id.clone());
                            track_by_id.insert(track.video_id.clone(), track);
                        }
                        if candidate_order.len() >= 20 {
                            break;
                        }
                    }
                }
            }
        }
    }

    let mut scored_tracks: Vec<(usize, usize, YtmTrack)> = candidate_order
        .into_iter()
        .enumerate()
        .filter_map(|(idx, vid)| {
            let track = track_by_id.remove(&vid)?;
            let bonus = if listen_again_ids.contains(&vid) { 100 } else { 0 };
            let hist = history_counts.get(&vid).copied().unwrap_or(0) * 10;
            Some((bonus + hist, idx, track))
        })
        .collect();

    scored_tracks.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let quick_picks: Vec<YtmTrack> = scored_tracks
        .into_iter()
        .take(12)
        .map(|(_, _, t)| t)
        .collect();

    Ok(YtmHomeResult {
        quick_picks,
        mixes,
        shelves,
    })
}

fn parse_history_sections(pages: &[Value]) -> Vec<YtmHistorySection> {
    let mut sections: Vec<YtmHistorySection> = Vec::new();
    let mut section_idx_by_key: HashMap<String, usize> = HashMap::new();
    let mut seen_per_section: Vec<HashSet<String>> = Vec::new();

    for page in pages {
        let mut shelves = Vec::new();
        collect_keyed_objects(page, "musicShelfRenderer", &mut shelves);
        for shelf in shelves {
            let title = shelf
                .get("title")
                .and_then(extract_runs_text)
                .unwrap_or_else(|| "Recientes".to_string());
            let key = title.trim().to_lowercase();
            let idx = if let Some(&existing) = section_idx_by_key.get(&key) {
                existing
            } else {
                let next = sections.len();
                section_idx_by_key.insert(key, next);
                sections.push(YtmHistorySection {
                    title,
                    tracks: Vec::new(),
                });
                seen_per_section.push(HashSet::new());
                next
            };

            if let Some(entries) = shelf.get("contents").and_then(|c| c.as_array()) {
                for entry in entries {
                    let Some(renderer) = entry.get("musicResponsiveListItemRenderer") else {
                        continue;
                    };
                    let Some(track) = parse_list_item_track(renderer, "Historial") else {
                        continue;
                    };
                    if seen_per_section[idx].insert(track.video_id.clone()) {
                        sections[idx].tracks.push(track);
                    }
                }
            }
        }

        let mut conts = Vec::new();
        collect_keyed_objects(page, "musicShelfContinuation", &mut conts);
        for cont in conts {
            let Some(entries) = cont.get("contents").and_then(|c| c.as_array()) else {
                continue;
            };
            if sections.is_empty() {
                section_idx_by_key.insert("recientes".to_string(), 0);
                sections.push(YtmHistorySection {
                    title: "Recientes".to_string(),
                    tracks: Vec::new(),
                });
                seen_per_section.push(HashSet::new());
            }
            let last_idx = sections.len() - 1;
            for entry in entries {
                let Some(renderer) = entry.get("musicResponsiveListItemRenderer") else {
                    continue;
                };
                let Some(track) = parse_list_item_track(renderer, "Historial") else {
                    continue;
                };
                if seen_per_section[last_idx].insert(track.video_id.clone()) {
                    sections[last_idx].tracks.push(track);
                }
            }
        }
    }

    sections.into_iter().filter(|s| !s.tracks.is_empty()).collect()
}

#[tauri::command]
pub async fn get_ytm_history(app: AppHandle) -> Result<YtmHistoryResult, String> {
    if auth::load_session(&app).is_none() {
        return Ok(YtmHistoryResult {
            connected: false,
            sections: Vec::new(),
        });
    }

    let page1 = innertube_post(&app, "browse", json!({ "browseId": "FEmusic_history" })).await?;
    let visitor_data = page1
        .pointer("/responseContext/visitorData")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty());

    let mut pages = vec![page1];
    if let Some(token) = pages.last().and_then(extract_continuation_token) {
        if let Ok(next_page) = innertube_post_with_visitor(
            &app,
            "browse",
            json!({ "continuation": token }),
            visitor_data.as_deref(),
        )
        .await
        {
            pages.push(next_page);
        }
    }

    Ok(YtmHistoryResult {
        connected: true,
        sections: parse_history_sections(&pages),
    })
}

fn extract_playlist_tracks_continuation(val: &Value) -> Option<String> {
    for key in [
        "musicPlaylistShelfRenderer",
        "musicPlaylistShelfContinuation",
        "musicShelfContinuation",
        "appendContinuationItemsAction",
        "musicShelfRenderer",
    ] {
        let mut containers = Vec::new();
        collect_keyed_objects(val, key, &mut containers);
        for container in containers {
            if key == "appendContinuationItemsAction" && container.get("continuationItems").is_none()
            {
                continue;
            }
            if let Some(tok) = extract_continuation_token(container) {
                return Some(tok);
            }
        }
    }
    None
}

fn extract_playlist_continuation_items<'a>(val: &'a Value) -> Vec<&'a Value> {
    let mut items = Vec::new();
    for (container_key, list_key) in [
        ("musicPlaylistShelfContinuation", "contents"),
        ("musicShelfContinuation", "contents"),
        ("appendContinuationItemsAction", "continuationItems"),
    ] {
        let mut sections = Vec::new();
        collect_keyed_objects(val, container_key, &mut sections);
        for section in sections {
            if let Some(entries) = section.get(list_key).and_then(|c| c.as_array()) {
                for entry in entries {
                    if let Some(item) = entry.get("musicResponsiveListItemRenderer") {
                        items.push(item);
                    }
                }
            }
        }
    }

    if items.is_empty() {
        let mut playlists = Vec::new();
        collect_keyed_objects(val, "musicPlaylistShelfRenderer", &mut playlists);
        for shelf in playlists {
            if let Some(entries) = shelf.get("contents").and_then(|c| c.as_array()) {
                for entry in entries {
                    if let Some(item) = entry.get("musicResponsiveListItemRenderer") {
                        items.push(item);
                    }
                }
            }
        }
    }

    items
}

#[tauri::command]
pub async fn get_ytm_playlist_tracks(
    app: AppHandle,
    browse_id: String,
) -> Result<YtmPlaylistDetail, String> {
    let normalized = normalize_browse_id(&browse_id);
    let json_val = innertube_post(&app, "browse", json!({ "browseId": normalized })).await?;
    let visitor_data = json_val
        .pointer("/responseContext/visitorData")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty());

    let mut headers = Vec::new();
    collect_keyed_objects(&json_val, "musicResponsiveHeaderRenderer", &mut headers);
    if headers.is_empty() {
        collect_keyed_objects(&json_val, "musicDetailHeaderRenderer", &mut headers);
    }
    if headers.is_empty() {
        collect_keyed_objects(&json_val, "musicImmersiveHeaderRenderer", &mut headers);
    }
    if headers.is_empty() {
        collect_keyed_objects(&json_val, "musicVisualHeaderRenderer", &mut headers);
    }

    let header = headers.first().copied();
    let title = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| {
            if normalized == "VLLM" {
                "Tus Me Gusta".to_string()
            } else {
                "Lista de YouTube Music".to_string()
            }
        });

    let sub_a = header
        .and_then(|h| {
            h.get("subtitle")
                .or_else(|| h.get("monthlyListenerCount"))
                .or_else(|| h.pointer("/subscriptionButton/subscribeButtonRenderer/subscriberCountText"))
        })
        .and_then(extract_runs_text);
    let sub_b = header
        .and_then(|h| h.get("secondSubtitle"))
        .and_then(extract_runs_text);
    let subtitle = match (sub_a, sub_b) {
        (Some(a), Some(b)) if !a.is_empty() && !b.is_empty() && a != b => {
            format!("{a} · {b}")
        }
        (Some(a), _) if !a.is_empty() => a,
        (_, Some(b)) if !b.is_empty() => b,
        _ => {
            if normalized.starts_with("UC") {
                "Artista · YouTube Music".to_string()
            } else {
                "YouTube Music".to_string()
            }
        }
    };

    let description = header
        .and_then(|h| h.get("description"))
        .and_then(extract_runs_text)
        .and_then(|raw| truncate_bio(&raw, 280));

    let thumbnail_url = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(extract_best_thumbnail);

    let (header_artist_name, header_artist_browse_id) = {
        let mut artist_name: Option<String> = None;
        let mut artist_bid: Option<String> = None;

        if let Some(runs) = header
            .and_then(|h| h.get("straplineTextOne").or_else(|| h.get("subtitle")))
            .and_then(|v| v.get("runs"))
            .and_then(|r| r.as_array())
        {
            for run in runs {
                if let Some(nav) = run.get("navigationEndpoint") {
                    if extract_page_type(nav) == Some("MUSIC_PAGE_TYPE_ARTIST") {
                        if let Some(text) = run.get("text").and_then(|t| t.as_str()) {
                            let trimmed = text.trim();
                            if !trimmed.is_empty() && artist_name.is_none() {
                                artist_name = Some(trimmed.to_string());
                            }
                        }
                        if artist_bid.is_none() {
                            artist_bid = nav
                                .get("browseEndpoint")
                                .and_then(|b| b.get("browseId"))
                                .and_then(|id| id.as_str())
                                .map(normalize_browse_id)
                                .filter(|id| !id.is_empty());
                        }
                    }
                }
            }
        }

        if artist_name.is_none() {
            if let Some(strap_text) = header
                .and_then(|h| h.get("straplineTextOne"))
                .and_then(extract_runs_text)
            {
                let trimmed = strap_text.trim();
                if !trimmed.is_empty() && trimmed != "YouTube Music" {
                    artist_name = Some(trimmed.to_string());
                }
            }
        }

        if artist_name.is_none() && normalized.starts_with("UC") {
            artist_name = Some(title.clone());
            artist_bid = Some(normalized.clone());
        }

        (artist_name, artist_bid)
    };

    let is_album_browse =
        normalized.starts_with("MPREb_") || normalized.starts_with("OLAK5uy_");

    let enrich_collection_track = |track: &mut YtmTrack| {
        if (track.artist.is_empty() || track.artist == "YouTube Music")
            && header_artist_name.is_some()
        {
            track.artist = header_artist_name.clone().unwrap_or_default();
        }
        if track.artist_browse_id.is_none() && header_artist_browse_id.is_some() {
            track.artist_browse_id = header_artist_browse_id.clone();
        }
        if is_album_browse {
            if track.album.is_empty() {
                track.album = title.clone();
            }
            if track.album_browse_id.is_none() {
                track.album_browse_id = Some(normalized.clone());
            }
        }
    };

    let mut tracks = Vec::new();
    let mut seen_vids = HashSet::new();
    let mut list_items = Vec::new();
    collect_keyed_objects(&json_val, "musicResponsiveListItemRenderer", &mut list_items);

    for item in list_items {
        if let Some(mut track) = parse_list_item_track(item, &title) {
            if track.thumbnail_url.is_none() {
                track.thumbnail_url = thumbnail_url.clone();
            }
            enrich_collection_track(&mut track);
            if seen_vids.insert(track.video_id.clone()) {
                tracks.push(track);
            }
        }
    }

    if !normalized.starts_with("UC") {
        let mut seen_tokens = HashSet::new();
        let mut next_token = extract_playlist_tracks_continuation(&json_val);

        for _ in 0..15 {
            let Some(token) = next_token.take() else {
                break;
            };
            if !seen_tokens.insert(token.clone()) {
                break;
            }

            let Ok(page) = innertube_post_with_visitor(
                &app,
                "browse",
                json!({ "continuation": token }),
                visitor_data.as_deref(),
            )
            .await
            else {
                break;
            };

            let mut added = 0usize;
            for item in extract_playlist_continuation_items(&page) {
                if let Some(mut track) = parse_list_item_track(item, &title) {
                    if track.thumbnail_url.is_none() {
                        track.thumbnail_url = thumbnail_url.clone();
                    }
                    enrich_collection_track(&mut track);
                    if seen_vids.insert(track.video_id.clone()) {
                        tracks.push(track);
                        added += 1;
                    }
                }
            }

            if added == 0 {
                break;
            }
            next_token = extract_playlist_tracks_continuation(&page);
        }
    }

    if normalized.starts_with("UC") && tracks.len() < 25 {
        let mut shelves = Vec::new();
        collect_keyed_objects(&json_val, "musicShelfRenderer", &mut shelves);
        if let Some(more_bid) = shelves
            .first()
            .and_then(|s| s.get("bottomEndpoint"))
            .and_then(|e| e.get("browseEndpoint"))
            .and_then(|b| b.get("browseId"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            if let Ok(more_val) = innertube_post(
                &app,
                "browse",
                json!({ "browseId": normalize_browse_id(more_bid) }),
            )
            .await
            {
                let mut more_items = Vec::new();
                collect_keyed_objects(&more_val, "musicResponsiveListItemRenderer", &mut more_items);
                for item in more_items {
                    if let Some(mut track) = parse_list_item_track(item, &title) {
                        if track.thumbnail_url.is_none() {
                            track.thumbnail_url = thumbnail_url.clone();
                        }
                        enrich_collection_track(&mut track);
                        if seen_vids.insert(track.video_id.clone()) {
                            tracks.push(track);
                            if tracks.len() >= 25 {
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    let mut editable_headers = Vec::new();
    collect_keyed_objects(
        &json_val,
        "musicEditablePlaylistDetailHeaderRenderer",
        &mut editable_headers,
    );

    let privacy = editable_headers
        .first()
        .and_then(|eh| {
            let mut edit_headers = Vec::new();
            collect_keyed_objects(eh, "musicPlaylistEditHeaderRenderer", &mut edit_headers);
            edit_headers
                .first()
                .and_then(|h| h.get("privacy"))
                .and_then(|p| p.as_str())
        })
        .and_then(|p| normalize_privacy_status(Some(p)))
        .map(|s| s.to_string());

    let editable = if normalized == "VLLM"
        || normalized == "VLSE"
        || normalized.starts_with("UC")
        || is_album_browse
    {
        false
    } else {
        !editable_headers.is_empty()
            || header
                .map(|h| {
                    value_contains_any_key(
                        h,
                        &["deletePlaylistEndpoint", "playlistEditorEndpoint"],
                    )
                })
                .unwrap_or(false)
            || tracks.iter().any(|t| t.set_video_id.is_some())
    };

    Ok(YtmPlaylistDetail {
        browse_id: normalized,
        title,
        subtitle,
        thumbnail_url,
        tracks,
        artist_name: header_artist_name,
        artist_browse_id: header_artist_browse_id,
        description,
        editable,
        privacy,
    })
}

fn strip_vl_prefix(raw: &str) -> String {
    let trimmed = raw.trim();
    trimmed.strip_prefix("VL").unwrap_or(trimmed).trim().to_string()
}

fn normalize_privacy_status(raw: Option<&str>) -> Option<&'static str> {
    match raw.map(|s| s.trim().to_ascii_uppercase()).as_deref() {
        Some("PRIVATE") => Some("PRIVATE"),
        Some("UNLISTED") => Some("UNLISTED"),
        Some("PUBLIC") => Some("PUBLIC"),
        _ => None,
    }
}

fn ensure_mutation_ok(resp: &Value, fallback: &str) -> Result<(), String> {
    if let Some(err) = resp.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(fallback);
        return Err(msg.to_string());
    }
    if resp.get("status").and_then(|s| s.as_str()) == Some("STATUS_FAILED") {
        return Err(fallback.to_string());
    }
    Ok(())
}

fn validate_editable_playlist_id(raw: &str) -> Result<String, String> {
    let pid = strip_vl_prefix(raw);
    if pid.is_empty() || pid == "LM" || pid == "SE" {
        return Err("Esta playlist no se puede editar".to_string());
    }
    Ok(pid)
}

#[tauri::command]
pub async fn create_ytm_playlist(
    app: AppHandle,
    title: String,
    description: Option<String>,
    privacy_status: Option<String>,
    video_ids: Option<Vec<String>>,
) -> Result<YtmCard, String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para crear playlists".to_string());
    }
    let clean_title = title.trim();
    if clean_title.is_empty() {
        return Err("Escribe un nombre para la playlist".to_string());
    }
    let desc = description.unwrap_or_default().trim().to_string();
    let privacy = normalize_privacy_status(privacy_status.as_deref()).unwrap_or("PRIVATE");
    let clean_vids: Vec<String> = video_ids
        .unwrap_or_default()
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let mut payload = json!({
        "title": clean_title,
        "description": desc,
        "privacyStatus": privacy,
    });
    if !clean_vids.is_empty() {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("videoIds".to_string(), json!(clean_vids));
        }
    }

    let resp = innertube_post(&app, "playlist/create", payload).await?;
    ensure_mutation_ok(&resp, "No se pudo crear la playlist en YouTube Music")?;

    let playlist_id = resp
        .get("playlistId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "YouTube Music no devolvió el ID de la nueva playlist".to_string())?;

    let browse_id = normalize_browse_id(playlist_id);
    let count = clean_vids.len();
    let subtitle = format!(
        "Playlist · {} {}",
        count,
        if count == 1 { "tema" } else { "temas" }
    );

    Ok(YtmCard {
        id: browse_id.clone(),
        browse_id,
        title: clean_title.to_string(),
        subtitle,
        category: "playlist".to_string(),
        thumbnail_url: None,
        pinned_likes: false,
        editable: true,
    })
}

#[tauri::command]
pub async fn add_tracks_to_ytm_playlist(
    app: AppHandle,
    playlist_id: String,
    video_ids: Vec<String>,
) -> Result<Vec<YtmPlaylistAddedItem>, String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para editar playlists".to_string());
    }
    let raw_pid = validate_editable_playlist_id(&playlist_id)?;
    let clean_vids: Vec<String> = video_ids
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if clean_vids.is_empty() {
        return Err("No hay canciones válidas para agregar".to_string());
    }

    let actions: Vec<Value> = clean_vids
        .iter()
        .map(|vid| {
            json!({
                "action": "ACTION_ADD_VIDEO",
                "addedVideoId": vid,
                "dedupeOption": "DEDUPE_OPTION_SKIP"
            })
        })
        .collect();

    let resp = innertube_post(
        &app,
        "browse/edit_playlist",
        json!({ "playlistId": raw_pid, "actions": actions }),
    )
    .await?;
    ensure_mutation_ok(&resp, "No se pudo agregar la canción a la playlist")?;

    let mut added = Vec::new();
    if let Some(results) = resp.get("playlistEditResults").and_then(|v| v.as_array()) {
        for entry in results {
            if let Some(data) = entry.get("playlistEditVideoAddedResultData") {
                if let Some(vid) = data.get("videoId").and_then(|v| v.as_str()) {
                    let clean_vid = vid.trim();
                    if !clean_vid.is_empty() {
                        let set_id = data
                            .get("setVideoId")
                            .and_then(|v| v.as_str())
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .map(|s| s.to_string());
                        added.push(YtmPlaylistAddedItem {
                            video_id: clean_vid.to_string(),
                            set_video_id: set_id,
                        });
                    }
                }
            }
        }
    }

    if added.is_empty() {
        added = clean_vids
            .into_iter()
            .map(|video_id| YtmPlaylistAddedItem {
                video_id,
                set_video_id: None,
            })
            .collect();
    }

    Ok(added)
}

#[tauri::command]
pub async fn remove_track_from_ytm_playlist(
    app: AppHandle,
    playlist_id: String,
    video_id: String,
    set_video_id: Option<String>,
) -> Result<(), String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para editar playlists".to_string());
    }
    let raw_pid = validate_editable_playlist_id(&playlist_id)?;
    let clean_vid = video_id.trim();
    if clean_vid.is_empty() {
        return Err("Esta pista no tiene identificador de YouTube".to_string());
    }

    let resolved_set_id = match set_video_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(id) => id.to_string(),
        None => {
            let detail = get_ytm_playlist_tracks(app.clone(), normalize_browse_id(&raw_pid)).await?;
            detail
                .tracks
                .into_iter()
                .find(|t| t.video_id == clean_vid && t.set_video_id.is_some())
                .and_then(|t| t.set_video_id)
                .ok_or_else(|| "No se encontró esta canción en la playlist".to_string())?
        }
    };

    let resp = innertube_post(
        &app,
        "browse/edit_playlist",
        json!({
            "playlistId": raw_pid,
            "actions": [{
                "action": "ACTION_REMOVE_VIDEO",
                "removedVideoId": clean_vid,
                "setVideoId": resolved_set_id
            }]
        }),
    )
    .await?;
    ensure_mutation_ok(&resp, "No se pudo quitar la canción de la playlist")?;
    Ok(())
}

#[tauri::command]
pub async fn update_ytm_playlist(
    app: AppHandle,
    playlist_id: String,
    title: Option<String>,
    description: Option<String>,
    privacy_status: Option<String>,
) -> Result<(), String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para editar playlists".to_string());
    }
    let raw_pid = validate_editable_playlist_id(&playlist_id)?;

    let mut actions: Vec<Value> = Vec::new();
    if let Some(t) = title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        actions.push(json!({
            "action": "ACTION_SET_PLAYLIST_NAME",
            "playlistName": t
        }));
    }
    if let Some(d) = description {
        actions.push(json!({
            "action": "ACTION_SET_PLAYLIST_DESCRIPTION",
            "playlistDescription": d.trim()
        }));
    }
    if let Some(p) = normalize_privacy_status(privacy_status.as_deref()) {
        actions.push(json!({
            "action": "ACTION_SET_PLAYLIST_PRIVACY",
            "playlistPrivacy": p
        }));
    }

    if actions.is_empty() {
        return Ok(());
    }

    let resp = innertube_post(
        &app,
        "browse/edit_playlist",
        json!({ "playlistId": raw_pid, "actions": actions }),
    )
    .await?;
    ensure_mutation_ok(&resp, "No se pudo actualizar la playlist")?;
    Ok(())
}

#[tauri::command]
pub async fn delete_ytm_playlist(app: AppHandle, playlist_id: String) -> Result<(), String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para eliminar playlists".to_string());
    }
    let raw_pid = validate_editable_playlist_id(&playlist_id)?;
    let resp = innertube_post(&app, "playlist/delete", json!({ "playlistId": raw_pid })).await?;
    ensure_mutation_ok(&resp, "No se pudo eliminar la playlist")?;
    Ok(())
}

fn generate_cpn() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static COUNTER: AtomicU64 = AtomicU64::new(1);
    const ALPHABET: &[u8] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x9e3779b97f4a7c15);
    let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
    let mut state = nanos ^ seq.wrapping_mul(0xbf58476d1ce4e5b9);
    if state == 0 {
        state = 0x94d049bb133111eb;
    }

    let mut out = String::with_capacity(16);
    for _ in 0..16 {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        let idx = (state as usize) & 63;
        out.push(ALPHABET[idx] as char);
    }
    out
}

fn build_tracking_url(base_url: &str, cpn: &str, extra_params: &str) -> String {
    let rewritten = if let Some(rest) = base_url.strip_prefix("https://s.youtube.com") {
        format!("https://music.youtube.com{rest}")
    } else if let Some(rest) = base_url.strip_prefix("http://s.youtube.com") {
        format!("https://music.youtube.com{rest}")
    } else {
        base_url.to_string()
    };

    let sep = if rewritten.contains('?') { '&' } else { '?' };
    format!(
        "{rewritten}{sep}ver=2&c=WEB_REMIX&cver={}&cpn={cpn}{extra_params}",
        auth::YTM_CLIENT_VERSION
    )
}

async fn send_ytm_tracking_ping(app: &AppHandle, url: &str) {
    let Some(session) = auth::load_session(app) else {
        return;
    };
    let auth_header = auth::build_authorization_header(&session.cookie_header, &session.sapisid);
    let auth_user = session.auth_user_str().to_string();
    let resp = shared_client()
        .get(url)
        .header("Origin", auth::YTM_ORIGIN)
        .header("Referer", format!("{}/", auth::YTM_ORIGIN))
        .header("X-Origin", auth::YTM_ORIGIN)
        .header("X-Youtube-Client-Name", "67")
        .header("X-Youtube-Client-Version", auth::YTM_CLIENT_VERSION)
        .header("User-Agent", auth::EDGE_USER_AGENT)
        .header("Cookie", session.cookie_header)
        .header("Authorization", auth_header)
        .header("X-Goog-AuthUser", auth_user)
        .send()
        .await;

    if let Ok(r) = resp {
        let set_cookies: Vec<String> = r
            .headers()
            .get_all(reqwest::header::SET_COOKIE)
            .iter()
            .filter_map(|v| v.to_str().ok().map(|s| s.to_string()))
            .collect();
        if !set_cookies.is_empty() {
            auth::update_session_cookies(app, &set_cookies);
        }
    }
}

#[tauri::command]
pub async fn report_ytm_playback(app: AppHandle, video_id: String) -> Result<(), String> {
    let Some(session) = auth::load_session(&app) else {
        return Ok(());
    };
    let clean_vid = video_id.trim();
    if clean_vid.is_empty()
        || !clean_vid
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Ok(());
    }

    let payload = json!({
        "videoId": clean_vid,
        "contentCheckOk": true,
        "racyCheckOk": true,
        "context": {
            "client": {
                "clientName": "VISIONOS",
                "clientVersion": "0.1",
                "osName": "visionOS",
                "osVersion": "1.3.21O771",
                "hl": "es"
            }
        }
    });

    let auth_header = auth::build_authorization_header(&session.cookie_header, &session.sapisid);
    let auth_user = session.auth_user_str().to_string();
    let resp = shared_client()
        .post(format!("{}/youtubei/v1/player?prettyPrint=false", auth::YTM_ORIGIN))
        .header("Origin", auth::YTM_ORIGIN)
        .header("Referer", format!("{}/", auth::YTM_ORIGIN))
        .header("X-Origin", auth::YTM_ORIGIN)
        .header("X-Youtube-Client-Name", "101")
        .header("X-Youtube-Client-Version", "0.1")
        .header(
            "User-Agent",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        )
        .header("Cookie", session.cookie_header)
        .header("Authorization", auth_header)
        .header("X-Goog-AuthUser", auth_user)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Error reportando reproducción: {e}"))?;

    let set_cookies: Vec<String> = resp
        .headers()
        .get_all(reqwest::header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok().map(|s| s.to_string()))
        .collect();
    if !set_cookies.is_empty() {
        auth::update_session_cookies(&app, &set_cookies);
    }

    if !resp.status().is_success() {
        return Ok(());
    }

    let Ok(val) = resp.json::<Value>().await else {
        return Ok(());
    };

    let playback_base = val
        .pointer("/playbackTracking/videostatsPlaybackUrl/baseUrl")
        .and_then(|v| v.as_str());
    let watchtime_base = val
        .pointer("/playbackTracking/videostatsWatchtimeUrl/baseUrl")
        .and_then(|v| v.as_str());

    let cpn = generate_cpn();
    if let Some(base) = playback_base.filter(|s| !s.is_empty()) {
        let url = build_tracking_url(base, &cpn, "");
        send_ytm_tracking_ping(&app, &url).await;
    }
    if let Some(base) = watchtime_base.filter(|s| !s.is_empty()) {
        let url = build_tracking_url(
            base,
            &cpn,
            "&st=0&et=10&cmt=10&rt=10&state=playing&muted=0&final=1",
        );
        send_ytm_tracking_ping(&app, &url).await;
    }

    Ok(())
}

#[tauri::command]
pub async fn move_track_in_ytm_playlist(
    app: AppHandle,
    playlist_id: String,
    set_video_id: Option<String>,
    video_id: Option<String>,
    successor_set_video_id: Option<String>,
    successor_video_id: Option<String>,
) -> Result<(), String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para editar playlists".to_string());
    }
    let raw_pid = validate_editable_playlist_id(&playlist_id)?;

    let mut moved_set_id = set_video_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let mut succ_set_id = successor_set_video_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    let needs_succ_lookup = succ_set_id.is_none()
        && successor_video_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .is_some();

    if moved_set_id.is_none() || needs_succ_lookup {
        let detail = get_ytm_playlist_tracks(app.clone(), normalize_browse_id(&raw_pid)).await?;
        if moved_set_id.is_none() {
            if let Some(vid) = video_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                moved_set_id = detail
                    .tracks
                    .iter()
                    .find(|t| t.video_id == vid && t.set_video_id.is_some())
                    .and_then(|t| t.set_video_id.clone());
            }
        }
        if needs_succ_lookup {
            if let Some(svid) = successor_video_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                succ_set_id = detail
                    .tracks
                    .iter()
                    .find(|t| t.video_id == svid && t.set_video_id.is_some())
                    .and_then(|t| t.set_video_id.clone());
            }
        }
    }

    let Some(moved_id) = moved_set_id else {
        return Err("No se pudo mover esta canción en la playlist".to_string());
    };

    let action = if let Some(succ_id) = succ_set_id {
        json!({
            "action": "ACTION_MOVE_VIDEO_BEFORE",
            "setVideoId": moved_id,
            "movedSetVideoIdSuccessor": succ_id
        })
    } else {
        json!({
            "action": "ACTION_MOVE_VIDEO_BEFORE",
            "setVideoId": moved_id
        })
    };

    let resp = innertube_post(
        &app,
        "browse/edit_playlist",
        json!({ "playlistId": raw_pid, "actions": [action] }),
    )
    .await?;
    ensure_mutation_ok(&resp, "No se pudo reordenar la playlist")?;
    Ok(())
}

fn extract_scored_panel_entries(
    val: &Value,
    label: &str,
    excluded_vids: &HashSet<String>,
) -> Vec<(YtmTrack, bool, bool)> {
    let mut panels = Vec::new();
    collect_keyed_objects(val, "playlistPanelRenderer", &mut panels);

    let panel_entries: Vec<&Value> = panels
        .iter()
        .filter_map(|p| p.get("contents").and_then(|c| c.as_array()))
        .flat_map(|arr| arr.iter())
        .collect();

    let mut out = Vec::new();

    if !panel_entries.is_empty() {
        for entry in panel_entries {
            let chosen = if let Some(wrapper) = entry.get("playlistPanelVideoWrapperRenderer") {
                let mut group: Vec<&Value> = Vec::new();
                if let Some(primary) = wrapper
                    .get("primaryRenderer")
                    .and_then(|v| v.get("playlistPanelVideoRenderer"))
                {
                    group.push(primary);
                }
                if let Some(counterparts) = wrapper.get("counterpart").and_then(|v| v.as_array()) {
                    for cp in counterparts {
                        if let Some(r) = cp
                            .get("counterpartRenderer")
                            .and_then(|v| v.get("playlistPanelVideoRenderer"))
                        {
                            group.push(r);
                        }
                    }
                }
                if group.is_empty() {
                    continue;
                }
                let matches_excluded = group.iter().any(|r| {
                    r.get("videoId")
                        .and_then(|v| v.as_str())
                        .map(|id| excluded_vids.contains(id))
                        .unwrap_or(false)
                });
                if matches_excluded {
                    continue;
                }
                let Some(atv) = group
                    .into_iter()
                    .find(|r| extract_music_video_type(r) == Some("MUSIC_VIDEO_TYPE_ATV"))
                else {
                    continue;
                };
                atv
            } else if let Some(renderer) = entry.get("playlistPanelVideoRenderer") {
                if extract_music_video_type(renderer) != Some("MUSIC_VIDEO_TYPE_ATV") {
                    continue;
                }
                renderer
            } else {
                continue;
            };

            let Some(mut track) = extract_panel_track(chosen) else {
                continue;
            };
            if excluded_vids.contains(&track.video_id) {
                continue;
            }
            track.playlist_name = label.to_string();
            out.push((track, true, false));
        }
        return out;
    }

    let mut renderers = Vec::new();
    collect_keyed_objects(val, "playlistPanelVideoRenderer", &mut renderers);
    for renderer in renderers {
        if extract_music_video_type(renderer) != Some("MUSIC_VIDEO_TYPE_ATV") {
            continue;
        }
        let Some(mut track) = extract_panel_track(renderer) else {
            continue;
        };
        if excluded_vids.contains(&track.video_id) {
            continue;
        }
        track.playlist_name = label.to_string();
        out.push((track, true, false));
    }
    out
}

fn is_youtube_video_thumbnail(url: &Option<String>) -> bool {
    let Some(raw) = url.as_deref() else {
        return false;
    };
    let lower = raw.to_ascii_lowercase();
    lower.contains("i.ytimg.com") || lower.contains("i9.ytimg.com")
}

fn rank_playlist_recommendations(
    sources: Vec<(bool, Vec<(YtmTrack, bool, bool)>)>,
    playlist_artist_keys: &HashSet<String>,
    excluded_vids: &HashSet<String>,
    excluded_titles: &HashSet<String>,
    limit: usize,
) -> Vec<YtmTrack> {
    struct RecEntry {
        track: YtmTrack,
        score: i32,
        panel_hits: usize,
        first_seen: usize,
        primary_artist_key: String,
    }

    let mut entries: Vec<RecEntry> = Vec::new();
    let mut idx_by_vid: HashMap<String, usize> = HashMap::new();
    let mut seq = 0usize;

    for (is_playlist_radio, list) in sources {
        let mut seen_in_source = HashSet::new();
        for (pos, (track, is_atv, is_ugc)) in list.into_iter().enumerate() {
            if !is_atv || is_ugc || excluded_vids.contains(&track.video_id) {
                continue;
            }
            let title_key = normalize_title_key(&track.title);
            if !title_key.is_empty() && excluded_titles.contains(&title_key) {
                continue;
            }
            if !seen_in_source.insert(track.video_id.clone()) {
                continue;
            }
            let artist_keys = split_artist_fallback(&track.artist);
            let matches_artist = artist_keys
                .iter()
                .any(|k| !k.is_empty() && playlist_artist_keys.contains(k));
            let pos_bonus = 20i32.saturating_sub(pos as i32);
            let atv_bonus = 15;
            let pl_bonus = if is_playlist_radio { 10 } else { 0 };
            let artist_bonus = if matches_artist { 22 } else { 0 };
            let dur_penalty = if track.duration_sec > 720 { -20 } else { 0 };

            if let Some(&idx) = idx_by_vid.get(&track.video_id) {
                let entry = &mut entries[idx];
                entry.panel_hits += 1;
                entry.score += 40 + (if is_playlist_radio { 10 } else { 0 });
                if entry.track.duration_sec == 0 && track.duration_sec > 0 {
                    entry.track.duration_sec = track.duration_sec;
                }
                if entry.track.thumbnail_url.is_none() && track.thumbnail_url.is_some() {
                    entry.track.thumbnail_url = track.thumbnail_url;
                }
            } else {
                let primary_artist_key = artist_keys
                    .first()
                    .cloned()
                    .unwrap_or_else(|| normalize_artist_key(&track.artist));
                let idx = entries.len();
                idx_by_vid.insert(track.video_id.clone(), idx);
                entries.push(RecEntry {
                    track,
                    score: pos_bonus + atv_bonus + pl_bonus + artist_bonus + dur_penalty,
                    panel_hits: 1,
                    first_seen: seq,
                    primary_artist_key,
                });
                seq += 1;
            }
        }
    }

    entries.sort_by(|a, b| {
        b.score
            .cmp(&a.score)
            .then_with(|| b.panel_hits.cmp(&a.panel_hits))
            .then_with(|| a.first_seen.cmp(&b.first_seen))
    });

    let mut seen_titles = HashSet::new();
    let mut artist_counts: HashMap<String, usize> = HashMap::new();
    let mut out: Vec<YtmTrack> = Vec::new();
    let mut overflow: Vec<YtmTrack> = Vec::new();

    for entry in entries {
        let title_key = normalize_title_key(&entry.track.title);
        if !title_key.is_empty() && !seen_titles.insert(title_key) {
            continue;
        }
        let a_key = entry.primary_artist_key;
        let count = if a_key.is_empty() {
            0
        } else {
            artist_counts.get(&a_key).copied().unwrap_or(0)
        };
        if !a_key.is_empty() && count >= 2 {
            overflow.push(entry.track);
            continue;
        }
        if !a_key.is_empty() {
            artist_counts.insert(a_key, count + 1);
        }
        out.push(entry.track);
        if out.len() >= limit {
            return out;
        }
    }

    for track in overflow {
        out.push(track);
        if out.len() >= limit {
            break;
        }
    }

    out
}

#[tauri::command]
pub async fn get_ytm_playlist_recommendations(
    app: AppHandle,
    playlist_id: Option<String>,
    seed_video_ids: Vec<String>,
    seed_artists: Option<Vec<String>>,
    exclude_video_ids: Vec<String>,
    exclude_titles: Option<Vec<String>>,
) -> Result<Vec<YtmTrack>, String> {
    let clean_seeds: Vec<String> = seed_video_ids
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| {
            !s.is_empty()
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        })
        .collect();

    let mut excluded_vids: HashSet<String> = exclude_video_ids
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    for seed in &clean_seeds {
        excluded_vids.insert(seed.clone());
    }

    let mut excluded_titles: HashSet<String> = HashSet::new();
    for raw_title in exclude_titles.unwrap_or_default() {
        let key = normalize_title_key(&raw_title);
        if !key.is_empty() {
            excluded_titles.insert(key);
        }
    }

    let mut playlist_artist_keys: HashSet<String> = HashSet::new();
    for raw_artist in seed_artists.unwrap_or_default() {
        for key in split_artist_fallback(&raw_artist) {
            if !key.is_empty() {
                playlist_artist_keys.insert(key);
            }
        }
    }

    let mut sources: Vec<(bool, Vec<(YtmTrack, bool, bool)>)> = Vec::new();

    if !clean_seeds.is_empty() {
        let raw_pid = playlist_id
            .as_deref()
            .map(strip_vl_prefix)
            .filter(|s| s.starts_with("PL"));

        let mut picked: Vec<String> = Vec::new();
        for idx in [
            clean_seeds.len() - 1,
            clean_seeds.len() / 2,
            0usize,
        ] {
            if let Some(vid) = clean_seeds.get(idx) {
                if !picked.contains(vid) {
                    picked.push(vid.clone());
                }
            }
        }
        let s0 = picked.first().cloned();
        let s1 = picked.get(1).cloned();
        let s2 = picked.get(2).cloned();

        let (pl_res, s0_res, s1_res, s2_res) = tokio::join!(
            async {
                if let Some(pid) = raw_pid {
                    innertube_post(
                        &app,
                        "next",
                        json!({
                            "playlistId": format!("RDAMPL{pid}"),
                            "isAudioOnly": true,
                            "enablePersistentPlaylistPanel": true
                        }),
                    )
                    .await
                    .ok()
                } else {
                    None
                }
            },
            async {
                if let Some(vid) = s0 {
                    innertube_post(
                        &app,
                        "next",
                        json!({
                            "videoId": vid,
                            "playlistId": format!("RDAMVM{vid}"),
                            "isAudioOnly": true,
                            "enablePersistentPlaylistPanel": true
                        }),
                    )
                    .await
                    .ok()
                } else {
                    None
                }
            },
            async {
                if let Some(vid) = s1 {
                    innertube_post(
                        &app,
                        "next",
                        json!({
                            "videoId": vid,
                            "playlistId": format!("RDAMVM{vid}"),
                            "isAudioOnly": true,
                            "enablePersistentPlaylistPanel": true
                        }),
                    )
                    .await
                    .ok()
                } else {
                    None
                }
            },
            async {
                if let Some(vid) = s2 {
                    innertube_post(
                        &app,
                        "next",
                        json!({
                            "videoId": vid,
                            "playlistId": format!("RDAMVM{vid}"),
                            "isAudioOnly": true,
                            "enablePersistentPlaylistPanel": true
                        }),
                    )
                    .await
                    .ok()
                } else {
                    None
                }
            }
        );

        if let Some(resp) = pl_res {
            sources.push((
                true,
                extract_scored_panel_entries(&resp, "Recomendado", &excluded_vids),
            ));
        }
        for resp in [s0_res, s1_res, s2_res].into_iter().flatten() {
            sources.push((
                false,
                extract_scored_panel_entries(&resp, "Recomendado", &excluded_vids),
            ));
        }
    }

    let mut out = rank_playlist_recommendations(
        sources,
        &playlist_artist_keys,
        &excluded_vids,
        &excluded_titles,
        24,
    );

    if clean_seeds.is_empty() || out.len() < 5 {
        let mut seen_vids: HashSet<String> = out.iter().map(|t| t.video_id.clone()).collect();
        let mut seen_titles: HashSet<String> = out
            .iter()
            .map(|t| normalize_title_key(&t.title))
            .filter(|k| !k.is_empty())
            .collect();
        if let Ok(home) = get_ytm_home(app.clone()).await {
            for track in home.quick_picks.into_iter().chain(
                home.shelves
                    .into_iter()
                    .flat_map(|s| s.items.into_iter().filter_map(|i| i.track)),
            ) {
                if excluded_vids.contains(&track.video_id)
                    || is_youtube_video_thumbnail(&track.thumbnail_url)
                    || !seen_vids.insert(track.video_id.clone())
                {
                    continue;
                }
                let tk = normalize_title_key(&track.title);
                if !tk.is_empty() && (excluded_titles.contains(&tk) || !seen_titles.insert(tk)) {
                    continue;
                }
                out.push(track);
                if out.len() >= 24 {
                    break;
                }
            }
        }
    }

    Ok(out)
}

#[tauri::command]
pub async fn set_ytm_like_status(
    app: AppHandle,
    video_id: String,
    liked: bool,
) -> Result<(), String> {
    let trimmed = video_id.trim();
    if trimmed.is_empty() {
        return Err("Esta pista no tiene identificador de YouTube".to_string());
    }
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para guardar en Me gusta".to_string());
    }

    let endpoint = if liked { "like/like" } else { "like/removelike" };
    let payload = json!({
        "target": {
            "videoId": trimmed
        }
    });

    innertube_post(&app, endpoint, payload).await?;
    Ok(())
}

#[tauri::command]
pub async fn check_network_online() -> bool {
    let client = ping_client();
    if client
        .get("https://music.youtube.com/generate_204")
        .send()
        .await
        .is_ok()
    {
        return true;
    }
    tokio::time::sleep(Duration::from_millis(600)).await;
    client
        .get("https://www.google.com/generate_204")
        .send()
        .await
        .is_ok()
}

fn parse_top_result(card: &Value) -> Option<YtmTopResult> {
    let title = card.get("title").and_then(extract_runs_text)?;
    let subtitle = card
        .get("subtitle")
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "YouTube Music".to_string());

    let on_tap = card.get("onTap");
    let browse_id = on_tap
        .and_then(|o| o.get("browseEndpoint"))
        .and_then(|b| b.get("browseId"))
        .and_then(|id| id.as_str())
        .map(normalize_browse_id);

    let video_id = on_tap
        .and_then(|o| o.get("watchEndpoint"))
        .and_then(|w| w.get("videoId"))
        .and_then(|id| id.as_str())
        .map(|s| s.to_string())
        .or_else(|| {
            card.get("buttons")
                .and_then(|b| b.as_array())
                .and_then(|arr| arr.first())
                .and_then(|btn| btn.get("buttonRenderer"))
                .and_then(|r| r.get("command"))
                .and_then(|c| c.get("watchEndpoint"))
                .and_then(|w| w.get("videoId"))
                .and_then(|id| id.as_str())
                .map(|s| s.to_string())
        });

    let kind = match on_tap.and_then(extract_page_type) {
        Some("MUSIC_PAGE_TYPE_ARTIST") => "Artista".to_string(),
        Some("MUSIC_PAGE_TYPE_ALBUM") => "Álbum".to_string(),
        Some("MUSIC_PAGE_TYPE_PLAYLIST") => "Playlist".to_string(),
        _ if video_id.is_some() => "Canción".to_string(),
        _ => "Resultado".to_string(),
    };

    let thumbnail_url = card.get("thumbnail").and_then(extract_best_thumbnail);

    let mut sub_tracks = Vec::new();
    let mut seen_sub = HashSet::new();
    if let Some(contents) = card.get("contents").and_then(|c| c.as_array()) {
        for entry in contents {
            let Some(item) = entry.get("musicResponsiveListItemRenderer") else {
                continue;
            };
            let Some(mut track) = parse_list_item_track(item, "Búsqueda") else {
                continue;
            };
            if track.artist == "YouTube Music" && kind == "Artista" {
                track.artist = title.clone();
            }
            if seen_sub.insert(track.video_id.clone()) {
                sub_tracks.push(track);
                if sub_tracks.len() >= 4 {
                    break;
                }
            }
        }
    }

    Some(YtmTopResult {
        title,
        subtitle,
        kind,
        thumbnail_url,
        video_id,
        browse_id,
        sub_tracks,
    })
}

fn search_params_for_filter(filter: Option<&str>) -> Option<&'static str> {
    match filter {
        Some("songs") => Some("EgWKAQIIAWoKEAMQBBAJEAoQBQ=="),
        Some("videos") => Some("EgWKAQIQAWoKEAMQBBAJEAoQBQ=="),
        Some("albums") => Some("EgWKAQIYAWoKEAMQBBAJEAoQBQ=="),
        Some("playlists") => Some("EgeKAQQoAEABagoQAxAEEAkQChAF"),
        Some("artists") => Some("EgWKAQIgAWoKEAMQBBAJEAoQBQ=="),
        _ => None,
    }
}

fn extract_flex_subline(renderer: &Value) -> String {
    renderer
        .get("flexColumns")
        .and_then(|c| c.as_array())
        .and_then(|cols| cols.get(1))
        .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
        .and_then(|r| r.get("text"))
        .and_then(extract_runs_text)
        .unwrap_or_default()
        .to_lowercase()
}

fn parse_search_response(json_val: &Value, filter: Option<&str>) -> YtmSearchResult {
    let mut card_shelves = Vec::new();
    collect_keyed_objects(json_val, "musicCardShelfRenderer", &mut card_shelves);
    let top_result = card_shelves.first().and_then(|c| parse_top_result(c));

    let mut top_skip_ids: HashSet<String> = HashSet::new();
    if let Some(top) = &top_result {
        if let Some(vid) = &top.video_id {
            top_skip_ids.insert(vid.clone());
        }
        if let Some(bid) = &top.browse_id {
            top_skip_ids.insert(bid.clone());
        }
        for sub in &top.sub_tracks {
            top_skip_ids.insert(sub.video_id.clone());
        }
    }

    let mut songs = Vec::new();
    let mut albums = Vec::new();
    let mut playlists = Vec::new();
    let mut artists = Vec::new();
    let mut videos = Vec::new();
    let mut more_results = Vec::new();

    let mut seen_songs = HashSet::new();
    let mut seen_albums = HashSet::new();
    let mut seen_playlists = HashSet::new();
    let mut seen_artists = HashSet::new();
    let mut seen_videos = HashSet::new();
    let mut seen_more = HashSet::new();
    let mut seen_ptrs: HashSet<usize> = HashSet::new();

    let mut classify_item = |shelf_title: &str, item: &Value, from_item_section: bool| {
        let nav_page_type = item.get("navigationEndpoint").and_then(extract_page_type);
        let sub_text = extract_flex_subline(item);
        let is_album = filter == Some("albums")
            || shelf_title.contains("álbum")
            || shelf_title.contains("album")
            || nav_page_type == Some("MUSIC_PAGE_TYPE_ALBUM");
        let is_playlist = filter == Some("playlists")
            || shelf_title.contains("playlist")
            || shelf_title.contains("lista")
            || nav_page_type == Some("MUSIC_PAGE_TYPE_PLAYLIST");
        let is_artist = filter == Some("artists")
            || shelf_title.contains("artista")
            || shelf_title.contains("artist")
            || nav_page_type == Some("MUSIC_PAGE_TYPE_ARTIST");
        let is_video = filter == Some("videos")
            || shelf_title.contains("video")
            || shelf_title.contains("vídeo")
            || sub_text.starts_with("vídeo")
            || sub_text.starts_with("video");

        if is_album {
            if let Some(mut card) = parse_list_item_card(item, "album") {
                card.category = "album".to_string();
                if seen_albums.insert(card.browse_id.clone()) {
                    albums.push(card.clone());
                }
                if from_item_section
                    && !top_skip_ids.contains(&card.browse_id)
                    && seen_more.insert(card.browse_id.clone())
                    && more_results.len() < 16
                {
                    more_results.push(YtmSearchMoreItem {
                        kind: "card".to_string(),
                        card: Some(card),
                        track: None,
                    });
                }
            }
        } else if is_playlist {
            if let Some(mut card) = parse_list_item_card(item, "playlist") {
                card.category = "playlist".to_string();
                if seen_playlists.insert(card.browse_id.clone()) {
                    playlists.push(card.clone());
                }
                if from_item_section
                    && !top_skip_ids.contains(&card.browse_id)
                    && seen_more.insert(card.browse_id.clone())
                    && more_results.len() < 16
                {
                    more_results.push(YtmSearchMoreItem {
                        kind: "card".to_string(),
                        card: Some(card),
                        track: None,
                    });
                }
            }
        } else if is_artist {
            if let Some(mut card) = parse_list_item_card(item, "artist") {
                card.category = "artist".to_string();
                if seen_artists.insert(card.browse_id.clone()) {
                    artists.push(card.clone());
                }
                if from_item_section
                    && !top_skip_ids.contains(&card.browse_id)
                    && seen_more.insert(card.browse_id.clone())
                    && more_results.len() < 16
                {
                    more_results.push(YtmSearchMoreItem {
                        kind: "card".to_string(),
                        card: Some(card),
                        track: None,
                    });
                }
            }
        } else if is_video {
            if let Some(track) = parse_list_item_track(item, "Videos YT") {
                if seen_videos.insert(track.video_id.clone()) {
                    videos.push(track.clone());
                }
                if from_item_section
                    && !top_skip_ids.contains(&track.video_id)
                    && seen_more.insert(track.video_id.clone())
                    && more_results.len() < 16
                {
                    more_results.push(YtmSearchMoreItem {
                        kind: "track".to_string(),
                        card: None,
                        track: Some(track),
                    });
                }
            }
        } else if let Some(track) = parse_list_item_track(item, "Búsqueda") {
            if seen_songs.insert(track.video_id.clone()) {
                songs.push(track.clone());
            }
            if from_item_section
                && !top_skip_ids.contains(&track.video_id)
                && seen_more.insert(track.video_id.clone())
                && more_results.len() < 16
            {
                more_results.push(YtmSearchMoreItem {
                    kind: "track".to_string(),
                    card: None,
                    track: Some(track),
                });
            }
        }
    };

    let mut shelves = Vec::new();
    collect_keyed_objects(json_val, "musicShelfRenderer", &mut shelves);

    for shelf in shelves {
        let shelf_title = shelf
            .get("title")
            .and_then(extract_runs_text)
            .unwrap_or_default()
            .to_lowercase();

        let Some(contents) = shelf.get("contents").and_then(|c| c.as_array()) else {
            continue;
        };

        for entry in contents {
            let Some(item) = entry.get("musicResponsiveListItemRenderer") else {
                continue;
            };
            seen_ptrs.insert(item as *const Value as usize);
            classify_item(&shelf_title, item, false);
        }
    }

    let include_more = filter.is_none() || filter == Some("all");
    for (container_key, items_key) in [
        ("itemSectionRenderer", "contents"),
        ("musicShelfContinuation", "contents"),
        ("appendContinuationItemsAction", "continuationItems"),
    ] {
        let mut sections = Vec::new();
        collect_keyed_objects(json_val, container_key, &mut sections);
        for section in sections {
            let Some(entries) = section.get(items_key).and_then(|c| c.as_array()) else {
                continue;
            };
            for entry in entries {
                let Some(item) = entry.get("musicResponsiveListItemRenderer") else {
                    continue;
                };
                if !seen_ptrs.insert(item as *const Value as usize) {
                    continue;
                }
                classify_item("", item, include_more);
            }
        }
    }

    if more_results.is_empty() && include_more {
        for card in albums
            .iter()
            .chain(playlists.iter())
            .chain(artists.iter())
        {
            if !top_skip_ids.contains(&card.browse_id)
                && seen_more.insert(card.browse_id.clone())
                && more_results.len() < 16
            {
                more_results.push(YtmSearchMoreItem {
                    kind: "card".to_string(),
                    card: Some(card.clone()),
                    track: None,
                });
            }
        }
    }

    let continuation_token = extract_continuation_token(json_val);
    let visitor_data = json_val
        .get("responseContext")
        .and_then(|r| r.get("visitorData"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty());

    YtmSearchResult {
        top_result,
        songs,
        albums,
        playlists,
        artists,
        videos,
        more_results,
        continuation_token,
        visitor_data,
    }
}

fn empty_search_result() -> YtmSearchResult {
    YtmSearchResult {
        top_result: None,
        songs: Vec::new(),
        albums: Vec::new(),
        playlists: Vec::new(),
        artists: Vec::new(),
        videos: Vec::new(),
        more_results: Vec::new(),
        continuation_token: None,
        visitor_data: None,
    }
}

#[tauri::command]
pub async fn search_ytm(
    app: AppHandle,
    query: String,
    filter: Option<String>,
) -> Result<YtmSearchResult, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(empty_search_result());
    }

    let mut payload = json!({ "query": trimmed });
    if let Some(params) = search_params_for_filter(filter.as_deref()) {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("params".to_string(), json!(params));
        }
    }

    let json_val = innertube_post(&app, "search", payload).await?;
    Ok(parse_search_response(&json_val, filter.as_deref()))
}

#[tauri::command]
pub async fn search_ytm_more(
    app: AppHandle,
    continuation: String,
    visitor_data: Option<String>,
    filter: Option<String>,
) -> Result<YtmSearchResult, String> {
    let trimmed = continuation.trim();
    if trimmed.is_empty() {
        return Ok(empty_search_result());
    }

    let json_val = innertube_post_with_visitor(
        &app,
        "search",
        json!({ "continuation": trimmed }),
        visitor_data.as_deref(),
    )
    .await?;
    Ok(parse_search_response(&json_val, filter.as_deref()))
}

async fn run_yt_dlp(video_id: &str, format: &str, cookies: Option<&std::path::Path>) -> Result<String, String> {
    let url = format!("https://music.youtube.com/watch?v={video_id}");
    let mut cmd = Command::new("yt-dlp");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    cmd.args([
        "-f",
        format,
        "-g",
        "--no-playlist",
        "--no-warnings",
    ]);
    if let Some(cookie_path) = cookies {
        cmd.arg("--cookies").arg(cookie_path);
    }
    cmd.arg(&url);
    cmd.kill_on_drop(true);

    let output = tokio::time::timeout(Duration::from_secs(20), cmd.output())
        .await
        .map_err(|_| "Tiempo de espera agotado al resolver el audio".to_string())?
        .map_err(|e| format!("No se pudo ejecutar yt-dlp: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(stderr.trim().to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .map(|l| l.trim())
        .find(|l| l.starts_with("https://") || l.starts_with("http://"))
        .map(|s| s.to_string())
        .ok_or_else(|| "yt-dlp no devolvió una URL de audio válida".to_string())
}

async fn fallback_yt_dlp(app: &AppHandle, video_id: &str, format_str: &str) -> Result<String, String> {
    match run_yt_dlp(video_id, format_str, None).await {
        Ok(u) => Ok(u),
        Err(first_err) => {
            if let Some(cookie_path) = auth::cookies_path(app) {
                run_yt_dlp(video_id, format_str, Some(cookie_path.as_path()))
                    .await
                    .map_err(|_| format!("No se pudo obtener el audio: {first_err}"))
            } else {
                Err(format!("No se pudo obtener el audio: {first_err}"))
            }
        }
    }
}

async fn fetch_fresh_visitor_data() -> Result<String, String> {
    let client = shared_client();
    let payload = json!({
        "context": {
            "client": {
                "clientName": "WEB",
                "clientVersion": "2.20260101.00.00"
            }
        }
    });

    let resp = client
        .post("https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false")
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Error obteniendo visitorData: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("visitor_id respondió {}", resp.status()));
    }

    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("JSON inválido de visitor_id: {e}"))?;

    val.get("responseContext")
        .and_then(|c| c.get("visitorData"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .ok_or_else(|| "visitorData vacío en respuesta".to_string())
}

async fn get_visitor_data(force_refresh: bool) -> Result<String, String> {
    let lock = VISITOR_CACHE.get_or_init(|| tokio::sync::RwLock::new(None));

    if !force_refresh {
        let guard = lock.read().await;
        if let Some((cached, ts)) = guard.as_ref() {
            if ts.elapsed() < VISITOR_TTL {
                return Ok(cached.clone());
            }
        }
    }

    let fresh = fetch_fresh_visitor_data().await?;
    let mut guard = lock.write().await;
    *guard = Some((fresh.clone(), Instant::now()));
    Ok(fresh)
}

pub async fn warmup_visitor_data() {
    let _ = get_visitor_data(false).await;
}

async fn query_visionos(
    video_id: &str,
    quality: &str,
    visitor_data: &str,
) -> Result<(String, Option<u64>, Option<String>), String> {
    let client = shared_client();
    let payload = json!({
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true,
        "context": {
            "client": {
                "clientName": "VISIONOS",
                "clientVersion": "0.1",
                "osName": "visionOS",
                "osVersion": "1.3.21O771",
                "visitorData": visitor_data,
                "hl": "es"
            }
        }
    });

    let resp = client
        .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
        .header(
            "User-Agent",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
        )
        .header("X-Youtube-Client-Name", "101")
        .header("X-Youtube-Client-Version", "0.1")
        .header("X-Goog-Visitor-Id", visitor_data)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("InnerTube VISIONOS error: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("InnerTube VISIONOS respondió {}", resp.status()));
    }

    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("JSON inválido de InnerTube VISIONOS: {e}"))?;

    let status = val
        .get("playabilityStatus")
        .and_then(|p| p.get("status"))
        .and_then(|s| s.as_str())
        .unwrap_or("");
    if status != "OK" {
        return Err(format!("VISIONOS playabilityStatus={status}"));
    }

    let duration_sec = val
        .get("videoDetails")
        .and_then(|v| v.get("lengthSeconds"))
        .and_then(|d| {
            d.as_u64()
                .or_else(|| d.as_str().and_then(|s| s.parse::<u64>().ok()))
        })
        .filter(|d| *d > 0);

    let thumbnail_url = val
        .get("videoDetails")
        .and_then(|v| v.get("thumbnail"))
        .and_then(extract_best_thumbnail);

    let formats = val
        .get("streamingData")
        .and_then(|s| s.get("adaptiveFormats"))
        .and_then(|f| f.as_array())
        .ok_or_else(|| "Sin adaptiveFormats en InnerTube VISIONOS".to_string())?;

    let mut mp4_candidates: Vec<(u64, String)> = Vec::new();
    let mut webm_candidates: Vec<(u64, String)> = Vec::new();
    let mut other_candidates: Vec<(u64, String)> = Vec::new();

    for fmt in formats {
        let Some(mime) = fmt.get("mimeType").and_then(|m| m.as_str()) else {
            continue;
        };
        let Some(url) = fmt.get("url").and_then(|u| u.as_str()) else {
            continue;
        };
        if !mime.starts_with("audio/") || url.is_empty() {
            continue;
        }
        let bitrate = fmt.get("bitrate").and_then(|b| b.as_u64()).unwrap_or(0);
        if mime.starts_with("audio/mp4") {
            mp4_candidates.push((bitrate, url.to_string()));
        } else if mime.starts_with("audio/webm") {
            webm_candidates.push((bitrate, url.to_string()));
        } else {
            other_candidates.push((bitrate, url.to_string()));
        }
    }

    let mut pool = if !mp4_candidates.is_empty() {
        mp4_candidates
    } else if !webm_candidates.is_empty() {
        webm_candidates
    } else {
        other_candidates
    };

    if pool.is_empty() {
        return Err("Sin streams de audio directos en InnerTube VISIONOS".to_string());
    }

    pool.sort_by_key(|(bitrate, _)| *bitrate);

    let chosen = if quality == "128" {
        pool.iter()
            .rev()
            .find(|(b, _)| *b <= 160_000)
            .or_else(|| pool.first())
    } else {
        pool.last()
    };

    chosen
        .map(|(_, u)| (u.clone(), duration_sec, thumbnail_url))
        .ok_or_else(|| "No se pudo elegir stream de audio".to_string())
}

async fn resolve_via_innertube_visionos(
    video_id: &str,
    quality: &str,
    force_refresh_visitor: bool,
) -> Result<(String, Option<u64>, Option<String>), String> {
    let visitor = get_visitor_data(force_refresh_visitor).await?;
    match query_visionos(video_id, quality, &visitor).await {
        Ok(res) => Ok(res),
        Err(err) => {
            if force_refresh_visitor {
                return Err(err);
            }
            let fresh = get_visitor_data(true).await?;
            query_visionos(video_id, quality, &fresh).await
        }
    }
}

#[tauri::command]
pub async fn resolve_audio_stream(
    app: AppHandle,
    state: State<'_, StreamCache>,
    video_id: String,
    quality: Option<String>,
    force_yt_dlp: Option<bool>,
    bypass_cache: Option<bool>,
) -> Result<ResolvedStream, String> {
    if video_id.is_empty()
        || !video_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("ID de pista inválido".to_string());
    }

    let q_key = if quality.as_deref() == Some("128") {
        "128".to_string()
    } else {
        "256".to_string()
    };

    let quality_label = if q_key == "128" {
        "128 kbps AAC".to_string()
    } else {
        "256 kbps AAC".to_string()
    };

    let use_yt_dlp = force_yt_dlp.unwrap_or(false);
    let skip_cache = use_yt_dlp || bypass_cache.unwrap_or(false);

    if skip_cache {
        if let Ok(mut guard) = state.entries.lock() {
            guard.remove(&(video_id.clone(), q_key.clone()));
        }
    } else if let Ok(guard) = state.entries.lock() {
        if let Some((cached_url, cached_dur, cached_thumb, ts)) =
            guard.get(&(video_id.clone(), q_key.clone()))
        {
            if ts.elapsed() < STREAM_TTL {
                return Ok(ResolvedStream {
                    url: cached_url.clone(),
                    quality_label,
                    duration_sec: *cached_dur,
                    thumbnail_url: cached_thumb.clone(),
                });
            }
        }
    }

    let format_str = if q_key == "128" {
        "bestaudio[abr<=160][ext=m4a]/bestaudio[ext=m4a]/bestaudio"
    } else {
        "bestaudio[ext=m4a]/bestaudio"
    };

    let (url, duration_sec, thumbnail_url) = if !use_yt_dlp {
        match resolve_via_innertube_visionos(&video_id, &q_key, skip_cache).await {
            Ok((direct_url, dur, thumb)) => (direct_url, dur, thumb),
            Err(_) => (fallback_yt_dlp(&app, &video_id, format_str).await?, None, None),
        }
    } else {
        (fallback_yt_dlp(&app, &video_id, format_str).await?, None, None)
    };

    if let Ok(mut guard) = state.entries.lock() {
        guard.insert(
            (video_id, q_key),
            (url.clone(), duration_sec, thumbnail_url.clone(), Instant::now()),
        );
    }

    Ok(ResolvedStream {
        url,
        quality_label,
        duration_sec,
        thumbnail_url,
    })
}

fn extract_music_video_type(item: &Value) -> Option<&str> {
    item.get("navigationEndpoint")
        .and_then(|v| v.get("watchEndpoint"))
        .and_then(|v| v.get("watchEndpointMusicSupportedConfigs"))
        .and_then(|v| v.get("watchEndpointMusicConfig"))
        .and_then(|v| v.get("musicVideoType"))
        .and_then(|v| v.as_str())
}

fn fold_spanish_char(ch: char) -> char {
    match ch {
        'á' | 'à' | 'â' | 'ä' | 'ã' | 'Á' | 'À' | 'Â' | 'Ä' | 'Ã' => 'a',
        'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
        'í' | 'ì' | 'î' | 'ï' | 'Í' | 'Ì' | 'Î' | 'Ï' => 'i',
        'ó' | 'ò' | 'ô' | 'ö' | 'õ' | 'Ó' | 'Ò' | 'Ô' | 'Ö' | 'Õ' => 'o',
        'ú' | 'ù' | 'û' | 'ü' | 'Ú' | 'Ù' | 'Û' | 'Ü' => 'u',
        'ñ' | 'Ñ' => 'n',
        _ => ch.to_ascii_lowercase(),
    }
}

fn is_metadata_suffix(suffix: &str) -> bool {
    let lower: String = suffix.chars().map(fold_spanish_char).collect();
    const KEYWORDS: [&str; 12] = [
        "video",
        "audio",
        "lyric",
        "letra",
        "oficial",
        "official",
        "visualizer",
        "live",
        "en vivo",
        "clip",
        "hd",
        "4k",
    ];
    KEYWORDS.iter().any(|kw| lower.contains(kw))
}

fn normalize_title_key(title: &str) -> String {
    let mut base = clean_track_title(title);
    for sep in [" - ", " | "] {
        if let Some((head, tail)) = base.rsplit_once(sep) {
            if !head.trim().is_empty() && is_metadata_suffix(tail) {
                base = head.trim().to_string();
            }
        }
    }

    let mut out = String::with_capacity(base.len());
    let mut prev_space = true;
    for ch in base.chars() {
        let folded = fold_spanish_char(ch);
        if folded.is_ascii_alphanumeric() {
            out.push(folded);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

struct RadioCandidate {
    track: YtmTrack,
    artist_keys: Vec<String>,
    year: Option<u32>,
    is_verified: bool,
    is_atv: bool,
}

struct RadioPanelParsed {
    seed_artist_browse_id: Option<String>,
    seed_album_browse_id: Option<String>,
    seed_artist_keys: Vec<String>,
    seed_year: Option<u32>,
    seed_ids: HashSet<String>,
    seed_titles: HashSet<String>,
    verified: Vec<RadioCandidate>,
    fallback: Vec<RadioCandidate>,
}

fn normalize_artist_key(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut prev_space = true;
    for ch in name.chars() {
        let folded = fold_spanish_char(ch);
        if folded.is_ascii_alphanumeric() {
            out.push(folded);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

fn split_artist_fallback(raw: &str) -> Vec<String> {
    let head = raw.split(['•', '·']).next().unwrap_or(raw);
    let mut keys = Vec::new();
    let replaced = head
        .replace(" feat. ", ",")
        .replace(" ft. ", ",")
        .replace(" y ", ",")
        .replace(" x ", ",")
        .replace('&', ",");
    for part in replaced.split(',') {
        let key = normalize_artist_key(part);
        if !key.is_empty() && !keys.contains(&key) {
            keys.push(key);
        }
    }
    keys
}

fn extract_renderer_byline_meta(
    item: &Value,
) -> (Option<String>, Option<String>, Vec<String>, Option<u32>) {
    let mut primary_artist_browse_id: Option<String> = None;
    let mut album_browse_id: Option<String> = None;
    let mut artist_keys: Vec<String> = Vec::new();
    let mut year: Option<u32> = None;

    if let Some(runs) = item
        .get("longBylineText")
        .and_then(|v| v.get("runs"))
        .and_then(|v| v.as_array())
    {
        for run in runs {
            let Some(text) = run.get("text").and_then(|t| t.as_str()) else {
                continue;
            };
            let trimmed = text.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Some(nav) = run.get("navigationEndpoint") {
                match extract_page_type(nav) {
                    Some("MUSIC_PAGE_TYPE_ARTIST") => {
                        if primary_artist_browse_id.is_none() {
                            primary_artist_browse_id = nav
                                .get("browseEndpoint")
                                .and_then(|b| b.get("browseId"))
                                .and_then(|id| id.as_str())
                                .map(normalize_browse_id)
                                .filter(|id| !id.is_empty());
                        }
                        let key = normalize_artist_key(trimmed);
                        if !key.is_empty() && !artist_keys.contains(&key) {
                            artist_keys.push(key);
                        }
                    }
                    Some("MUSIC_PAGE_TYPE_ALBUM") => {
                        if album_browse_id.is_none() {
                            album_browse_id = nav
                                .get("browseEndpoint")
                                .and_then(|b| b.get("browseId"))
                                .and_then(|id| id.as_str())
                                .map(normalize_browse_id)
                                .filter(|id| !id.is_empty());
                        }
                    }
                    _ => {}
                }
            }
            if let Ok(parsed_year) = trimmed.parse::<u32>() {
                if (1900..=2100).contains(&parsed_year) {
                    year = Some(parsed_year);
                }
            }
        }
    }

    if artist_keys.is_empty() {
        if let Some(short) = item.get("shortBylineText").and_then(extract_runs_text) {
            artist_keys = split_artist_fallback(&short);
        } else if let Some(long) = item.get("longBylineText").and_then(extract_runs_text) {
            artist_keys = split_artist_fallback(&long);
        }
    }

    (primary_artist_browse_id, album_browse_id, artist_keys, year)
}

fn parse_play_count_score(text: &str) -> u64 {
    let normalized = text.replace('\u{00a0}', " ");
    let mut num_start: Option<usize> = None;
    let mut num_end: usize = 0;

    for (idx, ch) in normalized.char_indices() {
        if num_start.is_none() {
            if ch.is_ascii_digit() {
                num_start = Some(idx);
                num_end = idx + ch.len_utf8();
            }
        } else if ch.is_ascii_digit() || ch == '.' || ch == ',' {
            num_end = idx + ch.len_utf8();
        } else {
            break;
        }
    }

    let Some(start) = num_start else {
        return 0;
    };
    let raw_num = normalized[start..num_end].trim_end_matches(['.', ',']);
    if raw_num.is_empty() {
        return 0;
    }

    let cleaned_num = if raw_num.contains(',') && !raw_num.contains('.') {
        if let Some((_, after)) = raw_num.rsplit_once(',') {
            if after.len() == 3 {
                raw_num.replace(',', "")
            } else {
                raw_num.replace(',', ".")
            }
        } else {
            raw_num.to_string()
        }
    } else {
        raw_num.replace(',', "")
    };

    let Ok(val) = cleaned_num.parse::<f64>() else {
        return 0;
    };

    let remainder = normalized[num_end..].trim().to_ascii_lowercase();
    let multiplier: f64 = if remainder.starts_with("mm") || remainder.starts_with('b') {
        1_000_000_000.0
    } else if remainder.starts_with("mil") || remainder.starts_with('k') {
        1_000.0
    } else if remainder.starts_with('m') {
        1_000_000.0
    } else {
        1.0
    };

    let total = val * multiplier;
    if total.is_finite() && total >= 0.0 {
        total.round() as u64
    } else {
        0
    }
}

fn extract_panel_track(renderer: &Value) -> Option<YtmTrack> {
    let vid = renderer.get("videoId").and_then(|v| v.as_str())?;
    if vid.is_empty() {
        return None;
    }
    let title = renderer.get("title").and_then(extract_runs_text)?;

    let artist = renderer
        .get("shortBylineText")
        .and_then(extract_runs_text)
        .or_else(|| {
            renderer
                .get("longBylineText")
                .and_then(extract_runs_text)
                .and_then(|s| s.split(['•', '·']).next().map(|a| a.trim().to_string()))
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "YouTube Music".to_string());

    let (artist_browse_id, album_browse_id, _, _) = extract_renderer_byline_meta(renderer);
    let mut album = String::new();
    if let Some(runs) = renderer
        .get("longBylineText")
        .and_then(|v| v.get("runs"))
        .and_then(|v| v.as_array())
    {
        for run in runs {
            if let Some(nav) = run.get("navigationEndpoint") {
                if extract_page_type(nav) == Some("MUSIC_PAGE_TYPE_ALBUM") {
                    if let Some(text) = run.get("text").and_then(|t| t.as_str()) {
                        let trimmed = text.trim();
                        if !trimmed.is_empty() {
                            album = trimmed.to_string();
                            break;
                        }
                    }
                }
            }
        }
    }

    let duration_sec = renderer
        .get("lengthText")
        .and_then(extract_runs_text)
        .map(|s| parse_duration_str(&s))
        .unwrap_or(0);

    let thumbnail_url = renderer.get("thumbnail").and_then(extract_best_thumbnail);

    Some(YtmTrack {
        id: vid.to_string(),
        video_id: vid.to_string(),
        title,
        artist,
        album,
        duration_sec,
        thumbnail_url,
        playlist_name: "Mix automático".to_string(),
        artist_browse_id,
        album_browse_id,
        set_video_id: None,
    })
}

fn parse_radio_panel_details(entries: &[Value], seed_video_id: &str) -> RadioPanelParsed {
    let mut seen_ids: HashSet<String> = HashSet::new();
    seen_ids.insert(seed_video_id.to_string());
    let mut seen_titles: HashSet<String> = HashSet::new();

    let mut seed_ids: HashSet<String> = HashSet::new();
    seed_ids.insert(seed_video_id.to_string());
    let mut seed_titles: HashSet<String> = HashSet::new();
    let mut seed_artist_browse_id: Option<String> = None;
    let mut seed_album_browse_id: Option<String> = None;
    let mut seed_artist_keys: Vec<String> = Vec::new();
    let mut seed_year: Option<u32> = None;

    let mut verified: Vec<RadioCandidate> = Vec::new();
    let mut fallback: Vec<RadioCandidate> = Vec::new();

    for entry in entries {
        let chosen = if let Some(wrapper) = entry.get("playlistPanelVideoWrapperRenderer") {
            let mut group: Vec<&Value> = Vec::new();
            if let Some(primary) = wrapper
                .get("primaryRenderer")
                .and_then(|v| v.get("playlistPanelVideoRenderer"))
            {
                group.push(primary);
            }
            if let Some(counterparts) = wrapper.get("counterpart").and_then(|v| v.as_array()) {
                for cp in counterparts {
                    if let Some(r) = cp
                        .get("counterpartRenderer")
                        .and_then(|v| v.get("playlistPanelVideoRenderer"))
                    {
                        group.push(r);
                    }
                }
            }
            if group.is_empty() {
                continue;
            }

            let group_ids: Vec<&str> = group
                .iter()
                .filter_map(|r| r.get("videoId").and_then(|v| v.as_str()))
                .filter(|id| !id.is_empty())
                .collect();

            if group_ids.is_empty() {
                continue;
            }

            let is_seed_group = group_ids.contains(&seed_video_id);
            let overlaps_seen = is_seed_group || group_ids.iter().any(|id| seen_ids.contains(*id));
            for id in &group_ids {
                seen_ids.insert((*id).to_string());
                if is_seed_group {
                    seed_ids.insert((*id).to_string());
                }
            }

            if overlaps_seen {
                if is_seed_group
                    && (seed_artist_browse_id.is_none()
                        || seed_album_browse_id.is_none()
                        || seed_artist_keys.is_empty())
                {
                    let seed_renderer = group
                        .iter()
                        .copied()
                        .find(|r| extract_music_video_type(r) == Some("MUSIC_VIDEO_TYPE_ATV"))
                        .unwrap_or(group[0]);
                    let (bid, alb_id, keys, yr) = extract_renderer_byline_meta(seed_renderer);
                    if seed_artist_browse_id.is_none() {
                        seed_artist_browse_id = bid;
                    }
                    if seed_album_browse_id.is_none() {
                        seed_album_browse_id = alb_id;
                    }
                    if seed_artist_keys.is_empty() {
                        seed_artist_keys = keys;
                    }
                    if seed_year.is_none() {
                        seed_year = yr;
                    }
                }
                for r in &group {
                    if let Some(t) = r.get("title").and_then(extract_runs_text) {
                        let key = normalize_title_key(&t);
                        if !key.is_empty() {
                            seen_titles.insert(key.clone());
                            if is_seed_group {
                                seed_titles.insert(key);
                            }
                        }
                    }
                }
                continue;
            }

            group
                .iter()
                .copied()
                .find(|r| extract_music_video_type(r) == Some("MUSIC_VIDEO_TYPE_ATV"))
                .or_else(|| {
                    group
                        .iter()
                        .copied()
                        .find(|r| extract_music_video_type(r) == Some("MUSIC_VIDEO_TYPE_OMV"))
                })
                .unwrap_or(group[0])
        } else if let Some(renderer) = entry.get("playlistPanelVideoRenderer") {
            let Some(vid) = renderer.get("videoId").and_then(|v| v.as_str()) else {
                continue;
            };
            if vid.is_empty() {
                continue;
            }
            let is_seed = vid == seed_video_id;
            if is_seed || !seen_ids.insert(vid.to_string()) {
                if is_seed {
                    seed_ids.insert(vid.to_string());
                    if seed_artist_browse_id.is_none()
                        || seed_album_browse_id.is_none()
                        || seed_artist_keys.is_empty()
                    {
                        let (bid, alb_id, keys, yr) = extract_renderer_byline_meta(renderer);
                        if seed_artist_browse_id.is_none() {
                            seed_artist_browse_id = bid;
                        }
                        if seed_album_browse_id.is_none() {
                            seed_album_browse_id = alb_id;
                        }
                        if seed_artist_keys.is_empty() {
                            seed_artist_keys = keys;
                        }
                        if seed_year.is_none() {
                            seed_year = yr;
                        }
                    }
                }
                if let Some(t) = renderer.get("title").and_then(extract_runs_text) {
                    let key = normalize_title_key(&t);
                    if !key.is_empty() {
                        seen_titles.insert(key.clone());
                        if is_seed {
                            seed_titles.insert(key);
                        }
                    }
                }
                continue;
            }
            renderer
        } else {
            continue;
        };

        let Some(track) = extract_panel_track(chosen) else {
            continue;
        };
        let title_key = normalize_title_key(&track.title);
        if !title_key.is_empty() && seen_titles.contains(&title_key) {
            continue;
        }

        let (_, _, artist_keys, year) = extract_renderer_byline_meta(chosen);
        let mv_type = extract_music_video_type(chosen);
        let is_atv = mv_type == Some("MUSIC_VIDEO_TYPE_ATV");
        let is_verified = matches!(
            mv_type,
            Some("MUSIC_VIDEO_TYPE_ATV") | Some("MUSIC_VIDEO_TYPE_OMV")
        );

        let candidate = RadioCandidate {
            track,
            artist_keys,
            year,
            is_verified,
            is_atv,
        };

        if candidate.is_verified {
            if !title_key.is_empty() {
                seen_titles.insert(title_key);
            }
            verified.push(candidate);
        } else {
            fallback.push(candidate);
        }
    }

    RadioPanelParsed {
        seed_artist_browse_id,
        seed_album_browse_id,
        seed_artist_keys,
        seed_year,
        seed_ids,
        seed_titles,
        verified,
        fallback,
    }
}

fn claim_radio_track(
    track: &YtmTrack,
    used_ids: &mut HashSet<String>,
    used_titles: &mut HashSet<String>,
) -> bool {
    if track.video_id.is_empty() || used_ids.contains(&track.video_id) {
        return false;
    }
    let key = normalize_title_key(&track.title);
    if !key.is_empty() && used_titles.contains(&key) {
        return false;
    }
    used_ids.insert(track.video_id.clone());
    if !key.is_empty() {
        used_titles.insert(key);
    }
    true
}

fn backfill_track_durations(tracks: &mut [YtmTrack], catalog: &[YtmTrack]) {
    let mut by_vid: HashMap<&str, &YtmTrack> = HashMap::new();
    let mut by_title: HashMap<String, &YtmTrack> = HashMap::new();

    for entry in catalog {
        if entry.duration_sec == 0 && entry.thumbnail_url.is_none() && entry.album.is_empty() {
            continue;
        }
        if !entry.video_id.is_empty() {
            by_vid
                .entry(entry.video_id.as_str())
                .and_modify(|curr| {
                    if curr.duration_sec == 0 && entry.duration_sec > 0 {
                        *curr = entry;
                    }
                })
                .or_insert(entry);
        }
        let key = normalize_title_key(&entry.title);
        if !key.is_empty() {
            by_title
                .entry(key)
                .and_modify(|curr| {
                    if curr.duration_sec == 0 && entry.duration_sec > 0 {
                        *curr = entry;
                    }
                })
                .or_insert(entry);
        }
    }

    for track in tracks {
        let title_key = normalize_title_key(&track.title);
        let match_ref = by_vid
            .get(track.video_id.as_str())
            .copied()
            .filter(|m| m.duration_sec > 0)
            .or_else(|| {
                if title_key.is_empty() {
                    None
                } else {
                    by_title.get(&title_key).copied()
                }
            });

        if let Some(src) = match_ref {
            if track.duration_sec == 0 && src.duration_sec > 0 {
                track.duration_sec = src.duration_sec;
            }
            if track.thumbnail_url.is_none() && src.thumbnail_url.is_some() {
                track.thumbnail_url = src.thumbnail_url.clone();
            }
            if track.album.is_empty() && !src.album.is_empty() {
                track.album = src.album.clone();
            }
        }
    }
}

fn build_curated_radio_mix(
    parsed: RadioPanelParsed,
    artist_top_songs: Vec<YtmTrack>,
    same_album_tracks: Vec<YtmTrack>,
) -> Vec<YtmTrack> {
    let mut meta_by_vid: HashMap<String, (u64, Option<String>)> = HashMap::new();
    let mut meta_by_title: HashMap<String, (u64, Option<String>)> = HashMap::new();
    let mut register_meta = |t: &YtmTrack| {
        if t.duration_sec == 0 && t.thumbnail_url.is_none() {
            return;
        }
        if !t.video_id.is_empty() {
            meta_by_vid
                .entry(t.video_id.clone())
                .and_modify(|(dur, thumb)| {
                    if *dur == 0 && t.duration_sec > 0 {
                        *dur = t.duration_sec;
                    }
                    if thumb.is_none() && t.thumbnail_url.is_some() {
                        *thumb = t.thumbnail_url.clone();
                    }
                })
                .or_insert((t.duration_sec, t.thumbnail_url.clone()));
        }
        let key = normalize_title_key(&t.title);
        if !key.is_empty() {
            meta_by_title
                .entry(key)
                .and_modify(|(dur, thumb)| {
                    if *dur == 0 && t.duration_sec > 0 {
                        *dur = t.duration_sec;
                    }
                    if thumb.is_none() && t.thumbnail_url.is_some() {
                        *thumb = t.thumbnail_url.clone();
                    }
                })
                .or_insert((t.duration_sec, t.thumbnail_url.clone()));
        }
    };

    for cand in parsed.verified.iter().chain(parsed.fallback.iter()) {
        register_meta(&cand.track);
    }
    for alb in &same_album_tracks {
        register_meta(alb);
    }

    let enrich = |mut track: YtmTrack| -> YtmTrack {
        if let Some((dur, thumb)) = meta_by_vid.get(&track.video_id) {
            if track.duration_sec == 0 && *dur > 0 {
                track.duration_sec = *dur;
            }
            if track.thumbnail_url.is_none() && thumb.is_some() {
                track.thumbnail_url = thumb.clone();
            }
        }
        if track.duration_sec == 0 || track.thumbnail_url.is_none() {
            let key = normalize_title_key(&track.title);
            if !key.is_empty() {
                if let Some((dur, thumb)) = meta_by_title.get(&key) {
                    if track.duration_sec == 0 && *dur > 0 {
                        track.duration_sec = *dur;
                    }
                    if track.thumbnail_url.is_none() && thumb.is_some() {
                        track.thumbnail_url = thumb.clone();
                    }
                }
            }
        }
        track
    };

    let mut used_ids = parsed.seed_ids;
    let mut used_titles = parsed.seed_titles;

    let primary_artist = parsed.seed_artist_keys.first().cloned();
    let seed_artist_keys = parsed.seed_artist_keys;
    let seed_year = parsed.seed_year;

    let mut artist_hits_pool: VecDeque<YtmTrack> = VecDeque::new();
    for top in artist_top_songs {
        let track = enrich(top);
        if claim_radio_track(&track, &mut used_ids, &mut used_titles) {
            artist_hits_pool.push_back(track);
        }
    }

    let mut same_album_pool: VecDeque<YtmTrack> = VecDeque::new();
    for alb in same_album_tracks {
        let track = enrich(alb);
        if claim_radio_track(&track, &mut used_ids, &mut used_titles) {
            same_album_pool.push_back(track);
        }
    }

    let mut primary_panel: Vec<YtmTrack> = Vec::new();
    let mut secondary_panel: Vec<YtmTrack> = Vec::new();
    let mut close_related_items: Vec<(u32, YtmTrack)> = Vec::new();
    let mut wider_related_items: Vec<YtmTrack> = Vec::new();
    let mut extra_verified: Vec<YtmTrack> = Vec::new();
    let mut mainstream_count = 0usize;
    let mainstream_cap = if seed_artist_keys.is_empty()
        && artist_hits_pool.is_empty()
        && same_album_pool.is_empty()
    {
        25
    } else {
        8
    };

    for cand in parsed.verified {
        if !cand.is_verified {
            continue;
        }
        let matches_primary = primary_artist
            .as_ref()
            .is_some_and(|pa| cand.artist_keys.iter().any(|k| k == pa));
        let matches_any_seed = cand
            .artist_keys
            .iter()
            .any(|k| seed_artist_keys.iter().any(|sk| sk == k));

        if matches_primary {
            if claim_radio_track(&cand.track, &mut used_ids, &mut used_titles) {
                primary_panel.push(cand.track);
            }
        } else if matches_any_seed {
            if claim_radio_track(&cand.track, &mut used_ids, &mut used_titles) {
                secondary_panel.push(cand.track);
            }
        } else if cand.is_atv && mainstream_count < mainstream_cap {
            if claim_radio_track(&cand.track, &mut used_ids, &mut used_titles) {
                mainstream_count += 1;
                if let (Some(sy), Some(cy)) = (seed_year, cand.year) {
                    let diff = sy.abs_diff(cy);
                    if diff <= 2 {
                        close_related_items.push((diff, cand.track));
                    } else {
                        wider_related_items.push(cand.track);
                    }
                } else {
                    wider_related_items.push(cand.track);
                }
            }
        } else {
            extra_verified.push(cand.track);
        }
    }

    for t in primary_panel.into_iter().chain(secondary_panel) {
        artist_hits_pool.push_back(t);
    }

    close_related_items.sort_by_key(|(diff, _)| *diff);
    let mut mainstream_related_pool: VecDeque<YtmTrack> = close_related_items
        .into_iter()
        .map(|(_, t)| t)
        .chain(wider_related_items)
        .collect();

    let mut result: Vec<YtmTrack> = Vec::with_capacity(25);

    for _ in 0..2 {
        for _ in 0..2 {
            if result.len() >= 25 {
                break;
            }
            if let Some(t) = artist_hits_pool
                .pop_front()
                .or_else(|| same_album_pool.pop_front())
            {
                result.push(t);
            }
        }
        if result.len() < 25 {
            if let Some(t) = same_album_pool
                .pop_front()
                .or_else(|| artist_hits_pool.pop_front())
            {
                result.push(t);
            }
        }
    }

    while result.len() < 25
        && (!artist_hits_pool.is_empty()
            || !same_album_pool.is_empty()
            || !mainstream_related_pool.is_empty())
    {
        for _ in 0..2 {
            if result.len() >= 25 {
                break;
            }
            if let Some(t) = artist_hits_pool
                .pop_front()
                .or_else(|| same_album_pool.pop_front())
            {
                result.push(t);
            }
        }
        if result.len() < 25 {
            if let Some(t) = same_album_pool.pop_front() {
                result.push(t);
            }
        }
        if result.len() < 25 {
            if let Some(t) = mainstream_related_pool.pop_front() {
                result.push(t);
            }
        }
    }

    if result.len() < 8 {
        for t in extra_verified {
            if result.len() >= 25 {
                break;
            }
            if claim_radio_track(&t, &mut used_ids, &mut used_titles) {
                result.push(t);
            }
        }
    }

    if result.len() < 8 {
        for cand in parsed.fallback {
            if result.len() >= 25 {
                break;
            }
            if claim_radio_track(&cand.track, &mut used_ids, &mut used_titles) {
                result.push(cand.track);
            }
        }
    }

    result.truncate(25);
    result
}

#[allow(dead_code)]
fn parse_radio_panel_entries(entries: &[Value], seed_video_id: &str) -> Vec<YtmTrack> {
    build_curated_radio_mix(
        parse_radio_panel_details(entries, seed_video_id),
        Vec::new(),
        Vec::new(),
    )
}

fn parse_scored_track_list(contents: &[Value], limit: usize) -> Vec<(u64, YtmTrack)> {
    let mut scored: Vec<(u64, YtmTrack)> = Vec::new();
    for item in contents {
        let Some(renderer) = item.get("musicResponsiveListItemRenderer") else {
            continue;
        };
        let Some(mut track) = parse_list_item_track(renderer, "Mix automático") else {
            continue;
        };

        let cols = renderer.get("flexColumns").and_then(|c| c.as_array());
        let mut score = 0u64;
        if let Some(cols) = cols {
            for col_idx in [2usize, 1usize] {
                if let Some(col_text) = cols
                    .get(col_idx)
                    .and_then(|c| c.get("musicResponsiveListItemFlexColumnRenderer"))
                    .and_then(|r| r.get("text"))
                    .and_then(extract_runs_text)
                {
                    let parsed_score = parse_play_count_score(&col_text);
                    if parsed_score > 0 {
                        score = parsed_score;
                        break;
                    }
                }
            }
        }

        let lower_album = track.album.to_ascii_lowercase();
        if ["reproducciones", "plays", "vistas", "views"]
            .iter()
            .any(|w| lower_album.contains(w))
        {
            track.album.clear();
        }

        scored.push((score, track));
        if scored.len() >= limit {
            break;
        }
    }
    scored
}

async fn fetch_artist_top_songs(app: &AppHandle, artist_browse_id: &str) -> Vec<YtmTrack> {
    let Ok(browse_val) =
        innertube_post(app, "browse", json!({ "browseId": artist_browse_id })).await
    else {
        return Vec::new();
    };

    let mut shelves = Vec::new();
    collect_keyed_objects(&browse_val, "musicShelfRenderer", &mut shelves);
    let Some(shelf) = shelves.first() else {
        return Vec::new();
    };
    let Some(contents) = shelf.get("contents").and_then(|c| c.as_array()) else {
        return Vec::new();
    };

    let mut scored = parse_scored_track_list(contents, 20);
    scored.sort_by(|a, b| b.0.cmp(&a.0));

    let mut tracks: Vec<YtmTrack> = Vec::new();
    let mut seen_vids: HashSet<String> = HashSet::new();
    for (_, track) in scored {
        if seen_vids.insert(track.video_id.clone()) {
            tracks.push(track);
        }
    }

    if let Some(top_bid) = shelf
        .get("bottomEndpoint")
        .and_then(|e| e.get("browseEndpoint"))
        .and_then(|b| b.get("browseId"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        if let Ok(more_val) = innertube_post(
            app,
            "browse",
            json!({ "browseId": normalize_browse_id(top_bid) }),
        )
        .await
        {
            let mut more_items = Vec::new();
            collect_keyed_objects(&more_val, "musicResponsiveListItemRenderer", &mut more_items);
            let mut more_tracks = Vec::new();
            for renderer in more_items {
                let Some(mut track) = parse_list_item_track(renderer, "Mix automático") else {
                    continue;
                };
                let lower_album = track.album.to_ascii_lowercase();
                if ["reproducciones", "plays", "vistas", "views"]
                    .iter()
                    .any(|w| lower_album.contains(w))
                {
                    track.album.clear();
                }
                more_tracks.push(track);
            }

            backfill_track_durations(&mut tracks, &more_tracks);

            for track in more_tracks {
                if seen_vids.insert(track.video_id.clone()) {
                    tracks.push(track);
                    if tracks.len() >= 30 {
                        break;
                    }
                }
            }
        }
    }

    tracks
}

async fn fetch_album_tracks(app: &AppHandle, album_browse_id: &str) -> Vec<YtmTrack> {
    let Ok(browse_val) = innertube_post(
        app,
        "browse",
        json!({ "browseId": normalize_browse_id(album_browse_id) }),
    )
    .await
    else {
        return Vec::new();
    };

    let mut headers = Vec::new();
    collect_keyed_objects(&browse_val, "musicResponsiveHeaderRenderer", &mut headers);
    if headers.is_empty() {
        collect_keyed_objects(&browse_val, "musicDetailHeaderRenderer", &mut headers);
    }
    let fallback_thumb = headers
        .first()
        .and_then(|h| h.get("thumbnail"))
        .and_then(extract_best_thumbnail);

    let mut list_items = Vec::new();
    collect_keyed_objects(
        &browse_val,
        "musicResponsiveListItemRenderer",
        &mut list_items,
    );

    let mut tracks = Vec::new();
    let mut seen_vids = HashSet::new();
    for renderer in list_items {
        let Some(mut track) = parse_list_item_track(renderer, "Mix automático") else {
            continue;
        };
        if track.thumbnail_url.is_none() {
            track.thumbnail_url = fallback_thumb.clone();
        }
        if seen_vids.insert(track.video_id.clone()) {
            tracks.push(track);
            if tracks.len() >= 20 {
                break;
            }
        }
    }

    tracks
}

#[tauri::command]
pub async fn get_ytm_radio_mix(
    app: AppHandle,
    video_id: String,
) -> Result<Vec<YtmTrack>, String> {
    if video_id.is_empty()
        || !video_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("ID de pista inválido".to_string());
    }

    let payload = json!({
        "videoId": video_id,
        "playlistId": format!("RDAMVM{video_id}"),
        "isAudioOnly": true,
        "enablePersistentPlaylistPanel": true,
    });

    let json_val = innertube_post(&app, "next", payload).await?;

    let mut panels = Vec::new();
    collect_keyed_objects(&json_val, "playlistPanelRenderer", &mut panels);

    let panel_entries: Vec<Value> = panels
        .iter()
        .filter_map(|p| p.get("contents").and_then(|c| c.as_array()))
        .flat_map(|arr| arr.iter().cloned())
        .collect();

    let entries = if !panel_entries.is_empty() {
        panel_entries
    } else {
        let mut flat_items = Vec::new();
        collect_keyed_objects(&json_val, "playlistPanelVideoRenderer", &mut flat_items);
        flat_items
            .into_iter()
            .map(|item| json!({ "playlistPanelVideoRenderer": item }))
            .collect()
    };

    let parsed = parse_radio_panel_details(&entries, &video_id);
    let artist_id = parsed.seed_artist_browse_id.clone();
    let album_id = parsed.seed_album_browse_id.clone();

    let (artist_top_songs, same_album_tracks) = tokio::join!(
        async {
            if let Some(id) = artist_id.as_deref() {
                fetch_artist_top_songs(&app, id).await
            } else {
                Vec::new()
            }
        },
        async {
            if let Some(id) = album_id.as_deref() {
                fetch_album_tracks(&app, id).await
            } else {
                Vec::new()
            }
        }
    );

    Ok(build_curated_radio_mix(
        parsed,
        artist_top_songs,
        same_album_tracks,
    ))
}

fn clean_track_title(title: &str) -> String {
    let mut out = String::new();
    let mut depth_round = 0usize;
    let mut depth_square = 0usize;
    for ch in title.chars() {
        match ch {
            '(' => depth_round += 1,
            ')' => depth_round = depth_round.saturating_sub(1),
            '[' => depth_square += 1,
            ']' => depth_square = depth_square.saturating_sub(1),
            _ if depth_round == 0 && depth_square == 0 => out.push(ch),
            _ => {}
        }
    }
    let cleaned = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.is_empty() {
        title.trim().to_string()
    } else {
        cleaned
    }
}

fn parse_lrc_timestamp(tag: &str) -> Option<f64> {
    let (mins_str, rest) = tag.split_once(':')?;
    let mins: f64 = mins_str.trim().parse().ok()?;
    let secs: f64 = rest.trim().parse().ok()?;
    Some((mins * 60.0) + secs)
}

struct LrcQuality {
    burst_count: usize,
    max_burst_run: usize,
    max_gap_sec: f64,
    is_corrupted: bool,
}

fn strip_inline_lrc_tags(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(open) = rest.find('<') {
        out.push_str(&rest[..open]);
        let after_open = &rest[open + 1..];
        if let Some(close) = after_open.find('>') {
            let inside = &after_open[..close];
            if parse_lrc_timestamp(inside).is_some() {
                rest = &after_open[close + 1..];
                continue;
            }
        }
        out.push('<');
        rest = after_open;
    }
    out.push_str(rest);
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn parse_lrc_offset_tag(tag: &str) -> Option<f64> {
    let lower = tag.trim().to_ascii_lowercase();
    let val_str = lower.strip_prefix("offset:")?.trim();
    let ms: f64 = val_str.parse().ok()?;
    if ms.is_finite() {
        Some(ms / 1000.0)
    } else {
        None
    }
}

fn parse_lrc(lrc: &str) -> Vec<YtmLyricLine> {
    let mut offset_sec = 0.0f64;
    let mut raw_lines: Vec<(f64, String)> = Vec::new();

    for raw_line in lrc.lines() {
        let mut rest = raw_line.trim();
        let mut timestamps = Vec::new();

        while rest.starts_with('[') {
            if let Some(end) = rest.find(']') {
                let tag = &rest[1..end];
                if let Some(offset) = parse_lrc_offset_tag(tag) {
                    offset_sec += offset;
                } else if let Some(ts) = parse_lrc_timestamp(tag) {
                    timestamps.push(ts);
                }
                rest = rest[end + 1..].trim();
            } else {
                break;
            }
        }

        if timestamps.is_empty() || rest.is_empty() {
            continue;
        }

        let cleaned = strip_inline_lrc_tags(rest);
        if cleaned.is_empty() {
            continue;
        }

        for ts in timestamps {
            raw_lines.push((ts, cleaned.clone()));
        }
    }

    let mut lines: Vec<YtmLyricLine> = raw_lines
        .into_iter()
        .map(|(ts, text)| YtmLyricLine {
            time_sec: (ts + offset_sec).max(0.0),
            text,
        })
        .collect();

    lines.sort_by(|a, b| a.time_sec.total_cmp(&b.time_sec));
    lines
}

fn analyze_lrc_quality(lines: &[YtmLyricLine]) -> LrcQuality {
    let mut burst_count = 0usize;
    let mut current_run = 0usize;
    let mut max_burst_run = 0usize;
    let mut max_gap_sec = 0.0f64;
    let mut last_big_gap_idx: Option<usize> = None;
    let mut gap_burst_pairs = false;

    for idx in 1..lines.len() {
        let delta = lines[idx].time_sec - lines[idx - 1].time_sec;
        if delta > max_gap_sec {
            max_gap_sec = delta;
        }
        if delta >= 25.0 {
            last_big_gap_idx = Some(idx);
        }
        if delta < 0.45 {
            burst_count += 1;
        }
        if delta < 0.55 {
            current_run += 1;
            if current_run > max_burst_run {
                max_burst_run = current_run;
            }
            if let Some(gap_idx) = last_big_gap_idx {
                if idx.saturating_sub(gap_idx) <= 3 {
                    gap_burst_pairs = true;
                }
            }
        } else {
            current_run = 0;
        }
    }

    let pairs = lines.len().saturating_sub(1).max(1) as f64;
    let burst_ratio = burst_count as f64 / pairs;
    let is_corrupted = lines.len() >= 8
        && (burst_ratio >= 0.20
            || max_burst_run >= 4
            || (max_gap_sec >= 35.0 && burst_count >= 5)
            || (gap_burst_pairs && burst_count >= 4));

    LrcQuality {
        burst_count,
        max_burst_run,
        max_gap_sec,
        is_corrupted,
    }
}

fn parse_lrclib_synced(item: &Value) -> Option<(YtmLyricsResult, LrcQuality)> {
    let synced_str = item.get("syncedLyrics").and_then(|v| v.as_str())?;
    let lines = parse_lrc(synced_str);
    if lines.is_empty() {
        return None;
    }
    let quality = analyze_lrc_quality(&lines);
    let _ = quality.max_gap_sec;
    Some((
        YtmLyricsResult {
            synced: true,
            source: "Letras sincronizadas · LRCLIB".to_string(),
            lines,
        },
        quality,
    ))
}

fn parse_lrclib_plain(item: &Value) -> Option<YtmLyricsResult> {
    if let Some(plain_str) = item.get("plainLyrics").and_then(|v| v.as_str()) {
        let lines: Vec<YtmLyricLine> = plain_str
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .map(|l| YtmLyricLine {
                time_sec: 0.0,
                text: l.to_string(),
            })
            .collect();
        if !lines.is_empty() {
            return Some(YtmLyricsResult {
                synced: false,
                source: "Letra · LRCLIB".to_string(),
                lines,
            });
        }
    }

    if let Some(synced_str) = item.get("syncedLyrics").and_then(|v| v.as_str()) {
        let parsed = parse_lrc(synced_str);
        if !parsed.is_empty() {
            let lines = parsed
                .into_iter()
                .map(|l| YtmLyricLine {
                    time_sec: 0.0,
                    text: l.text,
                })
                .collect();
            return Some(YtmLyricsResult {
                synced: false,
                source: "Letra · LRCLIB".to_string(),
                lines,
            });
        }
    }

    None
}

fn extract_primary_artist(artist: &str) -> String {
    let mut head = artist.split([',', '&']).next().unwrap_or(artist).trim();
    let lower = head.to_ascii_lowercase();
    for sep in [" feat. ", " ft. ", " y "] {
        if let Some(pos) = lower.find(sep) {
            head = head[..pos].trim();
            break;
        }
    }
    head.to_string()
}

async fn fetch_lrclib_lyrics(
    title: &str,
    artist: &str,
    duration_sec: Option<u64>,
) -> Option<YtmLyricsResult> {
    let client = shared_client();

    let primary_artist = extract_primary_artist(artist);
    let cleaned_title = clean_track_title(title);
    let trimmed_title = title.trim();
    let trimmed_artist = artist.trim();

    let mut plain_fallback: Option<YtmLyricsResult> = None;
    let mut get_attempts: Vec<(&str, &str)> = Vec::new();
    for pair in [
        (trimmed_title, trimmed_artist),
        (trimmed_title, primary_artist.as_str()),
        (cleaned_title.as_str(), primary_artist.as_str()),
    ] {
        if !pair.0.is_empty() && !pair.1.is_empty() && !get_attempts.contains(&pair) {
            get_attempts.push(pair);
        }
    }

    for (candidate_title, candidate_artist) in get_attempts {
        let mut params = vec![
            ("track_name", candidate_title.to_string()),
            ("artist_name", candidate_artist.to_string()),
        ];
        if let Some(dur) = duration_sec {
            if dur > 0 {
                params.push(("duration", dur.to_string()));
            }
        }

        if let Ok(url) = Url::parse_with_params("https://lrclib.net/api/get", &params) {
            if let Ok(resp) = client.get(url).send().await {
                if resp.status().is_success() {
                    if let Ok(val) = resp.json::<Value>().await {
                        if let Some((res, quality)) = parse_lrclib_synced(&val) {
                            if !quality.is_corrupted && quality.burst_count <= 2 {
                                return Some(res);
                            }
                            if plain_fallback.is_none() {
                                plain_fallback = parse_lrclib_plain(&val);
                            }
                        } else if plain_fallback.is_none() {
                            plain_fallback = parse_lrclib_plain(&val);
                        }
                    }
                }
            }
        }
    }

    let want_remix = trimmed_title.to_ascii_lowercase().contains("remix");
    let target_dur = duration_sec.unwrap_or(0) as i64;
    let target_title_key = normalize_title_key(trimmed_title);

    let mut search_queries: Vec<String> = Vec::new();
    if want_remix && trimmed_title != cleaned_title.as_str() {
        search_queries.push(format!("{trimmed_title} {primary_artist}").trim().to_string());
    }
    let default_query = format!("{cleaned_title} {primary_artist}").trim().to_string();
    if !default_query.is_empty() && !search_queries.contains(&default_query) {
        search_queries.push(default_query);
    }

    for search_q in search_queries {
        if let Ok(url) = Url::parse_with_params("https://lrclib.net/api/search", &[("q", search_q.as_str())]) {
            if let Ok(resp) = client.get(url).send().await {
                if resp.status().is_success() {
                    if let Ok(Value::Array(items)) = resp.json::<Value>().await {
                        let mut best_synced: Option<(i64, YtmLyricsResult)> = None;

                        for item in &items {
                            let item_dur = item
                                .get("duration")
                                .and_then(|d| d.as_f64())
                                .map(|d| d.round() as i64)
                                .unwrap_or(target_dur);
                            let dur_diff = if target_dur > 0 {
                                (item_dur - target_dur).abs()
                            } else {
                                0
                            };
                            if target_dur > 0 && dur_diff > 15 {
                                continue;
                            }

                            let Some((res, quality)) = parse_lrclib_synced(item) else {
                                continue;
                            };
                            if quality.is_corrupted {
                                continue;
                            }

                            let track_name = item
                                .get("trackName")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            let item_remix = track_name.to_ascii_lowercase().contains("remix");
                            let remix_mismatch = want_remix != item_remix;

                            let item_title_key = normalize_title_key(track_name);
                            let title_mismatch = !target_title_key.is_empty()
                                && !item_title_key.is_empty()
                                && !item_title_key.contains(&target_title_key)
                                && !target_title_key.contains(&item_title_key);

                            let penalty = (dur_diff * 3)
                                + (quality.burst_count as i64 * 12)
                                + (quality.max_burst_run as i64 * 6)
                                + if remix_mismatch { 40 } else { 0 }
                                + if title_mismatch { 50 } else { 0 }
                                - ((res.lines.len().min(120) as i64) / 8);

                            let should_take = match &best_synced {
                                Some((best_pen, _)) => penalty < *best_pen,
                                None => true,
                            };
                            if should_take {
                                best_synced = Some((penalty, res));
                            }
                        }

                        if let Some((_, best_res)) = best_synced {
                            return Some(best_res);
                        }

                        if plain_fallback.is_none() {
                            for item in &items {
                                let item_dur = item
                                    .get("duration")
                                    .and_then(|d| d.as_f64())
                                    .map(|d| d.round() as i64)
                                    .unwrap_or(target_dur);
                                if target_dur > 0 && (item_dur - target_dur).abs() > 20 {
                                    continue;
                                }
                                if let Some(plain) = parse_lrclib_plain(item) {
                                    plain_fallback = Some(plain);
                                    break;
                                }
                            }
                            if plain_fallback.is_none() {
                                for item in &items {
                                    if let Some(plain) = parse_lrclib_plain(item) {
                                        plain_fallback = Some(plain);
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    plain_fallback
}

fn find_browse_id_by_prefix(val: &Value, prefix: &str) -> Option<String> {
    match val {
        Value::Object(map) => {
            if let Some(id) = map.get("browseId").and_then(|v| v.as_str()) {
                if id.starts_with(prefix) {
                    return Some(id.to_string());
                }
            }
            for child in map.values() {
                if let Some(found) = find_browse_id_by_prefix(child, prefix) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => {
            for child in arr {
                if let Some(found) = find_browse_id_by_prefix(child, prefix) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

fn find_lyrics_browse_id(val: &Value) -> Option<String> {
    find_browse_id_by_prefix(val, "MPLYt")
}

fn find_related_browse_id(val: &Value) -> Option<String> {
    find_browse_id_by_prefix(val, "MPTRt")
}

async fn fetch_ytm_lyrics(app: &AppHandle, video_id: &str) -> Option<YtmLyricsResult> {
    let next_val = innertube_post(app, "next", json!({ "videoId": video_id }))
        .await
        .ok()?;
    let lyrics_id = find_lyrics_browse_id(&next_val)?;
    let browse_val = innertube_post(app, "browse", json!({ "browseId": lyrics_id }))
        .await
        .ok()?;

    let mut shelves = Vec::new();
    collect_keyed_objects(&browse_val, "musicDescriptionShelfRenderer", &mut shelves);
    for shelf in shelves {
        if let Some(text) = shelf.get("description").and_then(extract_runs_text) {
            let lines: Vec<YtmLyricLine> = text
                .lines()
                .map(|l| l.trim())
                .filter(|l| !l.is_empty())
                .map(|l| YtmLyricLine {
                    time_sec: 0.0,
                    text: l.to_string(),
                })
                .collect();
            if !lines.is_empty() {
                return Some(YtmLyricsResult {
                    synced: false,
                    source: "Letra · YouTube Music".to_string(),
                    lines,
                });
            }
        }
    }

    None
}

#[tauri::command]
pub async fn get_lyrics(
    app: AppHandle,
    state: State<'_, LyricsCache>,
    video_id: String,
    title: String,
    artist: String,
    duration_sec: Option<u64>,
) -> Result<YtmLyricsResult, String> {
    let cache_key = (video_id.clone(), duration_sec.unwrap_or(0));
    if let Ok(guard) = state.entries.lock() {
        if let Some(cached) = guard.get(&cache_key) {
            return Ok(cached.clone());
        }
    }

    let result = match fetch_lrclib_lyrics(&title, &artist, duration_sec).await {
        Some(res) => res,
        None => fetch_ytm_lyrics(&app, &video_id)
            .await
            .unwrap_or(YtmLyricsResult {
                synced: false,
                source: "Sin letra disponible".to_string(),
                lines: Vec::new(),
            }),
    };

    if let Ok(mut guard) = state.entries.lock() {
        guard.insert(cache_key, result.clone());
    }

    Ok(result)
}

#[derive(Default)]
struct NextTrackMeta {
    title: Option<String>,
    artists: Vec<YtmArtistLink>,
    album_name: Option<String>,
    album_browse_id: Option<String>,
    year: Option<u32>,
    duration_sec: u64,
}

fn parse_track_meta_from_next(next_val: &Value, video_id: &str) -> NextTrackMeta {
    let mut renderers = Vec::new();
    collect_keyed_objects(next_val, "playlistPanelVideoRenderer", &mut renderers);
    let target = renderers
        .iter()
        .copied()
        .find(|r| r.get("videoId").and_then(|v| v.as_str()) == Some(video_id))
        .or_else(|| renderers.first().copied());

    let Some(renderer) = target else {
        return NextTrackMeta::default();
    };

    let title = renderer.get("title").and_then(extract_runs_text);
    let duration_sec = renderer
        .get("lengthText")
        .and_then(extract_runs_text)
        .map(|s| parse_duration_str(&s))
        .unwrap_or(0);

    let mut artists: Vec<YtmArtistLink> = Vec::new();
    let mut seen_artists: HashSet<String> = HashSet::new();
    let mut album_name: Option<String> = None;
    let mut album_browse_id: Option<String> = None;
    let mut year: Option<u32> = None;

    if let Some(runs) = renderer
        .get("longBylineText")
        .and_then(|v| v.get("runs"))
        .and_then(|v| v.as_array())
    {
        for run in runs {
            let Some(text) = run.get("text").and_then(|t| t.as_str()) else {
                continue;
            };
            let trimmed = text.trim();
            if trimmed.is_empty()
                || trimmed == "•"
                || trimmed == "·"
                || trimmed == ","
                || trimmed == "&"
            {
                continue;
            }
            if let Some(nav) = run.get("navigationEndpoint") {
                let nav_bid = nav
                    .get("browseEndpoint")
                    .and_then(|b| b.get("browseId"))
                    .and_then(|id| id.as_str())
                    .map(normalize_browse_id)
                    .filter(|id| !id.is_empty());
                match extract_page_type(nav) {
                    Some("MUSIC_PAGE_TYPE_ARTIST") => {
                        let dedupe_key = format!(
                            "{}::{}",
                            nav_bid.as_deref().unwrap_or(""),
                            normalize_artist_key(trimmed)
                        );
                        if seen_artists.insert(dedupe_key) {
                            let url = nav_bid
                                .as_ref()
                                .map(|bid| format!("https://music.youtube.com/channel/{bid}"));
                            artists.push(YtmArtistLink {
                                name: trimmed.to_string(),
                                browse_id: nav_bid,
                                url,
                            });
                        }
                    }
                    Some("MUSIC_PAGE_TYPE_ALBUM") => {
                        if album_name.is_none() {
                            album_name = Some(trimmed.to_string());
                        }
                        if album_browse_id.is_none() {
                            album_browse_id = nav_bid;
                        }
                    }
                    _ => {}
                }
            }
            if let Ok(parsed_year) = trimmed.parse::<u32>() {
                if (1900..=2100).contains(&parsed_year) {
                    year = Some(parsed_year);
                }
            }
        }
    }

    if artists.is_empty() {
        if let Some(short) = renderer.get("shortBylineText").and_then(extract_runs_text) {
            let trimmed = short.trim();
            if !trimmed.is_empty() {
                artists.push(YtmArtistLink {
                    name: trimmed.to_string(),
                    browse_id: None,
                    url: None,
                });
            }
        }
    }

    NextTrackMeta {
        title,
        artists,
        album_name,
        album_browse_id,
        year,
        duration_sec,
    }
}

fn match_itunes_metadata(
    results: &[Value],
    title: &str,
    primary_artist: &str,
) -> (Option<String>, Option<u32>, Option<String>) {
    let target_title = normalize_title_key(title);
    let target_artist = normalize_artist_key(primary_artist);
    if target_title.is_empty() || target_artist.is_empty() {
        return (None, None, None);
    }

    for item in results {
        let track_name = item
            .get("trackName")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let artist_name = item
            .get("artistName")
            .and_then(|v| v.as_str())
            .unwrap_or_default();

        let item_title = normalize_title_key(track_name);
        let item_artist = normalize_artist_key(artist_name);

        let title_match = !item_title.is_empty()
            && (item_title.contains(&target_title) || target_title.contains(&item_title));
        let artist_match = !item_artist.is_empty()
            && (item_artist.contains(&target_artist) || target_artist.contains(&item_artist));

        if title_match && artist_match {
            let genre = item
                .get("primaryGenreName")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let year = item
                .get("releaseDate")
                .and_then(|v| v.as_str())
                .and_then(|s| s.get(..4))
                .and_then(|y| y.parse::<u32>().ok())
                .filter(|y| (1900..=2100).contains(y));
            let collection = item
                .get("collectionName")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            return (genre, year, collection);
        }
    }

    (None, None, None)
}

async fn fetch_itunes_track_metadata(
    title: &str,
    primary_artist: &str,
) -> (Option<String>, Option<u32>, Option<String>) {
    let cleaned = clean_track_title(title);
    let query = format!("{cleaned} {primary_artist}").trim().to_string();
    if query.is_empty() {
        return (None, None, None);
    }

    let Ok(url) = Url::parse_with_params(
        "https://itunes.apple.com/search",
        &[("term", query.as_str()), ("entity", "song"), ("limit", "5")],
    ) else {
        return (None, None, None);
    };

    let Ok(resp) = shared_client()
        .get(url)
        .timeout(Duration::from_secs(3))
        .send()
        .await
    else {
        return (None, None, None);
    };
    if !resp.status().is_success() {
        return (None, None, None);
    }

    let Ok(val) = resp.json::<Value>().await else {
        return (None, None, None);
    };
    let Some(results) = val.get("results").and_then(|r| r.as_array()) else {
        return (None, None, None);
    };

    match_itunes_metadata(results, title, primary_artist)
}

fn truncate_bio(raw: &str, max_chars: usize) -> Option<String> {
    let clean = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.is_empty() {
        return None;
    }
    if clean.chars().count() <= max_chars {
        return Some(clean);
    }
    let mut out = String::new();
    for word in clean.split(' ') {
        if out.chars().count() + word.chars().count() + 1 > max_chars {
            break;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(word);
    }
    if out.is_empty() {
        out = clean.chars().take(max_chars).collect();
    }
    out.push('…');
    Some(out)
}

async fn fetch_artist_info_details(
    app: &AppHandle,
    artist_browse_id: &str,
) -> (Option<String>, Option<String>, Option<String>) {
    let normalized = normalize_browse_id(artist_browse_id);
    let Ok(browse_val) = innertube_post(app, "browse", json!({ "browseId": normalized })).await
    else {
        return (None, None, None);
    };

    let mut headers = Vec::new();
    collect_keyed_objects(&browse_val, "musicImmersiveHeaderRenderer", &mut headers);
    if headers.is_empty() {
        collect_keyed_objects(&browse_val, "musicVisualHeaderRenderer", &mut headers);
    }
    if headers.is_empty() {
        collect_keyed_objects(&browse_val, "musicResponsiveHeaderRenderer", &mut headers);
    }

    let header = headers.first().copied();
    let thumbnail = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(extract_best_thumbnail);

    let subtitle = header
        .and_then(|h| {
            h.get("monthlyListenerCount")
                .or_else(|| h.pointer("/subscriptionButton/subscribeButtonRenderer/subscriberCountText"))
                .or_else(|| h.get("subtitle"))
        })
        .and_then(extract_runs_text)
        .filter(|s| !s.is_empty());

    let bio = header
        .and_then(|h| h.get("description"))
        .and_then(extract_runs_text)
        .and_then(|raw| truncate_bio(&raw, 260));

    (subtitle, thumbnail, bio)
}

async fn fetch_album_info_details(
    app: &AppHandle,
    album_browse_id: &str,
) -> (Option<String>, Option<String>, Option<String>, Option<u32>) {
    let normalized = normalize_browse_id(album_browse_id);
    let Ok(browse_val) = innertube_post(app, "browse", json!({ "browseId": normalized })).await
    else {
        return (None, None, None, None);
    };

    let mut headers = Vec::new();
    collect_keyed_objects(&browse_val, "musicResponsiveHeaderRenderer", &mut headers);
    if headers.is_empty() {
        collect_keyed_objects(&browse_val, "musicDetailHeaderRenderer", &mut headers);
    }

    let Some(header) = headers.first().copied() else {
        return (None, None, None, None);
    };

    let title = header
        .get("title")
        .and_then(extract_runs_text)
        .filter(|s| !s.is_empty());
    let thumbnail = header.get("thumbnail").and_then(extract_best_thumbnail);

    let sub_a = header.get("subtitle").and_then(extract_runs_text);
    let sub_b = header.get("secondSubtitle").and_then(extract_runs_text);
    let combined_sub = match (sub_a, sub_b) {
        (Some(a), Some(b)) if !a.is_empty() && !b.is_empty() => Some(format!("{a} · {b}")),
        (Some(a), _) if !a.is_empty() => Some(a),
        (_, Some(b)) if !b.is_empty() => Some(b),
        _ => None,
    };

    let year = combined_sub.as_deref().and_then(|text| {
        text.split(|c: char| !c.is_ascii_digit())
            .filter(|part| part.len() == 4)
            .find_map(|part| part.parse::<u32>().ok().filter(|y| (1900..=2100).contains(y)))
    });

    (title, combined_sub, thumbnail, year)
}

#[tauri::command]
pub async fn get_ytm_track_info(
    app: AppHandle,
    cache: State<'_, TrackInfoCache>,
    video_id: String,
    title_hint: Option<String>,
    artist_hint: Option<String>,
    album_hint: Option<String>,
) -> Result<YtmTrackInfo, String> {
    let trimmed_vid = video_id.trim().to_string();
    let valid_vid = !trimmed_vid.is_empty()
        && trimmed_vid
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    let cache_key = if valid_vid {
        trimmed_vid.clone()
    } else {
        format!(
            "hint::{}::{}",
            title_hint.as_deref().unwrap_or(""),
            artist_hint.as_deref().unwrap_or("")
        )
    };

    {
        let guard = cache.0.lock().await;
        if let Some(cached) = guard.get(&cache_key) {
            return Ok(cached.clone());
        }
    }

    let next_meta = if valid_vid {
        let payload = json!({
            "videoId": trimmed_vid,
            "isAudioOnly": true,
            "enablePersistentPlaylistPanel": true,
        });
        match innertube_post(&app, "next", payload).await {
            Ok(val) => parse_track_meta_from_next(&val, &trimmed_vid),
            Err(_) => NextTrackMeta::default(),
        }
    } else {
        NextTrackMeta::default()
    };

    let title = next_meta
        .title
        .filter(|s| !s.is_empty())
        .or_else(|| title_hint.filter(|s| !s.trim().is_empty()))
        .unwrap_or_else(|| "Sin título".to_string());

    let mut artists = next_meta.artists;
    if artists.is_empty() {
        if let Some(hint) = artist_hint.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            artists.push(YtmArtistLink {
                name: hint.to_string(),
                browse_id: None,
                url: None,
            });
        }
    }

    let artist_name = if artists.is_empty() {
        "YouTube Music".to_string()
    } else {
        artists
            .iter()
            .map(|a| a.name.as_str())
            .collect::<Vec<_>>()
            .join(", ")
    };
    let primary_artist = artists
        .first()
        .map(|a| a.name.clone())
        .unwrap_or_else(|| artist_name.clone());
    let artist_browse_id = artists.iter().find_map(|a| a.browse_id.clone());

    let mut album_name = next_meta
        .album_name
        .filter(|s| !s.is_empty())
        .or_else(|| album_hint.filter(|s| !s.trim().is_empty()));
    let album_browse_id = next_meta.album_browse_id;

    let (artist_details, album_details, itunes_meta) = tokio::join!(
        async {
            if let Some(bid) = artist_browse_id.as_deref() {
                fetch_artist_info_details(&app, bid).await
            } else {
                (None, None, None)
            }
        },
        async {
            if let Some(bid) = album_browse_id.as_deref() {
                fetch_album_info_details(&app, bid).await
            } else {
                (None, None, None, None)
            }
        },
        fetch_itunes_track_metadata(&title, &primary_artist),
    );

    let (artist_subtitle, artist_thumbnail_url, artist_bio) = artist_details;
    let (fetched_album_title, album_subtitle, album_thumbnail_url, album_year) = album_details;
    let (genre, itunes_year, itunes_collection) = itunes_meta;

    if album_name.is_none() {
        album_name = fetched_album_title.or(itunes_collection);
    }

    let year = next_meta.year.or(album_year).or(itunes_year);
    let track_url = if valid_vid {
        format!("https://music.youtube.com/watch?v={trimmed_vid}")
    } else {
        let q = format!("{title} {primary_artist}");
        Url::parse_with_params("https://music.youtube.com/search", &[("q", q.trim())])
            .map(|u| u.to_string())
            .unwrap_or_else(|_| "https://music.youtube.com".to_string())
    };
    let artist_url = artist_browse_id
        .as_ref()
        .map(|bid| format!("https://music.youtube.com/channel/{bid}"));
    let album_url = album_browse_id
        .as_ref()
        .map(|bid| format!("https://music.youtube.com/browse/{bid}"));

    let info = YtmTrackInfo {
        video_id: trimmed_vid,
        title,
        artists,
        artist_name,
        artist_browse_id,
        artist_subtitle,
        artist_thumbnail_url,
        artist_bio,
        album_name,
        album_browse_id,
        album_subtitle,
        album_thumbnail_url,
        genre,
        year,
        duration_sec: next_meta.duration_sec,
        track_url,
        artist_url,
        album_url,
    };

    {
        let mut guard = cache.0.lock().await;
        guard.insert(cache_key, info.clone());
    }

    Ok(info)
}

fn extract_year_from_text(text: &str) -> Option<u32> {
    text.split(|c: char| !c.is_ascii_digit())
        .filter(|part| part.len() == 4)
        .find_map(|part| part.parse::<u32>().ok().filter(|y| (1900..=2100).contains(y)))
}

fn is_play_count_text(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    ["reproducciones", "plays", "vistas", "views"]
        .iter()
        .any(|w| lower.contains(w))
}

fn extract_artist_track(
    renderer: &Value,
    fallback_artist: &str,
    fallback_artist_bid: &str,
) -> Option<YtmArtistTrack> {
    let mut track = parse_list_item_track(renderer, fallback_artist)?;
    if (track.artist.is_empty() || track.artist == "YouTube Music") && !fallback_artist.is_empty() {
        track.artist = fallback_artist.to_string();
    }
    if track.artist_browse_id.is_none() && !fallback_artist_bid.is_empty() {
        track.artist_browse_id = Some(normalize_browse_id(fallback_artist_bid));
    }

    let mut play_count_text: Option<String> = None;
    let mut play_count_score = 0u64;

    if is_play_count_text(&track.album) {
        let parsed = parse_play_count_score(&track.album);
        if parsed > 0 {
            play_count_score = parsed;
            play_count_text = Some(track.album.clone());
        }
        track.album.clear();
    }

    if let Some(cols) = renderer.get("flexColumns").and_then(|c| c.as_array()) {
        let mut real_album: Option<String> = None;
        let mut real_album_bid: Option<String> = None;

        for col_idx in 1..cols.len().min(5) {
            let Some(col_text_obj) = cols[col_idx]
                .get("musicResponsiveListItemFlexColumnRenderer")
                .and_then(|r| r.get("text"))
            else {
                continue;
            };

            if let Some(runs) = col_text_obj.get("runs").and_then(|r| r.as_array()) {
                for run in runs {
                    let Some(nav) = run.get("navigationEndpoint") else {
                        continue;
                    };
                    if extract_page_type(nav) == Some("MUSIC_PAGE_TYPE_ALBUM") {
                        if let Some(t) = run.get("text").and_then(|v| v.as_str()) {
                            let trimmed = t.trim();
                            if !trimmed.is_empty() && real_album.is_none() {
                                real_album = Some(trimmed.to_string());
                            }
                        }
                        if real_album_bid.is_none() {
                            real_album_bid = nav
                                .get("browseEndpoint")
                                .and_then(|b| b.get("browseId"))
                                .and_then(|id| id.as_str())
                                .map(normalize_browse_id)
                                .filter(|id| !id.is_empty());
                        }
                    }
                }
            }

            if let Some(col_text) = extract_runs_text(col_text_obj) {
                if play_count_text.is_none() && is_play_count_text(&col_text) {
                    let parsed = parse_play_count_score(&col_text);
                    if parsed > 0 {
                        play_count_score = parsed;
                        play_count_text = Some(col_text);
                    }
                } else if col_idx >= 2 && real_album.is_none() && !is_play_count_text(&col_text) {
                    real_album = Some(col_text);
                }
            }
        }

        if let Some(alb) = real_album {
            track.album = alb;
        }
        if let Some(bid) = real_album_bid {
            track.album_browse_id = Some(bid);
        }
    }

    Some(YtmArtistTrack {
        track,
        play_count_text,
        play_count_score,
    })
}

fn classify_artist_shelf_kind(title: &str, items: &[YtmArtistCard]) -> String {
    let lower = title.to_lowercase();
    if lower.contains("sencillo") || lower.contains("single") || lower.contains(" ep") {
        return "singles".to_string();
    }
    if lower.contains("álbum") || lower.contains("album") {
        return "albums".to_string();
    }
    if lower.contains("biblioteca") || lower.contains("library") {
        return "library".to_string();
    }
    if lower.contains("fans") || lower.contains("similar") || lower.contains("gustar") {
        return "artists".to_string();
    }
    if lower.contains("video") || lower.contains("vídeo") {
        return "videos".to_string();
    }
    let artist_count = items.iter().filter(|i| i.category == "artist").count();
    if !items.is_empty() && artist_count * 2 >= items.len() {
        return "artists".to_string();
    }
    "playlists".to_string()
}

fn extract_browse_endpoint_pair(val: Option<&Value>) -> (Option<String>, Option<String>) {
    let Some(ep) = val.and_then(|v| v.get("browseEndpoint")) else {
        return (None, None);
    };
    let bid = ep
        .get("browseId")
        .and_then(|v| v.as_str())
        .map(normalize_browse_id)
        .filter(|s| !s.is_empty());
    let params = ep
        .get("params")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty());
    (bid, params)
}

fn card_to_artist_card(card: YtmCard) -> YtmArtistCard {
    let year = extract_year_from_text(&card.subtitle);
    YtmArtistCard {
        id: card.id,
        browse_id: card.browse_id,
        title: card.title,
        subtitle: card.subtitle,
        category: card.category,
        thumbnail_url: card.thumbnail_url,
        year,
    }
}

fn parse_artist_page(browse_val: &Value, browse_id: &str) -> YtmArtistPage {
    let normalized = normalize_browse_id(browse_id);
    let mut headers = Vec::new();
    collect_keyed_objects(browse_val, "musicImmersiveHeaderRenderer", &mut headers);
    if headers.is_empty() {
        collect_keyed_objects(browse_val, "musicVisualHeaderRenderer", &mut headers);
    }
    if headers.is_empty() {
        collect_keyed_objects(browse_val, "musicResponsiveHeaderRenderer", &mut headers);
    }

    let header = headers.first().copied();
    let name = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Artista".to_string());

    let description = header
        .and_then(|h| h.get("description"))
        .and_then(extract_runs_text)
        .filter(|s| !s.is_empty());

    let monthly_listeners = header
        .and_then(|h| h.get("monthlyListenerCount"))
        .and_then(extract_runs_text)
        .filter(|s| !s.is_empty());

    let sub_btn = header.and_then(|h| h.pointer("/subscriptionButton/subscribeButtonRenderer"));
    let subscribers = sub_btn
        .and_then(|b| {
            b.get("longSubscriberCountText")
                .or_else(|| b.get("subscriberCountText"))
        })
        .or_else(|| header.and_then(|h| h.get("subtitle")))
        .and_then(extract_runs_text)
        .filter(|s| !s.is_empty());

    let subscribed = sub_btn
        .and_then(|b| b.get("subscribed"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let channel_id = sub_btn
        .and_then(|b| b.get("channelId"))
        .and_then(|v| v.as_str())
        .or_else(|| {
            sub_btn
                .and_then(|b| b.pointer("/serviceEndpoints/0/subscribeEndpoint/channelIds/0"))
                .and_then(|v| v.as_str())
        })
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(|| {
            if normalized.starts_with("UC") {
                Some(normalized.clone())
            } else {
                None
            }
        });

    let banner_url = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(extract_banner_thumbnail);

    let avatar_url = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(extract_best_thumbnail);

    let mut top_songs: Vec<YtmArtistTrack> = Vec::new();
    let mut seen_song_ids: HashSet<String> = HashSet::new();
    let mut songs_browse_id: Option<String> = None;
    let mut songs_params: Option<String> = None;

    let mut music_shelves = Vec::new();
    collect_keyed_objects(browse_val, "musicShelfRenderer", &mut music_shelves);
    if let Some(first_shelf) = music_shelves.first().copied() {
        if let Some(contents) = first_shelf.get("contents").and_then(|c| c.as_array()) {
            for item in contents {
                let Some(renderer) = item.get("musicResponsiveListItemRenderer") else {
                    continue;
                };
                let Some(mut artist_track) = extract_artist_track(renderer, &name, &normalized)
                else {
                    continue;
                };
                if artist_track.track.thumbnail_url.is_none() {
                    artist_track.track.thumbnail_url = avatar_url.clone();
                }
                if seen_song_ids.insert(artist_track.track.video_id.clone()) {
                    top_songs.push(artist_track);
                }
            }
        }

        let (bottom_bid, bottom_params) =
            extract_browse_endpoint_pair(first_shelf.get("bottomEndpoint"));
        if bottom_bid.is_some() {
            songs_browse_id = bottom_bid;
            songs_params = bottom_params;
        } else {
            let title_nav = first_shelf
                .get("title")
                .and_then(|t| t.get("runs"))
                .and_then(|r| r.as_array())
                .and_then(|arr| arr.first())
                .and_then(|r| r.get("navigationEndpoint"));
            let (t_bid, t_params) = extract_browse_endpoint_pair(title_nav);
            songs_browse_id = t_bid;
            songs_params = t_params;
        }
    }

    let mut shelves: Vec<YtmArtistShelf> = Vec::new();
    let mut seen_shelf_titles: HashSet<String> = HashSet::new();
    let mut carousels = Vec::new();
    collect_keyed_objects(browse_val, "musicCarouselShelfRenderer", &mut carousels);

    for (idx, carousel) in carousels.into_iter().enumerate() {
        let header_obj = carousel
            .get("header")
            .and_then(|h| h.get("musicCarouselShelfBasicHeaderRenderer"));
        let Some(title) = header_obj
            .and_then(|h| h.get("title"))
            .and_then(extract_runs_text)
        else {
            continue;
        };

        let more_ep = header_obj
            .and_then(|h| h.get("moreContentButton"))
            .and_then(|m| m.get("buttonRenderer"))
            .and_then(|b| b.get("navigationEndpoint"))
            .or_else(|| {
                header_obj
                    .and_then(|h| h.get("title"))
                    .and_then(|t| t.get("runs"))
                    .and_then(|r| r.as_array())
                    .and_then(|arr| arr.first())
                    .and_then(|r| r.get("navigationEndpoint"))
            });
        let (more_browse_id, more_params) = extract_browse_endpoint_pair(more_ep);

        let Some(contents) = carousel.get("contents").and_then(|c| c.as_array()) else {
            continue;
        };

        let mut items: Vec<YtmArtistCard> = Vec::new();
        let mut seen_cards: HashSet<String> = HashSet::new();
        for entry in contents {
            let Some(renderer) = entry.get("musicTwoRowItemRenderer") else {
                continue;
            };
            let Some(card) = parse_two_row_card(renderer, "album") else {
                continue;
            };
            if card.browse_id.is_empty() || !seen_cards.insert(card.browse_id.clone()) {
                continue;
            }
            items.push(card_to_artist_card(card));
        }

        let kind = classify_artist_shelf_kind(&title, &items);
        if kind == "videos" || items.is_empty() {
            continue;
        }
        let title_key = title.to_lowercase();
        if !seen_shelf_titles.insert(title_key) {
            continue;
        }

        shelves.push(YtmArtistShelf {
            id: format!("artist-shelf-{idx}"),
            title,
            kind,
            more_browse_id,
            more_params,
            items,
        });
    }

    YtmArtistPage {
        browse_id: normalized,
        name,
        description,
        monthly_listeners,
        subscribers,
        banner_url,
        avatar_url,
        top_songs,
        songs_browse_id,
        songs_params,
        shelves,
        subscribed,
        channel_id,
    }
}

fn extract_artist_cards_from_browse(val: &Value, allow_untyped: bool) -> Vec<YtmArtistCard> {
    let default_cat = if allow_untyped { "artist" } else { "other" };
    let mut items: Vec<YtmArtistCard> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    let mut two_row_items = Vec::new();
    collect_keyed_objects(val, "musicTwoRowItemRenderer", &mut two_row_items);
    for renderer in two_row_items {
        let Some(card) = parse_two_row_card(renderer, default_cat) else {
            continue;
        };
        if card.browse_id.is_empty() {
            continue;
        }
        let is_artist = card.category == "artist" || card.browse_id.starts_with("UC");
        if is_artist && seen_ids.insert(card.browse_id.clone()) {
            items.push(card_to_artist_card(card));
        }
    }

    if items.is_empty() {
        let mut list_items = Vec::new();
        collect_keyed_objects(val, "musicResponsiveListItemRenderer", &mut list_items);
        for renderer in list_items {
            let Some(card) = parse_list_item_card(renderer, default_cat) else {
                continue;
            };
            if card.browse_id.is_empty() {
                continue;
            }
            let is_artist = card.category == "artist" || card.browse_id.starts_with("UC");
            if is_artist && seen_ids.insert(card.browse_id.clone()) {
                items.push(card_to_artist_card(card));
            }
        }
    }

    items
}

fn extract_radio_peer_artists(
    next_val: &Value,
    self_browse_id: &str,
    self_name: &str,
) -> Vec<(String, u32)> {
    let norm_self_id = normalize_browse_id(self_browse_id);
    let self_key = normalize_artist_key(self_name);

    let mut panel_videos = Vec::new();
    collect_keyed_objects(next_val, "playlistPanelVideoRenderer", &mut panel_videos);

    let mut counts: HashMap<String, (u32, usize)> = HashMap::new();
    let mut seq = 0usize;

    for renderer in panel_videos {
        let mut track_bids: HashSet<String> = HashSet::new();

        for field in ["longBylineText", "shortBylineText"] {
            let Some(runs) = renderer
                .get(field)
                .and_then(|v| v.get("runs"))
                .and_then(|v| v.as_array())
            else {
                continue;
            };

            for run in runs {
                let Some(nav) = run.get("navigationEndpoint") else {
                    continue;
                };
                if extract_page_type(nav) != Some("MUSIC_PAGE_TYPE_ARTIST") {
                    continue;
                }
                let Some(bid) = nav
                    .get("browseEndpoint")
                    .and_then(|b| b.get("browseId"))
                    .and_then(|id| id.as_str())
                    .map(normalize_browse_id)
                    .filter(|id| !id.is_empty())
                else {
                    continue;
                };

                let run_text = run.get("text").and_then(|t| t.as_str()).unwrap_or("");
                if (!norm_self_id.is_empty() && bid == norm_self_id)
                    || (!self_key.is_empty() && normalize_artist_key(run_text) == self_key)
                {
                    continue;
                }
                track_bids.insert(bid);
            }
        }

        if track_bids.is_empty() {
            let (primary_bid, _, artist_keys, _) = extract_renderer_byline_meta(renderer);
            if let Some(bid) = primary_bid {
                let same_id = !norm_self_id.is_empty() && bid == norm_self_id;
                let same_name = !self_key.is_empty() && artist_keys.iter().any(|k| k == &self_key);
                if !same_id && !same_name {
                    track_bids.insert(bid);
                }
            }
        }

        for bid in track_bids {
            let entry = counts.entry(bid).or_insert_with(|| {
                let idx = seq;
                seq += 1;
                (0, idx)
            });
            entry.0 = entry.0.saturating_add(1);
        }
    }

    let mut ranked: Vec<(String, u32, usize)> = counts
        .into_iter()
        .map(|(bid, (hits, idx))| (bid, hits, idx))
        .collect();
    ranked.sort_by_key(|item| (std::cmp::Reverse(item.1), item.2));
    ranked
        .into_iter()
        .map(|(bid, hits, _)| (bid, hits))
        .collect()
}

struct RelatedArtistCandidate {
    card: YtmArtistCard,
    in_primary: bool,
    in_secondary: bool,
    radio_hits: u32,
    first_seen_idx: usize,
}

fn normalized_audience_score(subtitle: &str) -> u128 {
    let raw = parse_play_count_score(subtitle) as u128;
    if raw == 0 {
        return 0;
    }
    let lower = subtitle.to_ascii_lowercase();
    if lower.contains("suscriptor") || lower.contains("subscriber") {
        raw.saturating_mul(25) / 10
    } else {
        raw
    }
}

fn rank_related_artists(
    primary: Vec<YtmArtistCard>,
    secondary: Vec<YtmArtistCard>,
    radio_peers: Vec<(YtmArtistCard, u32)>,
    self_browse_id: &str,
    self_name: &str,
    self_audience: u64,
) -> Vec<YtmArtistCard> {
    let norm_self_id = normalize_browse_id(self_browse_id);
    let self_key = normalize_artist_key(self_name);

    let mut entries: Vec<RelatedArtistCandidate> = Vec::new();
    let mut by_browse_id: HashMap<String, usize> = HashMap::new();
    let mut by_name_key: HashMap<String, usize> = HashMap::new();

    let mut ingest = |mut card: YtmArtistCard, in_primary: bool, in_secondary: bool, hits: u32| {
        let bid = normalize_browse_id(&card.browse_id);
        if bid.is_empty() {
            return;
        }
        card.browse_id = bid.clone();
        card.id = bid.clone();
        card.category = "artist".to_string();

        let name_key = normalize_artist_key(&card.title);
        if (!norm_self_id.is_empty() && bid == norm_self_id)
            || (!self_key.is_empty() && !name_key.is_empty() && name_key == self_key)
        {
            return;
        }

        let existing_idx = by_browse_id
            .get(&bid)
            .copied()
            .or_else(|| (!name_key.is_empty()).then(|| by_name_key.get(&name_key).copied()).flatten());

        if let Some(idx) = existing_idx {
            let entry = &mut entries[idx];
            entry.in_primary |= in_primary;
            entry.in_secondary |= in_secondary;
            entry.radio_hits = entry.radio_hits.saturating_add(hits);

            let cur_norm = normalized_audience_score(&entry.card.subtitle);
            let new_norm = normalized_audience_score(&card.subtitle);
            if new_norm > cur_norm && !card.title.trim().is_empty() {
                entry.card.browse_id = bid.clone();
                entry.card.id = bid.clone();
                entry.card.title = card.title;
                entry.card.subtitle = card.subtitle;
                if card.thumbnail_url.is_some() {
                    entry.card.thumbnail_url = card.thumbnail_url;
                }
                by_browse_id.insert(bid, idx);
                return;
            }

            if entry.card.title.trim().is_empty() && !card.title.trim().is_empty() {
                entry.card.title = card.title;
            }
            if entry.card.thumbnail_url.is_none() && card.thumbnail_url.is_some() {
                entry.card.thumbnail_url = card.thumbnail_url;
            }

            let cur_raw = parse_play_count_score(&entry.card.subtitle);
            let new_raw = parse_play_count_score(&card.subtitle);
            if new_raw > cur_raw
                || (entry.card.subtitle.trim().is_empty() && !card.subtitle.trim().is_empty())
            {
                entry.card.subtitle = card.subtitle;
            }
            return;
        }

        if card.title.trim().is_empty() {
            return;
        }

        let idx = entries.len();
        by_browse_id.insert(bid, idx);
        if !name_key.is_empty() {
            by_name_key.insert(name_key, idx);
        }
        entries.push(RelatedArtistCandidate {
            card,
            in_primary,
            in_secondary,
            radio_hits: hits,
            first_seen_idx: idx,
        });
    };

    for card in primary {
        ingest(card, true, false, 0);
    }
    for card in secondary {
        ingest(card, false, true, 0);
    }
    for (card, hits) in radio_peers {
        ingest(card, false, false, hits);
    }

    if self_audience >= 5_000_000 {
        let major_count = entries
            .iter()
            .filter(|e| parse_play_count_score(&e.card.subtitle) >= 1_000_000)
            .count();
        if major_count >= 6 {
            entries.retain(|e| parse_play_count_score(&e.card.subtitle) >= 1_000_000);
        }
    }

    entries.sort_by(|a, b| {
        let score_of = |e: &RelatedArtistCandidate| {
            let audience = normalized_audience_score(&e.card.subtitle);
            let weight: u128 = if e.in_primary && (e.in_secondary || e.radio_hits > 0) {
                16
            } else if !e.in_primary && e.in_secondary && e.radio_hits > 0 {
                14
            } else if e.in_primary {
                12
            } else if e.radio_hits >= 2 {
                11
            } else if e.in_secondary {
                10
            } else {
                8
            };
            (
                audience > 0,
                audience.saturating_mul(weight),
                e.in_primary,
                e.radio_hits,
                std::cmp::Reverse(e.first_seen_idx),
            )
        };
        score_of(b).cmp(&score_of(a))
    });

    entries.into_iter().take(16).map(|e| e.card).collect()
}

async fn fetch_browse_optional(
    app: &AppHandle,
    browse_id: Option<&str>,
    params: Option<&str>,
) -> Option<Value> {
    let bid = browse_id.map(normalize_browse_id).filter(|s| !s.is_empty())?;
    let mut payload = json!({ "browseId": bid });
    if let Some(p) = params.filter(|s| !s.is_empty()) {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("params".to_string(), json!(p));
        }
    }
    innertube_post(app, "browse", payload).await.ok()
}

async fn fetch_artist_card_summary(app: &AppHandle, browse_id: &str) -> Option<YtmArtistCard> {
    let normalized = normalize_browse_id(browse_id);
    if normalized.is_empty() {
        return None;
    }
    let browse_val = innertube_post(app, "browse", json!({ "browseId": normalized }))
        .await
        .ok()?;
    let page = parse_artist_page(&browse_val, &normalized);
    if page.name == "Artista" && page.avatar_url.is_none() {
        return None;
    }
    let subtitle = page
        .monthly_listeners
        .or(page.subscribers)
        .unwrap_or_else(|| "Artista".to_string());
    Some(YtmArtistCard {
        id: page.browse_id.clone(),
        browse_id: page.browse_id,
        title: page.name,
        subtitle,
        category: "artist".to_string(),
        thumbnail_url: page.avatar_url,
        year: None,
    })
}

async fn fetch_radio_peer_card_optional(
    app: &AppHandle,
    peer: Option<&(String, u32)>,
) -> Option<(YtmArtistCard, u32)> {
    let (bid, hits) = peer?;
    let card = fetch_artist_card_summary(app, bid).await?;
    Some((card, *hits))
}

async fn enrich_artist_related_shelves(app: &AppHandle, page: &mut YtmArtistPage) {
    let artist_shelf_idx = page.shelves.iter().position(|s| s.kind == "artists");
    let mut primary_items = artist_shelf_idx
        .map(|i| page.shelves[i].items.clone())
        .unwrap_or_default();
    let more_bid = artist_shelf_idx.and_then(|i| page.shelves[i].more_browse_id.clone());
    let more_params = artist_shelf_idx.and_then(|i| page.shelves[i].more_params.clone());
    let top_vid = page
        .top_songs
        .first()
        .map(|t| t.track.video_id.clone())
        .filter(|v| !v.is_empty());

    let (more_browse_res, next_res) = tokio::join!(
        fetch_browse_optional(app, more_bid.as_deref(), more_params.as_deref()),
        async {
            if let Some(vid) = top_vid.as_deref() {
                innertube_post(
                    app,
                    "next",
                    json!({
                        "videoId": vid,
                        "playlistId": format!("RDAMVM{vid}"),
                        "enablePersistentPlaylistPanel": true,
                        "isAudioOnly": true,
                    }),
                )
                .await
                .ok()
            } else {
                None
            }
        }
    );

    if let Some(val) = more_browse_res.as_ref() {
        primary_items.extend(extract_artist_cards_from_browse(val, true));
    }

    let related_bid = next_res.as_ref().and_then(find_related_browse_id);
    let radio_candidates = next_res
        .as_ref()
        .map(|v| extract_radio_peer_artists(v, &page.browse_id, &page.name))
        .unwrap_or_default();

    let existing_ids: HashSet<String> = primary_items
        .iter()
        .map(|c| normalize_browse_id(&c.browse_id))
        .collect();
    let peers_to_fetch: Vec<(String, u32)> = radio_candidates
        .iter()
        .filter(|(bid, _)| !existing_ids.contains(bid))
        .take(4)
        .cloned()
        .collect();

    let (related_browse_res, p0, p1, p2, p3) = tokio::join!(
        fetch_browse_optional(app, related_bid.as_deref(), None),
        fetch_radio_peer_card_optional(app, peers_to_fetch.first()),
        fetch_radio_peer_card_optional(app, peers_to_fetch.get(1)),
        fetch_radio_peer_card_optional(app, peers_to_fetch.get(2)),
        fetch_radio_peer_card_optional(app, peers_to_fetch.get(3)),
    );

    let secondary_items = related_browse_res
        .as_ref()
        .map(|v| extract_artist_cards_from_browse(v, false))
        .unwrap_or_default();

    let mut radio_peers: Vec<(YtmArtistCard, u32)> = [p0, p1, p2, p3]
        .into_iter()
        .flatten()
        .collect();
    for (bid, hits) in radio_candidates {
        if !radio_peers.iter().any(|(c, _)| c.browse_id == bid) {
            radio_peers.push((
                YtmArtistCard {
                    id: bid.clone(),
                    browse_id: bid,
                    title: String::new(),
                    subtitle: String::new(),
                    category: "artist".to_string(),
                    thumbnail_url: None,
                    year: None,
                },
                hits,
            ));
        }
    }

    let self_audience = page
        .monthly_listeners
        .as_deref()
        .map(parse_play_count_score)
        .unwrap_or(0)
        .max(
            page.subscribers
                .as_deref()
                .map(parse_play_count_score)
                .unwrap_or(0),
        );

    let ranked = rank_related_artists(
        primary_items,
        secondary_items,
        radio_peers,
        &page.browse_id,
        &page.name,
        self_audience,
    );

    if ranked.is_empty() {
        return;
    }

    if let Some(idx) = artist_shelf_idx {
        page.shelves[idx].items = ranked;
    } else {
        page.shelves.push(YtmArtistShelf {
            id: format!("artist-shelf-{}", page.shelves.len()),
            title: "A los fans también podría gustarles".to_string(),
            kind: "artists".to_string(),
            more_browse_id: None,
            more_params: None,
            items: ranked,
        });
    }
}

#[tauri::command]
pub async fn get_ytm_artist_page(
    app: AppHandle,
    cache: State<'_, ArtistPageCache>,
    browse_id: String,
) -> Result<YtmArtistPage, String> {
    let normalized = normalize_browse_id(browse_id.trim());
    if normalized.is_empty() {
        return Err("ID de artista inválido".to_string());
    }

    {
        let guard = cache.0.lock().await;
        if let Some(cached) = guard.get(&normalized) {
            return Ok(cached.clone());
        }
    }

    let browse_val = innertube_post(&app, "browse", json!({ "browseId": normalized })).await?;
    let mut page = parse_artist_page(&browse_val, &normalized);
    enrich_artist_related_shelves(&app, &mut page).await;

    {
        let mut guard = cache.0.lock().await;
        guard.insert(normalized, page.clone());
    }

    Ok(page)
}

#[tauri::command]
pub async fn set_ytm_artist_subscription(
    app: AppHandle,
    cache: State<'_, ArtistPageCache>,
    channel_id: String,
    browse_id: Option<String>,
    subscribed: bool,
) -> Result<(), String> {
    if auth::load_session(&app).is_none() {
        return Err("Inicia sesión con Google para seguir artistas".to_string());
    }
    let clean_channel = channel_id.trim();
    if clean_channel.is_empty() {
        return Err("No se encontró el canal de este artista".to_string());
    }

    let endpoint = if subscribed {
        "subscription/subscribe"
    } else {
        "subscription/unsubscribe"
    };
    let resp = innertube_post(
        &app,
        endpoint,
        json!({ "channelIds": [clean_channel] }),
    )
    .await?;
    ensure_mutation_ok(&resp, "No se pudo actualizar la suscripción al artista")?;

    let norm_browse = browse_id.as_deref().map(normalize_browse_id);
    let mut guard = cache.0.lock().await;
    for (key, page) in guard.iter_mut() {
        let matches_key = key == clean_channel || norm_browse.as_deref() == Some(key.as_str());
        let matches_page = page.browse_id == clean_channel
            || page.channel_id.as_deref() == Some(clean_channel)
            || norm_browse.as_deref() == Some(page.browse_id.as_str());
        if matches_key || matches_page {
            page.subscribed = subscribed;
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn get_ytm_artist_songs(
    app: AppHandle,
    browse_id: String,
    params: Option<String>,
    artist_name: String,
    artist_browse_id: String,
) -> Result<Vec<YtmArtistTrack>, String> {
    let normalized = normalize_browse_id(browse_id.trim());
    if normalized.is_empty() {
        return Ok(Vec::new());
    }

    let mut payload = json!({ "browseId": normalized });
    if let Some(p) = params.as_deref().filter(|s| !s.is_empty()) {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("params".to_string(), json!(p));
        }
    }

    let page1 = innertube_post(&app, "browse", payload).await?;
    let visitor_data = page1
        .get("responseContext")
        .and_then(|r| r.get("visitorData"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let mut pages = vec![page1];
    if let Some(token) = pages.last().and_then(extract_continuation_token) {
        if let Ok(next_page) = innertube_post_with_visitor(
            &app,
            "browse",
            json!({ "continuation": token }),
            visitor_data.as_deref(),
        )
        .await
        {
            pages.push(next_page);
        }
    }

    let mut tracks: Vec<YtmArtistTrack> = Vec::new();
    let mut seen_vids: HashSet<String> = HashSet::new();
    for page in &pages {
        let mut renderers = Vec::new();
        collect_keyed_objects(page, "musicResponsiveListItemRenderer", &mut renderers);
        for renderer in renderers {
            let Some(item) = extract_artist_track(renderer, &artist_name, &artist_browse_id)
            else {
                continue;
            };
            if seen_vids.insert(item.track.video_id.clone()) {
                tracks.push(item);
                if tracks.len() >= 80 {
                    return Ok(tracks);
                }
            }
        }
    }

    Ok(tracks)
}

#[tauri::command]
pub async fn get_ytm_artist_collection(
    app: AppHandle,
    browse_id: String,
    params: Option<String>,
    default_category: Option<String>,
) -> Result<Vec<YtmArtistCard>, String> {
    let normalized = normalize_browse_id(browse_id.trim());
    if normalized.is_empty() {
        return Ok(Vec::new());
    }

    let fallback_cat = default_category.unwrap_or_else(|| "album".to_string());
    let mut payload = json!({ "browseId": normalized });
    if let Some(p) = params.as_deref().filter(|s| !s.is_empty()) {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("params".to_string(), json!(p));
        }
    }

    let page1 = innertube_post(&app, "browse", payload).await?;
    let visitor_data = page1
        .get("responseContext")
        .and_then(|r| r.get("visitorData"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let mut pages = vec![page1];
    if let Some(token) = pages.last().and_then(extract_continuation_token) {
        if let Ok(next_page) = innertube_post_with_visitor(
            &app,
            "browse",
            json!({ "continuation": token }),
            visitor_data.as_deref(),
        )
        .await
        {
            pages.push(next_page);
        }
    }

    let mut items: Vec<YtmArtistCard> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    for page in &pages {
        let mut two_row_items = Vec::new();
        collect_keyed_objects(page, "musicTwoRowItemRenderer", &mut two_row_items);
        for renderer in two_row_items {
            let Some(card) = parse_two_row_card(renderer, &fallback_cat) else {
                continue;
            };
            if card.browse_id.is_empty() || !seen_ids.insert(card.browse_id.clone()) {
                continue;
            }
            items.push(card_to_artist_card(card));
        }

        if items.is_empty() {
            let mut list_items = Vec::new();
            collect_keyed_objects(page, "musicResponsiveListItemRenderer", &mut list_items);
            for renderer in list_items {
                let Some(card) = parse_list_item_card(renderer, &fallback_cat) else {
                    continue;
                };
                if card.browse_id.is_empty() || !seen_ids.insert(card.browse_id.clone()) {
                    continue;
                }
                items.push(card_to_artist_card(card));
            }
        }
    }

    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_panel_renderer(
        video_id: &str,
        title: &str,
        artist: &str,
        video_type: &str,
    ) -> Value {
        json!({
            "videoId": video_id,
            "title": { "runs": [{ "text": title }] },
            "shortBylineText": { "runs": [{ "text": artist }] },
            "lengthText": { "runs": [{ "text": "3:45" }] },
            "navigationEndpoint": {
                "watchEndpoint": {
                    "videoId": video_id,
                    "watchEndpointMusicSupportedConfigs": {
                        "watchEndpointMusicConfig": {
                            "musicVideoType": video_type
                        }
                    }
                }
            }
        })
    }

    #[test]
    fn wrapper_skips_seed_counterpart_and_prefers_atv() {
        let entries = vec![
            json!({
                "playlistPanelVideoWrapperRenderer": {
                    "primaryRenderer": {
                        "playlistPanelVideoRenderer": make_panel_renderer(
                            "seedATV1",
                            "Ojitos Lindos",
                            "Bad Bunny y Bomba Estéreo",
                            "MUSIC_VIDEO_TYPE_ATV"
                        )
                    },
                    "counterpart": [{
                        "counterpartRenderer": {
                            "playlistPanelVideoRenderer": make_panel_renderer(
                                "seedOMV1",
                                "Ojitos Lindos (Video Oficial)",
                                "Bad Bunny",
                                "MUSIC_VIDEO_TYPE_OMV"
                            )
                        }
                    }]
                }
            }),
            json!({
                "playlistPanelVideoWrapperRenderer": {
                    "primaryRenderer": {
                        "playlistPanelVideoRenderer": make_panel_renderer(
                            "nextOMV1",
                            "MOJABI GHOST (Video)",
                            "Tainy y Bad Bunny",
                            "MUSIC_VIDEO_TYPE_OMV"
                        )
                    },
                    "counterpart": [{
                        "counterpartRenderer": {
                            "playlistPanelVideoRenderer": make_panel_renderer(
                                "nextATV1",
                                "MOJABI GHOST",
                                "Tainy y Bad Bunny",
                                "MUSIC_VIDEO_TYPE_ATV"
                            )
                        }
                    }]
                }
            }),
        ];

        let tracks = parse_radio_panel_entries(&entries, "seedATV1");
        assert_eq!(tracks.len(), 1);
        assert_eq!(tracks[0].video_id, "nextATV1");
        assert_eq!(tracks[0].title, "MOJABI GHOST");
    }

    #[test]
    fn deduplicates_normalized_titles_and_deprioritizes_ugc() {
        let mut entries = vec![
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer(
                    "ugc1",
                    "Cover Random - Audio Oficial",
                    "Fan",
                    "MUSIC_VIDEO_TYPE_UGC"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer(
                    "atv1",
                    "Ojitos Lindos",
                    "Bad Bunny",
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer(
                    "omv1",
                    "Ojitos Lindos (Official Video)",
                    "Bad Bunny",
                    "MUSIC_VIDEO_TYPE_OMV"
                )
            }),
        ];

        for i in 0..8 {
            entries.push(json!({
                "playlistPanelVideoRenderer": make_panel_renderer(
                    &format!("ver{i}"),
                    &format!("Pista Verificada {i}"),
                    "Artista",
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }));
        }

        let tracks = parse_radio_panel_entries(&entries, "seed0");
        assert_eq!(tracks.len(), 9);
        assert_eq!(tracks[0].video_id, "atv1");
        assert!(!tracks.iter().any(|t| t.video_id == "omv1"));
        assert!(!tracks.iter().any(|t| t.video_id == "ugc1"));
    }

    #[test]
    fn parses_play_count_scores_in_spanish_and_english() {
        let a = parse_play_count_score("2396 M reproducciones");
        let b = parse_play_count_score("1081\u{00a0}M reproducciones");
        let c = parse_play_count_score("850 K views");
        let d = parse_play_count_score("450 mil");
        let e = parse_play_count_score("900");
        assert!(a > b && b > c && c > d && d > e);
        assert_eq!(parse_play_count_score("Sin datos"), 0);
    }

    fn make_panel_renderer_with_year(
        video_id: &str,
        title: &str,
        artist: &str,
        artist_id: &str,
        year: u32,
        video_type: &str,
    ) -> Value {
        json!({
            "videoId": video_id,
            "title": { "runs": [{ "text": title }] },
            "shortBylineText": { "runs": [{ "text": artist }] },
            "longBylineText": {
                "runs": [
                    {
                        "text": artist,
                        "navigationEndpoint": {
                            "browseEndpoint": {
                                "browseId": artist_id,
                                "browseEndpointContextSupportedConfigs": {
                                    "browseEndpointContextMusicConfig": {
                                        "pageType": "MUSIC_PAGE_TYPE_ARTIST"
                                    }
                                }
                            }
                        }
                    },
                    { "text": " • " },
                    { "text": "Álbum" },
                    { "text": " • " },
                    { "text": year.to_string() }
                ]
            },
            "lengthText": { "runs": [{ "text": "3:30" }] },
            "navigationEndpoint": {
                "watchEndpoint": {
                    "videoId": video_id,
                    "watchEndpointMusicSupportedConfigs": {
                        "watchEndpointMusicConfig": {
                            "musicVideoType": video_type
                        }
                    }
                }
            }
        })
    }

    fn make_top_song(video_id: &str, title: &str, artist: &str) -> YtmTrack {
        YtmTrack {
            id: video_id.to_string(),
            video_id: video_id.to_string(),
            title: title.to_string(),
            artist: artist.to_string(),
            album: String::new(),
            duration_sec: 200,
            thumbnail_url: None,
            playlist_name: "Mix automático".to_string(),
            artist_browse_id: None,
            album_browse_id: None,
            set_video_id: None,
        }
    }

    #[test]
    fn curated_mix_starts_with_popular_same_artist_then_varies_by_year_and_genre() {
        let entries = vec![
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "seedBB",
                    "Ojitos Lindos",
                    "Bad Bunny",
                    "UC_BB",
                    2022,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "wide2012",
                    "Dutty Love",
                    "Don Omar",
                    "UC_DO",
                    2012,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "close2021",
                    "Todo de Ti",
                    "Rauw Alejandro",
                    "UC_RA",
                    2021,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "wide2016",
                    "To My Love",
                    "Bomba Estéreo",
                    "UC_BE",
                    2016,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "close2022",
                    "Quevedo: Bzrp 52",
                    "Bizarrap y Quevedo",
                    "UC_BZ",
                    2022,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "close2023",
                    "LALA",
                    "Myke Towers",
                    "UC_MT",
                    2023,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "wide2019",
                    "Me Rehúso",
                    "Danny Ocean",
                    "UC_DAN",
                    2019,
                    "MUSIC_VIDEO_TYPE_ATV"
                )
            }),
            json!({
                "playlistPanelVideoRenderer": make_panel_renderer_with_year(
                    "obscureOMV",
                    "Siesta Freestyle",
                    "Lewis OfMan",
                    "UC_LO",
                    2022,
                    "MUSIC_VIDEO_TYPE_OMV"
                )
            }),
        ];

        let top_songs = vec![
            make_top_song("seedBB", "Ojitos Lindos", "Bad Bunny"),
            make_top_song("top1", "DÁKITI", "Bad Bunny"),
            make_top_song("top2", "BAILE INoLVIDABLE", "Bad Bunny"),
            make_top_song("top3", "DtMF", "Bad Bunny"),
        ];

        let same_album = vec![
            make_top_song("alb1", "Efecto", "Bad Bunny"),
            make_top_song("alb2", "Tití Me Preguntó", "Bad Bunny"),
        ];

        let parsed = parse_radio_panel_details(&entries, "seedBB");
        let mix = build_curated_radio_mix(parsed, top_songs, same_album);

        // First 5 tracks should all come from the same artist's top hits + same album
        assert_eq!(mix[0].video_id, "top1");
        assert_eq!(mix[1].video_id, "top2");
        assert_eq!(mix[2].video_id, "alb1");
        assert_eq!(mix[3].video_id, "top3");
        assert_eq!(mix[4].video_id, "alb2");
        assert!(!mix.iter().any(|t| t.video_id == "seedBB"));
        // Obscure non-ATV track should not be included when curated pool already >= 8
        assert!(!mix.iter().any(|t| t.video_id == "obscureOMV"));

        let mut seen_titles = HashSet::new();
        for t in &mix {
            assert!(seen_titles.insert(normalize_title_key(&t.title)));
        }
    }

    #[test]
    fn detects_corrupted_freeze_and_burst_lrc() {
        let broken_lrc = "\
[00:11.14] Linea uno
[00:14.20] Linea dos
[00:18.50] Linea tres
[00:22.10] Linea cuatro
[01:06.27] Ultima antes del corte
[02:26.28] Despues del salto de 80s
[02:26.55] Muy rapido uno
[02:26.82] Muy rapido dos
[02:27.10] Muy rapido tres
[02:27.35] Muy rapido cuatro
[02:27.60] Muy rapido cinco";
        let broken_lines = parse_lrc(broken_lrc);
        assert!(analyze_lrc_quality(&broken_lines).is_corrupted);

        let clean_lrc = "\
[00:10.00] Linea uno
[00:14.20] Linea dos
[00:18.40] Linea tres
[00:22.10] Linea cuatro
[00:26.80] Linea cinco
[00:31.00] Linea seis
[00:35.50] Linea siete
[00:39.90] Linea ocho
[00:44.10] Linea nueve";
        let clean_lines = parse_lrc(clean_lrc);
        assert!(!analyze_lrc_quality(&clean_lines).is_corrupted);
    }

    #[test]
    fn parse_lrc_strips_inline_word_timestamps_and_applies_offset() {
        let raw = "[offset:500]\n[00:10.00] <00:10.10> Hola <00:10.50> mundo";
        let lines = parse_lrc(raw);
        assert_eq!(lines.len(), 1);
        assert!((lines[0].time_sec - 10.5).abs() < 1e-6);
        assert_eq!(lines[0].text, "Hola mundo");
    }

    #[test]
    fn parses_home_carousel_shelves_and_continuation_token() {
        let page1 = json!({
            "contents": {
                "singleColumnBrowseResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [
                                        {
                                            "musicCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "Volver a escuchar" }] }
                                                    }
                                                },
                                                "contents": [
                                                    {
                                                        "musicTwoRowItemRenderer": {
                                                            "title": { "runs": [{ "text": "Mi Supermix" }] },
                                                            "subtitle": { "runs": [{ "text": "Daddy Yankee, Bad Bunny" }] },
                                                            "navigationEndpoint": {
                                                                "browseEndpoint": {
                                                                    "browseId": "RDTMAK5uy_mix1",
                                                                    "browseEndpointContextSupportedConfigs": {
                                                                        "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_PLAYLIST" }
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    },
                                                    {
                                                        "musicTwoRowItemRenderer": {
                                                            "title": { "runs": [{ "text": "EoO" }] },
                                                            "subtitle": { "runs": [{ "text": "Canción • Bad Bunny" }] },
                                                            "navigationEndpoint": {
                                                                "watchEndpoint": { "videoId": "eoo123" }
                                                            }
                                                        }
                                                    }
                                                ]
                                            }
                                        },
                                        {
                                            "musicCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "Mixes de canciones" }] }
                                                    }
                                                },
                                                "contents": [
                                                    {
                                                        "musicResponsiveListItemRenderer": {
                                                            "playlistItemData": { "videoId": "vidA" },
                                                            "flexColumns": [
                                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "La Difícil" }] } } },
                                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Bad Bunny • 3:00" }] } } }
                                                            ]
                                                        }
                                                    },
                                                    {
                                                        "musicResponsiveListItemRenderer": {
                                                            "playlistItemData": { "videoId": "vidB" },
                                                            "flexColumns": [
                                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Starboy" }] } } },
                                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "The Weeknd • 3:50" }] } } }
                                                            ]
                                                        }
                                                    }
                                                ]
                                            }
                                        }
                                    ],
                                    "continuations": [{
                                        "nextContinuationData": { "continuation": "CONT_TOKEN_ABC" }
                                    }]
                                }
                            }
                        }
                    }]
                }
            }
        });

        assert_eq!(
            extract_continuation_token(&page1).as_deref(),
            Some("CONT_TOKEN_ABC")
        );

        let shelves = parse_home_shelves(&[page1]);
        assert_eq!(shelves.len(), 2);
        assert_eq!(shelves[0].title, "Volver a escuchar");
        assert_eq!(shelves[0].layout, "cards");
        assert_eq!(shelves[0].items.len(), 2);
        assert_eq!(shelves[0].items[0].kind, "card");
        assert_eq!(shelves[0].items[1].kind, "track");
        assert_eq!(shelves[1].title, "Mixes de canciones");
        assert_eq!(shelves[1].layout, "tracks");
        assert_eq!(shelves[1].items.len(), 2);
    }

    #[test]
    fn prioritizes_personal_mixes_and_filters_generic_new_from_promos() {
        let mk_card_shelf = |title: &str, items: Vec<Value>| {
            json!({
                "musicCarouselShelfRenderer": {
                    "header": {
                        "musicCarouselShelfBasicHeaderRenderer": {
                            "title": { "runs": [{ "text": title }] }
                        }
                    },
                    "contents": items
                }
            })
        };
        let card = |title: &str, bid: &str| {
            json!({
                "musicTwoRowItemRenderer": {
                    "title": { "runs": [{ "text": title }] },
                    "subtitle": { "runs": [{ "text": "YouTube Music" }] },
                    "navigationEndpoint": {
                        "browseEndpoint": {
                            "browseId": bid,
                            "browseEndpointContextSupportedConfigs": {
                                "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_PLAYLIST" }
                            }
                        }
                    }
                }
            })
        };

        let page = json!({
            "contents": {
                "singleColumnBrowseResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [
                                        mk_card_shelf("Lo Nuevo de Maluma y Grupo Niche", vec![
                                            card("Tema 1", "MPREb_promo1"),
                                            card("Tema 2", "MPREb_promo2")
                                        ]),
                                        mk_card_shelf("Nuevos lanzamientos", vec![
                                            card("Album A", "MPREb_rel1"),
                                            card("Album B", "MPREb_rel2")
                                        ]),
                                        mk_card_shelf("Tendencias", vec![
                                            card("Hit 1", "VL_trend1"),
                                            card("Hit 2", "VL_trend2")
                                        ]),
                                        mk_card_shelf("Mixes para ti", vec![
                                            card("Mi Supermix", "RDTMAK_super"),
                                            card("Mi Mix 1", "RDTMAK_mix1")
                                        ])
                                    ]
                                }
                            }
                        }
                    }]
                }
            }
        });

        let shelves = parse_home_shelves(&[page]);
        let titles: Vec<&str> = shelves.iter().map(|s| s.title.as_str()).collect();
        assert!(!titles.iter().any(|t| t.contains("Maluma")));
        assert_eq!(titles, vec!["Mixes para ti", "Nuevos lanzamientos", "Tendencias"]);
        assert!(has_personal_mixes_shelf(&[]) == false);
    }

    #[test]
    fn parses_ytm_search_card_subtracks_and_item_sections() {
        let search_json = json!({
            "contents": {
                "tabbedSearchResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [
                                        {
                                            "musicCardShelfRenderer": {
                                                "title": { "runs": [{ "text": "Daft Punk" }] },
                                                "subtitle": { "runs": [{ "text": "Artista • 74,8 M usuarios mensuales" }] },
                                                "onTap": {
                                                    "browseEndpoint": {
                                                        "browseId": "UC_DP",
                                                        "browseEndpointContextSupportedConfigs": {
                                                            "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                                                        }
                                                    }
                                                },
                                                "contents": [
                                                    {
                                                        "musicResponsiveListItemRenderer": {
                                                            "playlistItemData": { "videoId": "dpSub1" },
                                                            "flexColumns": [
                                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "One More Time" }] } } },
                                                                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Canción • 5:20" }] } } }
                                                            ]
                                                        }
                                                    }
                                                ]
                                            }
                                        },
                                        {
                                            "itemSectionRenderer": {
                                                "contents": [{
                                                    "musicResponsiveListItemRenderer": {
                                                        "navigationEndpoint": {
                                                            "browseEndpoint": {
                                                                "browseId": "MPREb_RAM",
                                                                "browseEndpointContextSupportedConfigs": {
                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ALBUM" }
                                                                }
                                                            }
                                                        },
                                                        "flexColumns": [
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Random Access Memories" }] } } },
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Álbum • Daft Punk • 2013" }] } } }
                                                        ]
                                                    }
                                                }]
                                            }
                                        },
                                        {
                                            "itemSectionRenderer": {
                                                "contents": [{
                                                    "musicResponsiveListItemRenderer": {
                                                        "navigationEndpoint": {
                                                            "browseEndpoint": {
                                                                "browseId": "VLRD_DP",
                                                                "browseEndpointContextSupportedConfigs": {
                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_PLAYLIST" }
                                                                }
                                                            }
                                                        },
                                                        "flexColumns": [
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Presenting Daft Punk" }] } } },
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Playlist • YouTube Music" }] } } }
                                                        ]
                                                    }
                                                }]
                                            }
                                        },
                                        {
                                            "itemSectionRenderer": {
                                                "contents": [{
                                                    "musicResponsiveListItemRenderer": {
                                                        "playlistItemData": { "videoId": "dpSong1" },
                                                        "flexColumns": [
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Instant Crush" }] } } },
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Canción • Daft Punk • 5:37" }] } } }
                                                        ]
                                                    }
                                                }]
                                            }
                                        }
                                    ]
                                }
                            }
                        }
                    }]
                }
            }
        });

        let parsed = parse_search_response(&search_json, None);
        let top = parsed.top_result.expect("top_result");
        assert_eq!(top.title, "Daft Punk");
        assert_eq!(top.sub_tracks.len(), 1);
        assert_eq!(top.sub_tracks[0].artist, "Daft Punk");
        assert_eq!(parsed.albums.len(), 1);
        assert_eq!(parsed.playlists.len(), 1);
        assert_eq!(parsed.songs.len(), 1);
        assert_eq!(parsed.more_results.len(), 3);
    }

    #[test]
    fn parses_track_info_from_next_panel() {
        let next_json = json!({
            "contents": {
                "singleColumnMusicWatchNextResultsRenderer": {
                    "tabbedRenderer": {
                        "watchNextTabbedResultsRenderer": {
                            "tabs": [{
                                "tabRenderer": {
                                    "content": {
                                        "musicQueueRenderer": {
                                            "content": {
                                                "playlistPanelRenderer": {
                                                    "contents": [{
                                                        "playlistPanelVideoRenderer": {
                                                            "videoId": "vidUpNoMore",
                                                            "title": { "runs": [{ "text": "UP NO MORE" }] },
                                                            "lengthText": { "runs": [{ "text": "3:34" }] },
                                                            "longBylineText": {
                                                                "runs": [
                                                                    {
                                                                        "text": "TWICE",
                                                                        "navigationEndpoint": {
                                                                            "browseEndpoint": {
                                                                                "browseId": "UCtwice",
                                                                                "browseEndpointContextSupportedConfigs": {
                                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                                                                                }
                                                                            }
                                                                        }
                                                                    },
                                                                    { "text": " y " },
                                                                    {
                                                                        "text": "Guest Artist",
                                                                        "navigationEndpoint": {
                                                                            "browseEndpoint": {
                                                                                "browseId": "UCguest",
                                                                                "browseEndpointContextSupportedConfigs": {
                                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                                                                                }
                                                                            }
                                                                        }
                                                                    },
                                                                    { "text": " • " },
                                                                    {
                                                                        "text": "Eyes wide open",
                                                                        "navigationEndpoint": {
                                                                            "browseEndpoint": {
                                                                                "browseId": "MPREb_ewo",
                                                                                "browseEndpointContextSupportedConfigs": {
                                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ALBUM" }
                                                                                }
                                                                            }
                                                                        }
                                                                    },
                                                                    { "text": " • " },
                                                                    { "text": "2020" }
                                                                ]
                                                            }
                                                        }
                                                    }]
                                                }
                                            }
                                        }
                                    }
                                }
                            }]
                        }
                    }
                }
            }
        });

        let meta = parse_track_meta_from_next(&next_json, "vidUpNoMore");
        assert_eq!(meta.title.as_deref(), Some("UP NO MORE"));
        assert_eq!(meta.duration_sec, 214);
        assert_eq!(meta.year, Some(2020));
        assert_eq!(meta.album_name.as_deref(), Some("Eyes wide open"));
        assert_eq!(meta.album_browse_id.as_deref(), Some("MPREb_ewo"));
        assert_eq!(meta.artists.len(), 2);
        assert_eq!(meta.artists[0].name, "TWICE");
        assert_eq!(meta.artists[0].browse_id.as_deref(), Some("UCtwice"));
        assert_eq!(meta.artists[1].browse_id.as_deref(), Some("UCguest"));
    }

    #[test]
    fn itunes_matcher_returns_genre_only_on_strict_match() {
        let items = vec![
            json!({
                "trackName": "UP NO MORE",
                "artistName": "TWICE",
                "primaryGenreName": "K-Pop",
                "releaseDate": "2020-10-26T12:00:00Z",
                "collectionName": "Eyes wide open"
            }),
            json!({
                "trackName": "Other Song",
                "artistName": "Another Artist",
                "primaryGenreName": "Rock"
            }),
        ];

        let (genre, year, album) = match_itunes_metadata(&items, "UP NO MORE", "TWICE");
        assert_eq!(genre.as_deref(), Some("K-Pop"));
        assert_eq!(year, Some(2020));
        assert_eq!(album.as_deref(), Some("Eyes wide open"));

        let (no_genre, no_year, no_album) =
            match_itunes_metadata(&items, "UP NO MORE", "Different Band");
        assert!(no_genre.is_none());
        assert!(no_year.is_none());
        assert!(no_album.is_none());
    }

    #[test]
    fn parses_artist_page_hero_songs_shelves_and_years() {
        let artist_json = json!({
            "header": {
                "musicImmersiveHeaderRenderer": {
                    "title": { "runs": [{ "text": "TWICE" }] },
                    "description": { "runs": [{ "text": "Twice es un grupo femenino surcoreano." }] },
                    "monthlyListenerCount": { "runs": [{ "text": "Público mensual: 115 M usuarios" }] },
                    "subscriptionButton": {
                        "subscribeButtonRenderer": {
                            "subscribed": true,
                            "channelId": "UC_twice_channel",
                            "subscriberCountText": { "runs": [{ "text": "19.6 M" }] }
                        }
                    },
                    "thumbnail": {
                        "musicThumbnailRenderer": {
                            "thumbnail": {
                                "thumbnails": [{
                                    "url": "https://lh3.googleusercontent.com/twicebanner=w544-h226-p-l90-rj",
                                    "width": 544
                                }]
                            }
                        }
                    }
                }
            },
            "contents": {
                "singleColumnBrowseResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [
                                        {
                                            "musicShelfRenderer": {
                                                "title": { "runs": [{ "text": "Canciones más populares" }] },
                                                "bottomEndpoint": {
                                                    "browseEndpoint": {
                                                        "browseId": "VLOLAK_twice_top",
                                                        "params": "ggM_top"
                                                    }
                                                },
                                                "contents": [{
                                                    "musicResponsiveListItemRenderer": {
                                                        "playlistItemData": { "videoId": "wil1" },
                                                        "flexColumns": [
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "What is Love?" }] } } },
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "TWICE" }] } } },
                                                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "1373 M reproducciones" }] } } },
                                                            {
                                                                "musicResponsiveListItemFlexColumnRenderer": {
                                                                    "text": {
                                                                        "runs": [{
                                                                            "text": "What is Love?",
                                                                            "navigationEndpoint": {
                                                                                "browseEndpoint": {
                                                                                    "browseId": "MPREb_wil",
                                                                                    "browseEndpointContextSupportedConfigs": {
                                                                                        "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ALBUM" }
                                                                                    }
                                                                                }
                                                                            }
                                                                        }]
                                                                    }
                                                                }
                                                            }
                                                        ]
                                                    }
                                                }]
                                            }
                                        },
                                        {
                                            "musicCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "Álbumes" }] },
                                                        "moreContentButton": {
                                                            "buttonRenderer": {
                                                                "navigationEndpoint": {
                                                                    "browseEndpoint": {
                                                                        "browseId": "MPAD_albums",
                                                                        "params": "alb_p"
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                },
                                                "contents": [{
                                                    "musicTwoRowItemRenderer": {
                                                        "title": { "runs": [{ "text": "THIS IS FOR" }] },
                                                        "subtitle": { "runs": [{ "text": "2025" }] },
                                                        "navigationEndpoint": {
                                                            "browseEndpoint": {
                                                                "browseId": "MPREb_tif",
                                                                "browseEndpointContextSupportedConfigs": {
                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ALBUM" }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }]
                                            }
                                        },
                                        {
                                            "musicCarouselShelfRenderer": {
                                                "header": {
                                                    "musicCarouselShelfBasicHeaderRenderer": {
                                                        "title": { "runs": [{ "text": "A los fans también podría gustarles" }] }
                                                    }
                                                },
                                                "contents": [{
                                                    "musicTwoRowItemRenderer": {
                                                        "title": { "runs": [{ "text": "NMIXX" }] },
                                                        "subtitle": { "runs": [{ "text": "Público mensual: 18.6 M usuarios" }] },
                                                        "navigationEndpoint": {
                                                            "browseEndpoint": {
                                                                "browseId": "UC_nmixx",
                                                                "browseEndpointContextSupportedConfigs": {
                                                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }]
                                            }
                                        }
                                    ]
                                }
                            }
                        }
                    }]
                }
            }
        });

        let page = parse_artist_page(&artist_json, "UC_twice");
        assert_eq!(page.name, "TWICE");
        assert_eq!(page.monthly_listeners.as_deref(), Some("Público mensual: 115 M usuarios"));
        assert_eq!(page.subscribers.as_deref(), Some("19.6 M"));
        assert!(page.subscribed);
        assert_eq!(page.channel_id.as_deref(), Some("UC_twice_channel"));
        assert!(page.banner_url.as_deref().unwrap_or("").contains("w1920-h800-p-l90-rj"));
        assert_eq!(page.top_songs.len(), 1);
        assert_eq!(page.top_songs[0].play_count_text.as_deref(), Some("1373 M reproducciones"));
        assert!(page.top_songs[0].play_count_score > 0);
        assert_eq!(page.top_songs[0].track.album, "What is Love?");
        assert_eq!(page.top_songs[0].track.album_browse_id.as_deref(), Some("MPREb_wil"));
        assert_eq!(page.songs_browse_id.as_deref(), Some("VLOLAK_twice_top"));
        assert_eq!(page.songs_params.as_deref(), Some("ggM_top"));
        assert_eq!(page.shelves.len(), 2);
        assert_eq!(page.shelves[0].kind, "albums");
        assert_eq!(page.shelves[0].more_browse_id.as_deref(), Some("MPAD_albums"));
        assert_eq!(page.shelves[0].items[0].year, Some(2025));
        assert_eq!(page.shelves[1].kind, "artists");
        assert_eq!(page.shelves[1].items[0].category, "artist");
    }

    #[test]
    fn parse_library_artists_page_extracts_subscribed_artists() {
        let val = json!({
            "contents": [
                {
                    "musicResponsiveListItemRenderer": {
                        "navigationEndpoint": {
                            "browseEndpoint": {
                                "browseId": "MPLAUC_artist_1",
                                "browseEndpointContextSupportedConfigs": {
                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                                }
                            }
                        },
                        "flexColumns": [
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "TWICE" }] } } },
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "19.6 M suscriptores" }] } } }
                        ]
                    }
                },
                {
                    "musicResponsiveListItemRenderer": {
                        "navigationEndpoint": {
                            "browseEndpoint": { "browseId": "UC_artist_1" }
                        },
                        "flexColumns": [
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "TWICE" }] } } }
                        ]
                    }
                }
            ]
        });

        let mut seen = HashSet::new();
        let mut out = Vec::new();
        parse_library_artists_page(&val, &mut seen, &mut out);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].browse_id, "UC_artist_1");
        assert_eq!(out[0].category, "artist");
        assert_eq!(out[0].title, "TWICE");
        assert!(!out[0].editable);
    }

    #[test]
    fn finds_related_browse_id_from_next_tabs() {
        let next_json = json!({
            "contents": {
                "singleColumnMusicWatchNextResultsRenderer": {
                    "tabbedRenderer": {
                        "watchNextTabbedResultsRenderer": {
                            "tabs": [
                                { "tabRenderer": { "title": "A continuación" } },
                                {
                                    "tabRenderer": {
                                        "title": "Letra",
                                        "endpoint": { "browseEndpoint": { "browseId": "MPLYt_123" } }
                                    }
                                },
                                {
                                    "tabRenderer": {
                                        "title": "Relacionado",
                                        "endpoint": { "browseEndpoint": { "browseId": "MPTRt_456" } }
                                    }
                                }
                            ]
                        }
                    }
                }
            }
        });

        assert_eq!(find_lyrics_browse_id(&next_json).as_deref(), Some("MPLYt_123"));
        assert_eq!(find_related_browse_id(&next_json).as_deref(), Some("MPTRt_456"));
    }

    #[test]
    fn ranks_related_artists_by_virality_and_excludes_self() {
        let mk = |bid: &str, name: &str, sub: &str| YtmArtistCard {
            id: bid.to_string(),
            browse_id: bid.to_string(),
            title: name.to_string(),
            subtitle: sub.to_string(),
            category: "artist".to_string(),
            thumbnail_url: None,
            year: None,
        };

        let primary = vec![
            mk("UC_twice", "TWICE", "Público mensual: 115 M usuarios"),
            mk("UC_everglow", "EVERGLOW", "2.27 M de suscriptores"),
            mk("UC_nmixx", "NMIXX", "Público mensual: 18.6 M usuarios"),
        ];
        let secondary = vec![
            mk("UC_bp", "BLACKPINK", "Público mensual: 95 M usuarios"),
            mk("UC_aespa", "aespa", "Público mensual: 42 M usuarios"),
        ];
        let radio = vec![(mk("UC_bp", "BLACKPINK", ""), 2)];

        let ranked = rank_related_artists(
            primary,
            secondary,
            radio,
            "UC_twice",
            "TWICE",
            115_000_000,
        );
        let names: Vec<&str> = ranked.iter().map(|c| c.title.as_str()).collect();
        assert_eq!(names, vec!["BLACKPINK", "aespa", "NMIXX", "EVERGLOW"]);
    }

    #[test]
    fn filters_small_related_artists_for_major_artist_and_prefers_official_duplicate() {
        let mk = |bid: &str, name: &str, sub: &str| YtmArtistCard {
            id: bid.to_string(),
            browse_id: bid.to_string(),
            title: name.to_string(),
            subtitle: sub.to_string(),
            category: "artist".to_string(),
            thumbnail_url: None,
            year: None,
        };

        let primary = vec![
            mk("UC_arc_fake", "Arcángel", "3,62 K suscriptores"),
            mk("UC_luian", "DJ Luian", "661 K suscriptores"),
            mk("UC_verdad", "La Verdad", "994 suscriptores"),
            mk("UC_jhayco", "Jhayco", "30,5 M usuarios mensuales"),
            mk("UC_ozuna", "Ozuna", "38,4 M de suscriptores"),
            mk("UC_tainy", "Tainy", "23,2 M usuarios mensuales"),
            mk("UC_mora", "Mora", "3,37 M usuarios mensuales"),
        ];
        let secondary = vec![
            mk("UC_rauw", "Rauw Alejandro", "15,5 M de suscriptores"),
            mk("UC_arc_official", "Arcangel", "46,4 M usuarios mensuales"),
            mk("UC_jbalvin", "J Balvin", "35,3 M de suscriptores"),
        ];

        let ranked = rank_related_artists(
            primary,
            secondary,
            Vec::new(),
            "UC_bad_bunny",
            "Bad Bunny",
            90_000_000,
        );
        let names: Vec<&str> = ranked.iter().map(|c| c.title.as_str()).collect();
        assert!(!names.contains(&"DJ Luian"));
        assert!(!names.contains(&"La Verdad"));
        let arc_idx = ranked
            .iter()
            .position(|c| c.browse_id == "UC_arc_official")
            .expect("should keep official Arcangel");
        assert!(ranked.iter().all(|c| c.browse_id != "UC_arc_fake"));
        let ozuna_idx = names.iter().position(|&n| n == "Ozuna").unwrap();
        let jhayco_idx = names.iter().position(|&n| n == "Jhayco").unwrap();
        assert!(ozuna_idx < jhayco_idx);
        assert!(arc_idx < jhayco_idx);
    }

    #[test]
    fn parses_search_continuation_page_and_next_token() {
        let cont_albums = json!({
            "responseContext": { "visitorData": "v_tok_1" },
            "continuationContents": {
                "musicShelfContinuation": {
                    "contents": [
                        {
                            "musicResponsiveListItemRenderer": {
                                "flexColumns": [
                                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Un Verano Sin Ti" }] } } },
                                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Álbum • Bad Bunny • 2022" }] } } }
                                ],
                                "navigationEndpoint": {
                                    "browseEndpoint": {
                                        "browseId": "MPREb_uvst",
                                        "browseEndpointContextSupportedConfigs": {
                                            "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ALBUM" }
                                        }
                                    }
                                }
                            }
                        }
                    ],
                    "continuations": [
                        { "nextContinuationData": { "continuation": "CONT_NEXT_2" } }
                    ]
                }
            }
        });

        let parsed_albums = parse_search_response(&cont_albums, Some("albums"));
        assert_eq!(parsed_albums.albums.len(), 1);
        assert_eq!(parsed_albums.albums[0].browse_id, "MPREb_uvst");
        assert_eq!(parsed_albums.continuation_token.as_deref(), Some("CONT_NEXT_2"));
        assert_eq!(parsed_albums.visitor_data.as_deref(), Some("v_tok_1"));

        let cont_songs = json!({
            "onResponseReceivedActions": [{
                "appendContinuationItemsAction": {
                    "continuationItems": [
                        {
                            "musicResponsiveListItemRenderer": {
                                "playlistItemData": { "videoId": "vid_song_99" },
                                "flexColumns": [
                                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "La Canción" }] } } },
                                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "J Balvin, Bad Bunny • 4:02" }] } } }
                                ]
                            }
                        },
                        {
                            "continuationItemRenderer": {
                                "continuationEndpoint": {
                                    "continuationCommand": { "token": "CONT_CMD_3" }
                                }
                            }
                        }
                    ]
                }
            }]
        });

        let parsed_songs = parse_search_response(&cont_songs, Some("songs"));
        assert_eq!(parsed_songs.songs.len(), 1);
        assert_eq!(parsed_songs.songs[0].video_id, "vid_song_99");
        assert_eq!(parsed_songs.continuation_token.as_deref(), Some("CONT_CMD_3"));
    }

    #[test]
    fn playlist_continuation_ignores_section_suggestions() {
        let playlist_with_suggestions = json!({
            "contents": {
                "twoColumnBrowseResultsRenderer": {
                    "secondaryContents": {
                        "sectionListRenderer": {
                            "contents": [
                                {
                                    "musicPlaylistShelfRenderer": {
                                        "contents": [
                                            {
                                                "continuationItemRenderer": {
                                                    "continuationEndpoint": {
                                                        "continuationCommand": { "token": "PL_TRACKS_PAGE_2" }
                                                    }
                                                }
                                            }
                                        ]
                                    }
                                }
                            ],
                            "continuations": [
                                { "nextContinuationData": { "continuation": "SUGGESTED_SECTION_BAD" } }
                            ]
                        }
                    }
                }
            }
        });

        assert_eq!(
            extract_playlist_tracks_continuation(&playlist_with_suggestions).as_deref(),
            Some("PL_TRACKS_PAGE_2")
        );

        let section_only = json!({
            "sectionListRenderer": {
                "continuations": [
                    { "nextContinuationData": { "continuation": "SUGGESTED_SECTION_BAD" } }
                ]
            }
        });
        assert_eq!(extract_playlist_tracks_continuation(&section_only), None);
    }

    #[test]
    fn backfills_missing_durations_in_artist_top_and_radio_mix() {
        let mut top = vec![
            YtmTrack {
                id: "vid_dtmf".to_string(),
                video_id: "vid_dtmf".to_string(),
                title: "DtMF".to_string(),
                artist: "Bad Bunny".to_string(),
                album: String::new(),
                duration_sec: 0,
                thumbnail_url: None,
                playlist_name: "Mix".to_string(),
                artist_browse_id: None,
                album_browse_id: None,
                set_video_id: None,
            },
            YtmTrack {
                id: "vid_baile_alt".to_string(),
                video_id: "vid_baile_alt".to_string(),
                title: "BAILE INoLVIDABLE".to_string(),
                artist: "Bad Bunny".to_string(),
                album: String::new(),
                duration_sec: 0,
                thumbnail_url: None,
                playlist_name: "Mix".to_string(),
                artist_browse_id: None,
                album_browse_id: None,
                set_video_id: None,
            },
        ];

        let catalog = vec![
            YtmTrack {
                id: "vid_dtmf".to_string(),
                video_id: "vid_dtmf".to_string(),
                title: "DtMF".to_string(),
                artist: "Bad Bunny".to_string(),
                album: "DeBÍ TiRAR MáS FOToS".to_string(),
                duration_sec: 237,
                thumbnail_url: Some("https://img/dtmf.jpg".to_string()),
                playlist_name: "Mix".to_string(),
                artist_browse_id: None,
                album_browse_id: None,
                set_video_id: None,
            },
            YtmTrack {
                id: "vid_baile_official".to_string(),
                video_id: "vid_baile_official".to_string(),
                title: "BAILE INoLVIDABLE (Video Oficial)".to_string(),
                artist: "Bad Bunny".to_string(),
                album: "DeBÍ TiRAR MáS FOToS".to_string(),
                duration_sec: 367,
                thumbnail_url: Some("https://img/baile.jpg".to_string()),
                playlist_name: "Mix".to_string(),
                artist_browse_id: None,
                album_browse_id: None,
                set_video_id: None,
            },
        ];

        backfill_track_durations(&mut top, &catalog);
        assert_eq!(top[0].duration_sec, 237);
        assert_eq!(top[0].album, "DeBÍ TiRAR MáS FOToS");
        assert_eq!(top[1].duration_sec, 367);
    }

    #[test]
    fn strip_vl_prefix_and_validate_editable_playlist() {
        assert_eq!(strip_vl_prefix("VLPLabc123"), "PLabc123");
        assert_eq!(strip_vl_prefix("PLabc123"), "PLabc123");
        assert_eq!(strip_vl_prefix("  VLPLxyz  "), "PLxyz");
        assert!(validate_editable_playlist_id("VLLM").is_err());
        assert!(validate_editable_playlist_id("VLSE").is_err());
        assert!(validate_editable_playlist_id("   ").is_err());
        assert_eq!(validate_editable_playlist_id("VLPLabc123").unwrap(), "PLabc123");
    }

    #[test]
    fn parse_two_row_card_marks_owned_playlists_editable() {
        let owned = json!({
            "title": { "runs": [{ "text": "Mi Mix" }] },
            "subtitle": { "runs": [{ "text": "Playlist · 5 temas" }] },
            "navigationEndpoint": {
                "browseEndpoint": {
                    "browseId": "VLPLowned123",
                    "browseEndpointContextSupportedConfigs": {
                        "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_PLAYLIST" }
                    }
                }
            },
            "menu": {
                "menuRenderer": {
                    "items": [{
                        "menuNavigationItemRenderer": {
                            "navigationEndpoint": {
                                "confirmDialogEndpoint": {
                                    "content": {
                                        "confirmDialogRenderer": {
                                            "confirmButton": {
                                                "buttonRenderer": {
                                                    "command": {
                                                        "deletePlaylistEndpoint": { "playlistId": "PLowned123" }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }]
                }
            }
        });
        let card = parse_two_row_card(&owned, "playlist").unwrap();
        assert!(card.editable);

        let third_party = json!({
            "title": { "runs": [{ "text": "Top Global" }] },
            "subtitle": { "runs": [{ "text": "Playlist · YouTube Music" }] },
            "navigationEndpoint": {
                "browseEndpoint": {
                    "browseId": "VLPLother456",
                    "browseEndpointContextSupportedConfigs": {
                        "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_PLAYLIST" }
                    }
                }
            },
            "menu": { "menuRenderer": { "items": [] } }
        });
        let other = parse_two_row_card(&third_party, "playlist").unwrap();
        assert!(!other.editable);
    }

    #[test]
    fn parse_list_item_track_extracts_set_video_id() {
        let from_item_data = json!({
            "playlistItemData": {
                "videoId": "vid1",
                "playlistSetVideoId": "SET123"
            },
            "flexColumns": [
                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Song 1" }] } } },
                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Artist 1" }] } } }
            ]
        });
        let track = parse_list_item_track(&from_item_data, "Mi Playlist").unwrap();
        assert_eq!(track.set_video_id.as_deref(), Some("SET123"));

        let from_menu = json!({
            "playlistItemData": { "videoId": "vid2" },
            "flexColumns": [
                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Song 2" }] } } },
                { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Artist 2" }] } } }
            ],
            "menu": {
                "menuRenderer": {
                    "items": [{
                        "menuServiceItemRenderer": {
                            "serviceEndpoint": {
                                "playlistEditEndpoint": {
                                    "actions": [{
                                        "action": "ACTION_REMOVE_VIDEO",
                                        "removedVideoId": "vid2",
                                        "setVideoId": "MENUSETP456"
                                    }]
                                }
                            }
                        }
                    }]
                }
            }
        });
        let track2 = parse_list_item_track(&from_menu, "Mi Playlist").unwrap();
        assert_eq!(track2.set_video_id.as_deref(), Some("MENUSETP456"));
    }

    #[test]
    fn parse_history_sections_groups_tracks_by_date_and_deduplicates_within_section() {
        let make_item = |vid: &str, title: &str| {
            json!({
                "musicResponsiveListItemRenderer": {
                    "playlistItemData": { "videoId": vid },
                    "flexColumns": [
                        { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": title }] } } },
                        { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Artist" }] } } }
                    ]
                }
            })
        };
        let page = json!({
            "contents": {
                "singleColumnBrowseResultsRenderer": {
                    "tabs": [{
                        "tabRenderer": {
                            "content": {
                                "sectionListRenderer": {
                                    "contents": [
                                        {
                                            "musicShelfRenderer": {
                                                "title": { "runs": [{ "text": "Hoy" }] },
                                                "contents": [
                                                    make_item("vid1", "Song 1"),
                                                    make_item("vid1", "Song 1"),
                                                    make_item("vid2", "Song 2")
                                                ]
                                            }
                                        },
                                        {
                                            "musicShelfRenderer": {
                                                "title": { "runs": [{ "text": "Ayer" }] },
                                                "contents": [
                                                    make_item("vid1", "Song 1")
                                                ]
                                            }
                                        }
                                    ]
                                }
                            }
                        }
                    }]
                }
            }
        });

        let sections = parse_history_sections(&[page]);
        assert_eq!(sections.len(), 2);
        assert_eq!(sections[0].title, "Hoy");
        assert_eq!(sections[0].tracks.len(), 2);
        assert_eq!(sections[1].title, "Ayer");
        assert_eq!(sections[1].tracks.len(), 1);
        assert_eq!(sections[1].tracks[0].video_id, "vid1");
    }

    #[test]
    fn build_tracking_url_and_generate_cpn_format() {
        let cpn = generate_cpn();
        assert_eq!(cpn.len(), 16);
        assert!(cpn
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));

        let with_query = build_tracking_url(
            "https://s.youtube.com/api/stats/playback?ns=yt&docid=abc",
            "CPN123",
            "",
        );
        assert!(with_query.starts_with("https://music.youtube.com/api/stats/playback?ns=yt&docid=abc&ver=2&c=WEB_REMIX&cver="));
        assert!(with_query.contains("&cpn=CPN123"));

        let watchtime = build_tracking_url(
            "http://s.youtube.com/api/stats/watchtime",
            "CPN456",
            "&st=0&et=5&cmt=5&final=1",
        );
        assert!(watchtime.starts_with("https://music.youtube.com/api/stats/watchtime?ver=2&c=WEB_REMIX&cver="));
        assert!(watchtime.ends_with("&cpn=CPN456&st=0&et=5&cmt=5&final=1"));
    }

    #[test]
    fn rank_playlist_recommendations_prioritizes_cooccurring_and_playlist_artists() {
        let mk = |vid: &str, title: &str, artist: &str, dur: u64| YtmTrack {
            id: vid.to_string(),
            video_id: vid.to_string(),
            title: title.to_string(),
            artist: artist.to_string(),
            album: String::new(),
            duration_sec: dur,
            thumbnail_url: None,
            playlist_name: "Recomendado".to_string(),
            artist_browse_id: None,
            album_browse_id: None,
            set_video_id: None,
        };

        let sources = vec![
            (
                true,
                vec![
                    (mk("vid_co", "Shared Hit", "Artist A", 200), true, false),
                    (mk("vid_ugc", "Random Cover", "Unknown", 200), false, true),
                    (mk("vid_a1", "Song A1", "Artist A", 200), true, false),
                    (mk("vid_a2", "Song A2", "Artist A", 200), true, false),
                    (mk("vid_a3", "Song A3", "Artist A", 200), true, false),
                    (mk("vid_b", "Song B", "Artist B", 210), true, false),
                ],
            ),
            (
                false,
                vec![
                    (mk("vid_co", "Shared Hit", "Artist A", 200), true, false),
                    (mk("vid_c", "Song C", "Artist C", 195), true, false),
                    (mk("vid_d", "Song D", "Artist D", 205), true, false),
                    (mk("vid_dup_title", "Excluded Song (Video)", "Artist D", 200), true, false),
                    (mk("vid_long", "1 Hour Mix", "Artist C", 3600), false, false),
                ],
            ),
        ];

        let artist_keys: HashSet<String> = ["artist a".to_string()].into_iter().collect();
        let excluded: HashSet<String> = HashSet::new();
        let excluded_titles: HashSet<String> =
            ["excluded song".to_string()].into_iter().collect();

        let ranked =
            rank_playlist_recommendations(sources, &artist_keys, &excluded, &excluded_titles, 5);
        assert_eq!(ranked[0].video_id, "vid_co");
        assert!(ranked.iter().take(4).any(|t| t.video_id == "vid_b"));
        assert!(ranked.iter().any(|t| t.video_id == "vid_c"));
        assert!(ranked.iter().filter(|t| t.artist == "Artist A").count() <= 2);
        assert!(ranked.iter().all(|t| t.video_id != "vid_ugc"));
        assert!(ranked.iter().all(|t| t.video_id != "vid_dup_title"));
    }

    #[test]
    fn extract_scored_panel_entries_picks_atv_counterpart_and_skips_omv_only() {
        let mk_r = |vid: &str, title: &str, mv_type: &str| {
            json!({
                "playlistPanelVideoRenderer": {
                    "videoId": vid,
                    "title": { "runs": [{ "text": title }] },
                    "shortBylineText": { "runs": [{ "text": "Myke Towers" }] },
                    "navigationEndpoint": {
                        "watchEndpoint": {
                            "watchEndpointMusicSupportedConfigs": {
                                "watchEndpointMusicConfig": { "musicVideoType": mv_type }
                            }
                        }
                    }
                }
            })
        };

        let val = json!({
            "contents": {
                "playlistPanelRenderer": {
                    "contents": [
                        {
                            "playlistPanelVideoWrapperRenderer": {
                                "primaryRenderer": mk_r("omv_1", "Si Se Da (Remix)", "MUSIC_VIDEO_TYPE_OMV"),
                                "counterpart": [{
                                    "counterpartRenderer": mk_r("atv_1", "Si Se Da (Remix)", "MUSIC_VIDEO_TYPE_ATV")
                                }]
                            }
                        },
                        {
                            "playlistPanelVideoWrapperRenderer": {
                                "primaryRenderer": mk_r("omv_in_pl", "Ya En Playlist", "MUSIC_VIDEO_TYPE_OMV"),
                                "counterpart": [{
                                    "counterpartRenderer": mk_r("atv_in_pl", "Ya En Playlist", "MUSIC_VIDEO_TYPE_ATV")
                                }]
                            }
                        },
                        mk_r("omv_only", "Solo Video", "MUSIC_VIDEO_TYPE_OMV"),
                        mk_r("atv_direct", "Audio Directo", "MUSIC_VIDEO_TYPE_ATV")
                    ]
                }
            }
        });

        let excluded: HashSet<String> = ["omv_in_pl".to_string()].into_iter().collect();
        let entries = extract_scored_panel_entries(&val, "Recomendado", &excluded);
        let vids: Vec<&str> = entries.iter().map(|(t, _, _)| t.video_id.as_str()).collect();
        assert_eq!(vids, vec!["atv_1", "atv_direct"]);
    }
}
