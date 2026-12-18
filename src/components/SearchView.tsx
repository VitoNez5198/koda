import { useEffect, useRef, useState } from "react";
import playIcon from "../assets/icons/play.svg";
import { CoverPlaceholder } from "./CoverPlaceholder";
import { PlaylistItem, Track, formatTime, isTrackLiked } from "../data/mockLibrary";
import {
  SearchFilter,
  YtmCardDto,
  YtmSearchResult,
  dtoToPlaylistItem,
  dtoToTrack,
} from "../services/ytmusic";

interface SearchViewProps {
  query: string;
  filter: SearchFilter;
  onFilterChange: (filter: SearchFilter) => void;
  results: YtmSearchResult | null;
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  error: string | null;
  currentTrackId: string;
  likedSet: Set<string>;
  activeMenuTrackId: string | null;
  activeMenuBrowseId?: string | null;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onOpenBrowseItem: (item: PlaylistItem) => void;
  onPlayBrowseItem: (item: PlaylistItem) => void;
  onToggleLike: (track: Track) => void;
  onOpenTrackMenu: (event: React.MouseEvent, track: Track) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

const SEARCH_FILTERS: { id: SearchFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "songs", label: "Canciones" },
  { id: "albums", label: "Álbumes" },
  { id: "playlists", label: "Playlists" },
  { id: "artists", label: "Artistas" },
  { id: "videos", label: "Videos YT" },
];

function cleanTopSubtitle(subtitle: string, kind: string): string {
  const lowerSub = subtitle.trim().toLowerCase();
  const lowerKind = kind.trim().toLowerCase();
  if (!lowerKind || lowerKind === "resultado") return subtitle;
  if (lowerSub.startsWith(lowerKind)) {
    return subtitle;
  }
  return `${kind} · ${subtitle}`;
}

