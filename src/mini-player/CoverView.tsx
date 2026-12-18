import { MiniCover } from "./MiniCover";
import { MiniProgressBar } from "./MiniProgressBar";
import { MiniPlayerViewProps } from "./types";

export function CoverView({
  track,
  isPlaying,
  audioLoading,
  progressPct,
  durationSec,
  queueOpen,
  onToggleQueue,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleLike,
  onSeekRatio,
  onExpand,
  onHide,
}: MiniPlayerViewProps) {
  const title = track ? track.title : "Koda listo";
  const artist = track ? track.artist : "Abre Koda para reproducir";
  const disabled = !track;
  const totalSec = durationSec > 0 ? durationSec : track?.durationSec ?? 0;

  return (
    <div
      className="mp-shell mp-cover-mode"
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button, [data-no-drag]")) return;
        onExpand();
      }}
      title="Doble clic para abrir Koda"
    >
      <div className="mp-cover-bg">
        <MiniCover
          thumbnailUrl={track?.thumbnailUrl}
          coverGradient={track?.coverGradient}
          iconSize={42}
        />
      </div>

      <div
        className={`mp-only-active mp-cover-top-pill ${
          queueOpen ? "mp-cover-top-pill--pinned" : ""
        }`}
      >
        <button
          type="button"
          className={`mp-icon-btn mp-icon-btn--xs ${queueOpen ? "mp-icon-btn--active" : ""}`}
          title={queueOpen ? "Cerrar cola" : "Cola de reproducción"}
          aria-label="Cola de reproducción"
          aria-pressed={queueOpen}
          onClick={onToggleQueue}
        >
          <span className="material-symbol" style={{ fontSize: 15 }}>
            queue_music
          </span>
        </button>
        <button
          type="button"
          className={`mp-icon-btn mp-icon-btn--xs ${track?.isLiked ? "mp-icon-btn--liked" : ""}`}
          disabled={disabled}
          title={track?.isLiked ? "Quitar de Me gusta" : "Me gusta"}
          aria-label="Me gusta"
          onClick={onToggleLike}
        >
          <span
            className={`material-symbol ${track?.isLiked ? "material-symbol--filled" : ""}`}
            style={{ fontSize: 15 }}
          >
            favorite
          </span>
        </button>
        <button
          type="button"
          className="mp-icon-btn mp-icon-btn--xs"
          title="Abrir Koda"
          aria-label="Abrir Koda"
          onClick={onExpand}
        >
          <span className="material-symbol" style={{ fontSize: 15 }}>
            open_in_full
          </span>
        </button>
        <button
          type="button"
          className="mp-icon-btn mp-icon-btn--xs"
          title="Ocultar mini reproductor"
          aria-label="Ocultar mini reproductor"
          onClick={onHide}
        >
          <span className="material-symbol" style={{ fontSize: 15 }}>
            close
          </span>
        </button>
      </div>

      <div className="mp-cover-veil">
        <div className="mp-cover-text">
          <div className="mp-title mp-title--center">{title}</div>
          <div className="mp-artist mp-artist--center">{artist}</div>
        </div>

        <div className="mp-cover-controls">
          <button
            type="button"
            className="mp-icon-btn mp-icon-btn--sm"
            disabled={disabled}
            title="Anterior"
            aria-label="Anterior"
            onClick={onPrev}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              skip_previous
            </span>
          </button>
          <button
            type="button"
            className="mp-play-btn mp-play-btn--circle-lg"
            disabled={disabled}
            title={isPlaying ? "Pausar" : "Reproducir"}
            aria-label={isPlaying ? "Pausar" : "Reproducir"}
            onClick={onTogglePlay}
          >
            <span
              className={`material-symbol ${audioLoading ? "mp-spin" : ""}`}
              style={{ fontSize: 20 }}
            >
              {audioLoading
                ? "progress_activity"
                : isPlaying
                  ? "pause"
                  : "play_arrow"}
            </span>
          </button>
          <button
            type="button"
            className="mp-icon-btn mp-icon-btn--sm"
            disabled={disabled}
            title="Siguiente"
            aria-label="Siguiente"
            onClick={onNext}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              skip_next
            </span>
          </button>
        </div>
      </div>

      <MiniProgressBar
        progressPct={progressPct}
        durationSec={totalSec}
        disabled={disabled}
        variant="edge"
        onSeekRatio={onSeekRatio}
      />
    </div>
  );
}
