import { useEffect, useRef, useState } from "react";
import { LyricLine, PlaylistItem, Track, formatTime } from "../data/mockLibrary";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

type ExpandedTab = "queue" | "lyrics" | "playlist";

interface ExpandedPlayerViewProps {
  currentTrack: Track;
  isPlaying: boolean;
  audioLoading: boolean;
  qualityLabel: string;
  currentTimeSec: number;
  durationSec: number;
  shuffle: boolean;
  repeat: boolean;
  isLiked: boolean;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  lyricsSource: string;
  lyricsLoading: boolean;
  lyricOffsetSec: number;
  queue: Track[];
  playlistTitle: string;
  playlistTracks: Track[];
  activePlaylist: PlaylistItem | null;
  playlists: PlaylistItem[];
  playlistLoading: boolean;
  activeMenuTrackId: string | null;
  fullscreenOpen: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onShareTrack: (track: Track) => void;
  onChangeOffset: (delta: number) => void;
  onResetOffset: () => void;
  onOpenFullscreenLyrics: () => void;
  onSelectTrack: (track: Track) => void;
  onSelectPlaylist: (item: PlaylistItem) => void;
  onClearQueue: () => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
    inQueue: boolean,
  ) => void;
}

export function ExpandedPlayerView({
  currentTrack,
  isPlaying,
  audioLoading,
  qualityLabel,
  currentTimeSec,
  durationSec,
  shuffle,
  repeat,
  isLiked,
  lyrics,
  lyricsSynced,
  lyricsSource,
  lyricsLoading,
  lyricOffsetSec,
  queue,
  playlistTitle,
  playlistTracks,
  activePlaylist,
  playlists,
  playlistLoading,
  activeMenuTrackId,
  fullscreenOpen,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onShareTrack,
  onChangeOffset,
  onResetOffset,
  onOpenFullscreenLyrics,
  onSelectTrack,
  onSelectPlaylist,
  onClearQueue,
  onOpenTrackMenu,
}: ExpandedPlayerViewProps) {
  const [activeTab, setActiveTab] = useState<ExpandedTab>("queue");
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLParagraphElement | null>(null);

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
    if (activeTab !== "lyrics" || activeLyricIndex < 0) return;
    const container = lyricsScrollRef.current;
    const el = activeLineRef.current;
    if (!container || !el) return;

    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
  }, [activeLyricIndex, activeTab, currentTrack.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !fullscreenOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenOpen, onClose]);

  const handleBarSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    if (totalSec <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * totalSec));
  };

  const formattedOffset =
    lyricOffsetSec === 0
      ? "0.0s"
      : `${lyricOffsetSec > 0 ? "+" : ""}${lyricOffsetSec.toFixed(1)}s`;

  const renderTrackRows = (items: Track[], playlist: PlaylistItem | null, inQueue: boolean) => (
    <div className="recent-list">
      {items.map((track, idx) => {
        const isCurrent = track.id === currentTrack.id;
        const isMenuOpen = track.id === activeMenuTrackId;
        return (
          <div
            key={`${track.id}-${idx}`}
            role="button"
            tabIndex={0}
            className={`track-row ${isCurrent ? "track-row--active" : ""} ${
              isMenuOpen ? "track-row--menu-open" : ""
            }`}
            onClick={() => onSelectTrack(track)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectTrack(track);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenTrackMenu(e, track, playlist, inQueue);
            }}
          >
            <div className="track-row__left">
              <span className="track-row__index">{idx + 1}</span>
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
                  onOpenTrackMenu(e, track, playlist, inQueue);
                }}
              >
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  more_horiz
                </span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <main className="expanded-player" aria-label="Reproductor en grande">
      <div className="expanded-player-grid">
        <section
          className="glass-pane expanded-stage-card"
          onPointerMove={handleLiquidPointerMove}
          onPointerLeave={handleLiquidPointerLeave}
        >
          <div className="expanded-stage-top">
            <div className="expanded-source-group">
              <span className="now-label">REPRODUCIENDO AHORA</span>
              <span className="expanded-source-pill">
                {currentTrack.playlistName || playlistTitle}
              </span>
            </div>

            <button
              type="button"
              className="secondary-pill-btn expanded-collapse-btn"
              title="Minimizar reproductor (Esc)"
              onClick={onClose}
            >
              <span className="material-symbol" style={{ fontSize: 16 }}>
                close_fullscreen
              </span>
              <span>Minimizar</span>
            </button>
          </div>

          <div className="expanded-stage-center">
            <div
              className="expanded-cover"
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

            <div className="expanded-track-head">
              <div className="expanded-track-meta">
                <h1 className="expanded-track-title">{currentTrack.title}</h1>
                <div className="expanded-track-artist">{currentTrack.artist}</div>
              </div>

              <div className="expanded-quick-actions">
                <button
                  type="button"
                  className={`circle-btn expanded-icon-pill ${
                    isLiked ? "like-btn--active" : ""
                  }`}
                  aria-label={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
                  title={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
                  onClick={onToggleLike}
                >
                  <span
                    className={`material-symbol ${
                      isLiked ? "material-symbol--filled" : ""
                    }`}
                    style={{ fontSize: 20 }}
                  >
                    favorite
                  </span>
                </button>

                <button
                  type="button"
                  className="circle-btn expanded-icon-pill"
                  aria-label="Compartir enlace"
                  title="Compartir enlace"
                  onClick={() => onShareTrack(currentTrack)}
                >
                  <span className="material-symbol" style={{ fontSize: 18 }}>
                    share
                  </span>
                </button>

                <button
                  type="button"
                  className="circle-btn expanded-icon-pill"
                  aria-label="Letras en pantalla completa"
                  title="Letras en pantalla completa"
                  onClick={onOpenFullscreenLyrics}
                >
                  <span className="material-symbol" style={{ fontSize: 18 }}>
                    fullscreen
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="expanded-controls-box">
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

            <div className="expanded-transport-row">
              <span className="quality-badge">{qualityLabel}</span>

              <div className="dock-controls">
                <button
                  type="button"
                  className={`dock-icon-btn ${shuffle ? "dock-icon-btn--active" : ""}`}
                  aria-label="Aleatorio"
                  aria-pressed={shuffle}
                  onClick={onToggleShuffle}
                >
                  <span className="material-symbol" style={{ fontSize: 20 }}>
                    shuffle
                  </span>
                </button>

                <button
                  type="button"
                  className="dock-icon-btn dock-icon-btn--main"
                  aria-label="Anterior"
                  onClick={onPrev}
                >
                  <span
                    className="material-symbol material-symbol--filled"
                    style={{ fontSize: 26 }}
                  >
                    skip_previous
                  </span>
                </button>

                <button
                  type="button"
                  className="dock-play-btn expanded-play-btn"
                  aria-label={isPlaying ? "Pausar" : "Reproducir"}
                  onClick={onTogglePlay}
                >
                  <span
                    className={`material-symbol ${
                      audioLoading ? "spin-icon" : "material-symbol--filled"
                    }`}
                    style={{ fontSize: 26 }}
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
                  <span
                    className="material-symbol material-symbol--filled"
                    style={{ fontSize: 26 }}
                  >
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
                  <span className="material-symbol" style={{ fontSize: 20 }}>
                    repeat
                  </span>
                </button>
              </div>

              <button
                type="button"
                className="lyrics-action-btn"
                onClick={onOpenFullscreenLyrics}
              >
                <span className="material-symbol" style={{ fontSize: 15 }}>
                  lyrics
                </span>
                <span>Pantalla completa</span>
              </button>
            </div>
          </div>
        </section>

        <section
          className="glass-pane expanded-panel-card"
          onPointerMove={handleLiquidPointerMove}
          onPointerLeave={handleLiquidPointerLeave}
        >
          <div className="expanded-panel-head">
            <div className="expanded-tabs" role="tablist" aria-label="Panel del reproductor">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "queue"}
                className={`segmented-tab ${
                  activeTab === "queue" ? "segmented-tab--active" : ""
                }`}
                onClick={() => setActiveTab("queue")}
              >
                Cola ({queue.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "lyrics"}
                className={`segmented-tab ${
                  activeTab === "lyrics" ? "segmented-tab--active" : ""
                }`}
                onClick={() => setActiveTab("lyrics")}
              >
                Letras
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "playlist"}
                className={`segmented-tab ${
                  activeTab === "playlist" ? "segmented-tab--active" : ""
                }`}
                onClick={() => setActiveTab("playlist")}
              >
                Lista
              </button>
            </div>

            {activeTab === "queue" && queue.length > 0 && (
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

            {activeTab === "lyrics" && lyricsSynced && (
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

            {activeTab === "playlist" && (
              <span className="expanded-count-label">
                {playlistTracks.length}{" "}
                {playlistTracks.length === 1 ? "pista" : "pistas"}
              </span>
            )}
          </div>

          {activeTab === "queue" && (
            <div className="expanded-panel-body scroller">
              {queue.length === 0 ? (
                <div className="panel-empty-hint">
                  <span className="material-symbol" style={{ fontSize: 28 }}>
                    queue_music
                  </span>
                  <span>La cola de reproducción está vacía.</span>
                </div>
              ) : (
                renderTrackRows(queue, null, true)
              )}
            </div>
          )}

          {activeTab === "lyrics" && (
            <>
              <div ref={lyricsScrollRef} className="expanded-lyrics-scroll scroller">
                {lyricsLoading ? (
                  <div className="panel-empty-hint">
                    <span className="material-symbol spin-icon" style={{ fontSize: 24 }}>
                      progress_activity
                    </span>
                    <span>Cargando letras sincronizadas…</span>
                  </div>
                ) : lyrics.length === 0 ? (
                  <div className="panel-empty-hint">
                    <span className="material-symbol" style={{ fontSize: 28 }}>
                      lyrics
                    </span>
                    <span>Esta pista no tiene letra disponible.</span>
                  </div>
                ) : (
                  lyrics.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    const isUpcoming =
                      activeLyricIndex >= 0 ? idx === activeLyricIndex + 1 : true;
                    return (
                      <p
                        key={`${line.timeSec}-${idx}`}
                        ref={isActive ? activeLineRef : null}
                        onClick={() => {
                          if (lyricsSynced) onSeek(line.timeSec);
                        }}
                        className={`expanded-lyric-line ${
                          isActive
                            ? "expanded-lyric-line--active"
                            : isUpcoming
                              ? "expanded-lyric-line--upcoming"
                              : ""
                        } ${lyricsSynced ? "lyric-line--clickable" : ""}`}
                      >
                        {line.text}
                      </p>
                    );
                  })
                )}
              </div>

              <div className="lyrics-footer-row">
                <span className="lyrics-footer">
                  {lyricsSource || "Letras · YouTube Music"}
                </span>
                <button
                  type="button"
                  className="lyrics-action-btn"
                  onClick={onOpenFullscreenLyrics}
                >
                  <span className="material-symbol" style={{ fontSize: 15 }}>
                    open_in_full
                  </span>
                  <span>Pantalla completa</span>
                </button>
              </div>
            </>
          )}

          {activeTab === "playlist" && (
            <>
              {playlists.length > 0 && (
                <div className="expanded-playlist-chips scroller" role="list">
                  {playlists.slice(0, 12).map((pl) => {
                    const isSelected = activePlaylist?.id === pl.id;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        className={`search-chip ${
                          isSelected ? "search-chip--active" : ""
                        }`}
                        onClick={() => onSelectPlaylist(pl)}
                      >
                        {pl.title}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="expanded-panel-body scroller">
                {playlistLoading ? (
                  <div className="panel-empty-hint">
                    <span className="material-symbol spin-icon" style={{ fontSize: 24 }}>
                      progress_activity
                    </span>
                    <span>Cargando canciones de {playlistTitle}…</span>
                  </div>
                ) : playlistTracks.length === 0 ? (
                  <div className="panel-empty-hint">
                    <span className="material-symbol" style={{ fontSize: 28 }}>
                      library_music
                    </span>
                    <span>Selecciona una playlist para ver sus canciones aquí.</span>
                  </div>
                ) : (
                  renderTrackRows(playlistTracks, activePlaylist, false)
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
