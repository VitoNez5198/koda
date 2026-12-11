import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HomeView } from "./components/HomeView";
import { LibraryFilter, LibrarySidebar } from "./components/LibrarySidebar";
import { NowPlayingPanel } from "./components/NowPlayingPanel";
import { PlayerDock } from "./components/PlayerDock";
import { TopHeader, YtmAccount } from "./components/TopHeader";
import { TrackContextMenu } from "./components/TrackContextMenu";
import {
  INITIAL_PLAYLISTS,
  INITIAL_TRACKS,
  MixCard,
  PlaylistItem,
  Track,
  formatPlaylistSubtitle,
  getTrackShareUrl,
} from "./data/mockLibrary";
import {
  ACCENT_PRESETS,
  ThemeSettings,
  applyTheme,
  loadTheme,
  saveTheme,
} from "./data/theme";

const GUEST_ACCOUNT: YtmAccount = {
  connected: false,
  name: "Invitado",
  email: "",
  avatarUrl: null,
};

interface ContextMenuState {
  track: Track;
  x: number;
  y: number;
  playlist: PlaylistItem | null;
  inQueue: boolean;
}

export function App() {
  const [theme, setTheme] = useState<ThemeSettings>(() => loadTheme());
  const [account, setAccount] = useState<YtmAccount>(GUEST_ACCOUNT);
  const [authError, setAuthError] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>(INITIAL_PLAYLISTS);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [allTracks] = useState<Track[]>(INITIAL_TRACKS);
  const [queue, setQueue] = useState<Track[]>(INITIAL_TRACKS);
  const [currentTrack, setCurrentTrack] = useState<Track>(INITIAL_TRACKS[0]);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(102);
  const [volume, setVolume] = useState<number>(75);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(true);
  const [likedIds, setLikedIds] = useState<string[]>(["nightcall"]);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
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
    let unlisten: (() => void) | undefined;

    invoke<YtmAccount>("get_ytm_account")
      .then((acc) => setAccount(acc))
      .catch(() => {});

    listen<YtmAccount>("ytm-auth-changed", (event) => {
      setAccount(event.payload);
      setAuthError(null);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleLoginGoogle = async (forceChooseAccount: boolean) => {
    setAuthError(null);
    try {
      await invoke("open_ytm_login", { forceChooseAccount });
    } catch (err) {
      setAuthError(typeof err === "string" ? err : "No se pudo abrir el acceso de Google.");
    }
  };

  const handleLogout = async () => {
    setAuthError(null);
    try {
      const guest = await invoke<YtmAccount>("logout_ytm");
      setAccount(guest);
    } catch (err) {
      setAuthError(typeof err === "string" ? err : "No se pudo cerrar la sesión.");
    }
  };

  const handleNext = useCallback(() => {
    if (queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (shuffle && queue.length > 1) {
      const nextIdx = (idx + 2) % queue.length;
      setCurrentTrack(queue[nextIdx]);
    } else {
      const nextIdx = (idx + 1) % queue.length;
      setCurrentTrack(queue[nextIdx]);
    }
    setCurrentTimeSec(0);
    setIsPlaying(true);
  }, [currentTrack.id, queue, shuffle]);

  const handlePrev = useCallback(() => {
    if (queue.length === 0) return;
    if (currentTimeSec > 4) {
      setCurrentTimeSec(0);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = (idx - 1 + queue.length) % queue.length;
    setCurrentTrack(queue[prevIdx]);
    setCurrentTimeSec(0);
    setIsPlaying(true);
  }, [currentTimeSec, currentTrack.id, queue]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentTimeSec((prev) => {
        if (prev + 1 >= currentTrack.durationSec) {
          if (repeat) return 0;
          handleNext();
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [currentTrack.durationSec, handleNext, isPlaying, repeat]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.code === "Space" && !isInput) {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

  const handlePlayTrack = (track: Track) => {
    setQueue((prev) =>
      prev.some((t) => t.id === track.id) ? prev : [track, ...prev],
    );
    setCurrentTrack(track);
    setCurrentTimeSec(0);
    setIsPlaying(true);
  };

  const handlePlayMix = (mix?: MixCard) => {
    if (!mix) {
      handlePlayTrack(allTracks[0]);
      return;
    }
    const found =
      allTracks.find((t) => t.playlistName.toLowerCase() === mix.title.toLowerCase()) ??
      allTracks[1] ??
      allTracks[0];
    handlePlayTrack(found);
  };

  const handleSelectPlaylist = (item: PlaylistItem) => {
    setActivePlaylistId(item.id);
    setSearchQuery("");
  };

  const handleCreatePlaylist = () => {
    const num = playlists.length;
    const nextItem: PlaylistItem = {
      id: `local-${Date.now()}`,
      title: `Nueva Playlist ${num}`,
      subtitle: "Playlist · 0 temas",
      category: "playlist",
      coverGradient: `linear-gradient(135deg, ${theme.accent} 0%, ${theme.secondary} 100%)`,
      trackIds: [],
    };
    setPlaylists((prev) => [...prev, nextItem]);
    setActivePlaylistId(nextItem.id);
    showToast(`Creada "${nextItem.title}"`);
  };

  const handleToggleLike = (track: Track = currentTrack) => {
    const exists = likedIds.includes(track.id);
    setLikedIds((prev) =>
      exists ? prev.filter((id) => id !== track.id) : [...prev, track.id],
    );
    showToast(exists ? "Quitada de Tus Me Gusta" : "Guardada en Tus Me Gusta");
  };

  const handlePlayNext = (track: Track) => {
    setQueue((prev) => {
      const currentIdx = prev.findIndex((t) => t.id === currentTrack.id);
      if (currentIdx === -1) return [track, ...prev];
      const nextTrack = prev[currentIdx + 1];
      if (nextTrack?.id === track.id) return prev;
      const copy = [...prev];
      copy.splice(currentIdx + 1, 0, track);
      return copy;
    });
    showToast("Se reproducirá a continuación");
  };

  const handleAddToQueue = (track: Track) => {
    setQueue((prev) => [...prev, track]);
    showToast("Añadida a la cola");
  };

  const handleRemoveFromQueue = (track: Track) => {
    if (queue.length <= 1) {
      showToast("La cola debe tener al menos una pista");
      return;
    }
    const nextQueue = queue.filter((t) => t.id !== track.id);
    if (nextQueue.length === 0) {
      showToast("La cola debe tener al menos una pista");
      return;
    }
    setQueue(nextQueue);
    if (currentTrack.id === track.id) {
      setCurrentTrack(nextQueue[0]);
      setCurrentTimeSec(0);
    }
    showToast("Quitada de la cola");
  };

  const handleToggleTrackInPlaylist = (track: Track, playlistId: string) => {
    const target = playlists.find((p) => p.id === playlistId);
    if (!target) return;
    const exists = target.trackIds.includes(track.id);

    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const nextIds = exists
          ? p.trackIds.filter((id) => id !== track.id)
          : [...p.trackIds, track.id];
        return {
          ...p,
          trackIds: nextIds,
          subtitle: formatPlaylistSubtitle(p, nextIds.length),
        };
      }),
    );

    showToast(
      exists ? `Quitada de ${target.title}` : `Agregada a ${target.title}`,
    );
  };

  const handleCreatePlaylistWithTrack = (track: Track) => {
    const num = playlists.length;
    const nextItem: PlaylistItem = {
      id: `local-${Date.now()}`,
      title: `Nueva Playlist ${num}`,
      subtitle: "Playlist · 1 tema",
      category: "playlist",
      coverGradient: track.coverGradient,
      trackIds: [track.id],
    };
    setPlaylists((prev) => [...prev, nextItem]);
    showToast(`Agregada a ${nextItem.title}`);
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

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) ?? null,
    [activePlaylistId, playlists],
  );

  const playlistTracks = useMemo(() => {
    if (!selectedPlaylist) return [];
    const ids = selectedPlaylist.pinnedLikes ? likedIds : selectedPlaylist.trackIds;
    return ids
      .map((id) => allTracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
  }, [allTracks, likedIds, selectedPlaylist]);

  const filteredTracks = searchQuery.trim()
    ? allTracks.filter(
        (t) =>
          t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.artist.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : allTracks;

  return (
    <div className="app-shell">
      <div className="backdrop-layer" aria-hidden="true">
        <div
          className="backdrop-artwork"
          style={{
            background: theme.dynamicBackdrop ? currentTrack.coverGradient : "none",
          }}
        />
        <div className="backdrop-gradient" />
      </div>

      <TopHeader
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          if (val.trim()) setActivePlaylistId(null);
        }}
        searchInputRef={searchInputRef}
        onGoHome={() => {
          setSearchQuery("");
          setActivePlaylistId(null);
        }}
        canGoBack={activePlaylistId !== null}
        canGoForward={false}
        onBack={() => setActivePlaylistId(null)}
        onForward={() => {}}
        theme={theme}
        onSelectPreset={handleSelectPreset}
        onCustomAccent={handleCustomAccent}
        account={account}
        authError={authError}
        onLoginGoogle={handleLoginGoogle}
        onLogout={handleLogout}
      />

      <div className="workspace-grid">
        <LibrarySidebar
          items={playlists}
          filter={libraryFilter}
          onFilterChange={setLibraryFilter}
          selectedId={activePlaylistId}
          playingPlaylistName={currentTrack.playlistName}
          likedCount={likedIds.length}
          onSelectPlaylist={handleSelectPlaylist}
          onCreatePlaylist={handleCreatePlaylist}
        />

        <HomeView
          tracks={filteredTracks}
          currentTrackId={currentTrack.id}
          selectedPlaylist={selectedPlaylist}
          playlistTracks={playlistTracks}
          likedCount={likedIds.length}
          onBackToHome={() => setActivePlaylistId(null)}
          onPlayTrack={handlePlayTrack}
          onPlayMix={handlePlayMix}
          onSelectQuickItem={handleSelectPlaylist}
          onOpenTrackMenu={(e, track, playlist) => openTrackMenu(e, track, playlist, false)}
        />

        <NowPlayingPanel
          currentTrack={currentTrack}
          currentTimeSec={currentTimeSec}
          isLiked={likedIds.includes(currentTrack.id)}
          onToggleLike={() => handleToggleLike(currentTrack)}
          queue={queue}
          onSelectTrack={handlePlayTrack}
          onOpenQueueTrackMenu={(e, track) => openTrackMenu(e, track, null, true)}
        />
      </div>

      <PlayerDock
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        currentTimeSec={currentTimeSec}
        volume={volume}
        isMuted={isMuted}
        shuffle={shuffle}
        repeat={repeat}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={setCurrentTimeSec}
        onVolumeChange={(val) => {
          setVolume(val);
          if (val > 0 && isMuted) setIsMuted(false);
        }}
        onToggleMute={() => setIsMuted((prev) => !prev)}
        onToggleShuffle={() => setShuffle((prev) => !prev)}
        onToggleRepeat={() => setRepeat((prev) => !prev)}
      />

      {contextMenu && (
        <TrackContextMenu
          track={contextMenu.track}
          position={{ x: contextMenu.x, y: contextMenu.y }}
          isLiked={likedIds.includes(contextMenu.track.id)}
          playlists={playlists}
          currentPlaylist={contextMenu.playlist}
          inQueueContext={contextMenu.inQueue}
          onClose={() => setContextMenu(null)}
          onPlayNow={handlePlayTrack}
          onPlayNext={handlePlayNext}
          onAddToQueue={handleAddToQueue}
          onToggleLike={handleToggleLike}
          onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
          onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
          onRemoveFromCurrentPlaylist={handleToggleTrackInPlaylist}
          onRemoveFromQueue={handleRemoveFromQueue}
          onShareTrack={handleShareTrack}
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
