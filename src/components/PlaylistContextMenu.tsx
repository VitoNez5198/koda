import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PlaylistItem } from "../data/mockLibrary";

export type LibrarySort = "recent" | "az" | "za" | "creator" | "tracks";

export const LIBRARY_SORT_OPTIONS: {
  id: LibrarySort;
  label: string;
  shortLabel: string;
}[] = [
  { id: "recent", label: "Recientes", shortLabel: "Recientes" },
  { id: "az", label: "Alfabético (A–Z)", shortLabel: "A–Z" },
  { id: "za", label: "Alfabético (Z–A)", shortLabel: "Z–A" },
  { id: "creator", label: "Por creador", shortLabel: "Creador" },
  { id: "tracks", label: "Más pistas", shortLabel: "Pistas" },
];

interface PlaylistContextMenuProps {
  playlist: PlaylistItem | null;
  sortOnly?: boolean;
  source?: "sidebar" | "card";
  position: { x: number; y: number };
  isPinned: boolean;
  inLibrary?: boolean;
  canRemoveFromLibrary?: boolean;
  sortBy: LibrarySort;
  connected: boolean;
  onClose: () => void;
  onOpenPlaylist?: (item: PlaylistItem) => void;
  onPlayPlaylist: (item: PlaylistItem) => void;
  onAddPlaylistToQueue: (item: PlaylistItem) => void;
  onTogglePin: (item: PlaylistItem) => void;
  onToggleLibrary?: (item: PlaylistItem) => void;
  onChangeSort: (sort: LibrarySort) => void;
  onSharePlaylist: (item: PlaylistItem) => void;
  onEditPlaylist?: (item: PlaylistItem) => void;
  onDeleteLocalPlaylist: (item: PlaylistItem) => void;
  onCreatePlaylist: () => void;
  onSyncLibrary: () => void;
}

