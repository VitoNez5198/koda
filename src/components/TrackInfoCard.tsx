import { useEffect, useRef } from "react";
import { Track, formatTime, getTrackShareUrl } from "../data/mockLibrary";
import { YtmTrackInfo } from "../services/ytmusic";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

interface TrackInfoCardProps {
  track: Track;
  info: YtmTrackInfo | null;
  loading: boolean;
  qualityLabel?: string;
  variant: "popover" | "modal";
  ignoreOutsideRef?: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onGoToArtist: (track: Track, browseId?: string, name?: string) => void;
  onGoToAlbum: (track: Track, browseId?: string, name?: string) => void;
  onOpenExternalUrl: (url: string) => void;
}

export function TrackInfoCard({
  track,
  info,
  loading,
  qualityLabel,
  variant,
  ignoreOutsideRef,
  onClose,
  onGoToArtist,
  onGoToAlbum,
  onOpenExternalUrl,
}: TrackInfoCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };

    const handleMouseDown = (event: MouseEvent) => {
      if (variant !== "popover") return;
      const target = event.target as Node;
      if (cardRef.current?.contains(target)) return;
      if (ignoreOutsideRef?.current?.contains(target)) return;
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [ignoreOutsideRef, onClose, variant]);

  const title = info?.title || track.title;
  const artistName = info?.artistName || track.artist || "YouTube Music";
  const primaryArtistId = info?.artistBrowseId ?? track.artistBrowseId;
  const albumName = info?.albumName ?? (track.album || null);
  const albumBrowseId = info?.albumBrowseId ?? track.albumBrowseId ?? undefined;
  const durationSec = info?.durationSec || track.durationSec;
  const trackUrl = info?.trackUrl || getTrackShareUrl(track);
  const canOpenArtist = artistName !== "YouTube Music" || Boolean(primaryArtistId);
  const canOpenAlbum = Boolean(albumName || albumBrowseId);

  const artistsList =
    info && info.artists.length > 0
      ? info.artists
      : [{ name: artistName, browseId: primaryArtistId ?? null, url: null }];

  const cardContent = (
    <div
      ref={cardRef}
      className={`glass-pane track-info-card ${
        variant === "popover" ? "track-info-popover" : "track-info-modal"
      }`}
      role="dialog"
      aria-label={`Información de ${title}`}
      onPointerMove={handleLiquidPointerMove}
      onPointerLeave={handleLiquidPointerLeave}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="track-info-header">
        <div
          className="track-info-cover"
          style={{ background: track.coverGradient }}
        >
          {track.thumbnailUrl && (
            <img
              src={track.thumbnailUrl}
              alt=""
              className="cover-img"
              referrerPolicy="no-referrer"
            />
          )}
        </div>

        <div className="track-info-head-meta">
          <div className="track-info-eyebrow">Información de la pista</div>
          <h3 className="track-info-title">{title}</h3>
          <div className="track-info-sub">{artistName}</div>
        </div>

        <button
          type="button"
          className="track-info-close-btn"
          aria-label="Cerrar información"
          onClick={onClose}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            close
          </span>
        </button>
      </div>

      <div className="track-info-pills">
        {info?.genre && (
          <span className="track-info-pill track-info-pill--accent">
            <span className="material-symbol" style={{ fontSize: 13 }}>
              music_note
            </span>
            <span>{info.genre}</span>
          </span>
        )}
        {info?.year && <span className="track-info-pill">{info.year}</span>}
        {durationSec > 0 && (
          <span className="track-info-pill">{formatTime(durationSec)}</span>
        )}
        {qualityLabel && (
          <span className="track-info-pill">{qualityLabel}</span>
        )}
      </div>

      {loading && !info && (
        <div className="track-info-loading">
          <span className="material-symbol spin-icon" style={{ fontSize: 16 }}>
            progress_activity
          </span>
          <span>Cargando detalles del artista, álbum y género…</span>
        </div>
      )}

      <div className="track-info-sections">
        {canOpenArtist && (
          <div className="track-info-section">
            <div className="track-info-label">Artista</div>
            <div className="track-info-link-wrap">
              <button
                type="button"
                className="track-info-link-row"
                onClick={() =>
                  onGoToArtist(
                    track,
                    artistsList[0]?.browseId ?? primaryArtistId,
                    artistsList[0]?.name ?? artistName,
                  )
                }
              >
                <div className="track-info-entity-thumb track-info-entity-thumb--round">
                  {info?.artistThumbnailUrl ? (
                    <img
                      src={info.artistThumbnailUrl}
                      alt=""
                      className="cover-img"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      person
                    </span>
                  )}
                </div>

                <div className="track-info-entity-meta">
                  <div className="track-info-entity-title">
                    {artistsList[0]?.name || artistName}
                  </div>
                  <div className="track-info-entity-sub">
                    {info?.artistSubtitle || "Abrir página del artista en Koda"}
                  </div>
                </div>

                <span
                  className="material-symbol track-info-chevron"
                  style={{ fontSize: 18 }}
                >
                  chevron_right
                </span>
              </button>

              {info?.artistUrl && (
                <button
                  type="button"
                  className="track-info-ext-btn"
                  title="Abrir artista en YouTube Music"
                  aria-label="Abrir artista en YouTube Music"
                  onClick={() => onOpenExternalUrl(info.artistUrl!)}
                >
                  <span className="material-symbol" style={{ fontSize: 16 }}>
                    open_in_new
                  </span>
                </button>
              )}
            </div>

            {artistsList.length > 1 && (
              <div className="track-info-artist-chips">
                {artistsList.map((art, idx) => (
                  <button
                    key={`${art.name}-${idx}`}
                    type="button"
                    className="track-info-artist-chip"
                    onClick={() =>
                      onGoToArtist(track, art.browseId ?? undefined, art.name)
                    }
                  >
                    <span>{art.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {canOpenAlbum && (
          <div className="track-info-section">
            <div className="track-info-label">Álbum</div>
            <div className="track-info-link-wrap">
              <button
                type="button"
                className="track-info-link-row"
                onClick={() =>
                  onGoToAlbum(track, albumBrowseId, albumName ?? undefined)
                }
              >
                <div
                  className="track-info-entity-thumb"
                  style={{ background: track.coverGradient }}
                >
                  {info?.albumThumbnailUrl || track.thumbnailUrl ? (
                    <img
                      src={info?.albumThumbnailUrl || track.thumbnailUrl}
                      alt=""
                      className="cover-img"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      album
                    </span>
                  )}
                </div>

                <div className="track-info-entity-meta">
                  <div className="track-info-entity-title">
                    {albumName || "Ver álbum"}
                  </div>
                  <div className="track-info-entity-sub">
                    {info?.albumSubtitle || "Abrir álbum en Koda"}
                  </div>
                </div>

                <span
                  className="material-symbol track-info-chevron"
                  style={{ fontSize: 18 }}
                >
                  chevron_right
                </span>
              </button>

              {info?.albumUrl && (
                <button
                  type="button"
                  className="track-info-ext-btn"
                  title="Abrir álbum en YouTube Music"
                  aria-label="Abrir álbum en YouTube Music"
                  onClick={() => onOpenExternalUrl(info.albumUrl!)}
                >
                  <span className="material-symbol" style={{ fontSize: 16 }}>
                    open_in_new
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {info?.artistBio && (
          <div className="track-info-section">
            <div className="track-info-label">Sobre el artista</div>
            <p className="track-info-bio">{info.artistBio}</p>
          </div>
        )}
      </div>

      <div className="track-info-footer">
        {canOpenArtist && (
          <button
            type="button"
            className="track-info-footer-btn"
            onClick={() =>
              onGoToArtist(
                track,
                artistsList[0]?.browseId ?? primaryArtistId,
                artistsList[0]?.name ?? artistName,
              )
            }
          >
            <span className="material-symbol" style={{ fontSize: 15 }}>
              person
            </span>
            <span>Ir al artista</span>
          </button>
        )}

        {canOpenAlbum && (
          <button
            type="button"
            className="track-info-footer-btn"
            onClick={() =>
              onGoToAlbum(track, albumBrowseId, albumName ?? undefined)
            }
          >
            <span className="material-symbol" style={{ fontSize: 15 }}>
              album
            </span>
            <span>Ir al álbum</span>
          </button>
        )}

        <button
          type="button"
          className="track-info-footer-btn track-info-footer-btn--ext"
          onClick={() => onOpenExternalUrl(trackUrl)}
        >
          <span className="material-symbol" style={{ fontSize: 15 }}>
            open_in_new
          </span>
          <span>YouTube Music</span>
        </button>
      </div>
    </div>
  );

  if (variant === "modal") {
    return (
      <div className="track-info-modal-backdrop" onClick={onClose}>
        {cardContent}
      </div>
    );
  }

  return cardContent;
}
