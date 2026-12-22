import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PlaylistItem, Track } from "../data/mockLibrary";

interface TrackContextMenuProps {
  track: Track;
  position: { x: number; y: number };
  isLiked: boolean;
  playlists: PlaylistItem[];
  currentPlaylist?: PlaylistItem | null;
  inQueueContext?: boolean;
  onClose: () => void;
  onPlayNow: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onStartRadio?: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onToggleTrackInPlaylist: (track: Track, playlistId: string) => void;
  onCreatePlaylistWithTrack: (track: Track) => void;
  onRemoveFromCurrentPlaylist?: (track: Track, playlistId: string) => void;
  isTrackInPlaylist?: (track: Track, playlist: PlaylistItem) => boolean;
  onRemoveFromQueue?: (track: Track) => void;
  onGoToArtist?: (track: Track) => void;
  onGoToAlbum?: (track: Track) => void;
  onShowTrackInfo?: (track: Track) => void;
  onShareTrack: (track: Track) => void;
}

export function TrackContextMenu({
  track,
  position,
  isLiked,
  playlists,
  currentPlaylist,
  inQueueContext = false,
  onClose,
  onPlayNow,
  onPlayNext,
  onAddToQueue,
  onStartRadio,
  onToggleLike,
  onToggleTrackInPlaylist,
  onCreatePlaylistWithTrack,
  onRemoveFromCurrentPlaylist,
  isTrackInPlaylist,
  onRemoveFromQueue,
  onGoToArtist,
  onGoToAlbum,
  onShowTrackInfo,
  onShareTrack,
}: TrackContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState(position);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [submenuSide, setSubmenuSide] = useState<"right" | "left">("right");

  const checkIncluded = (pl: PlaylistItem) =>
    isTrackInPlaylist ? isTrackInPlaylist(track, pl) : pl.trackIds.includes(track.id);
  const editablePlaylists = playlists.filter(
    (p) =>
      !p.pinnedLikes &&
      p.category === "playlist" &&
      (Boolean(p.editable) || !p.browseId),
  );
  const canRemoveFromCurrent =
    Boolean(currentPlaylist) &&
    !currentPlaylist?.pinnedLikes &&
    currentPlaylist?.category === "playlist" &&
    (Boolean(currentPlaylist?.editable) || !currentPlaylist?.browseId) &&
    checkIncluded(currentPlaylist!) &&
    Boolean(onRemoveFromCurrentPlaylist);
  const hasArtist = Boolean(track.artist && track.artist !== "YouTube Music");
  const hasAlbum = Boolean(track.album || track.albumBrowseId || track.videoId);
  const showNavSection = Boolean(
    (onGoToArtist && hasArtist) || (onGoToAlbum && hasAlbum) || onShowTrackInfo,
  );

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
  }, [position, canRemoveFromCurrent, inQueueContext]);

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
        aria-label={`Opciones para ${track.title}`}
        onContextMenu={(e) => e.preventDefault()}
      >
      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => runAndClose(() => onPlayNow(track))}
      >
        <span className="material-symbol" style={{ fontSize: 18 }}>
          play_arrow
        </span>
        <span>Reproducir ahora</span>
      </button>

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => runAndClose(() => onPlayNext(track))}
      >
        <span className="material-symbol" style={{ fontSize: 18 }}>
          playlist_play
        </span>
        <span>Reproducir a continuación</span>
      </button>

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => runAndClose(() => onAddToQueue(track))}
      >
        <span className="material-symbol" style={{ fontSize: 18 }}>
          queue_music
        </span>
        <span>Añadir a la cola</span>
      </button>

      {onStartRadio && (
        <button
          type="button"
          role="menuitem"
          className="menu-item"
          onClick={() => runAndClose(() => onStartRadio(track))}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            radio
          </span>
          <span>Iniciar radio</span>
        </button>
      )}

      <div className="context-menu__divider" />

      <button
        type="button"
        role="menuitem"
        className={`menu-item ${isLiked ? "menu-item--accent" : ""}`}
        onClick={() => runAndClose(() => onToggleLike(track))}
      >
        <span
          className={`material-symbol ${isLiked ? "material-symbol--filled" : ""}`}
          style={{ fontSize: 18 }}
        >
          favorite
        </span>
        <span>{isLiked ? "Quitar de Me gusta" : "Agregar a Me gusta"}</span>
      </button>

      <div
        className="context-submenu-wrap"
        onMouseEnter={() => setPlaylistMenuOpen(true)}
        onMouseLeave={() => setPlaylistMenuOpen(false)}
      >
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={playlistMenuOpen}
          className={`menu-item menu-item--between ${
            playlistMenuOpen ? "menu-item--hover" : ""
          }`}
          onClick={() => setPlaylistMenuOpen((prev) => !prev)}
        >
          <span className="menu-item__lead">
            <span className="material-symbol" style={{ fontSize: 18 }}>
              playlist_add
            </span>
            <span>Agregar a playlist</span>
          </span>
          <span className="material-symbol" style={{ fontSize: 18 }}>
            chevron_right
          </span>
        </button>

        {playlistMenuOpen && (
          <div
            className={`context-submenu context-submenu--${submenuSide}`}
            role="menu"
            aria-label="Seleccionar playlist"
          >
            <div className="context-submenu__list scroller">
              {editablePlaylists.map((playlist) => {
                const included = checkIncluded(playlist);
                return (
                  <button
                    key={playlist.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={included}
                    className="menu-item menu-item--between"
                    onClick={() =>
                      runAndClose(() => onToggleTrackInPlaylist(track, playlist.id))
                    }
                  >
                    <span className="context-submenu__name">{playlist.title}</span>
                    {included && (
                      <span
                        className="material-symbol menu-item--accent"
                        style={{ fontSize: 17 }}
                      >
                        check
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="context-menu__divider" />

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(() => onCreatePlaylistWithTrack(track))}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                add
              </span>
              <span>Nueva playlist con esta pista</span>
            </button>
          </div>
        )}
      </div>

      {canRemoveFromCurrent && currentPlaylist && onRemoveFromCurrentPlaylist && (
        <button
          type="button"
          role="menuitem"
          className="menu-item menu-item--danger"
          onClick={() =>
            runAndClose(() => onRemoveFromCurrentPlaylist(track, currentPlaylist.id))
          }
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            playlist_remove
          </span>
          <span className="menu-item__truncate">
            Quitar de &ldquo;{currentPlaylist.title}&rdquo;
          </span>
        </button>
      )}

      {inQueueContext && onRemoveFromQueue && (
        <button
          type="button"
          role="menuitem"
          className="menu-item menu-item--danger"
          onClick={() => runAndClose(() => onRemoveFromQueue(track))}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            remove_from_queue
          </span>
          <span>Quitar de la cola</span>
        </button>
      )}

      {showNavSection && (
        <>
          <div className="context-menu__divider" />

          {onGoToArtist && hasArtist && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(() => onGoToArtist(track))}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                person
              </span>
              <span>Ir al artista</span>
            </button>
          )}

          {onGoToAlbum && hasAlbum && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(() => onGoToAlbum(track))}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                album
              </span>
              <span>Ir al álbum</span>
            </button>
          )}

          {onShowTrackInfo && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => runAndClose(() => onShowTrackInfo(track))}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                info
              </span>
              <span>Ver información</span>
            </button>
          )}
        </>
      )}

      <div className="context-menu__divider" />

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => runAndClose(() => onShareTrack(track))}
      >
        <span className="material-symbol" style={{ fontSize: 18 }}>
          share
        </span>
        <span>Compartir</span>
      </button>
      </div>
    </>
  );
}
