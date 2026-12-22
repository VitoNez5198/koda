import { invoke } from "@tauri-apps/api/core";
import { MixCard, PlaylistItem, PlaylistPrivacy, Track } from "../data/mockLibrary";

export type SearchFilter = "all" | "songs" | "albums" | "playlists" | "artists" | "videos";

export interface YtmTrackDto {
  id: string;
  videoId: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
  setVideoId?: string | null;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  thumbnailUrl: string | null;
  playlistName: string;
}

export interface YtmArtistLink {
  name: string;
  browseId: string | null;
  url: string | null;
}

export interface YtmTrackInfo {
  videoId: string;
  title: string;
  artists: YtmArtistLink[];
  artistName: string;
  artistBrowseId: string | null;
  artistSubtitle: string | null;
  artistThumbnailUrl: string | null;
  artistBio: string | null;
  albumName: string | null;
  albumBrowseId: string | null;
  albumSubtitle: string | null;
  albumThumbnailUrl: string | null;
  genre: string | null;
  year: number | null;
  durationSec: number;
  trackUrl: string;
  artistUrl: string | null;
  albumUrl: string | null;
}

export interface YtmCardDto {
  id: string;
  browseId: string;
  title: string;
  subtitle: string;
  category: string;
  thumbnailUrl: string | null;
  pinnedLikes: boolean;
  editable?: boolean;
}

export interface YtmTopResultDto {
  title: string;
  subtitle: string;
  kind: string;
  thumbnailUrl: string | null;
  videoId: string | null;
  browseId: string | null;
  subTracks?: YtmTrackDto[];
}

export interface YtmSearchMoreItemDto {
  kind: "card" | "track";
  card: YtmCardDto | null;
  track: YtmTrackDto | null;
}

export interface YtmSearchResult {
  topResult: YtmTopResultDto | null;
  songs: YtmTrackDto[];
  albums: YtmCardDto[];
  playlists: YtmCardDto[];
  artists: YtmCardDto[];
  videos: YtmTrackDto[];
  moreResults: YtmSearchMoreItemDto[];
  continuationToken?: string | null;
  visitorData?: string | null;
}

export interface YtmLibraryResult {
  connected: boolean;
  playlists: YtmCardDto[];
  albums: YtmCardDto[];
  artists: YtmCardDto[];
}

export interface YtmHomeShelfItemDto {
  kind: "card" | "track";
  card: YtmCardDto | null;
  track: YtmTrackDto | null;
}

export interface YtmHomeShelfDto {
  id: string;
  title: string;
  layout: "cards" | "tracks";
  items: YtmHomeShelfItemDto[];
}

export interface YtmHomeResult {
  quickPicks: YtmTrackDto[];
  mixes: YtmCardDto[];
  shelves: YtmHomeShelfDto[];
}

export interface YtmHistorySectionDto {
  title: string;
  tracks: YtmTrackDto[];
}

export interface YtmHistoryResult {
  connected: boolean;
  sections: YtmHistorySectionDto[];
}

export interface HistorySection {
  title: string;
  tracks: Track[];
}

export interface HomeShelfItem {
  kind: "card" | "track";
  card?: PlaylistItem;
  track?: Track;
}

export interface HomeShelf {
  id: string;
  title: string;
  layout: "cards" | "tracks";
  items: HomeShelfItem[];
}

export interface YtmPlaylistDetail {
  browseId: string;
  title: string;
  subtitle: string;
  thumbnailUrl: string | null;
  tracks: YtmTrackDto[];
  artistName?: string | null;
  artistBrowseId?: string | null;
  description?: string | null;
  editable?: boolean;
  privacy?: PlaylistPrivacy | null;
}

export interface YtmPlaylistAddedItemDto {
  videoId: string;
  setVideoId: string | null;
}

export interface YtmArtistTrackDto {
  track: YtmTrackDto;
  playCountText: string | null;
  playCountScore: number;
}

export interface YtmArtistCardDto {
  id: string;
  browseId: string;
  title: string;
  subtitle: string;
  category: string;
  thumbnailUrl: string | null;
  year: number | null;
}

export interface YtmArtistShelfDto {
  id: string;
  title: string;
  kind: string;
  moreBrowseId: string | null;
  moreParams: string | null;
  items: YtmArtistCardDto[];
}

export interface YtmArtistPageDto {
  browseId: string;
  name: string;
  description: string | null;
  monthlyListeners: string | null;
  subscribers: string | null;
  bannerUrl: string | null;
  avatarUrl: string | null;
  topSongs: YtmArtistTrackDto[];
  songsBrowseId: string | null;
  songsParams: string | null;
  shelves: YtmArtistShelfDto[];
  subscribed: boolean;
  channelId: string | null;
}

export interface ResolvedStream {
  url: string;
  qualityLabel: string;
  durationSec?: number | null;
  thumbnailUrl?: string | null;
}

export interface YtmLyricLineDto {
  timeSec: number;
  text: string;
}

export interface YtmLyricsResult {
  synced: boolean;
  source: string;
  lines: YtmLyricLineDto[];
}

