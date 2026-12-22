use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::webview::{Cookie, WebviewWindow, WebviewWindowBuilder};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl};

const LOGIN_WINDOW_LABEL: &str = "ytm-login";
const REFRESH_WINDOW_LABEL: &str = "ytm-refresh";
pub const YTM_ORIGIN: &str = "https://music.youtube.com";
pub const YTM_CLIENT_VERSION: &str = "1.20260101.01.00";
pub const EDGE_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 Edg/134.0.0.0";

static SESSION_IO_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static REFRESH_LOCK: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtmAccount {
    pub connected: bool,
    pub name: String,
    pub email: String,
    pub avatar_url: Option<String>,
}

impl Default for YtmAccount {
    fn default() -> Self {
        Self {
            connected: false,
            name: "Invitado".to_string(),
            email: String::new(),
            avatar_url: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredSession {
    pub cookie_header: String,
    pub sapisid: String,
    pub account: YtmAccount,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionStatusDto {
    pub status: String,
    pub account: YtmAccount,
}

enum SessionCheck {
    Valid(YtmAccount),
    Stale,
    NetworkError,
}

fn session_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo ubicar la carpeta de datos: {e}"))?;
    fs::create_dir_all(&dir)
        .map_err(|e| format!("No se pudo crear la carpeta de datos: {e}"))?;
    Ok(dir)
}

fn session_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(session_dir(app)?.join("ytm_session.json"))
}

fn cookies_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(session_dir(app)?.join("cookies.txt"))
}

pub fn load_session(app: &AppHandle) -> Option<StoredSession> {
    let _guard = SESSION_IO_LOCK.get_or_init(|| Mutex::new(())).lock().ok();
    let path = session_file(app).ok()?;
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str::<StoredSession>(&raw).ok()
}

fn write_session_file(app: &AppHandle, session: &StoredSession) {
    let _guard = SESSION_IO_LOCK.get_or_init(|| Mutex::new(())).lock().ok();
    if let Ok(s_path) = session_file(app) {
        if let Ok(json_str) = serde_json::to_string_pretty(session) {
            if let Err(err) = fs::write(s_path, json_str) {
                eprintln!("[Soniq auth] Error guardando sesión: {err}");
            }
        }
    }
}

fn save_cookies_as_session(
    app: &AppHandle,
    cookies: &[Cookie<'static>],
    cookie_header: String,
    sapisid: String,
    account: &YtmAccount,
) {
    if let Ok(c_path) = cookies_file(app) {
        if let Err(err) = write_netscape_cookies(&c_path, cookies) {
            eprintln!("[Soniq auth] {err}");
        }
    }
    let session = StoredSession {
        cookie_header,
        sapisid,
        account: account.clone(),
    };
    write_session_file(app, &session);
}

fn merge_cookie_header(
    existing_header: &str,
    set_cookie_headers: &[String],
) -> Option<(String, Option<String>)> {
    if set_cookie_headers.is_empty() {
        return None;
    }

    let mut pairs: Vec<(String, String)> = Vec::new();
    let mut index_by_name: HashMap<String, usize> = HashMap::new();

    for segment in existing_header.split(';') {
        let trimmed = segment.trim();
        let Some((name, val)) = trimmed.split_once('=') else {
            continue;
        };
        let clean_name = name.trim();
        if clean_name.is_empty() {
            continue;
        }
        let clean_val = val.trim().to_string();
        if let Some(&idx) = index_by_name.get(clean_name) {
            pairs[idx].1 = clean_val;
        } else {
            index_by_name.insert(clean_name.to_string(), pairs.len());
            pairs.push((clean_name.to_string(), clean_val));
        }
    }

    let mut changed = false;
    let mut new_sapisid: Option<String> = None;

    for raw in set_cookie_headers {
        let mut parts = raw.split(';');
        let Some(first) = parts.next() else {
            continue;
        };
        let Some((name, val)) = first.trim().split_once('=') else {
            continue;
        };
        let clean_name = name.trim();
        let clean_val = val.trim();
        if clean_name.is_empty()
            || clean_val.is_empty()
            || clean_val.eq_ignore_ascii_case("EXPIRED")
            || clean_val.eq_ignore_ascii_case("deleted")
        {
            continue;
        }

        let is_delete = parts.any(|attr| {
            let lower = attr.trim().to_ascii_lowercase();
            lower == "max-age=0" || lower.starts_with("max-age=-")
        });
        if is_delete {
            continue;
        }

        if let Some(&idx) = index_by_name.get(clean_name) {
            if pairs[idx].1 != clean_val {
                pairs[idx].1 = clean_val.to_string();
                changed = true;
            }
        } else {
            index_by_name.insert(clean_name.to_string(), pairs.len());
            pairs.push((clean_name.to_string(), clean_val.to_string()));
            changed = true;
        }

        if matches!(
            clean_name,
            "SAPISID" | "__Secure-3PAPISID" | "__Secure-1PAPISID"
        ) {
            new_sapisid = Some(clean_val.to_string());
        }
    }

    if !changed {
        return None;
    }

    let merged = pairs
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; ");
    Some((merged, new_sapisid))
}

pub fn update_session_cookies(app: &AppHandle, set_cookie_headers: &[String]) {
    if set_cookie_headers.is_empty() {
        return;
    }
    let _guard = SESSION_IO_LOCK.get_or_init(|| Mutex::new(())).lock().ok();
    let Ok(s_path) = session_file(app) else {
        return;
    };
    let Ok(raw) = fs::read_to_string(&s_path) else {
        return;
    };
    let Ok(mut session) = serde_json::from_str::<StoredSession>(&raw) else {
        return;
    };
    let Some((merged, next_sapisid)) = merge_cookie_header(&session.cookie_header, set_cookie_headers)
    else {
        return;
    };

    session.cookie_header = merged;
    if let Some(sap) = next_sapisid {
        session.sapisid = sap;
    }
    if let Ok(json_str) = serde_json::to_string_pretty(&session) {
        let _ = fs::write(s_path, json_str);
    }
}

pub fn cookies_path(app: &AppHandle) -> Option<PathBuf> {
    let path = cookies_file(app).ok()?;
    let meta = fs::metadata(&path).ok()?;
    if meta.len() > 0 {
        Some(path)
    } else {
        None
    }
}

pub fn generate_sapisidhash(sapisid: &str) -> String {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let input = format!("{ts} {sapisid} {YTM_ORIGIN}");
    let mut hasher = Sha1::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    format!("SAPISIDHASH {ts}_{hex}")
}

fn write_netscape_cookies(path: &Path, cookies: &[Cookie<'static>]) -> Result<(), String> {
    let mut lines = String::from("# Netscape HTTP Cookie File\n");
    for cookie in cookies {
        let domain = cookie.domain().unwrap_or(".youtube.com");
        let include_subdomains = if domain.starts_with('.') { "TRUE" } else { "FALSE" };
        let path_str = cookie.path().unwrap_or("/");
        let secure = if cookie.secure().unwrap_or(true) { "TRUE" } else { "FALSE" };
        let expiry = if cookie.expires().is_some() { 2147483647 } else { 0 };
        lines.push_str(&format!(
            "{domain}\t{include_subdomains}\t{path_str}\t{secure}\t{expiry}\t{}\t{}\n",
            cookie.name(),
            cookie.value()
        ));
    }
    fs::write(path, lines).map_err(|e| format!("No se pudieron guardar las cookies: {e}"))
}

fn extract_text(val: &Value) -> Option<String> {
    if let Some(simple) = val.get("simpleText").and_then(|v| v.as_str()) {
        let trimmed = simple.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    if let Some(runs) = val.get("runs").and_then(|v| v.as_array()) {
        let combined: String = runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
            .collect();
        let trimmed = combined.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    None
}

fn find_header_renderer(val: &Value) -> Option<&Value> {
    match val {
        Value::Object(map) => {
            if let Some(header) = map.get("activeAccountHeaderRenderer") {
                return Some(header);
            }
            for child in map.values() {
                if let Some(found) = find_header_renderer(child) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => {
            for child in arr {
                if let Some(found) = find_header_renderer(child) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

async fn check_session_status(cookie_header: &str, sapisid: &str) -> SessionCheck {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(_) => return SessionCheck::NetworkError,
    };

    let auth_header = generate_sapisidhash(sapisid);
    let body = json!({
        "context": {
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": YTM_CLIENT_VERSION,
                "hl": "es"
            }
        }
    });

    let resp = client
        .post("https://music.youtube.com/youtubei/v1/account/account_menu?prettyPrint=false")
        .header("Cookie", cookie_header)
        .header("Authorization", auth_header)
        .header("Origin", YTM_ORIGIN)
        .header("Referer", format!("{YTM_ORIGIN}/"))
        .header("X-Origin", YTM_ORIGIN)
        .header("X-Goog-AuthUser", "0")
        .header("X-Youtube-Client-Name", "67")
        .header("X-Youtube-Client-Version", YTM_CLIENT_VERSION)
        .header("User-Agent", EDGE_USER_AGENT)
        .json(&body)
        .send()
        .await;

    let Ok(response) = resp else {
        return SessionCheck::NetworkError;
    };
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return SessionCheck::Stale;
    }
    if !status.is_success() {
        return SessionCheck::NetworkError;
    }
    let Ok(json_val) = response.json::<Value>().await else {
        return SessionCheck::Stale;
    };

    let Some(header) = find_header_renderer(&json_val) else {
        return SessionCheck::Stale;
    };

    let name = header
        .get("accountName")
        .and_then(extract_text)
        .unwrap_or_else(|| "Cuenta de YouTube Music".to_string());

    let email = header
        .get("email")
        .and_then(extract_text)
        .or_else(|| header.get("channelHandle").and_then(extract_text))
        .unwrap_or_else(|| "Conectado con Google".to_string());

    let avatar_url = header
        .get("accountPhoto")
        .and_then(|p| p.get("thumbnails"))
        .and_then(|t| t.as_array())
        .and_then(|arr| arr.last())
        .and_then(|thumb| thumb.get("url"))
        .and_then(|u| u.as_str())
        .map(|s| s.to_string());

    SessionCheck::Valid(YtmAccount {
        connected: true,
        name,
        email,
        avatar_url,
    })
}

async fn fetch_ytm_account(cookie_header: &str, sapisid: &str) -> YtmAccount {
    match check_session_status(cookie_header, sapisid).await {
        SessionCheck::Valid(account) => account,
        _ => YtmAccount {
            connected: true,
            name: "Cuenta de YouTube Music".to_string(),
            email: "Conectado con Google".to_string(),
            avatar_url: None,
        },
    }
}

fn extract_cookie_header_and_sapisid(cookies: &[Cookie<'static>]) -> Option<(String, String)> {
    let sapisid = cookies
        .iter()
        .find(|c| {
            matches!(
                c.name(),
                "SAPISID" | "__Secure-3PAPISID" | "__Secure-1PAPISID"
            )
        })
        .map(|c| c.value().to_string())?;

    let cookie_header = cookies
        .iter()
        .map(|c| format!("{}={}", c.name(), c.value()))
        .collect::<Vec<_>>()
        .join("; ");
    Some((cookie_header, sapisid))
}

async fn refresh_ytm_session_silently(app: &AppHandle) -> SessionCheck {
    let lock = REFRESH_LOCK.get_or_init(|| tokio::sync::Mutex::new(()));
    let _guard = lock.lock().await;

    if let Some(session) = load_session(app) {
        if let SessionCheck::Valid(acc) =
            check_session_status(&session.cookie_header, &session.sapisid).await
        {
            return SessionCheck::Valid(acc);
        }
    }

    if let Some(main_win) = app.get_webview_window("main") {
        let cookies = collect_youtube_cookies(&main_win);
        if let Some((header, sapisid)) = extract_cookie_header_and_sapisid(&cookies) {
            if let SessionCheck::Valid(acc) = check_session_status(&header, &sapisid).await {
                save_cookies_as_session(app, &cookies, header, sapisid, &acc);
                return SessionCheck::Valid(acc);
            }
        }
    }

    if let Some(existing) = app.get_webview_window(REFRESH_WINDOW_LABEL) {
        let _ = existing.close();
        tokio::time::sleep(Duration::from_millis(150)).await;
    }

    let Ok(url) = Url::parse(YTM_ORIGIN) else {
        return SessionCheck::Stale;
    };

    let Ok(refresh_win) = WebviewWindowBuilder::new(
        app,
        REFRESH_WINDOW_LABEL,
        WebviewUrl::External(url),
    )
    .title("Actualizando sesión — Koda")
    .inner_size(420.0, 320.0)
    .decorations(false)
    .skip_taskbar(true)
    .visible(false)
    .focused(false)
    .additional_browser_args(crate::WEBVIEW_ADDITIONAL_BROWSER_ARGS)
    .build()
    else {
        return SessionCheck::Stale;
    };

    let mut result = SessionCheck::Stale;
    let mut login_redirect_hits = 0u8;
    let mut ytm_ready_hits = 0u8;

    for _ in 0..15 {
        tokio::time::sleep(Duration::from_millis(800)).await;

        let Ok(current_url) = refresh_win.url() else {
            continue;
        };
        let host = current_url.host_str().unwrap_or("");
        if host.contains("accounts.google.com") {
            login_redirect_hits = login_redirect_hits.saturating_add(1);
            if login_redirect_hits >= 3 {
                result = SessionCheck::Stale;
                break;
            }
            continue;
        }
        if host != "music.youtube.com" {
            continue;
        }

        ytm_ready_hits = ytm_ready_hits.saturating_add(1);
        if ytm_ready_hits < 2 {
            continue;
        }

        let cookies = collect_youtube_cookies(&refresh_win);
        let Some((header, sapisid)) = extract_cookie_header_and_sapisid(&cookies) else {
            continue;
        };

        match check_session_status(&header, &sapisid).await {
            SessionCheck::Valid(acc) => {
                save_cookies_as_session(app, &cookies, header, sapisid, &acc);
                result = SessionCheck::Valid(acc);
                break;
            }
            SessionCheck::NetworkError => {
                result = SessionCheck::NetworkError;
                break;
            }
            SessionCheck::Stale => {}
        }
    }

    let _ = refresh_win.close();
    result
}

#[tauri::command]
pub async fn ensure_ytm_session(app: AppHandle) -> SessionStatusDto {
    let Some(session) = load_session(&app) else {
        return SessionStatusDto {
            status: "guest".to_string(),
            account: YtmAccount::default(),
        };
    };

    match check_session_status(&session.cookie_header, &session.sapisid).await {
        SessionCheck::Valid(acc) => {
            if session.account.name != acc.name
                || session.account.email != acc.email
                || session.account.avatar_url != acc.avatar_url
            {
                let updated = StoredSession {
                    account: acc.clone(),
                    ..session
                };
                write_session_file(&app, &updated);
            }
            SessionStatusDto {
                status: "valid".to_string(),
                account: acc,
            }
        }
        SessionCheck::NetworkError => SessionStatusDto {
            status: "offline".to_string(),
            account: session.account,
        },
        SessionCheck::Stale => match refresh_ytm_session_silently(&app).await {
            SessionCheck::Valid(acc) => SessionStatusDto {
                status: "refreshed".to_string(),
                account: acc,
            },
            SessionCheck::NetworkError => SessionStatusDto {
                status: "offline".to_string(),
                account: session.account,
            },
            SessionCheck::Stale => SessionStatusDto {
                status: "needs_login".to_string(),
                account: session.account,
            },
        },
    }
}

fn collect_youtube_cookies(window: &WebviewWindow) -> Vec<Cookie<'static>> {
    let mut cookie_map: HashMap<String, Cookie<'static>> = HashMap::new();
    for origin in ["https://www.youtube.com", YTM_ORIGIN] {
        if let Ok(url) = Url::parse(origin) {
            match window.cookies_for_url(url) {
                Ok(list) => {
                    for cookie in list {
                        cookie_map.insert(cookie.name().to_string(), cookie);
                    }
                }
                Err(err) => {
                    eprintln!("[Soniq auth] Error leyendo cookies de {origin}: {err}");
                }
            }
        }
    }

    if cookie_map.is_empty() {
        match window.cookies() {
            Ok(all) => {
                for cookie in all {
                    let domain = cookie.domain().unwrap_or("");
                    if domain.contains("youtube.com") {
                        cookie_map.insert(cookie.name().to_string(), cookie);
                    }
                }
            }
            Err(err) => {
                eprintln!("[Soniq auth] Error leyendo store de cookies: {err}");
            }
        }
    }

    cookie_map.into_values().collect()
}

#[tauri::command]
pub fn get_ytm_account(app: AppHandle) -> YtmAccount {
    load_session(&app).map(|s| s.account).unwrap_or_default()
}

#[tauri::command]
pub async fn open_ytm_login(
    app: AppHandle,
    force_choose_account: Option<bool>,
) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let raw_url = if force_choose_account.unwrap_or(false) {
        "https://accounts.google.com/AccountChooser?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"
    } else {
        "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"
    };

    let login_url = Url::parse(raw_url).map_err(|e| format!("URL inválida: {e}"))?;

    WebviewWindowBuilder::new(&app, LOGIN_WINDOW_LABEL, WebviewUrl::External(login_url))
        .title("Iniciar sesión con Google — Koda")
        .inner_size(520.0, 720.0)
        .center()
        .decorations(true)
        .visible(true)
        .focused(true)
        .additional_browser_args(crate::WEBVIEW_ADDITIONAL_BROWSER_ARGS)
        .build()
        .map_err(|e| {
            let msg = format!("No se pudo abrir la ventana de Google: {e}");
            eprintln!("[Soniq auth] {msg}");
            msg
        })?;

    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_millis(900)).await;

            let Some(login_win) = app_handle.get_webview_window(LOGIN_WINDOW_LABEL) else {
                break;
            };

            let Ok(current_url) = login_win.url() else {
                continue;
            };

            if current_url.host_str() != Some("music.youtube.com") {
                continue;
            }

            let cookies = collect_youtube_cookies(&login_win);
            let Some((cookie_header, sapisid_value)) =
                extract_cookie_header_and_sapisid(&cookies)
            else {
                continue;
            };

            eprintln!("[Soniq auth] Sesión de YouTube Music detectada ({} cookies).", cookies.len());

            let _ = login_win.close();

            let account = fetch_ytm_account(&cookie_header, &sapisid_value).await;
            eprintln!("[Soniq auth] Cuenta obtenida: {}", account.name);

            save_cookies_as_session(&app_handle, &cookies, cookie_header, sapisid_value, &account);
            let _ = app_handle.emit("ytm-auth-changed", account);
            break;
        }
    });

    Ok(())
}

fn should_delete_cookie_on_logout(origin: &str, name: &str) -> bool {
    if origin.contains("youtube.com") {
        return true;
    }

    matches!(
        name,
        "SID"
            | "HSID"
            | "SSID"
            | "APISID"
            | "SAPISID"
            | "SIDCC"
            | "LSID"
            | "OSID"
            | "__Secure-1PSID"
            | "__Secure-3PSID"
            | "__Secure-1PAPISID"
            | "__Secure-3PAPISID"
            | "__Secure-1PSIDCC"
            | "__Secure-3PSIDCC"
            | "__Secure-1PSIDTS"
            | "__Secure-3PSIDTS"
            | "__Host-1PLSID"
            | "__Host-3PLSID"
            | "__Secure-OSID"
            | "LOGIN_INFO"
    )
}

#[tauri::command]
pub async fn logout_ytm(app: AppHandle) -> Result<YtmAccount, String> {
    if let Some(login_win) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        let _ = login_win.close();
    }

    if let Ok(s_path) = session_file(&app) {
        if s_path.exists() {
            let _ = fs::remove_file(s_path);
        }
    }
    if let Ok(c_path) = cookies_file(&app) {
        if c_path.exists() {
            let _ = fs::remove_file(c_path);
        }
    }

    if let Some(main_win) = app.get_webview_window("main") {
        for origin in [
            YTM_ORIGIN,
            "https://www.youtube.com",
            "https://accounts.google.com",
            "https://google.com",
        ] {
            if let Ok(url) = Url::parse(origin) {
                if let Ok(cookies) = main_win.cookies_for_url(url) {
                    for cookie in cookies {
                        if should_delete_cookie_on_logout(origin, cookie.name()) {
                            let _ = main_win.delete_cookie(cookie);
                        }
                    }
                }
            }
        }
    }

    if let Some(artist_cache) = app.try_state::<crate::ytmusic::ArtistPageCache>() {
        artist_cache.0.lock().await.clear();
    }

    let guest = YtmAccount::default();
    let _ = app.emit("ytm-auth-changed", guest.clone());
    Ok(guest)
}

#[cfg(test)]
mod tests {
    use super::{merge_cookie_header, should_delete_cookie_on_logout};

    #[test]
    fn logout_preserves_google_2fa_trusted_device_cookies() {
        for name in ["SID", "SAPISID", "__Secure-3PSID", "LSID"] {
            assert!(should_delete_cookie_on_logout("https://accounts.google.com", name));
        }

        for origin in ["https://accounts.google.com", "https://google.com"] {
            for trusted in ["SMSV", "NID", "ACCOUNT_CHOOSER", "__Host-GAPS", "GAPS", "AEC"] {
                assert!(
                    !should_delete_cookie_on_logout(origin, trusted),
                    "should preserve {trusted} on {origin}"
                );
            }
        }

        for origin in ["https://music.youtube.com", "https://www.youtube.com"] {
            for name in ["SID", "SAPISID", "SMSV", "VISITOR_INFO1_LIVE"] {
                assert!(should_delete_cookie_on_logout(origin, name));
            }
        }
    }

    #[test]
    fn merge_cookie_header_updates_rotating_cookies_and_skips_unchanged() {
        let initial = "SAPISID=sap1; __Secure-1PSIDTS=old_ts1; SID=sid1";
        let unchanged = vec![
            "__Secure-1PSIDTS=old_ts1; Path=/; Secure".to_string(),
            "SID=deleted; Max-Age=0; Path=/".to_string(),
        ];
        assert!(merge_cookie_header(initial, &unchanged).is_none());

        let updates = vec![
            "__Secure-1PSIDTS=fresh_ts2; Path=/; Secure; HttpOnly".to_string(),
            "__Secure-3PSIDTS=fresh_3p; Path=/; Secure".to_string(),
            "SAPISID=expired; Max-Age=0; Path=/".to_string(),
        ];
        let (merged, next_sap) =
            merge_cookie_header(initial, &updates).expect("should detect updated cookies");
        assert_eq!(next_sap, None);
        assert!(merged.contains("SAPISID=sap1"));
        assert!(merged.contains("__Secure-1PSIDTS=fresh_ts2"));
        assert!(merged.contains("__Secure-3PSIDTS=fresh_3p"));
        assert!(!merged.contains("old_ts1"));
    }
}
