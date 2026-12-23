import { Track } from "./mockLibrary";

export type RepeatMode = "off" | "all" | "one";
export type MiniPlayerStyle = "capsule" | "card" | "cover";
export type MiniPlayerIdleCover = "desaturated" | "soft";
export type MiniPlayerAccentMode = "app" | "custom";

export interface AppSettings {
  rememberPlayback: boolean;
  rememberPosition: boolean;
  audioQuality: "256" | "128";
  minimizeToTray: boolean;
  startWithWindows: boolean;
  startMinimized: boolean;
  miniPlayerEnabled: boolean;
  miniPlayerStyle: MiniPlayerStyle;
  miniPlayerIdleOpacity: number;
  miniPlayerIdleCover: MiniPlayerIdleCover;
  miniPlayerAccentMode: MiniPlayerAccentMode;
  miniPlayerCustomAccent: string;
  miniPlayerCustomSecondary: string;
  autoCheckUpdates: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  rememberPlayback: true,
  rememberPosition: false,
  audioQuality: "256",
  minimizeToTray: false,
  startWithWindows: false,
  startMinimized: false,
  miniPlayerEnabled: false,
  miniPlayerStyle: "capsule",
  miniPlayerIdleOpacity: 42,
  miniPlayerIdleCover: "desaturated",
  miniPlayerAccentMode: "app",
  miniPlayerCustomAccent: "#ff4c84",
  miniPlayerCustomSecondary: "#7a5afd",
  autoCheckUpdates: true,
};

const APP_SETTINGS_KEY = "soniq.appSettings";
const APP_SETTINGS_VERSION = 2;
const PLAYBACK_SESSION_KEY = "soniq.playbackSession";
const MAX_SAVED_QUEUE_ITEMS = 80;

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(APP_SETTINGS_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings> & {
      settingsVersion?: number;
    };
    const migratedRememberPos =
      parsed.settingsVersion === APP_SETTINGS_VERSION
        ? Boolean(parsed.rememberPosition)
        : false;
    const style: MiniPlayerStyle =
      parsed.miniPlayerStyle === "card" || parsed.miniPlayerStyle === "cover"
        ? parsed.miniPlayerStyle
        : "capsule";
    const idleCover: MiniPlayerIdleCover =
      parsed.miniPlayerIdleCover === "soft" ? "soft" : "desaturated";
    const accentMode: MiniPlayerAccentMode =
      parsed.miniPlayerAccentMode === "custom" ? "custom" : "app";
    const rawOpacity =
      typeof parsed.miniPlayerIdleOpacity === "number" &&
      Number.isFinite(parsed.miniPlayerIdleOpacity)
        ? Math.round(parsed.miniPlayerIdleOpacity)
        : DEFAULT_APP_SETTINGS.miniPlayerIdleOpacity;
    const idleOpacity = Math.max(20, Math.min(85, rawOpacity));
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      rememberPosition: migratedRememberPos,
      audioQuality: parsed.audioQuality === "128" ? "128" : "256",
      miniPlayerStyle: style,
      miniPlayerIdleOpacity: idleOpacity,
      miniPlayerIdleCover: idleCover,
      miniPlayerAccentMode: accentMode,
      miniPlayerCustomAccent:
        typeof parsed.miniPlayerCustomAccent === "string" &&
        parsed.miniPlayerCustomAccent.trim()
          ? parsed.miniPlayerCustomAccent
          : DEFAULT_APP_SETTINGS.miniPlayerCustomAccent,
      miniPlayerCustomSecondary:
        typeof parsed.miniPlayerCustomSecondary === "string" &&
        parsed.miniPlayerCustomSecondary.trim()
          ? parsed.miniPlayerCustomSecondary
          : DEFAULT_APP_SETTINGS.miniPlayerCustomSecondary,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(
      APP_SETTINGS_KEY,
      JSON.stringify({ ...settings, settingsVersion: APP_SETTINGS_VERSION }),
    );
  } catch {
    // Almacenamiento local lleno o no disponible
  }
}

export interface StoredPlaybackSession {
  currentTrack: Track;
  queue: Track[];
  queueIndex: number;
  queueMode: "collection" | "radio";
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  accountKey?: string;
  savedAt: number;
}

export function getAccountKey(
  account: { email?: string; name?: string } | null | undefined,
): string {
  if (!account) return "";
  const email = (account.email ?? "").trim().toLowerCase();
  if (email && email !== "conectado con google") {
    return email;
  }
  const name = (account.name ?? "").trim().toLowerCase();
  if (name && name !== "invitado" && name !== "cuenta de youtube music") {
    return name;
  }
  return "";
}

