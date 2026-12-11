import playIcon from "../assets/icons/play.svg";
import {
  MixCard,
  PlaylistItem,
  QUICK_ACCESS,
  TODAY_MIXES,
  Track,
  formatTime,
} from "../data/mockLibrary";

interface HomeViewProps {
  tracks: Track[];
  currentTrackId: string;
  onPlayTrack: (track: Track) => void;
  onPlayMix: (mix?: MixCard) => void;
  onSelectQuickItem: (item: PlaylistItem) => void;
}

export function HomeView({
  tracks,
  currentTrackId,
  onPlayTrack,
  onPlayMix,
  onSelectQuickItem,
}: HomeViewProps) {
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
          {tracks.slice(0, 4).map((track, idx) => {
            const isActive = track.id === currentTrackId;
            return (
              <button
                key={track.id}
                type="button"
                className={`track-row ${isActive ? "track-row--active" : ""}`}
                onClick={() => onPlayTrack(track)}
              >
                <div className="track-row__left">
                  <span className="track-row__index">{idx + 1}</span>
                  <div
                    className="track-row__thumb"
                    style={{ background: track.coverGradient }}
                  />
                  <div className="track-row__info">
                    <span className="track-row__title">{track.title}</span>
                    <span className="track-row__artist">{track.artist}</span>
                  </div>
                </div>
                <span className="track-row__duration">{formatTime(track.durationSec)}</span>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
