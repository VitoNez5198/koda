import { useState } from "react";
import { RepeatMode } from "../data/appSettings";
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
  repeatMode: RepeatMode;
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
  repeatMode,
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
  const [draggingVolume, setDraggingVolume] = useState(false);
  const [dragProgressSec, setDragProgressSec] = useState<number | null>(null);

  const totalSec = durationSec > 0 ? durationSec : currentTrack.durationSec;
  const effectiveCurrentSec = dragProgressSec ?? currentTimeSec;
  const progressPct =
    totalSec > 0 ? Math.min(100, Math.max(0, (effectiveCurrentSec / totalSec) * 100)) : 0;

  const displayedVolume = isMuted ? 0 : volume;

  const ratioFromClientX = (el: HTMLElement, clientX: number): number => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const handleProgressPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || totalSec <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const sec = Math.round(ratioFromClientX(event.currentTarget, event.clientX) * totalSec);
    setDragProgressSec(sec);
  };

  const handleProgressPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragProgressSec === null || totalSec <= 0) return;
    const sec = Math.round(ratioFromClientX(event.currentTarget, event.clientX) * totalSec);
    setDragProgressSec(sec);
  };

  const handleProgressPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragProgressSec === null) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const sec =
      totalSec > 0
        ? Math.round(ratioFromClientX(event.currentTarget, event.clientX) * totalSec)
        : dragProgressSec;
    setDragProgressSec(null);
    onSeek(sec);
  };

  const handleProgressPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragProgressSec(null);
  };

  const handleProgressKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (totalSec <= 0) return;
    let nextSec: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      nextSec = Math.min(totalSec, Math.round(currentTimeSec) + 5);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      nextSec = Math.max(0, Math.round(currentTimeSec) - 5);
    } else if (event.key === "Home") {
      nextSec = 0;
    } else if (event.key === "End") {
      nextSec = totalSec;
    }
    if (nextSec !== null) {
      event.preventDefault();
      onSeek(nextSec);
    }
  };

  const handleVolumePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingVolume(true);
    onVolumeChange(Math.round(ratioFromClientX(event.currentTarget, event.clientX) * 100));
  };

  const handleVolumePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingVolume) return;
    onVolumeChange(Math.round(ratioFromClientX(event.currentTarget, event.clientX) * 100));
  };

  const handleVolumePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingVolume) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDraggingVolume(false);
  };

  const handleVolumeWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const delta = event.deltaY < 0 ? 5 : -5;
    const base = isMuted ? 0 : volume;
    onVolumeChange(Math.min(100, Math.max(0, base + delta)));
  };

  const handleVolumeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const base = isMuted ? 0 : volume;
    let nextVal: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      nextVal = Math.min(100, base + 5);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      nextVal = Math.max(0, base - 5);
    } else if (event.key === "Home") {
      nextVal = 0;
    } else if (event.key === "End") {
      nextVal = 100;
    }
    if (nextVal !== null) {
      event.preventDefault();
      onVolumeChange(nextVal);
    }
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
            className={`dock-icon-btn ${repeatMode !== "off" ? "dock-icon-btn--active" : ""}`}
            aria-label={
              repeatMode === "one"
                ? "Repitiendo esta canción"
                : repeatMode === "all"
                  ? "Repitiendo lista"
                  : "Repetir desactivado"
            }
            title={
              repeatMode === "one"
                ? "Repitiendo esta canción"
                : repeatMode === "all"
                  ? "Repitiendo lista"
                  : "Repetir"
            }
            aria-pressed={repeatMode !== "off"}
            onClick={onToggleRepeat}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              {repeatMode === "one" ? "repeat_one" : "repeat"}
            </span>
          </button>
        </div>

        <div className="progress-row">
          <span className="time-label">{formatTime(effectiveCurrentSec)}</span>
          <div
            className={`bar-track ${dragProgressSec !== null ? "bar-track--dragging" : ""}`}
            role="slider"
            aria-label="Progreso de la canción"
            aria-valuemin={0}
            aria-valuemax={totalSec}
            aria-valuenow={Math.floor(effectiveCurrentSec)}
            tabIndex={0}
            onPointerDown={handleProgressPointerDown}
            onPointerMove={handleProgressPointerMove}
            onPointerUp={handleProgressPointerUp}
            onPointerCancel={handleProgressPointerCancel}
            onKeyDown={handleProgressKeyDown}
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

        <div className="volume-wrap" onWheel={handleVolumeWheel}>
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
            className={`bar-track bar-track--volume ${draggingVolume ? "bar-track--dragging" : ""}`}
            role="slider"
            aria-label="Volumen"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={displayedVolume}
            title={`Volumen: ${displayedVolume}%`}
            tabIndex={0}
            onPointerDown={handleVolumePointerDown}
            onPointerMove={handleVolumePointerMove}
            onPointerUp={handleVolumePointerEnd}
            onPointerCancel={handleVolumePointerEnd}
            onKeyDown={handleVolumeKeyDown}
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