function stripTrackLyrics(track: Track): Track {
  if (!track.lyrics || track.lyrics.length === 0) return track;
  return { ...track, lyrics: [] };
}

function clampQueueWindow(
  queue: Track[],
  queueIndex: number,
): { queue: Track[]; queueIndex: number } {
  const cleanQueue = queue.filter((t) => Boolean(t?.id)).map(stripTrackLyrics);
  if (cleanQueue.length <= MAX_SAVED_QUEUE_ITEMS) {
    const safeIdx =
      cleanQueue.length > 0
        ? Math.min(Math.max(0, queueIndex), cleanQueue.length - 1)
        : 0;
    return { queue: cleanQueue, queueIndex: safeIdx };
  }

  const safeIdx = Math.min(Math.max(0, queueIndex), cleanQueue.length - 1);
  const half = Math.floor(MAX_SAVED_QUEUE_ITEMS / 2);
  let start = Math.max(0, safeIdx - half);
  let end = start + MAX_SAVED_QUEUE_ITEMS;
  if (end > cleanQueue.length) {
    end = cleanQueue.length;
    start = Math.max(0, end - MAX_SAVED_QUEUE_ITEMS);
  }
  return {
    queue: cleanQueue.slice(start, end),
    queueIndex: safeIdx - start,
  };
}

export function loadPlaybackSession(): StoredPlaybackSession | null {
  try {
    const raw = localStorage.getItem(PLAYBACK_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPlaybackSession>;
    if (!parsed?.currentTrack?.id || !parsed.currentTrack.videoId) {
      return null;
    }

    const queueRaw = Array.isArray(parsed.queue)
      ? parsed.queue.filter((t): t is Track => Boolean(t?.id && t?.title))
      : [];
    const safeQueue =
      queueRaw.length > 0 ? queueRaw : [parsed.currentTrack];
    const safeIdx =
      typeof parsed.queueIndex === "number" && Number.isFinite(parsed.queueIndex)
        ? Math.min(Math.max(0, Math.round(parsed.queueIndex)), safeQueue.length - 1)
        : Math.max(
            0,
            safeQueue.findIndex((t) => t.id === parsed.currentTrack!.id),
          );

    const safeVolume =
      typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
        ? Math.min(100, Math.max(0, Math.round(parsed.volume)))
        : 75;
    const safeDuration =
      typeof parsed.durationSec === "number" &&
      Number.isFinite(parsed.durationSec) &&
      parsed.durationSec > 0
        ? parsed.durationSec
        : parsed.currentTrack.durationSec || 0;
    const rawTime =
      typeof parsed.currentTimeSec === "number" &&
      Number.isFinite(parsed.currentTimeSec) &&
      parsed.currentTimeSec >= 0
        ? parsed.currentTimeSec
        : 0;
    const safeTime =
      safeDuration > 2 ? Math.min(rawTime, Math.max(0, safeDuration - 1)) : rawTime;

    const rawRepeat = parsed.repeat as unknown;
    return {
      currentTrack: {
        ...parsed.currentTrack,
        lyrics: Array.isArray(parsed.currentTrack.lyrics)
          ? parsed.currentTrack.lyrics
          : [],
      },
      queue: safeQueue.map((t) => ({
        ...t,
        lyrics: Array.isArray(t.lyrics) ? t.lyrics : [],
      })),
      queueIndex: safeIdx,
      queueMode: parsed.queueMode === "radio" ? "radio" : "collection",
      currentTimeSec: safeTime,
      durationSec: safeDuration,
      volume: safeVolume,
      isMuted: Boolean(parsed.isMuted),
      shuffle: Boolean(parsed.shuffle),
      repeat:
        rawRepeat === "one"
          ? "one"
          : rawRepeat === "all" || rawRepeat === true
            ? "all"
            : "off",
      accountKey:
        typeof parsed.accountKey === "string" && parsed.accountKey.trim()
          ? parsed.accountKey.trim().toLowerCase()
          : undefined,
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function savePlaybackSession(session: StoredPlaybackSession): void {
  if (!session.currentTrack?.videoId) return;
  try {
    const windowed = clampQueueWindow(session.queue, session.queueIndex);
    const payload: StoredPlaybackSession = {
      ...session,
      currentTrack: stripTrackLyrics(session.currentTrack),
      queue: windowed.queue,
      queueIndex: windowed.queueIndex,
      savedAt: Date.now(),
    };
    localStorage.setItem(PLAYBACK_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Almacenamiento local lleno o no disponible
  }
}

export function clearPlaybackSession(): void {
  try {
    localStorage.removeItem(PLAYBACK_SESSION_KEY);
  } catch {
    // Ignorar error de almacenamiento
  }
}
