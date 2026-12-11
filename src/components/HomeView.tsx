import playIcon from "../assets/icons/play.svg";
import {
  MixCard,
  PlaylistItem,
  QUICK_ACCESS,
  TODAY_MIXES,
  Track,
  formatPlaylistSubtitle,
  formatTime,
} from "../data/mockLibrary";

interface HomeViewProps {
  tracks: Track[];
  currentTrackId: string;
  selectedPlaylist: PlaylistItem | null;
  playlistTracks: Track[];
  likedCount: number;
  onBackToHome: () => void;
  onPlayTrack: (track: Track) => void;
  onPlayMix: (mix?: MixCard) => void;
  onSelectQuickItem: (item: PlaylistItem) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
}

function TrackListRow({
  track,
  index,
  isActive,
  playlist,
  onPlay,
  onOpenMenu,
}: {
  track: Track;
  index: number;
  isActive: boolean;
  playlist: PlaylistItem | null;
  onPlay: (track: Track) => void;
  onOpenMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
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
      className={`track-row ${isActive ? "track-row--active" : ""}`}
      onClick={() => onPlay(track)}
      onKeyDown={handleKeyDown}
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
        />
        <div className="track-row__info">
          <span className="track-row__title">{track.title}</span>
          <span className="track-row__artist">{track.artist}</span>
        </div>
      </div>

      <div className="track-row__actions">
        <span className="track-row__duration">{formatTime(track.durationSec)}</span>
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
  currentTrackId,
  selectedPlaylist,
  playlistTracks,
  likedCount,
  onBackToHome,
  onPlayTrack,
  onPlayMix,
  onSelectQuickItem,
  onOpenTrackMenu,
}: HomeViewProps) {
  if (selectedPlaylist) {
    const count = selectedPlaylist.pinnedLikes ? likedCount : playlistTracks.length;
    return (
      <main className="glass-pane center-pane scroller">
        <section className="playlist-view-header" aria-label={selectedPlaylist.title}>
          <div
            className={`playlist-view-cover ${
              selectedPlaylist.pinnedLikes ? "library-thumb--likes" : ""
            }`}
            style={
              selectedPlaylist.pinnedLikes
                ? undefined
                : { background: selectedPlaylist.coverGradient }
            }
          >
            {selectedPlaylist.pinnedLikes && (
              <span
                className="material-symbol material-symbol--filled"
                style={{ fontSize: 34 }}
              >
                favorite
              </span>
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
              {formatPlaylistSubtitle(selectedPlaylist, count)}
            </p>
            <div className="playlist-view-actions">
              <button
                type="button"
                className="primary-cta"
                disabled={playlistTracks.length === 0}
                onClick={() => {
                  if (playlistTracks[0]) onPlayTrack(playlistTracks[0]);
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
          {playlistTracks.length > 0 ? (
            <div className="recent-list">
              {playlistTracks.map((track, idx) => (
                <TrackListRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isActive={track.id === currentTrackId}
                  playlist={selectedPlaylist}
                  onPlay={onPlayTrack}
                  onOpenMenu={onOpenTrackMenu}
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
        <div>
          <div className="hero-eyebrow">SINCRONIZADO CON YOUTUBE MUSIC</div>
          <h1 className="hero-title">Hecho para ti</h1>
          <p className="hero-subtitle">
            Mixes diarios y rotación personalizada según lo que escuchaste esta semana.
          </p>
        </div>

        <button type="button" className="primary-cta" onClick={() => onPlayMix()}>
          <img src={playIcon} width={15} height={15} alt="" />
          <span>Reproducir Mix</span>
        </button>
      </section>

      <section className="quick-grid" aria-label="Accesos rápidos">
        {QUICK_ACCESS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="quick-card"
            onClick={() => onSelectQuickItem(item)}
          >
            <div className="quick-card__cover" style={{ background: item.coverGradient }} />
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
          <button type="button" className="section-link" onClick={() => onPlayMix(TODAY_MIXES[0])}>
            Ver todo
          </button>
        </div>

        <div className="mixes-grid">
          {TODAY_MIXES.map((mix) => (
            <button
              key={mix.id}
              type="button"
              className="mix-card"
              onClick={() => onPlayMix(mix)}
            >
              <div className="mix-card__cover" style={{ background: mix.coverGradient }} />
              <div>
                <h3 className="mix-card__title">{mix.title}</h3>
                <span className="mix-card__sub">{mix.subtitle}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Escuchado recientemente">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <h2 className="section-title section-title--sm">Escuchado recientemente</h2>
        </div>

        <div className="recent-list">
          {tracks.slice(0, 5).map((track, idx) => (
            <TrackListRow
              key={track.id}
              track={track}
              index={idx}
              isActive={track.id === currentTrackId}
              playlist={null}
              onPlay={onPlayTrack}
              onOpenMenu={onOpenTrackMenu}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