const FALLBACK_GRADIENTS = [
  "linear-gradient(140deg, #1b1736 0%, #3d1b49 55%, #ff4c84 125%)",
  "linear-gradient(140deg, #19263a 0%, #2b4464 60%, #7a5afd 125%)",
  "linear-gradient(140deg, #152b34 0%, #20495a 60%, #22c7e8 125%)",
  "linear-gradient(140deg, #2b211a 0%, #523924 60%, #f59e0b 125%)",
  "linear-gradient(140deg, #1d352d 0%, #245243 60%, #16c47f 125%)",
];

function pickGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GRADIENTS[hash % FALLBACK_GRADIENTS.length];
}

export function dtoToTrack(dto: YtmTrackDto): Track {
  return {
    id: dto.id || dto.videoId,
    videoId: dto.videoId,
    artistBrowseId: dto.artistBrowseId ?? undefined,
    albumBrowseId: dto.albumBrowseId ?? undefined,
    setVideoId: dto.setVideoId ?? undefined,
    title: dto.title,
    artist: dto.artist,
    album: dto.album,
    durationSec: dto.durationSec,
    coverGradient: pickGradient(dto.videoId || dto.title),
    thumbnailUrl: dto.thumbnailUrl ?? undefined,
    playlistName: dto.playlistName || "YouTube Music",
    lyrics: [],
  };
}

export function dtoToPlaylistItem(dto: YtmCardDto): PlaylistItem {
  const category =
    dto.category === "album"
      ? "album"
      : dto.category === "mix"
        ? "mix"
        : dto.category === "artist"
          ? "artist"
          : "playlist";
  return {
    id: dto.browseId || dto.id,
    browseId: dto.browseId,
    title: dto.title,
    subtitle: dto.subtitle,
    category,
    coverGradient: pickGradient(dto.browseId || dto.title),
    thumbnailUrl: dto.thumbnailUrl ?? undefined,
    pinnedLikes: dto.pinnedLikes,
    editable: Boolean(dto.editable),
    trackIds: [],
  };
}

export function dtoToMixCard(dto: YtmCardDto): MixCard {
  return {
    id: dto.browseId || dto.id,
    browseId: dto.browseId,
    title: dto.title,
    subtitle: dto.subtitle,
    coverGradient: pickGradient(dto.browseId || dto.title),
    thumbnailUrl: dto.thumbnailUrl ?? undefined,
  };
}

export function artistCardToPlaylistItem(card: YtmArtistCardDto): PlaylistItem {
  const category =
    card.category === "album"
      ? "album"
      : card.category === "mix"
        ? "mix"
        : card.category === "artist"
          ? "artist"
          : "playlist";
  return {
    id: card.browseId || card.id,
    browseId: card.browseId,
    title: card.title,
    subtitle: card.subtitle,
    category,
    coverGradient: pickGradient(card.browseId || card.title),
    thumbnailUrl: card.thumbnailUrl ?? undefined,
    pinnedLikes: false,
    trackIds: [],
  };
}

export function dtoToHomeShelf(dto: YtmHomeShelfDto): HomeShelf {
  return {
    id: dto.id,
    title: dto.title,
    layout: dto.layout,
    items: dto.items
      .map((item): HomeShelfItem | null => {
        if (item.kind === "track" && item.track) {
          return { kind: "track", track: dtoToTrack(item.track) };
        }
        if (item.kind === "card" && item.card) {
          return { kind: "card", card: dtoToPlaylistItem(item.card) };
        }
        return null;
      })
      .filter((x): x is HomeShelfItem => Boolean(x)),
  };
}

export async function getYtmLibrary(): Promise<YtmLibraryResult> {
  return invoke<YtmLibraryResult>("get_ytm_library");
}

export async function getYtmHome(): Promise<YtmHomeResult> {
  return invoke<YtmHomeResult>("get_ytm_home");
}

export async function getYtmHistory(): Promise<YtmHistoryResult> {
  return invoke<YtmHistoryResult>("get_ytm_history");
}

export async function reportYtmPlayback(videoId: string): Promise<void> {
  return invoke<void>("report_ytm_playback", { videoId });
}

export async function getYtmPlaylistTracks(
  browseId: string,
): Promise<YtmPlaylistDetail> {
  return invoke<YtmPlaylistDetail>("get_ytm_playlist_tracks", { browseId });
}

export async function createYtmPlaylist(params: {
  title: string;
  description?: string;
  privacyStatus?: PlaylistPrivacy;
  videoIds?: string[];
}): Promise<YtmCardDto> {
  return invoke<YtmCardDto>("create_ytm_playlist", {
    title: params.title,
    description: params.description ?? null,
    privacyStatus: params.privacyStatus ?? "PRIVATE",
    videoIds: params.videoIds ?? null,
  });
}

export async function addTracksToYtmPlaylist(
  playlistId: string,
  videoIds: string[],
): Promise<YtmPlaylistAddedItemDto[]> {
  return invoke<YtmPlaylistAddedItemDto[]>("add_tracks_to_ytm_playlist", {
    playlistId,
    videoIds,
  });
}

