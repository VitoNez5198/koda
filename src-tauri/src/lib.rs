mod auth;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            auth::get_ytm_account,
            auth::open_ytm_login,
            auth::logout_ytm,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
