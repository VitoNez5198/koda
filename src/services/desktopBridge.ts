import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { MiniPlayerIdleCover, MiniPlayerStyle } from "../data/appSettings";
import { isTauriRuntime } from "../utils/tauriRuntime";

export const EVENT_MEDIA_CONTROL = "koda-media-control";
export const EVENT_MINI_PLAYER_STATE = "koda-mini-player-state";
export const EVENT_MINI_PLAYER_QUEUE = "koda-mini-player-queue";
export const EVENT_MINI_PLAYER_READY = "koda-mini-player-ready";
export const EVENT_MINI_PLAYER_ACTION = "koda-mini-player-action";
export const EVENT_MINI_PLAYER_QUEUE_LAYOUT = "koda-mini-player-queue-layout";

export type MediaControlAction = "toggle" | "prev" | "next";
export type QueueDirection = "up" | "down" | "left" | "right";

export interface QueueLayoutPayload {
  open: boolean;
  direction: QueueDirection;
}

export interface DesktopSettingsPayload {
  minimizeToTray: boolean;
  startWithWindows: boolean;
  startMinimized: boolean;
  miniPlayerEnabled: boolean;
  miniPlayerStyle?: MiniPlayerStyle;
  updateAutostart: boolean;
}

export interface NativePlaybackStatePayload {
  isPlaying: boolean;
  title: string;
  artist: string;
}

export interface MiniPlayerTrackSnapshot {
  id: string;
  title: string;
  artist: string;
  thumbnailUrl?: string;
  coverGradient: string;
  durationSec: number;
  isLiked: boolean;
}

export interface MiniPlayerQueueItem {
  queueIndex: number;
  id: string;
  title: string;
  artist: string;
  thumbnailUrl?: string;
  coverGradient: string;
  durationSec: number;
}

export interface MiniPlayerQueuePayload {
  items: MiniPlayerQueueItem[];
  activeIndex: number;
}

export interface MiniPlayerSnapshot {
  connected: boolean;
  track: MiniPlayerTrackSnapshot | null;
  isPlaying: boolean;
  audioLoading: boolean;
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  isMuted: boolean;
  style: MiniPlayerStyle;
  idleOpacity: number;
  idleCover: MiniPlayerIdleCover;
  accent: string;
  secondary: string;
}

export type MiniPlayerAction =
  | { type: "toggle" | "prev" | "next" | "like" }
  | { type: "seek"; sec: number }
  | { type: "volume"; value: number }
  | { type: "selectQueue"; index: number };

export async function syncDesktopSettings(
  payload: DesktopSettingsPayload,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("sync_desktop_settings", { ...payload });
}

export async function syncNativePlaybackState(
  payload: NativePlaybackStatePayload,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("sync_native_playback_state", { ...payload });
}

export async function listenMediaControl(
  handler: (action: MediaControlAction) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<string>(EVENT_MEDIA_CONTROL, (event) => {
    if (
      event.payload === "toggle" ||
      event.payload === "prev" ||
      event.payload === "next"
    ) {
      handler(event.payload);
    }
  });
}

export async function setMiniPlayerVisible(visible: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("set_mini_player_visible", { visible });
}

export async function expandMainFromMiniPlayer(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("expand_main_from_mini_player");
}

export async function setMiniPlayerQueueOpen(
  open: boolean,
): Promise<QueueLayoutPayload> {
  if (!isTauriRuntime()) return { open, direction: "up" };
  return invoke<QueueLayoutPayload>("set_mini_player_queue_open", { open });
}

export async function getMiniPlayerQueueLayout(): Promise<QueueLayoutPayload> {
  if (!isTauriRuntime()) return { open: false, direction: "up" };
  return invoke<QueueLayoutPayload>("get_mini_player_queue_layout");
}

export async function listenMiniPlayerQueueLayout(
  handler: (layout: QueueLayoutPayload) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<QueueLayoutPayload>(EVENT_MINI_PLAYER_QUEUE_LAYOUT, (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function emitMiniPlayerState(
  snapshot: MiniPlayerSnapshot,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await emitTo("mini-player", EVENT_MINI_PLAYER_STATE, snapshot);
}

export async function listenMiniPlayerState(
  handler: (snapshot: MiniPlayerSnapshot) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<MiniPlayerSnapshot>(EVENT_MINI_PLAYER_STATE, (event) => {
    handler(event.payload);
  });
}

export async function emitMiniPlayerQueue(
  payload: MiniPlayerQueuePayload,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await emitTo("mini-player", EVENT_MINI_PLAYER_QUEUE, payload);
}

export async function listenMiniPlayerQueue(
  handler: (payload: MiniPlayerQueuePayload) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<MiniPlayerQueuePayload>(EVENT_MINI_PLAYER_QUEUE, (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function emitMiniPlayerReady(): Promise<void> {
  if (!isTauriRuntime()) return;
  await emitTo("main", EVENT_MINI_PLAYER_READY, true);
}

export async function listenMiniPlayerReady(
  handler: () => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<boolean>(EVENT_MINI_PLAYER_READY, () => {
    handler();
  });
}

export async function emitMiniPlayerAction(
  action: MiniPlayerAction,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await emitTo("main", EVENT_MINI_PLAYER_ACTION, action);
}

export async function listenMiniPlayerAction(
  handler: (action: MiniPlayerAction) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<MiniPlayerAction>(EVENT_MINI_PLAYER_ACTION, (event) => {
    if (event.payload && typeof event.payload === "object") {
      handler(event.payload);
    }
  });
}