export async function removeTrackFromYtmPlaylist(
  playlistId: string,
  videoId: string,
  setVideoId?: string,
): Promise<void> {
  return invoke<void>("remove_track_from_ytm_playlist", {
    playlistId,
    videoId,
    setVideoId: setVideoId ?? null,
  });
}

export async function moveTrackInYtmPlaylist(params: {
  playlistId: string;
  setVideoId?: string;
  videoId?: string;
  successorSetVideoId?: string;
  successorVideoId?: string;
}): Promise<void> {
  return invoke<void>("move_track_in_ytm_playlist", {
    playlistId: params.playlistId,
    setVideoId: params.setVideoId ?? null,
    videoId: params.videoId ?? null,
    successorSetVideoId: params.successorSetVideoId ?? null,
    successorVideoId: params.successorVideoId ?? null,
  });
}

export async function getYtmPlaylistRecommendations(params: {
  playlistId?: string;
  seedVideoIds: string[];
  seedArtists?: string[];
  excludeVideoIds: string[];
  excludeTitles?: string[];
}): Promise<YtmTrackDto[]> {
  return invoke<YtmTrackDto[]>("get_ytm_playlist_recommendations", {
    playlistId: params.playlistId ?? null,
    seedVideoIds: params.seedVideoIds,
    seedArtists: params.seedArtists ?? null,
    excludeVideoIds: params.excludeVideoIds,
    excludeTitles: params.excludeTitles ?? null,
  });
}

export async function updateYtmPlaylist(
  playlistId: string,
  patch: {
    title?: string;
    description?: string;
    privacyStatus?: PlaylistPrivacy;
  },
): Promise<void> {
  return invoke<void>("update_ytm_playlist", {
    playlistId,
    title: patch.title ?? null,
    description: patch.description ?? null,
    privacyStatus: patch.privacyStatus ?? null,
  });
}

export async function deleteYtmPlaylist(playlistId: string): Promise<void> {
  return invoke<void>("delete_ytm_playlist", { playlistId });
}

export async function setYtmLikeStatus(
  videoId: string,
  liked: boolean,
): Promise<void> {
  return invoke<void>("set_ytm_like_status", { videoId, liked });
}

export async function searchYtm(
  query: string,
  filter: SearchFilter = "all",
): Promise<YtmSearchResult> {
  return invoke<YtmSearchResult>("search_ytm", { query, filter });
}

export async function searchYtmMore(
  continuation: string,
  visitorData: string | null | undefined,
  filter: SearchFilter,
): Promise<YtmSearchResult> {
  return invoke<YtmSearchResult>("search_ytm_more", {
    continuation,
    visitorData: visitorData ?? null,
    filter,
  });
}

export async function resolveAudioStream(
  videoId: string,
  quality: "128" | "256" = "256",
  forceYtDlp = false,
  bypassCache = false,
): Promise<ResolvedStream> {
  return invoke<ResolvedStream>("resolve_audio_stream", {
    videoId,
    quality,
    forceYtDlp,
    bypassCache,
  });
}

export async function getYtmRadioMix(videoId: string): Promise<YtmTrackDto[]> {
  return invoke<YtmTrackDto[]>("get_ytm_radio_mix", { videoId });
}

export async function getLyrics(
  videoId: string,
  title: string,
  artist: string,
  durationSec?: number,
): Promise<YtmLyricsResult> {
  return invoke<YtmLyricsResult>("get_lyrics", {
    videoId,
    title,
    artist,
    durationSec,
  });
}

export async function getYtmTrackInfo(
  videoId: string,
  titleHint?: string,
  artistHint?: string,
  albumHint?: string,
): Promise<YtmTrackInfo> {
  return invoke<YtmTrackInfo>("get_ytm_track_info", {
    videoId,
    titleHint,
    artistHint,
    albumHint,
  });
}

export async function getYtmArtistPage(browseId: string): Promise<YtmArtistPageDto> {
  return invoke<YtmArtistPageDto>("get_ytm_artist_page", { browseId });
}

export async function setYtmArtistSubscription(
  channelId: string,
  subscribed: boolean,
  browseId?: string,
): Promise<void> {
  return invoke<void>("set_ytm_artist_subscription", {
    channelId,
    browseId: browseId ?? null,
    subscribed,
  });
}

export async function getYtmArtistSongs(
  browseId: string,
  params: string | null | undefined,
  artistName: string,
  artistBrowseId: string,
): Promise<YtmArtistTrackDto[]> {
  return invoke<YtmArtistTrackDto[]>("get_ytm_artist_songs", {
    browseId,
    params: params ?? null,
    artistName,
    artistBrowseId,
  });
}

export async function getYtmArtistCollection(
  browseId: string,
  params?: string | null,
  defaultCategory?: string,
): Promise<YtmArtistCardDto[]> {
  return invoke<YtmArtistCardDto[]>("get_ytm_artist_collection", {
    browseId,
    params: params ?? null,
    defaultCategory: defaultCategory ?? null,
  });
}
