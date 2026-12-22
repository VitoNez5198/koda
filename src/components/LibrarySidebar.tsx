import { useState } from "react";
import plusIcon from "../assets/icons/plus.svg";
import {
  LibraryCategory,
  PlaylistItem,
  formatPlaylistSubtitle,
} from "../data/mockLibrary";
import { CoverPlaceholder } from "./CoverPlaceholder";
import { LIBRARY_SORT_OPTIONS, LibrarySort } from "./PlaylistContextMenu";

export type LibraryFilter = "all" | "playlist" | "album" | "artist";

interface LibrarySidebarProps {
  items: PlaylistItem[];
  filter: LibraryFilter;
  onFilterChange: (filter: LibraryFilter) => void;
  sortBy: LibrarySort;
  pinnedIds: string[];
  selectedId: string | null;
  activeMenuPlaylistId: string | null;
  playingPlaylistName: string;
  likedCount: number;
  connected: boolean;
  syncing: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSyncLibrary: () => void;
  onSelectPlaylist: (item: PlaylistItem) => void;
  onCreatePlaylist: () => void;
  onOpenPlaylistMenu: (
    event: React.MouseEvent,
    item: PlaylistItem | null,
    sortOnly?: boolean,
  ) => void;
}

const FILTER_OPTIONS: { id: LibraryFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "playlist", label: "Playlists" },
  { id: "album", label: "Álbumes" },
  { id: "artist", label: "Artistas" },
];

