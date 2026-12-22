mod auth;
mod desktop;
mod ytmusic;

pub const WEBVIEW_ADDITIONAL_BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    let builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(
        |app, _args, _cwd| {
            desktop::show_main_window(app);
        },
    ));
    #[cfg(not(desktop))]
    let builder = tauri::Builder::default();

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(desktop::DesktopState::default())
        .manage(ytmusic::StreamCache::default())
        .manage(ytmusic::LyricsCache::default())
        .manage(ytmusic::TrackInfoCache::default())
        .manage(ytmusic::ArtistPageCache::default())
        .setup(|app| {
            desktop::setup_desktop(app)?;
            tauri::async_runtime::spawn(async {
                ytmusic::warmup_visitor_data().await;
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            desktop::handle_window_event(window, event);
        })
        .invoke_handler(tauri::generate_handler![
            auth::get_ytm_account,
            auth::ensure_ytm_session,
            auth::open_ytm_login,
            auth::logout_ytm,
            desktop::sync_desktop_settings,
            desktop::sync_native_playback_state,
            desktop::set_mini_player_visible,
            desktop::expand_main_from_mini_player,
            desktop::set_mini_player_queue_open,
            desktop::get_mini_player_queue_layout,
            ytmusic::get_ytm_library,
            ytmusic::get_ytm_home,
            ytmusic::get_ytm_history,
            ytmusic::report_ytm_playback,
            ytmusic::get_ytm_playlist_tracks,
            ytmusic::create_ytm_playlist,
            ytmusic::add_tracks_to_ytm_playlist,
            ytmusic::remove_track_from_ytm_playlist,
            ytmusic::move_track_in_ytm_playlist,
            ytmusic::get_ytm_playlist_recommendations,
            ytmusic::update_ytm_playlist,
            ytmusic::delete_ytm_playlist,
            ytmusic::set_ytm_like_status,
            ytmusic::check_network_online,
            ytmusic::search_ytm,
            ytmusic::search_ytm_more,
            ytmusic::resolve_audio_stream,
            ytmusic::get_ytm_radio_mix,
            ytmusic::get_lyrics,
            ytmusic::get_ytm_track_info,
            ytmusic::get_ytm_artist_page,
            ytmusic::set_ytm_artist_subscription,
            ytmusic::get_ytm_artist_songs,
            ytmusic::get_ytm_artist_collection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
