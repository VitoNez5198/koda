import { useEffect, useRef, useState } from "react";
import { LyricLine, Track, formatTime } from "../data/mockLibrary";
import { MarqueeText } from "./MarqueeText";

interface NowPlayingPanelProps {
  currentTrack: Track;
  currentTimeSec: number;
  isLiked: boolean;
  onToggleLike: () => void;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  lyricsSource: string;
  lyricsLoading: boolean;
  lyricOffsetSec: number;
  onSeek: (sec: number) => void;
  onOpenFullscreenLyrics: () => void;
  queue: Track[];
  currentQueueIndex: number;
  activeMenuTrackId: string | null;
  onSelectTrack: (track: Track, queueIdx: number) => void;
  onClearQueue: () => void;
  onOpenQueueTrackMenu: (event: React.MouseEvent, track: Track) => void;
}

export function NowPlayingPanel({
  currentTrack,
  currentTimeSec,
  isLiked,
  onToggleLike,
  lyrics,
  lyricsSynced,
  lyricsSource,
  lyricsLoading,
  lyricOffsetSec,
  onSeek,
  onOpenFullscreenLyrics,
  queue,
  currentQueueIndex,
  activeMenuTrackId,
  onSelectTrack,
  onClearQueue,
  onOpenQueueTrackMenu,
}: NowPlayingPanelProps) {
  const [activeTab, setActiveTab] = useState<"lyrics" | "queue">("lyrics");
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLParagraphElement | null>(null);
  const queueScrollRef = useRef<HTMLDivElement | null>(null);
  const activeQueueItemRef = useRef<HTMLDivElement | null>(null);

  const activeLyricIndex =
    lyrics.length === 0 || !lyricsSynced
      ? -1
      : lyrics.reduce((best, line, idx) => {
          if (currentTimeSec + lyricOffsetSec >= line.timeSec) return idx;
          return best;
        }, -1);

  useEffect(() => {
    if (activeTab !== "lyrics" || activeLyricIndex < 0) return;
    const container = scrollContainerRef.current;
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
    const el = activeQueueItemRef.current;
    if (!container || !el) return;

    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
  }, [currentQueueIndex, currentTrack.id, activeTab, queue.length]);

  return (
    <aside className="glass-pane now-pane" aria-label="Reproduciendo ahora">
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="now-meta-row">
          <span className="now-label">REPRODUCIENDO AHORA</span>
          <span className="now-playlist">{currentTrack.playlistName}</span>
        </div>

        <div
          className="now-cover"
          style={{ background: currentTrack.coverGradient }}
          aria-label={`Carátula de ${currentTrack.title}`}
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

        <div className="now-track-head">
          <div style={{ flex: "1 1 auto", minWidth: 0 }}>
            <MarqueeText as="h2" text={currentTrack.title} className="now-track-title" />
            <MarqueeText text={currentTrack.artist} className="now-track-artist" />
          </div>

          <button
            type="button"
            className={`like-btn ${isLiked ? "like-btn--active" : ""}`}
            aria-label={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
            onClick={onToggleLike}
          >
            <span
              className={`material-symbol ${isLiked ? "material-symbol--filled" : ""}`}
              style={{ fontSize: 22 }}
            >
              favorite
            </span>
          </button>
        </div>
      </div>

      <div className="segmented-tabs" role="tablist" aria-label="Letras y cola">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "lyrics"}
          className={`segmented-tab ${activeTab === "lyrics" ? "segmented-tab--active" : ""}`}
          onClick={() => setActiveTab("lyrics")}
        >
          Letras
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "queue"}
          className={`segmented-tab ${activeTab === "queue" ? "segmented-tab--active" : ""}`}
          onClick={() => setActiveTab("queue")}
        >
          Cola
        </button>
      </div>

      <div className="lyrics-card">
        {activeTab === "lyrics" ? (
          <>
            <div ref={scrollContainerRef} className="lyrics-scroll scroller">
              {lyricsLoading ? (
                <div className="panel-empty-hint">
                  <span className="material-symbol spin-icon" style={{ fontSize: 20 }}>
                    progress_activity
                  </span>
                  <span>Buscando letras…</span>
                </div>
              ) : lyrics.length === 0 ? (
                <div className="panel-empty-hint">
                  <span className="material-symbol" style={{ fontSize: 22 }}>
                    lyrics
                  </span>
                  <span>No encontramos letra para esta pista.</span>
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
                      className={`lyric-line ${
                        isActive
                          ? "lyric-line--active"
                          : isUpcoming
                            ? "lyric-line--upcoming"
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
                title="Abrir letras en pantalla completa"
                onClick={onOpenFullscreenLyrics}
              >
                <span className="material-symbol" style={{ fontSize: 15 }}>
                  open_in_full
                </span>
                <span>Pantalla completa</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div ref={queueScrollRef} className="queue-list scroller">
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
                  const isMenuOpen = track.id === activeMenuTrackId;
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      ref={isCurrent ? activeQueueItemRef : undefined}
                      role="button"
                      tabIndex={0}
                      className={`queue-item ${isCurrent ? "queue-item--active" : ""} ${
                        isMenuOpen ? "queue-item--menu-open" : ""
                      }`}
                      onClick={() => onSelectTrack(track, idx)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectTrack(track, idx);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenQueueTrackMenu(e, track);
                      }}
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
                      <div className="track-row__actions">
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
                            onOpenQueueTrackMenu(e, track);
                          }}
                        >
                          <span className="material-symbol" style={{ fontSize: 16 }}>
                            more_horiz
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="lyrics-footer-row">
              <span className="lyrics-footer">
                {queue.length} {queue.length === 1 ? "pista" : "pistas"} en la cola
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
      </div>
    </aside>
  );
}
