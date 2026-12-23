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

fn default_auth_user() -> String {
    "0".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredSession {
    pub cookie_header: String,
    pub sapisid: String,
    #[serde(default = "default_auth_user")]
    pub auth_user: String,
    pub account: YtmAccount,
}

impl StoredSession {
    pub fn auth_user_str(&self) -> &str {
        let t = self.auth_user.trim();
        if t.is_empty() {
            "0"
        } else {
            t
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthRejectionDto {
    pub code: String,
    pub name: String,
    pub email: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionStatusDto {
    pub status: String,
    pub account: YtmAccount,
}

enum SessionCheck {
    Valid(YtmAccount),
    NotPremium(YtmAccount),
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
    auth_user: String,
    account: &YtmAccount,
) {
    if let Ok(c_path) = cookies_file(app) {
        if let Err(err) = write_netscape_cookies(&c_path, cookies) {
            eprintln!("[Soniq auth] {err}");
        }
    }
    let clean_auth_user = if auth_user.trim().is_empty() {
        "0".to_string()
    } else {
        auth_user.trim().to_string()
    };
    let session = StoredSession {
        cookie_header,
        sapisid,
        auth_user: clean_auth_user,
        account: account.clone(),
    };
    write_session_file(app, &session);
}

fn clear_session_files(app: &AppHandle) {
    let _guard = SESSION_IO_LOCK.get_or_init(|| Mutex::new(())).lock().ok();
    if let Ok(s_path) = session_file(app) {
        if s_path.exists() {
            let _ = fs::remove_file(s_path);
        }
    }
    if let Ok(c_path) = cookies_file(app) {
        if c_path.exists() {
            let _ = fs::remove_file(c_path);
        }
    }
}

fn extract_cookie_value<'a>(cookie_header: &'a str, target_name: &str) -> Option<&'a str> {
    for segment in cookie_header.split(';') {
        let Some((name, val)) = segment.trim().split_once('=') else {
            continue;
        };
        if name.trim() == target_name {
            let clean = val.trim();
            if !clean.is_empty() {
                return Some(clean);
            }
        }
    }
    None
}

fn pick_primary_sapisid_from_pairs<'a>(pairs: &'a [(String, String)]) -> Option<&'a str> {
    for candidate in ["SAPISID", "__Secure-3PAPISID", "__Secure-1PAPISID"] {
        if let Some((_, val)) = pairs.iter().find(|(k, v)| k == candidate && !v.is_empty()) {
            return Some(val.as_str());
        }
    }
    None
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

    let prior_sapisid = pick_primary_sapisid_from_pairs(&pairs).map(|s| s.to_string());
    let mut changed = false;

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
    }

    if !changed {
        return None;
    }

    let next_sapisid = pick_primary_sapisid_from_pairs(&pairs)
        .filter(|next| prior_sapisid.as_deref() != Some(*next))
        .map(|s| s.to_string());

    let merged = pairs
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; ");
    Some((merged, next_sapisid))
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

fn compute_sapisid_digest(ts: u64, value: &str) -> String {
    let input = format!("{ts} {value} {YTM_ORIGIN}");
    let mut hasher = Sha1::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn build_authorization_header(cookie_header: &str, fallback_sapisid: &str) -> String {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let primary = extract_cookie_value(cookie_header, "SAPISID").unwrap_or(fallback_sapisid);
    let mut parts = vec![format!("SAPISIDHASH {ts}_{}", compute_sapisid_digest(ts, primary))];
    if let Some(p1) = extract_cookie_value(cookie_header, "__Secure-1PAPISID") {
        parts.push(format!("SAPISID1PHASH {ts}_{}", compute_sapisid_digest(ts, p1)));
    }
    if let Some(p3) = extract_cookie_value(cookie_header, "__Secure-3PAPISID") {
        parts.push(format!("SAPISID3PHASH {ts}_{}", compute_sapisid_digest(ts, p3)));
    }
    parts.join(" ")
}

#[allow(dead_code)]
pub fn generate_sapisidhash(sapisid: &str) -> String {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    format!("SAPISIDHASH {ts}_{}", compute_sapisid_digest(ts, sapisid))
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

fn walk_objects_by_key<'a>(val: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match val {
        Value::Object(map) => {
            if let Some(found) = map.get(key) {
                out.push(found);
            }
            for child in map.values() {
                walk_objects_by_key(child, key, out);
            }
        }
        Value::Array(arr) => {
            for child in arr {
                walk_objects_by_key(child, key, out);
            }
        }
        _ => {}
    }
}

fn detect_premium_from_account_menu(val: &Value) -> Option<bool> {
    let mut links = Vec::new();
    walk_objects_by_key(val, "compactLinkRenderer", &mut links);

    let mut has_upsell = false;
    let mut has_paid_memberships = false;

    for link in links {
        let browse_id = link
            .pointer("/navigationEndpoint/browseEndpoint/browseId")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let web_url = link
            .pointer("/navigationEndpoint/commandMetadata/webCommandMetadata/url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let url_endpoint = link
            .pointer("/navigationEndpoint/urlEndpoint/url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let icon_type = link
            .pointer("/icon/iconType")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let title_lower = link
            .get("title")
            .and_then(extract_text)
            .unwrap_or_default()
            .to_ascii_lowercase();

        let is_music_premium_url =
            web_url.contains("/music_premium") || url_endpoint.contains("/music_premium");
        let is_paid_memberships_url =
            web_url.contains("paid_memberships") || url_endpoint.contains("paid_memberships");

        let is_unlimited_upsell = browse_id == "SPunlimited"
            && (is_music_premium_url
                || matches!(icon_type, "YOUTUBE_MUSIC_MONOCHROME" | "MUSIC_PREMIUM")
                || title_lower.contains("music premium")
                || title_lower.contains("obtener")
                || title_lower.contains("get ")
                || title_lower.contains("mejorar")
                || title_lower.contains("upgrade")
                || title_lower.contains("probar")
                || title_lower.contains("try "));

        if is_music_premium_url
            || is_unlimited_upsell
            || title_lower.contains("obtener music premium")
            || title_lower.contains("get music premium")
        {
            has_upsell = true;
        }
        if is_paid_memberships_url {
            has_paid_memberships = true;
        }
    }

    if has_upsell {
        Some(false)
    } else if has_paid_memberships {
        Some(true)
    } else {
        None
    }
}

fn parse_guide_is_premium(val: &Value) -> Option<bool> {
    let mut entries = Vec::new();
    walk_objects_by_key(val, "guideEntryRenderer", &mut entries);

    let mut has_ytm_nav = false;
    let mut has_upgrade = false;

    for entry in entries {
        let browse_id = entry
            .pointer("/navigationEndpoint/browseEndpoint/browseId")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let web_url = entry
            .pointer("/navigationEndpoint/commandMetadata/webCommandMetadata/url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_lowercase();

        if matches!(browse_id, "FEmusic_home" | "FEmusic_library_landing") {
            has_ytm_nav = true;
        }
        if browse_id == "SPunlimited" || web_url.contains("/music_premium") {
            has_upgrade = true;
        }
    }

    if has_upgrade {
        Some(false)
    } else if has_ytm_nav {
        Some(true)
    } else {
        None
    }
}

async fn check_guide_is_premium(
    client: &reqwest::Client,
    cookie_header: &str,
    sapisid: &str,
    auth_user: &str,
) -> Option<bool> {
    let auth_header = build_authorization_header(cookie_header, sapisid);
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
        .post("https://music.youtube.com/youtubei/v1/guide?prettyPrint=false")
        .header("Cookie", cookie_header)
        .header("Authorization", auth_header)
        .header("Origin", YTM_ORIGIN)
        .header("Referer", format!("{YTM_ORIGIN}/"))
        .header("X-Origin", YTM_ORIGIN)
        .header("X-Goog-AuthUser", auth_user)
        .header("X-Youtube-Client-Name", "67")
        .header("X-Youtube-Client-Version", YTM_CLIENT_VERSION)
        .header("User-Agent", EDGE_USER_AGENT)
        .json(&body)
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    let json_val = resp.json::<Value>().await.ok()?;
    parse_guide_is_premium(&json_val)
}

async fn check_session_status(
    cookie_header: &str,
    sapisid: &str,
    auth_user: &str,
    check_premium: bool,
) -> SessionCheck {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(_) => return SessionCheck::NetworkError,
    };

    let auth_header = build_authorization_header(cookie_header, sapisid);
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
        .header("X-Goog-AuthUser", auth_user)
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

    let account = YtmAccount {
        connected: true,
        name,
        email,
        avatar_url,
    };

    if check_premium {
        let menu_signal = detect_premium_from_account_menu(&json_val);
        let guide_signal = check_guide_is_premium(&client, cookie_header, sapisid, auth_user).await;
        eprintln!(
            "[Soniq auth] Chequeo Premium (authuser={auth_user}): account_menu={menu_signal:?}, guide={guide_signal:?}"
        );
        if guide_signal == Some(false) || menu_signal == Some(false) {
            return SessionCheck::NotPremium(account);
        }
    }

    SessionCheck::Valid(account)
}

fn build_not_premium_rejection(account: &YtmAccount) -> AuthRejectionDto {
    let display_id = if !account.email.trim().is_empty()
        && account.email.trim() != "Conectado con Google"
    {
        account.email.trim()
    } else {
        account.name.trim()
    };
    let message = if display_id.is_empty() {
        "Esta cuenta no tiene YouTube Premium ni YouTube Music Premium. Inicia sesión con una cuenta que tenga una suscripción activa.".to_string()
    } else {
        format!(
            "La cuenta {display_id} no tiene YouTube Premium ni YouTube Music Premium. Inicia sesión con una cuenta que tenga una suscripción activa."
        )
    };
    AuthRejectionDto {
        code: "not_premium".to_string(),
        name: account.name.clone(),
        email: account.email.clone(),
        message,
    }
}

fn extract_cookie_header_and_sapisid(cookies: &[Cookie<'static>]) -> Option<(String, String)> {
    let mut sapisid: Option<String> = None;
    for candidate in ["SAPISID", "__Secure-3PAPISID", "__Secure-1PAPISID"] {
        if let Some(found) = cookies
            .iter()
            .find(|c| c.name() == candidate && !c.value().trim().is_empty())
        {
            sapisid = Some(found.value().to_string());
            break;
        }
    }
    let sapisid = sapisid?;

    let cookie_header = cookies
        .iter()
        .map(|c| format!("{}={}", c.name(), c.value()))
        .collect::<Vec<_>>()
        .join("; ");
    Some((cookie_header, sapisid))
}

fn extract_auth_user_from_url(url: &Url) -> String {
    url.query_pairs()
        .find(|(k, _)| k == "authuser")
        .map(|(_, v)| v.trim().to_string())
        .filter(|v| !v.is_empty() && v.chars().all(|c| c.is_ascii_digit()))
        .unwrap_or_else(|| "0".to_string())
}

async fn refresh_ytm_session_silently(app: &AppHandle, force_reload: bool) -> SessionCheck {
    let lock = REFRESH_LOCK.get_or_init(|| tokio::sync::Mutex::new(()));
    let _guard = lock.lock().await;

    let existing_session = load_session(app);
    let auth_user = existing_session
        .as_ref()
        .map(|s| s.auth_user_str().to_string())
        .unwrap_or_else(|| "0".to_string());
    let old_cookie_header = existing_session
        .as_ref()
        .map(|s| s.cookie_header.clone())
        .unwrap_or_default();

    if !force_reload {
        if let Some(session) = existing_session.as_ref() {
            match check_session_status(&session.cookie_header, &session.sapisid, &auth_user, true)
                .await
            {
                SessionCheck::Valid(acc) => return SessionCheck::Valid(acc),
                SessionCheck::NotPremium(acc) => return SessionCheck::NotPremium(acc),
                SessionCheck::NetworkError => return SessionCheck::NetworkError,
                SessionCheck::Stale => {}
            }
        }
    }

    if let Some(main_win) = app.get_webview_window("main") {
        let cookies = collect_youtube_cookies(&main_win);
        if let Some((header, sapisid)) = extract_cookie_header_and_sapisid(&cookies) {
            if !force_reload || header != old_cookie_header {
                match check_session_status(&header, &sapisid, &auth_user, true).await {
                    SessionCheck::Valid(acc) => {
                        save_cookies_as_session(app, &cookies, header, sapisid, auth_user, &acc);
                        return SessionCheck::Valid(acc);
                    }
                    SessionCheck::NotPremium(acc) => return SessionCheck::NotPremium(acc),
                    SessionCheck::NetworkError => return SessionCheck::NetworkError,
                    SessionCheck::Stale => {}
                }
            }
        }
    }

    if let Some(existing) = app.get_webview_window(REFRESH_WINDOW_LABEL) {
        let _ = existing.close();
        tokio::time::sleep(Duration::from_millis(150)).await;
    }

    let target_url = if auth_user != "0" {
        format!("{YTM_ORIGIN}/?authuser={auth_user}")
    } else {
        YTM_ORIGIN.to_string()
    };
    let Ok(url) = Url::parse(&target_url) else {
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
            ytm_ready_hits = 0;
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

        match check_session_status(&header, &sapisid, &auth_user, true).await {
            SessionCheck::Valid(acc) => {
                save_cookies_as_session(app, &cookies, header, sapisid, auth_user, &acc);
                result = SessionCheck::Valid(acc);
                break;
            }
            SessionCheck::NotPremium(acc) => {
                result = SessionCheck::NotPremium(acc);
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

pub async fn try_refresh_session_after_unauthorized(app: &AppHandle) -> bool {
    match refresh_ytm_session_silently(app, true).await {
        SessionCheck::Valid(_) => true,
        SessionCheck::NotPremium(acc) => {
            clear_session_files(app);
            clear_ytm_webview_cookies(app);
            if let Some(artist_cache) = app.try_state::<crate::ytmusic::ArtistPageCache>() {
                artist_cache.0.lock().await.clear();
            }
            let _ = app.emit("ytm-auth-rejected", build_not_premium_rejection(&acc));
            false
        }
        SessionCheck::Stale => {
            let _ = app.emit("ytm-session-expired", ());
            false
        }
        SessionCheck::NetworkError => false,
    }
}

#[tauri::command]
pub async fn ensure_ytm_session(app: AppHandle) -> SessionStatusDto {
    let Some(session) = load_session(&app) else {
        return SessionStatusDto {
            status: "guest".to_string(),
            account: YtmAccount::default(),
        };
    };

    let auth_user = session.auth_user_str().to_string();
    match check_session_status(&session.cookie_header, &session.sapisid, &auth_user, true).await {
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
        SessionCheck::NotPremium(acc) => {
            clear_session_files(&app);
            clear_ytm_webview_cookies(&app);
            if let Some(artist_cache) = app.try_state::<crate::ytmusic::ArtistPageCache>() {
                artist_cache.0.lock().await.clear();
            }
            SessionStatusDto {
                status: "not_premium".to_string(),
                account: acc,
            }
        }
        SessionCheck::NetworkError => SessionStatusDto {
            status: "offline".to_string(),
            account: session.account,
        },
        SessionCheck::Stale => match refresh_ytm_session_silently(&app, false).await {
            SessionCheck::Valid(acc) => SessionStatusDto {
                status: "refreshed".to_string(),
                account: acc,
            },
            SessionCheck::NotPremium(acc) => {
                clear_session_files(&app);
                clear_ytm_webview_cookies(&app);
                if let Some(artist_cache) = app.try_state::<crate::ytmusic::ArtistPageCache>() {
                    artist_cache.0.lock().await.clear();
                }
                SessionStatusDto {
                    status: "not_premium".to_string(),
                    account: acc,
                }
            }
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

    let force_choose = force_choose_account.unwrap_or(false);
    if force_choose {
        clear_ytm_webview_cookies(&app);
    }

    let raw_url = if force_choose {
        "https://accounts.google.com/Logout?continue=https%3A%2F%2Faccounts.google.com%2FServiceLogin%3Fservice%3Dyoutube%26passive%3Dfalse%26continue%3Dhttps%253A%252F%252Fmusic.youtube.com%252F"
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
        let mut ytm_ready_hits = 0u8;
        let mut network_err_hits = 0u8;
        loop {
            tokio::time::sleep(Duration::from_millis(900)).await;

            let Some(login_win) = app_handle.get_webview_window(LOGIN_WINDOW_LABEL) else {
                break;
            };

            let Ok(current_url) = login_win.url() else {
                continue;
            };

            if current_url.host_str() != Some("music.youtube.com") {
                ytm_ready_hits = 0;
                continue;
            }

            ytm_ready_hits = ytm_ready_hits.saturating_add(1);
            if ytm_ready_hits < 2 {
                continue;
            }

            let cookies = collect_youtube_cookies(&login_win);
            let Some((cookie_header, sapisid_value)) =
                extract_cookie_header_and_sapisid(&cookies)
            else {
                continue;
            };

            let auth_user = extract_auth_user_from_url(&current_url);
            eprintln!(
                "[Soniq auth] Sesión de YouTube Music detectada ({} cookies, authuser={auth_user}).",
                cookies.len()
            );

            match check_session_status(&cookie_header, &sapisid_value, &auth_user, true).await {
                SessionCheck::Valid(account) => {
                    let _ = login_win.close();
                    eprintln!("[Soniq auth] Cuenta obtenida: {}", account.name);
                    save_cookies_as_session(
                        &app_handle,
                        &cookies,
                        cookie_header,
                        sapisid_value,
                        auth_user,
                        &account,
                    );
                    let _ = app_handle.emit("ytm-auth-changed", account);
                    break;
                }
                SessionCheck::NotPremium(account) => {
                    let _ = login_win.close();
                    eprintln!(
                        "[Soniq auth] Cuenta rechazada por falta de Premium: {}",
                        account.email
                    );
                    clear_session_files(&app_handle);
                    clear_ytm_webview_cookies(&app_handle);
                    if let Some(artist_cache) =
                        app_handle.try_state::<crate::ytmusic::ArtistPageCache>()
                    {
                        artist_cache.0.lock().await.clear();
                    }
                    let _ = app_handle.emit(
                        "ytm-auth-rejected",
                        build_not_premium_rejection(&account),
                    );
                    break;
                }
                SessionCheck::Stale => {
                    continue;
                }
                SessionCheck::NetworkError => {
                    network_err_hits = network_err_hits.saturating_add(1);
                    if network_err_hits >= 3 {
                        let _ = login_win.close();
                        let _ = app_handle.emit(
                            "ytm-auth-rejected",
                            AuthRejectionDto {
                                code: "network_error".to_string(),
                                name: String::new(),
                                email: String::new(),
                                message: "No se pudo verificar la suscripción de tu cuenta. Revisa tu conexión e intenta nuevamente.".to_string(),
                            },
                        );
                        break;
                    }
                }
            }
        }
    });

    Ok(())
}

fn should_delete_cookie_on_logout(domain_or_origin: &str, name: &str) -> bool {
    if domain_or_origin.contains("youtube.com") {
        return true;
    }

    if !domain_or_origin.contains("google.com") {
        return false;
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
            | "LSOLH"
            | "ACCOUNT_CHOOSER"
            | "GAPS"
            | "__Host-GAPS"
            | "OTZ"
            | "USER_INFO"
            | "__Secure-1PSID"
            | "__Secure-3PSID"
            | "__Secure-1PAPISID"
            | "__Secure-3PAPISID"
            | "__Secure-1PSIDCC"
            | "__Secure-3PSIDCC"
            | "__Secure-1PSIDTS"
            | "__Secure-3PSIDTS"
            | "__Secure-1PSIDRTS"
            | "__Secure-3PSIDRTS"
            | "__Host-1PLSID"
            | "__Host-3PLSID"
            | "__Secure-OSID"
            | "LOGIN_INFO"
    )
}

fn clear_ytm_webview_cookies(app: &AppHandle) {
    let fallback_origins = [
        YTM_ORIGIN,
        "https://www.youtube.com",
        "https://accounts.youtube.com",
        "https://accounts.google.com",
        "https://www.google.com",
        "https://google.com",
    ];

    for label in ["main", LOGIN_WINDOW_LABEL, REFRESH_WINDOW_LABEL] {
        let Some(win) = app.get_webview_window(label) else {
            continue;
        };

        if let Ok(all_cookies) = win.cookies() {
            for cookie in all_cookies {
                let domain = cookie.domain().unwrap_or("");
                if should_delete_cookie_on_logout(domain, cookie.name()) {
                    let _ = win.delete_cookie(cookie);
                }
            }
        }

        for origin in fallback_origins {
            if let Ok(url) = Url::parse(origin) {
                if let Ok(cookies) = win.cookies_for_url(url) {
                    for cookie in cookies {
                        if should_delete_cookie_on_logout(origin, cookie.name()) {
                            let _ = win.delete_cookie(cookie);
                        }
                    }
                }
            }
        }
    }
}

#[tauri::command]
pub async fn logout_ytm(app: AppHandle) -> Result<YtmAccount, String> {
    if let Some(login_win) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        let _ = login_win.close();
    }

    clear_session_files(&app);
    clear_ytm_webview_cookies(&app);

    if let Some(artist_cache) = app.try_state::<crate::ytmusic::ArtistPageCache>() {
        artist_cache.0.lock().await.clear();
    }

    let guest = YtmAccount::default();
    let _ = app.emit("ytm-auth-changed", guest.clone());
    Ok(guest)
}

#[cfg(test)]
mod tests {
    use super::{
        build_authorization_header, detect_premium_from_account_menu,
        extract_auth_user_from_url, merge_cookie_header, parse_guide_is_premium,
        should_delete_cookie_on_logout,
    };
    use serde_json::json;
    use tauri::Url;

    #[test]
    fn logout_preserves_google_2fa_trusted_device_cookies() {
        for name in [
            "SID",
            "SAPISID",
            "__Secure-3PSID",
            "LSID",
            "ACCOUNT_CHOOSER",
            "GAPS",
            "__Host-GAPS",
            "__Secure-1PSIDRTS",
            "__Secure-3PSIDRTS",
            "LSOLH",
            "OTZ",
            "USER_INFO",
        ] {
            assert!(
                should_delete_cookie_on_logout("https://accounts.google.com", name),
                "should delete {name}"
            );
        }

        for origin in ["https://accounts.google.com", "https://google.com", ".google.com"] {
            for trusted in ["SMSV", "NID", "AEC", "__Secure-ENID"] {
                assert!(
                    !should_delete_cookie_on_logout(origin, trusted),
                    "should preserve {trusted} on {origin}"
                );
            }
        }

        for origin in [
            "https://music.youtube.com",
            "https://www.youtube.com",
            "https://accounts.youtube.com",
            ".youtube.com",
        ] {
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

    #[test]
    fn build_authorization_header_includes_1p_and_3p_hashes_and_prioritizes_sapisid() {
        let cookies = "SAPISID=base_sap; __Secure-1PAPISID=p1_sap; __Secure-3PAPISID=p3_sap";
        let header = build_authorization_header(cookies, "fallback_sap");
        assert!(header.contains("SAPISIDHASH "));
        assert!(header.contains("SAPISID1PHASH "));
        assert!(header.contains("SAPISID3PHASH "));

        let updates = vec!["__Secure-1PAPISID=rotated_p1; Path=/; Secure".to_string()];
        let (merged, next_sap) =
            merge_cookie_header(cookies, &updates).expect("should detect updated 1p cookie");
        assert_eq!(next_sap, None, "must not overwrite primary SAPISID");
        assert!(merged.contains("SAPISID=base_sap"));
        assert!(merged.contains("__Secure-1PAPISID=rotated_p1"));
    }

    #[test]
    fn detect_premium_from_account_menu_and_guide_distinguishes_free_vs_premium() {
        let free_menu = json!({
            "actions": [{
                "openPopupAction": {
                    "popup": {
                        "multiPageMenuRenderer": {
                            "sections": [{
                                "multiPageMenuSectionRenderer": {
                                    "items": [{
                                        "compactLinkRenderer": {
                                            "title": { "runs": [{ "text": "Obtener Music Premium" }] },
                                            "icon": { "iconType": "YOUTUBE_MUSIC_MONOCHROME" },
                                            "navigationEndpoint": {
                                                "browseEndpoint": { "browseId": "SPunlimited" },
                                                "commandMetadata": {
                                                    "webCommandMetadata": { "url": "/music_premium" }
                                                }
                                            }
                                        }
                                    }]
                                }
                            }]
                        }
                    }
                }
            }]
        });
        assert_eq!(detect_premium_from_account_menu(&free_menu), Some(false));

        let premium_menu = json!({
            "sections": [{
                "compactLinkRenderer": {
                    "title": { "simpleText": "Membresías pagadas" },
                    "navigationEndpoint": {
                        "commandMetadata": {
                            "webCommandMetadata": { "url": "/paid_memberships" }
                        }
                    }
                }
            }]
        });
        assert_eq!(detect_premium_from_account_menu(&premium_menu), Some(true));

        let free_guide = json!({
            "items": [{
                "guideSectionRenderer": {
                    "items": [
                        {
                            "guideEntryRenderer": {
                                "navigationEndpoint": {
                                    "browseEndpoint": { "browseId": "FEmusic_home" }
                                }
                            }
                        },
                        {
                            "guideEntryRenderer": {
                                "navigationEndpoint": {
                                    "browseEndpoint": { "browseId": "SPunlimited" }
                                }
                            }
                        }
                    ]
                }
            }]
        });
        assert_eq!(parse_guide_is_premium(&free_guide), Some(false));

        let premium_guide = json!({
            "items": [{
                "guideSectionRenderer": {
                    "items": [
                        {
                            "guideEntryRenderer": {
                                "navigationEndpoint": {
                                    "browseEndpoint": { "browseId": "FEmusic_home" }
                                }
                            }
                        },
                        {
                            "guideEntryRenderer": {
                                "navigationEndpoint": {
                                    "browseEndpoint": { "browseId": "FEmusic_library_landing" }
                                }
                            }
                        }
                    ]
                }
            }]
        });
        assert_eq!(parse_guide_is_premium(&premium_guide), Some(true));

        assert_eq!(detect_premium_from_account_menu(&json!({})), None);
        assert_eq!(parse_guide_is_premium(&json!({})), None);
    }

    #[test]
    fn extract_auth_user_from_url_reads_query_param_or_defaults_to_zero() {
        let u0 = Url::parse("https://music.youtube.com/").unwrap();
        assert_eq!(extract_auth_user_from_url(&u0), "0");

        let u1 = Url::parse("https://music.youtube.com/?authuser=1&hl=es").unwrap();
        assert_eq!(extract_auth_user_from_url(&u1), "1");

        let u_bad = Url::parse("https://music.youtube.com/?authuser=abc").unwrap();
        assert_eq!(extract_auth_user_from_url(&u_bad), "0");
    }
}
