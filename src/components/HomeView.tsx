import { useEffect, useRef, useState } from "react";
import playIcon from "../assets/icons/play.svg";
import { CoverPlaceholder } from "./CoverPlaceholder";
import {
  MixCard,
  PlaylistItem,
  Track,
  formatPlaylistSubtitle,
  formatTime,
  isTrackLiked,
} from "../data/mockLibrary";
import { HomeShelf, HomeShelfItem } from "../services/ytmusic";

interface HomeViewProps {
  tracks: Track[];
  quickAccess: PlaylistItem[];
  mixes: MixCard[];
  shelves: HomeShelf[];
  expandedShelf: HomeShelf | null;
  currentTrackId: string;
  selectedPlaylist: PlaylistItem | null;
  playlistTracks: Track[];
  playlistLoading: boolean;
  likedCount: number;
  likedSet: Set<string>;
  connected: boolean;
  activeMenuTrackId: string | null;
  activeMenuBrowseId?: string | null;
  onConnectAccount: () => void;
  onBackToHome: () => void;
  onOpenShelf: (shelf: HomeShelf | null) => void;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onPlayMix: (mix?: MixCard) => void;
  onOpenBrowseItem: (item: PlaylistItem) => void;
  onPlayShelfTracks: (tracks: Track[]) => void;
  onSelectQuickItem: (item: PlaylistItem) => void;
  onOpenArtist?: (browseId: string | undefined, name: string) => void;
  onToggleLike: (track: Track) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

function TrackListRow({
  track,
  index,
  isActive,
  isLiked,
  isMenuOpen,
  playlist,
  thumbFailed,
  onThumbError,
  onPlay,
  onToggleLike,
  onOpenMenu,
  onPrefetch,
  onCancelPrefetch,
}: {
  track: Track;
  index: number;
  isActive: boolean;
  isLiked: boolean;
  isMenuOpen: boolean;
  playlist: PlaylistItem | null;
  thumbFailed: boolean;
  onThumbError: () => void;
  onPlay: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onOpenMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onPrefetch?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}) {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPlay(track);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className={`track-row ${isActive ? "track-row--active" : ""} ${
        isMenuOpen ? "track-row--menu-open" : ""
      }`}
      onClick={() => onPlay(track)}
      onMouseDown={() => onPrefetch?.(track)}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => onPrefetch?.(track)}
      onMouseLeave={() => onCancelPrefetch?.()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpenMenu(e, track, playlist);
      }}
    >
      <div className="track-row__left">
        <span className="track-row__index">{index + 1}</span>
        <div
          className="track-row__thumb"
          style={{ background: track.coverGradient }}
        >
          {track.thumbnailUrl && !thumbFailed ? (
            <img
              src={track.thumbnailUrl}
              alt=""
              className="cover-img"
              referrerPolicy="no-referrer"
              onError={onThumbError}
            />
          ) : (
            <CoverPlaceholder size="sm" />
          )}
        </div>
        <div className="track-row__info">
          <span className="track-row__title">{track.title}</span>
          <span className="track-row__artist">{track.artist}</span>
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
        <button
          type="button"
          className={`track-like-btn ${isLiked ? "track-like-btn--active" : ""}`}
          aria-label={isLiked ? `Quitar ${track.title} de Me gusta` : `Guardar ${track.title} en Me gusta`}
          title={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLike(track);
          }}
        >
          <span
            className={`material-symbol ${isLiked ? "material-symbol--filled" : ""}`}
            style={{ fontSize: 17 }}
          >
            favorite
          </span>
        </button>
        {track.durationSec > 0 && (
          <span className="track-row__duration">{formatTime(track.durationSec)}</span>
        )}
        <button
          type="button"
          className="track-more-btn"
          aria-label={`Opciones para ${track.title}`}
          title="Más opciones"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(e, track, playlist);
          }}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            more_horiz
          </span>
        </button>
      </div>
    </div>
  );
}

