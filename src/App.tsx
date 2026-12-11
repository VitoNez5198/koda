import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { HomeView } from "./components/HomeView";
import { LibraryFilter, LibrarySidebar } from "./components/LibrarySidebar";
import { NowPlayingPanel } from "./components/NowPlayingPanel";
import { PlayerDock } from "./components/PlayerDock";
import { TopHeader, YtmAccount } from "./components/TopHeader";
import {
  INITIAL_PLAYLISTS,
  INITIAL_TRACKS,
  MixCard,
  PlaylistItem,
  Track,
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

export function App() {
  const [theme, setTheme] = useState<ThemeSettings>(() => loadTheme());
  const [account, setAccount] = useState<YtmAccount>(GUEST_ACCOUNT);
  const [authError, setAuthError] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>(INITIAL_PLAYLISTS);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>("likes");
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [queue] = useState<Track[]>(INITIAL_TRACKS);
  const [currentTrack, setCurrentTrack] = useState<Track>(INITIAL_TRACKS[0]);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(102);
  const [volume, setVolume] = useState<number>(75);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<boolean>(true);
  const [likedIds, setLikedIds] = useState<string[]>(["nightcall"]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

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
    setCurrentTrack(track);
    setCurrentTimeSec(0);
    setIsPlaying(true);
  };

  const handlePlayMix = (mix?: MixCard) => {
    if (!mix) {
      handlePlayTrack(queue[0]);
      return;
    }
    const found =
      queue.find((t) => t.playlistName.toLowerCase() === mix.title.toLowerCase()) ??
      queue[1] ??
      queue[0];
    handlePlayTrack(found);
  };

  const handleSelectPlaylist = (item: PlaylistItem) => {
    setSelectedPlaylistId(item.id);
    const matchingTrack = queue.find(
      (t) => t.playlistName.toLowerCase() === item.title.toLowerCase(),
    );
    if (matchingTrack) {
      handlePlayTrack(matchingTrack);
    }
  };

  const handleCreatePlaylist = () => {
    const num = playlists.length;
    const nextItem: PlaylistItem = {
      id: `local-${Date.now()}`,
      title: `Nueva Playlist ${num}`,
      subtitle: "Playlist · 0 temas",
      category: "playlist",
      coverGradient: `linear-gradient(135deg, ${theme.accent} 0%, ${theme.secondary} 100%)`,
    };
    setPlaylists((prev) => [...prev, nextItem]);
    setSelectedPlaylistId(nextItem.id);
  };

  const handleToggleLike = () => {
    setLikedIds((prev) =>
      prev.includes(currentTrack.id)
        ? prev.filter((id) => id !== currentTrack.id)
        : [...prev, currentTrack.id],
    );
  };

  const filteredTracks = searchQuery.trim()
    ? queue.filter(
        (t) =>
          t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.artist.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : queue;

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
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        onGoHome={() => setSearchQuery("")}
        canGoBack={false}
        canGoForward={false}
        onBack={() => {}}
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
          selectedId={selectedPlaylistId}
          playingPlaylistName={currentTrack.playlistName}
          onSelectPlaylist={handleSelectPlaylist}
          onCreatePlaylist={handleCreatePlaylist}
        />

        <HomeView
          tracks={filteredTracks}
          currentTrackId={currentTrack.id}
          onPlayTrack={handlePlayTrack}
          onPlayMix={handlePlayMix}
          onSelectQuickItem={handleSelectPlaylist}
        />

        <NowPlayingPanel
          currentTrack={currentTrack}
          currentTimeSec={currentTimeSec}
          isLiked={likedIds.includes(currentTrack.id)}
          onToggleLike={handleToggleLike}
          queue={queue}
          onSelectTrack={handlePlayTrack}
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
    </div>
  );
}

export default App;
