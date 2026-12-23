import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArtistView } from "./components/ArtistView";
import { ConnectionOverlay } from "./components/ConnectionOverlay";
import { ExpandedPlayerView } from "./components/ExpandedPlayerView";
import { FullscreenLyrics } from "./components/FullscreenLyrics";
import { HistoryView } from "./components/HistoryView";
import { HomeView } from "./components/HomeView";
import { LibraryFilter, LibrarySidebar } from "./components/LibrarySidebar";
import { LiquidGlassDefs } from "./components/LiquidGlassDefs";
import { LoginView } from "./components/LoginView";
import { NowPlayingPanel } from "./components/NowPlayingPanel";
import { PlayerDock } from "./components/PlayerDock";
import { LibrarySort, PlaylistContextMenu } from "./components/PlaylistContextMenu";
import {
  PlaylistEditorModal,
  PlaylistEditorModalState,
} from "./components/PlaylistEditorModal";
import { SearchView } from "./components/SearchView";
import { SettingsModal } from "./components/SettingsModal";
import { TopHeader, YtmAccount } from "./components/TopHeader";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { TrackInfoCard } from "./components/TrackInfoCard";
import { UpdateBanner } from "./components/UpdateBanner";
import {
  INITIAL_PLAYLISTS,
  INITIAL_TRACKS,
  LyricLine,
  MixCard,
  PlaylistItem,
  PlaylistPrivacy,
  QUICK_ACCESS,
  TODAY_MIXES,
  Track,
  formatPlaylistSubtitle,
  getPlaylistShareUrl,
  getTrackLikeKey,
  getTrackShareUrl,
  isTrackLiked,
} from "./data/mockLibrary";
import {
  ACCENT_PRESETS,
  ThemeSettings,
  applyTheme,
  loadTheme,
  saveTheme,
} from "./data/theme";
import {
  AppSettings,
  RepeatMode,
  StoredPlaybackSession,
  clearPlaybackSession,
  getAccountKey,
  loadAppSettings,
  saveAppSettings,
  loadPlaybackSession,
  savePlaybackSession,
} from "./data/appSettings";
import {
  HistorySection,
  HomeShelf,
  SearchFilter,
  YtmArtistPageDto,
  YtmSearchResult,
  YtmTrackInfo,
  dtoToHomeShelf,
  dtoToMixCard,
  dtoToPlaylistItem,
  dtoToTrack,
  addTracksToYtmPlaylist,
  createYtmPlaylist,
  deleteYtmPlaylist,
  getLyrics,
  getYtmArtistPage,
  getYtmHistory,
  getYtmHome,
  getYtmLibrary,
  getYtmPlaylistRecommendations,
  getYtmPlaylistTracks,
  getYtmRadioMix,
  getYtmTrackInfo,
  moveTrackInYtmPlaylist,
  removeTrackFromYtmPlaylist,
  reportYtmPlayback,
  resolveAudioStream,
  searchYtm,
  searchYtmMore,
  setYtmArtistSubscription,
  setYtmLikeStatus,
  updateYtmPlaylist,
} from "./services/ytmusic";
import {
  MiniPlayerQueuePayload,
  MiniPlayerSnapshot,
  syncDesktopSettings,
} from "./services/desktopBridge";
import { DesktopMediaHandlers, useDesktopBridge } from "./hooks/useDesktopBridge";
import {
  PlayHistoryEntry,
  formatErrorMessage,
  isNetworkError,
  loadPlayHistory,
  loadSavedLibraryItems,
  mergeLibraryPlaylists,
  mergeUniqueByKey,
  normalizeTitleKey,
  resolveQueueIndex,
  saveLibraryItems,
  savePlayHistory,
  shuffleTracksKeepingCurrent,
} from "./utils/appHelpers";
import { isTauriRuntime } from "./utils/tauriRuntime";

const GUEST_ACCOUNT: YtmAccount = {
  connected: false,
  name: "Invitado",
  email: "",
  avatarUrl: null,
};

interface SessionStatusDto {
  status: "valid" | "refreshed" | "needs_login" | "offline" | "guest" | "not_premium";
  account: YtmAccount;
}

interface AuthRejectionPayload {
  code: string;
  name: string;
  email: string;
  message: string;
}

interface ContextMenuState {
  track: Track;
  x: number;
  y: number;
  playlist: PlaylistItem | null;
  inQueue: boolean;
}

interface PlaylistContextMenuState {
  playlist: PlaylistItem | null;
  x: number;
  y: number;
  sortOnly?: boolean;
  source?: "sidebar" | "card";
}

const VALID_LIBRARY_SORTS: LibrarySort[] = [
  "recent",
  "az",
  "za",
  "creator",
  "tracks",
];

interface ActiveArtistRef {
  browseId: string;
  name: string;
  thumbnailUrl?: string;
}

interface NavEntry {
  key: string;
  expandedPlayerOpen: boolean;
  searchQuery: string;
  searchFilter: SearchFilter;
  activePlaylistId: string | null;
  activeBrowseItem: PlaylistItem | null;
  activeArtist: ActiveArtistRef | null;
  expandedShelf: HomeShelf | null;
  historyOpen: boolean;
}

function mergeRecentSessionIntoHistory(
  sections: HistorySection[],
  recent: { track: Track; playedAt: number }[],
): HistorySection[] {
  const now = Date.now();
  const fresh = recent.filter((item) => now - item.playedAt < 120_000);
  if (fresh.length === 0) return sections;

  const isTodayTitle = (title: string) => {
    const lower = title.trim().toLowerCase();
    return lower === "hoy" || lower === "today";
  };

  const todayIdx = sections.findIndex((s) => isTodayTitle(s.title));
  const existingToday = todayIdx >= 0 ? sections[todayIdx] : null;
  const seen = new Set<string>();
  const mergedTracks: Track[] = [];
  for (const t of [...fresh.map((f) => f.track), ...(existingToday?.tracks ?? [])]) {
    const key = t.videoId || t.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    mergedTracks.push(t);
  }

  if (todayIdx >= 0) {
    return sections.map((sec, idx) =>
      idx === todayIdx ? { ...sec, tracks: mergedTracks } : sec,
    );
  }
  return [{ title: "Hoy", tracks: mergedTracks }, ...sections];
}

const HOME_NAV_ENTRY: NavEntry = {
  key: "home",
  expandedPlayerOpen: false,
  searchQuery: "",
  searchFilter: "all",
  activePlaylistId: null,
  activeBrowseItem: null,
  activeArtist: null,
  expandedShelf: null,
  historyOpen: false,
};

function buildNavKey(state: {
  expandedPlayerOpen: boolean;
  searchQuery: string;
  searchFilter: SearchFilter;
  activeBrowseItem: PlaylistItem | null;
  activePlaylistId: string | null;
  activeArtist: ActiveArtistRef | null;
  expandedShelf: HomeShelf | null;
  historyOpen: boolean;
}): string {
  if (state.expandedPlayerOpen) return "expanded";
  const trimmedQuery = state.searchQuery.trim();
  if (trimmedQuery.length > 0) {
    return `search::${state.searchFilter}::${trimmedQuery.toLowerCase()}`;
  }
  if (state.historyOpen) {
    return "history";
  }
  if (state.activeArtist) {
    return `artist::${state.activeArtist.browseId}`;
  }
  if (state.activeBrowseItem) {
    return `browse::${state.activeBrowseItem.browseId || state.activeBrowseItem.id}`;
  }
  if (state.activePlaylistId) {
    return `playlist::${state.activePlaylistId}`;
  }
  if (state.expandedShelf) {
    return `shelf::${state.expandedShelf.id}`;
  }
  return "home";
}

type QueueMode = "collection" | "radio";

interface StartPlaybackOptions {
  forceYtDlp?: boolean;
  bypassCache?: boolean;
  isAutoAdvance?: boolean;
  contextQueue?: Track[];
  queueIndex?: number;
  mode?: QueueMode;
  initialSeekSec?: number;
}

