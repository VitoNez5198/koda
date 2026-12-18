import { useEffect, useRef, useState } from "react";
import { LyricLine, PlaylistItem, Track, formatTime, isTrackLiked } from "../data/mockLibrary";
import { YtmTrackInfo } from "../services/ytmusic";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";
import { TrackInfoCard } from "./TrackInfoCard";

type ExpandedTab = "queue" | "lyrics" | "playlist";

interface ExpandedPlayerViewProps {
  currentTrack: Track;
  currentTimeSec: number;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  lyricsSource: string;
  lyricsLoading: boolean;
  lyricOffsetSec: number;
  queue: Track[];
  currentQueueIndex: number;
  playlistTitle: string;
  playlistTracks: Track[];
  activePlaylist: PlaylistItem | null;
  playlists: PlaylistItem[];
  playlistLoading: boolean;
  likedSet: Set<string>;
  activeMenuTrackId: string | null;
  fullscreenOpen: boolean;
  qualityLabel: string;
  trackInfo: YtmTrackInfo | null;
  trackInfoLoading: boolean;
  onClose: () => void;
  onSeek: (sec: number) => void;
  onChangeOffset: (delta: number) => void;
  onResetOffset: () => void;
  onOpenFullscreenLyrics: () => void;
  onRequestTrackInfo: (track: Track) => void;
  onGoToArtist: (track: Track, browseId?: string, name?: string) => void;
  onGoToAlbum: (track: Track, browseId?: string, name?: string) => void;
  onOpenExternalUrl: (url: string) => void;
  onSelectQueueTrack: (track: Track, queueIdx: number) => void;
  onSelectPlaylistTrack: (track: Track, contextTracks: Track[], index?: number) => void;
  onSelectPlaylist: (item: PlaylistItem) => void;
  onClearQueue: () => void;
  onToggleLike: (track: Track) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
    inQueue: boolean,
  ) => void;
}

