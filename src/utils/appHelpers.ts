import { PlaylistItem, Track } from "../data/mockLibrary";

export function mergeUniqueByKey<T>(
  prev: T[],
  next: T[],
  getKey: (item: T) => string,
): { items: T[]; added: number } {
  const seen = new Set(prev.map(getKey).filter(Boolean));
  const merged = [...prev];
  let added = 0;
  for (const item of next) {
    const key = getKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    added += 1;
  }
  return { items: merged, added };
}

export function formatErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

const NETWORK_ERROR_FRAGMENTS = [
  "getaddrinfo",
  "failed to resolve",
  "dns error",
  "error conectando",
  "transporterror",
  "timed out",
  "connection refused",
  "connection reset",
  "no such host",
  "failed to fetch",
  "network",
  "err_internet_disconnected",
  "err_name_not_resolved",
];

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return true;
  }
  const msg = formatErrorMessage(err, "").toLowerCase();
  if (!msg) return false;
  return NETWORK_ERROR_FRAGMENTS.some((fragment) => msg.includes(fragment));
}

const SAVED_LIBRARY_KEY = "soniq.savedLibraryItems";

export function loadSavedLibraryItems(): PlaylistItem[] {
  try {
    const raw = localStorage.getItem(SAVED_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PlaylistItem => Boolean(item?.id && item?.title),
    );
  } catch {
    return [];
  }
}

export function saveLibraryItems(items: PlaylistItem[]) {
  try {
    localStorage.setItem(SAVED_LIBRARY_KEY, JSON.stringify(items));
  } catch {
    // Almacenamiento local lleno o no disponible
  }
}

export function mergeLibraryPlaylists(
  primary: PlaylistItem[],
  saved: PlaylistItem[],
  localOnes: PlaylistItem[],
): PlaylistItem[] {
  const seen = new Set<string>();
  const out: PlaylistItem[] = [];
  for (const item of [...primary, ...saved, ...localOnes]) {
    const key = item.browseId || item.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export interface PlayHistoryEntry {
  track: Track;
  plays: number;
  lastPlayedAt: number;
}

const PLAY_HISTORY_KEY = "soniq.playHistory";

export function loadPlayHistory(): PlayHistoryEntry[] {
  try {
    const raw = localStorage.getItem(PLAY_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is PlayHistoryEntry =>
        Boolean(entry?.track?.id) && typeof entry.plays === "number",
    );
  } catch {
    return [];
  }
}

export function savePlayHistory(entries: PlayHistoryEntry[]) {
  try {
    localStorage.setItem(PLAY_HISTORY_KEY, JSON.stringify(entries.slice(0, 120)));
  } catch {
    // Almacenamiento lleno o no disponible
  }
}

export function normalizeTitleKey(title: string): string {
  return title
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(
      /\s+[-|]\s+(video|audio|lyric|letra|oficial|official|visualizer|live|en vivo|clip|hd|4k).*$/i,
      "",
    )
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function resolveQueueIndex(
  list: Track[],
  storedIdx: number,
  trackId: string,
): number {
  if (list.length === 0) return -1;
  if (
    storedIdx >= 0 &&
    storedIdx < list.length &&
    list[storedIdx]?.id === trackId
  ) {
    return storedIdx;
  }
  const found = list.findIndex((t) => t.id === trackId);
  return found >= 0 ? found : 0;
}

export function shuffleTracksKeepingCurrent(
  list: Track[],
  currentIdx: number,
): { tracks: Track[]; nextIndex: number } {
  if (list.length <= 1) {
    return { tracks: [...list], nextIndex: 0 };
  }
  const safeIdx = currentIdx >= 0 && currentIdx < list.length ? currentIdx : 0;
  const current = list[safeIdx];
  const rest = list.filter((_, i) => i !== safeIdx);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return { tracks: [current, ...rest], nextIndex: 0 };
}