function extractTrackCount(item: PlaylistItem, likedCount: number): number {
  if (item.pinnedLikes) return likedCount;
  if (!item.browseId) return item.trackIds.length;
  const match = item.subtitle.match(
    /(\d[\d.,]*)\s*(pistas|temas|canciones|tracks|songs)/i,
  );
  if (!match) return 0;
  const parsed = Number.parseInt(match[1].replace(/[.,]/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractCreator(item: PlaylistItem): string {
  const part = item.subtitle.split(/[·•]/)[0]?.trim() ?? "";
  return part ? part.toLowerCase() : item.title.toLowerCase();
}

export function LibrarySidebar({
  items,
  filter,
  onFilterChange,
  sortBy,
  pinnedIds,
  selectedId,
  activeMenuPlaylistId,
  playingPlaylistName,
  likedCount,
  connected,
  syncing,
  collapsed,
  onToggleCollapse,
  onSyncLibrary,
  onSelectPlaylist,
  onCreatePlaylist,
  onOpenPlaylistMenu,
}: LibrarySidebarProps) {
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const visibleItems = items.filter((item) => {
    if (filter === "all") return true;
    if (filter === "playlist") return item.category === "playlist" || item.category === "mix";
    if (filter === "album") return item.category === ("album" as LibraryCategory);
    return item.category === ("artist" as LibraryCategory);
  });

  const likedItems = visibleItems.filter((item) => item.pinnedLikes);
  const pinnedOrder = new Map(pinnedIds.map((id, idx) => [id, idx]));
  const userPinnedItems = visibleItems
    .filter((item) => !item.pinnedLikes && pinnedOrder.has(item.id))
    .sort((a, b) => (pinnedOrder.get(a.id) ?? 0) - (pinnedOrder.get(b.id) ?? 0));
  const restItems = visibleItems.filter(
    (item) => !item.pinnedLikes && !pinnedOrder.has(item.id),
  );

  if (sortBy === "az") {
    restItems.sort((a, b) =>
      a.title.localeCompare(b.title, "es", { sensitivity: "base" }),
    );
  } else if (sortBy === "za") {
    restItems.sort((a, b) =>
      b.title.localeCompare(a.title, "es", { sensitivity: "base" }),
    );
  } else if (sortBy === "creator") {
    restItems.sort((a, b) => {
      const byCreator = extractCreator(a).localeCompare(extractCreator(b), "es", {
        sensitivity: "base",
      });
      return byCreator !== 0
        ? byCreator
        : a.title.localeCompare(b.title, "es", { sensitivity: "base" });
    });
  } else if (sortBy === "tracks") {
    restItems.sort((a, b) => {
      const diff =
        extractTrackCount(b, likedCount) - extractTrackCount(a, likedCount);
      return diff !== 0
        ? diff
        : a.title.localeCompare(b.title, "es", { sensitivity: "base" });
    });
  }

  const orderedItems = [...likedItems, ...userPinnedItems, ...restItems];
  const currentSortOption =
    LIBRARY_SORT_OPTIONS.find((opt) => opt.id === sortBy) ?? LIBRARY_SORT_OPTIONS[0];

  return (
    <aside
      className={`glass-pane library-pane ${collapsed ? "library-pane--collapsed" : ""}`}
      aria-label="Tu Biblioteca"
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenPlaylistMenu(e, null, false);
      }}
    >
      <div className="library-header">
        {collapsed ? (
          <button
            type="button"
            className="circle-btn"
            style={{ width: 34, height: 34 }}
            title="Expandir biblioteca"
            aria-label="Expandir biblioteca"
            onClick={onToggleCollapse}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              left_panel_open
            </span>
          </button>
        ) : (
          <>
            <div className="library-title-group">
              <button
                type="button"
                className="library-collapse-btn"
                title="Minimizar biblioteca"
                aria-label="Minimizar biblioteca"
                onClick={onToggleCollapse}
              >
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  left_panel_close
                </span>
              </button>
              <h2 className="library-title">Tu Biblioteca</h2>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {connected && (
                <button
                  type="button"
                  className="circle-btn"
                  style={{ width: 26, height: 26 }}
                  title="Sincronizar biblioteca"
                  aria-label="Sincronizar biblioteca"
                  disabled={syncing}
                  onClick={onSyncLibrary}
                >
                  <span
                    className={`material-symbol ${syncing ? "spin-icon" : ""}`}
                    style={{ fontSize: 15 }}
                  >
                    sync
                  </span>
                </button>
              )}

              <button type="button" className="create-btn" onClick={onCreatePlaylist}>
                <img src={plusIcon} width={14} height={14} alt="" />
                <span>Crear</span>
              </button>
            </div>
          </>
        )}
      </div>

      {collapsed ? (
        <button
          type="button"
          className="circle-btn library-create-mini"
          title="Crear nueva playlist"
          aria-label="Crear nueva playlist"
          onClick={onCreatePlaylist}
        >
          <img src={plusIcon} width={14} height={14} alt="" />
        </button>
      ) : (
        <div className="library-controls-row">
          <div className="chip-row" role="tablist" aria-label="Filtrar biblioteca">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={filter === opt.id}
                className={`filter-chip ${filter === opt.id ? "filter-chip--active" : ""}`}
                onClick={() => onFilterChange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="library-sort-btn"
            title={`Ordenar: ${currentSortOption.label}`}
            aria-label={`Ordenar biblioteca (${currentSortOption.label})`}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              onOpenPlaylistMenu(e, null, true);
            }}
          >
            <span className="material-symbol" style={{ fontSize: 14 }}>
              swap_vert
            </span>
            <span>{currentSortOption.shortLabel}</span>
          </button>
        </div>
      )}

      <nav className="library-list scroller">
        {orderedItems.map((item) => {
          const isSelected = item.id === selectedId;
          const isMenuOpen = item.id === activeMenuPlaylistId;
          const isPinned = !item.pinnedLikes && pinnedOrder.has(item.id);
          const isPlaying = item.title === playingPlaylistName;
          const sub = item.browseId
            ? item.subtitle
            : formatPlaylistSubtitle(
                item,
                item.pinnedLikes ? likedCount : item.trackIds.length,
              );
          const thumbKey = item.thumbnailUrl ? `${item.id}:${item.thumbnailUrl}` : "";
          const showThumbImg = Boolean(item.thumbnailUrl && !failedThumbs[thumbKey]);
          const isArtist = item.category === "artist";

          return (
            <button
              key={item.id}
              type="button"
              title={`${item.title} · ${sub}`}
              aria-label={item.title}
              className={`library-item ${isSelected ? "library-item--selected" : ""} ${
                isMenuOpen ? "library-item--menu-open" : ""
              } ${collapsed ? "library-item--collapsed" : ""}`}
              onClick={() => onSelectPlaylist(item)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenPlaylistMenu(e, item, false);
              }}
            >
              <div
                className={`library-thumb ${
                  item.pinnedLikes && !showThumbImg ? "library-thumb--likes" : ""
                } ${collapsed && (isSelected || isPlaying) ? "library-thumb--active" : ""}`}
                style={{
                  ...(item.pinnedLikes && !showThumbImg
                    ? {}
                    : { background: item.coverGradient }),
                  ...(isArtist ? { borderRadius: "9999px" } : {}),
                }}
              >
                {showThumbImg ? (
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    className={`cover-img ${isArtist ? "cover-img--round" : ""}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedThumbs((prev) => ({ ...prev, [thumbKey]: true }))
                    }
                  />
                ) : item.pinnedLikes ? (
                  <span
                    className="material-symbol material-symbol--filled"
                    style={{ fontSize: 18 }}
                  >
                    favorite
                  </span>
                ) : (
                  <CoverPlaceholder size="sm" round={isArtist} />
                )}
              </div>

              {!collapsed && (
                <div className="library-meta">
                  <div className="library-name-row">
                    {isPinned && (
                      <span
                        className="material-symbol material-symbol--filled library-item__pin"
                        aria-hidden="true"
                      >
                        keep
                      </span>
                    )}
                    <span className={`library-name ${isPlaying ? "library-name--playing" : ""}`}>
                      {item.title}
                    </span>
                  </div>
                  <span className="library-sub">{sub}</span>
                </div>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
