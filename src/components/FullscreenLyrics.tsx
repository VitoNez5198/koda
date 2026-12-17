import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { LyricLine, Track, formatTime } from "../data/mockLibrary";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";
import { MarqueeText } from "./MarqueeText";

interface FullscreenLyricsProps {
  currentTrack: Track;
  isPlaying: boolean;
  audioLoading: boolean;
  currentTimeSec: number;
  durationSec: number;
  isLiked: boolean;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  lyricsSource: string;
  lyricsLoading: boolean;
  lyricOffsetSec: number;
  queue: Track[];
  currentQueueIndex: number;
  playlistTitle?: string;
  playlistTracks?: Track[];
  onChangeOffset: (delta: number) => void;
  onResetOffset: () => void;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleLike: () => void;
  onSelectQueueTrack: (track: Track, queueIdx: number) => void;
  onSelectPlaylistTrack?: (
    track: Track,
    contextTracks: Track[],
    index: number,
  ) => void;
  onClearQueue: () => void;
}

export function FullscreenLyrics({
  currentTrack,
  isPlaying,
  audioLoading,
  currentTimeSec,
  durationSec,
  isLiked,
  lyrics,
  lyricsSynced,
  lyricsSource,
  lyricsLoading,
  lyricOffsetSec,
  queue,
  currentQueueIndex,
  playlistTitle,
  playlistTracks = [],
  onChangeOffset,
  onResetOffset,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleLike,
  onSelectQueueTrack,
  onSelectPlaylistTrack,
  onClearQueue,
}: FullscreenLyricsProps) {
  const [winFullscreen, setWinFullscreen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"queue" | "playlist">("queue");
  const queueScrollRef = useRef<HTMLDivElement | null>(null);
  const activeQueueRowRef = useRef<HTMLButtonElement | null>(null);

  const totalSec = durationSec > 0 ? durationSec : currentTrack.durationSec;
  const progressPct =
    totalSec > 0 ? Math.min(100, Math.max(0, (currentTimeSec / totalSec) * 100)) : 0;

  const activeLyricIndex =
    lyrics.length === 0 || !lyricsSynced
      ? -1
      : lyrics.reduce((best, line, idx) => {
          if (currentTimeSec + lyricOffsetSec >= line.timeSec) return idx;
          return best;
        }, -1);

  useEffect(() => {
    try {
      const win = getCurrentWindow();
      void win.isMaximized().then(setWinFullscreen).catch(() => {});
    } catch {
      // Ejecutando fuera de Tauri
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!drawerOpen || drawerTab !== "queue") return;
    const container = queueScrollRef.current;
    const el = activeQueueRowRef.current;
    if (!container || !el) return;

    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
  }, [currentQueueIndex, currentTrack.id, drawerOpen, drawerTab, queue.length]);

  const handleBarSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * totalSec));
  };

  const toggleNativeFullscreen = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setWinFullscreen(await win.isMaximized());
    } catch {
      setWinFullscreen((prev) => !prev);
    }
  };

  const prevLine = activeLyricIndex > 0 ? lyrics[activeLyricIndex - 1] : null;
  const currentLine = activeLyricIndex >= 0 ? lyrics[activeLyricIndex] : null;
  const nextLine =
    activeLyricIndex >= 0
      ? lyrics[activeLyricIndex + 1] ?? null
      : lyrics[0] ?? null;

  const formattedOffset =
    lyricOffsetSec === 0
      ? "0.0s"
      : `${lyricOffsetSec > 0 ? "+" : ""}${lyricOffsetSec.toFixed(1)}s`;

  return (
    <div
      className="fs-lyrics-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Letras en pantalla completa"
    >
      <div
        className="fs-lyrics-bg"
        aria-hidden="true"
        style={
          currentTrack.thumbnailUrl
            ? {
                backgroundImage: `url("${currentTrack.thumbnailUrl}")`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : { background: currentTrack.coverGradient }
        }
      />
      <div className="fs-lyrics-scrim" aria-hidden="true" />

      <div className="fs-lyrics-topbar">
        <div className="fs-lyrics-badge">
          <span className="status-dot" />
          <span>{lyricsSynced ? "LETRAS SINCRONIZADAS" : "LETRA DE LA CANCIÓN"}</span>
        </div>

        <div className="fs-lyrics-top-actions">
          {lyricsSynced && (
            <div className="fs-sync-pill" title="Ajustar sincronización de letra">
              <button
                type="button"
                className="fs-sync-btn"
                aria-label="Atrasar letra 0.5 segundos"
                onClick={() => onChangeOffset(-0.5)}
              >
                -0.5s
              </button>
              <button
                type="button"
                className="fs-sync-value"
                title="Restablecer sincronización"
                onClick={onResetOffset}
              >
                {formattedOffset}
              </button>
              <button
                type="button"
                className="fs-sync-btn"
                aria-label="Adelantar letra 0.5 segundos"
                onClick={() => onChangeOffset(0.5)}
              >
                +0.5s
              </button>
            </div>
          )}

          <button
            type="button"
            className="secondary-pill-btn fs-top-btn"
            onClick={() => void toggleNativeFullscreen()}
          >
            <span className="material-symbol" style={{ fontSize: 16 }}>
              {winFullscreen ? "close_fullscreen" : "fullscreen"}
            </span>
            <span>{winFullscreen ? "Restaurar ventana" : "Maximizar ventana"}</span>
          </button>

          <button
            type="button"
            className="circle-btn"
            aria-label="Cerrar letras en pantalla completa"
            title="Cerrar (Esc)"
            onClick={onClose}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              close
            </span>
          </button>
        </div>
      </div>

      <div className={`fs-lyrics-grid ${drawerOpen ? "fs-lyrics-grid--with-drawer" : ""}`}>
        <section
          className="fs-lyrics-track-card"
          onPointerMove={handleLiquidPointerMove}
          onPointerLeave={handleLiquidPointerLeave}
        >
          <div
            className="fs-lyrics-cover"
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

          <div className="fs-lyrics-meta-row">
            <div style={{ flex: "1 1 auto", minWidth: 0 }}>
              <MarqueeText as="h1" text={currentTrack.title} className="fs-lyrics-title" />
              <MarqueeText text={currentTrack.artist} className="fs-lyrics-artist" />
            </div>

            <button
              type="button"
              className={`like-btn ${isLiked ? "like-btn--active" : ""}`}
              aria-label={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
              onClick={onToggleLike}
            >
              <span
                className={`material-symbol ${isLiked ? "material-symbol--filled" : ""}`}
                style={{ fontSize: 24 }}
              >
                favorite
              </span>
            </button>
          </div>

          <div className="progress-row" style={{ width: "100%" }}>
            <span className="time-label">{formatTime(currentTimeSec)}</span>
            <div
              className="bar-track"
              role="slider"
              aria-label="Progreso"
              aria-valuemin={0}
              aria-valuemax={totalSec}
              aria-valuenow={Math.floor(currentTimeSec)}
              tabIndex={0}
              onClick={handleBarSeek}
            >
              <div className="bar-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="time-label time-label--end">{formatTime(totalSec)}</span>
          </div>

          <div className="dock-controls">
            <button
              type="button"
              className="dock-icon-btn dock-icon-btn--main"
              aria-label="Anterior"
              onClick={onPrev}
            >
              <span className="material-symbol material-symbol--filled" style={{ fontSize: 28 }}>
                skip_previous
              </span>
            </button>

            <button
              type="button"
              className="dock-play-btn"
              style={{ width: 52, height: 52 }}
              aria-label={isPlaying ? "Pausar" : "Reproducir"}
              onClick={onTogglePlay}
            >
              <span
                className={`material-symbol ${
                  audioLoading ? "spin-icon" : "material-symbol--filled"
                }`}
                style={{ fontSize: 28 }}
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
              <span className="material-symbol material-symbol--filled" style={{ fontSize: 28 }}>
                skip_next
              </span>
            </button>
          </div>

          <div className="fs-lyrics-source">
            {lyricsSource || "YouTube Music"}
          </div>
        </section>

        <section
          className={`fs-lyrics-stage ${lyricsSynced ? "fs-lyrics-stage--spotlight" : "scroller"}`}
          aria-label="Versos"
        >
          {lyricsLoading ? (
            <div className="fs-lyrics-empty">
              <span className="material-symbol spin-icon" style={{ fontSize: 32 }}>
                progress_activity
              </span>
              <p>Cargando letras sincronizadas…</p>
            </div>
          ) : lyrics.length === 0 ? (
            <div className="fs-lyrics-empty">
              <span className="material-symbol" style={{ fontSize: 36 }}>
                lyrics
              </span>
              <p>Esta pista no tiene letra disponible.</p>
            </div>
          ) : lyricsSynced ? (
            <div key={activeLyricIndex} className="fs-spotlight-stack">
              <div className="fs-spotlight-slot">
                {prevLine && (
                  <button
                    type="button"
                    className="fs-spotlight-line fs-spotlight-line--prev"
                    onClick={() => onSeek(prevLine.timeSec)}
                  >
                    {prevLine.text}
                  </button>
                )}
              </div>

              <div className="fs-spotlight-slot">
                {currentLine ? (
                  <p className="fs-spotlight-line fs-spotlight-line--current">
                    {currentLine.text}
                  </p>
                ) : (
                  <p className="fs-spotlight-line fs-spotlight-line--intro">
                    • • •
                  </p>
                )}
              </div>

              <div className="fs-spotlight-slot">
                {nextLine && (
                  <button
                    type="button"
                    className="fs-spotlight-line fs-spotlight-line--next"
                    onClick={() => onSeek(nextLine.timeSec)}
                  >
                    {nextLine.text}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="fs-lyrics-lines">
              {lyrics.map((line, idx) => (
                <p key={`${line.timeSec}-${idx}`} className="fs-lyrics-line">
                  {line.text}
                </p>
              ))}
            </div>
          )}
        </section>

        {drawerOpen && (
          <aside className="fs-queue-drawer" aria-label="Lista de reproducción">
            <div className="fs-queue-drawer__head">
              <div className="segmented-tabs" role="tablist" aria-label="Cola y lista">
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === "queue"}
                  className={`segmented-tab ${
                    drawerTab === "queue" ? "segmented-tab--active" : ""
                  }`}
                  onClick={() => setDrawerTab("queue")}
                >
                  Cola ({queue.length})
                </button>
                {playlistTracks.length > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === "playlist"}
                    className={`segmented-tab ${
                      drawerTab === "playlist" ? "segmented-tab--active" : ""
                    }`}
                    onClick={() => setDrawerTab("playlist")}
                  >
                    Lista
                  </button>
                )}
              </div>

              <button
                type="button"
                className="circle-btn"
                title="Ocultar lista"
                aria-label="Ocultar lista"
                onClick={() => setDrawerOpen(false)}
              >
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  chevron_right
                </span>
              </button>
            </div>

            {drawerTab === "playlist" && playlistTracks.length > 0 ? (
              <>
                {playlistTitle && (
                  <div className="fs-queue-drawer__sub">{playlistTitle}</div>
                )}
                <div className="fs-queue-drawer__list scroller">
                  {playlistTracks.map((track, idx) => {
                    const isCurrent = track.id === currentTrack.id;
                    return (
                      <button
                        key={`${track.id}-${idx}`}
                        type="button"
                        className={`fs-queue-drawer__row ${
                          isCurrent ? "fs-queue-drawer__row--active" : ""
                        }`}
                        onClick={() =>
                          onSelectPlaylistTrack
                            ? onSelectPlaylistTrack(track, playlistTracks, idx)
                            : onSelectQueueTrack(track, idx)
                        }
                      >
                        <div
                          className="queue-item__cover"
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
                        <div className="queue-item__meta">
                          <div className="queue-item__title">{track.title}</div>
                          <div className="queue-item__artist">{track.artist}</div>
                        </div>
                        {track.durationSec > 0 && (
                          <span className="queue-item__duration">
                            {formatTime(track.durationSec)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div ref={queueScrollRef} className="fs-queue-drawer__list scroller">
                  {queue.length === 0 ? (
                    <div className="panel-empty-hint">
                      <span className="material-symbol" style={{ fontSize: 22 }}>
                        queue_music
                      </span>
                      <span>La cola de reproducción está vacía.</span>
                    </div>
                  ) : (
                    queue.map((track, idx) => {
                      const hasValidIdx =
                        currentQueueIndex >= 0 && currentQueueIndex < queue.length;
                      const isCurrent = hasValidIdx
                        ? idx === currentQueueIndex
                        : track.id === currentTrack.id;
                      return (
                        <button
                          key={`${track.id}-${idx}`}
                          ref={isCurrent ? activeQueueRowRef : undefined}
                          type="button"
                          className={`fs-queue-drawer__row ${
                            isCurrent ? "fs-queue-drawer__row--active" : ""
                          }`}
                          onClick={() => onSelectQueueTrack(track, idx)}
                        >
                          <div
                            className="queue-item__cover"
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
                          <div className="queue-item__meta">
                            <div className="queue-item__title">{track.title}</div>
                            <div className="queue-item__artist">{track.artist}</div>
                          </div>
                          {track.durationSec > 0 && (
                            <span className="queue-item__duration">
                              {formatTime(track.durationSec)}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="fs-queue-drawer__foot">
                  <span>
                    {queue.length === 1
                      ? "1 pista en la cola"
                      : `${queue.length} pistas en la cola`}
                  </span>
                  {queue.length > 0 && (
                    <button
                      type="button"
                      className="queue-clear-btn"
                      title="Vaciar cola de reproducción"
                      onClick={onClearQueue}
                    >
                      <span className="material-symbol" style={{ fontSize: 15 }}>
                        delete_sweep
                      </span>
                      <span>Limpiar</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {!drawerOpen && (
        <button
          type="button"
          className="fs-queue-edge-tab"
          title="Desplegar lista de reproducción"
          aria-label="Desplegar lista de reproducción"
          onClick={() => setDrawerOpen(true)}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            chevron_left
          </span>
          <span className="material-symbol" style={{ fontSize: 17 }}>
            queue_music
          </span>
          <span className="fs-queue-edge-tab__label">Lista</span>
        </button>
      )}
    </div>
  );
}
