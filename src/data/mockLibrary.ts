export type LibraryCategory = "playlist" | "album" | "mix" | "artist";
export type PlaylistPrivacy = "PRIVATE" | "UNLISTED" | "PUBLIC";

export interface PlaylistItem {
  id: string;
  browseId?: string;
  title: string;
  subtitle: string;
  artistName?: string;
  artistBrowseId?: string;
  description?: string;
  editable?: boolean;
  privacy?: PlaylistPrivacy;
  category: LibraryCategory;
  coverGradient: string;
  thumbnailUrl?: string;
  pinnedLikes?: boolean;
  trackIds: string[];
}

export interface MixCard {
  id: string;
  browseId?: string;
  title: string;
  subtitle: string;
  coverGradient: string;
  thumbnailUrl?: string;
}

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface Track {
  id: string;
  videoId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
  setVideoId?: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  coverGradient: string;
  thumbnailUrl?: string;
  playlistName: string;
  lyrics: LyricLine[];
}

export function getTrackShareUrl(track: Track): string {
  if (track.videoId) {
    return `https://music.youtube.com/watch?v=${track.videoId}`;
  }
  const query = encodeURIComponent(`${track.title} ${track.artist}`);
  return `https://music.youtube.com/search?q=${query}`;
}

export function getPlaylistShareUrl(item: PlaylistItem): string | null {
  if (!item.browseId) return null;
  if (item.browseId.startsWith("VL")) {
    return `https://music.youtube.com/playlist?list=${item.browseId.slice(2)}`;
  }
  return `https://music.youtube.com/browse/${item.browseId}`;
}

export function formatPlaylistSubtitle(item: PlaylistItem, count: number): string {
  if (item.pinnedLikes) {
    return `Playlist · ${count} ${count === 1 ? "canción" : "canciones"}`;
  }
  const label =
    item.category === "album"
      ? "Álbum"
      : item.category === "mix"
        ? "Mix"
        : item.category === "artist"
          ? "Artista"
          : "Playlist";
  return `${label} · ${count} ${count === 1 ? "tema" : "temas"}`;
}

export const INITIAL_PLAYLISTS: PlaylistItem[] = [
  {
    id: "likes",
    title: "Tus Me Gusta",
    subtitle: "Playlist · 1 canción",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #ff4c84 0%, #9b1d52 100%)",
    pinnedLikes: true,
    trackIds: ["nightcall"],
  },
  {
    id: "midnight-drive",
    title: "Midnight Drive",
    subtitle: "Playlist · 3 temas",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #2b1e4a 0%, #ff4c84 100%)",
    trackIds: ["nightcall", "resonance", "midnight-city"],
  },
  {
    id: "neon-tokyo",
    title: "Neon Tokyo Lo-Fi",
    subtitle: "Playlist · 2 temas",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #1b3a5c 0%, #7a5afd 100%)",
    trackIds: ["aruarian-dance", "resonance"],
  },
  {
    id: "deep-focus",
    title: "Deep Focus Glass",
    subtitle: "Mix · 2 temas",
    category: "mix",
    coverGradient: "linear-gradient(135deg, #182e3c 0%, #22c7e8 100%)",
    trackIds: ["resonance", "aruarian-dance"],
  },
  {
    id: "sesiones-acusticas",
    title: "Sesiones Acústicas",
    subtitle: "Álbum · 1 tema",
    category: "album",
    coverGradient: "linear-gradient(135deg, #3c261c 0%, #f59e0b 100%)",
    trackIds: ["brillas"],
  },
  {
    id: "indie-latino",
    title: "Indie Latino 2026",
    subtitle: "Playlist · 2 temas",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #1d352d 0%, #16c47f 100%)",
    trackIds: ["brillas", "midnight-city"],
  },
];

export const QUICK_ACCESS: PlaylistItem[] = [
  {
    id: "midnight-drive",
    title: "Midnight Drive",
    subtitle: "Synthwave · 3 temas",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #2b1e4a 0%, #ff4c84 100%)",
    trackIds: ["nightcall", "resonance", "midnight-city"],
  },
  {
    id: "neon-tokyo",
    title: "Neon Tokyo Lo-Fi",
    subtitle: "Chill · 2 temas",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #1b3a5c 0%, #7a5afd 100%)",
    trackIds: ["aruarian-dance", "resonance"],
  },
  {
    id: "deep-focus",
    title: "Deep Focus Glass",
    subtitle: "Electrónica ambiental",
    category: "mix",
    coverGradient: "linear-gradient(135deg, #182e3c 0%, #22c7e8 100%)",
    trackIds: ["resonance", "aruarian-dance"],
  },
  {
    id: "indie-latino",
    title: "Indie Latino 2026",
    subtitle: "Novedades · 2 temas",
    category: "playlist",
    coverGradient: "linear-gradient(135deg, #1d352d 0%, #16c47f 100%)",
    trackIds: ["brillas", "midnight-city"],
  },
];

