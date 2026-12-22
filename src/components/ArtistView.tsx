import { useEffect, useMemo, useRef, useState } from "react";
import { CoverPlaceholder } from "./CoverPlaceholder";
import { PlaylistItem, Track, formatTime, isTrackLiked } from "../data/mockLibrary";
import {
  YtmArtistCardDto,
  YtmArtistPageDto,
  YtmArtistShelfDto,
  YtmArtistTrackDto,
  artistCardToPlaylistItem,
  dtoToTrack,
  getYtmArtistCollection,
  getYtmArtistSongs,
} from "../services/ytmusic";

type SongSort = "popularity" | "az" | "duration";
type ReleaseSort = "newest" | "oldest" | "az";

interface ArtistViewProps {
  artistPage: YtmArtistPageDto | null;
  fallbackName: string;
  fallbackThumbnail?: string;
  loading: boolean;
  error: string | null;
  connected?: boolean;
  subscribing?: boolean;
  currentTrackId: string;
  likedSet: Set<string>;
  activeMenuTrackId: string | null;
  activeMenuBrowseId?: string | null;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onShuffleArtist: (tracks: Track[]) => void;
  onStartArtistMix: (seedTrack: Track) => void;
  onOpenBrowseItem: (item: PlaylistItem) => void;
  onToggleLike: (track: Track) => void;
  onToggleSubscribe?: (artist: YtmArtistPageDto) => void;
  onOpenTrackMenu: (event: React.MouseEvent, track: Track) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

function normalizeSongKey(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function mergeArtistSongs(
  initial: YtmArtistTrackDto[],
  fetched: YtmArtistTrackDto[],
): YtmArtistTrackDto[] {
  const initialByVid = new Map<string, YtmArtistTrackDto>();
  for (const item of initial) {
    initialByVid.set(item.track.videoId || item.track.id, item);
  }

  const fetchedByVid = new Map<string, YtmArtistTrackDto>();
  const fetchedByTitle = new Map<string, YtmArtistTrackDto>();
  for (const item of fetched) {
    const vid = item.track.videoId || item.track.id;
    if (vid && !fetchedByVid.has(vid)) {
      fetchedByVid.set(vid, item);
    }
    const titleKey = normalizeSongKey(item.track.title);
    if (titleKey) {
      const existing = fetchedByTitle.get(titleKey);
      if (!existing || (existing.track.durationSec <= 0 && item.track.durationSec > 0)) {
        fetchedByTitle.set(titleKey, item);
      }
    }
  }

  const seen = new Set<string>();
  const merged: YtmArtistTrackDto[] = [];

  for (const item of initial) {
    const key = item.track.videoId || item.track.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const match =
      fetchedByVid.get(key) ?? fetchedByTitle.get(normalizeSongKey(item.track.title));
    if (match) {
      const matchVid = match.track.videoId || match.track.id;
      if (matchVid) {
        seen.add(matchVid);
      }
      merged.push({
        ...item,
        track: {
          ...item.track,
          durationSec:
            item.track.durationSec > 0 ? item.track.durationSec : match.track.durationSec,
          album: item.track.album || match.track.album,
          albumBrowseId: item.track.albumBrowseId ?? match.track.albumBrowseId,
        },
      });
    } else {
      merged.push(item);
    }
  }

  for (const item of fetched) {
    const key = item.track.videoId || item.track.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const seed = initialByVid.get(key);
    if (seed && !item.playCountText && seed.playCountText) {
      merged.push({
        ...item,
        playCountText: seed.playCountText,
        playCountScore: seed.playCountScore,
      });
    } else {
      merged.push(item);
    }
  }

  return merged;
}

function sortArtistSongs(
  items: YtmArtistTrackDto[],
  sortBy: SongSort,
): YtmArtistTrackDto[] {
  const indexed = items.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    if (sortBy === "az") {
      return a.item.track.title.localeCompare(b.item.track.title, "es", {
        sensitivity: "base",
      });
    }
    if (sortBy === "duration") {
      const diff = b.item.track.durationSec - a.item.track.durationSec;
      return diff !== 0 ? diff : a.idx - b.idx;
    }
    const popDiff = b.item.playCountScore - a.item.playCountScore;
    return popDiff !== 0 ? popDiff : a.idx - b.idx;
  });
  return indexed.map((entry) => entry.item);
}