export function SearchView({
  query,
  filter,
  onFilterChange,
  results,
  loading,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  error,
  currentTrackId,
  likedSet,
  activeMenuTrackId,
  activeMenuBrowseId = null,
  onPlayTrack,
  onOpenBrowseItem,
  onPlayBrowseItem,
  onToggleLike,
  onOpenTrackMenu,
  onOpenCardMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: SearchViewProps) {
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const markThumbFailed = (key: string) =>
    setFailedThumbs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || filter === "all" || loading || loadingMore || !hasMore || !onLoadMore) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMore();
        }
      },
      { rootMargin: "320px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [filter, loading, loadingMore, hasMore, onLoadMore, results]);

  const songs = (results?.songs ?? []).map(dtoToTrack);
  const videos = (results?.videos ?? []).map(dtoToTrack);
  const albums = (results?.albums ?? []).map(dtoToPlaylistItem);
  const playlists = (results?.playlists ?? []).map(dtoToPlaylistItem);
  const artists = results?.artists ?? [];
  const top = results?.topResult ?? null;
  const topSubTracks = (top?.subTracks ?? []).map(dtoToTrack);
  const featuredTracks = (topSubTracks.length > 0 ? topSubTracks : songs).slice(0, 3);
  const featuredIds = new Set(featuredTracks.map((t) => t.videoId || t.id));
  const filteredSongs = songs.filter((t) => !featuredIds.has(t.videoId || t.id));
  const displaySongs = (filteredSongs.length > 0 ? filteredSongs : songs).slice(0, 5);

  const rawMore = results?.moreResults ?? [];
  const fallbackCards: { kind: "card"; card: PlaylistItem; track?: undefined }[] = [
    ...albums,
    ...playlists,
    ...artists.map(dtoToPlaylistItem),
  ]
    .filter((c) => !top?.browseId || c.browseId !== top.browseId)
    .slice(0, 12)
    .map((card) => ({ kind: "card" as const, card }));

  const moreItems: (
    | { kind: "card"; card: PlaylistItem; track?: undefined }
    | { kind: "track"; track: Track; card?: undefined }
  )[] =
    rawMore.length > 0
      ? rawMore
          .map((item) => {
            if (item.kind === "card" && item.card) {
              return { kind: "card" as const, card: dtoToPlaylistItem(item.card) };
            }
            if (item.kind === "track" && item.track) {
              return { kind: "track" as const, track: dtoToTrack(item.track) };
            }
            return null;
          })
          .filter(
            (
              x,
            ): x is
              | { kind: "card"; card: PlaylistItem }
              | { kind: "track"; track: Track } => Boolean(x),
          )
      : fallbackCards;

  const topAsBrowseItem: PlaylistItem | null =
    top?.browseId && top.kind !== "Canción"
      ? {
          id: top.browseId,
          browseId: top.browseId,
          title: top.title,
          subtitle: top.subtitle,
          category:
            top.kind === "Álbum"
              ? "album"
              : top.kind === "Artista"
                ? "artist"
                : "playlist",
          coverGradient: "linear-gradient(135deg, #2b1e4a 0%, #ff4c84 100%)",
          thumbnailUrl: top.thumbnailUrl ?? undefined,
          trackIds: [],
        }
      : null;

  const handlePlayTop = () => {
    if (topAsBrowseItem) {
      onPlayBrowseItem(topAsBrowseItem);
      return;
    }
    if (top?.videoId) {
      const parts = top.subtitle
        .split(/[•·]/)
        .map((p) => p.trim())
        .filter(Boolean);
      let durationSec = 0;
      const artistParts: string[] = [];
      for (const part of parts) {
        const durMatch = part.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
        if (durMatch) {
          const a = Number(durMatch[1]);
          const b = Number(durMatch[2]);
          const c = durMatch[3] ? Number(durMatch[3]) : null;
          durationSec = c !== null ? a * 3600 + b * 60 + c : a * 60 + b;
          continue;
        }
        const lower = part.toLowerCase();
        if (
          /^(canción|song|video|episodio|álbum|album|sencillo|single|ep)$/i.test(lower) ||
          /(vistas|views|reproducciones|plays)/i.test(lower)
        ) {
          continue;
        }
        artistParts.push(part);
      }

      const artist = artistParts.length > 0 ? artistParts.join(" · ") : top.subtitle;
      const topTrack: Track = {
        id: top.videoId,
        videoId: top.videoId,
        title: top.title,
        artist,
        album: "",
        durationSec,
        coverGradient: "linear-gradient(135deg, #2b1e4a 0%, #ff4c84 100%)",
        thumbnailUrl: top.thumbnailUrl ?? undefined,
        playlistName: "Búsqueda",
        lyrics: [{ timeSec: 0, text: `${top.title} — ${artist}` }],
      };
      onPlayTrack(topTrack, [topTrack], 0);
      return;
    }
    if (songs[0]) {
      onPlayTrack(songs[0], [songs[0]], 0);
    }
  };

  const renderTrackList = (items: Track[]) => (
    <div className="search-songs-card">
      {items.map((track) => {
        const isActive = track.id === currentTrackId;
        const isMenuOpen = track.id === activeMenuTrackId;
        const thumbKey = `s-tr:${track.id}:${track.thumbnailUrl ?? ""}`;
        const showImg = Boolean(track.thumbnailUrl && !failedThumbs[thumbKey]);
        return (
          <div
            key={track.id}
            role="button"
            tabIndex={0}
            className={`track-row ${isActive ? "track-row--active" : ""} ${
              isMenuOpen ? "track-row--menu-open" : ""
            }`}
            onClick={() => onPlayTrack(track, [track], 0)}
            onMouseDown={() => onPrefetchTrack?.(track)}
            onMouseEnter={() => onPrefetchTrack?.(track)}
            onMouseLeave={() => onCancelPrefetch?.()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onPlayTrack(track, [track], 0);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenTrackMenu(e, track);
            }}
          >
            <div className="track-row__left">
              <div
                className="track-row__thumb"
                style={{ background: track.coverGradient }}
              >
                {showImg ? (
                  <img
                    src={track.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                    onError={() => markThumbFailed(thumbKey)}
                  />
                ) : (
                  <CoverPlaceholder size="sm" />
                )}
              </div>
              <div className="track-row__info">
                <span className="track-row__title">{track.title}</span>
                <span className="track-row__artist">
                  {track.album ? `${track.artist} · ${track.album}` : track.artist}
                </span>
              </div>
            </div>

            <div className="track-row__actions">
              <span className="track-row__wave" aria-hidden="true">
                <span className="material-symbol material-symbol--filled" style={{ fontSize: 16 }}>
                  play_arrow
                </span>
                <span className="material-symbol" style={{ fontSize: 16 }}>
                  graphic_eq
                </span>
              </span>
              {(() => {
                const liked = isTrackLiked(likedSet, track);
                return (
                  <button
                    type="button"
                    className={`track-like-btn ${liked ? "track-like-btn--active" : ""}`}
                    aria-label={liked ? `Quitar ${track.title} de Me gusta` : `Guardar ${track.title} en Me gusta`}
                    title={liked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLike(track);
                    }}
                  >
                    <span
                      className={`material-symbol ${liked ? "material-symbol--filled" : ""}`}
                      style={{ fontSize: 17 }}
                    >
                      favorite
                    </span>
                  </button>
                );
              })()}
              {track.durationSec > 0 && (
                <span className="track-row__duration">
                  {formatTime(track.durationSec)}
                </span>
              )}
              <button
                type="button"
                className="track-more-btn"
                aria-label={`Opciones para ${track.title}`}
                title="Más opciones"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenTrackMenu(e, track);
                }}
              >
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  more_horiz
                </span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderCardGrid = (cards: PlaylistItem[], title: string) => (
    <section aria-label={title}>
      <div className="section-header">
        <h2 className="section-title">{title}</h2>
      </div>
      <div className="mixes-grid">
        {cards.map((card) => {
          const thumbKey = `s-cd:${card.id}:${card.thumbnailUrl ?? ""}`;
          const showImg = Boolean(card.thumbnailUrl && !failedThumbs[thumbKey]);
          const isMenuOpen =
            Boolean(activeMenuBrowseId) &&
            (card.browseId || card.id) === activeMenuBrowseId;
          return (
            <button
              key={card.id}
              type="button"
              className={`mix-card ${isMenuOpen ? "mix-card--menu-open" : ""}`}
              onClick={() => onOpenBrowseItem(card)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenCardMenu?.(e, card);
              }}
            >
              <div className="mix-card__cover" style={{ background: card.coverGradient }}>
                {showImg ? (
                  <img
                    src={card.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                    onError={() => markThumbFailed(thumbKey)}
                  />
                ) : (
                  <CoverPlaceholder size="md" />
                )}
              </div>
              <div>
                <h3 className="mix-card__title">{card.title}</h3>
                <span className="mix-card__sub">{card.subtitle}</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );

  const renderArtistsGrid = (artistList: YtmCardDto[]) => (
    <section aria-label="Artistas">
      <div className="section-header">
        <h2 className="section-title">Artistas</h2>
      </div>
      <div className="mixes-grid">
        {artistList.map((artist) => {
          const browseItem = dtoToPlaylistItem(artist);
          const thumbKey = `s-ar:${artist.id}:${artist.thumbnailUrl ?? ""}`;
          const showImg = Boolean(artist.thumbnailUrl && !failedThumbs[thumbKey]);
          const isMenuOpen =
            Boolean(activeMenuBrowseId) &&
            (browseItem.browseId || browseItem.id) === activeMenuBrowseId;
          return (
            <button
              key={artist.id}
              type="button"
              className={`mix-card ${isMenuOpen ? "mix-card--menu-open" : ""}`}
              onClick={() => onOpenBrowseItem(browseItem)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenCardMenu?.(e, browseItem);
              }}
            >
              <div
                className="mix-card__cover mix-card__cover--round"
                style={{
                  background: "linear-gradient(135deg, #2b1e4a 0%, #7a5afd 100%)",
                }}
              >
                {showImg ? (
                  <img
                    src={artist.thumbnailUrl ?? undefined}
                    alt=""
                    className="cover-img cover-img--round"
                    referrerPolicy="no-referrer"
                    onError={() => markThumbFailed(thumbKey)}
                  />
                ) : (
                  <CoverPlaceholder size="md" round />
                )}
              </div>
              <div>
                <h3 className="mix-card__title">{artist.title}</h3>
                <span className="mix-card__sub">{artist.subtitle}</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );

  const hasAny =
    Boolean(top) ||
    songs.length > 0 ||
    albums.length > 0 ||
    playlists.length > 0 ||
    artists.length > 0 ||
    videos.length > 0;

  const topThumbKey = top ? `top:${top.title}:${top.thumbnailUrl ?? ""}` : "";
  const showTopImg = Boolean(top?.thumbnailUrl && !failedThumbs[topThumbKey]);

  return (
    <main className="glass-pane center-pane scroller">
      <div className="search-filter-bar" role="tablist" aria-label="Filtros de búsqueda">
        {SEARCH_FILTERS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={filter === opt.id}
            className={`search-chip ${filter === opt.id ? "search-chip--active" : ""}`}
            onClick={() => onFilterChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="empty-state-card">
          <span className="material-symbol spin-icon" style={{ fontSize: 26 }}>
            progress_activity
          </span>
          <p>Buscando &ldquo;{query}&rdquo; en YouTube Music…</p>
        </div>
      )}

      {!loading && error && (
        <div className="empty-state-card">
          <span className="material-symbol" style={{ fontSize: 26 }}>
            wifi_off
          </span>
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && !hasAny && (
        <div className="empty-state-card">
          <span className="material-symbol" style={{ fontSize: 28 }}>
            search_off
          </span>
          <p>No encontramos resultados para &ldquo;{query}&rdquo;.</p>
        </div>
      )}

      {!loading && !error && hasAny && filter === "all" && (
        <>
          {top && (
            <section aria-label="Resultado principal">
              <h1 className="section-title" style={{ marginBottom: 10 }}>
                Resultado principal
              </h1>

              <div className="ytm-top-hero">
                <div className="ytm-top-hero__main">
                  <div
                    role={topAsBrowseItem ? "button" : undefined}
                    tabIndex={topAsBrowseItem ? 0 : undefined}
                    className={`ytm-top-hero__head ${
                      topAsBrowseItem ? "ytm-top-hero__head--clickable" : ""
                    }`}
                    onClick={() => {
                      if (topAsBrowseItem) onOpenBrowseItem(topAsBrowseItem);
                    }}
                    onContextMenu={(e) => {
                      if (!topAsBrowseItem) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onOpenCardMenu?.(e, topAsBrowseItem);
                    }}
                    onKeyDown={(e) => {
                      if (topAsBrowseItem && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        onOpenBrowseItem(topAsBrowseItem);
                      }
                    }}
                  >
                    <div
                      className={`top-result-avatar ${
                        top.kind === "Artista" ? "top-result-avatar--round" : ""
                      }`}
                    >
                      {showTopImg ? (
                        <img
                          src={top.thumbnailUrl ?? undefined}
                          alt=""
                          className="cover-img"
                          referrerPolicy="no-referrer"
                          onError={() => markThumbFailed(topThumbKey)}
                        />
                      ) : (
                        <CoverPlaceholder size="lg" round={top.kind === "Artista"} />
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                      <h2 className="top-result-title">{top.title}</h2>
                      <div className="top-result-sub">
                        {cleanTopSubtitle(top.subtitle, top.kind)}
                      </div>
                    </div>
                  </div>

                  <div className="ytm-top-hero__actions">
                    <button type="button" className="primary-cta" onClick={handlePlayTop}>
                      <img src={playIcon} width={15} height={15} alt="" />
                      <span>Reproducir</span>
                    </button>

                    {topAsBrowseItem && (
                      <button
                        type="button"
                        className="secondary-pill-btn"
                        onClick={() => onOpenBrowseItem(topAsBrowseItem)}
                      >
                        Abrir
                      </button>
                    )}
                  </div>
                </div>

                {featuredTracks.length > 0 && (
                  <div className="ytm-top-hero__tracks" aria-label="Pistas destacadas">
                    {featuredTracks.map((track) => {
                      const isActive = track.id === currentTrackId;
                      const isMenuOpen = track.id === activeMenuTrackId;
                      const subKey = `top-sub:${track.id}:${track.thumbnailUrl ?? ""}`;
                      const showImg = Boolean(track.thumbnailUrl && !failedThumbs[subKey]);
                      return (
                        <div
                          key={track.id}
                          role="button"
                          tabIndex={0}
                          className={`ytm-top-subrow ${
                            isActive ? "track-row--active" : ""
                          } ${isMenuOpen ? "track-row--menu-open" : ""}`}
                          onClick={() => onPlayTrack(track, [track], 0)}
                          onMouseDown={() => onPrefetchTrack?.(track)}
                          onMouseEnter={() => onPrefetchTrack?.(track)}
                          onMouseLeave={() => onCancelPrefetch?.()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onPlayTrack(track, [track], 0);
                            }
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onOpenTrackMenu(e, track);
                          }}
                        >
                          <div
                            className="shelf-track-row__cover"
                            style={{ background: track.coverGradient }}
                          >
                            {showImg ? (
                              <img
                                src={track.thumbnailUrl}
                                alt=""
                                className="cover-img"
                                referrerPolicy="no-referrer"
                                onError={() => markThumbFailed(subKey)}
                              />
                            ) : (
                              <CoverPlaceholder size="sm" />
                            )}
                            <span className="shelf-track-row__play" aria-hidden="true">
                              <span
                                className="material-symbol material-symbol--filled"
                                style={{ fontSize: 18 }}
                              >
                                play_arrow
                              </span>
                            </span>
                          </div>

                          <div className="shelf-track-row__info">
                            <span className="shelf-track-row__title">{track.title}</span>
                            <span className="shelf-track-row__sub">
                              {track.durationSec > 0
                                ? `Canción · ${track.artist} · ${formatTime(track.durationSec)}`
                                : `Canción · ${track.artist}`}
                            </span>
                          </div>

                          <button
                            type="button"
                            className="track-more-btn"
                            aria-label={`Opciones para ${track.title}`}
                            title="Más opciones"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenTrackMenu(e, track);
                            }}
                          >
                            <span className="material-symbol" style={{ fontSize: 18 }}>
                              more_horiz
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {displaySongs.length > 0 && (
            <section aria-label="Canciones">
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h2 className="section-title">Canciones</h2>
                <button
                  type="button"
                  className="shelf-more-btn"
                  onClick={() => onFilterChange("songs")}
                >
                  Ver todas
                </button>
              </div>
              {renderTrackList(displaySongs)}
            </section>
          )}

          {moreItems.length > 0 && (
            <section aria-label="Más resultados">
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h2 className="section-title">Más resultados</h2>
              </div>

              <div className="ytm-more-list">
                {moreItems.map((entry, idx) => {
                  if (entry.kind === "card") {
                    const card = entry.card;
                    const isRound = card.category === "artist";
                    const thumbKey = `more-c:${card.id}:${card.thumbnailUrl ?? ""}`;
                    const showImg = Boolean(card.thumbnailUrl && !failedThumbs[thumbKey]);
                    const isMenuOpen =
                      Boolean(activeMenuBrowseId) &&
                      (card.browseId || card.id) === activeMenuBrowseId;
                    return (
                      <button
                        key={`more-c-${card.id}-${idx}`}
                        type="button"
                        className={`ytm-more-row ${isMenuOpen ? "track-row--menu-open" : ""}`}
                        onClick={() => onOpenBrowseItem(card)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenCardMenu?.(e, card);
                        }}
                      >
                        <div
                          className={`ytm-more-row__cover ${
                            isRound ? "ytm-more-row__cover--round" : ""
                          }`}
                          style={{ background: card.coverGradient }}
                        >
                          {showImg ? (
                            <img
                              src={card.thumbnailUrl}
                              alt=""
                              className={`cover-img ${isRound ? "cover-img--round" : ""}`}
                              referrerPolicy="no-referrer"
                              onError={() => markThumbFailed(thumbKey)}
                            />
                          ) : (
                            <CoverPlaceholder size="sm" round={isRound} />
                          )}
                        </div>

                        <div className="ytm-more-row__meta">
                          <span className="ytm-more-row__title">{card.title}</span>
                          <span className="ytm-more-row__sub">{card.subtitle}</span>
                        </div>

                        <span className="ytm-more-row__trail" aria-hidden="true">
                          <span className="material-symbol" style={{ fontSize: 18 }}>
                            chevron_right
                          </span>
                        </span>
                      </button>
                    );
                  }

                  const track = entry.track;
                  const isActive = track.id === currentTrackId;
                  const isMenuOpen = track.id === activeMenuTrackId;
                  const thumbKey = `more-t:${track.id}:${track.thumbnailUrl ?? ""}`;
                  const showImg = Boolean(track.thumbnailUrl && !failedThumbs[thumbKey]);

                  return (
                    <div
                      key={`more-t-${track.id}-${idx}`}
                      role="button"
                      tabIndex={0}
                      className={`ytm-more-row ${
                        isActive ? "track-row--active" : ""
                      } ${isMenuOpen ? "track-row--menu-open" : ""}`}
                      onClick={() => onPlayTrack(track, [track], 0)}
                      onMouseDown={() => onPrefetchTrack?.(track)}
                      onMouseEnter={() => onPrefetchTrack?.(track)}
                      onMouseLeave={() => onCancelPrefetch?.()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onPlayTrack(track, [track], 0);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenTrackMenu(e, track);
                      }}
                    >
                      <div
                        className="ytm-more-row__cover"
                        style={{ background: track.coverGradient }}
                      >
                        {showImg ? (
                          <img
                            src={track.thumbnailUrl}
                            alt=""
                            className="cover-img"
                            referrerPolicy="no-referrer"
                            onError={() => markThumbFailed(thumbKey)}
                          />
                        ) : (
                          <CoverPlaceholder size="sm" />
                        )}
                      </div>

                      <div className="ytm-more-row__meta">
                        <span className="ytm-more-row__title">{track.title}</span>
                        <span className="ytm-more-row__sub">
                          {track.album
                            ? `${track.artist} · ${track.album}`
                            : track.artist}
                          {track.durationSec > 0
                            ? ` · ${formatTime(track.durationSec)}`
                            : ""}
                        </span>
                      </div>

                      <button
                        type="button"
                        className="track-more-btn"
                        aria-label={`Opciones para ${track.title}`}
                        title="Más opciones"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTrackMenu(e, track);
                        }}
                      >
                        <span className="material-symbol" style={{ fontSize: 18 }}>
                          more_horiz
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {!loading && !error && hasAny && filter === "songs" && (
        songs.length > 0 ? (
          <section aria-label="Canciones">
            <h1 className="section-title" style={{ marginBottom: 12 }}>
              Canciones
            </h1>
            {renderTrackList(songs)}
          </section>
        ) : (
          <div className="empty-state-card">
            <span className="material-symbol" style={{ fontSize: 26 }}>
              music_off
            </span>
            <p>No encontramos canciones para &ldquo;{query}&rdquo;.</p>
          </div>
        )
      )}

      {!loading && !error && hasAny && filter === "videos" && (
        videos.length > 0 ? (
          <section aria-label="Videos de YouTube">
            <h1 className="section-title" style={{ marginBottom: 12 }}>
              Videos YT
            </h1>
            {renderTrackList(videos)}
          </section>
        ) : (
          <div className="empty-state-card">
            <span className="material-symbol" style={{ fontSize: 26 }}>
              smart_display
            </span>
            <p>No encontramos videos para &ldquo;{query}&rdquo;.</p>
          </div>
        )
      )}

      {!loading && !error && hasAny && filter === "albums" && (
        albums.length > 0 ? (
          renderCardGrid(albums, "Álbumes y EPs")
        ) : (
          <div className="empty-state-card">
            <span className="material-symbol" style={{ fontSize: 26 }}>
              album
            </span>
            <p>No encontramos álbumes para &ldquo;{query}&rdquo;.</p>
          </div>
        )
      )}

      {!loading && !error && hasAny && filter === "playlists" && (
        playlists.length > 0 ? (
          renderCardGrid(playlists, "Playlists")
        ) : (
          <div className="empty-state-card">
            <span className="material-symbol" style={{ fontSize: 26 }}>
              queue_music
            </span>
            <p>No encontramos playlists para &ldquo;{query}&rdquo;.</p>
          </div>
        )
      )}

      {!loading && !error && hasAny && filter === "artists" && (
        artists.length > 0 ? (
          renderArtistsGrid(artists)
        ) : (
          <div className="empty-state-card">
            <span className="material-symbol" style={{ fontSize: 26 }}>
              person_search
            </span>
            <p>No encontramos artistas para &ldquo;{query}&rdquo;.</p>
          </div>
        )
      )}

      {!loading && !error && hasAny && filter !== "all" && (hasMore || loadingMore) && (
        <div className="search-load-more-wrap">
          <div ref={loadMoreSentinelRef} style={{ height: 1, width: "100%" }} />
          {loadingMore ? (
            <div className="artist-loading-row">
              <span className="material-symbol spin-icon" style={{ fontSize: 18 }}>
                progress_activity
              </span>
              <span>Cargando más resultados…</span>
            </div>
          ) : (
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => onLoadMore?.()}
            >
              Cargar más
            </button>
          )}
        </div>
      )}
    </main>
  );
}