export const TODAY_MIXES: MixCard[] = [
  {
    id: "on-repeat",
    title: "On Repeat",
    subtitle: "Kavinsky, M83 y más",
    coverGradient: "linear-gradient(145deg, #1f1938 0%, #ff4c84 115%)",
  },
  {
    id: "supermix-nocturno",
    title: "Supermix Nocturno",
    subtitle: "Nujabes, J Dilla, Lofi",
    coverGradient: "linear-gradient(145deg, #1a243b 0%, #7c5cff 115%)",
  },
  {
    id: "radar-acustico",
    title: "Radar Acústico",
    subtitle: "Sesiones en vivo",
    coverGradient: "linear-gradient(145deg, #2b211a 0%, #f59e0b 115%)",
  },
  {
    id: "enfoque-total",
    title: "Enfoque Total",
    subtitle: "Electrónica sin letra",
    coverGradient: "linear-gradient(145deg, #152b34 0%, #22c7e8 115%)",
  },
];

export const INITIAL_TRACKS: Track[] = [
  {
    id: "nightcall",
    title: "Nightcall (2026 Remaster)",
    artist: "Kavinsky",
    album: "OutRun",
    durationSec: 258,
    coverGradient: "linear-gradient(140deg, #1b1736 0%, #3d1b49 55%, #ff4c84 125%)",
    playlistName: "Midnight Drive",
    lyrics: [
      { timeSec: 0, text: "I'm giving you a night call to tell you how I feel" },
      { timeSec: 95, text: "We'll go all, all, all night long" },
      { timeSec: 120, text: "There's something inside you, it's hard to explain" },
      { timeSec: 148, text: "They're talking about you, boy, but you're still the same" },
      { timeSec: 185, text: "I'm giving you a night call to tell you how I feel" },
      { timeSec: 215, text: "I want to drive you through the night, down the hills" },
    ],
  },
  {
    id: "brillas",
    title: "Brillas (En Vivo)",
    artist: "León Larregui",
    album: "Solstis (En Vivo)",
    durationSec: 224,
    coverGradient: "linear-gradient(140deg, #1d2838 0%, #334e68 65%, #f59e0b 130%)",
    playlistName: "Indie Latino 2026",
    lyrics: [
      { timeSec: 0, text: "Brillas y brillas tan lindo" },
      { timeSec: 45, text: "Y brillamos juntos entre pestañas" },
      { timeSec: 90, text: "Divina sonrisa, abrazo de luna" },
      { timeSec: 135, text: "No hay nada más claro bajo las estrellas" },
    ],
  },
  {
    id: "aruarian-dance",
    title: "Aruarian Dance",
    artist: "Nujabes",
    album: "Samurai Champloo",
    durationSec: 250,
    coverGradient: "linear-gradient(140deg, #19263a 0%, #2b4464 60%, #7a5afd 125%)",
    playlistName: "Neon Tokyo Lo-Fi",
    lyrics: [
      { timeSec: 0, text: "Tema instrumental · Nujabes" },
      { timeSec: 60, text: "Guitarra acústica y percusión lo-fi en bucle" },
    ],
  },
  {
    id: "resonance",
    title: "Resonance",
    artist: "HOME",
    album: "Odyssey",
    durationSec: 212,
    coverGradient: "linear-gradient(140deg, #1f1b38 0%, #3d2c6b 60%, #22c7e8 125%)",
    playlistName: "Midnight Drive",
    lyrics: [{ timeSec: 0, text: "Tema instrumental · Synthwave" }],
  },
  {
    id: "midnight-city",
    title: "Midnight City",
    artist: "M83",
    album: "Hurry Up, We're Dreaming",
    durationSec: 243,
    coverGradient: "linear-gradient(140deg, #182038 0%, #334470 60%, #e843c8 125%)",
    playlistName: "On Repeat",
    lyrics: [
      { timeSec: 0, text: "Waiting in a car, waiting for a ride in the dark" },
      { timeSec: 65, text: "The city is my church, it wraps me in the sparkling twilight" },
    ],
  },
];

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function getTrackLikeKey(track: Track): string {
  return track.videoId || track.id;
}

export function isTrackLiked(likedSet: Set<string>, track: Track): boolean {
  return likedSet.has(getTrackLikeKey(track)) || likedSet.has(track.id);
}
