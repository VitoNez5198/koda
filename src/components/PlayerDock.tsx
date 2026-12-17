import { Track, formatTime } from "../data/mockLibrary";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";
import { MarqueeText } from "./MarqueeText";

interface PlayerDockProps {
  currentTrack: Track;
  isPlaying: boolean;
  audioLoading: boolean;
  qualityLabel: string;
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: boolean;
  isLiked: boolean;
  expandedPlayerOpen: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onToggleExpandedPlayer: () => void;
  onOpenFullscreenLyrics: () => void;
}

export function PlayerDock({
  currentTrack,
  isPlaying,
  audioLoading,
  qualityLabel,
  currentTimeSec,
  durationSec,
  volume,
  isMuted,
  shuffle,
  repeat,
  isLiked,
  expandedPlayerOpen,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onToggleExpandedPlayer,
  onOpenFullscreenLyrics,
}: PlayerDockProps) {
  const totalSec = durationSec > 0 ? durationSec : currentTrack.durationSec;
  const progressPct =
    totalSec > 0 ? Math.min(100, Math.max(0, (currentTimeSec / totalSec) * 100)) : 0;

  const displayedVolume = isMuted ? 0 : volume;

  const handleBarSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    if (totalSec <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * totalSec));
  };

  const handleVolumeClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onVolumeChange(Math.round(ratio * 100));
  };

  return (
    <footer
      className="player-dock"
      aria-label="Controles de reproducción"
      onPointerMove={handleLiquidPointerMove}
      onPointerLeave={handleLiquidPointerLeave}
    >
      <div className="dock-left">
        <button
          type="button"
          className="dock-cover-btn"
          title={expandedPlayerOpen ? "Volver al inicio" : "Abrir reproductor en grande"}
          aria-label="Abrir reproductor en grande"
          onClick={onToggleExpandedPlayer}
        >
          <div
            className="dock-cover"
            style={{ background: currentTrack.coverGradient }}
          >
            {currentTrack.thumbnailUrl && (
              <img
                src={currentTrack.thumbnailUrl}
                alt={currentTrack.title}
                className="cover-img"
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        </button>

        <div className="dock-meta">
          <MarqueeText text={currentTrack.title} className="dock-title" />
          <MarqueeText text={currentTrack.artist} className="dock-artist" />
        </div>
      </div>

      <div className="dock-center">
        <div className="dock-controls">
          <button
            type="button"
            className={`dock-icon-btn ${shuffle ? "dock-icon-btn--active" : ""}`}
            aria-label="Aleatorio"
            aria-pressed={shuffle}
            onClick={onToggleShuffle}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              shuffle
            </span>
          </button>

          <button
            type="button"
            className="dock-icon-btn dock-icon-btn--main"
            aria-label="Anterior"
            onClick={onPrev}
          >
            <span className="material-symbol material-symbol--filled" style={{ fontSize: 22 }}>
              skip_previous
            </span>
          </button>

          <button
            type="button"
            className="dock-play-btn"
            aria-label={isPlaying ? "Pausar" : "Reproducir"}
            onClick={onTogglePlay}
          >
            <span
              className={`material-symbol ${
                audioLoading ? "spin-icon" : "material-symbol--filled"
              }`}
              style={{ fontSize: 22 }}
            >
              {audioLoading ? "progress_activity" : isPlaying ? "pause" : "play_arrow"}
            </span>
          </button>

          <button
            type="button"
            className="dock-icon-btn dock-icon-btn--main"
            aria-label="Siguiente"
            onClick={onNext}
          >
            <span className="material-symbol material-symbol--filled" style={{ fontSize: 22 }}>
              skip_next
            </span>
          </button>

          <button
            type="button"
            className={`dock-icon-btn ${repeat ? "dock-icon-btn--active" : ""}`}
            aria-label="Repetir"
            aria-pressed={repeat}
            onClick={onToggleRepeat}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              repeat
            </span>
          </button>
        </div>

        <div className="progress-row">
          <span className="time-label">{formatTime(currentTimeSec)}</span>
          <div
            className="bar-track"
            role="slider"
            aria-label="Progreso de la canción"
            aria-valuemin={0}
            aria-valuemax={totalSec}
            aria-valuenow={Math.floor(currentTimeSec)}
            tabIndex={0}
            onClick={handleBarSeek}
          >
            <div className="bar-fill" style={{ width: `${progressPct}%` }} />
            <span className="bar-thumb" style={{ left: `${progressPct}%` }} />
          </div>
          <span className="time-label time-label--end">
            {totalSec > 0 ? formatTime(totalSec) : "--:--"}
          </span>
        </div>
      </div>

      <div className="dock-right">
        <span className="quality-badge">{qualityLabel}</span>

        <div className="volume-wrap">
          <button
            type="button"
            className="dock-icon-btn"
            aria-label={isMuted || volume === 0 ? "Activar sonido" : "Silenciar"}
            onClick={onToggleMute}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              {isMuted || volume === 0 ? "volume_off" : "volume_up"}
            </span>
          </button>

          <div
            className="bar-track"
            role="slider"
            aria-label="Volumen"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={displayedVolume}
            tabIndex={0}
            onClick={handleVolumeClick}
          >
            <div
              className="bar-fill bar-fill--neutral"
              style={{ width: `${displayedVolume}%` }}
            />
            <span className="bar-thumb" style={{ left: `${displayedVolume}%` }} />
          </div>
        </div>

        <button
          type="button"
          className={`dock-like-btn ${isLiked ? "dock-like-btn--active" : ""}`}
          aria-label={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
          title={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
          onClick={onToggleLike}
        >
          <span
            className={`material-symbol ${isLiked ? "material-symbol--filled" : ""}`}
            style={{ fontSize: 18 }}
          >
            favorite
          </span>
        </button>

        <button
          type="button"
          className={`dock-expand-btn ${expandedPlayerOpen ? "dock-expand-btn--active" : ""}`}
          title={expandedPlayerOpen ? "Contraer reproductor" : "Reproductor en grande"}
          aria-label={expandedPlayerOpen ? "Contraer reproductor" : "Reproductor en grande"}
          aria-pressed={expandedPlayerOpen}
          onClick={onToggleExpandedPlayer}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="currentColor"
            aria-hidden="true"
          >
            {expandedPlayerOpen ? (
              <polygon points="6,2.5 11,9.5 1,9.5" />
            ) : (
              <polygon points="1,2.5 11,2.5 6,9.5" />
            )}
          </svg>
        </button>

        <button
          type="button"
          className="dock-icon-btn"
          title="Letras en pantalla completa"
          aria-label="Letras en pantalla completa"
          onClick={onOpenFullscreenLyrics}
        >
          <span className="material-symbol" style={{ fontSize: 19 }}>
            fullscreen
          </span>
        </button>
      </div>
    </footer>
  );
}
