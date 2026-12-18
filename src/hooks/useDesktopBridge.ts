import { useEffect, useRef } from "react";
import { AppSettings } from "../data/appSettings";
import {
  MiniPlayerQueuePayload,
  MiniPlayerSnapshot,
  emitMiniPlayerQueue,
  emitMiniPlayerState,
  listenMediaControl,
  listenMiniPlayerAction,
  listenMiniPlayerReady,
  syncDesktopSettings,
  syncNativePlaybackState,
} from "../services/desktopBridge";

export interface DesktopMediaHandlers {
  togglePlay: () => void;
  prev: () => void;
  next: () => void;
  seek: (sec: number) => void;
  toggleLike: () => void;
  setVolume: (value: number) => void;
  selectQueueIndex: (index: number) => void;
}

type ReadonlyRef<T> = { readonly current: T };

export interface UseDesktopBridgeParams {
  appSettingsRef: ReadonlyRef<AppSettings>;
  accountConnectedRef: ReadonlyRef<boolean>;
  mediaHandlersRef: ReadonlyRef<DesktopMediaHandlers>;
  miniPlayerSnapshot: MiniPlayerSnapshot;
  miniPlayerQueue: MiniPlayerQueuePayload;
}

export function useDesktopBridge({
  appSettingsRef,
  accountConnectedRef,
  mediaHandlersRef,
  miniPlayerSnapshot,
  miniPlayerQueue,
}: UseDesktopBridgeParams): void {
  const miniSnapshotRef = useRef<MiniPlayerSnapshot>(miniPlayerSnapshot);
  miniSnapshotRef.current = miniPlayerSnapshot;
  const miniQueueRef = useRef<MiniPlayerQueuePayload>(miniPlayerQueue);
  miniQueueRef.current = miniPlayerQueue;

  useEffect(() => {
    void syncDesktopSettings({
      minimizeToTray: appSettingsRef.current.minimizeToTray,
      startWithWindows: appSettingsRef.current.startWithWindows,
      startMinimized: appSettingsRef.current.startMinimized,
      miniPlayerEnabled: appSettingsRef.current.miniPlayerEnabled,
      miniPlayerStyle: appSettingsRef.current.miniPlayerStyle,
      updateAutostart: false,
    }).catch(() => {});

    let cancelled = false;
    let unlistenMedia: (() => void) | undefined;
    let unlistenReady: (() => void) | undefined;
    let unlistenAction: (() => void) | undefined;

    const bind = async () => {
      try {
        const fnMedia = await listenMediaControl((action) => {
          if (!accountConnectedRef.current) return;
          switch (action) {
            case "toggle":
              mediaHandlersRef.current.togglePlay();
              break;
            case "prev":
              mediaHandlersRef.current.prev();
              break;
            case "next":
              mediaHandlersRef.current.next();
              break;
          }
        });
        if (cancelled) {
          fnMedia();
          return;
        }
        unlistenMedia = fnMedia;

        const fnReady = await listenMiniPlayerReady(() => {
          void emitMiniPlayerState(miniSnapshotRef.current).catch(() => {});
          void emitMiniPlayerQueue(miniQueueRef.current).catch(() => {});
        });
        if (cancelled) {
          fnReady();
          return;
        }
        unlistenReady = fnReady;

        const fnAction = await listenMiniPlayerAction((action) => {
          if (!accountConnectedRef.current) return;
          switch (action.type) {
            case "toggle":
              mediaHandlersRef.current.togglePlay();
              break;
            case "prev":
              mediaHandlersRef.current.prev();
              break;
            case "next":
              mediaHandlersRef.current.next();
              break;
            case "like":
              mediaHandlersRef.current.toggleLike();
              break;
            case "seek":
              mediaHandlersRef.current.seek(action.sec);
              break;
            case "volume":
              mediaHandlersRef.current.setVolume(action.value);
              break;
            case "selectQueue":
              mediaHandlersRef.current.selectQueueIndex(action.index);
              break;
          }
        });
        if (cancelled) {
          fnAction();
          return;
        }
        unlistenAction = fnAction;
      } catch {
        // Ignorar si falla fuera de Tauri
      }
    };

    void bind();

    return () => {
      cancelled = true;
      if (unlistenMedia) unlistenMedia();
      if (unlistenReady) unlistenReady();
      if (unlistenAction) unlistenAction();
    };
  }, [appSettingsRef, accountConnectedRef, mediaHandlersRef]);

  const title = miniPlayerSnapshot.track?.title ?? "";
  const artist = miniPlayerSnapshot.track?.artist ?? "";
  const connectedPlaying =
    miniPlayerSnapshot.connected && miniPlayerSnapshot.isPlaying;

  useEffect(() => {
    void syncNativePlaybackState({
      isPlaying: connectedPlaying,
      title: miniPlayerSnapshot.connected ? title : "",
      artist: miniPlayerSnapshot.connected ? artist : "",
    }).catch(() => {});
  }, [miniPlayerSnapshot.connected, connectedPlaying, title, artist]);

  useEffect(() => {
    void emitMiniPlayerState(miniPlayerSnapshot).catch(() => {});
  }, [miniPlayerSnapshot]);

  useEffect(() => {
    void emitMiniPlayerQueue(miniPlayerQueue).catch(() => {});
  }, [miniPlayerQueue]);
}
