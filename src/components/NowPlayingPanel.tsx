import { useState } from "react";
import { Track, formatTime } from "../data/mockLibrary";

interface NowPlayingPanelProps {
  currentTrack: Track;
  currentTimeSec: number;
  isLiked: boolean;
  onToggleLike: () => void;
  queue: Track[];
  onSelectTrack: (track: Track) => void;
  onOpenQueueTrackMenu: (event: React.MouseEvent, track: Track) => void;
}

export function NowPlayingPanel({
  currentTrack,
  currentTimeSec,
  isLiked,
  onToggleLike,
  queue,
  onSelectTrack,
  onOpenQueueTrackMenu,
}: NowPlayingPanelProps) {
  const [activeTab, setActiveTab] = useState<"lyrics" | "queue">("lyrics");

  const activeLyricIndex = currentTrack.lyrics.reduce((best, line, idx) => {
    if (currentTimeSec >= line.timeSec) return idx;
    return best;
  }, 0);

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
          <div style={{ minWidth: 0 }}>
            <h2 className="now-track-title">{currentTrack.title}</h2>
            <div className="now-track-artist">{currentTrack.artist}</div>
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
            <div className="lyrics-scroll scroller">
              {currentTrack.lyrics.map((line, idx) => {
                const isActive = idx === activeLyricIndex;
                const isUpcoming = idx === activeLyricIndex + 1;
                return (
                  <p
                    key={`${line.timeSec}-${idx}`}
                    className={`lyric-line ${
                      isActive
                        ? "lyric-line--active"
                        : isUpcoming
                          ? "lyric-line--upcoming"
                          : ""
                    }`}
                  >
                    {line.text}
                  </p>
                );
              })}
            </div>
            <div className="lyrics-footer">Letras sincronizadas · YouTube Music</div>
          </>
        ) : (
          <>
            <div className="queue-list scroller">
              {queue.map((track, idx) => {
                const isCurrent = track.id === currentTrack.id;
                return (
                  <div
                    key={`${track.id}-${idx}`}
                    role="button"
                    tabIndex={0}
                    className={`queue-item ${isCurrent ? "queue-item--active" : ""}`}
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
                      <span className="track-row__duration">
                        {formatTime(track.durationSec)}
                      </span>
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
              })}
            </div>
            <div className="lyrics-footer">
              {queue.length} {queue.length === 1 ? "pista" : "pistas"} en la cola
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
