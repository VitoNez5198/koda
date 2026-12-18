import { getCurrentWindow } from "@tauri-apps/api/window";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { loadAppSettings } from "../data/appSettings";
import { loadTheme } from "../data/theme";
import {
  MiniPlayerQueuePayload,
  MiniPlayerSnapshot,
  QueueDirection,
  emitMiniPlayerAction,
  emitMiniPlayerReady,
  expandMainFromMiniPlayer,
  getMiniPlayerQueueLayout,
  listenMiniPlayerQueue,
  listenMiniPlayerQueueLayout,
  listenMiniPlayerState,
  setMiniPlayerQueueOpen,
  setMiniPlayerVisible,
} from "../services/desktopBridge";
import { isTauriRuntime } from "../utils/tauriRuntime";
import { CapsuleView } from "./CapsuleView";
import { CardView } from "./CardView";
import { CoverView } from "./CoverView";
import { MiniQueuePanel } from "./MiniQueuePanel";

const QUEUE_OPEN_STORAGE_KEY = "soniq.miniPlayerQueueOpen";

function loadStoredQueueOpen(): boolean {
  try {
    return localStorage.getItem(QUEUE_OPEN_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function saveStoredQueueOpen(open: boolean): void {
  try {
    localStorage.setItem(QUEUE_OPEN_STORAGE_KEY, open ? "true" : "false");
  } catch {
    // Almacenamiento local no disponible
  }
}

function createInitialSnapshot(): MiniPlayerSnapshot {
  const theme = loadTheme();
  const settings = loadAppSettings();
  return {
    connected: false,
    track: null,
    isPlaying: false,
    audioLoading: false,
    currentTimeSec: 0,
    durationSec: 0,
    volume: 75,
    isMuted: false,
    style: settings.miniPlayerStyle,
    idleOpacity: settings.miniPlayerIdleOpacity,
    idleCover: settings.miniPlayerIdleCover,
    accent:
      settings.miniPlayerAccentMode === "custom"
        ? settings.miniPlayerCustomAccent
        : theme.accent,
    secondary:
      settings.miniPlayerAccentMode === "custom"
        ? settings.miniPlayerCustomSecondary
        : theme.secondary,
  };
}

export function MiniPlayerApp() {
  const [snapshot, setSnapshot] = useState<MiniPlayerSnapshot>(() =>
    createInitialSnapshot(),
  );
  const [queueState, setQueueState] = useState<MiniPlayerQueuePayload>({
    items: [],
    activeIndex: -1,
  });
  const [queueOpen, setQueueOpen] = useState<boolean>(() =>
    loadStoredQueueOpen(),
  );
  const [queueDirection, setQueueDirection] = useState<QueueDirection>("up");
  const [queueClosing, setQueueClosing] = useState<boolean>(false);
  const [volumeBadge, setVolumeBadge] = useState<number | null>(null);
  const receivedLiveStateRef = useRef(false);
  const volumeTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unlistenState: (() => void) | undefined;
    let unlistenQueue: (() => void) | undefined;
    let unlistenLayout: (() => void) | undefined;

    listenMiniPlayerState((next) => {
      if (cancelled) return;
      receivedLiveStateRef.current = true;
      setSnapshot(next);
    })
      .then((fn) => {
        if (cancelled) {
          fn();
          return;
        }
        unlistenState = fn;
        void emitMiniPlayerReady().catch(() => {});
      })
      .catch(() => {});

    listenMiniPlayerQueue((nextQueue) => {
      if (cancelled) return;
      setQueueState(nextQueue);
    })
      .then((fn) => {
        if (cancelled) {
          fn();
          return;
        }
        unlistenQueue = fn;
      })
      .catch(() => {});

    listenMiniPlayerQueueLayout((layout) => {
      if (cancelled) return;
      setQueueDirection(layout.direction);
      setQueueOpen(layout.open);
      if (layout.open) setQueueClosing(false);
    })
      .then((fn) => {
        if (cancelled) {
          fn();
          return;
        }
        unlistenLayout = fn;
      })
      .catch(() => {});

    const storedOpen = loadStoredQueueOpen();
    void getMiniPlayerQueueLayout()
      .then((layout) => {
        if (cancelled) return;
        if (storedOpen && !layout.open) {
          return setMiniPlayerQueueOpen(true).then((applied) => {
            if (!cancelled) {
              setQueueDirection(applied.direction);
              setQueueOpen(applied.open);
            }
          });
        }
        setQueueDirection(layout.direction);
        setQueueOpen(layout.open);
      })
      .catch(() => {});

    const retryTimer = window.setTimeout(() => {
      if (!cancelled && !receivedLiveStateRef.current) {
        void emitMiniPlayerReady().catch(() => {});
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      if (unlistenState) unlistenState();
      if (unlistenQueue) unlistenQueue();
      if (unlistenLayout) unlistenLayout();
      if (volumeTimerRef.current !== null) {
        window.clearTimeout(volumeTimerRef.current);
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleToggleQueue = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (!queueOpen || queueClosing) {
      saveStoredQueueOpen(true);
      setQueueClosing(false);
      void setMiniPlayerQueueOpen(true)
        .then((layout) => {
          setQueueDirection(layout.direction);
          setQueueOpen(true);
        })
        .catch(() => {
          setQueueOpen(true);
        });
      return;
    }

    saveStoredQueueOpen(false);
    setQueueClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setQueueOpen(false);
      setQueueClosing(false);
      void setMiniPlayerQueueOpen(false).catch(() => {});
    }, 160);
  };

  const handleCloseQueue = () => {
    if (!queueOpen || queueClosing) return;
    handleToggleQueue();
  };

  const handleDragMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !isTauriRuntime()) return;
    if ((event.target as HTMLElement).closest("button, [data-no-drag]")) return;
    void getCurrentWindow().startDragging().catch(() => {});
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!snapshot.connected) return;
    if ((event.target as HTMLElement).closest(".mp-queue-panel")) return;
    event.preventDefault();
    const baseVolume = snapshot.isMuted ? 0 : snapshot.volume;
    const delta = event.deltaY < 0 ? 5 : -5;
    const nextVolume = Math.max(0, Math.min(100, baseVolume + delta));

    setSnapshot((prev) => ({
      ...prev,
      volume: nextVolume,
      isMuted: nextVolume === 0 ? prev.isMuted : false,
    }));
    setVolumeBadge(nextVolume);
    if (volumeTimerRef.current !== null) {
      window.clearTimeout(volumeTimerRef.current);
    }
    volumeTimerRef.current = window.setTimeout(() => {
      setVolumeBadge(null);
    }, 1100);

    void emitMiniPlayerAction({ type: "volume", value: nextVolume }).catch(
      () => {},
    );
  };

  const activeTrack = snapshot.connected ? snapshot.track : null;
  const totalSec =
    snapshot.durationSec > 0
      ? snapshot.durationSec
      : activeTrack?.durationSec ?? 0;
  const progressPct =
    activeTrack && totalSec > 0
      ? Math.max(0, Math.min(100, (snapshot.currentTimeSec / totalSec) * 100))
      : 0;

  const handleSeekRatio = (ratio: number) => {
    if (!activeTrack || totalSec <= 0) return;
    const sec = Math.round(ratio * totalSec);
    setSnapshot((prev) => ({ ...prev, currentTimeSec: sec }));
    void emitMiniPlayerAction({ type: "seek", sec }).catch(() => {});
  };

  const idleAlpha = Math.max(0.2, Math.min(0.85, snapshot.idleOpacity / 100));
  const rootStyle = {
    "--accent": snapshot.accent,
    "--accent-secondary": snapshot.secondary,
    "--mp-idle-alpha": idleAlpha.toFixed(2),
  } as CSSProperties;

  const viewProps = {
    track: activeTrack,
    isPlaying: snapshot.isPlaying,
    audioLoading: snapshot.audioLoading,
    progressPct,
    currentTimeSec: snapshot.currentTimeSec,
    durationSec: totalSec,
    queueOpen: queueOpen && !queueClosing,
    onToggleQueue: handleToggleQueue,
    onTogglePlay: () => {
      void emitMiniPlayerAction({ type: "toggle" }).catch(() => {});
    },
    onPrev: () => {
      void emitMiniPlayerAction({ type: "prev" }).catch(() => {});
    },
    onNext: () => {
      void emitMiniPlayerAction({ type: "next" }).catch(() => {});
    },
    onToggleLike: () => {
      void emitMiniPlayerAction({ type: "like" }).catch(() => {});
    },
    onSeekRatio: handleSeekRatio,
    onExpand: () => {
      void expandMainFromMiniPlayer().catch(() => {});
    },
    onHide: () => {
      void setMiniPlayerVisible(false).catch(() => {});
    },
  };

  return (
    <div
      className="mp-root"
      style={rootStyle}
      data-idle-cover={snapshot.idleCover}
      onMouseDown={handleDragMouseDown}
      onWheel={handleWheel}
    >
      <div
        className="mp-stage"
        data-queue-open={queueOpen ? "true" : "false"}
        data-queue-dir={queueDirection}
      >
        <div className={`mp-player-slot mp-player-slot--${snapshot.style}`}>
          {snapshot.style === "card" ? (
            <CardView {...viewProps} />
          ) : snapshot.style === "cover" ? (
            <CoverView {...viewProps} />
          ) : (
            <CapsuleView {...viewProps} />
          )}

          {volumeBadge !== null && (
            <div className="mp-vol-badge" role="status">
              Vol {volumeBadge}%
            </div>
          )}
        </div>

        {queueOpen && (
          <MiniQueuePanel
            style={snapshot.style}
            direction={queueDirection}
            closing={queueClosing}
            items={snapshot.connected ? queueState.items : []}
            activeQueueIndex={queueState.activeIndex}
            isPlaying={snapshot.isPlaying}
            onSelectIndex={(index) => {
              void emitMiniPlayerAction({ type: "selectQueue", index }).catch(
                () => {},
              );
            }}
            onClose={handleCloseQueue}
          />
        )}
      </div>
    </div>
  );
}

export default MiniPlayerApp;
