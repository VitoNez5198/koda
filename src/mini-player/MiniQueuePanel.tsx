import { useEffect, useRef } from "react";
import { MiniPlayerStyle } from "../data/appSettings";
import { formatTime } from "../data/mockLibrary";
import { MiniPlayerQueueItem, QueueDirection } from "../services/desktopBridge";
import { MiniCover } from "./MiniCover";

interface MiniQueuePanelProps {
  style: MiniPlayerStyle;
  direction: QueueDirection;
  closing: boolean;
  items: MiniPlayerQueueItem[];
  activeQueueIndex: number;
  isPlaying: boolean;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
}

export function MiniQueuePanel({
  style,
  direction,
  closing,
  items,
  activeQueueIndex,
  isPlaying,
  onSelectIndex,
  onClose,
}: MiniQueuePanelProps) {
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const showCovers = style === "capsule";
  const isSide = style === "cover";

  return (
    <section
      className={`mp-queue-panel mp-queue-panel--${style} mp-queue-panel--dir-${direction} ${
        closing ? "mp-queue-panel--closing" : ""
      }`}
      aria-label="Cola de reproducción"
    >
      <header className="mp-queue-header">
        <div className="mp-queue-header-title">
          <span>{isSide ? "Cola" : "Cola de reproducción"}</span>
          <span className="mp-queue-count">{items.length}</span>
        </div>
        <button
          type="button"
          className="mp-icon-btn mp-icon-btn--sm"
          title="Cerrar cola"
          aria-label="Cerrar cola"
          onClick={onClose}
        >
          <span className="material-symbol" style={{ fontSize: 15 }}>
            close
          </span>
        </button>
      </header>

      <div className="mp-queue-list" data-no-drag>
        {items.length === 0 ? (
          <div className="mp-queue-empty">Sin canciones en la cola</div>
        ) : (
          items.map((item, pos) => {
            const isCurrent = item.queueIndex === activeQueueIndex;
            return (
              <button
                key={`${item.queueIndex}-${item.id}`}
                ref={isCurrent ? activeRowRef : undefined}
                type="button"
                data-current={isCurrent ? "true" : "false"}
                className={`mp-queue-row ${isCurrent ? "mp-queue-row--active" : ""}`}
                onClick={() => onSelectIndex(item.queueIndex)}
              >
                {showCovers ? (
                  <div className="mp-queue-thumb">
                    <MiniCover
                      thumbnailUrl={item.thumbnailUrl}
                      coverGradient={item.coverGradient}
                      iconSize={14}
                    />
                  </div>
                ) : (
                  <div className="mp-queue-index">
                    {isCurrent ? (
                      <span
                        className={`mp-queue-eq ${isPlaying ? "mp-eq--playing" : ""}`}
                        aria-hidden="true"
                      >
                        <span className="mp-queue-eq-bar mp-eq-b1" />
                        <span className="mp-queue-eq-bar mp-eq-b2" />
                      </span>
                    ) : (
                      <span>{pos + 1}</span>
                    )}
                  </div>
                )}

                <div className="mp-queue-row-text">
                  <div className="mp-queue-row-title">{item.title}</div>
                  <div className="mp-queue-row-artist">{item.artist}</div>
                </div>

                <span className="mp-queue-row-dur">
                  {item.durationSec > 0 ? formatTime(item.durationSec) : "--:--"}
                </span>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