function sortArtistCards(
  items: YtmArtistCardDto[],
  sortBy: ReleaseSort,
): YtmArtistCardDto[] {
  const indexed = items.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    if (sortBy === "az") {
      return a.item.title.localeCompare(b.item.title, "es", {
        sensitivity: "base",
      });
    }
    const yearA = a.item.year ?? (sortBy === "newest" ? -1 : 9999);
    const yearB = b.item.year ?? (sortBy === "newest" ? -1 : 9999);
    if (yearA !== yearB) {
      return sortBy === "newest" ? yearB - yearA : yearA - yearB;
    }
    return a.idx - b.idx;
  });
  return indexed.map((entry) => entry.item);
}

function ArtistShelfRow({
  shelf,
  items,
  sortValue,
  activeMenuBrowseId = null,
  failedThumbs,
  onMarkThumbFailed,
  onChangeSort,
  onExpandShelf,
  onOpenBrowseItem,
  onOpenCardMenu,
}: {
  shelf: YtmArtistShelfDto;
  items: YtmArtistCardDto[];
  sortValue: ReleaseSort;
  activeMenuBrowseId?: string | null;
  failedThumbs: Record<string, boolean>;
  onMarkThumbFailed: (key: string) => void;
  onChangeSort: (sort: ReleaseSort) => void;
  onExpandShelf: () => void;
  onOpenBrowseItem: (item: PlaylistItem) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const isReleaseShelf = shelf.kind === "albums" || shelf.kind === "singles";
  const isArtistCarousel = shelf.kind === "artists";

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const updateBounds = () => {
      setCanLeft(el.scrollLeft > 4);
      setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };

    updateBounds();
    el.addEventListener("scroll", updateBounds, { passive: true });
    const ro = new ResizeObserver(updateBounds);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateBounds);
      ro.disconnect();
    };
  }, [items.length, sortValue]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(320, Math.floor(el.clientWidth * 0.78)),
      behavior: "smooth",
    });
  };

  return (
    <section className="artist-shelf" aria-label={shelf.title}>
      <div className="section-header">
        <div className="artist-shelf__title-wrap">
          <h2 className="section-title">{shelf.title}</h2>
          {isReleaseShelf && (
            <div className="artist-sort-pills" role="group" aria-label={`Ordenar ${shelf.title}`}>
              {(
                [
                  { id: "newest", label: "Más recientes" },
                  { id: "oldest", label: "Más antiguos" },
                  { id: "az", label: "A–Z" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`artist-sort-pill ${
                    sortValue === opt.id ? "artist-sort-pill--active" : ""
                  }`}
                  onClick={() => onChangeSort(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="shelf-actions">
          {(shelf.moreBrowseId || items.length > 4) && (
            <button
              type="button"
              className="shelf-more-btn"
              onClick={onExpandShelf}
            >
              Más
            </button>
          )}
          <button
            type="button"
            className="shelf-nav-btn"
            aria-label={`Desplazar ${shelf.title} a la izquierda`}
            disabled={!canLeft}
            onClick={() => scrollByPage(-1)}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              chevron_left
            </span>
          </button>
          <button
            type="button"
            className="shelf-nav-btn"
            aria-label={`Desplazar ${shelf.title} a la derecha`}
            disabled={!canRight}
            onClick={() => scrollByPage(1)}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              chevron_right
            </span>
          </button>
        </div>
      </div>

      <div ref={scrollerRef} className="shelf-cards-carousel">
        {items.map((card, idx) => {
          const browseItem = artistCardToPlaylistItem(card);
          const isRound = isArtistCarousel || card.category === "artist";
          const thumbKey = `artist-c:${card.browseId}:${idx}:${card.thumbnailUrl ?? ""}`;
          const showImg = Boolean(card.thumbnailUrl && !failedThumbs[thumbKey]);
          const isMenuOpen =
            Boolean(activeMenuBrowseId) &&
            (browseItem.browseId || browseItem.id) === activeMenuBrowseId;

          return (
            <button
              key={`${card.browseId}-${idx}`}
              type="button"
              className={`shelf-card ${isMenuOpen ? "shelf-card--menu-open" : ""}`}
              onClick={() => onOpenBrowseItem(browseItem)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenCardMenu?.(e, browseItem);
              }}
            >
              <div
                className={`shelf-card__cover ${isRound ? "shelf-card__cover--round" : ""}`}
                style={{ background: browseItem.coverGradient }}
              >
                {showImg ? (
                  <img
                    src={card.thumbnailUrl!}
                    alt=""
                    className={`cover-img ${isRound ? "cover-img--round" : ""}`}
                    referrerPolicy="no-referrer"
                    onError={() => onMarkThumbFailed(thumbKey)}
                  />
                ) : (
                  <CoverPlaceholder size="md" round={isRound} />
                )}
              </div>
              <div className={`shelf-card__meta ${isRound ? "shelf-card__meta--center" : ""}`}>
                <h3 className="mix-card__title">{card.title}</h3>
                <span className="mix-card__sub">{card.subtitle}</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function ArtistView({
  artistPage,
  fallbackName,
  fallbackThumbnail,
  loading,
  error,
  subscribing = false,
  currentTrackId,
  likedSet,
  activeMenuTrackId,
  activeMenuBrowseId = null,
  onPlayTrack,
  onShuffleArtist,
  onStartArtistMix,
  onOpenBrowseItem,
  onToggleLike,
  onToggleSubscribe,
  onOpenTrackMenu,
  onOpenCardMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: ArtistViewProps) {
  const [bioExpanded, setBioExpanded] = useState(false);
  const [songSort, setSongSort] = useState<SongSort>("popularity");
  const [allSongs, setAllSongs] = useState<YtmArtistTrackDto[] | null>(null);
  const [songsExpanded, setSongsExpanded] = useState(false);
  const [shelfSorts, setShelfSorts] = useState<Record<string, ReleaseSort>>({});
  const [expandedShelf, setExpandedShelf] = useState<{
    shelf: YtmArtistShelfDto;
    items: YtmArtistCardDto[];
    loading: boolean;
  } | null>(null);
  const [expandedVisibleCount, setExpandedVisibleCount] = useState(24);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const songsFetchPromiseRef = useRef<Promise<YtmArtistTrackDto[]> | null>(null);
  const gridSentinelRef = useRef<HTMLDivElement | null>(null);

  const artistId = artistPage?.browseId ?? fallbackName;

  useEffect(() => {
    setBioExpanded(false);
    setSongSort("popularity");
    setAllSongs(null);
    setSongsExpanded(false);
    setShelfSorts({});
    setExpandedShelf(null);
    setExpandedVisibleCount(24);
    songsFetchPromiseRef.current = null;
  }, [artistId]);

  useEffect(() => {
    if (!artistPage?.songsBrowseId) {
      songsFetchPromiseRef.current = null;
      return;
    }

    let cancelled = false;
    const initial = artistPage.topSongs;
    const fetchPromise = getYtmArtistSongs(
      artistPage.songsBrowseId,
      artistPage.songsParams,
      artistPage.name,
      artistPage.browseId,
    )
      .then((fetched) => {
        const merged = mergeArtistSongs(initial, fetched);
        if (!cancelled) {
          setAllSongs(merged);
        }
        return merged;
      })
      .catch(() => initial);

    songsFetchPromiseRef.current = fetchPromise;
    return () => {
      cancelled = true;
    };
  }, [artistPage]);

  const markThumbFailed = (key: string) =>
    setFailedThumbs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  const rawSongs = useMemo(
    () => allSongs ?? artistPage?.topSongs ?? [],
    [allSongs, artistPage?.topSongs],
  );

  const sortedSongs = useMemo(
    () => sortArtistSongs(rawSongs, songSort),
    [rawSongs, songSort],
  );

  const visibleSongs = useMemo(
    () => sortedSongs.slice(0, songsExpanded ? 10 : 5),
    [sortedSongs, songsExpanded],
  );

  const sortedPlayableTracks = useMemo(
    () => sortedSongs.map((entry) => dtoToTrack(entry.track)),
    [sortedSongs],
  );

  const resolveFullSortedTracks = async (): Promise<Track[]> => {
    if (allSongs && allSongs.length > 0) {
      return sortArtistSongs(allSongs, songSort).map((entry) =>
        dtoToTrack(entry.track),
      );
    }
    if (songsFetchPromiseRef.current) {
      try {
        const fetched = await songsFetchPromiseRef.current;
        if (fetched.length > 0) {
          return sortArtistSongs(fetched, songSort).map((entry) =>
            dtoToTrack(entry.track),
          );
        }
      } catch {
        // Usar canciones visibles como respaldo
      }
    }
    return sortedPlayableTracks;
  };

  const handleShuffleAllSongs = async () => {
    const fullTracks = await resolveFullSortedTracks();
    if (fullTracks.length > 0) {
      onShuffleArtist(fullTracks);
    }
  };

  useEffect(() => {
    const el = gridSentinelRef.current;
    if (!el || !expandedShelf || expandedVisibleCount >= expandedShelf.items.length) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setExpandedVisibleCount((prev) =>
            Math.min(expandedShelf.items.length, prev + 16),
          );
        }
      },
      { rootMargin: "220px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [expandedShelf, expandedVisibleCount]);

  const handleOpenExpandedShelf = async (shelf: YtmArtistShelfDto) => {
    setExpandedVisibleCount(24);
    setExpandedShelf({
      shelf,
      items: shelf.items,
      loading: Boolean(shelf.moreBrowseId),
    });

    if (!shelf.moreBrowseId) return;
    try {
      const defaultCat =
        shelf.kind === "artists"
          ? "artist"
          : shelf.kind === "albums" || shelf.kind === "singles"
            ? "album"
            : "playlist";
      const fetched = await getYtmArtistCollection(
        shelf.moreBrowseId,
        shelf.moreParams,
        defaultCat,
      );
      setExpandedShelf((curr) => {
        if (!curr || curr.shelf.id !== shelf.id) return curr;
        return {
          shelf,
          items: fetched.length > 0 ? fetched : shelf.items,
          loading: false,
        };
      });
    } catch {
      setExpandedShelf((curr) =>
        curr && curr.shelf.id === shelf.id ? { ...curr, loading: false } : curr,
      );
    }
  };

  const artistName = artistPage?.name || fallbackName;
  const heroBg = artistPage?.bannerUrl || artistPage?.avatarUrl || fallbackThumbnail;
  const bio = artistPage?.description?.trim() ?? "";
  const canCollapseBio = bio.length > 160;
  const canExpandSongs =
    sortedSongs.length > 5 || Boolean(artistPage?.songsBrowseId);

  if (loading && !artistPage) {
    return (
      <main className="glass-pane center-pane scroller">
        <div className="artist-hero artist-hero--loading">
          {fallbackThumbnail && (
            <img
              src={fallbackThumbnail}
              alt=""
              className="artist-hero__bg"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="artist-hero__scrim" />
          <div className="artist-hero__content">
            <div className="hero-eyebrow">ARTISTA</div>
            <h1 className="artist-hero__title">{artistName}</h1>
            <div className="artist-loading-row">
              <span className="material-symbol spin-icon" style={{ fontSize: 18 }}>
                progress_activity
              </span>
              <span>Cargando perfil y discografía de YouTube Music…</span>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (error && !artistPage) {
    return (
      <main className="glass-pane center-pane scroller">
        <div className="empty-state-card">
          <span className="material-symbol" style={{ fontSize: 34 }}>
            error_outline
          </span>
          <p>{error}</p>
        </div>
      </main>
    );
  }

  if (expandedShelf) {
    const isRelease =
      expandedShelf.shelf.kind === "albums" ||
      expandedShelf.shelf.kind === "singles";
    const activeSort: ReleaseSort =
      shelfSorts[expandedShelf.shelf.id] ?? (isRelease ? "newest" : "az");
    const sortedGrid = isRelease
      ? sortArtistCards(expandedShelf.items, activeSort)
      : expandedShelf.items;
    const visibleGrid = sortedGrid.slice(0, expandedVisibleCount);

    return (
      <main className="glass-pane center-pane scroller">
        <div className="artist-expanded-head">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setExpandedShelf(null)}
          >
            <span className="material-symbol" style={{ fontSize: 16 }}>
              arrow_back
            </span>
            <span>Volver a {artistName}</span>
          </button>

          <div className="artist-expanded-title-row">
            <div>
              <div className="hero-eyebrow">{artistName}</div>
              <h1 className="playlist-view-title">{expandedShelf.shelf.title}</h1>
            </div>

            {isRelease && (
              <div className="artist-sort-pills" role="group" aria-label="Ordenar lanzamientos">
                {(
                  [
                    { id: "newest", label: "Más recientes" },
                    { id: "oldest", label: "Más antiguos" },
                    { id: "az", label: "A–Z" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`artist-sort-pill ${
                      activeSort === opt.id ? "artist-sort-pill--active" : ""
                    }`}
                    onClick={() =>
                      setShelfSorts((prev) => ({
                        ...prev,
                        [expandedShelf.shelf.id]: opt.id,
                      }))
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {expandedShelf.loading && (
          <div className="artist-loading-row">
            <span className="material-symbol spin-icon" style={{ fontSize: 17 }}>
              progress_activity
            </span>
            <span>Cargando catálogo completo…</span>
          </div>
        )}

        <div className="shelf-expanded-grid">
          {visibleGrid.map((card, idx) => {
            const browseItem = artistCardToPlaylistItem(card);
            const isRound =
              expandedShelf.shelf.kind === "artists" || card.category === "artist";
            const thumbKey = `artist-grid:${card.browseId}:${idx}:${card.thumbnailUrl ?? ""}`;
            const showImg = Boolean(card.thumbnailUrl && !failedThumbs[thumbKey]);
            const isMenuOpen =
              Boolean(activeMenuBrowseId) &&
              (browseItem.browseId || browseItem.id) === activeMenuBrowseId;

            return (
              <button
                key={`${card.browseId}-${idx}`}
                type="button"
                className={`shelf-card shelf-card--grid ${
                  isMenuOpen ? "shelf-card--menu-open" : ""
                }`}
                onClick={() => onOpenBrowseItem(browseItem)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenCardMenu?.(e, browseItem);
                }}
              >
                <div
                  className={`shelf-card__cover ${isRound ? "shelf-card__cover--round" : ""}`}
                  style={{ background: browseItem.coverGradient }}
                >
                  {showImg ? (
                    <img
                      src={card.thumbnailUrl!}
                      alt=""
                      className={`cover-img ${isRound ? "cover-img--round" : ""}`}
                      referrerPolicy="no-referrer"
                      onError={() => markThumbFailed(thumbKey)}
                    />
                  ) : (
                    <CoverPlaceholder size="md" round={isRound} />
                  )}
                </div>
                <div className={`shelf-card__meta ${isRound ? "shelf-card__meta--center" : ""}`}>
                  <h3 className="mix-card__title">{card.title}</h3>
                  <span className="mix-card__sub">{card.subtitle}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div ref={gridSentinelRef} style={{ height: 12 }} />
      </main>
    );
  }

  return (
    <main className="glass-pane center-pane scroller">
      <section className="artist-hero" aria-label={artistName}>
        {heroBg && (
          <img
            src={heroBg}
            alt=""
            className="artist-hero__bg"
            referrerPolicy="no-referrer"
          />
        )}
        <div className="artist-hero__scrim" />

        <div className="artist-hero__content">
          <h1 className="artist-hero__title">{artistName}</h1>

          {artistPage?.monthlyListeners && (
            <div className="artist-hero__listeners">
              {artistPage.monthlyListeners}
            </div>
          )}

          {bio && (
            <div className="artist-hero__bio-wrap">
              <p
                className={`artist-hero__bio ${
                  !bioExpanded && canCollapseBio ? "artist-hero__bio--clamped" : ""
                }`}
              >
                {bio}
              </p>
              {canCollapseBio && (
                <button
                  type="button"
                  className="artist-hero__bio-toggle"
                  onClick={() => setBioExpanded((prev) => !prev)}
                >
                  {bioExpanded ? "MENOS" : "MÁS"}
                </button>
              )}
            </div>
          )}

          <div className="artist-hero__actions">
            <button
              type="button"
              className="primary-cta"
              disabled={sortedPlayableTracks.length === 0}
              onClick={() => void handleShuffleAllSongs()}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                shuffle
              </span>
              <span>Aleatorio</span>
            </button>

            <button
              type="button"
              className="secondary-btn"
              disabled={sortedPlayableTracks.length === 0}
              onClick={() => {
                if (sortedPlayableTracks[0]) {
                  onStartArtistMix(sortedPlayableTracks[0]);
                }
              }}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                podcasts
              </span>
              <span>Mix</span>
            </button>

            {artistPage && onToggleSubscribe && (artistPage.channelId || artistPage.browseId) ? (
              <button
                type="button"
                className={`artist-follow-btn ${
                  artistPage.subscribed ? "artist-follow-btn--active" : ""
                }`}
                aria-pressed={artistPage.subscribed}
                disabled={subscribing}
                onClick={() => onToggleSubscribe(artistPage)}
              >
                <span className="material-symbol" style={{ fontSize: 16 }}>
                  {artistPage.subscribed ? "check" : "person_add"}
                </span>
                <span>
                  {artistPage.subscribed ? "Siguiendo" : "Seguir"}
                  {artistPage.subscribers ? ` · ${artistPage.subscribers}` : ""}
                </span>
              </button>
            ) : (
              artistPage?.subscribers && (
                <span className="artist-sub-badge">{artistPage.subscribers}</span>
              )
            )}
          </div>
        </div>
      </section>

      {sortedSongs.length > 0 && (
        <section className="artist-songs-section" aria-label="Canciones más populares">
          <div className="section-header">
            <h2 className="section-title">Canciones más populares</h2>
            <div className="artist-sort-pills" role="group" aria-label="Ordenar canciones">
              {(
                [
                  { id: "popularity", label: "Popularidad" },
                  { id: "az", label: "A–Z" },
                  { id: "duration", label: "Duración" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`artist-sort-pill ${
                    songSort === opt.id ? "artist-sort-pill--active" : ""
                  }`}
                  onClick={() => setSongSort(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="artist-songs-list">
            {visibleSongs.map((entry, idx) => {
              const track = dtoToTrack(entry.track);
              const isCurrent = track.id === currentTrackId;
              const isMenuOpen = track.id === activeMenuTrackId;
              const thumbKey = `artist-t:${track.id}:${track.thumbnailUrl ?? ""}`;
              const showImg = Boolean(track.thumbnailUrl && !failedThumbs[thumbKey]);

              return (
                <div
                  key={`${track.id}-${idx}`}
                  role="button"
                  tabIndex={0}
                  className={`artist-song-row ${isCurrent ? "artist-song-row--active" : ""} ${
                    isMenuOpen ? "track-row--menu-open" : ""
                  }`}
                  onClick={() => onPlayTrack(track)}
                  onMouseEnter={() => onPrefetchTrack?.(track)}
                  onMouseLeave={() => onCancelPrefetch?.()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onPlayTrack(track);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onOpenTrackMenu(e, track);
                  }}
                >
                  <span className="artist-song-row__index">{idx + 1}</span>

                  <div
                    className="artist-song-row__thumb"
                    style={{ background: track.coverGradient }}
                  >
                    {showImg && (
                      <img
                        src={track.thumbnailUrl}
                        alt=""
                        className="cover-img"
                        referrerPolicy="no-referrer"
                        onError={() => markThumbFailed(thumbKey)}
                      />
                    )}
                    <span className="track-play-badge" aria-hidden="true">
                      <span
                        className="material-symbol material-symbol--filled"
                        style={{ fontSize: 18 }}
                      >
                        play_arrow
                      </span>
                    </span>
                  </div>

                  <div className="artist-song-row__title-col">
                    <div className="artist-song-row__title">{track.title}</div>
                  </div>

                  <div className="artist-song-row__plays">
                    {entry.playCountText || ""}
                  </div>

                  <div className="artist-song-row__album">
                    {track.album && track.albumBrowseId ? (
                      <button
                        type="button"
                        className="artist-song-album-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenBrowseItem({
                            id: track.albumBrowseId!,
                            browseId: track.albumBrowseId,
                            title: track.album,
                            subtitle: `Álbum · ${artistName}`,
                            category: "album",
                            coverGradient: track.coverGradient,
                            thumbnailUrl: track.thumbnailUrl,
                            trackIds: [],
                          });
                        }}
                      >
                        {track.album}
                      </button>
                    ) : (
                      <span>{track.album}</span>
                    )}
                  </div>

                  <div className="track-row__actions">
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
                    <span className="track-row__duration">
                      {track.durationSec > 0 ? formatTime(track.durationSec) : ""}
                    </span>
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

          {canExpandSongs && (
            <button
              type="button"
              className="secondary-btn artist-songs-more-btn"
              onClick={() => setSongsExpanded((prev) => !prev)}
            >
              {songsExpanded ? "Ver menos" : "Ver más"}
            </button>
          )}
        </section>
      )}

      {(artistPage?.shelves ?? []).map((shelf) => {
        const isRelease = shelf.kind === "albums" || shelf.kind === "singles";
        const activeSort: ReleaseSort =
          shelfSorts[shelf.id] ?? (isRelease ? "newest" : "az");
        const displayItems = isRelease
          ? sortArtistCards(shelf.items, activeSort)
          : shelf.items;

        return (
          <ArtistShelfRow
            key={shelf.id}
            shelf={shelf}
            items={displayItems}
            sortValue={activeSort}
            activeMenuBrowseId={activeMenuBrowseId}
            failedThumbs={failedThumbs}
            onMarkThumbFailed={markThumbFailed}
            onChangeSort={(next) =>
              setShelfSorts((prev) => ({ ...prev, [shelf.id]: next }))
            }
            onExpandShelf={() => void handleOpenExpandedShelf(shelf)}
            onOpenBrowseItem={onOpenBrowseItem}
            onOpenCardMenu={onOpenCardMenu}
          />
        );
      })}
    </main>
  );
}
