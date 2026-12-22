import { useEffect, useRef, useState } from "react";
import playIcon from "../assets/icons/play.svg";
import { CoverPlaceholder } from "./CoverPlaceholder";
import {
  MixCard,
  PlaylistItem,
  PlaylistPrivacy,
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
  shuffle?: boolean;
  onShufflePlaylist?: (tracks: Track[]) => void;
  likedCount: number;
  likedSet: Set<string>;
  connected: boolean;
  activeMenuTrackId: string | null;
  activeMenuBrowseId?: string | null;
  onConnectAccount: () => void;
  onBackToHome: () => void;
  onOpenShelf: (shelf: HomeShelf | null) => void;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onPreviewTrack?: (track: Track) => void;
  onPlayMix: (mix?: MixCard) => void;
  onOpenBrowseItem: (item: PlaylistItem) => void;
  onPlayShelfTracks: (tracks: Track[]) => void;
  onSelectQuickItem: (item: PlaylistItem) => void;
  onOpenArtist?: (browseId: string | undefined, name: string) => void;
  onToggleLike: (track: Track) => void;
  onEditPlaylist?: (item: PlaylistItem) => void;
  playlistEditMode?: boolean;
  playlistSaving?: boolean;
  onTogglePlaylistEditMode?: (next: boolean) => void;
  onSavePlaylistInline?: (
    playlist: PlaylistItem,
    patch: { title: string; description: string; privacyStatus?: PlaylistPrivacy },
  ) => Promise<void> | void;
  onDeletePlaylist?: (playlist: PlaylistItem) => void;
  onRemoveTrackFromPlaylist?: (track: Track, playlist: PlaylistItem) => void;
  onReorderPlaylistTracks?: (
    playlist: PlaylistItem,
    fromIndex: number,
    toIndex: number,
  ) => void;
  playlistRecommendations?: Track[];
  playlistRecsLoading?: boolean;
  onRefreshPlaylistRecommendations?: () => void;
  onAddRecommendedTrack?: (track: Track, playlist: PlaylistItem) => void;
  onOpenTrackMenu: (
    event: React.MouseEvent,
    track: Track,
    playlist: PlaylistItem | null,
  ) => void;
  onOpenCardMenu?: (event: React.MouseEvent, item: PlaylistItem) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

interface TrackDragState {
  fromIndex: number;
  overIndex: number;
  position: "before" | "after";
  track: Track;
  pointerY: number;
  offsetY: number;
  left: number;
  width: number;
  height: number;
}

const INLINE_PRIVACY_OPTIONS: { id: PlaylistPrivacy; label: string }[] = [
  { id: "PRIVATE", label: "Privada" },
  { id: "UNLISTED", label: "No listada" },
  { id: "PUBLIC", label: "Pública" },
];

function TrackListRow({
  track,
  index,
  isActive,
  isLiked,
  isMenuOpen,
  playlist,
  thumbFailed,
  editMode = false,
  isDragging = false,
  dropPosition = null,
  onStartDrag,
  onRemove,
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
  editMode?: boolean;
  isDragging?: boolean;
  dropPosition?: "before" | "after" | null;
  onStartDrag?: (event: React.PointerEvent<HTMLButtonElement>, index: number) => void;
  onRemove?: (track: Track) => void;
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
      data-playlist-row-index={editMode ? index : undefined}
      className={`track-row ${isActive ? "track-row--active" : ""} ${
        isMenuOpen ? "track-row--menu-open" : ""
      } ${isDragging ? "track-row--dragging" : ""} ${
        dropPosition === "before"
          ? "track-row--drop-before"
          : dropPosition === "after"
            ? "track-row--drop-after"
            : ""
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
        {editMode && onStartDrag ? (
          <button
            type="button"
            className="track-drag-handle"
            aria-label={`Reordenar ${track.title}`}
            title="Arrastrar para reordenar"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => onStartDrag(e, index)}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              drag_indicator
            </span>
          </button>
        ) : (
          <span className="track-row__index">{index + 1}</span>
        )}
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
        {!editMode && (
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
        )}
        <span className="track-row__duration">
          {track.durationSec > 0 ? formatTime(track.durationSec) : ""}
        </span>
        {editMode && onRemove ? (
          <button
            type="button"
            className="track-remove-btn"
            aria-label={`Quitar ${track.title} de la playlist`}
            title="Quitar de la playlist"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(track);
            }}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              close
            </span>
          </button>
        ) : (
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
        )}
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
  shuffle = false,
  onShufflePlaylist,
  likedCount,
  likedSet,
  connected,
  activeMenuTrackId,
  activeMenuBrowseId = null,
  onConnectAccount,
  onBackToHome,
  onOpenShelf,
  onPlayTrack,
  onPreviewTrack,
  onPlayMix,
  onOpenBrowseItem,
  onPlayShelfTracks,
  onSelectQuickItem,
  onOpenArtist,
  onToggleLike,
  onEditPlaylist,
  playlistEditMode = false,
  playlistSaving = false,
  onTogglePlaylistEditMode,
  onSavePlaylistInline,
  onDeletePlaylist,
  onRemoveTrackFromPlaylist,
  onReorderPlaylistTracks,
  playlistRecommendations = [],
  playlistRecsLoading = false,
  onRefreshPlaylistRecommendations,
  onAddRecommendedTrack,
  onOpenTrackMenu,
  onOpenCardMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: HomeViewProps) {
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const markThumbFailed = (key: string) =>
    setFailedThumbs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPrivacy, setEditPrivacy] = useState<PlaylistPrivacy | "KEEP">("KEEP");
  const [dragState, setDragState] = useState<TrackDragState | null>(null);
  const dragStateRef = useRef<TrackDragState | null>(null);
  dragStateRef.current = dragState;
  const playlistListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      document.body.classList.remove("is-dragging-tracks");
    };
  }, []);

  useEffect(() => {
    if (!selectedPlaylist) return;
    setEditTitle(selectedPlaylist.title);
    setEditDesc(selectedPlaylist.description ?? "");
    setEditPrivacy(selectedPlaylist.privacy ?? "KEEP");
  }, [
    selectedPlaylist?.id,
    selectedPlaylist?.title,
    selectedPlaylist?.description,
    selectedPlaylist?.privacy,
    playlistEditMode,
  ]);

  useEffect(() => {
    if (!playlistEditMode) {
      document.body.classList.remove("is-dragging-tracks");
      setDragState(null);
    }
  }, [playlistEditMode, selectedPlaylist?.id]);

  const startTrackDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
    fromIndex: number,
  ) => {
    if (!selectedPlaylist || !onReorderPlaylistTracks || event.button !== 0) return;
    const draggedTrack = playlistTracks[fromIndex];
    if (!draggedTrack) return;
    event.preventDefault();
    event.stopPropagation();

    const rowEl = event.currentTarget.closest<HTMLElement>(".track-row");
    const rowRect = rowEl?.getBoundingClientRect();
    const initial: TrackDragState = {
      fromIndex,
      overIndex: fromIndex,
      position: "before",
      track: draggedTrack,
      pointerY: event.clientY,
      offsetY: rowRect ? event.clientY - rowRect.top : 24,
      left: rowRect ? rowRect.left : 280,
      width: rowRect ? rowRect.width : 460,
      height: rowRect ? rowRect.height : 56,
    };
    dragStateRef.current = initial;
    setDragState(initial);
    document.body.classList.add("is-dragging-tracks");

    const handleMove = (moveEvent: PointerEvent) => {
      const container = playlistListRef.current;
      if (!container) return;

      const scroller = container.closest<HTMLElement>(".center-pane");
      if (scroller) {
        const sRect = scroller.getBoundingClientRect();
        const edge = 64;
        if (moveEvent.clientY < sRect.top + edge) {
          scroller.scrollTop -= Math.ceil(((sRect.top + edge - moveEvent.clientY) / edge) * 14);
        } else if (moveEvent.clientY > sRect.bottom - edge) {
          scroller.scrollTop += Math.ceil(((moveEvent.clientY - (sRect.bottom - edge)) / edge) * 14);
        }
      }

      const rows = Array.from(
        container.querySelectorAll<HTMLElement>("[data-playlist-row-index]"),
      );
      if (rows.length === 0) return;

      let overIndex = rows.length - 1;
      let position: "before" | "after" = "after";
      for (const row of rows) {
        const rect = row.getBoundingClientRect();
        const rawIdx = Number(row.dataset.playlistRowIndex);
        if (!Number.isFinite(rawIdx)) continue;
        if (moveEvent.clientY < rect.top + rect.height / 2) {
          overIndex = rawIdx;
          position = "before";
          break;
        }
        overIndex = rawIdx;
        position = "after";
      }

      const prev = dragStateRef.current;
      if (!prev) return;
      const next: TrackDragState = {
        ...prev,
        overIndex,
        position,
        pointerY: moveEvent.clientY,
      };
      dragStateRef.current = next;
      setDragState(next);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      document.body.classList.remove("is-dragging-tracks");

      const finalState = dragStateRef.current;
      dragStateRef.current = null;
      setDragState(null);
      if (!finalState) return;

      let targetIndex =
        finalState.position === "before"
          ? finalState.overIndex
          : finalState.overIndex + 1;
      if (finalState.fromIndex < targetIndex) {
        targetIndex -= 1;
      }
      targetIndex = Math.max(0, Math.min(playlistTracks.length - 1, targetIndex));
      if (targetIndex !== finalState.fromIndex) {
        onReorderPlaylistTracks(selectedPlaylist, finalState.fromIndex, targetIndex);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  if (selectedPlaylist) {
    const isEditablePlaylist =
      !selectedPlaylist.pinnedLikes &&
      selectedPlaylist.category === "playlist" &&
      (Boolean(selectedPlaylist.editable) || !selectedPlaylist.browseId);
    const inEditMode = isEditablePlaylist && playlistEditMode;
    const trimmedEditTitle = editTitle.trim();
    const hasMetaChanges =
      trimmedEditTitle !== selectedPlaylist.title ||
      editDesc.trim() !== (selectedPlaylist.description ?? "").trim() ||
      (connected &&
        Boolean(selectedPlaylist.browseId) &&
        editPrivacy !== "KEEP" &&
        editPrivacy !== selectedPlaylist.privacy);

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
            {inEditMode ? (
              <form
                className="playlist-inline-editor"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!trimmedEditTitle || playlistSaving || !hasMetaChanges) return;
                  void onSavePlaylistInline?.(selectedPlaylist, {
                    title: trimmedEditTitle,
                    description: editDesc.trim(),
                    privacyStatus: editPrivacy === "KEEP" ? undefined : editPrivacy,
                  });
                }}
              >
                <input
                  type="text"
                  className="playlist-inline-title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Nombre de la playlist"
                  maxLength={150}
                  disabled={playlistSaving}
                />
                <textarea
                  className="playlist-inline-desc"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Agrega una descripción opcional"
                  rows={2}
                  maxLength={500}
                  disabled={playlistSaving}
                />
                {connected && selectedPlaylist.browseId && (
                  <div
                    className="settings-segmented playlist-inline-privacy"
                    role="group"
                    aria-label="Privacidad de la playlist"
                  >
                    {!selectedPlaylist.privacy && (
                      <button
                        type="button"
                        disabled={playlistSaving}
                        className={`settings-segmented__btn ${
                          editPrivacy === "KEEP" ? "settings-segmented__btn--active" : ""
                        }`}
                        onClick={() => setEditPrivacy("KEEP")}
                      >
                        Sin cambiar
                      </button>
                    )}
                    {INLINE_PRIVACY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={playlistSaving}
                        className={`settings-segmented__btn ${
                          editPrivacy === opt.id ? "settings-segmented__btn--active" : ""
                        }`}
                        onClick={() => setEditPrivacy(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="playlist-view-actions">
                  <button
                    type="submit"
                    className="primary-cta"
                    disabled={playlistSaving || !trimmedEditTitle || !hasMetaChanges}
                  >
                    {playlistSaving ? "Guardando…" : "Guardar cambios"}
                  </button>
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    disabled={playlistSaving}
                    onClick={() => onTogglePlaylistEditMode?.(false)}
                  >
                    Listo
                  </button>
                  {onDeletePlaylist && (
                    <button
                      type="button"
                      className="secondary-pill-btn secondary-pill-btn--danger"
                      disabled={playlistSaving}
                      onClick={() => onDeletePlaylist(selectedPlaylist)}
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <>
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
                        const startIdx =
                          shuffle && playlistTracks.length > 1
                            ? Math.floor(Math.random() * playlistTracks.length)
                            : 0;
                        onPlayTrack(playlistTracks[startIdx], playlistTracks, startIdx);
                      }
                    }}
                  >
                    <img src={playIcon} width={15} height={15} alt="" />
                    <span>Reproducir</span>
                  </button>

                  {onShufflePlaylist && (
                    <button
                      type="button"
                      className={`secondary-pill-btn playlist-shuffle-btn ${
                        shuffle ? "playlist-shuffle-btn--active" : ""
                      }`}
                      disabled={playlistTracks.length === 0 || playlistLoading}
                      aria-label="Reproducir aleatoriamente"
                      title="Reproducir aleatoriamente"
                      onClick={() => onShufflePlaylist(playlistTracks)}
                    >
                      <span className="material-symbol" style={{ fontSize: 17 }}>
                        shuffle
                      </span>
                      <span>Aleatorio</span>
                    </button>
                  )}

                  {isEditablePlaylist && (onTogglePlaylistEditMode || onEditPlaylist) && (
                    <button
                      type="button"
                      className="secondary-pill-btn"
                      onClick={() => {
                        if (onTogglePlaylistEditMode) {
                          onTogglePlaylistEditMode(true);
                        } else {
                          onEditPlaylist?.(selectedPlaylist);
                        }
                      }}
                    >
                      <span className="material-symbol" style={{ fontSize: 16 }}>
                        edit
                      </span>
                      <span>Editar</span>
                    </button>
                  )}

                  <button type="button" className="secondary-pill-btn" onClick={onBackToHome}>
                    Volver a Inicio
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {inEditMode && playlistTracks.length > 1 && (
          <p className="playlist-edit-hint">
            Arrastra las canciones para cambiar el orden o usa el botón de quitar.
          </p>
        )}

        <section aria-label="Pistas de la lista">
          {playlistLoading ? (
            <div className="empty-state-card">
              <span className="material-symbol spin-icon" style={{ fontSize: 26 }}>
                progress_activity
              </span>
              <p>Obteniendo pistas de YouTube Music…</p>
            </div>
          ) : playlistTracks.length > 0 ? (
            <div className="recent-list" ref={playlistListRef}>
              {playlistTracks.map((track, idx) => {
                const tKey = `pl-t:${track.id}:${track.thumbnailUrl ?? ""}`;
                const dropPosition =
                  dragState && dragState.overIndex === idx && dragState.fromIndex !== idx
                    ? dragState.position
                    : null;
                return (
                  <TrackListRow
                    key={`${track.setVideoId ?? track.id}-${idx}`}
                    track={track}
                    index={idx}
                    isActive={track.id === currentTrackId}
                    isLiked={isTrackLiked(likedSet, track)}
                    isMenuOpen={track.id === activeMenuTrackId}
                    playlist={selectedPlaylist}
                    thumbFailed={Boolean(failedThumbs[tKey])}
                    editMode={inEditMode}
                    isDragging={Boolean(dragState && dragState.fromIndex === idx)}
                    dropPosition={dropPosition}
                    onStartDrag={inEditMode ? startTrackDrag : undefined}
                    onRemove={
                      inEditMode && onRemoveTrackFromPlaylist
                        ? (t) => onRemoveTrackFromPlaylist(t, selectedPlaylist)
                        : undefined
                    }
                    onThumbError={() => markThumbFailed(tKey)}
                    onPlay={(t) => {
                      if (inEditMode) {
                        if (onPreviewTrack) {
                          onPreviewTrack(t);
                        } else {
                          onPlayTrack(t, [t], 0);
                        }
                        return;
                      }
                      onPlayTrack(t, playlistTracks, idx);
                    }}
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
              <p>
                {isEditablePlaylist
                  ? "Esta playlist está vacía. Agrega canciones desde Recomendado o con clic derecho en cualquier pista."
                  : "Esta lista aún no tiene canciones."}
              </p>
            </div>
          )}
        </section>

        {isEditablePlaylist && onAddRecommendedTrack && (
          <section className="playlist-recs" aria-label="Recomendado">
            <div className="playlist-recs__head">
              <div>
                <h2 className="section-title section-title--sm">Recomendado</h2>
                <p className="playlist-recs__sub">
                  {playlistTracks.length > 0
                    ? "Basado en lo que hay en esta playlist"
                    : "Según lo que escuchas en YouTube Music"}
                </p>
              </div>
              {onRefreshPlaylistRecommendations && (
                <button
                  type="button"
                  className="secondary-pill-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  disabled={playlistRecsLoading}
                  onClick={onRefreshPlaylistRecommendations}
                >
                  <span
                    className={`material-symbol ${playlistRecsLoading ? "spin-icon" : ""}`}
                    style={{ fontSize: 16 }}
                  >
                    refresh
                  </span>
                  <span>Actualizar</span>
                </button>
              )}
            </div>

            {playlistRecsLoading && playlistRecommendations.length === 0 ? (
              <div className="artist-loading-row">
                <span className="material-symbol spin-icon" style={{ fontSize: 17 }}>
                  progress_activity
                </span>
                <span>Buscando recomendaciones…</span>
              </div>
            ) : playlistRecommendations.length === 0 ? (
              <p className="playlist-recs__sub">
                No encontramos recomendaciones por ahora. Intenta con Actualizar.
              </p>
            ) : (
              <div className="playlist-recs__list">
                {playlistRecommendations.slice(0, 5).map((track, idx) => {
                  const rKey = `pl-rec:${track.id}:${track.thumbnailUrl ?? ""}`;
                  const showImg = Boolean(track.thumbnailUrl && !failedThumbs[rKey]);
                  const isActive = track.id === currentTrackId;
                  return (
                    <div
                      key={`${track.videoId || track.id}-${idx}`}
                      className={`playlist-rec-row ${isActive ? "playlist-rec-row--active" : ""}`}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenTrackMenu(e, track, null);
                      }}
                    >
                      <button
                        type="button"
                        className="playlist-rec-row__main"
                        onClick={() => {
                          if (onPreviewTrack) {
                            onPreviewTrack(track);
                          } else {
                            onPlayTrack(track, [track], 0);
                          }
                        }}
                        onMouseEnter={() => onPrefetchTrack?.(track)}
                        onMouseLeave={() => onCancelPrefetch?.()}
                      >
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
                              onError={() => markThumbFailed(rKey)}
                            />
                          ) : (
                            <CoverPlaceholder size="sm" />
                          )}
                        </div>
                        <div className="track-row__info">
                          <span className="track-row__title">{track.title}</span>
                          <span className="track-row__artist">
                            {track.album
                              ? `${track.artist} · ${track.album}`
                              : track.artist}
                          </span>
                        </div>
                      </button>

                      <span className="track-row__duration">
                        {track.durationSec > 0 ? formatTime(track.durationSec) : ""}
                      </span>

                      <button
                        type="button"
                        className="playlist-rec-add-btn"
                        onClick={() => onAddRecommendedTrack(track, selectedPlaylist)}
                      >
                        <span className="material-symbol" style={{ fontSize: 16 }}>
                          add
                        </span>
                        <span>Agregar</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {dragState && (
          <div
            className="track-drag-ghost"
            style={{
              top: dragState.pointerY - dragState.offsetY,
              left: dragState.left,
              width: dragState.width,
              height: dragState.height,
            }}
            aria-hidden="true"
          >
            <div className="track-row__left">
              <span className="track-drag-handle">
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  drag_indicator
                </span>
              </span>
              <div
                className="track-row__thumb"
                style={{ background: dragState.track.coverGradient }}
              >
                {dragState.track.thumbnailUrl ? (
                  <img
                    src={dragState.track.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <CoverPlaceholder size="sm" />
                )}
              </div>
              <div className="track-row__info">
                <span className="track-row__title">{dragState.track.title}</span>
                <span className="track-row__artist">{dragState.track.artist}</span>
              </div>
            </div>
            <span className="track-row__duration">
              {dragState.track.durationSec > 0
                ? formatTime(dragState.track.durationSec)
                : ""}
            </span>
          </div>
        )}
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
