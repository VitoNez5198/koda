import { useMemo, useState } from "react";
import playIcon from "../assets/icons/play.svg";
import { Track, formatTime, isTrackLiked } from "../data/mockLibrary";
import { HistorySection } from "../services/ytmusic";
import { CoverPlaceholder } from "./CoverPlaceholder";

interface HistoryViewProps {
  sections: HistorySection[];
  loading: boolean;
  error: string | null;
  connected: boolean;
  currentTrackId: string;
  likedSet: Set<string>;
  activeMenuTrackId: string | null;
  onConnectAccount: () => void;
  onRefresh: () => void;
  onBackToHome: () => void;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onToggleLike: (track: Track) => void;
  onOpenTrackMenu: (event: React.MouseEvent, track: Track) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

export function HistoryView({
  sections,
  loading,
  error,
  connected,
  currentTrackId,
  likedSet,
  activeMenuTrackId,
  onConnectAccount,
  onRefresh,
  onBackToHome,
  onPlayTrack,
  onToggleLike,
  onOpenTrackMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: HistoryViewProps) {
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const markThumbFailed = (key: string) =>
    setFailedThumbs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  const allTracks = useMemo(
    () => sections.flatMap((section) => section.tracks),
    [sections],
  );

  return (
    <main className="glass-pane center-pane scroller">
      <section className="history-view-header" aria-label="Historial reciente">
        <div className="hero-eyebrow">
          {connected ? "YOUTUBE MUSIC" : "MODO LOCAL"}
        </div>
        <h1 className="playlist-view-title">Historial reciente</h1>
        <p className="hero-subtitle">
          {!connected
            ? "Conecta tu cuenta de Google para ver tu historial real de YouTube Music."
            : loading && allTracks.length === 0
              ? "Cargando historial desde YouTube Music…"
              : allTracks.length > 0
                ? `${allTracks.length} ${allTracks.length === 1 ? "canción escuchada" : "canciones escuchadas"}`
                : "Todavía no hay reproducciones en tu historial."}
        </p>

        <div className="history-view-actions">
          <button
            type="button"
            className="primary-cta"
            disabled={allTracks.length === 0}
            onClick={() => {
              if (allTracks[0]) {
                onPlayTrack(allTracks[0], allTracks, 0);
              }
            }}
          >
            <img src={playIcon} width={15} height={15} alt="" />
            <span>Reproducir todo</span>
          </button>

          {connected ? (
            <button
              type="button"
              className="secondary-pill-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              disabled={loading}
              onClick={onRefresh}
            >
              <span
                className={`material-symbol ${loading ? "spin-icon" : ""}`}
                style={{ fontSize: 16 }}
              >
                sync
              </span>
              <span>Actualizar</span>
            </button>
          ) : (
            <button
              type="button"
              className="secondary-pill-btn"
              onClick={onConnectAccount}
            >
              Conectar cuenta de Google
            </button>
          )}

          <button type="button" className="secondary-pill-btn" onClick={onBackToHome}>
            Volver a Inicio
          </button>
        </div>
      </section>

      {!connected ? (
        <div className="empty-state-card">
          <span className="material-symbol" style={{ fontSize: 30 }}>
            history
          </span>
          <p>Inicia sesión con Google para sincronizar tu historial reciente.</p>
        </div>
      ) : error && allTracks.length === 0 ? (
        <div className="empty-state-card">
          <span className="material-symbol" style={{ fontSize: 30 }}>
            error_outline
          </span>
          <p>{error}</p>
        </div>
      ) : loading && allTracks.length === 0 ? (
        <div className="empty-state-card">
          <span className="material-symbol spin-icon" style={{ fontSize: 26 }}>
            progress_activity
          </span>
          <p>Obteniendo historial de YouTube Music…</p>
        </div>
      ) : sections.length === 0 ? (
        <div className="empty-state-card">
          <span className="material-symbol" style={{ fontSize: 30 }}>
            queue_music
          </span>
          <p>No encontramos canciones recientes en tu cuenta.</p>
        </div>
      ) : (
        sections.map((section, sectionIdx) => (
          <section
            key={`${section.title}-${sectionIdx}`}
            className="history-section"
            aria-label={section.title}
          >
            <div className="history-section__head">
              <h2 className="section-title section-title--sm">{section.title}</h2>
              <span className="history-section__count">
                {section.tracks.length}{" "}
                {section.tracks.length === 1 ? "tema" : "temas"}
              </span>
            </div>

            <div className="recent-list">
              {section.tracks.map((track, rowIdx) => {
                const isActive = track.id === currentTrackId;
                const isLiked = isTrackLiked(likedSet, track);
                const isMenuOpen = track.id === activeMenuTrackId;
                const thumbKey = `hist:${sectionIdx}:${track.id}:${track.thumbnailUrl ?? ""}`;
                const showImg = Boolean(track.thumbnailUrl && !failedThumbs[thumbKey]);

                return (
                  <div
                    key={`${sectionIdx}-${track.id}-${rowIdx}`}
                    role="button"
                    tabIndex={0}
                    className={`track-row ${isActive ? "track-row--active" : ""} ${
                      isMenuOpen ? "track-row--menu-open" : ""
                    }`}
                    onClick={() => onPlayTrack(track)}
                    onMouseDown={() => onPrefetchTrack?.(track)}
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
                    <div className="track-row__left">
                      <span className="track-row__index">{rowIdx + 1}</span>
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
                        <span
                          className="material-symbol material-symbol--filled"
                          style={{ fontSize: 16 }}
                        >
                          play_arrow
                        </span>
                        <span className="material-symbol" style={{ fontSize: 16 }}>
                          graphic_eq
                        </span>
                      </span>
                      <button
                        type="button"
                        className={`track-like-btn ${isLiked ? "track-like-btn--active" : ""}`}
                        aria-label={
                          isLiked
                            ? `Quitar ${track.title} de Me gusta`
                            : `Guardar ${track.title} en Me gusta`
                        }
                        title={isLiked ? "Quitar de Me gusta" : "Guardar en Me gusta"}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLike(track);
                        }}
                      >
                        <span
                          className={`material-symbol ${
                            isLiked ? "material-symbol--filled" : ""
                          }`}
                          style={{ fontSize: 17 }}
                        >
                          favorite
                        </span>
                      </button>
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
          </section>
        ))
      )}
    </main>
  );
}