export function App() {
  const bootStateRef = useRef<{
    settings: AppSettings;
    session: StoredPlaybackSession | null;
  } | null>(null);
  if (bootStateRef.current === null) {
    const settings = loadAppSettings();
    const session = settings.rememberPlayback ? loadPlaybackSession() : null;
    bootStateRef.current = { settings, session };
  }
  const bootSettings = bootStateRef.current.settings;
  const bootSession = bootStateRef.current.session;

  const [appSettings, setAppSettings] = useState<AppSettings>(bootSettings);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [theme, setTheme] = useState<ThemeSettings>(() => loadTheme());
  const [account, setAccount] = useState<YtmAccount>(GUEST_ACCOUNT);
  const [authChecked, setAuthChecked] = useState<boolean>(() => !isTauriRuntime());
  const [loginPending, setLoginPending] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [initialSynced, setInitialSynced] = useState<boolean>(() => !isTauriRuntime());
  const [sessionNeedsLogin, setSessionNeedsLogin] = useState<boolean>(false);
  const [checkingConnection, setCheckingConnection] = useState<boolean>(false);

  const [savedLibraryItems, setSavedLibraryItems] = useState<PlaylistItem[]>(() =>
    loadSavedLibraryItems(),
  );
  const [playlists, setPlaylists] = useState<PlaylistItem[]>(() =>
    mergeLibraryPlaylists(INITIAL_PLAYLISTS, loadSavedLibraryItems(), []),
  );
  const [homeTracks, setHomeTracks] = useState<Track[]>(INITIAL_TRACKS);
  const [quickAccess, setQuickAccess] = useState<PlaylistItem[]>(QUICK_ACCESS);
  const [mixes, setMixes] = useState<MixCard[]>(TODAY_MIXES);
  const [homeShelves, setHomeShelves] = useState<HomeShelf[]>([]);
  const [expandedShelf, setExpandedShelf] = useState<HomeShelf | null>(null);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [historySections, setHistorySections] = useState<HistorySection[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [playHistory, setPlayHistory] = useState<PlayHistoryEntry[]>(() =>
    loadPlayHistory(),
  );
  const [syncingLibrary, setSyncingLibrary] = useState<boolean>(false);

  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeBrowseItem, setActiveBrowseItem] = useState<PlaylistItem | null>(null);
  const [activeArtist, setActiveArtist] = useState<ActiveArtistRef | null>(null);
  const [artistPagesById, setArtistPagesById] = useState<Record<string, YtmArtistPageDto>>({});
  const [artistLoading, setArtistLoading] = useState<boolean>(false);
  const [artistError, setArtistError] = useState<string | null>(null);
  const [artistSubPendingId, setArtistSubPendingId] = useState<string | null>(null);
  const [ytmTracksByBrowseId, setYtmTracksByBrowseId] = useState<Record<string, Track[]>>({});
  const [ytmMetaByBrowseId, setYtmMetaByBrowseId] = useState<
    Record<
      string,
      {
        title?: string;
        subtitle?: string;
        thumbnailUrl?: string;
        artistName?: string;
        artistBrowseId?: string;
        description?: string;
        editable?: boolean;
        privacy?: PlaylistPrivacy;
      }
    >
  >({});
  const [playlistLoading, setPlaylistLoading] = useState<boolean>(false);
  const [playlistModal, setPlaylistModal] =
    useState<PlaylistEditorModalState | null>(null);
  const [playlistMutationPending, setPlaylistMutationPending] =
    useState<boolean>(false);
  const [playlistEditMode, setPlaylistEditMode] = useState<boolean>(false);
  const [playlistRecsPool, setPlaylistRecsPool] = useState<Track[]>([]);
  const [playlistRecsLoading, setPlaylistRecsLoading] = useState<boolean>(false);
  const openNextPlaylistInEditRef = useRef<boolean>(false);
  const playlistRecsSeenRef = useRef<Set<string>>(new Set());
  const playlistRecsReqRef = useRef<number>(0);
  const recentSessionPlaysRef = useRef<{ track: Track; playedAt: number }[]>([]);
  const playbackReportTimerRef = useRef<number | null>(null);
  const lastRecsSeedRef = useRef<{ playlistKey: string; hadSeeds: boolean; seedKey: string }>({
    playlistKey: "",
    hadSeeds: false,
    seedKey: "",
  });
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [librarySort, setLibrarySort] = useState<LibrarySort>(() => {
    try {
      const saved = localStorage.getItem("soniq.librarySort") as LibrarySort | null;
      return saved && VALID_LIBRARY_SORTS.includes(saved) ? saved : "recent";
    } catch {
      return "recent";
    }
  });
  const [pinnedLibraryIds, setPinnedLibraryIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("soniq.pinnedLibraryIds");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  });
  const [libraryCollapsed, setLibraryCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("soniq.libraryCollapsed") === "1";
    } catch {
      return false;
    }
  });

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchFilter, setSearchFilter] = useState<SearchFilter>("all");
  const [searchResults, setSearchResults] = useState<YtmSearchResult | null>(null);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [trackInfoById, setTrackInfoById] = useState<Record<string, YtmTrackInfo>>({});
  const [trackInfoLoadingId, setTrackInfoLoadingId] = useState<string | null>(null);
  const [infoModalTrack, setInfoModalTrack] = useState<Track | null>(null);

  const [queue, setQueue] = useState<Track[]>(() => bootSession?.queue ?? INITIAL_TRACKS);
  const [queueIndex, setQueueIndex] = useState<number>(() => bootSession?.queueIndex ?? 0);
  const [queueMode, setQueueMode] = useState<QueueMode>(
    () => bootSession?.queueMode ?? "collection",
  );
  const [currentTrack, setCurrentTrack] = useState<Track>(
    () => bootSession?.currentTrack ?? INITIAL_TRACKS[0],
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [audioLoading, setAudioLoading] = useState<boolean>(false);
  const [qualityLabel, setQualityLabel] = useState<string>(() =>
    bootSettings.audioQuality === "128" ? "128 kbps AAC" : "256 kbps AAC",
  );
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(() =>
    bootSession && bootSettings.rememberPosition ? bootSession.currentTimeSec : 0,
  );
  const [audioDurationSec, setAudioDurationSec] = useState<number>(() =>
    bootSession ? bootSession.durationSec || bootSession.currentTrack.durationSec : 0,
  );
  const [volume, setVolume] = useState<number>(() => bootSession?.volume ?? 75);
  const [isMuted, setIsMuted] = useState<boolean>(() => bootSession?.isMuted ?? false);
  const [shuffle, setShuffle] = useState<boolean>(() => bootSession?.shuffle ?? false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => bootSession?.repeat ?? "off");
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);

  const [lyricsLines, setLyricsLines] = useState<LyricLine[]>(() =>
    bootSession ? [] : INITIAL_TRACKS[0].lyrics,
  );
  const [lyricsSynced, setLyricsSynced] = useState<boolean>(true);
  const [lyricsSource, setLyricsSource] = useState<string>(() =>
    bootSession ? "" : "Letras de ejemplo",
  );
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [lyricsFullscreenOpen, setLyricsFullscreenOpen] = useState<boolean>(false);
  const [expandedPlayerOpen, setExpandedPlayerOpen] = useState<boolean>(false);
  const [lyricOffsets, setLyricOffsets] = useState<Record<string, number>>({});

  const [navHistory, setNavHistory] = useState<NavEntry[]>([HOME_NAV_ENTRY]);
  const [navIndex, setNavIndex] = useState<number>(0);
  const isRestoringNavRef = useRef<boolean>(false);
  const navHistoryRef = useRef<NavEntry[]>([HOME_NAV_ENTRY]);
  const navIndexRef = useRef<number>(0);
  navHistoryRef.current = navHistory;
  navIndexRef.current = navIndex;

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [playlistContextMenu, setPlaylistContextMenu] =
    useState<PlaylistContextMenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [appVersion, setAppVersion] = useState<string>("0.5.0");
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [updatingApp, setUpdatingApp] = useState<boolean>(false);
  const [updateProgressPct, setUpdateProgressPct] = useState<number | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState<boolean>(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchSessionIdRef = useRef<number>(0);
  const searchLoadingMoreRef = useRef<boolean>(false);
  const savedLibraryItemsRef = useRef<PlaylistItem[]>(savedLibraryItems);
  savedLibraryItemsRef.current = savedLibraryItems;
  const toastTimerRef = useRef<number | null>(null);
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const activeSlotRef = useRef<0 | 1>(0);
  const standbyVideoIdRef = useRef<string | null>(null);
  const playRequestIdRef = useRef<number>(0);
  const loadedVideoIdRef = useRef<string | null>(null);
  const streamCacheRef = useRef<
    Map<
      string,
      {
        url: string;
        qualityLabel: string;
        durationSec?: number | null;
        thumbnailUrl?: string | null;
        expiresAt: number;
      }
    >
  >(new Map());
  const inFlightPrefetchRef = useRef<Set<string>>(new Set());
  const hoverPrefetchTimerRef = useRef<number | null>(null);
  const retriedWithYtDlpRef = useRef<Set<string>>(new Set());
  const consecutiveSkipFailuresRef = useRef<number>(0);
  const consecutiveOfflineChecksRef = useRef<number>(0);
  const wasPlayingBeforeOfflineRef = useRef<boolean>(false);
  const stallTimerRef = useRef<number | null>(null);
  const lastProgressTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const audioLoadingRef = useRef<boolean>(audioLoading);
  audioLoadingRef.current = audioLoading;
  const currentTrackRef = useRef<Track>(currentTrack);
  currentTrackRef.current = currentTrack;
  const handleNextRef = useRef<((autoAdvance?: boolean) => void) | null>(null);
  const startTrackPlaybackRef = useRef<
    ((track: Track, options?: StartPlaybackOptions) => Promise<void>) | null
  >(null);
  const radioPoolRef = useRef<Track[]>([]);
  const radioLoadingRef = useRef<boolean>(false);
  const radioInFlightRef = useRef<{
    version: number;
    promise: Promise<Track[]>;
  } | null>(null);
  const contextVersionRef = useRef<number>(0);
  const lyricsFullscreenOpenRef = useRef<boolean>(lyricsFullscreenOpen);
  lyricsFullscreenOpenRef.current = lyricsFullscreenOpen;
  const lastRecordedPlayRef = useRef<{ vid: string; at: number } | null>(null);
  const unshuffledQueueRef = useRef<Track[] | null>(null);
  const shuffleRef = useRef<boolean>(shuffle);
  shuffleRef.current = shuffle;
  const queueRef = useRef<Track[]>(queue);
  queueRef.current = queue;
  const queueLenRef = useRef<number>(queue.length);
  queueLenRef.current = queue.length;
  const currentTimeSecRef = useRef<number>(currentTimeSec);
  currentTimeSecRef.current = currentTimeSec;
  const pendingInitialSeekRef = useRef<number | null>(null);
  const prefetchTrackStreamRef = useRef<
    ((track: Track, allowAudioCache?: boolean) => Promise<void>) | null
  >(null);
  const appSettingsRef = useRef<AppSettings>(appSettings);
  appSettingsRef.current = appSettings;
  const accountConnectedRef = useRef<boolean>(account.connected);
  accountConnectedRef.current = account.connected;
  const syncRetryTimerRef = useRef<number | null>(null);
  const syncRetryCountRef = useRef<number>(0);
  const pendingOfflineSyncRef = useRef<boolean>(false);
  const wasOfflineRef = useRef<boolean>(isOffline);
  const isOfflineRef = useRef<boolean>(isOffline);
  isOfflineRef.current = isOffline;
  const initialSyncedRef = useRef<boolean>(initialSynced);
  initialSyncedRef.current = initialSynced;
  const checkingConnRef = useRef<boolean>(false);
  const playbackSnapshotRef = useRef<StoredPlaybackSession>({
    currentTrack,
    queue,
    queueIndex,
    queueMode,
    currentTimeSec,
    durationSec: audioDurationSec,
    volume,
    isMuted,
    shuffle,
    repeat: repeatMode,
    accountKey: getAccountKey(account) || undefined,
    savedAt: Date.now(),
  });
  playbackSnapshotRef.current = {
    currentTrack,
    queue,
    queueIndex,
    queueMode,
    currentTimeSec,
    durationSec: audioDurationSec,
    volume,
    isMuted,
    shuffle,
    repeat: repeatMode,
    accountKey: getAccountKey(account) || undefined,
    savedAt: Date.now(),
  };

  const getAudioBySlot = useCallback((slot: 0 | 1) => {
    return slot === 0 ? audioARef.current : audioBRef.current;
  }, []);

  const getActiveAudio = useCallback(() => {
    return getAudioBySlot(activeSlotRef.current);
  }, [getAudioBySlot]);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const updateTrackMeta = useCallback(
    (videoId: string, durationSec?: number | null, thumbnailUrl?: string | null) => {
      const validDur = durationSec && durationSec > 0 ? durationSec : null;
      const validThumb = thumbnailUrl && thumbnailUrl.trim() ? thumbnailUrl : null;
      if (!validDur && !validThumb) return;

      const patch = (t: Track): Track => {
        if (t.videoId !== videoId) return t;
        const needsDur = validDur !== null && t.durationSec !== validDur;
        const needsThumb =
          validThumb !== null &&
          (!t.thumbnailUrl ||
            t.thumbnailUrl.includes("sqp=") ||
            t.thumbnailUrl.includes("=w120") ||
            t.thumbnailUrl.includes("/hqdefault") ||
            t.thumbnailUrl.includes("/mqdefault"));
        if (!needsDur && !needsThumb) return t;
        return {
          ...t,
          durationSec: needsDur ? validDur! : t.durationSec,
          thumbnailUrl: needsThumb ? validThumb! : t.thumbnailUrl,
        };
      };

      setHomeTracks((prev) => prev.map(patch));
      setQueue((prev) => prev.map(patch));
      if (unshuffledQueueRef.current) {
        unshuffledQueueRef.current = unshuffledQueueRef.current.map(patch);
      }
      setPlayHistory((prev) =>
        prev.map((entry) =>
          entry.track.videoId === videoId
            ? { ...entry, track: patch(entry.track) }
            : entry,
        ),
      );
      setCurrentTrack(patch);
    },
    [],
  );

  const recordTrackPlay = useCallback((track: Track) => {
    const vid = track.videoId;
    if (!vid) return;
    const now = Date.now();
    if (
      lastRecordedPlayRef.current &&
      lastRecordedPlayRef.current.vid === vid &&
      now - lastRecordedPlayRef.current.at < 2000
    ) {
      return;
    }
    lastRecordedPlayRef.current = { vid, at: now };

    recentSessionPlaysRef.current = [
      { track, playedAt: now },
      ...recentSessionPlaysRef.current.filter((e) => (e.track.videoId || e.track.id) !== vid),
    ].slice(0, 25);
    setHistorySections((prev) =>
      mergeRecentSessionIntoHistory(prev, recentSessionPlaysRef.current),
    );
    if (playbackReportTimerRef.current !== null) {
      window.clearTimeout(playbackReportTimerRef.current);
      playbackReportTimerRef.current = null;
    }
    if (accountConnectedRef.current && isTauriRuntime()) {
      playbackReportTimerRef.current = window.setTimeout(() => {
        playbackReportTimerRef.current = null;
        if (
          accountConnectedRef.current &&
          isTauriRuntime() &&
          currentTrackRef.current.videoId === vid
        ) {
          void reportYtmPlayback(vid).catch(() => {});
        }
      }, 2500);
    }

    setPlayHistory((prev) => {
      const idx = prev.findIndex((e) => e.track.videoId === vid || e.track.id === track.id);
      let next: PlayHistoryEntry[];
      if (idx >= 0) {
        next = prev.map((entry, i) =>
          i === idx
            ? {
                track: {
                  ...entry.track,
                  ...track,
                  durationSec: track.durationSec || entry.track.durationSec,
                  thumbnailUrl: track.thumbnailUrl || entry.track.thumbnailUrl,
                },
                plays: entry.plays + 1,
                lastPlayedAt: now,
              }
            : entry,
        );
      } else {
        next = [{ track, plays: 1, lastPlayedAt: now }, ...prev];
      }
      next.sort((a, b) => b.plays - a.plays || b.lastPlayedAt - a.lastPlayedAt);
      const capped = next.slice(0, 120);
      savePlayHistory(capped);
      return capped;
    });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    const handleGlobalContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener("contextmenu", handleGlobalContextMenu);
    return () => {
      window.removeEventListener("contextmenu", handleGlobalContextMenu);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    applyTheme(theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!currentTrack.videoId) {
      setLyricsLines(currentTrack.lyrics);
      setLyricsSynced(currentTrack.lyrics.length > 1);
      setLyricsSource("Letras de ejemplo");
      setLyricsLoading(false);
      return;
    }

    let cancelled = false;
    setLyricsLoading(true);
    setLyricsLines([]);
    setLyricsSynced(false);
    setLyricsSource("Buscando letra…");

    getLyrics(
      currentTrack.videoId,
      currentTrack.title,
      currentTrack.artist,
      currentTrack.durationSec,
    )
      .then((res) => {
        if (cancelled) return;
        setLyricsLines(res.lines);
        setLyricsSynced(res.synced);
        setLyricsSource(res.source);
      })
      .catch(() => {
        if (cancelled) return;
        setLyricsLines([]);
        setLyricsSynced(false);
        setLyricsSource("Sin letra disponible");
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentTrack.artist,
    currentTrack.durationSec,
    currentTrack.id,
    currentTrack.lyrics,
    currentTrack.title,
    currentTrack.videoId,
  ]);

  const syncAccountData = useCallback(
    async (notifySuccess: boolean) => {
      if (syncRetryTimerRef.current) {
        window.clearTimeout(syncRetryTimerRef.current);
        syncRetryTimerRef.current = null;
      }

      const scheduleRetry = () => {
        const delays = [4000, 8000, 12000];
        const attempt = syncRetryCountRef.current;
        const delayMs = attempt < delays.length ? delays[attempt] : 15000;
        syncRetryCountRef.current = attempt + 1;
        syncRetryTimerRef.current = window.setTimeout(() => {
          syncRetryTimerRef.current = null;
          if (accountConnectedRef.current) {
            void syncAccountData(false);
          }
        }, delayMs);
      };

      setSyncingLibrary(true);
      try {
        if (isTauriRuntime()) {
          const sessionCheck = await invoke<SessionStatusDto>("ensure_ytm_session");
          if (sessionCheck.status === "guest") {
            pendingOfflineSyncRef.current = false;
            syncRetryCountRef.current = 0;
            setIsOffline(false);
            setSessionNeedsLogin(false);
            setInitialSynced(true);
            return;
          }
          if (sessionCheck.status === "offline") {
            pendingOfflineSyncRef.current = true;
            wasOfflineRef.current = true;
            setIsOffline(true);
            setSessionNeedsLogin(false);
            if (notifySuccess) {
              showToast("Sin conexión con YouTube Music. Reintentando…");
            }
            scheduleRetry();
            return;
          }
          if (sessionCheck.status === "not_premium") {
            pendingOfflineSyncRef.current = false;
            syncRetryCountRef.current = 0;
            accountConnectedRef.current = false;
            stopAllAudio();
            setAccount(GUEST_ACCOUNT);
            setIsOffline(false);
            setSessionNeedsLogin(false);
            setInitialSynced(false);
            setPlaylists(
              mergeLibraryPlaylists(INITIAL_PLAYLISTS, savedLibraryItemsRef.current, []),
            );
            setHomeTracks(INITIAL_TRACKS);
            setQuickAccess(QUICK_ACCESS);
            setMixes(TODAY_MIXES);
            setHomeShelves([]);
            setExpandedShelf(null);
            unshuffledQueueRef.current = null;
            setQueue([]);
            setQueueIndex(0);
            setCurrentTrack(INITIAL_TRACKS[0]);
            setLyricsLines([]);
            setLikedIds([]);
            setYtmTracksByBrowseId({});
            setAuthError(
              "Esta cuenta no tiene YouTube Premium ni YouTube Music Premium. Inicia sesión con una cuenta que tenga una suscripción activa.",
            );
            showToast("Se requiere YouTube Premium o YouTube Music Premium");
            return;
          }
          if (sessionCheck.status === "needs_login") {
            pendingOfflineSyncRef.current = false;
            syncRetryCountRef.current = 0;
            setIsOffline(false);
            setSessionNeedsLogin(true);
            showToast(
              "Tu sesión de Google expiró. Reconecta tu cuenta desde tu perfil.",
            );
            return;
          }
          setSessionNeedsLogin(false);
          if (sessionCheck.account.connected) {
            setAccount(sessionCheck.account);
          }
        }

        const [libRes, homeRes] = await Promise.all([getYtmLibrary(), getYtmHome()]);
        const recoveredFromOffline = wasOfflineRef.current;
        wasOfflineRef.current = false;
        pendingOfflineSyncRef.current = false;
        syncRetryCountRef.current = 0;
        setIsOffline(false);
        setSessionNeedsLogin(false);
        setInitialSynced(true);

        let remoteItems: PlaylistItem[] = [];
        if (libRes.connected) {
          remoteItems = [
            ...libRes.playlists.map(dtoToPlaylistItem),
            ...libRes.albums.map(dtoToPlaylistItem),
            ...(libRes.artists ?? []).map(dtoToPlaylistItem),
          ];
          if (remoteItems.length > 0) {
            setPlaylists((prev) => {
              const localOnes = prev.filter((p) => p.id.startsWith("local-"));
              return mergeLibraryPlaylists(
                remoteItems,
                savedLibraryItemsRef.current,
                localOnes,
              );
            });
          }

          void getYtmPlaylistTracks("VLLM")
            .then((likesDetail) => {
              const likedTracks = likesDetail.tracks.map(dtoToTrack);
              const keys = Array.from(
                new Set(likedTracks.map(getTrackLikeKey).filter(Boolean)),
              );
              setLikedIds(keys);
              setYtmTracksByBrowseId((prev) => ({
                ...prev,
                VLLM: likedTracks,
              }));
            })
            .catch(() => {});
        }

        if (homeRes.quickPicks.length > 0) {
          const realTracks = homeRes.quickPicks.map(dtoToTrack);
          setHomeTracks(realTracks);
          setQueue((prev) => {
            const hasReal = prev.some((t) => Boolean(t.videoId));
            return hasReal ? prev : realTracks;
          });
          setCurrentTrack((prev) => (!prev.videoId ? realTracks[0] : prev));
          realTracks.slice(0, 4).forEach((t) => {
            if (!t.videoId) return;
            void resolveAudioStream(t.videoId, "256", false)
              .then((stream) => {
                streamCacheRef.current.set(t.videoId!, {
                  url: stream.url,
                  qualityLabel: stream.qualityLabel,
                  durationSec: stream.durationSec,
                  thumbnailUrl: stream.thumbnailUrl,
                  expiresAt: Date.now() + 20 * 60 * 1000,
                });
                updateTrackMeta(t.videoId!, stream.durationSec, stream.thumbnailUrl);
              })
              .catch(() => {});
          });
        }

        const convertedShelves = (homeRes.shelves ?? []).map(dtoToHomeShelf);
        const hasLibraryShelf = convertedShelves.some((s) => {
          const lower = s.title.toLowerCase();
          return lower.includes("biblioteca") || lower.includes("library");
        });
        if (!hasLibraryShelf && remoteItems.length > 0) {
          convertedShelves.push({
            id: "shelf-library",
            title: "De tu biblioteca",
            layout: "cards",
            items: remoteItems.slice(0, 16).map((card) => ({ kind: "card", card })),
          });
        }
        setHomeShelves(convertedShelves);

        const convertedMixes = homeRes.mixes.map(dtoToMixCard);
        if (convertedMixes.length > 0) {
          setMixes(convertedMixes);
        }

        const listenAgainShelf = convertedShelves.find((s) => {
          const lower = s.title.toLowerCase();
          return lower.includes("volver a escuchar") || lower.includes("listen again");
        });
        const listenAgainCards =
          listenAgainShelf?.items
            .map((it) => it.card)
            .filter((c): c is PlaylistItem => Boolean(c)) ?? [];

        if (listenAgainCards.length > 0) {
          setQuickAccess(listenAgainCards.slice(0, 4));
        } else if (homeRes.mixes.length > 0) {
          setQuickAccess(homeRes.mixes.slice(0, 4).map(dtoToPlaylistItem));
        } else if (remoteItems.length > 0) {
          setQuickAccess(remoteItems.slice(0, 4));
        }

        if (notifySuccess) {
          showToast("Biblioteca de YouTube Music sincronizada");
        } else if (recoveredFromOffline) {
          showToast("Conexión restablecida");
        }
      } catch (err) {
        pendingOfflineSyncRef.current = true;
        wasOfflineRef.current = true;
        setIsOffline(true);
        scheduleRetry();
        if (notifySuccess && !isNetworkError(err)) {
          showToast(
            typeof err === "string"
              ? err
              : "No se pudo sincronizar la biblioteca",
          );
        }
      } finally {
        setSyncingLibrary(false);
      }
    },
    [showToast, updateTrackMeta],
  );

  const enterOfflineMode = useCallback(() => {
    clearStallTimer();
    const audioPlaying = Boolean(
      (audioARef.current && !audioARef.current.paused) ||
        (audioBRef.current && !audioBRef.current.paused),
    );
    if (
      wasPlayingBeforeOfflineRef.current ||
      isPlayingRef.current ||
      audioLoadingRef.current ||
      audioPlaying
    ) {
      wasPlayingBeforeOfflineRef.current = true;
    }
    for (const audio of [audioARef.current, audioBRef.current]) {
      if (audio && !audio.paused) {
        audio.pause();
      }
    }
    setIsPlaying(false);
    setAudioLoading(false);
    wasOfflineRef.current = true;
    pendingOfflineSyncRef.current = true;
    setIsOffline(true);
  }, [clearStallTimer]);

  const checkAndRecoverConnection = useCallback(
    async (manual = false) => {
      if (checkingConnRef.current) return;
      checkingConnRef.current = true;
      if (manual) {
        setCheckingConnection(true);
      }
      const resumeIfNeeded = () => {
        if (!wasPlayingBeforeOfflineRef.current) return;
        wasPlayingBeforeOfflineRef.current = false;
        const track = currentTrackRef.current;
        if (!track.videoId) {
          setIsPlaying(true);
          return;
        }
        const activeAudio = getActiveAudio();
        if (
          activeAudio &&
          loadedVideoIdRef.current === track.videoId &&
          activeAudio.src &&
          activeAudio.readyState >= 2
        ) {
          void activeAudio.play().then(
            () => setIsPlaying(true),
            () => {
              void startTrackPlaybackRef.current?.(track, {
                bypassCache: true,
                initialSeekSec: currentTimeSecRef.current,
              });
            },
          );
          return;
        }
        void startTrackPlaybackRef.current?.(track, {
          bypassCache: true,
          initialSeekSec: currentTimeSecRef.current,
        });
      };
      try {
        const online = isTauriRuntime()
          ? await invoke<boolean>("check_network_online").catch(() => false)
          : typeof navigator === "undefined" || navigator.onLine;

        if (!online) {
          const browserOnline = typeof navigator === "undefined" || navigator.onLine;
          if (!manual && !isOfflineRef.current && browserOnline) {
            consecutiveOfflineChecksRef.current += 1;
            if (consecutiveOfflineChecksRef.current < 2) {
              return;
            }
          }
          enterOfflineMode();
          return;
        }

        consecutiveOfflineChecksRef.current = 0;

        if (
          isOfflineRef.current ||
          wasOfflineRef.current ||
          !initialSyncedRef.current ||
          pendingOfflineSyncRef.current ||
          manual
        ) {
          if (!initialSyncedRef.current || pendingOfflineSyncRef.current) {
            syncRetryCountRef.current = 0;
            await syncAccountData(false);
            if (!isOfflineRef.current) {
              resumeIfNeeded();
            }
          } else {
            wasOfflineRef.current = false;
            setIsOffline(false);
            showToast("Conexión restablecida");
            resumeIfNeeded();
          }
        }
      } finally {
        checkingConnRef.current = false;
        if (manual) {
          setCheckingConnection(false);
        }
      }
    },
    [enterOfflineMode, getActiveAudio, showToast, syncAccountData],
  );

  const stopAllAudio = useCallback(() => {
    clearStallTimer();
    wasPlayingBeforeOfflineRef.current = false;
    consecutiveOfflineChecksRef.current = 0;
    consecutiveSkipFailuresRef.current = 0;
    if (syncRetryTimerRef.current) {
      window.clearTimeout(syncRetryTimerRef.current);
      syncRetryTimerRef.current = null;
    }
    syncRetryCountRef.current = 0;
    pendingOfflineSyncRef.current = false;
    playRequestIdRef.current += 1;
    contextVersionRef.current += 1;
    radioPoolRef.current = [];
    radioLoadingRef.current = false;
    radioInFlightRef.current = null;
    if (hoverPrefetchTimerRef.current) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
    loadedVideoIdRef.current = null;
    standbyVideoIdRef.current = null;
    streamCacheRef.current.clear();
    retriedWithYtDlpRef.current.clear();
    inFlightPrefetchRef.current.clear();

    for (const audio of [audioARef.current, audioBRef.current]) {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    }

    setQueueMode("collection");
    setIsPlaying(false);
    setAudioLoading(false);
    setCurrentTimeSec(0);
    setAudioDurationSec(0);
    setLyricsFullscreenOpen(false);
    setExpandedPlayerOpen(false);
    setInfoModalTrack(null);
    setContextMenu(null);
    setSearchQuery("");
    setSearchResults(null);
    setExpandedShelf(null);
    setActivePlaylistId(null);
    setActiveBrowseItem(null);
    setActiveArtist(null);
    setArtistError(null);
    isRestoringNavRef.current = true;
    setNavHistory([HOME_NAV_ENTRY]);
    setNavIndex(0);
  }, []);

  const restorePlaybackForAccount = useCallback((nextAccount: YtmAccount): boolean => {
    if (!appSettingsRef.current.rememberPlayback) {
      return false;
    }
    const saved = loadPlaybackSession();
    if (!saved?.currentTrack?.videoId) {
      return false;
    }
    const nextKey = getAccountKey(nextAccount);
    if (saved.accountKey && nextKey && saved.accountKey !== nextKey) {
      clearPlaybackSession();
      return false;
    }

    const restorePos =
      appSettingsRef.current.rememberPosition && saved.currentTimeSec > 0
        ? saved.currentTimeSec
        : 0;
    setCurrentTrack(saved.currentTrack);
    setQueue(saved.queue);
    setQueueIndex(saved.queueIndex);
    setQueueMode(saved.queueMode);
    setAudioDurationSec(saved.durationSec);
    setCurrentTimeSec(restorePos);
    pendingInitialSeekRef.current = restorePos > 0 ? restorePos : null;
    setShuffle(saved.shuffle);
    setRepeatMode(saved.repeat);
    setVolume(saved.volume);
    setIsMuted(saved.isMuted);
    window.setTimeout(() => {
      void prefetchTrackStreamRef.current?.(saved.currentTrack, true);
    }, 250);
    return true;
  }, []);

  useEffect(() => {
    let unlistenAuth: (() => void) | undefined;
    let unlistenRejected: (() => void) | undefined;
    let unlistenExpired: (() => void) | undefined;

    const resetLoggedOutView = () => {
      accountConnectedRef.current = false;
      stopAllAudio();
      setPlaylists(
        mergeLibraryPlaylists(INITIAL_PLAYLISTS, savedLibraryItemsRef.current, []),
      );
      setHomeTracks(INITIAL_TRACKS);
      setQuickAccess(QUICK_ACCESS);
      setMixes(TODAY_MIXES);
      setHomeShelves([]);
      setExpandedShelf(null);
      unshuffledQueueRef.current = null;
      setQueue([]);
      setQueueIndex(0);
      setCurrentTrack(INITIAL_TRACKS[0]);
      setLyricsLines([]);
      setLikedIds([]);
      setYtmTracksByBrowseId({});
      setInitialSynced(false);
      setSessionNeedsLogin(false);
    };

    if (isTauriRuntime()) {
      invoke<YtmAccount>("get_ytm_account")
        .then((acc) => {
          setAccount(acc);
          accountConnectedRef.current = acc.connected;
          if (acc.connected) {
            const savedKey = bootStateRef.current?.session?.accountKey;
            const accKey = getAccountKey(acc);
            if (savedKey && accKey && savedKey !== accKey) {
              clearPlaybackSession();
              unshuffledQueueRef.current = null;
              setQueue([]);
              setQueueIndex(0);
              setQueueMode("collection");
              setCurrentTrack(INITIAL_TRACKS[0]);
              setCurrentTimeSec(0);
              setAudioDurationSec(0);
              pendingInitialSeekRef.current = null;
            }
            void syncAccountData(false);
          }
        })
        .catch(() => {})
        .finally(() => {
          setAuthChecked(true);
        });

      listen<YtmAccount>("ytm-auth-changed", (event) => {
        const next = event.payload;
        setAccount(next);
        accountConnectedRef.current = next.connected;
        setAuthError(null);
        setLoginPending(false);
        setAuthChecked(true);
        if (next.connected) {
          restorePlaybackForAccount(next);
          void syncAccountData(true);
        } else {
          resetLoggedOutView();
        }
      })
        .then((fn) => {
          unlistenAuth = fn;
        })
        .catch(() => {});

      listen<AuthRejectionPayload>("ytm-auth-rejected", (event) => {
        const payload = event.payload;
        setAccount(GUEST_ACCOUNT);
        setLoginPending(false);
        setAuthChecked(true);
        resetLoggedOutView();
        setAuthError(payload.message);
        showToast(
          payload.code === "not_premium"
            ? "Se requiere YouTube Premium o YouTube Music Premium"
            : payload.message,
        );
      })
        .then((fn) => {
          unlistenRejected = fn;
        })
        .catch(() => {});

      listen("ytm-session-expired", () => {
        setSessionNeedsLogin(true);
        showToast("Tu sesión de Google expiró. Reconecta tu cuenta.");
      })
        .then((fn) => {
          unlistenExpired = fn;
        })
        .catch(() => {});
    }

    return () => {
      if (unlistenAuth) unlistenAuth();
      if (unlistenRejected) unlistenRejected();
      if (unlistenExpired) unlistenExpired();
    };
  }, [restorePlaybackForAccount, showToast, stopAllAudio, syncAccountData]);

  useEffect(() => {
    const handleOnline = () => {
      void checkAndRecoverConnection(false);
    };
    const handleOffline = () => {
      enterOfflineMode();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (syncRetryTimerRef.current) {
        window.clearTimeout(syncRetryTimerRef.current);
        syncRetryTimerRef.current = null;
      }
      clearStallTimer();
    };
  }, [checkAndRecoverConnection, clearStallTimer, enterOfflineMode]);

  useEffect(() => {
    if (!account.connected || !isTauriRuntime()) return;
    const intervalMs = isOffline ? 4000 : 15000;
    const timer = window.setInterval(() => {
      void checkAndRecoverConnection(false);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [account.connected, checkAndRecoverConnection, isOffline]);

  useEffect(() => {
    searchSessionIdRef.current += 1;
    searchLoadingMoreRef.current = false;
    setSearchLoadingMore(false);

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    const sessionId = searchSessionIdRef.current;
    setSearchLoading(true);
    setSearchError(null);

    const timer = window.setTimeout(() => {
      searchYtm(trimmed, searchFilter)
        .then((res) => {
          if (!cancelled && searchSessionIdRef.current === sessionId) {
            setSearchResults(res);
            res.songs
              .slice(0, 3)
              .map(dtoToTrack)
              .forEach((t) => void prefetchTrackStream(t, false));
          }
        })
        .catch((err) => {
          if (!cancelled && searchSessionIdRef.current === sessionId) {
            if (isNetworkError(err)) {
              enterOfflineMode();
              return;
            }
            setSearchError(
              typeof err === "string"
                ? err
                : "No se pudo completar la búsqueda en YouTube Music.",
            );
          }
        })
        .finally(() => {
          if (!cancelled && searchSessionIdRef.current === sessionId) {
            setSearchLoading(false);
          }
        });
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchFilter]);

  const handleLoadMoreSearch = useCallback(async () => {
    const token = searchResults?.continuationToken;
    if (
      searchFilter === "all" ||
      searchLoading ||
      searchLoadingMoreRef.current ||
      !token
    ) {
      return;
    }

    const sessionId = searchSessionIdRef.current;
    const activeFilter = searchFilter;
    const visitorData = searchResults?.visitorData ?? null;
    searchLoadingMoreRef.current = true;
    setSearchLoadingMore(true);

    try {
      const res = await searchYtmMore(token, visitorData, activeFilter);
      if (searchSessionIdRef.current !== sessionId) return;

      setSearchResults((prev) => {
        if (!prev) return prev;
        const songsRes = mergeUniqueByKey(prev.songs, res.songs, (t) => t.videoId || t.id);
        const videosRes = mergeUniqueByKey(prev.videos, res.videos, (t) => t.videoId || t.id);
        const albumsRes = mergeUniqueByKey(prev.albums, res.albums, (c) => c.browseId || c.id);
        const playlistsRes = mergeUniqueByKey(
          prev.playlists,
          res.playlists,
          (c) => c.browseId || c.id,
        );
        const artistsRes = mergeUniqueByKey(prev.artists, res.artists, (c) => c.browseId || c.id);

        const activeAdded =
          activeFilter === "songs"
            ? songsRes.added
            : activeFilter === "videos"
              ? videosRes.added
              : activeFilter === "albums"
                ? albumsRes.added
                : activeFilter === "playlists"
                  ? playlistsRes.added
                  : activeFilter === "artists"
                    ? artistsRes.added
                    : songsRes.added +
                      videosRes.added +
                      albumsRes.added +
                      playlistsRes.added +
                      artistsRes.added;

        const nextToken =
          res.continuationToken && res.continuationToken !== token && activeAdded > 0
            ? res.continuationToken
            : null;

        return {
          ...prev,
          songs: songsRes.items,
          videos: videosRes.items,
          albums: albumsRes.items,
          playlists: playlistsRes.items,
          artists: artistsRes.items,
          continuationToken: nextToken,
          visitorData: res.visitorData ?? prev.visitorData,
        };
      });
    } catch {
      if (searchSessionIdRef.current === sessionId) {
        setSearchResults((prev) => (prev ? { ...prev, continuationToken: null } : prev));
      }
    } finally {
      if (searchSessionIdRef.current === sessionId) {
        searchLoadingMoreRef.current = false;
        setSearchLoadingMore(false);
      }
    }
  }, [searchFilter, searchLoading, searchResults]);

  useEffect(() => {
    const vol = isMuted ? 0 : volume / 100;
    if (audioARef.current) audioARef.current.volume = vol;
    if (audioBRef.current) audioBRef.current.volume = vol;
  }, [isMuted, volume]);

  const startTrackPlayback = useCallback(
    async (track: Track, options?: StartPlaybackOptions) => {
      const forceYtDlp = options?.forceYtDlp ?? false;
      const bypassCache = (options?.bypassCache ?? false) || forceYtDlp;
      let needsFreshResolve = bypassCache;
      if (!options?.isAutoAdvance && !forceYtDlp && !bypassCache) {
        consecutiveSkipFailuresRef.current = 0;
      }
      clearStallTimer();
      lastProgressTimeRef.current = 0;
      const currentActive = getActiveAudio();
      const standbySlot: 0 | 1 = activeSlotRef.current === 0 ? 1 : 0;
      const standbyAudio = getAudioBySlot(standbySlot);
      const reqId = ++playRequestIdRef.current;

      if (options?.contextQueue) {
        contextVersionRef.current += 1;
        radioPoolRef.current = [];
        radioLoadingRef.current = false;
        radioInFlightRef.current = null;

        const base = options.contextQueue.length > 0 ? options.contextQueue : [track];
        const hasGivenIdx =
          typeof options.queueIndex === "number" &&
          options.queueIndex >= 0 &&
          options.queueIndex < base.length &&
          base[options.queueIndex]?.id === track.id;
        const existingIdx = hasGivenIdx
          ? options.queueIndex!
          : base.findIndex((t) => t.id === track.id);
        const nextQueue = existingIdx >= 0 ? base : [track, ...base];
        const nextIdx = existingIdx >= 0 ? existingIdx : 0;
        if (shuffleRef.current && nextQueue.length > 1) {
          unshuffledQueueRef.current = [...nextQueue];
          const shuffled = shuffleTracksKeepingCurrent(nextQueue, nextIdx);
          setQueue(shuffled.tracks);
          setQueueIndex(shuffled.nextIndex);
        } else {
          unshuffledQueueRef.current = null;
          setQueue(nextQueue);
          setQueueIndex(nextIdx);
        }
        setQueueMode(options.mode ?? "collection");
      } else if (typeof options?.queueIndex === "number") {
        setQueueIndex(Math.max(0, options.queueIndex));
      } else if (!forceYtDlp && queueLenRef.current === 0) {
        setQueue([track]);
        setQueueIndex(0);
      }

      const startAt =
        typeof options?.initialSeekSec === "number" && options.initialSeekSec > 0
          ? options.initialSeekSec
          : 0;
      const applyAudioInitialSeek = (audio: HTMLAudioElement) => {
        if (startAt <= 0) {
          pendingInitialSeekRef.current = null;
          return;
        }
        pendingInitialSeekRef.current = startAt;
        if (audio.readyState >= 1) {
          const d = audio.duration;
          const target =
            Number.isFinite(d) && d > 1
              ? Math.min(startAt, Math.max(0, d - 1))
              : startAt;
          try {
            audio.currentTime = target;
            setCurrentTimeSec(target);
          } catch {
            // El evento loadedmetadata aplicará la posición
          }
          pendingInitialSeekRef.current = null;
        }
      };

      setCurrentTrack(track);
      pendingInitialSeekRef.current = startAt > 0 ? startAt : null;
      setCurrentTimeSec(startAt);
      setAudioDurationSec(track.durationSec);
      if (!forceYtDlp && track.videoId) {
        recordTrackPlay(track);
      }

      if (!track.videoId) {
        loadedVideoIdRef.current = null;
        if (currentActive) {
          currentActive.pause();
          currentActive.removeAttribute("src");
          currentActive.load();
        }
        setAudioLoading(false);
        setIsPlaying(true);
        return;
      }

      if (!bypassCache) {
        retriedWithYtDlpRef.current.delete(track.videoId);

        if (
          standbyAudio &&
          standbyVideoIdRef.current === track.videoId &&
          standbyAudio.src &&
          standbyAudio.readyState >= 2
        ) {
          const prevSlot = activeSlotRef.current;
          if (currentActive) {
            currentActive.pause();
          }
          activeSlotRef.current = standbySlot;
          standbyVideoIdRef.current = null;
          loadedVideoIdRef.current = track.videoId;
          const cached = streamCacheRef.current.get(track.videoId);
          if (cached) {
            setQualityLabel(cached.qualityLabel);
            if (cached.durationSec) {
              setAudioDurationSec(cached.durationSec);
            }
            updateTrackMeta(track.videoId, cached.durationSec, cached.thumbnailUrl);
          }
          standbyAudio.currentTime = startAt;
          pendingInitialSeekRef.current = null;
          standbyAudio.volume = isMuted ? 0 : volume / 100;
          setAudioLoading(false);
          try {
            await standbyAudio.play();
            if (playRequestIdRef.current === reqId) {
              consecutiveSkipFailuresRef.current = 0;
              setIsPlaying(true);
            }
            return;
          } catch {
            if (playRequestIdRef.current !== reqId) return;
            activeSlotRef.current = prevSlot;
            loadedVideoIdRef.current = null;
            standbyVideoIdRef.current = null;
            standbyAudio.removeAttribute("src");
            standbyAudio.load();
            streamCacheRef.current.delete(track.videoId);
            needsFreshResolve = true;
          }
        }

        const cached = streamCacheRef.current.get(track.videoId);
        if (cached && cached.expiresAt > Date.now()) {
          if (cached.durationSec) {
            setAudioDurationSec(cached.durationSec);
          }
          updateTrackMeta(track.videoId, cached.durationSec, cached.thumbnailUrl);
          setQualityLabel(cached.qualityLabel);
          loadedVideoIdRef.current = track.videoId;
          setAudioLoading(false);
          if (currentActive) {
            currentActive.src = cached.url;
            applyAudioInitialSeek(currentActive);
            currentActive.volume = isMuted ? 0 : volume / 100;
            try {
              await currentActive.play();
              if (playRequestIdRef.current === reqId) {
                consecutiveSkipFailuresRef.current = 0;
                setIsPlaying(true);
              }
              return;
            } catch {
              if (playRequestIdRef.current !== reqId) return;
              loadedVideoIdRef.current = null;
              streamCacheRef.current.delete(track.videoId);
              needsFreshResolve = true;
            }
          } else {
            return;
          }
        }
      }

      if (currentActive) {
        currentActive.pause();
      }

      setAudioLoading(true);
      setIsPlaying(false);

      try {
        const stream = await resolveAudioStream(
          track.videoId,
          appSettingsRef.current.audioQuality,
          forceYtDlp,
          needsFreshResolve,
        );
        if (playRequestIdRef.current !== reqId) return;

        streamCacheRef.current.set(track.videoId, {
          url: stream.url,
          qualityLabel: stream.qualityLabel,
          durationSec: stream.durationSec,
          thumbnailUrl: stream.thumbnailUrl,
          expiresAt: Date.now() + 20 * 60 * 1000,
        });

        if (stream.durationSec) {
          setAudioDurationSec(stream.durationSec);
        }
        updateTrackMeta(track.videoId, stream.durationSec, stream.thumbnailUrl);

        setQualityLabel(stream.qualityLabel);
        loadedVideoIdRef.current = track.videoId;

        const targetAudio = getActiveAudio();
        if (targetAudio) {
          targetAudio.src = stream.url;
          applyAudioInitialSeek(targetAudio);
          targetAudio.volume = isMuted ? 0 : volume / 100;
          await targetAudio.play();
        }
        if (playRequestIdRef.current === reqId) {
          consecutiveSkipFailuresRef.current = 0;
          setIsPlaying(true);
        }
      } catch (err) {
        if (playRequestIdRef.current !== reqId) return;
        if (isNetworkError(err)) {
          setIsPlaying(false);
          wasPlayingBeforeOfflineRef.current = true;
          enterOfflineMode();
          return;
        }
        if (!forceYtDlp && !retriedWithYtDlpRef.current.has(track.videoId)) {
          retriedWithYtDlpRef.current.add(track.videoId);
          streamCacheRef.current.delete(track.videoId);
          void startTrackPlayback(track, {
            forceYtDlp: true,
            bypassCache: true,
            queueIndex: options?.queueIndex,
            initialSeekSec: startAt,
            isAutoAdvance: options?.isAutoAdvance,
          });
          return;
        }
        setIsPlaying(false);
        if (queueRef.current.length > 1 && consecutiveSkipFailuresRef.current < 3) {
          consecutiveSkipFailuresRef.current += 1;
          showToast("Pista no disponible, saltando a la siguiente…");
          window.setTimeout(() => {
            if (playRequestIdRef.current === reqId) {
              handleNextRef.current?.(true);
            }
          }, 350);
        } else {
          showToast(
            typeof err === "string"
              ? err
              : "No se pudo reproducir esta pista",
          );
        }
      } finally {
        if (playRequestIdRef.current === reqId) {
          setAudioLoading(false);
        }
      }
    },
    [
      clearStallTimer,
      enterOfflineMode,
      getActiveAudio,
      getAudioBySlot,
      isMuted,
      recordTrackPlay,
      showToast,
      updateTrackMeta,
      volume,
    ],
  );
  startTrackPlaybackRef.current = startTrackPlayback;

  const fetchNextSimilarTrack = useCallback(
    async (
      seedTrack: Track,
      excludeIds: Set<string>,
      excludeTitles: Set<string>,
      expectedVersion: number,
    ): Promise<Track | null> => {
      const isExcluded = (t: Track) => {
        if (excludeIds.has(t.id) || (t.videoId && excludeIds.has(t.videoId))) {
          return true;
        }
        const key = normalizeTitleKey(t.title);
        return Boolean(key) && excludeTitles.has(key);
      };

      const takeFromPool = (): Track | null => {
        while (radioPoolRef.current.length > 0) {
          const candidate = radioPoolRef.current.shift()!;
          if (!isExcluded(candidate)) {
            return candidate;
          }
        }
        return null;
      };

      const pooled = takeFromPool();
      if (pooled) return pooled;

      if (radioInFlightRef.current && radioInFlightRef.current.version === expectedVersion) {
        try {
          await radioInFlightRef.current.promise;
        } catch {
          return null;
        }
        if (contextVersionRef.current !== expectedVersion) return null;
        return takeFromPool();
      }

      if (!seedTrack.videoId || radioLoadingRef.current) return null;
      radioLoadingRef.current = true;

      const promise = getYtmRadioMix(seedTrack.videoId).then((dtos) => dtos.map(dtoToTrack));
      radioInFlightRef.current = { version: expectedVersion, promise };

      try {
        const tracks = await promise;
        if (contextVersionRef.current !== expectedVersion) return null;

        const candidates = tracks.filter((t) => !isExcluded(t));
        if (candidates.length === 0) return null;

        radioPoolRef.current = candidates.slice(1);
        return candidates[0];
      } catch {
        return null;
      } finally {
        if (radioInFlightRef.current?.promise === promise) {
          radioInFlightRef.current = null;
        }
        if (contextVersionRef.current === expectedVersion) {
          radioLoadingRef.current = false;
        }
      }
    },
    [],
  );

  const prefetchTrackStream = useCallback(
    async (track: Track, warmAudioBuffer = false) => {
      const vid = track.videoId;
      if (!vid) return;

      const standbySlot: 0 | 1 = activeSlotRef.current === 0 ? 1 : 0;
      const standbyAudio = getAudioBySlot(standbySlot);

      const existing = streamCacheRef.current.get(vid);
      if (existing && existing.expiresAt > Date.now()) {
        if (
          warmAudioBuffer &&
          standbyAudio &&
          loadedVideoIdRef.current !== vid &&
          standbyVideoIdRef.current !== vid
        ) {
          standbyVideoIdRef.current = vid;
          standbyAudio.src = existing.url;
          standbyAudio.load();
        }
        return;
      }

      if (inFlightPrefetchRef.current.has(vid)) return;
      inFlightPrefetchRef.current.add(vid);

      try {
        const stream = await resolveAudioStream(
          vid,
          appSettingsRef.current.audioQuality,
          false,
        );
        streamCacheRef.current.set(vid, {
          url: stream.url,
          qualityLabel: stream.qualityLabel,
          durationSec: stream.durationSec,
          thumbnailUrl: stream.thumbnailUrl,
          expiresAt: Date.now() + 20 * 60 * 1000,
        });
        updateTrackMeta(vid, stream.durationSec, stream.thumbnailUrl);
        const currentStandbySlot: 0 | 1 = activeSlotRef.current === 0 ? 1 : 0;
        const currentStandbyAudio = getAudioBySlot(currentStandbySlot);
        if (warmAudioBuffer && currentStandbyAudio && loadedVideoIdRef.current !== vid) {
          standbyVideoIdRef.current = vid;
          currentStandbyAudio.src = stream.url;
          currentStandbyAudio.load();
        }
      } catch {
        // Silencioso en precarga
      } finally {
        inFlightPrefetchRef.current.delete(vid);
      }
    },
    [getAudioBySlot, updateTrackMeta],
  );
  prefetchTrackStreamRef.current = prefetchTrackStream;

  const schedulePrefetchTrack = useCallback(
    (track: Track) => {
      if (!track.videoId) return;
      if (hoverPrefetchTimerRef.current) {
        window.clearTimeout(hoverPrefetchTimerRef.current);
      }
      hoverPrefetchTimerRef.current = window.setTimeout(() => {
        hoverPrefetchTimerRef.current = null;
        void prefetchTrackStream(track, false);
      }, 80);
    },
    [prefetchTrackStream],
  );

  const cancelPrefetchTrack = useCallback(() => {
    if (hoverPrefetchTimerRef.current) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (queue.length < 2) return;
    const currentIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
    if (currentIdx === -1) return;
    const nextIdx =
      currentIdx + 1 < queue.length ? currentIdx + 1 : repeatMode === "all" ? 0 : -1;
    if (nextIdx === -1) return;

    const nextTrack = queue[nextIdx];
    const afterNextIdx =
      nextIdx + 1 < queue.length
        ? nextIdx + 1
        : repeatMode === "all" && queue.length > 2
          ? 0
          : -1;
    const afterNextTrack =
      afterNextIdx >= 0 && afterNextIdx !== currentIdx ? queue[afterNextIdx] : null;

    const timer = window.setTimeout(() => {
      if (nextTrack?.videoId && nextTrack.videoId !== currentTrack.videoId) {
        void prefetchTrackStream(nextTrack, true);
      }
      if (
        afterNextTrack?.videoId &&
        afterNextTrack.videoId !== currentTrack.videoId &&
        afterNextTrack.videoId !== nextTrack?.videoId
      ) {
        void prefetchTrackStream(afterNextTrack, false);
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [currentTrack.id, currentTrack.videoId, prefetchTrackStream, queue, queueIndex, repeatMode]);

  useEffect(() => {
    if (
      queueMode !== "radio" ||
      repeatMode !== "off" ||
      !currentTrack.videoId ||
      queue.length === 0
    ) {
      return;
    }

    const activeIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
    if (activeIdx < queue.length - 1) return;

    const versionAtStart = contextVersionRef.current;
    const excludeIds = new Set<string>();
    const excludeTitles = new Set<string>();
    const currentKey = normalizeTitleKey(currentTrack.title);
    if (currentKey) excludeTitles.add(currentKey);
    for (const item of queue) {
      excludeIds.add(item.id);
      if (item.videoId) excludeIds.add(item.videoId);
      const key = normalizeTitleKey(item.title);
      if (key) excludeTitles.add(key);
    }

    void fetchNextSimilarTrack(
      currentTrack,
      excludeIds,
      excludeTitles,
      versionAtStart,
    ).then((nextSim) => {
      if (!nextSim || contextVersionRef.current !== versionAtStart) return;
      const nextKey = normalizeTitleKey(nextSim.title);
      setQueue((prev) => {
        if (
          prev.some(
            (t) =>
              t.id === nextSim.id ||
              (nextSim.videoId && t.videoId === nextSim.videoId) ||
              (Boolean(nextKey) && normalizeTitleKey(t.title) === nextKey),
          )
        ) {
          return prev;
        }
        return [...prev, nextSim];
      });
    });
  }, [currentTrack, fetchNextSimilarTrack, queue, queueIndex, queueMode, repeatMode]);

  useEffect(() => {
    if (!isPlaying || !currentTrack.videoId) return;
    const timer = window.setInterval(() => {
      const audio = getActiveAudio();
      if (audio && !audio.paused) {
        setCurrentTimeSec(Math.round(audio.currentTime * 20) / 20);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [currentTrack.videoId, getActiveAudio, isPlaying]);

  const handleTogglePlay = useCallback(() => {
    const audio = getActiveAudio();
    if (currentTrack.videoId && audio) {
      if (loadedVideoIdRef.current === currentTrack.videoId && audio.src) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          void audio.play().then(
            () => setIsPlaying(true),
            () => setIsPlaying(false),
          );
        }
        return;
      }
      void startTrackPlayback(currentTrack, {
        initialSeekSec:
          appSettingsRef.current.rememberPosition && currentTimeSecRef.current > 2
            ? currentTimeSecRef.current
            : 0,
      });
      return;
    }

    setIsPlaying((prev) => !prev);
  }, [currentTrack, getActiveAudio, isPlaying, startTrackPlayback]);

  const handleToggleShuffle = useCallback(() => {
    if (!shuffle) {
      setShuffle(true);
      if (queue.length > 1) {
        unshuffledQueueRef.current = [...queue];
        const currentIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
        const { tracks, nextIndex } = shuffleTracksKeepingCurrent(queue, currentIdx);
        setQueue(tracks);
        setQueueIndex(nextIndex);
      }
      return;
    }

    setShuffle(false);
    if (unshuffledQueueRef.current && unshuffledQueueRef.current.length > 0) {
      const currentMap = new Map<string, Track>();
      for (const t of queue) {
        currentMap.set(t.id, t);
      }
      const restored: Track[] = [];
      const seenIds = new Set<string>();
      for (const orig of unshuffledQueueRef.current) {
        const latest = currentMap.get(orig.id);
        if (latest && !seenIds.has(orig.id)) {
          restored.push(latest);
          seenIds.add(orig.id);
        }
      }
      for (const t of queue) {
        if (!seenIds.has(t.id)) {
          restored.push(t);
          seenIds.add(t.id);
        }
      }
      const restoredIdx = restored.findIndex((t) => t.id === currentTrack.id);
      setQueue(restored);
      setQueueIndex(restoredIdx >= 0 ? restoredIdx : 0);
    }
    unshuffledQueueRef.current = null;
  }, [currentTrack.id, queue, queueIndex, shuffle]);

  const handleToggleRepeat = useCallback(() => {
    setRepeatMode((prev) => {
      const next: RepeatMode = prev === "off" ? "all" : prev === "all" ? "one" : "off";
      if (next === "one") {
        showToast("Repitiendo esta canción");
      } else if (next === "all") {
        showToast("Repitiendo lista");
      } else {
        showToast("Repetición desactivada");
      }
      return next;
    });
  }, [showToast]);

  const handleNext = useCallback(
    (autoAdvance = false) => {
      if (queue.length === 0) return;
      const currentIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
      let nextIdx = -1;

      if (currentIdx + 1 < queue.length) {
        nextIdx = currentIdx + 1;
      } else if (repeatMode !== "off") {
        nextIdx = 0;
      } else {
        const audio = getActiveAudio();
        if (audio) {
          audio.pause();
        }
        setIsPlaying(false);

        if (!currentTrack.videoId) {
          setCurrentTimeSec(0);
          return;
        }

        const versionAtStart = contextVersionRef.current;
        const excludeIds = new Set<string>();
        const excludeTitles = new Set<string>();
        const currentKey = normalizeTitleKey(currentTrack.title);
        if (currentKey) excludeTitles.add(currentKey);
        for (const item of queue) {
          excludeIds.add(item.id);
          if (item.videoId) excludeIds.add(item.videoId);
          const key = normalizeTitleKey(item.title);
          if (key) excludeTitles.add(key);
        }

        void fetchNextSimilarTrack(
          currentTrack,
          excludeIds,
          excludeTitles,
          versionAtStart,
        ).then((nextSim) => {
          if (!nextSim || contextVersionRef.current !== versionAtStart) {
            setCurrentTimeSec(0);
            return;
          }
          const baseQueue = queueRef.current;
          const idx = baseQueue.length;
          setQueueMode("radio");
          setQueue([...baseQueue, nextSim]);
          setQueueIndex(idx);
          void startTrackPlayback(nextSim, {
            queueIndex: idx,
            isAutoAdvance: autoAdvance,
          });
        });
        return;
      }

      void startTrackPlayback(queue[nextIdx], {
        queueIndex: nextIdx,
        isAutoAdvance: autoAdvance,
      });
    },
    [
      currentTrack,
      fetchNextSimilarTrack,
      getActiveAudio,
      queue,
      queueIndex,
      repeatMode,
      startTrackPlayback,
    ],
  );
  handleNextRef.current = handleNext;

  const handlePrev = useCallback(() => {
    if (queue.length === 0) return;
    if (currentTimeSec > 4) {
      const audio = getActiveAudio();
      if (audio && currentTrack.videoId) {
        audio.currentTime = 0;
      }
      setCurrentTimeSec(0);
      return;
    }

    const currentIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
    if (currentIdx > 0) {
      const prevIdx = currentIdx - 1;
      void startTrackPlayback(queue[prevIdx], { queueIndex: prevIdx });
    } else if (repeatMode !== "off" && queue.length > 1) {
      const prevIdx = queue.length - 1;
      void startTrackPlayback(queue[prevIdx], { queueIndex: prevIdx });
    } else {
      const audio = getActiveAudio();
      if (audio && currentTrack.videoId) {
        audio.currentTime = 0;
      }
      setCurrentTimeSec(0);
    }
  }, [
    currentTimeSec,
    currentTrack.id,
    currentTrack.videoId,
    getActiveAudio,
    queue,
    queueIndex,
    repeatMode,
    startTrackPlayback,
  ]);

  const handleSeek = useCallback(
    (sec: number) => {
      pendingInitialSeekRef.current = null;
      setCurrentTimeSec(sec);
      const audio = getActiveAudio();
      if (audio && currentTrack.videoId && Number.isFinite(sec)) {
        audio.currentTime = sec;
      }
    },
    [currentTrack.videoId, getActiveAudio],
  );

  const persistPlaybackSession = useCallback(() => {
    const snap = playbackSnapshotRef.current;
    if (
      !accountConnectedRef.current ||
      !appSettingsRef.current.rememberPlayback ||
      !snap.currentTrack.videoId
    ) {
      return;
    }
    savePlaybackSession(snap);
  }, []);

  useEffect(() => {
    saveAppSettings(appSettings);
    if (!appSettings.rememberPlayback) {
      clearPlaybackSession();
    }
  }, [appSettings]);

  useEffect(() => {
    const restoredTrack = bootStateRef.current?.session?.currentTrack;
    if (!isTauriRuntime() || !restoredTrack?.videoId) return;
    const timer = window.setTimeout(() => {
      void prefetchTrackStream(restoredTrack, true);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [prefetchTrackStream]);

  useEffect(() => {
    persistPlaybackSession();
  }, [
    appSettings.rememberPlayback,
    audioDurationSec,
    currentTrack,
    isMuted,
    isPlaying,
    persistPlaybackSession,
    queue,
    queueIndex,
    queueMode,
    repeatMode,
    shuffle,
    volume,
  ]);

  useEffect(() => {
    if (!isPlaying || !currentTrack.videoId || !appSettings.rememberPlayback) {
      return;
    }
    const timer = window.setInterval(persistPlaybackSession, 4000);
    return () => window.clearInterval(timer);
  }, [
    appSettings.rememberPlayback,
    currentTrack.videoId,
    isPlaying,
    persistPlaybackSession,
  ]);

  useEffect(() => {
    window.addEventListener("beforeunload", persistPlaybackSession);
    window.addEventListener("pagehide", persistPlaybackSession);
    return () => {
      window.removeEventListener("beforeunload", persistPlaybackSession);
      window.removeEventListener("pagehide", persistPlaybackSession);
    };
  }, [persistPlaybackSession]);

  const mediaHandlersRef = useRef({
    togglePlay: handleTogglePlay,
    next: () => handleNext(false),
    prev: handlePrev,
    seek: handleSeek,
  });
  mediaHandlersRef.current = {
    togglePlay: handleTogglePlay,
    next: () => handleNext(false),
    prev: handlePrev,
    seek: handleSeek,
  };

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      if (typeof MediaMetadata !== "undefined") {
        ms.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.artist,
          album: currentTrack.album || currentTrack.playlistName || "Koda",
          artwork: currentTrack.thumbnailUrl
            ? [{ src: currentTrack.thumbnailUrl, sizes: "512x512", type: "image/jpeg" }]
            : [],
        });
      }
      ms.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignorar si WebView no soporta MediaMetadata
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Acción no soportada
      }
    };
    safeSet("play", () => {
      if (!audioARef.current?.paused || !audioBRef.current?.paused) return;
      mediaHandlersRef.current.togglePlay();
    });
    safeSet("pause", () => {
      if (audioARef.current?.paused && audioBRef.current?.paused) return;
      mediaHandlersRef.current.togglePlay();
    });
    safeSet("previoustrack", () => mediaHandlersRef.current.prev());
    safeSet("nexttrack", () => mediaHandlersRef.current.next());
    safeSet("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        mediaHandlersRef.current.seek(details.seekTime);
      }
    });
    return () => {
      safeSet("play", null);
      safeSet("pause", null);
      safeSet("previoustrack", null);
      safeSet("nexttrack", null);
      safeSet("seekto", null);
    };
  }, []);

  useEffect(() => {
    if (currentTrack.videoId || !isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentTimeSec((prev) => {
        if (prev + 1 >= currentTrack.durationSec) {
          if (repeatMode === "one" || (repeatMode === "all" && queue.length <= 1)) return 0;
          handleNext(true);
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [currentTrack.durationSec, currentTrack.videoId, handleNext, isPlaying, queue.length, repeatMode]);

  const showLoginScreen = authChecked && !account.connected;
  const showPlayer = authChecked && account.connected;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!showPlayer || !initialSynced || isOffline || sessionNeedsLogin) return;

      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.code === "Space" && !isInput) {
        e.preventDefault();
        handleTogglePlay();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleTogglePlay, initialSynced, isOffline, sessionNeedsLogin, showPlayer]);

  const handleLoginGoogle = async (forceChooseAccount: boolean) => {
    setAuthError(null);
    if (!isTauriRuntime()) {
      const msg =
        "Usa la ventana nativa de Soniq (no el navegador) para conectar Google.";
      setAuthError(msg);
      showToast(msg);
      return;
    }
    setLoginPending(true);
    try {
      await invoke("open_ytm_login", { forceChooseAccount });
      showToast("Completa el inicio de sesión en la ventana de Google");
    } catch (err) {
      const msg = formatErrorMessage(
        err,
        "No se pudo abrir la ventana de Google.",
      );
      setAuthError(msg);
      showToast(msg);
    } finally {
      setLoginPending(false);
    }
  };

  const handleLogout = async () => {
    setAuthError(null);
    accountConnectedRef.current = false;
    stopAllAudio();
    setPlaylists(
      mergeLibraryPlaylists(INITIAL_PLAYLISTS, savedLibraryItemsRef.current, []),
    );
    setHomeTracks(INITIAL_TRACKS);
    setQuickAccess(QUICK_ACCESS);
    setMixes(TODAY_MIXES);
    setHomeShelves([]);
    setExpandedShelf(null);
    unshuffledQueueRef.current = null;
    setQueue([]);
    setQueueIndex(0);
    setCurrentTrack(INITIAL_TRACKS[0]);
    setLyricsLines([]);
    setLikedIds([]);
    setYtmTracksByBrowseId({});
    setArtistPagesById({});
    setActiveArtist(null);
    setHistoryOpen(false);
    setHistorySections([]);
    setHistoryError(null);
    recentSessionPlaysRef.current = [];
    if (playbackReportTimerRef.current !== null) {
      window.clearTimeout(playbackReportTimerRef.current);
      playbackReportTimerRef.current = null;
    }
    setPlaylistEditMode(false);
    setPlaylistRecsPool([]);
    playlistRecsSeenRef.current.clear();
    setInitialSynced(false);
    setSessionNeedsLogin(false);

    if (!isTauriRuntime() || !account.connected) {
      setAccount(GUEST_ACCOUNT);
      return;
    }

    try {
      const guest = await invoke<YtmAccount>("logout_ytm");
      setAccount(guest);
    } catch (err) {
      const msg = formatErrorMessage(err, "No se pudo cerrar la sesión.");
      setAuthError(msg);
      showToast(msg);
    }
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = ACCENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setTheme((prev) => ({
      ...prev,
      presetId: preset.id,
      accent: preset.accent,
      secondary: preset.secondary,
    }));
  };

  const handleCustomAccent = (hex: string) => {
    setTheme((prev) => ({
      ...prev,
      presetId: "custom",
      accent: hex,
    }));
  };

  const handleToggleLiquidGlass = () => {
    setTheme((prev) => ({
      ...prev,
      liquidGlass: !prev.liquidGlass,
    }));
  };

  const handleToggleDynamicBackdrop = () => {
    setTheme((prev) => ({
      ...prev,
      dynamicBackdrop: !prev.dynamicBackdrop,
    }));
  };

  const handleUpdateAppSettings = (patch: Partial<AppSettings>) => {
    const prevSettings = appSettingsRef.current;
    const next: AppSettings = { ...prevSettings, ...patch };
    if (patch.startWithWindows === false) {
      next.startMinimized = false;
    }
    if (patch.audioQuality && patch.audioQuality !== prevSettings.audioQuality) {
      streamCacheRef.current.clear();
      standbyVideoIdRef.current = null;
      if (!isPlaying) {
        setQualityLabel(
          patch.audioQuality === "128" ? "128 kbps AAC" : "256 kbps AAC",
        );
      }
    }
    setAppSettings(next);

    const desktopChanged =
      patch.minimizeToTray !== undefined ||
      patch.startWithWindows !== undefined ||
      patch.startMinimized !== undefined ||
      patch.miniPlayerEnabled !== undefined ||
      patch.miniPlayerStyle !== undefined;
    const autostartChanged =
      patch.startWithWindows !== undefined || patch.startMinimized !== undefined;

    if (desktopChanged && isTauriRuntime()) {
      void syncDesktopSettings({
        minimizeToTray: next.minimizeToTray,
        startWithWindows: next.startWithWindows,
        startMinimized: next.startMinimized,
        miniPlayerEnabled: next.miniPlayerEnabled,
        miniPlayerStyle: next.miniPlayerStyle,
        updateAutostart: autostartChanged,
      }).catch((err) => {
        setAppSettings(prevSettings);
        showToast(
          formatErrorMessage(err, "No se pudo aplicar la configuración del sistema"),
        );
      });
    }
  };

  const artistCacheRef = useRef<Record<string, YtmArtistPageDto>>({});
  artistCacheRef.current = artistPagesById;

  const openArtistPage = useCallback(
    async (browseId: string, name: string, thumbnailUrl?: string) => {
      setSearchQuery("");
      setExpandedShelf(null);
      setHistoryOpen(false);
      setActivePlaylistId(null);
      setActiveBrowseItem(null);
      setExpandedPlayerOpen(false);
      setArtistError(null);
      setActiveArtist({ browseId, name, thumbnailUrl });

      const cached = artistCacheRef.current[browseId];
      if (cached) {
        setActiveArtist({
          browseId: cached.browseId,
          name: cached.name || name,
          thumbnailUrl: cached.avatarUrl || thumbnailUrl,
        });
        return;
      }

      setArtistLoading(true);
      try {
        const page = await getYtmArtistPage(browseId);
        setArtistPagesById((prev) => ({
          ...prev,
          [browseId]: page,
          [page.browseId]: page,
        }));
        setActiveArtist((curr) =>
          curr && curr.browseId === browseId
            ? {
                browseId: page.browseId,
                name: page.name || curr.name,
                thumbnailUrl: page.avatarUrl || curr.thumbnailUrl,
              }
            : curr,
        );
      } catch (err) {
        if (isNetworkError(err)) {
          enterOfflineMode();
          return;
        }
        setArtistError(
          formatErrorMessage(err, "No se pudo cargar la página del artista"),
        );
      } finally {
        setArtistLoading(false);
      }
    },
    [],
  );

  const openPlaylistOrBrowseItem = async (item: PlaylistItem, autoPlay = false) => {
    if (item.category === "artist" && item.browseId && !autoPlay) {
      void openArtistPage(item.browseId, item.title, item.thumbnailUrl);
      return;
    }

    setSearchQuery("");
    setExpandedShelf(null);
    setHistoryOpen(false);
    setActiveArtist(null);
    if (!autoPlay) {
      setExpandedPlayerOpen(false);
    }
    const existsInSidebar = playlists.some((p) => p.id === item.id);
    if (existsInSidebar) {
      setActivePlaylistId(item.id);
      setActiveBrowseItem(null);
    } else {
      setActivePlaylistId(null);
      setActiveBrowseItem(item);
    }

    if (!item.browseId) {
      if (autoPlay) {
        const ids = item.pinnedLikes ? likedIds : item.trackIds;
        const pool = [...homeTracks, ...queue];
        const localTracks = ids
          .map((id) => pool.find((t) => t.id === id))
          .filter((t): t is Track => Boolean(t));
        if (localTracks[0]) {
          const startIdx =
            shuffleRef.current && localTracks.length > 1
              ? Math.floor(Math.random() * localTracks.length)
              : 0;
          void startTrackPlayback(localTracks[startIdx], {
            contextQueue: localTracks,
            queueIndex: startIdx,
          });
        }
      }
      return;
    }

    const cached = ytmTracksByBrowseId[item.browseId];
    const cachedMeta = ytmMetaByBrowseId[item.browseId];
    if (cached) {
      if (cachedMeta) {
        setActiveBrowseItem((prev) => {
          if (!prev || prev.browseId !== item.browseId) return prev;
          return {
            ...prev,
            title: cachedMeta.title || prev.title,
            subtitle: cachedMeta.subtitle || prev.subtitle,
            thumbnailUrl: prev.thumbnailUrl || cachedMeta.thumbnailUrl,
            artistName: cachedMeta.artistName ?? prev.artistName,
            artistBrowseId: cachedMeta.artistBrowseId ?? prev.artistBrowseId,
            description: cachedMeta.description ?? prev.description,
            editable: cachedMeta.editable ?? prev.editable,
            privacy: cachedMeta.privacy ?? prev.privacy,
          };
        });
      }
      if (autoPlay && cached[0]) {
        const startIdx =
          shuffleRef.current && cached.length > 1
            ? Math.floor(Math.random() * cached.length)
            : 0;
        void startTrackPlayback(cached[startIdx], {
          contextQueue: cached,
          queueIndex: startIdx,
        });
      } else {
        cached.slice(0, 4).forEach((t) => void prefetchTrackStream(t, false));
      }
      return;
    }

    setPlaylistLoading(true);
    try {
      const detail = await getYtmPlaylistTracks(item.browseId);
      const tracks = detail.tracks.map(dtoToTrack);
      const resolvedTitle =
        detail.title && detail.title !== "Lista de YouTube Music"
          ? detail.title
          : undefined;
      const resolvedSub =
        detail.subtitle && detail.subtitle !== "YouTube Music"
          ? detail.subtitle
          : undefined;

      setYtmTracksByBrowseId((prev) => ({
        ...prev,
        [item.browseId!]: tracks,
      }));
      if (item.browseId === "VLLM" || detail.browseId === "VLLM") {
        setLikedIds(
          Array.from(new Set(tracks.map(getTrackLikeKey).filter(Boolean))),
        );
      }
      setYtmMetaByBrowseId((prev) => ({
        ...prev,
        [item.browseId!]: {
          title: resolvedTitle,
          subtitle: resolvedSub,
          thumbnailUrl: detail.thumbnailUrl || undefined,
          artistName: detail.artistName || undefined,
          artistBrowseId: detail.artistBrowseId || undefined,
          description: detail.description || undefined,
          editable: Boolean(detail.editable),
          privacy: detail.privacy ?? undefined,
        },
      }));
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.browseId !== item.browseId) return p;
          return {
            ...p,
            description: detail.description ?? p.description,
            editable: Boolean(detail.editable) || Boolean(p.editable),
            privacy: detail.privacy ?? p.privacy,
          };
        }),
      );
      setActiveBrowseItem((prev) => {
        if (!prev || prev.browseId !== item.browseId) return prev;
        return {
          ...prev,
          title: resolvedTitle ?? prev.title,
          subtitle: resolvedSub ?? prev.subtitle,
          thumbnailUrl: prev.thumbnailUrl || detail.thumbnailUrl || undefined,
          artistName: detail.artistName || prev.artistName,
          artistBrowseId: detail.artistBrowseId || prev.artistBrowseId,
          description: detail.description || prev.description,
          editable: Boolean(detail.editable) || Boolean(prev.editable),
          privacy: detail.privacy ?? prev.privacy,
        };
      });
      if (autoPlay && tracks[0]) {
        const startIdx =
          shuffleRef.current && tracks.length > 1
            ? Math.floor(Math.random() * tracks.length)
            : 0;
        void startTrackPlayback(tracks[startIdx], {
          contextQueue: tracks,
          queueIndex: startIdx,
        });
      } else {
        tracks.slice(0, 4).forEach((t) => void prefetchTrackStream(t, false));
      }
    } catch (err) {
      if (isNetworkError(err)) {
        enterOfflineMode();
        return;
      }
      showToast(
        typeof err === "string" ? err : "No se pudieron cargar las canciones",
      );
    } finally {
      setPlaylistLoading(false);
    }
  };

  const trackInfoCacheRef = useRef<Record<string, YtmTrackInfo>>({});
  trackInfoCacheRef.current = trackInfoById;

  const loadTrackInfo = useCallback(async (track: Track): Promise<YtmTrackInfo | null> => {
    const key = track.videoId || track.id;
    const cached = trackInfoCacheRef.current[key];
    if (cached) return cached;

    setTrackInfoLoadingId(key);
    try {
      const info = await getYtmTrackInfo(
        track.videoId || "",
        track.title,
        track.artist,
        track.album || undefined,
      );
      setTrackInfoById((prev) => ({ ...prev, [key]: info }));
      return info;
    } catch {
      return null;
    } finally {
      setTrackInfoLoadingId((curr) => (curr === key ? null : curr));
    }
  }, []);

  const handleOpenExternalUrl = useCallback((url: string) => {
    void openUrl(url).catch(() => {
      window.open(url, "_blank", "noopener,noreferrer");
    });
  }, []);

  const handleGoToArtist = async (
    track: Track,
    explicitBrowseId?: string,
    explicitName?: string,
  ) => {
    setInfoModalTrack(null);
    const key = track.videoId || track.id;
    let info: YtmTrackInfo | null = trackInfoCacheRef.current[key] ?? null;
    let browseId = explicitBrowseId || track.artistBrowseId || info?.artistBrowseId || undefined;

    if (!browseId && track.videoId) {
      info = await loadTrackInfo(track);
      browseId = info?.artistBrowseId || undefined;
    }

    const artistTitle =
      explicitName ||
      info?.artists[0]?.name ||
      track.artist.split(",")[0]?.trim() ||
      "Artista";

    if (browseId) {
      void openArtistPage(
        browseId,
        artistTitle,
        info?.artistThumbnailUrl || undefined,
      );
      return;
    }

    if (artistTitle && artistTitle !== "YouTube Music") {
      setExpandedPlayerOpen(false);
      setActivePlaylistId(null);
      setActiveBrowseItem(null);
      setActiveArtist(null);
      setExpandedShelf(null);
      setHistoryOpen(false);
      setSearchFilter("artists");
      setSearchQuery(artistTitle);
      return;
    }

    showToast("No hay página de artista disponible");
  };

  const handleGoToAlbum = async (
    track: Track,
    explicitBrowseId?: string,
    explicitName?: string,
  ) => {
    setInfoModalTrack(null);
    const key = track.videoId || track.id;
    let info: YtmTrackInfo | null = trackInfoCacheRef.current[key] ?? null;
    let browseId = explicitBrowseId || track.albumBrowseId || info?.albumBrowseId || undefined;

    if (!browseId && track.videoId) {
      info = await loadTrackInfo(track);
      browseId = info?.albumBrowseId || undefined;
    }

    const albumTitle = explicitName || info?.albumName || track.album || "";

    if (browseId) {
      void openPlaylistOrBrowseItem(
        {
          id: browseId,
          browseId,
          title: albumTitle || "Álbum",
          subtitle: info?.albumSubtitle || track.artist || "Álbum",
          category: "album",
          coverGradient: track.coverGradient,
          thumbnailUrl: info?.albumThumbnailUrl || track.thumbnailUrl,
          trackIds: [],
        },
        false,
      );
      return;
    }

    if (albumTitle) {
      setExpandedPlayerOpen(false);
      setActivePlaylistId(null);
      setActiveBrowseItem(null);
      setActiveArtist(null);
      setExpandedShelf(null);
      setHistoryOpen(false);
      setSearchFilter("albums");
      setSearchQuery(`${albumTitle} ${track.artist.split(",")[0]?.trim() || ""}`.trim());
      return;
    }

    showToast("Esta pista no tiene álbum asociado");
  };

  const handleShowTrackInfo = (track: Track) => {
    setInfoModalTrack(track);
    void loadTrackInfo(track);
  };

  const handlePlayMix = (mix?: MixCard) => {
    if (!mix) {
      const firstReal = homeTracks.find((t) => Boolean(t.videoId));
      if (firstReal) {
        const realPool = homeTracks.filter((t) => Boolean(t.videoId));
        void startTrackPlayback(firstReal, {
          contextQueue: realPool,
        });
        return;
      }
      const firstMixWithId = mixes.find((m) => Boolean(m.browseId));
      if (firstMixWithId) {
        handlePlayMix(firstMixWithId);
        return;
      }
      if (homeTracks[0]) {
        void startTrackPlayback(homeTracks[0], {
          contextQueue: homeTracks,
        });
      }
      return;
    }

    if (mix.browseId) {
      void openPlaylistOrBrowseItem(
        {
          id: mix.id,
          browseId: mix.browseId,
          title: mix.title,
          subtitle: mix.subtitle,
          category: "mix",
          coverGradient: mix.coverGradient,
          thumbnailUrl: mix.thumbnailUrl,
          trackIds: [],
        },
        false,
      );
      return;
    }

    const found =
      homeTracks.find((t) => t.playlistName.toLowerCase() === mix.title.toLowerCase()) ??
      homeTracks[1] ??
      homeTracks[0];
    if (found) {
      void startTrackPlayback(found, {
        contextQueue: [found],
        mode: "radio",
      });
    }
  };

  const handleCreatePlaylist = () => {
    setPlaylistModal({ mode: "create", seedTrack: null });
  };

  const handleOpenEditPlaylist = (playlist: PlaylistItem) => {
    const isSameActive =
      selectedPlaylist &&
      (selectedPlaylist.id === playlist.id ||
        (playlist.browseId && selectedPlaylist.browseId === playlist.browseId));
    if (isSameActive) {
      setPlaylistEditMode(true);
      return;
    }
    openNextPlaylistInEditRef.current = true;
    void openPlaylistOrBrowseItem(playlist, false);
    setPlaylistEditMode(true);
  };

  const handleSubmitCreatePlaylist = async (data: {
    title: string;
    description: string;
    privacyStatus: PlaylistPrivacy;
    seedTrack?: Track | null;
  }) => {
    const { title, description, privacyStatus, seedTrack } = data;

    if (account.connected && isTauriRuntime()) {
      setPlaylistMutationPending(true);
      try {
        const videoIds = seedTrack?.videoId ? [seedTrack.videoId] : undefined;
        const createdDto = await createYtmPlaylist({
          title,
          description,
          privacyStatus,
          videoIds,
        });
        const createdItem: PlaylistItem = {
          ...dtoToPlaylistItem(createdDto),
          description: description || undefined,
          editable: true,
          privacy: privacyStatus,
          thumbnailUrl: seedTrack?.thumbnailUrl ?? createdDto.thumbnailUrl ?? undefined,
          trackIds: [],
        };
        const createdBid = createdItem.browseId || createdItem.id;

        setPlaylists((prev) => {
          const likes = prev.filter((p) => p.pinnedLikes);
          const rest = prev.filter((p) => !p.pinnedLikes && p.id !== createdItem.id);
          return [...likes, createdItem, ...rest];
        });
        setYtmTracksByBrowseId((prev) => ({
          ...prev,
          [createdBid]: seedTrack ? [seedTrack] : [],
        }));
        setYtmMetaByBrowseId((prev) => ({
          ...prev,
          [createdBid]: {
            title: createdItem.title,
            subtitle: createdItem.subtitle,
            thumbnailUrl: createdItem.thumbnailUrl,
            description: createdItem.description,
            editable: true,
            privacy: privacyStatus,
          },
        }));

        if (seedTrack) {
          void getYtmPlaylistTracks(createdBid)
            .then((detail) => {
              const refreshed = detail.tracks.map(dtoToTrack);
              setYtmTracksByBrowseId((prev) => ({
                ...prev,
                [createdBid]: refreshed,
              }));
            })
            .catch(() => {});
        } else {
          openNextPlaylistInEditRef.current = true;
          setActiveBrowseItem(null);
          setActiveArtist(null);
          setExpandedShelf(null);
          setHistoryOpen(false);
          setActivePlaylistId(createdItem.id);
          setPlaylistEditMode(true);
        }

        setPlaylistModal(null);
        showToast(
          seedTrack ? `Agregada a ${createdItem.title}` : `Creada "${createdItem.title}"`,
        );
      } catch (err) {
        showToast(formatErrorMessage(err, "No se pudo crear la playlist"));
      } finally {
        setPlaylistMutationPending(false);
      }
      return;
    }

    const nextItem: PlaylistItem = {
      id: `local-${Date.now()}`,
      title,
      description: description || undefined,
      subtitle: seedTrack ? "Playlist · 1 tema" : "Playlist · 0 temas",
      category: "playlist",
      coverGradient:
        seedTrack?.coverGradient ??
        `linear-gradient(135deg, ${theme.accent} 0%, ${theme.secondary} 100%)`,
      thumbnailUrl: seedTrack?.thumbnailUrl,
      editable: true,
      trackIds: seedTrack ? [seedTrack.id] : [],
    };
    setPlaylists((prev) => [...prev, nextItem]);
    if (seedTrack) {
      setYtmTracksByBrowseId((prev) => ({
        ...prev,
        [nextItem.id]: [seedTrack],
      }));
    } else {
      openNextPlaylistInEditRef.current = true;
      setActiveBrowseItem(null);
      setActiveArtist(null);
      setExpandedShelf(null);
      setHistoryOpen(false);
      setActivePlaylistId(nextItem.id);
      setPlaylistEditMode(true);
    }
    setPlaylistModal(null);
    showToast(seedTrack ? `Agregada a ${nextItem.title}` : `Creada "${nextItem.title}"`);
  };

  const handleSubmitEditPlaylist = async (
    playlist: PlaylistItem,
    patch: {
      title: string;
      description: string;
      privacyStatus?: PlaylistPrivacy;
    },
  ) => {
    const browseId = playlist.browseId;
    if (browseId && account.connected && isTauriRuntime()) {
      setPlaylistMutationPending(true);
      try {
        await updateYtmPlaylist(browseId, {
          title: patch.title,
          description: patch.description,
          privacyStatus: patch.privacyStatus,
        });
      } catch (err) {
        showToast(formatErrorMessage(err, "No se pudo actualizar la playlist"));
        setPlaylistMutationPending(false);
        return;
      } finally {
        setPlaylistMutationPending(false);
      }
    }

    const nextDesc = patch.description || undefined;
    const nextPrivacy = patch.privacyStatus ?? playlist.privacy;
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlist.id || (browseId && p.browseId === browseId)
          ? { ...p, title: patch.title, description: nextDesc, privacy: nextPrivacy }
          : p,
      ),
    );
    if (browseId) {
      setYtmMetaByBrowseId((prev) => ({
        ...prev,
        [browseId]: {
          ...prev[browseId],
          title: patch.title,
          description: nextDesc,
          privacy: nextPrivacy,
          editable: true,
        },
      }));
    }
    setActiveBrowseItem((prev) =>
      prev && (prev.id === playlist.id || (browseId && prev.browseId === browseId))
        ? { ...prev, title: patch.title, description: nextDesc, privacy: nextPrivacy }
        : prev,
    );
    setPlaylistModal(null);
    showToast("Playlist actualizada");
  };

  const handleConfirmDeletePlaylist = async (playlist: PlaylistItem) => {
    const browseId = playlist.browseId;
    if (browseId && account.connected && isTauriRuntime()) {
      setPlaylistMutationPending(true);
      try {
        await deleteYtmPlaylist(browseId);
      } catch (err) {
        showToast(formatErrorMessage(err, "No se pudo eliminar la playlist"));
        setPlaylistMutationPending(false);
        return;
      } finally {
        setPlaylistMutationPending(false);
      }
    }

    setPlaylists((prev) =>
      prev.filter((p) => p.id !== playlist.id && (!browseId || p.browseId !== browseId)),
    );
    setPinnedLibraryIds((prev) => {
      const next = prev.filter((id) => id !== playlist.id);
      try {
        localStorage.setItem("soniq.pinnedLibraryIds", JSON.stringify(next));
      } catch {
        // Sin almacenamiento local disponible
      }
      return next;
    });
    const cacheKey = browseId || playlist.id;
    setYtmTracksByBrowseId((prev) => {
      if (!(cacheKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[cacheKey];
      return copy;
    });
    if (browseId) {
      setYtmMetaByBrowseId((prev) => {
        if (!(browseId in prev)) return prev;
        const copy = { ...prev };
        delete copy[browseId];
        return copy;
      });
    }
    if (
      activePlaylistId === playlist.id ||
      (browseId && activeBrowseItem?.browseId === browseId)
    ) {
      setActivePlaylistId(null);
      setActiveBrowseItem(null);
    }
    setPlaylistModal(null);
    showToast("Playlist eliminada");
  };

  const loadYtmHistory = useCallback(async (notifySuccess = false) => {
    if (!accountConnectedRef.current || !isTauriRuntime()) {
      setHistorySections([]);
      setHistoryError(null);
      return;
    }
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await getYtmHistory();
      const mapped = (res.sections ?? []).map((section) => ({
        title: section.title,
        tracks: section.tracks.map(dtoToTrack),
      }));
      setHistorySections(
        mergeRecentSessionIntoHistory(mapped, recentSessionPlaysRef.current),
      );
      if (notifySuccess) {
        showToast("Historial actualizado");
      }
    } catch (err) {
      if (isNetworkError(err)) {
        enterOfflineMode();
        return;
      }
      setHistoryError(
        formatErrorMessage(err, "No se pudo cargar el historial de YouTube Music"),
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [enterOfflineMode, showToast]);

  const handleOpenHistory = useCallback(() => {
    setExpandedPlayerOpen(false);
    setSearchQuery("");
    setExpandedShelf(null);
    setActivePlaylistId(null);
    setActiveBrowseItem(null);
    setActiveArtist(null);
    setHistoryOpen(true);
    void loadYtmHistory();
  }, [loadYtmHistory]);

  const handleToggleSubscribeArtist = async (artist: YtmArtistPageDto) => {
    if (!account.connected || !isTauriRuntime()) {
      showToast("Inicia sesión con Google para seguir artistas");
      return;
    }
    const channelId = artist.channelId || artist.browseId;
    if (!channelId || artistSubPendingId === artist.browseId) return;

    const nextSubscribed = !artist.subscribed;
    const prevArtistPages = artistPagesById;
    const prevPlaylists = playlists;
    const prevSaved = savedLibraryItemsRef.current;

    setArtistPagesById((prev) => {
      const next: Record<string, YtmArtistPageDto> = {};
      for (const [k, page] of Object.entries(prev)) {
        const matches =
          k === artist.browseId ||
          k === channelId ||
          page.browseId === artist.browseId ||
          page.channelId === channelId;
        next[k] = matches ? { ...page, subscribed: nextSubscribed } : page;
      }
      return next;
    });

    if (nextSubscribed) {
      const artistKey = artist.browseId || channelId;
      const alreadyInList = playlists.some(
        (p) => (p.browseId || p.id) === artistKey || (p.browseId || p.id) === channelId,
      );
      if (!alreadyInList) {
        const artistItem: PlaylistItem = {
          id: artistKey,
          browseId: artistKey,
          title: artist.name,
          subtitle: artist.subscribers || "Artista",
          category: "artist",
          coverGradient: `linear-gradient(135deg, ${theme.accent} 0%, ${theme.secondary} 100%)`,
          thumbnailUrl: artist.avatarUrl ?? undefined,
          pinnedLikes: false,
          editable: false,
          trackIds: [],
        };
        setPlaylists((prev) => [...prev, artistItem]);
      }
    } else {
      const matchesArtist = (p: PlaylistItem) => {
        const key = p.browseId || p.id;
        return key === artist.browseId || key === channelId;
      };
      setPlaylists((prev) => prev.filter((p) => !matchesArtist(p)));
      if (prevSaved.some(matchesArtist)) {
        const nextSaved = prevSaved.filter((p) => !matchesArtist(p));
        savedLibraryItemsRef.current = nextSaved;
        setSavedLibraryItems(nextSaved);
        saveLibraryItems(nextSaved);
      }
    }

    setArtistSubPendingId(artist.browseId);
    try {
      await setYtmArtistSubscription(channelId, nextSubscribed, artist.browseId);
      showToast(
        nextSubscribed
          ? `Siguiendo a ${artist.name}`
          : `Dejaste de seguir a ${artist.name}`,
      );
    } catch (err) {
      setArtistPagesById(prevArtistPages);
      setPlaylists(prevPlaylists);
      savedLibraryItemsRef.current = prevSaved;
      setSavedLibraryItems(prevSaved);
      saveLibraryItems(prevSaved);
      showToast(formatErrorMessage(err, "No se pudo actualizar la suscripción"));
    } finally {
      setArtistSubPendingId(null);
    }
  };

  const handleToggleLike = (track: Track = currentTrack) => {
    const key = getTrackLikeKey(track);
    if (!key) return;
    const exists = isTrackLiked(likedSet, track);
    const prevLikedSnapshot = likedIds;
    const prevVllmSnapshot = ytmTracksByBrowseId.VLLM;

    setLikedIds((prev) => {
      if (exists) {
        return prev.filter((id) => id !== key && id !== track.id);
      }
      return prev.includes(key) ? prev : [key, ...prev];
    });

    setYtmTracksByBrowseId((prev) => {
      const curr = prev.VLLM;
      if (!curr) return prev;
      if (exists) {
        return {
          ...prev,
          VLLM: curr.filter((t) => getTrackLikeKey(t) !== key && t.id !== track.id),
        };
      }
      const alreadyThere = curr.some(
        (t) => getTrackLikeKey(t) === key || t.id === track.id,
      );
      return alreadyThere ? prev : { ...prev, VLLM: [track, ...curr] };
    });

    showToast(exists ? "Quitada de Tus Me Gusta" : "Guardada en Tus Me Gusta");

    if (account.connected && track.videoId && isTauriRuntime()) {
      void setYtmLikeStatus(track.videoId, !exists).catch(() => {
        setLikedIds(prevLikedSnapshot);
        setYtmTracksByBrowseId((prev) => {
          if (prevVllmSnapshot === undefined) {
            const copy = { ...prev };
            delete copy.VLLM;
            return copy;
          }
          return { ...prev, VLLM: prevVllmSnapshot };
        });
        showToast("No se pudo actualizar Me gusta en YouTube Music");
      });
    }
  };

  const currentTrackLiked = isTrackLiked(likedSet, currentTrack);
  const desktopHandlersRef = useRef<DesktopMediaHandlers>({
    togglePlay: handleTogglePlay,
    prev: handlePrev,
    next: () => handleNext(false),
    seek: handleSeek,
    toggleLike: () => handleToggleLike(currentTrack),
    setVolume: (val: number) => {
      setVolume(val);
      if (val > 0 && isMuted) setIsMuted(false);
    },
    selectQueueIndex: (index: number) => {
      const target = queue[index];
      if (target) {
        void startTrackPlayback(target, { queueIndex: index });
      }
    },
  });
  desktopHandlersRef.current = {
    togglePlay: handleTogglePlay,
    prev: handlePrev,
    next: () => handleNext(false),
    seek: handleSeek,
    toggleLike: () => handleToggleLike(currentTrack),
    setVolume: (val: number) => {
      setVolume(val);
      if (val > 0 && isMuted) setIsMuted(false);
    },
    selectQueueIndex: (index: number) => {
      const target = queue[index];
      if (target) {
        void startTrackPlayback(target, { queueIndex: index });
      }
    },
  };

  const wholeCurrentSec = Math.floor(currentTimeSec);
  const miniPlayerAccent =
    appSettings.miniPlayerAccentMode === "custom"
      ? appSettings.miniPlayerCustomAccent
      : theme.accent;
  const miniPlayerSecondary =
    appSettings.miniPlayerAccentMode === "custom"
      ? appSettings.miniPlayerCustomSecondary
      : theme.secondary;

  const miniQueueData = useMemo<MiniPlayerQueuePayload>(() => {
    if (!account.connected || queue.length === 0) {
      return { items: [], activeIndex: -1 };
    }
    const activeIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
    const items = queue.map((t, i) => ({
      queueIndex: i,
      id: t.id,
      title: t.title,
      artist: t.artist,
      thumbnailUrl: t.thumbnailUrl,
      coverGradient: t.coverGradient,
      durationSec: t.durationSec,
    }));
    return { items, activeIndex: activeIdx };
  }, [account.connected, queue, queueIndex, currentTrack.id]);

  const miniPlayerSnapshot = useMemo<MiniPlayerSnapshot>(
    () => ({
      connected: account.connected,
      track: account.connected
        ? {
            id: currentTrack.id,
            title: currentTrack.title,
            artist: currentTrack.artist,
            thumbnailUrl: currentTrack.thumbnailUrl,
            coverGradient: currentTrack.coverGradient,
            durationSec: currentTrack.durationSec,
            isLiked: currentTrackLiked,
          }
        : null,
      isPlaying,
      audioLoading,
      currentTimeSec: wholeCurrentSec,
      durationSec:
        audioDurationSec > 0 ? audioDurationSec : currentTrack.durationSec,
      volume,
      isMuted,
      style: appSettings.miniPlayerStyle,
      idleOpacity: appSettings.miniPlayerIdleOpacity,
      idleCover: appSettings.miniPlayerIdleCover,
      accent: miniPlayerAccent,
      secondary: miniPlayerSecondary,
    }),
    [
      account.connected,
      currentTrack.id,
      currentTrack.title,
      currentTrack.artist,
      currentTrack.thumbnailUrl,
      currentTrack.coverGradient,
      currentTrack.durationSec,
      currentTrackLiked,
      isPlaying,
      audioLoading,
      wholeCurrentSec,
      audioDurationSec,
      volume,
      isMuted,
      appSettings.miniPlayerStyle,
      appSettings.miniPlayerIdleOpacity,
      appSettings.miniPlayerIdleCover,
      miniPlayerAccent,
      miniPlayerSecondary,
    ],
  );

  useDesktopBridge({
    appSettingsRef,
    accountConnectedRef,
    mediaHandlersRef: desktopHandlersRef,
    miniPlayerSnapshot,
    miniPlayerQueue: miniQueueData,
  });

  const handlePlayNext = (track: Track) => {
    if (queue.length === 0) {
      const base =
        currentTrack.videoId && currentTrack.id !== track.id
          ? [currentTrack, track]
          : [track];
      setQueue(base);
      setQueueIndex(0);
    } else {
      setQueue((prev) => {
        const idx = resolveQueueIndex(prev, queueIndex, currentTrack.id);
        if (prev[idx + 1]?.id === track.id) return prev;
        const copy = [...prev];
        copy.splice(idx + 1, 0, track);
        return copy;
      });
    }
    showToast("Se reproducirá a continuación");
  };

  const handleAddToQueue = (track: Track) => {
    if (queue.length === 0) {
      const base =
        currentTrack.videoId && currentTrack.id !== track.id
          ? [currentTrack, track]
          : [track];
      setQueue(base);
      setQueueIndex(0);
    } else {
      setQueue((prev) => [...prev, track]);
    }
    showToast("Añadida a la cola");
  };

  const handleStartTrackRadio = useCallback(
    async (track: Track) => {
      void startTrackPlayback(track, {
        contextQueue: [track],
        queueIndex: 0,
        mode: "radio",
      });
      showToast(`Radio iniciada con "${track.title}"`);

      if (!track.videoId) return;
      const versionAtStart = contextVersionRef.current;
      radioLoadingRef.current = true;
      try {
        const dtos = await getYtmRadioMix(track.videoId);
        if (contextVersionRef.current !== versionAtStart) return;

        const seedTitleKey = normalizeTitleKey(track.title);
        const seenIds = new Set<string>([track.id, track.videoId]);
        const seenTitles = new Set<string>(seedTitleKey ? [seedTitleKey] : []);
        const candidates: Track[] = [];
        for (const t of dtos.map(dtoToTrack)) {
          const titleKey = normalizeTitleKey(t.title);
          if (
            seenIds.has(t.id) ||
            (t.videoId && seenIds.has(t.videoId)) ||
            (titleKey && seenTitles.has(titleKey))
          ) {
            continue;
          }
          seenIds.add(t.id);
          if (t.videoId) seenIds.add(t.videoId);
          if (titleKey) seenTitles.add(titleKey);
          candidates.push(t);
        }

        if (candidates.length === 0) return;
        const initialBatch = candidates.slice(0, 15);
        radioPoolRef.current = candidates.slice(15);

        setQueue((prev) => {
          if (contextVersionRef.current !== versionAtStart) return prev;
          const existingIds = new Set<string>();
          const existingTitles = new Set<string>();
          for (const item of prev) {
            existingIds.add(item.id);
            if (item.videoId) existingIds.add(item.videoId);
            const k = normalizeTitleKey(item.title);
            if (k) existingTitles.add(k);
          }
          const extras = initialBatch.filter((item) => {
            const k = normalizeTitleKey(item.title);
            return (
              !existingIds.has(item.id) &&
              !(item.videoId && existingIds.has(item.videoId)) &&
              !(k && existingTitles.has(k))
            );
          });
          return extras.length > 0 ? [...prev, ...extras] : prev;
        });

        initialBatch.slice(0, 2).forEach((t) => void prefetchTrackStream(t, false));
      } catch {
        // Si falla la carga anticipada, la radio seguirá buscando al avanzar
      } finally {
        if (contextVersionRef.current === versionAtStart) {
          radioLoadingRef.current = false;
        }
      }
    },
    [prefetchTrackStream, showToast, startTrackPlayback],
  );

  const handleClearQueue = useCallback(() => {
    clearStallTimer();
    playRequestIdRef.current += 1;
    contextVersionRef.current += 1;
    radioPoolRef.current = [];
    radioLoadingRef.current = false;
    radioInFlightRef.current = null;
    unshuffledQueueRef.current = null;
    loadedVideoIdRef.current = null;
    standbyVideoIdRef.current = null;
    for (const audio of [audioARef.current, audioBRef.current]) {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    }
    setQueue([]);
    setQueueIndex(0);
    setQueueMode("collection");
    setIsPlaying(false);
    setAudioLoading(false);
    setCurrentTimeSec(0);
    showToast("Cola de reproducción vaciada");
  }, [showToast]);

  const handleRemoveFromQueue = (track: Track) => {
    const activeIdx = resolveQueueIndex(queue, queueIndex, currentTrack.id);
    const removedIdx = queue.findIndex((t) => t.id === track.id);
    if (removedIdx === -1) return;

    const nextQueue = queue.filter((_, idx) => idx !== removedIdx);
    if (nextQueue.length === 0) {
      handleClearQueue();
      return;
    }

    setQueue(nextQueue);
    if (removedIdx === activeIdx) {
      const nextActiveIdx = Math.min(removedIdx, nextQueue.length - 1);
      setQueueIndex(nextActiveIdx);
      void startTrackPlayback(nextQueue[nextActiveIdx], { queueIndex: nextActiveIdx });
    } else if (removedIdx < activeIdx) {
      setQueueIndex(Math.max(0, activeIdx - 1));
    }
    showToast("Quitada de la cola");
  };

  const isTrackInPlaylist = useCallback(
    (track: Track, playlist: PlaylistItem): boolean => {
      const trackKey = track.videoId || track.id;
      if (playlist.browseId) {
        const loaded = ytmTracksByBrowseId[playlist.browseId];
        if (!loaded) return false;
        return loaded.some((t) => (t.videoId || t.id) === trackKey);
      }
      if (playlist.trackIds.includes(track.id)) return true;
      const localTracks = ytmTracksByBrowseId[playlist.id];
      return Boolean(localTracks?.some((t) => (t.videoId || t.id) === trackKey));
    },
    [ytmTracksByBrowseId],
  );

  const handleToggleTrackInPlaylist = (track: Track, playlistId: string) => {
    const target = playlists.find((p) => p.id === playlistId);
    if (!target) return;

    if (!target.browseId) {
      const exists = isTrackInPlaylist(track, target);
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id !== playlistId) return p;
          const nextIds = exists
            ? p.trackIds.filter((id) => id !== track.id)
            : p.trackIds.includes(track.id)
              ? p.trackIds
              : [...p.trackIds, track.id];
          return {
            ...p,
            trackIds: nextIds,
            subtitle: formatPlaylistSubtitle(p, nextIds.length),
          };
        }),
      );
      setYtmTracksByBrowseId((prev) => {
        const curr = prev[playlistId] ?? [];
        const trackKey = track.videoId || track.id;
        const next = exists
          ? curr.filter((t) => (t.videoId || t.id) !== trackKey)
          : curr.some((t) => (t.videoId || t.id) === trackKey)
            ? curr
            : [...curr, track];
        return { ...prev, [playlistId]: next };
      });
      showToast(exists ? `Quitada de ${target.title}` : `Agregada a ${target.title}`);
      return;
    }

    if (!account.connected || !isTauriRuntime()) {
      showToast("Inicia sesión con Google para editar playlists de YouTube Music");
      return;
    }
    const videoId = track.videoId;
    if (!videoId) {
      showToast("Esta pista no tiene identificador de YouTube");
      return;
    }

    const browseId = target.browseId;
    const cachedList = ytmTracksByBrowseId[browseId];
    const existing = cachedList?.find((t) => (t.videoId || t.id) === videoId);
    const exists = Boolean(existing);
    const prevTracksSnapshot = cachedList;
    const prevPlaylistsSnapshot = playlists;

    if (cachedList) {
      const nextList = exists
        ? cachedList.filter((t) => (t.videoId || t.id) !== videoId)
        : [...cachedList, track];
      setYtmTracksByBrowseId((prev) => ({
        ...prev,
        [browseId]: nextList,
      }));
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === target.id
            ? { ...p, subtitle: formatPlaylistSubtitle(p, nextList.length) }
            : p,
        ),
      );
    }

    showToast(exists ? `Quitada de ${target.title}` : `Agregada a ${target.title}`);

    const rollback = (err: unknown, fallback: string) => {
      setYtmTracksByBrowseId((prev) => {
        if (prevTracksSnapshot === undefined) {
          const copy = { ...prev };
          delete copy[browseId];
          return copy;
        }
        return { ...prev, [browseId]: prevTracksSnapshot };
      });
      setPlaylists(prevPlaylistsSnapshot);
      showToast(formatErrorMessage(err, fallback));
    };

    if (exists) {
      void removeTrackFromYtmPlaylist(browseId, videoId, existing?.setVideoId).catch(
        (err) => rollback(err, "No se pudo quitar la canción de la playlist"),
      );
      return;
    }

    void addTracksToYtmPlaylist(browseId, [videoId])
      .then((added) => {
        const setVideoId = added.find((a) => a.videoId === videoId)?.setVideoId;
        if (!setVideoId) return;
        setYtmTracksByBrowseId((prev) => {
          const curr = prev[browseId];
          if (!curr) return prev;
          return {
            ...prev,
            [browseId]: curr.map((t) =>
              t.videoId === videoId ? { ...t, setVideoId } : t,
            ),
          };
        });
      })
      .catch((err) => rollback(err, "No se pudo agregar la canción a la playlist"));
  };

  const handleCreatePlaylistWithTrack = (track: Track) => {
    setPlaylistModal({ mode: "create", seedTrack: track });
  };

  const handleShareTrack = (track: Track) => {
    const url = getTrackShareUrl(track);
    void navigator.clipboard?.writeText(url).catch(() => {});
    showToast("Enlace copiado al portapapeles");
  };

  const openTrackMenu = (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
    inQueue = false,
  ) => {
    setPlaylistContextMenu(null);
    if (event.type === "click") {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      setContextMenu({
        track,
        x: rect.right - 252,
        y: rect.bottom + 6,
        playlist,
        inQueue,
      });
      return;
    }

    setContextMenu({
      track,
      x: event.clientX,
      y: event.clientY,
      playlist,
      inQueue,
    });
  };

  const openPlaylistMenu = (
    event: React.MouseEvent,
    playlist: PlaylistItem | null,
    sortOnly = false,
    source: "sidebar" | "card" = "sidebar",
  ) => {
    setContextMenu(null);
    if (event.type === "click") {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      setPlaylistContextMenu({
        playlist,
        x: rect.left,
        y: rect.bottom + 6,
        sortOnly,
        source,
      });
      return;
    }

    setPlaylistContextMenu({
      playlist,
      x: event.clientX,
      y: event.clientY,
      sortOnly,
      source,
    });
  };

  const handleToggleLibraryItem = (item: PlaylistItem) => {
    const key = item.browseId || item.id;
    if (!key) return;
    const isSaved = savedLibraryItemsRef.current.some(
      (p) => (p.browseId || p.id) === key,
    );

    if (isSaved) {
      const nextSaved = savedLibraryItemsRef.current.filter(
        (p) => (p.browseId || p.id) !== key,
      );
      savedLibraryItemsRef.current = nextSaved;
      setSavedLibraryItems(nextSaved);
      saveLibraryItems(nextSaved);
      setPlaylists((prev) => prev.filter((p) => (p.browseId || p.id) !== key));
      showToast("Quitado de Tu Biblioteca");
      return;
    }

    const alreadyInLibrary = playlists.some((p) => (p.browseId || p.id) === key);
    if (alreadyInLibrary) {
      showToast("Ya está en Tu Biblioteca");
      return;
    }

    const normalizedItem: PlaylistItem = {
      ...item,
      id: item.id || key,
      browseId: item.browseId ?? key,
      pinnedLikes: false,
    };
    const nextSaved = [normalizedItem, ...savedLibraryItemsRef.current];
    savedLibraryItemsRef.current = nextSaved;
    setSavedLibraryItems(nextSaved);
    saveLibraryItems(nextSaved);
    setPlaylists((prev) => mergeLibraryPlaylists(prev, [normalizedItem], []));
    showToast("Añadido a Tu Biblioteca");
  };

  const handleChangeLibrarySort = (sort: LibrarySort) => {
    setLibrarySort(sort);
    try {
      localStorage.setItem("soniq.librarySort", sort);
    } catch {
      // Sin almacenamiento local disponible
    }
  };

  const handleTogglePinPlaylist = (item: PlaylistItem) => {
    const exists = pinnedLibraryIds.includes(item.id);
    const next = exists
      ? pinnedLibraryIds.filter((id) => id !== item.id)
      : [item.id, ...pinnedLibraryIds];
    setPinnedLibraryIds(next);
    try {
      localStorage.setItem("soniq.pinnedLibraryIds", JSON.stringify(next));
    } catch {
      // Sin almacenamiento local disponible
    }
    showToast(exists ? "Desfijada" : "Fijada arriba");
  };

  const handleAddPlaylistToQueue = async (item: PlaylistItem) => {
    let tracks: Track[] = [];
    if (!item.browseId) {
      const ids = item.pinnedLikes ? likedIds : item.trackIds;
      const pool = [...homeTracks, ...queue];
      tracks = ids
        .map((id) => pool.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
    } else if (ytmTracksByBrowseId[item.browseId]) {
      tracks = ytmTracksByBrowseId[item.browseId];
    } else {
      try {
        const detail = await getYtmPlaylistTracks(item.browseId);
        tracks = detail.tracks.map(dtoToTrack);
        setYtmTracksByBrowseId((prev) => ({
          ...prev,
          [item.browseId!]: tracks,
        }));
      } catch (err) {
        showToast(
          typeof err === "string"
            ? err
            : "No se pudieron cargar las pistas de la lista",
        );
        return;
      }
    }

    if (tracks.length === 0) {
      showToast("Esta lista no tiene pistas para añadir");
      return;
    }

    if (queueRef.current.length === 0) {
      setQueue(tracks);
      setQueueIndex(0);
    } else {
      setQueue((prev) => [...prev, ...tracks]);
    }
    showToast(`Se añadieron ${tracks.length} pistas a la cola`);
  };

  const handleSharePlaylist = (item: PlaylistItem) => {
    const url = getPlaylistShareUrl(item);
    if (!url) return;
    void navigator.clipboard?.writeText(url).catch(() => {});
    showToast("Enlace copiado al portapapeles");
  };

  const handleDeleteLocalPlaylist = (item: PlaylistItem) => {
    setPlaylistModal({ mode: "delete", playlist: item });
  };

  const selectedPlaylist = useMemo(() => {
    const base =
      activeBrowseItem ?? playlists.find((p) => p.id === activePlaylistId) ?? null;
    if (!base?.browseId) return base;
    const meta = ytmMetaByBrowseId[base.browseId];
    if (!meta) return base;
    return {
      ...base,
      description: base.description ?? meta.description,
      editable: base.editable ?? meta.editable,
      privacy: base.privacy ?? meta.privacy,
    };
  }, [activeBrowseItem, activePlaylistId, playlists, ytmMetaByBrowseId]);

  const playlistTracks = useMemo(() => {
    if (!selectedPlaylist) return [];
    if (selectedPlaylist.browseId) {
      return ytmTracksByBrowseId[selectedPlaylist.browseId] ?? [];
    }
    const ids = selectedPlaylist.pinnedLikes ? likedIds : selectedPlaylist.trackIds;
    const localStored = ytmTracksByBrowseId[selectedPlaylist.id] ?? [];
    const pool = [...localStored, ...homeTracks, ...queue];
    return ids
      .map((id) => pool.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
  }, [homeTracks, likedIds, queue, selectedPlaylist, ytmTracksByBrowseId]);

  const loadPlaylistRecommendations = useCallback(
    async (playlist: PlaylistItem, currentTracks: Track[], rotate = false) => {
      const reqId = playlistRecsReqRef.current + 1;
      playlistRecsReqRef.current = reqId;
      const existingIds = new Set(
        currentTracks.map((t) => t.videoId || t.id).filter(Boolean),
      );

      if (!account.connected || !isTauriRuntime()) {
        const localPool = [...homeTracks, ...queue].filter((t) => {
          const k = t.videoId || t.id;
          return k && !existingIds.has(k) && (!rotate || !playlistRecsSeenRef.current.has(k));
        });
        const unique: Track[] = [];
        const seen = new Set<string>();
        for (const t of localPool) {
          const k = t.videoId || t.id;
          if (!k || seen.has(k)) continue;
          seen.add(k);
          unique.push(t);
        }
        if (rotate && unique.length === 0) {
          playlistRecsSeenRef.current.clear();
          const fallback = [...homeTracks, ...queue].filter(
            (t) => !existingIds.has(t.videoId || t.id),
          );
          setPlaylistRecsPool(fallback.slice(0, 20));
          return;
        }
        unique.slice(0, 5).forEach((t) => playlistRecsSeenRef.current.add(t.videoId || t.id));
        setPlaylistRecsPool(unique.slice(0, 20));
        return;
      }

      setPlaylistRecsLoading(true);
      try {
        const seedVideoIds = currentTracks
          .map((t) => t.videoId)
          .filter((v): v is string => Boolean(v));
        const seedArtists = Array.from(
          new Set(
            currentTracks
              .map((t) => t.artist)
              .filter((a) => Boolean(a && a !== "YouTube Music")),
          ),
        );
        const excludeSet = new Set<string>(existingIds);
        if (rotate) {
          playlistRecsSeenRef.current.forEach((id) => excludeSet.add(id));
        }
        const excludeTitles = currentTracks.map((t) => t.title).filter(Boolean);
        let dtos = await getYtmPlaylistRecommendations({
          playlistId: playlist.browseId,
          seedVideoIds,
          seedArtists,
          excludeVideoIds: Array.from(excludeSet),
          excludeTitles,
        });
        if (playlistRecsReqRef.current !== reqId) return;
        if (rotate && dtos.length === 0) {
          playlistRecsSeenRef.current.clear();
          dtos = await getYtmPlaylistRecommendations({
            playlistId: playlist.browseId,
            seedVideoIds,
            seedArtists,
            excludeVideoIds: Array.from(existingIds),
            excludeTitles,
          });
          if (playlistRecsReqRef.current !== reqId) return;
        }
        const tracks = dtos.map(dtoToTrack);
        tracks.slice(0, 5).forEach((t) => {
          const k = t.videoId || t.id;
          if (k) playlistRecsSeenRef.current.add(k);
        });
        setPlaylistRecsPool(tracks);
      } catch {
        if (playlistRecsReqRef.current === reqId) {
          setPlaylistRecsPool([]);
        }
      } finally {
        if (playlistRecsReqRef.current === reqId) {
          setPlaylistRecsLoading(false);
        }
      }
    },
    [account.connected, homeTracks, queue],
  );

  const selectedPlaylistKey = selectedPlaylist
    ? `${selectedPlaylist.browseId || selectedPlaylist.id}`
    : "";
  const isSelectedPlaylistEditable = Boolean(
    selectedPlaylist &&
      !selectedPlaylist.pinnedLikes &&
      selectedPlaylist.category === "playlist" &&
      (Boolean(selectedPlaylist.editable) || !selectedPlaylist.browseId),
  );
  const selectedPlaylistRef = useRef<PlaylistItem | null>(selectedPlaylist);
  selectedPlaylistRef.current = selectedPlaylist;
  const playlistTracksRef = useRef<Track[]>(playlistTracks);
  playlistTracksRef.current = playlistTracks;

  useEffect(() => {
    if (!selectedPlaylistKey) {
      setPlaylistEditMode(false);
      setPlaylistRecsPool([]);
      playlistRecsSeenRef.current.clear();
      return;
    }
    if (openNextPlaylistInEditRef.current) {
      openNextPlaylistInEditRef.current = false;
      setPlaylistEditMode(true);
    } else {
      setPlaylistEditMode(false);
    }
    setPlaylistRecsPool([]);
    playlistRecsSeenRef.current.clear();
  }, [selectedPlaylistKey]);

  const playlistSeedKey = useMemo(
    () =>
      playlistTracks
        .map((t) => t.videoId || t.id)
        .filter(Boolean)
        .slice(-6)
        .join(","),
    [playlistTracks],
  );

  useEffect(() => {
    return () => {
      if (playbackReportTimerRef.current !== null) {
        window.clearTimeout(playbackReportTimerRef.current);
        playbackReportTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedPlaylistKey || !isSelectedPlaylistEditable || playlistLoading) {
      return;
    }
    const target = selectedPlaylistRef.current;
    if (!target) return;
    const prev = lastRecsSeedRef.current;
    const hadSeeds = playlistTracksRef.current.length > 0;
    const playlistChanged = prev.playlistKey !== selectedPlaylistKey;
    const gainedFirstSeeds = !playlistChanged && !prev.hadSeeds && hadSeeds;
    if (!playlistChanged && !gainedFirstSeeds) {
      return;
    }
    lastRecsSeedRef.current = {
      playlistKey: selectedPlaylistKey,
      hadSeeds,
      seedKey: playlistSeedKey,
    };
    if (gainedFirstSeeds) {
      playlistRecsSeenRef.current.clear();
    }
    void loadPlaylistRecommendations(target, playlistTracksRef.current, false);
  }, [
    selectedPlaylistKey,
    isSelectedPlaylistEditable,
    playlistLoading,
    playlistSeedKey,
    loadPlaylistRecommendations,
  ]);

  const handleRefreshPlaylistRecommendations = () => {
    if (!selectedPlaylist) return;
    const remaining = playlistRecsPool.slice(5);
    if (remaining.length >= 5) {
      remaining.slice(0, 5).forEach((t) => {
        const k = t.videoId || t.id;
        if (k) playlistRecsSeenRef.current.add(k);
      });
      setPlaylistRecsPool(remaining);
      return;
    }
    void loadPlaylistRecommendations(selectedPlaylist, playlistTracks, true);
  };

  const handleAddRecommendedTrack = (track: Track, playlist: PlaylistItem) => {
    const targetKey = track.videoId || track.id;
    handleToggleTrackInPlaylist(track, playlist.id);
    setPlaylistRecsPool((prev) => {
      const next = prev.filter((t) => (t.videoId || t.id) !== targetKey);
      if (next.length < 5) {
        void loadPlaylistRecommendations(playlist, [...playlistTracks, track], true);
      }
      return next;
    });
  };

  const handleReorderPlaylistTracks = (
    playlist: PlaylistItem,
    fromIndex: number,
    toIndex: number,
  ) => {
    if (fromIndex === toIndex) return;
    const current = playlist.browseId
      ? (ytmTracksByBrowseId[playlist.browseId] ?? [])
      : playlistTracks;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= current.length ||
      toIndex >= current.length
    ) {
      return;
    }
    const next = [...current];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);

    if (!playlist.browseId) {
      const nextIds = next.map((t) => t.id);
      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlist.id ? { ...p, trackIds: nextIds } : p)),
      );
      setYtmTracksByBrowseId((prev) => ({
        ...prev,
        [playlist.id]: next,
      }));
      return;
    }

    if (!account.connected || !isTauriRuntime()) {
      showToast("Inicia sesión con Google para reordenar playlists");
      return;
    }

    const browseId = playlist.browseId;
    const prevSnapshot = current;
    setYtmTracksByBrowseId((prev) => ({
      ...prev,
      [browseId]: next,
    }));

    const successor = next[toIndex + 1];
    void moveTrackInYtmPlaylist({
      playlistId: browseId,
      setVideoId: moved.setVideoId,
      videoId: moved.videoId,
      successorSetVideoId: successor?.setVideoId,
      successorVideoId: successor?.videoId,
    }).catch((err) => {
      setYtmTracksByBrowseId((prev) => ({
        ...prev,
        [browseId]: prevSnapshot,
      }));
      showToast(formatErrorMessage(err, "No se pudo reordenar la playlist"));
    });
  };

  const currentLyricOffset = lyricOffsets[currentTrack.id] ?? 0;

  const handleChangeLyricOffset = (delta: number) => {
    setLyricOffsets((prev) => ({
      ...prev,
      [currentTrack.id]: Math.round(((prev[currentTrack.id] ?? 0) + delta) * 10) / 10,
    }));
  };

  const handleResetLyricOffset = () => {
    setLyricOffsets((prev) => ({
      ...prev,
      [currentTrack.id]: 0,
    }));
  };

  const handleToggleLibraryCollapse = () => {
    setLibraryCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("soniq.libraryCollapsed", next ? "1" : "0");
      } catch {
        // Ignorar
      }
      return next;
    });
  };

  useEffect(() => {
    if (isRestoringNavRef.current) {
      isRestoringNavRef.current = false;
      return;
    }

    const key = buildNavKey({
      expandedPlayerOpen,
      searchQuery,
      searchFilter,
      activeBrowseItem,
      activePlaylistId,
      activeArtist,
      expandedShelf,
      historyOpen,
    });
    const nextEntry: NavEntry = {
      key,
      expandedPlayerOpen,
      searchQuery,
      searchFilter,
      activePlaylistId,
      activeBrowseItem,
      activeArtist,
      expandedShelf,
      historyOpen,
    };

    const currHistory = navHistoryRef.current;
    const currIdx = navIndexRef.current;
    const curr = currHistory[currIdx];

    if (curr && curr.key === key) {
      if (
        curr.activeBrowseItem !== activeBrowseItem ||
        curr.activeArtist !== activeArtist ||
        curr.expandedShelf !== expandedShelf
      ) {
        const updated = [...currHistory];
        updated[currIdx] = nextEntry;
        setNavHistory(updated);
      }
      return;
    }

    if (curr && curr.key.startsWith("search::") && key.startsWith("search::")) {
      const updated = currHistory.slice(0, currIdx + 1);
      updated[currIdx] = nextEntry;
      setNavHistory(updated);
      return;
    }

    const truncated = currHistory.slice(0, currIdx + 1);
    const appended = [...truncated, nextEntry];
    const maxEntries = 40;
    const trimmed =
      appended.length > maxEntries
        ? appended.slice(appended.length - maxEntries)
        : appended;
    setNavHistory(trimmed);
    setNavIndex(trimmed.length - 1);
  }, [
    expandedPlayerOpen,
    searchQuery,
    searchFilter,
    activePlaylistId,
    activeBrowseItem,
    activeArtist,
    expandedShelf,
    historyOpen,
  ]);

  const restoreNavEntry = useCallback((entry: NavEntry) => {
    isRestoringNavRef.current = true;
    setContextMenu(null);
    setPlaylistContextMenu(null);
    setInfoModalTrack(null);
    setExpandedPlayerOpen(entry.expandedPlayerOpen);
    setSearchQuery(entry.searchQuery);
    setSearchFilter(entry.searchFilter);
    setActivePlaylistId(entry.activePlaylistId);
    setActiveBrowseItem(entry.activeBrowseItem);
    setActiveArtist(entry.activeArtist);
    setExpandedShelf(entry.expandedShelf);
    setHistoryOpen(entry.historyOpen);
  }, []);

  const handleNavBack = useCallback(() => {
    if (navIndexRef.current <= 0) return;
    const targetIdx = navIndexRef.current - 1;
    const target = navHistoryRef.current[targetIdx];
    if (!target) return;
    setNavIndex(targetIdx);
    restoreNavEntry(target);
  }, [restoreNavEntry]);

  const handleNavForward = useCallback(() => {
    if (navIndexRef.current >= navHistoryRef.current.length - 1) return;
    const targetIdx = navIndexRef.current + 1;
    const target = navHistoryRef.current[targetIdx];
    if (!target) return;
    setNavIndex(targetIdx);
    restoreNavEntry(target);
  }, [restoreNavEntry]);

  const handleCloseExpandedPlayer = useCallback(() => {
    const idx = navIndexRef.current;
    if (idx > 0 && !navHistoryRef.current[idx - 1]?.expandedPlayerOpen) {
      handleNavBack();
      return;
    }
    setExpandedPlayerOpen(false);
  }, [handleNavBack]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (lyricsFullscreenOpen) return;
      if (event.altKey && event.key === "ArrowLeft") {
        if (navIndexRef.current > 0) {
          event.preventDefault();
          handleNavBack();
        }
      } else if (event.altKey && event.key === "ArrowRight") {
        if (navIndexRef.current < navHistoryRef.current.length - 1) {
          event.preventDefault();
          handleNavForward();
        }
      }
    };

    const handleMouseUp = (event: MouseEvent) => {
      if (lyricsFullscreenOpen) return;
      if (event.button === 3) {
        if (navIndexRef.current > 0) {
          event.preventDefault();
          handleNavBack();
        }
      } else if (event.button === 4) {
        if (navIndexRef.current < navHistoryRef.current.length - 1) {
          event.preventDefault();
          handleNavForward();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [lyricsFullscreenOpen, handleNavBack, handleNavForward]);

  const isSearching = searchQuery.trim().length > 0;
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void getVersion()
      .then((v) => {
        if (v) setAppVersion(v);
      })
      .catch(() => {});
  }, []);

  const handleCheckUpdates = useCallback(async (silent: boolean) => {
    if (!isTauriRuntime()) {
      if (!silent) {
        showToast("Disponible solo en la app de escritorio");
      }
      return;
    }

    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const update = await check();
      if (update) {
        setAvailableUpdate(update);
        setUpdateDismissed(false);
      } else {
        setAvailableUpdate(null);
        if (!silent) {
          showToast(`Koda v${appVersion} ya está actualizado`);
        }
      }
    } catch {
      if (!silent) {
        showToast("No se pudo buscar actualizaciones");
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, [appVersion, showToast]);

  useEffect(() => {
    if (!isTauriRuntime() || !appSettingsRef.current.autoCheckUpdates) return;
    const timer = window.setTimeout(() => {
      void handleCheckUpdates(true);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [handleCheckUpdates]);

  const handleInstallUpdate = async () => {
    if (!availableUpdate || updatingApp) return;
    setUpdatingApp(true);
    setUpdateError(null);
    setUpdateProgressPct(0);

    let totalBytes = 0;
    let downloadedBytes = 0;
    try {
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          totalBytes = event.data.contentLength ?? 0;
          downloadedBytes = 0;
          setUpdateProgressPct(0);
        } else if (event.event === "Progress") {
          downloadedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            setUpdateProgressPct(
              Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)),
            );
          }
        } else if (event.event === "Finished") {
          setUpdateProgressPct(100);
        }
      });
      await relaunch();
    } catch (err) {
      setUpdateError(
        formatErrorMessage(err, "No se pudo instalar la actualización."),
      );
      setUpdatingApp(false);
    }
  };

  const canGoBack = navIndex > 0;
  const canGoForward = navIndex < navHistory.length - 1;
  const activeMenuTrackId = contextMenu?.track.id ?? null;

  const quickPicksTracks = useMemo(() => {
    const merged: Track[] = [];
    const seen = new Set<string>();
    const addUnique = (t: Track) => {
      const key = t.videoId || t.id;
      if (!key || seen.has(key)) return;
      seen.add(key);
      merged.push(t);
    };
    for (const entry of playHistory) {
      addUnique(entry.track);
    }
    for (const track of homeTracks) {
      addUnique(track);
    }
    return merged.slice(0, 12);
  }, [homeTracks, playHistory]);

  const expandedPlaylistTracks = useMemo(() => {
    if (selectedPlaylist) return playlistTracks;
    if (homeTracks.length > 0) return homeTracks;
    return queue;
  }, [homeTracks, playlistTracks, queue, selectedPlaylist]);

  const expandedPlaylistTitle =
    selectedPlaylist?.title || currentTrack.playlistName || "Selección rápida";

  const renderAudioSlot = (
    slot: 0 | 1,
    refObj: React.RefObject<HTMLAudioElement | null>,
  ) => (
    <audio
      ref={refObj}
      preload="auto"
      onLoadedMetadata={(e) => {
        if (activeSlotRef.current !== slot) return;
        const d = e.currentTarget.duration;
        if (Number.isFinite(d) && d > 0) {
          const rounded = Math.round(d);
          setAudioDurationSec(rounded);
          if (currentTrack.videoId) {
            updateTrackMeta(currentTrack.videoId, rounded, null);
          }
        }
        const pending = pendingInitialSeekRef.current;
        if (pending !== null && pending > 0) {
          const target =
            Number.isFinite(d) && d > 1
              ? Math.min(pending, Math.max(0, d - 1))
              : pending;
          try {
            e.currentTarget.currentTime = target;
            setCurrentTimeSec(target);
          } catch {
            // Ignorar si aún no permite seek
          }
          pendingInitialSeekRef.current = null;
        }
      }}
      onTimeUpdate={(e) => {
        if (activeSlotRef.current !== slot) return;
        const nowTime = e.currentTarget.currentTime;
        if (Math.abs(nowTime - lastProgressTimeRef.current) >= 0.25) {
          lastProgressTimeRef.current = nowTime;
          clearStallTimer();
        }
        if (pendingInitialSeekRef.current !== null && nowTime < 1) {
          return;
        }
        setCurrentTimeSec(Math.round(nowTime * 20) / 20);
      }}
      onPlay={() => {
        if (activeSlotRef.current !== slot) return;
        consecutiveSkipFailuresRef.current = 0;
        clearStallTimer();
        setIsPlaying(true);
      }}
      onPause={() => {
        if (activeSlotRef.current !== slot) return;
        clearStallTimer();
        setIsPlaying(false);
      }}
      onWaiting={(e) => {
        if (activeSlotRef.current !== slot) return;
        const audio = e.currentTarget;
        const stuckVid = currentTrackRef.current.videoId;
        if (
          audio.paused ||
          !stuckVid ||
          loadedVideoIdRef.current !== stuckVid ||
          stallTimerRef.current !== null
        ) {
          return;
        }
        const stuckTime = audio.currentTime;
        stallTimerRef.current = window.setTimeout(() => {
          stallTimerRef.current = null;
          if (
            activeSlotRef.current !== slot ||
            audio.paused ||
            loadedVideoIdRef.current !== stuckVid
          ) {
            return;
          }
          if (Math.abs(audio.currentTime - stuckTime) < 0.25 && audio.readyState < 3) {
            void startTrackPlaybackRef.current?.(currentTrackRef.current, {
              bypassCache: true,
              initialSeekSec: stuckTime,
              isAutoAdvance: true,
            });
          }
        }, 15000);
      }}
      onStalled={(e) => {
        if (activeSlotRef.current !== slot) return;
        const audio = e.currentTarget;
        const stuckVid = currentTrackRef.current.videoId;
        if (
          audio.paused ||
          !stuckVid ||
          loadedVideoIdRef.current !== stuckVid ||
          stallTimerRef.current !== null
        ) {
          return;
        }
        const stuckTime = audio.currentTime;
        stallTimerRef.current = window.setTimeout(() => {
          stallTimerRef.current = null;
          if (
            activeSlotRef.current !== slot ||
            audio.paused ||
            loadedVideoIdRef.current !== stuckVid
          ) {
            return;
          }
          if (Math.abs(audio.currentTime - stuckTime) < 0.25 && audio.readyState < 3) {
            void startTrackPlaybackRef.current?.(currentTrackRef.current, {
              bypassCache: true,
              initialSeekSec: stuckTime,
              isAutoAdvance: true,
            });
          }
        }, 15000);
      }}
      onEnded={() => {
        if (activeSlotRef.current !== slot) return;
        clearStallTimer();
        const activeAudio = getAudioBySlot(slot);
        if (
          (repeatMode === "one" || (repeatMode === "all" && queue.length <= 1)) &&
          activeAudio
        ) {
          activeAudio.currentTime = 0;
          setCurrentTimeSec(0);
          void activeAudio.play();
          return;
        }
        handleNext(true);
      }}
      onError={(e) => {
        if (activeSlotRef.current !== slot) {
          standbyVideoIdRef.current = null;
          return;
        }
        clearStallTimer();
        const track = currentTrackRef.current;
        const vid = track.videoId;
        if (vid && e.currentTarget.getAttribute("src")) {
          if (!retriedWithYtDlpRef.current.has(vid)) {
            retriedWithYtDlpRef.current.add(vid);
            streamCacheRef.current.delete(vid);
            const resumeAt = e.currentTarget.currentTime > 2 ? e.currentTarget.currentTime : 0;
            void startTrackPlaybackRef.current?.(track, {
              forceYtDlp: true,
              bypassCache: true,
              initialSeekSec: resumeAt,
              isAutoAdvance: true,
            });
            return;
          }
          setAudioLoading(false);
          setIsPlaying(false);
          if (queueRef.current.length > 1 && consecutiveSkipFailuresRef.current < 3) {
            const reqAtError = playRequestIdRef.current;
            consecutiveSkipFailuresRef.current += 1;
            showToast("Pista no disponible, saltando a la siguiente…");
            window.setTimeout(() => {
              if (playRequestIdRef.current === reqAtError) {
                handleNextRef.current?.(true);
              }
            }, 350);
          } else {
            showToast("El stream de audio expiró o no está disponible");
          }
        }
      }}
    />
  );

  return (
    <div className="app-shell">
      <LiquidGlassDefs enabled={theme.liquidGlass} />
      {renderAudioSlot(0, audioARef)}
      {renderAudioSlot(1, audioBRef)}

      {showPlayer && (
        <div className="backdrop-layer" aria-hidden="true">
          <div
            className="backdrop-artwork"
            style={
              theme.dynamicBackdrop
                ? currentTrack.thumbnailUrl
                  ? {
                      backgroundImage: `url("${currentTrack.thumbnailUrl}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : { background: currentTrack.coverGradient }
                : { background: "none" }
            }
          />
          <div className="backdrop-gradient" />
        </div>
      )}

      {!authChecked ? null : showLoginScreen ? (
        <LoginView
          authError={authError}
          loginPending={loginPending}
          onLoginGoogle={() => void handleLoginGoogle(true)}
        />
      ) : (
        <>
          <TopHeader
            searchQuery={searchQuery}
            onSearchChange={(val) => {
              setSearchQuery(val);
              if (val.trim()) {
                setExpandedPlayerOpen(false);
                setExpandedShelf(null);
                setHistoryOpen(false);
                setActivePlaylistId(null);
                setActiveBrowseItem(null);
                setActiveArtist(null);
              }
            }}
            searchInputRef={searchInputRef}
            isHomeActive={
              !isSearching &&
              !historyOpen &&
              !activeArtist &&
              !selectedPlaylist &&
              !expandedShelf &&
              !expandedPlayerOpen
            }
            isHistoryActive={historyOpen && !isSearching && !expandedPlayerOpen}
            onOpenHistory={handleOpenHistory}
            onGoHome={() => {
              setExpandedPlayerOpen(false);
              setSearchQuery("");
              setExpandedShelf(null);
              setHistoryOpen(false);
              setActivePlaylistId(null);
              setActiveBrowseItem(null);
              setActiveArtist(null);
            }}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onBack={handleNavBack}
            onForward={handleNavForward}
            account={account}
            authError={authError}
            appVersion={appVersion}
            checkingUpdate={checkingUpdate}
            onOpenSettings={() => setSettingsOpen(true)}
            onLoginGoogle={handleLoginGoogle}
            onLogout={handleLogout}
            onCheckUpdates={() => void handleCheckUpdates(false)}
          />

          {!initialSynced ? (
            <ConnectionOverlay
              variant="fullscreen"
              mode={
                sessionNeedsLogin
                  ? "needs_login"
                  : isOffline
                    ? "offline"
                    : "connecting"
              }
              retrying={syncingLibrary || checkingConnection}
              onRetry={() => void checkAndRecoverConnection(true)}
              onReconnectGoogle={() => void handleLoginGoogle(false)}
            />
          ) : (
            <>
              {(isOffline || sessionNeedsLogin) && (
                <ConnectionOverlay
                  variant="fullscreen"
                  asOverlay
                  mode={sessionNeedsLogin ? "needs_login" : "offline"}
                  retrying={syncingLibrary || checkingConnection}
                  onRetry={() => void checkAndRecoverConnection(true)}
                  onReconnectGoogle={() => void handleLoginGoogle(false)}
                />
              )}

      <div
        className={`workspace-grid ${
          libraryCollapsed ? "workspace-grid--library-collapsed" : ""
        } ${expandedPlayerOpen ? "workspace-grid--expanded" : ""}`}
      >
        <LibrarySidebar
          items={playlists}
          filter={libraryFilter}
          onFilterChange={setLibraryFilter}
          sortBy={librarySort}
          pinnedIds={pinnedLibraryIds}
          selectedId={activeArtist?.browseId ?? activePlaylistId}
          activeMenuPlaylistId={
            playlistContextMenu?.source !== "card"
              ? (playlistContextMenu?.playlist?.id ?? null)
              : null
          }
          playingPlaylistName={currentTrack.playlistName}
          likedCount={likedIds.length}
          connected={account.connected}
          syncing={syncingLibrary}
          collapsed={libraryCollapsed}
          onToggleCollapse={handleToggleLibraryCollapse}
          onSyncLibrary={() => void syncAccountData(true)}
          onSelectPlaylist={(item) => {
            setExpandedPlayerOpen(false);
            void openPlaylistOrBrowseItem(item, false);
          }}
          onCreatePlaylist={handleCreatePlaylist}
          onOpenPlaylistMenu={openPlaylistMenu}
        />

        {expandedPlayerOpen ? (
          <ExpandedPlayerView
            currentTrack={currentTrack}
            currentTimeSec={currentTimeSec}
            lyrics={lyricsLines}
            lyricsSynced={lyricsSynced}
            lyricsSource={lyricsSource}
            lyricsLoading={lyricsLoading}
            lyricOffsetSec={currentLyricOffset}
            queue={queue}
            currentQueueIndex={queueIndex}
            playlistTitle={expandedPlaylistTitle}
            playlistTracks={expandedPlaylistTracks}
            activePlaylist={selectedPlaylist}
            playlists={playlists}
            playlistLoading={playlistLoading}
            likedSet={likedSet}
            activeMenuTrackId={activeMenuTrackId}
            fullscreenOpen={lyricsFullscreenOpen}
            qualityLabel={qualityLabel}
            trackInfo={trackInfoById[currentTrack.videoId || currentTrack.id] ?? null}
            trackInfoLoading={trackInfoLoadingId === (currentTrack.videoId || currentTrack.id)}
            onClose={handleCloseExpandedPlayer}
            onSeek={handleSeek}
            onChangeOffset={handleChangeLyricOffset}
            onResetOffset={handleResetLyricOffset}
            onOpenFullscreenLyrics={() => setLyricsFullscreenOpen(true)}
            onRequestTrackInfo={(track) => void loadTrackInfo(track)}
            onGoToArtist={(track, bid, name) => void handleGoToArtist(track, bid, name)}
            onGoToAlbum={(track, bid, name) => void handleGoToAlbum(track, bid, name)}
            onOpenExternalUrl={handleOpenExternalUrl}
            onSelectQueueTrack={(track, idx) =>
              void startTrackPlayback(track, { queueIndex: idx })
            }
            onSelectPlaylistTrack={(track, contextTracks, idx) =>
              void startTrackPlayback(track, {
                contextQueue: contextTracks,
                queueIndex: idx,
              })
            }
            onSelectPlaylist={(item) => void openPlaylistOrBrowseItem(item, false)}
            onClearQueue={handleClearQueue}
            onToggleLike={handleToggleLike}
            onOpenTrackMenu={openTrackMenu}
          />
        ) : (
          <>
            {isSearching ? (
              <SearchView
                query={searchQuery}
                filter={searchFilter}
                onFilterChange={setSearchFilter}
                results={searchResults}
                loading={searchLoading}
                loadingMore={searchLoadingMore}
                hasMore={Boolean(searchFilter !== "all" && searchResults?.continuationToken)}
                onLoadMore={() => void handleLoadMoreSearch()}
                error={searchError}
                currentTrackId={currentTrack.id}
                likedSet={likedSet}
                activeMenuTrackId={activeMenuTrackId}
                activeMenuBrowseId={
                  playlistContextMenu?.source === "card"
                    ? (playlistContextMenu.playlist?.browseId ??
                      playlistContextMenu.playlist?.id ??
                      null)
                    : null
                }
                onPlayTrack={(track) =>
                  void startTrackPlayback(track, {
                    contextQueue: [track],
                    queueIndex: 0,
                    mode: "collection",
                  })
                }
                onOpenBrowseItem={(item) => void openPlaylistOrBrowseItem(item, false)}
                onPlayBrowseItem={(item) => void openPlaylistOrBrowseItem(item, true)}
                onToggleLike={handleToggleLike}
                onOpenTrackMenu={(e, track) => openTrackMenu(e, track, null, false)}
                onOpenCardMenu={(e, item) => openPlaylistMenu(e, item, false, "card")}
                onPrefetchTrack={schedulePrefetchTrack}
                onCancelPrefetch={cancelPrefetchTrack}
              />
            ) : historyOpen ? (
              <HistoryView
                sections={historySections}
                loading={historyLoading}
                error={historyError}
                connected={account.connected}
                currentTrackId={currentTrack.id}
                likedSet={likedSet}
                activeMenuTrackId={activeMenuTrackId}
                onConnectAccount={() => void handleLoginGoogle(true)}
                onRefresh={() => void loadYtmHistory(true)}
                onBackToHome={() => {
                  setHistoryOpen(false);
                  setExpandedShelf(null);
                  setActivePlaylistId(null);
                  setActiveBrowseItem(null);
                  setActiveArtist(null);
                }}
                onPlayTrack={(track, contextTracks, idx) => {
                  const isListPlay = Boolean(contextTracks && contextTracks.length > 1);
                  void startTrackPlayback(track, {
                    contextQueue: isListPlay ? contextTracks : [track],
                    queueIndex: isListPlay ? (idx ?? 0) : 0,
                    mode: "collection",
                  });
                }}
                onToggleLike={handleToggleLike}
                onOpenTrackMenu={(e, track) => openTrackMenu(e, track, null, false)}
                onPrefetchTrack={schedulePrefetchTrack}
                onCancelPrefetch={cancelPrefetchTrack}
              />
            ) : activeArtist ? (
              <ArtistView
                artistPage={artistPagesById[activeArtist.browseId] ?? null}
                fallbackName={activeArtist.name}
                fallbackThumbnail={activeArtist.thumbnailUrl}
                loading={artistLoading}
                error={artistError}
                connected={account.connected}
                subscribing={Boolean(
                  activeArtist && artistSubPendingId === activeArtist.browseId,
                )}
                currentTrackId={currentTrack.id}
                likedSet={likedSet}
                activeMenuTrackId={activeMenuTrackId}
                activeMenuBrowseId={
                  playlistContextMenu?.source === "card"
                    ? (playlistContextMenu.playlist?.browseId ??
                      playlistContextMenu.playlist?.id ??
                      null)
                    : null
                }
                onPlayTrack={(track) =>
                  void startTrackPlayback(track, {
                    contextQueue: [track],
                    queueIndex: 0,
                    mode: "collection",
                  })
                }
                onShuffleArtist={(tracks) => {
                  if (tracks.length === 0) return;
                  shuffleRef.current = true;
                  setShuffle(true);
                  const idx = Math.floor(Math.random() * tracks.length);
                  void startTrackPlayback(tracks[idx], {
                    contextQueue: tracks,
                    queueIndex: idx,
                    mode: "collection",
                  });
                }}
                onStartArtistMix={(seedTrack) =>
                  void startTrackPlayback(seedTrack, {
                    contextQueue: [seedTrack],
                    queueIndex: 0,
                    mode: "radio",
                  })
                }
                onOpenBrowseItem={(item) => void openPlaylistOrBrowseItem(item, false)}
                onToggleLike={handleToggleLike}
                onToggleSubscribe={(artist) => void handleToggleSubscribeArtist(artist)}
                onOpenTrackMenu={(e, track) => openTrackMenu(e, track, null, false)}
                onOpenCardMenu={(e, item) => openPlaylistMenu(e, item, false, "card")}
                onPrefetchTrack={schedulePrefetchTrack}
                onCancelPrefetch={cancelPrefetchTrack}
              />
            ) : (
              <HomeView
                tracks={quickPicksTracks}
                quickAccess={quickAccess}
                mixes={mixes}
                shelves={homeShelves}
                expandedShelf={expandedShelf}
                currentTrackId={currentTrack.id}
                selectedPlaylist={selectedPlaylist}
                playlistTracks={playlistTracks}
                playlistLoading={playlistLoading}
                shuffle={shuffle}
                onShufflePlaylist={(tracks) => {
                  if (tracks.length === 0) return;
                  shuffleRef.current = true;
                  setShuffle(true);
                  const idx = Math.floor(Math.random() * tracks.length);
                  void startTrackPlayback(tracks[idx], {
                    contextQueue: tracks,
                    queueIndex: idx,
                    mode: "collection",
                  });
                }}
                likedCount={likedIds.length}
                likedSet={likedSet}
                connected={account.connected}
                activeMenuTrackId={activeMenuTrackId}
                activeMenuBrowseId={
                  playlistContextMenu?.source === "card"
                    ? (playlistContextMenu.playlist?.browseId ??
                      playlistContextMenu.playlist?.id ??
                      null)
                    : null
                }
                onConnectAccount={() => void handleLoginGoogle(true)}
                onBackToHome={() => {
                  setExpandedShelf(null);
                  setActivePlaylistId(null);
                  setActiveBrowseItem(null);
                }}
                onOpenShelf={setExpandedShelf}
                onPlayTrack={(track, contextTracks, idx) => {
                  if (selectedPlaylist) {
                    void startTrackPlayback(track, {
                      contextQueue: contextTracks ?? playlistTracks,
                      queueIndex: idx,
                      mode: "collection",
                    });
                    return;
                  }
                  void startTrackPlayback(track, {
                    contextQueue: [track],
                    queueIndex: 0,
                    mode: "collection",
                  });
                }}
                onPreviewTrack={(track) =>
                  void startTrackPlayback(track, {
                    contextQueue: [track],
                    queueIndex: 0,
                    mode: "collection",
                  })
                }
                onPlayMix={handlePlayMix}
                onOpenBrowseItem={(item) => void openPlaylistOrBrowseItem(item, false)}
                onPlayShelfTracks={(tracks) => {
                  if (tracks[0]) {
                    void startTrackPlayback(tracks[0], {
                      contextQueue: tracks,
                      queueIndex: 0,
                      mode: "collection",
                    });
                  }
                }}
                onSelectQuickItem={(item) => void openPlaylistOrBrowseItem(item, false)}
                onOpenArtist={(browseId, name) => {
                  if (browseId) {
                    void openArtistPage(browseId, name);
                    return;
                  }
                  setExpandedPlayerOpen(false);
                  setActivePlaylistId(null);
                  setActiveBrowseItem(null);
                  setActiveArtist(null);
                  setExpandedShelf(null);
                  setSearchFilter("artists");
                  setSearchQuery(name.split(",")[0]?.trim() || name);
                }}
                onToggleLike={handleToggleLike}
                onEditPlaylist={handleOpenEditPlaylist}
                playlistEditMode={playlistEditMode}
                playlistSaving={playlistMutationPending}
                onTogglePlaylistEditMode={setPlaylistEditMode}
                onSavePlaylistInline={(playlist, patch) =>
                  handleSubmitEditPlaylist(playlist, patch)
                }
                onDeletePlaylist={handleDeleteLocalPlaylist}
                onRemoveTrackFromPlaylist={(track, playlist) =>
                  handleToggleTrackInPlaylist(track, playlist.id)
                }
                onReorderPlaylistTracks={handleReorderPlaylistTracks}
                playlistRecommendations={playlistRecsPool}
                playlistRecsLoading={playlistRecsLoading}
                onRefreshPlaylistRecommendations={handleRefreshPlaylistRecommendations}
                onAddRecommendedTrack={handleAddRecommendedTrack}
                onOpenTrackMenu={(e, track, playlist) =>
                  openTrackMenu(e, track, playlist, false)
                }
                onOpenCardMenu={(e, item) => openPlaylistMenu(e, item, false, "card")}
                onPrefetchTrack={schedulePrefetchTrack}
                onCancelPrefetch={cancelPrefetchTrack}
              />
            )}

            <NowPlayingPanel
              currentTrack={currentTrack}
              currentTimeSec={currentTimeSec}
              isLiked={isTrackLiked(likedSet, currentTrack)}
              onToggleLike={() => handleToggleLike(currentTrack)}
              lyrics={lyricsLines}
              lyricsSynced={lyricsSynced}
              lyricsSource={lyricsSource}
              lyricsLoading={lyricsLoading}
              lyricOffsetSec={currentLyricOffset}
              onSeek={handleSeek}
              onOpenFullscreenLyrics={() => setLyricsFullscreenOpen(true)}
              queue={queue}
              currentQueueIndex={queueIndex}
              activeMenuTrackId={activeMenuTrackId}
              onSelectTrack={(track, idx) =>
                void startTrackPlayback(track, { queueIndex: idx })
              }
              onClearQueue={handleClearQueue}
              onOpenQueueTrackMenu={(e, track) => openTrackMenu(e, track, null, true)}
            />
          </>
        )}
      </div>

      <PlayerDock
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        audioLoading={audioLoading}
        qualityLabel={qualityLabel}
        currentTimeSec={currentTimeSec}
        durationSec={audioDurationSec}
        volume={volume}
        isMuted={isMuted}
        shuffle={shuffle}
        repeatMode={repeatMode}
        isLiked={isTrackLiked(likedSet, currentTrack)}
        expandedPlayerOpen={expandedPlayerOpen}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={() => handleNext(false)}
        onSeek={handleSeek}
        onVolumeChange={(val) => {
          setVolume(val);
          if (val > 0 && isMuted) setIsMuted(false);
        }}
        onToggleMute={() => setIsMuted((prev) => !prev)}
        onToggleShuffle={handleToggleShuffle}
        onToggleRepeat={handleToggleRepeat}
        onToggleLike={() => handleToggleLike(currentTrack)}
        onToggleExpandedPlayer={() => {
          if (expandedPlayerOpen) {
            handleCloseExpandedPlayer();
          } else {
            setExpandedPlayerOpen(true);
          }
        }}
        onOpenFullscreenLyrics={() => setLyricsFullscreenOpen(true)}
      />

      {lyricsFullscreenOpen && (
        <FullscreenLyrics
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          audioLoading={audioLoading}
          currentTimeSec={currentTimeSec}
          durationSec={audioDurationSec}
          isLiked={isTrackLiked(likedSet, currentTrack)}
          lyrics={lyricsLines}
          lyricsSynced={lyricsSynced}
          lyricsSource={lyricsSource}
          lyricsLoading={lyricsLoading}
          lyricOffsetSec={currentLyricOffset}
          queue={queue}
          currentQueueIndex={queueIndex}
          playlistTitle={expandedPlaylistTitle}
          playlistTracks={expandedPlaylistTracks}
          onChangeOffset={handleChangeLyricOffset}
          onResetOffset={handleResetLyricOffset}
          onClose={() => setLyricsFullscreenOpen(false)}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={() => handleNext(false)}
          onSeek={handleSeek}
          onToggleLike={() => handleToggleLike(currentTrack)}
          onSelectQueueTrack={(track, idx) =>
            void startTrackPlayback(track, { queueIndex: idx })
          }
          onSelectPlaylistTrack={(track, contextTracks, idx) =>
            void startTrackPlayback(track, {
              contextQueue: contextTracks,
              queueIndex: idx,
              mode: "collection",
            })
          }
          onClearQueue={handleClearQueue}
        />
      )}

      {contextMenu && (
        <TrackContextMenu
          track={contextMenu.track}
          position={{ x: contextMenu.x, y: contextMenu.y }}
          isLiked={isTrackLiked(likedSet, contextMenu.track)}
          playlists={playlists}
          currentPlaylist={contextMenu.playlist}
          inQueueContext={contextMenu.inQueue}
          onClose={() => setContextMenu(null)}
          onPlayNow={(track) => {
            if (contextMenu.inQueue) {
              const idx = queue.findIndex((t) => t.id === track.id);
              if (idx >= 0) {
                void startTrackPlayback(queue[idx], {
                  queueIndex: idx,
                });
                return;
              }
            }
            if (contextMenu.playlist) {
              void startTrackPlayback(track, {
                contextQueue: playlistTracks,
                mode: "collection",
              });
              return;
            }
            void startTrackPlayback(track, {
              contextQueue: [track],
              queueIndex: 0,
              mode: "collection",
            });
          }}
          onPlayNext={handlePlayNext}
          onAddToQueue={handleAddToQueue}
          onStartRadio={(track) => void handleStartTrackRadio(track)}
          onToggleLike={handleToggleLike}
          onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
          onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
          onRemoveFromCurrentPlaylist={handleToggleTrackInPlaylist}
          isTrackInPlaylist={isTrackInPlaylist}
          onRemoveFromQueue={handleRemoveFromQueue}
          onGoToArtist={(track) => void handleGoToArtist(track)}
          onGoToAlbum={(track) => void handleGoToAlbum(track)}
          onShowTrackInfo={handleShowTrackInfo}
          onShareTrack={handleShareTrack}
        />
      )}

      {infoModalTrack && (
        <TrackInfoCard
          track={infoModalTrack}
          info={trackInfoById[infoModalTrack.videoId || infoModalTrack.id] ?? null}
          loading={trackInfoLoadingId === (infoModalTrack.videoId || infoModalTrack.id)}
          qualityLabel={
            infoModalTrack.id === currentTrack.id ? qualityLabel : undefined
          }
          variant="modal"
          onClose={() => setInfoModalTrack(null)}
          onGoToArtist={(track, bid, name) => void handleGoToArtist(track, bid, name)}
          onGoToAlbum={(track, bid, name) => void handleGoToAlbum(track, bid, name)}
          onOpenExternalUrl={handleOpenExternalUrl}
        />
      )}

      {playlistContextMenu && (() => {
        const targetKey = playlistContextMenu.playlist
          ? playlistContextMenu.playlist.browseId || playlistContextMenu.playlist.id
          : "";
        const canRemove = Boolean(
          targetKey &&
            savedLibraryItems.some((p) => (p.browseId || p.id) === targetKey),
        );
        const inLibrary = Boolean(
          targetKey && playlists.some((p) => (p.browseId || p.id) === targetKey),
        );
        return (
          <PlaylistContextMenu
            playlist={playlistContextMenu.playlist}
            sortOnly={playlistContextMenu.sortOnly}
            source={playlistContextMenu.source}
            position={{ x: playlistContextMenu.x, y: playlistContextMenu.y }}
            isPinned={
              playlistContextMenu.playlist
                ? pinnedLibraryIds.includes(playlistContextMenu.playlist.id)
                : false
            }
            inLibrary={inLibrary}
            canRemoveFromLibrary={canRemove}
            sortBy={librarySort}
            connected={account.connected}
            onClose={() => setPlaylistContextMenu(null)}
            onOpenPlaylist={(item) => {
              setExpandedPlayerOpen(false);
              void openPlaylistOrBrowseItem(item, false);
            }}
            onPlayPlaylist={(item) => {
              setExpandedPlayerOpen(false);
              void openPlaylistOrBrowseItem(item, true);
            }}
            onAddPlaylistToQueue={(item) => void handleAddPlaylistToQueue(item)}
            onTogglePin={handleTogglePinPlaylist}
            onToggleLibrary={handleToggleLibraryItem}
            onChangeSort={handleChangeLibrarySort}
            onSharePlaylist={handleSharePlaylist}
            onEditPlaylist={handleOpenEditPlaylist}
            onDeleteLocalPlaylist={handleDeleteLocalPlaylist}
            onCreatePlaylist={handleCreatePlaylist}
            onSyncLibrary={() => void syncAccountData(true)}
          />
        );
      })()}
            </>
          )}
        </>
      )}

      {playlistModal && (
        <PlaylistEditorModal
          state={playlistModal}
          connected={account.connected}
          pending={playlistMutationPending}
          onClose={() => {
            if (!playlistMutationPending) setPlaylistModal(null);
          }}
          onCreate={(data) => void handleSubmitCreatePlaylist(data)}
          onEdit={(playlist, patch) => void handleSubmitEditPlaylist(playlist, patch)}
          onDelete={(playlist) => void handleConfirmDeletePlaylist(playlist)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          theme={theme}
          settings={appSettings}
          appVersion={appVersion}
          checkingUpdate={checkingUpdate}
          onSelectPreset={handleSelectPreset}
          onCustomAccent={handleCustomAccent}
          onToggleLiquidGlass={handleToggleLiquidGlass}
          onToggleDynamicBackdrop={handleToggleDynamicBackdrop}
          onUpdateSettings={handleUpdateAppSettings}
          onCheckUpdates={() => void handleCheckUpdates(false)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {availableUpdate && !updateDismissed && !lyricsFullscreenOpen && (
        <UpdateBanner
          version={availableUpdate.version}
          notes={availableUpdate.body}
          downloading={updatingApp}
          progressPct={updateProgressPct}
          error={updateError}
          onInstall={() => void handleInstallUpdate()}
          onDismiss={() => setUpdateDismissed(true)}
        />
      )}

      {toast && (
        <div className="app-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
