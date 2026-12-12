import playIcon from "../assets/icons/play.svg";
import {
  MixCard,
  PlaylistItem,
  Track,
  formatPlaylistSubtitle,
  formatTime,
} from "../data/mockLibrary";

interface HomeViewProps {
  tracks: Track[];
  quickAccess: PlaylistItem[];
  mixes: MixCard[];
  currentTrackId: string;
  selectedPlaylist: PlaylistItem | null;
  playlistTracks: Track[];
  playlistLoading: boolean;
  likedCount: number;
  connected: boolean;
  activeMenuTrackId: string | null;
  onConnectAccount: () => void;
  onBackToHome: () => void;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onPlayMix: (mix?: MixCard) => void;
  onSelectQuickItem: (item: PlaylistItem) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

function TrackListRow({
  track,
  index,
  isActive,
  isMenuOpen,
  playlist,
  onPlay,
  onOpenMenu,
  onPrefetch,
  onCancelPrefetch,
}: {
  track: Track;
  index: number;
  isActive: boolean;
  isMenuOpen: boolean;
  playlist: PlaylistItem | null;
  onPlay: (track: Track) => void;
  onOpenMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onPrefetch?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}) {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPlay(track);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className={`track-row ${isActive ? "track-row--active" : ""} ${
        isMenuOpen ? "track-row--menu-open" : ""
      }`}
      onClick={() => onPlay(track)}
      onMouseDown={() => onPrefetch?.(track)}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => onPrefetch?.(track)}
      onMouseLeave={() => onCancelPrefetch?.()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpenMenu(e, track, playlist);
      }}
    >
      <div className="track-row__left">
        <span className="track-row__index">{index + 1}</span>
        <div
          className="track-row__thumb"
          style={{ background: track.coverGradient }}
        >
          {track.thumbnailUrl && (
            <img
              src={track.thumbnailUrl}
              alt=""
              className="cover-img"
              referrerPolicy="no-referrer"
            />
          )}
        </div>
        <div className="track-row__info">
          <span className="track-row__title">{track.title}</span>
          <span className="track-row__artist">{track.artist}</span>
        </div>
      </div>

      <div className="track-row__actions">
        <span className="track-row__wave" aria-hidden="true">
          <span className="material-symbol material-symbol--filled" style={{ fontSize: 16 }}>
            play_arrow
          </span>
          <span className="material-symbol" style={{ fontSize: 16 }}>
            graphic_eq
          </span>
        </span>
        {track.durationSec > 0 && (
          <span className="track-row__duration">{formatTime(track.durationSec)}</span>
        )}
        <button
          type="button"
          className="track-more-btn"
          aria-label={`Opciones para ${track.title}`}
          title="Más opciones"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(e, track, playlist);
          }}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            more_horiz
          </span>
        </button>
      </div>
    </div>
  );
}