export function ExpandedPlayerView({
  currentTrack,
  currentTimeSec,
  lyrics,
  lyricsSynced,
  lyricsSource,
  lyricsLoading,
  lyricOffsetSec,
  queue,
  currentQueueIndex,
  playlistTitle,
  playlistTracks,
  activePlaylist,
  playlists,
  playlistLoading,
  likedSet,
  activeMenuTrackId,
  fullscreenOpen,
  qualityLabel,
  trackInfo,
  trackInfoLoading,
  onClose,
  onSeek,
  onChangeOffset,
  onResetOffset,
  onOpenFullscreenLyrics,
  onRequestTrackInfo,
  onGoToArtist,
  onGoToAlbum,
  onOpenExternalUrl,
  onSelectQueueTrack,
  onSelectPlaylistTrack,
  onSelectPlaylist,
  onClearQueue,
  onToggleLike,
  onOpenTrackMenu,
}: ExpandedPlayerViewProps) {
  const [activeTab, setActiveTab] = useState<ExpandedTab>("queue");
  const [infoOpen, setInfoOpen] = useState(false);
  const infoTriggerRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLParagraphElement | null>(null);
  const queueScrollRef = useRef<HTMLDivElement | null>(null);
  const activeQueueRowRef = useRef<HTMLDivElement | null>(null);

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
    if (activeTab !== "queue") return;
    const container = queueScrollRef.current;
    const el = activeQueueRowRef.current;
    if (!container || !el) return;

    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
  }, [currentQueueIndex, currentTrack.id, activeTab, queue.length]);

  useEffect(() => {
    if (infoOpen) {
      onRequestTrackInfo(currentTrack);
    }
  }, [infoOpen, currentTrack, onRequestTrackInfo]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !fullscreenOpen) {
        if (infoOpen) {
          setInfoOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenOpen, infoOpen, onClose]);

  const formattedOffset =
    lyricOffsetSec === 0
      ? "0.0s"
      : `${lyricOffsetSec > 0 ? "+" : ""}${lyricOffsetSec.toFixed(1)}s`;

  const renderQueueRows = (
    items: Track[],
    playlist: PlaylistItem | null,
    inQueue: boolean,
  ) => (
    <div ref={inQueue ? queueScrollRef : undefined} className="expanded-queue-list scroller">
      {items.map((track, idx) => {
        const hasValidIdx =
          inQueue && currentQueueIndex >= 0 && currentQueueIndex < items.length;
        const isCurrent = hasValidIdx
          ? idx === currentQueueIndex
          : track.id === currentTrack.id;
        const isMenuOpen = track.id === activeMenuTrackId;
        const handleActivate = () => {
          if (inQueue) {
            onSelectQueueTrack(track, idx);
          } else {
            onSelectPlaylistTrack(track, items, idx);
          }
        };
        return (
          <div
            key={`${track.id}-${idx}`}
            ref={inQueue && isCurrent ? activeQueueRowRef : undefined}
            role="button"
            tabIndex={0}
            className={`expanded-queue-row ${
              isCurrent ? "expanded-queue-row--active" : ""
            } ${isMenuOpen ? "track-row--menu-open" : ""}`}
            onClick={handleActivate}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleActivate();
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenTrackMenu(e, track, playlist, inQueue);
            }}
          >
            <div
              className="expanded-queue-row__cover"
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
              {isCurrent && (
                <span className="expanded-queue-row__play-badge" aria-hidden="true">
                  <span
                    className="material-symbol material-symbol--filled"
                    style={{ fontSize: 18 }}
                  >
                    play_arrow
                  </span>
                </span>
              )}
            </div>

            <div className="expanded-queue-row__meta">
              <div className="expanded-queue-row__title">{track.title}</div>
              <div className="expanded-queue-row__artist">{track.artist}</div>
            </div>

            <div className="track-row__actions">
              {(() => {
                const liked = isTrackLiked(likedSet, track);
                return (
                  <button
                    type="button"
                    className={`track-like-btn ${liked ? "track-like-btn--active" : ""}`}
                    aria-label={liked ? `Quitar ${track.title} de Me gusta` : `Guardar ${track.title} en Me gusta`}
                    title={liked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLike(track);
                    }}
                  >
                    <span
                      className={`material-symbol ${liked ? "material-symbol--filled" : ""}`}
                      style={{ fontSize: 17 }}
                    >
                      favorite
                    </span>
                  </button>
                );
              })()}
              {track.durationSec > 0 && (
                <span className="track-row__duration">
                  {formatTime(track.durationSec)}
                </span>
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
    <>
      <main className="expanded-artwork-stage" aria-label="Carátula en grande">
        <button
          ref={infoTriggerRef}
          type="button"
          className={`expanded-info-btn ${infoOpen ? "expanded-info-btn--active" : ""}`}
          aria-label="Información de la pista"
          aria-expanded={infoOpen}
          title="Información del artista, álbum y género"
          onClick={() => {
            const next = !infoOpen;
            setInfoOpen(next);
            if (next) onRequestTrackInfo(currentTrack);
          }}
        >
          <span className="material-symbol" style={{ fontSize: 19 }}>
            info
          </span>
        </button>

        {infoOpen && (
          <TrackInfoCard
            track={currentTrack}
            info={trackInfo}
            loading={trackInfoLoading}
            qualityLabel={qualityLabel}
            variant="popover"
            ignoreOutsideRef={infoTriggerRef}
            onClose={() => setInfoOpen(false)}
            onGoToArtist={(t, bid, name) => {
              setInfoOpen(false);
              onGoToArtist(t, bid, name);
            }}
            onGoToAlbum={(t, bid, name) => {
              setInfoOpen(false);
              onGoToAlbum(t, bid, name);
            }}
            onOpenExternalUrl={onOpenExternalUrl}
          />
        )}

        <div className="expanded-hero-frame">
          <div
            className="expanded-hero-cover"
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
        </div>
      </main>

      <aside
        className="glass-pane expanded-side-panel"
        aria-label="Cola, letra y lista"
        onPointerMove={handleLiquidPointerMove}
        onPointerLeave={handleLiquidPointerLeave}
      >
        <div
          className="expanded-underline-tabs"
          role="tablist"
          aria-label="Panel del reproductor"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "queue"}
            className={`expanded-underline-tab ${
              activeTab === "queue" ? "expanded-underline-tab--active" : ""
            }`}
            onClick={() => setActiveTab("queue")}
          >
            A CONTINUACIÓN
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "lyrics"}
            className={`expanded-underline-tab ${
              activeTab === "lyrics" ? "expanded-underline-tab--active" : ""
            }`}
            onClick={() => setActiveTab("lyrics")}
          >
            LETRA
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "playlist"}
            className={`expanded-underline-tab ${
              activeTab === "playlist" ? "expanded-underline-tab--active" : ""
            }`}
            onClick={() => setActiveTab("playlist")}
          >
            LISTA
          </button>
        </div>

        {activeTab === "queue" && (
          <>
            <div className="expanded-queue-head">
              <div className="expanded-queue-origin">
                <span className="expanded-queue-eyebrow">Reproduciendo desde</span>
                <span className="expanded-queue-source">
                  {currentTrack.playlistName || playlistTitle}
                </span>
              </div>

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

            {queue.length === 0 ? (
              <div className="panel-empty-hint">
                <span className="material-symbol" style={{ fontSize: 28 }}>
                  queue_music
                </span>
                <span>La cola de reproducción está vacía.</span>
              </div>
            ) : (
              renderQueueRows(queue, null, true)
            )}
          </>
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

              <div className="expanded-lyrics-actions">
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
                  className="lyrics-action-btn"
                  title="Abrir letras en pantalla completa"
                  onClick={onOpenFullscreenLyrics}
                >
                  <span className="material-symbol" style={{ fontSize: 15 }}>
                    open_in_full
                  </span>
                  <span>Pantalla completa</span>
                </button>
              </div>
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
              renderQueueRows(playlistTracks, activePlaylist, false)
            )}
          </>
        )}
      </aside>
    </>
  );
}