function ShelfCardButton({
  item,
  inGrid = false,
  currentTrackId,
  activeMenuBrowseId = null,
  failedThumbs,
  onMarkThumbFailed,
  onOpenBrowseItem,
  onPlayTrack,
  onOpenTrackMenu,
  onOpenCardMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: {
  item: HomeShelfItem;
  inGrid?: boolean;
  currentTrackId: string;
  activeMenuBrowseId?: string | null;
  failedThumbs: Record<string, boolean>;
  onMarkThumbFailed: (key: string) => void;
  onOpenBrowseItem: (card: PlaylistItem) => void;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}) {
  if (item.kind === "track" && item.track) {
    const track = item.track;
    const thumbKey = `shelf-t:${track.id}:${track.thumbnailUrl ?? ""}`;
    const showImg = Boolean(track.thumbnailUrl && !failedThumbs[thumbKey]);
    const isCurrent = track.id === currentTrackId;

    return (
      <button
        type="button"
        className={`shelf-card ${inGrid ? "shelf-card--grid" : ""} ${
          isCurrent ? "shelf-card--active" : ""
        }`}
        onClick={() => onPlayTrack(track, [track], 0)}
        onMouseEnter={() => onPrefetchTrack?.(track)}
        onMouseLeave={() => onCancelPrefetch?.()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onOpenTrackMenu(e, track, null);
        }}
      >
        <div className="shelf-card__cover" style={{ background: track.coverGradient }}>
          {showImg ? (
            <img
              src={track.thumbnailUrl}
              alt=""
              className="cover-img"
              referrerPolicy="no-referrer"
              onError={() => onMarkThumbFailed(thumbKey)}
            />
          ) : (
            <CoverPlaceholder size="md" />
          )}
          <span className="shelf-card__play-pill" aria-hidden="true">
            <span className="material-symbol material-symbol--filled" style={{ fontSize: 22 }}>
              play_arrow
            </span>
          </span>
        </div>
        <div className="shelf-card__meta">
          <h3 className="mix-card__title">{track.title}</h3>
          <span className="mix-card__sub">Canción · {track.artist}</span>
        </div>
      </button>
    );
  }

  if (item.kind === "card" && item.card) {
    const card = item.card;
    const isRound = card.category === "artist";
    const thumbKey = `shelf-c:${card.id}:${card.thumbnailUrl ?? ""}`;
    const showImg = Boolean(card.thumbnailUrl && !failedThumbs[thumbKey]);
    const isMenuOpen =
      Boolean(activeMenuBrowseId) && (card.browseId || card.id) === activeMenuBrowseId;

    return (
      <button
        type="button"
        className={`shelf-card ${inGrid ? "shelf-card--grid" : ""} ${
          isMenuOpen ? "shelf-card--menu-open" : ""
        }`}
        onClick={() => onOpenBrowseItem(card)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onOpenCardMenu?.(e, card);
        }}
      >
        <div
          className={`shelf-card__cover ${isRound ? "shelf-card__cover--round" : ""}`}
          style={{ background: card.coverGradient }}
        >
          {showImg ? (
            <img
              src={card.thumbnailUrl}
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
  }

  return null;
}

function HomeShelfCarousel({
  shelf,
  currentTrackId,
  activeMenuTrackId,
  activeMenuBrowseId = null,
  failedThumbs,
  onMarkThumbFailed,
  onOpenShelf,
  onOpenBrowseItem,
  onPlayTrack,
  onPlayShelfTracks,
  onOpenTrackMenu,
  onOpenCardMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: {
  shelf: HomeShelf;
  currentTrackId: string;
  activeMenuTrackId: string | null;
  activeMenuBrowseId?: string | null;
  failedThumbs: Record<string, boolean>;
  onMarkThumbFailed: (key: string) => void;
  onOpenShelf: (shelf: HomeShelf) => void;
  onOpenBrowseItem: (card: PlaylistItem) => void;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onPlayShelfTracks: (tracks: Track[]) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const trackItems = shelf.items
    .map((item) => item.track)
    .filter((t): t is Track => Boolean(t));

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const updateBounds = () => {
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };

    updateBounds();
    el.addEventListener("scroll", updateBounds, { passive: true });
    const ro = new ResizeObserver(updateBounds);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateBounds);
      ro.disconnect();
    };
  }, [shelf.items]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(320, Math.floor(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  const trackColumns: Track[][] = [];
  if (shelf.layout === "tracks") {
    for (let i = 0; i < trackItems.length; i += 4) {
      trackColumns.push(trackItems.slice(i, i + 4));
    }
  }

  return (
    <section aria-label={shelf.title}>
      <div className="section-header">
        <h2 className="section-title">{shelf.title}</h2>

        <div className="shelf-actions">
          {shelf.layout === "tracks" ? (
            trackItems.length > 0 && (
              <button
                type="button"
                className="shelf-more-btn"
                onClick={() => onPlayShelfTracks(trackItems)}
              >
                Reproducir todo
              </button>
            )
          ) : (
            <button
              type="button"
              className="shelf-more-btn"
              onClick={() => onOpenShelf(shelf)}
            >
              Más
            </button>
          )}

          <button
            type="button"
            className="shelf-nav-btn"
            aria-label={`Desplazar ${shelf.title} a la izquierda`}
            disabled={!canScrollLeft}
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
            disabled={!canScrollRight}
            onClick={() => scrollByPage(1)}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              chevron_right
            </span>
          </button>
        </div>
      </div>

      {shelf.layout === "tracks" ? (
        <div ref={scrollerRef} className="shelf-tracks-carousel">
          {trackColumns.map((col, colIdx) => (
            <div key={`${shelf.id}-col-${colIdx}`} className="shelf-tracks-col">
              {col.map((track) => {
                const isCurrent = track.id === currentTrackId;
                const isMenuOpen = track.id === activeMenuTrackId;
                const thumbKey = `shelf-tr:${track.id}:${track.thumbnailUrl ?? ""}`;
                const showImg = Boolean(track.thumbnailUrl && !failedThumbs[thumbKey]);

                return (
                  <div
                    key={track.id}
                    role="button"
                    tabIndex={0}
                    className={`shelf-track-row ${
                      isCurrent ? "shelf-track-row--active" : ""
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
                      onOpenTrackMenu(e, track, null);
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
                          onError={() => onMarkThumbFailed(thumbKey)}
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
                        {track.album ? `${track.artist} · ${track.album}` : track.artist}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="track-more-btn"
                      aria-label={`Opciones para ${track.title}`}
                      title="Más opciones"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTrackMenu(e, track, null);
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
          ))}
        </div>
      ) : (
        <div ref={scrollerRef} className="shelf-cards-carousel">
          {shelf.items.map((item, idx) => {
            const key =
              item.kind === "card"
                ? `c-${item.card?.id ?? idx}`
                : `t-${item.track?.id ?? idx}`;
            return (
              <ShelfCardButton
                key={key}
                item={item}
                currentTrackId={currentTrackId}
                activeMenuBrowseId={activeMenuBrowseId}
                failedThumbs={failedThumbs}
                onMarkThumbFailed={onMarkThumbFailed}
                onOpenBrowseItem={onOpenBrowseItem}
                onPlayTrack={onPlayTrack}
                onOpenTrackMenu={onOpenTrackMenu}
                onOpenCardMenu={onOpenCardMenu}
                onPrefetchTrack={onPrefetchTrack}
                onCancelPrefetch={onCancelPrefetch}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

export function HomeView({
  tracks,
  quickAccess,
  mixes,
  shelves,
  expandedShelf,
  currentTrackId,
  selectedPlaylist,
  playlistTracks,
  playlistLoading,
  likedCount,
  likedSet,
  connected,
  activeMenuTrackId,
  activeMenuBrowseId = null,
  onConnectAccount,
  onBackToHome,
  onOpenShelf,
  onPlayTrack,
  onPlayMix,
  onOpenBrowseItem,
  onPlayShelfTracks,
  onSelectQuickItem,
  onOpenArtist,
  onToggleLike,
  onOpenTrackMenu,
  onOpenCardMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: HomeViewProps) {
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const markThumbFailed = (key: string) =>
    setFailedThumbs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  if (selectedPlaylist) {
    const count =
      selectedPlaylist.pinnedLikes && !selectedPlaylist.browseId
        ? likedCount
        : playlistTracks.length;
    const rawArtistName =
      selectedPlaylist.artistName ||
      (selectedPlaylist.category === "album" ? playlistTracks[0]?.artist : undefined);
    const albumArtistName =
      rawArtistName && rawArtistName !== "YouTube Music" ? rawArtistName : undefined;
    const albumArtistId =
      selectedPlaylist.artistBrowseId ||
      (selectedPlaylist.category === "album" ? playlistTracks[0]?.artistBrowseId : undefined);
    const showDetailedSubtitle =
      selectedPlaylist.category === "album" &&
      selectedPlaylist.subtitle &&
      selectedPlaylist.subtitle !== "YouTube Music";

    return (
      <main className="glass-pane center-pane scroller">
        <section className="playlist-view-header" aria-label={selectedPlaylist.title}>
          <div
            className={`playlist-view-cover ${
              selectedPlaylist.pinnedLikes && !selectedPlaylist.thumbnailUrl
                ? "library-thumb--likes"
                : ""
            }`}
            style={
              selectedPlaylist.pinnedLikes && !selectedPlaylist.thumbnailUrl
                ? undefined
                : { background: selectedPlaylist.coverGradient }
            }
          >
            {selectedPlaylist.thumbnailUrl ? (
              <img
                src={selectedPlaylist.thumbnailUrl}
                alt=""
                className="cover-img"
                referrerPolicy="no-referrer"
              />
            ) : (
              selectedPlaylist.pinnedLikes && (
                <span
                  className="material-symbol material-symbol--filled"
                  style={{ fontSize: 34 }}
                >
                  favorite
                </span>
              )
            )}
          </div>

          <div className="playlist-view-meta">
            <div className="hero-eyebrow">
              {selectedPlaylist.category === "album"
                ? "ÁLBUM"
                : selectedPlaylist.category === "mix"
                  ? "MIX DE YOUTUBE MUSIC"
                  : selectedPlaylist.category === "artist"
                    ? "ARTISTA"
                    : "PLAYLIST"}
            </div>
            <h1 className="playlist-view-title">{selectedPlaylist.title}</h1>
            {albumArtistName && onOpenArtist && (
              <button
                type="button"
                className="playlist-artist-link"
                onClick={() => onOpenArtist(albumArtistId, albumArtistName)}
              >
                <span className="material-symbol" style={{ fontSize: 15 }}>
                  person
                </span>
                <span>{albumArtistName}</span>
                <span className="material-symbol" style={{ fontSize: 15 }}>
                  chevron_right
                </span>
              </button>
            )}
            <p className="hero-subtitle">
              {playlistLoading
                ? "Cargando canciones desde YouTube Music…"
                : showDetailedSubtitle
                  ? selectedPlaylist.subtitle
                  : selectedPlaylist.browseId && playlistTracks.length === 0
                    ? selectedPlaylist.subtitle
                    : formatPlaylistSubtitle(selectedPlaylist, count)}
            </p>
            {selectedPlaylist.description && (
              <p className="playlist-view-description">
                {selectedPlaylist.description}
              </p>
            )}
            <div className="playlist-view-actions">
              <button
                type="button"
                className="primary-cta"
                disabled={playlistTracks.length === 0 || playlistLoading}
                onClick={() => {
                  if (playlistTracks[0]) {
                    onPlayTrack(playlistTracks[0], playlistTracks, 0);
                  }
                }}
              >
                <img src={playIcon} width={15} height={15} alt="" />
                <span>Reproducir</span>
              </button>

              <button type="button" className="secondary-pill-btn" onClick={onBackToHome}>
                Volver a Inicio
              </button>
            </div>
          </div>
        </section>

        <section aria-label="Pistas de la lista">
          {playlistLoading ? (
            <div className="empty-state-card">
              <span className="material-symbol spin-icon" style={{ fontSize: 26 }}>
                progress_activity
              </span>
              <p>Obteniendo pistas de YouTube Music…</p>
            </div>
          ) : playlistTracks.length > 0 ? (
            <div className="recent-list">
              {playlistTracks.map((track, idx) => {
                const tKey = `pl-t:${track.id}:${track.thumbnailUrl ?? ""}`;
                return (
                  <TrackListRow
                    key={`${track.id}-${idx}`}
                    track={track}
                    index={idx}
                    isActive={track.id === currentTrackId}
                    isLiked={isTrackLiked(likedSet, track)}
                    isMenuOpen={track.id === activeMenuTrackId}
                    playlist={selectedPlaylist}
                    thumbFailed={Boolean(failedThumbs[tKey])}
                    onThumbError={() => markThumbFailed(tKey)}
                    onPlay={(t) => onPlayTrack(t, playlistTracks, idx)}
                    onToggleLike={onToggleLike}
                    onOpenMenu={onOpenTrackMenu}
                    onPrefetch={onPrefetchTrack}
                    onCancelPrefetch={onCancelPrefetch}
                  />
                );
              })}
            </div>
          ) : (
            <div className="empty-state-card">
              <span className="material-symbol" style={{ fontSize: 28 }}>
                queue_music
              </span>
              <p>Esta lista aún no tiene canciones. Haz clic derecho en cualquier pista para añadirla.</p>
            </div>
          )}
        </section>
      </main>
    );
  }

  if (expandedShelf) {
    return (
      <main className="glass-pane center-pane scroller">
        <div className="section-header" style={{ paddingTop: 4 }}>
          <h1 className="section-title">{expandedShelf.title}</h1>
          <button
            type="button"
            className="secondary-pill-btn"
            onClick={() => onOpenShelf(null)}
          >
            Volver a Inicio
          </button>
        </div>

        <div className="shelf-expanded-grid">
          {expandedShelf.items.map((item, idx) => {
            const key =
              item.kind === "card"
                ? `grid-c-${item.card?.id ?? idx}`
                : `grid-t-${item.track?.id ?? idx}`;
            return (
              <ShelfCardButton
                key={key}
                item={item}
                inGrid
                currentTrackId={currentTrackId}
                activeMenuBrowseId={activeMenuBrowseId}
                failedThumbs={failedThumbs}
                onMarkThumbFailed={markThumbFailed}
                onOpenBrowseItem={onOpenBrowseItem}
                onPlayTrack={onPlayTrack}
                onOpenTrackMenu={onOpenTrackMenu}
                onOpenCardMenu={onOpenCardMenu}
                onPrefetchTrack={onPrefetchTrack}
                onCancelPrefetch={onCancelPrefetch}
              />
            );
          })}
        </div>
      </main>
    );
  }

  const displayedShelves: HomeShelf[] =
    shelves.length > 0
      ? shelves
      : [
          {
            id: "fallback-mixes",
            title: "Mixes para hoy",
            layout: "cards",
            items: mixes.map((mix) => ({
              kind: "card",
              card: {
                id: mix.id,
                browseId: mix.browseId,
                title: mix.title,
                subtitle: mix.subtitle,
                category: "mix",
                coverGradient: mix.coverGradient,
                thumbnailUrl: mix.thumbnailUrl,
                trackIds: [],
              },
            })),
          },
        ];

  return (
    <main className="glass-pane center-pane scroller">
      <section className="hero-banner" aria-label="Hecho para ti">
        <svg
          className="hero-silk-art"
          viewBox="0 0 900 300"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="soniq-hero-silk-a" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
              <stop offset="48%" stopColor="var(--accent)" stopOpacity="0.72" />
              <stop offset="100%" stopColor="var(--accent-secondary)" stopOpacity="0.65" />
            </linearGradient>
            <linearGradient id="soniq-hero-silk-b" x1="15%" y1="100%" x2="95%" y2="0%">
              <stop offset="0%" stopColor="var(--accent-secondary)" stopOpacity="0.15" />
              <stop offset="55%" stopColor="var(--accent)" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <path
            d="M220,320 C350,240 430,85 605,70 C745,58 830,135 920,40 L920,320 Z"
            fill="url(#soniq-hero-silk-a)"
          />
          <path
            d="M340,320 C475,210 545,145 705,155 C805,162 855,95 920,10 L920,320 Z"
            fill="url(#soniq-hero-silk-b)"
          />
          <path
            d="M120,260 C310,165 445,255 620,130 C745,42 835,95 920,75"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="2"
          />
        </svg>

        <div className="hero-content">
          <div className="hero-eyebrow">
            {connected ? "SINCRONIZADO CON YOUTUBE MUSIC" : "MODO LOCAL · CONECTA TU CUENTA"}
          </div>
          <h1 className="hero-title">Hecho para ti</h1>
          <p className="hero-subtitle">
            {connected
              ? "Mixes diarios y rotación personalizada según lo que escuchaste en tu cuenta."
              : "Inicia sesión con tu cuenta de Google para traer tus playlists, Me Gusta y recomendaciones reales."}
          </p>
        </div>

        <div className="hero-actions">
          <button type="button" className="hero-glass-cta" onClick={() => onPlayMix()}>
            <span className="material-symbol material-symbol--filled" style={{ fontSize: 18 }}>
              play_arrow
            </span>
            <span>Reproducir Mix</span>
          </button>

          {!connected && (
            <button
              type="button"
              className="secondary-pill-btn"
              onClick={onConnectAccount}
            >
              Conectar cuenta de Google
            </button>
          )}
        </div>
      </section>

      <section className="quick-grid" aria-label="Accesos rápidos">
        {quickAccess.slice(0, 4).map((item) => {
          const qKey = `qa:${item.id}:${item.thumbnailUrl ?? ""}`;
          const showImg = Boolean(item.thumbnailUrl && !failedThumbs[qKey]);
          return (
            <button
              key={item.id}
              type="button"
              className="quick-card"
              onClick={() => onSelectQuickItem(item)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenCardMenu?.(e, item);
              }}
            >
              <div className="quick-card__cover" style={{ background: item.coverGradient }}>
                {showImg ? (
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                    onError={() => markThumbFailed(qKey)}
                  />
                ) : (
                  <CoverPlaceholder size="sm" />
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <h3 className="quick-card__title">{item.title}</h3>
                <span className="quick-card__sub">{item.subtitle}</span>
              </div>
            </button>
          );
        })}
      </section>

      {displayedShelves.map((shelf) => (
        <HomeShelfCarousel
          key={shelf.id}
          shelf={shelf}
          currentTrackId={currentTrackId}
          activeMenuTrackId={activeMenuTrackId}
          activeMenuBrowseId={activeMenuBrowseId}
          failedThumbs={failedThumbs}
          onMarkThumbFailed={markThumbFailed}
          onOpenShelf={(target) => onOpenShelf(target)}
          onOpenBrowseItem={onOpenBrowseItem}
          onPlayTrack={onPlayTrack}
          onPlayShelfTracks={onPlayShelfTracks}
          onOpenTrackMenu={onOpenTrackMenu}
          onOpenCardMenu={onOpenCardMenu}
          onPrefetchTrack={onPrefetchTrack}
          onCancelPrefetch={onCancelPrefetch}
        />
      ))}

      <section aria-label="Recomendaciones y recientes">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <h2 className="section-title section-title--sm">
            {connected ? "Selección rápida para ti" : "Escuchado recientemente"}
          </h2>
        </div>

        <div className="recent-list">
          {tracks.slice(0, 6).map((track, idx) => {
            const rKey = `rec:${track.id}:${track.thumbnailUrl ?? ""}`;
            return (
              <TrackListRow
                key={`${track.id}-${idx}`}
                track={track}
                index={idx}
                isActive={track.id === currentTrackId}
                isLiked={isTrackLiked(likedSet, track)}
                isMenuOpen={track.id === activeMenuTrackId}
                playlist={null}
                thumbFailed={Boolean(failedThumbs[rKey])}
                onThumbError={() => markThumbFailed(rKey)}
                onPlay={(t) => onPlayTrack(t, [t], 0)}
                onToggleLike={onToggleLike}
                onOpenMenu={onOpenTrackMenu}
                onPrefetch={onPrefetchTrack}
                onCancelPrefetch={onCancelPrefetch}
              />
            );
          })}
        </div>
      </section>
    </main>
  );
}
