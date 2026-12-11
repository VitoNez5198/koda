import plusIcon from "../assets/icons/plus.svg";
import {
  LibraryCategory,
  PlaylistItem,
  formatPlaylistSubtitle,
} from "../data/mockLibrary";

export type LibraryFilter = "all" | "playlist" | "album";

interface LibrarySidebarProps {
  items: PlaylistItem[];
  filter: LibraryFilter;
  onFilterChange: (filter: LibraryFilter) => void;
  selectedId: string | null;
  playingPlaylistName: string;
  likedCount: number;
  connected: boolean;
  syncing: boolean;
  onSyncLibrary: () => void;
  onSelectPlaylist: (item: PlaylistItem) => void;
  onCreatePlaylist: () => void;
}

const FILTER_OPTIONS: { id: LibraryFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "playlist", label: "Playlists" },
  { id: "album", label: "Álbumes" },
];

export function LibrarySidebar({
  items,
  filter,
  onFilterChange,
  selectedId,
  playingPlaylistName,
  likedCount,
  connected,
  syncing,
  onSyncLibrary,
  onSelectPlaylist,
  onCreatePlaylist,
}: LibrarySidebarProps) {
  const visibleItems = items.filter((item) => {
    if (filter === "all") return true;
    if (filter === "playlist") return item.category === "playlist" || item.category === "mix";
    return item.category === ("album" as LibraryCategory);
  });

  return (
    <aside className="glass-pane library-pane" aria-label="Tu Biblioteca">
      <div className="library-header">
        <div className="library-title-group">
          <span className="material-symbol" aria-hidden="true">
            library_music
          </span>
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
      </div>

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

      <nav className="library-list scroller">
        {visibleItems.map((item) => {
          const isSelected = item.id === selectedId;
          const isPlaying = item.title === playingPlaylistName;
          const sub = item.browseId
            ? item.subtitle
            : formatPlaylistSubtitle(
                item,
                item.pinnedLikes ? likedCount : item.trackIds.length,
              );

          return (
            <button
              key={item.id}
              type="button"
              className={`library-item ${isSelected ? "library-item--selected" : ""}`}
              onClick={() => onSelectPlaylist(item)}
            >
              <div
                className={`library-thumb ${
                  item.pinnedLikes && !item.thumbnailUrl ? "library-thumb--likes" : ""
                }`}
                style={
                  item.pinnedLikes && !item.thumbnailUrl
                    ? undefined
                    : { background: item.coverGradient }
                }
              >
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  item.pinnedLikes && (
                    <span
                      className="material-symbol material-symbol--filled"
                      style={{ fontSize: 18 }}
                    >
                      favorite
                    </span>
                  )
                )}
              </div>

              <div className="library-meta">
                <span className={`library-name ${isPlaying ? "library-name--playing" : ""}`}>
                  {item.title}
                </span>
                <span className="library-sub">{sub}</span>
              </div>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