export function HomeView({
  tracks,
  quickAccess,
  mixes,
  currentTrackId,
  selectedPlaylist,
  playlistTracks,
  playlistLoading,
  likedCount,
  connected,
  activeMenuTrackId,
  onConnectAccount,
  onBackToHome,
  onPlayTrack,
  onPlayMix,
  onSelectQuickItem,
  onOpenTrackMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: HomeViewProps) {
  if (selectedPlaylist) {
    const count = selectedPlaylist.pinnedLikes && !selectedPlaylist.browseId
      ? likedCount
      : playlistTracks.length;
    return (
      <main className="glass-pane center-pane scroller">
        <section className="playlist-view-header" aria-label={selectedPlaylist.title}>
          <div
            className={`playlist-view-cover ${
              selectedPlaylist.pinnedLikes && !selectedPlaylist.thumbnailUrl
                ? "library-thumb--likes"
                : ""
            }`}
            style={
              selectedPlaylist.pinnedLikes && !selectedPlaylist.thumbnailUrl
                ? undefined
                : { background: selectedPlaylist.coverGradient }
            }
          >
            {selectedPlaylist.thumbnailUrl ? (
              <img
                src={selectedPlaylist.thumbnailUrl}
                alt=""
                className="cover-img"
                referrerPolicy="no-referrer"
              />
            ) : (
              selectedPlaylist.pinnedLikes && (
                <span
                  className="material-symbol material-symbol--filled"
                  style={{ fontSize: 34 }}
                >
                  favorite
                </span>
              )
            )}
          </div>

          <div className="playlist-view-meta">
            <div className="hero-eyebrow">
              {selectedPlaylist.category === "album"
                ? "ÁLBUM"
                : selectedPlaylist.category === "mix"
                  ? "MIX DE YOUTUBE MUSIC"
                  : "PLAYLIST"}
            </div>
            <h1 className="playlist-view-title">{selectedPlaylist.title}</h1>
            <p className="hero-subtitle">
              {playlistLoading
                ? "Cargando canciones desde YouTube Music…"
                : selectedPlaylist.browseId && playlistTracks.length === 0
                  ? selectedPlaylist.subtitle
                  : formatPlaylistSubtitle(selectedPlaylist, count)}
            </p>
            <div className="playlist-view-actions">
              <button
                type="button"
                className="primary-cta"
                disabled={playlistTracks.length === 0 || playlistLoading}
                onClick={() => {
                  if (playlistTracks[0]) {
                    onPlayTrack(playlistTracks[0], playlistTracks, 0);
                  }
                }}
              >
                <img src={playIcon} width={15} height={15} alt="" />
                <span>Reproducir</span>
              </button>

              <button type="button" className="secondary-pill-btn" onClick={onBackToHome}>
                Volver a Inicio
              </button>
            </div>
          </div>
        </section>

        <section aria-label="Pistas de la lista">
          {playlistLoading ? (
            <div className="empty-state-card">
              <span className="material-symbol spin-icon" style={{ fontSize: 26 }}>
                progress_activity
              </span>
              <p>Obteniendo pistas de YouTube Music…</p>
            </div>
          ) : playlistTracks.length > 0 ? (
            <div className="recent-list">
              {playlistTracks.map((track, idx) => (
                <TrackListRow
                  key={`${track.id}-${idx}`}
                  track={track}
                  index={idx}
                  isActive={track.id === currentTrackId}
                  isMenuOpen={track.id === activeMenuTrackId}
                  playlist={selectedPlaylist}
                  onPlay={(t) => onPlayTrack(t, playlistTracks, idx)}
                  onOpenMenu={onOpenTrackMenu}
                  onPrefetch={onPrefetchTrack}
                  onCancelPrefetch={onCancelPrefetch}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state-card">
              <span className="material-symbol" style={{ fontSize: 28 }}>
                queue_music
              </span>
              <p>Esta lista aún no tiene canciones. Haz clic derecho en cualquier pista para añadirla.</p>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="glass-pane center-pane scroller">
      <section className="hero-banner" aria-label="Hecho para ti">
        <svg
          className="hero-silk-art"
          viewBox="0 0 900 300"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="soniq-hero-silk-a" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
              <stop offset="48%" stopColor="var(--accent)" stopOpacity="0.72" />
              <stop offset="100%" stopColor="var(--accent-secondary)" stopOpacity="0.65" />
            </linearGradient>
            <linearGradient id="soniq-hero-silk-b" x1="15%" y1="100%" x2="95%" y2="0%">
              <stop offset="0%" stopColor="var(--accent-secondary)" stopOpacity="0.15" />
              <stop offset="55%" stopColor="var(--accent)" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <path
            d="M220,320 C350,240 430,85 605,70 C745,58 830,135 920,40 L920,320 Z"
            fill="url(#soniq-hero-silk-a)"
          />
          <path
            d="M340,320 C475,210 545,145 705,155 C805,162 855,95 920,10 L920,320 Z"
            fill="url(#soniq-hero-silk-b)"
          />
          <path
            d="M120,260 C310,165 445,255 620,130 C745,42 835,95 920,75"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="2"
          />
        </svg>

        <div className="hero-content">
          <div className="hero-eyebrow">
            {connected ? "SINCRONIZADO CON YOUTUBE MUSIC" : "MODO LOCAL · CONECTA TU CUENTA"}
          </div>
          <h1 className="hero-title">Hecho para ti</h1>
          <p className="hero-subtitle">
            {connected
              ? "Mixes diarios y rotación personalizada según lo que escuchaste en tu cuenta."
              : "Inicia sesión con tu cuenta de Google para traer tus playlists, Me Gusta y recomendaciones reales."}
          </p>
        </div>

        <div className="hero-actions">
          <button type="button" className="hero-glass-cta" onClick={() => onPlayMix()}>
            <span className="material-symbol material-symbol--filled" style={{ fontSize: 18 }}>
              play_arrow
            </span>
            <span>Reproducir Mix</span>
          </button>

          {!connected && (
            <button
              type="button"
              className="secondary-pill-btn"
              onClick={onConnectAccount}
            >
              Conectar cuenta de Google
            </button>
          )}
        </div>
      </section>

      <section className="quick-grid" aria-label="Accesos rápidos">
        {quickAccess.slice(0, 4).map((item) => (
          <button
            key={item.id}
            type="button"
            className="quick-card"
            onClick={() => onSelectQuickItem(item)}
          >
            <div className="quick-card__cover" style={{ background: item.coverGradient }}>
              {item.thumbnailUrl && (
                <img
                  src={item.thumbnailUrl}
                  alt=""
                  className="cover-img"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <h3 className="quick-card__title">{item.title}</h3>
              <span className="quick-card__sub">{item.subtitle}</span>
            </div>
          </button>
        ))}
      </section>

      <section aria-label="Mixes para hoy">
        <div className="section-header">
          <h2 className="section-title">Mixes para hoy</h2>
          <button type="button" className="section-link" onClick={() => onPlayMix(mixes[0])}>
            Ver todo
          </button>
        </div>

        <div className="mixes-grid">
          {mixes.slice(0, 4).map((mix) => (
            <button
              key={mix.id}
              type="button"
              className="mix-card"
              onClick={() => onPlayMix(mix)}
            >
              <div className="mix-card__cover" style={{ background: mix.coverGradient }}>
                {mix.thumbnailUrl && (
                  <img
                    src={mix.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                  />
                )}
              </div>
              <div>
                <h3 className="mix-card__title">{mix.title}</h3>
                <span className="mix-card__sub">{mix.subtitle}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Recomendaciones y recientes">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <h2 className="section-title section-title--sm">
            {connected ? "Selección rápida para ti" : "Escuchado recientemente"}
          </h2>
        </div>

        <div className="recent-list">
          {tracks.slice(0, 6).map((track, idx) => (
            <TrackListRow
              key={`${track.id}-${idx}`}
              track={track}
              index={idx}
              isActive={track.id === currentTrackId}
              isMenuOpen={track.id === activeMenuTrackId}
              playlist={null}
              onPlay={(t) => onPlayTrack(t, tracks, idx)}
              onOpenMenu={onOpenTrackMenu}
              onPrefetch={onPrefetchTrack}
              onCancelPrefetch={onCancelPrefetch}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
