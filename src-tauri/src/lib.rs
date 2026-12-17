mod auth;
mod ytmusic;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|_| {
            tauri::async_runtime::spawn(async {
                ytmusic::warmup_visitor_data().await;
            });
            Ok(())
        })
        .manage(ytmusic::StreamCache::default())
        .manage(ytmusic::LyricsCache::default())
        .manage(ytmusic::TrackInfoCache::default())
        .manage(ytmusic::ArtistPageCache::default())
        .invoke_handler(tauri::generate_handler![
            auth::get_ytm_account,
            auth::open_ytm_login,
            auth::logout_ytm,
            ytmusic::get_ytm_library,
            ytmusic::get_ytm_home,
            ytmusic::get_ytm_playlist_tracks,
            ytmusic::search_ytm,
            ytmusic::search_ytm_more,
            ytmusic::resolve_audio_stream,
            ytmusic::get_ytm_radio_mix,
            ytmusic::get_lyrics,
            ytmusic::get_ytm_track_info,
            ytmusic::get_ytm_artist_page,
            ytmusic::get_ytm_artist_songs,
            ytmusic::get_ytm_artist_collection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
