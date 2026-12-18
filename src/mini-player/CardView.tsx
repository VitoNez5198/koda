import { formatTime } from "../data/mockLibrary";
import { MiniCover } from "./MiniCover";
import { MiniProgressBar } from "./MiniProgressBar";
import { MiniPlayerViewProps } from "./types";

export function CardView({
  track,
  isPlaying,
  audioLoading,
  progressPct,
  currentTimeSec,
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
  const timeText = track
    ? `${formatTime(currentTimeSec)} / ${totalSec > 0 ? formatTime(totalSec) : "--:--"}`
    : "--:--";

  return (
    <div className="mp-shell mp-card">
      <div className="mp-only-active mp-card-top-actions">
        <button
          type="button"
          className="mp-icon-btn mp-icon-btn--sm"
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
          className="mp-icon-btn mp-icon-btn--sm"
          title="Ocultar mini reproductor"
          aria-label="Ocultar mini reproductor"
          onClick={onHide}
        >
          <span className="material-symbol" style={{ fontSize: 15 }}>
            close
          </span>
        </button>
      </div>

      <div className="mp-card-body">
        <div
          className="mp-card-art-wrap"
          onDoubleClick={onExpand}
          title="Doble clic para abrir Koda"
        >
          <div className="mp-card-halo" aria-hidden="true" />
          <div className="mp-card-art">
            <MiniCover
              thumbnailUrl={track?.thumbnailUrl}
              coverGradient={track?.coverGradient}
              iconSize={26}
            />
          </div>
        </div>

        <div className="mp-card-right">
          <div className="mp-card-meta">
            <div className="mp-title">{title}</div>
            <div className="mp-artist">{artist}</div>
          </div>

          <div className="mp-card-footer">
            <span className="mp-only-idle mp-time">{timeText}</span>

            <div className="mp-only-active mp-card-controls">
              <div className="mp-btn-group">
                <button
                  type="button"
                  className="mp-icon-btn mp-icon-btn--sm"
                  disabled={disabled}
                  title="Anterior"
                  aria-label="Anterior"
                  onClick={onPrev}
                >
                  <span className="material-symbol" style={{ fontSize: 17 }}>
                    skip_previous
                  </span>
                </button>
                <button
                  type="button"
                  className="mp-play-btn mp-play-btn--circle"
                  disabled={disabled}
                  title={isPlaying ? "Pausar" : "Reproducir"}
                  aria-label={isPlaying ? "Pausar" : "Reproducir"}
                  onClick={onTogglePlay}
                >
                  <span
                    className={`material-symbol ${audioLoading ? "mp-spin" : ""}`}
                    style={{ fontSize: 17 }}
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
                  <span className="material-symbol" style={{ fontSize: 17 }}>
                    skip_next
                  </span>
                </button>
              </div>

              <div className="mp-btn-group">
                <button
                  type="button"
                  className={`mp-icon-btn mp-icon-btn--sm ${queueOpen ? "mp-icon-btn--active" : ""}`}
                  title={queueOpen ? "Cerrar cola" : "Cola de reproducción"}
                  aria-label="Cola de reproducción"
                  aria-pressed={queueOpen}
                  onClick={onToggleQueue}
                >
                  <span className="material-symbol" style={{ fontSize: 16 }}>
                    queue_music
                  </span>
                </button>
                <button
                  type="button"
                  className={`mp-icon-btn mp-icon-btn--sm ${track?.isLiked ? "mp-icon-btn--liked" : ""}`}
                  disabled={disabled}
                  title={track?.isLiked ? "Quitar de Me gusta" : "Me gusta"}
                  aria-label="Me gusta"
                  onClick={onToggleLike}
                >
                  <span
                    className={`material-symbol ${track?.isLiked ? "material-symbol--filled" : ""}`}
                    style={{ fontSize: 16 }}
                  >
                    favorite
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <MiniProgressBar
        progressPct={progressPct}
        durationSec={totalSec}
        disabled={disabled}
        variant="bar"
        onSeekRatio={onSeekRatio}
      />
    </div>
  );
}
