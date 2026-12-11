import { useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Track, formatTime } from "../data/mockLibrary";

interface PlayerDockProps {
  currentTrack: Track;
  isPlaying: boolean;
  currentTimeSec: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
}

export function PlayerDock({
  currentTrack,
  isPlaying,
  currentTimeSec,
  volume,
  isMuted,
  shuffle,
  repeat,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onToggleRepeat,
}: PlayerDockProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const progressPct =
    currentTrack.durationSec > 0
      ? Math.min(100, Math.max(0, (currentTimeSec / currentTrack.durationSec) * 100))
      : 0;

  const displayedVolume = isMuted ? 0 : volume;

  const handleBarSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * currentTrack.durationSec));
  };

  const handleVolumeClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onVolumeChange(Math.round(ratio * 100));
  };

  const toggleFullscreen = async () => {
    try {
      const win = getCurrentWindow();
      const next = !(await win.isFullscreen());
      await win.setFullscreen(next);
      setIsFullscreen(next);
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  return (
    <footer className="player-dock" aria-label="Controles de reproducción">
      <div className="dock-left">
        <div
          className="dock-cover"
          style={{ background: currentTrack.coverGradient }}
          aria-hidden="true"
        />
        <div style={{ minWidth: 0 }}>
          <div className="dock-title">{currentTrack.title}</div>
          <div className="dock-artist">{currentTrack.artist}</div>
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
            <span className="material-symbol material-symbol--filled" style={{ fontSize: 22 }}>
              {isPlaying ? "pause" : "play_arrow"}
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
            aria-valuemax={currentTrack.durationSec}
            aria-valuenow={currentTimeSec}
            tabIndex={0}
            onClick={handleBarSeek}
          >
            <div className="bar-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="time-label time-label--end">
            {formatTime(currentTrack.durationSec)}
          </span>
        </div>
      </div>

      <div className="dock-right">
        <span className="quality-badge">256 kbps AAC</span>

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
          </div>
        </div>

        <button
          type="button"
          className="dock-icon-btn"
          aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
          onClick={() => void toggleFullscreen()}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            {isFullscreen ? "close_fullscreen" : "open_in_full"}
          </span>
        </button>
      </div>
    </footer>
  );
}