export function PlaylistContextMenu({
  playlist,
  sortOnly = false,
  source = "sidebar",
  position,
  isPinned,
  inLibrary = false,
  canRemoveFromLibrary = false,
  sortBy,
  connected,
  onClose,
  onOpenPlaylist,
  onPlayPlaylist,
  onAddPlaylistToQueue,
  onTogglePin,
  onToggleLibrary,
  onChangeSort,
  onSharePlaylist,
  onEditPlaylist,
  onDeleteLocalPlaylist,
  onCreatePlaylist,
  onSyncLibrary,
}: PlaylistContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState(position);
  const [sortSubmenuOpen, setSortSubmenuOpen] = useState(false);
  const [submenuSide, setSubmenuSide] = useState<"right" | "left">("right");

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const margin = 12;
    const clampedX = Math.min(
      Math.max(margin, position.x),
      Math.max(margin, window.innerWidth - rect.width - margin),
    );
    const clampedY = Math.min(
      Math.max(margin, position.y),
      Math.max(margin, window.innerHeight - rect.height - margin),
    );

    setCoords({ x: clampedX, y: clampedY });
    setSubmenuSide(
      clampedX + rect.width + 232 <= window.innerWidth - margin ? "right" : "left",
    );
  }, [position, playlist, sortOnly, connected]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    const handleDismiss = () => onClose();

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleDismiss);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleDismiss);
    };
  }, [onClose]);

  const runAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  const renderSortOptions = () =>
    LIBRARY_SORT_OPTIONS.map((opt) => {
      const active = sortBy === opt.id;
      return (
        <button
          key={opt.id}
          type="button"
          role="menuitemradio"
          aria-checked={active}
          className={`menu-item menu-item--between ${active ? "menu-item--accent" : ""}`}
          onClick={() => runAndClose(() => onChangeSort(opt.id))}
        >
          <span>{opt.label}</span>
          {active && (
            <span className="material-symbol" style={{ fontSize: 17 }}>
              check
            </span>
          )}
        </button>
      );
    });

  return (
    <>
      <div
        className="context-menu-backdrop"
        aria-hidden="true"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
      />
      <div
        ref={menuRef}
        className="context-menu"
        style={{ left: coords.x, top: coords.y }}
        role="menu"
        aria-label={
          sortOnly
            ? "Ordenar biblioteca"
            : playlist
              ? `Opciones para ${playlist.title}`
              : "Opciones de biblioteca"
        }
        onContextMenu={(e) => e.preventDefault()}
      >
      {sortOnly ? (
        renderSortOptions()
      ) : playlist && source === "card" ? (
        <>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => runAndClose(() => (onOpenPlaylist ?? onPlayPlaylist)(playlist))}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              open_in_new
            </span>
            <span>Abrir</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => runAndClose(() => onPlayPlaylist(playlist))}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              play_arrow
            </span>
            <span>Reproducir</span>
          </button>

          {playlist.category !== "artist" && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(() => onAddPlaylistToQueue(playlist))}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                queue_music
              </span>
              <span>Añadir a la cola</span>
            </button>
          )}

          {!playlist.pinnedLikes && (
            <>
              <div className="context-menu__divider" />
              {canRemoveFromLibrary ? (
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item menu-item--danger"
                  onClick={() => runAndClose(() => onToggleLibrary?.(playlist))}
                >
                  <span className="material-symbol" style={{ fontSize: 18 }}>
                    bookmark_remove
                  </span>
                  <span>Quitar de Tu Biblioteca</span>
                </button>
              ) : inLibrary ? (
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item menu-item--accent"
                  disabled
                >
                  <span className="material-symbol material-symbol--filled" style={{ fontSize: 18 }}>
                    library_add_check
                  </span>
                  <span>En Tu Biblioteca</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => runAndClose(() => onToggleLibrary?.(playlist))}
                >
                  <span className="material-symbol" style={{ fontSize: 18 }}>
                    library_add
                  </span>
                  <span>Añadir a Tu Biblioteca</span>
                </button>
              )}
            </>
          )}

          {playlist.browseId && (
            <>
              <div className="context-menu__divider" />
              <button
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={() => runAndClose(() => onSharePlaylist(playlist))}
              >
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  share
                </span>
                <span>Compartir</span>
              </button>
            </>
          )}
        </>
      ) : playlist ? (
        <>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => runAndClose(() => onPlayPlaylist(playlist))}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              play_arrow
            </span>
            <span>Reproducir</span>
          </button>

          {playlist.category !== "artist" && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(() => onAddPlaylistToQueue(playlist))}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                queue_music
              </span>
              <span>Añadir a la cola</span>
            </button>
          )}

          {!playlist.pinnedLikes && (
            <button
              type="button"
              role="menuitem"
              className={`menu-item ${isPinned ? "menu-item--accent" : ""}`}
              onClick={() => runAndClose(() => onTogglePin(playlist))}
            >
              <span
                className={`material-symbol ${isPinned ? "material-symbol--filled" : ""}`}
                style={{ fontSize: 18 }}
              >
                {isPinned ? "keep_off" : "keep"}
              </span>
              <span>{isPinned ? "Desfijar" : "Fijar arriba"}</span>
            </button>
          )}

          <div className="context-menu__divider" />

          <div
            className="context-submenu-wrap"
            onMouseEnter={() => setSortSubmenuOpen(true)}
            onMouseLeave={() => setSortSubmenuOpen(false)}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={sortSubmenuOpen}
              className={`menu-item menu-item--between ${
                sortSubmenuOpen ? "menu-item--hover" : ""
              }`}
              onClick={() => setSortSubmenuOpen((prev) => !prev)}
            >
              <span className="menu-item__lead">
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  sort
                </span>
                <span>Ordenar biblioteca</span>
              </span>
              <span className="material-symbol" style={{ fontSize: 18 }}>
                chevron_right
              </span>
            </button>

            {sortSubmenuOpen && (
              <div
                className={`context-submenu context-submenu--${submenuSide}`}
                role="menu"
                aria-label="Ordenar biblioteca"
              >
                {renderSortOptions()}
              </div>
            )}
          </div>

          {(() => {
            const isEditableOwned =
              !playlist.pinnedLikes &&
              playlist.category === "playlist" &&
              (Boolean(playlist.editable) || !playlist.browseId);
            if (!playlist.browseId && !canRemoveFromLibrary && !isEditableOwned) {
              return null;
            }
            return (
              <>
                <div className="context-menu__divider" />

                {isEditableOwned && onEditPlaylist && (
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => runAndClose(() => onEditPlaylist(playlist))}
                  >
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      edit
                    </span>
                    <span>Editar playlist</span>
                  </button>
                )}

                {playlist.browseId && (
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => runAndClose(() => onSharePlaylist(playlist))}
                  >
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      share
                    </span>
                    <span>Compartir</span>
                  </button>
                )}

                {isEditableOwned ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item menu-item--danger"
                    onClick={() => runAndClose(() => onDeleteLocalPlaylist(playlist))}
                  >
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      delete
                    </span>
                    <span>Eliminar playlist</span>
                  </button>
                ) : (
                  canRemoveFromLibrary && (
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item menu-item--danger"
                      onClick={() => runAndClose(() => onToggleLibrary?.(playlist))}
                    >
                      <span className="material-symbol" style={{ fontSize: 18 }}>
                        bookmark_remove
                      </span>
                      <span>Quitar de Tu Biblioteca</span>
                    </button>
                  )
                )}
              </>
            );
          })()}
        </>
      ) : (
        <>
          {renderSortOptions()}

          <div className="context-menu__divider" />

          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => runAndClose(onCreatePlaylist)}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              add
            </span>
            <span>Nueva playlist</span>
          </button>

          {connected && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(onSyncLibrary)}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                sync
              </span>
              <span>Sincronizar biblioteca</span>
            </button>
          )}
        </>
      )}
      </div>
    </>
  );
}
