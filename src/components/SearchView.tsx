import playIcon from "../assets/icons/play.svg";
import { PlaylistItem, Track, formatTime } from "../data/mockLibrary";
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
  error: string | null;
  currentTrackId: string;
  activeMenuTrackId: string | null;
  onPlayTrack: (track: Track, contextTracks?: Track[], index?: number) => void;
  onOpenBrowseItem: (item: PlaylistItem) => void;
  onPlayBrowseItem: (item: PlaylistItem) => void;
  onOpenTrackMenu: (event: React.MouseEvent, track: Track) => void;
  onPrefetchTrack?: (track: Track) => void;
  onCancelPrefetch?: () => void;
}

const SEARCH_FILTERS: { id: SearchFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "songs", label: "Canciones" },
  { id: "albums", label: "Álbumes" },
  { id: "artists", label: "Artistas" },
  { id: "videos", label: "Videos YT" },
];

export function SearchView({
  query,
  filter,
  onFilterChange,
  results,
  loading,
  error,
  currentTrackId,
  activeMenuTrackId,
  onPlayTrack,
  onOpenBrowseItem,
  onPlayBrowseItem,
  onOpenTrackMenu,
  onPrefetchTrack,
  onCancelPrefetch,
}: SearchViewProps) {
  const songs = (results?.songs ?? []).map(dtoToTrack);
  const videos = (results?.videos ?? []).map(dtoToTrack);
  const albums = (results?.albums ?? []).map(dtoToPlaylistItem);
  const artists = results?.artists ?? [];
  const top = results?.topResult ?? null;

  const handlePlayTop = () => {
    if (top?.browseId && top.kind !== "Canción") {
      onPlayBrowseItem({
        id: top.browseId,
        browseId: top.browseId,
        title: top.title,
        subtitle: top.subtitle,
        category: top.kind === "Álbum" ? "album" : "playlist",
        coverGradient: "linear-gradient(135deg, #2b1e4a 0%, #ff4c84 100%)",
        thumbnailUrl: top.thumbnailUrl ?? undefined,
        trackIds: [],
      });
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

      const topTrack: Track = {
        id: top.videoId,
        videoId: top.videoId,
        title: top.title,
        artist: artistParts.length > 0 ? artistParts.join(" · ") : top.subtitle,
        album: "",
        durationSec,
        coverGradient: "linear-gradient(135deg, #2b1e4a 0%, #ff4c84 100%)",
        thumbnailUrl: top.thumbnailUrl ?? undefined,
        playlistName: "Búsqueda",
        lyrics: [{ timeSec: 0, text: `${top.title} — ${artistParts.length > 0 ? artistParts.join(" · ") : top.subtitle}` }],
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
                {track.thumbnailUrl && (
                  <img
                    src={track.thumbnailUrl}
                    alt=""
                    className="cover-img"
                    referrerPolicy="no-referrer"
                  />
                )}
              </div>
              <div className="track-row__info">
                <span className="track-row__title">{track.title}</span>
                <span className="track-row__artist">{track.artist}</span>
              </div>
            </div>

            <div className="track-row__actions">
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
        {cards.slice(0, 8).map((card) => (
          <button
            key={card.id}
            type="button"
            className="mix-card"
            onClick={() => onOpenBrowseItem(card)}
          >
            <div className="mix-card__cover" style={{ background: card.coverGradient }}>
              {card.thumbnailUrl && (
                <img
                  src={card.thumbnailUrl}
                  alt=""
                  className="cover-img"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
            <div>
              <h3 className="mix-card__title">{card.title}</h3>
              <span className="mix-card__sub">{card.subtitle}</span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );

  const renderArtistsGrid = (artistList: YtmCardDto[]) => (
    <section aria-label="Artistas">
      <div className="section-header">
        <h2 className="section-title">Artistas</h2>
      </div>
      <div className="mixes-grid">
        {artistList.slice(0, 8).map((artist) => (
          <button
            key={artist.id}
            type="button"
            className="mix-card"
            onClick={() => onOpenBrowseItem(dtoToPlaylistItem(artist))}
          >
            <div
              className="mix-card__cover mix-card__cover--round"
              style={{
                background: "linear-gradient(135deg, #2b1e4a 0%, #7a5afd 100%)",
              }}
            >
              {artist.thumbnailUrl && (
                <img
                  src={artist.thumbnailUrl}
                  alt=""
                  className="cover-img cover-img--round"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
            <div>
              <h3 className="mix-card__title">{artist.title}</h3>
              <span className="mix-card__sub">{artist.subtitle}</span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );

  const hasAny =
    Boolean(top) ||
    songs.length > 0 ||
    albums.length > 0 ||
    artists.length > 0 ||
    videos.length > 0;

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
          <section className="search-split-grid">
            {top && (
              <div className="search-top-col">
                <h1 className="section-title" style={{ marginBottom: 8 }}>
                  Resultado principal
                </h1>
                <article className="top-result-card">
                  <div
                    className={`top-result-avatar ${
                      top.kind === "Artista" ? "top-result-avatar--round" : ""
                    }`}
                  >
                    {top.thumbnailUrl && (
                      <img
                        src={top.thumbnailUrl}
                        alt=""
                        className="cover-img"
                        referrerPolicy="no-referrer"
                      />
                    )}
                  </div>

                  <div>
                    <h2 className="top-result-title">{top.title}</h2>
                    <div className="top-result-meta">
                      <span className="top-result-badge">{top.kind}</span>
                      <span className="top-result-sub">{top.subtitle}</span>
                    </div>
                  </div>

                  <button type="button" className="primary-cta" onClick={handlePlayTop}>
                    <img src={playIcon} width={15} height={15} alt="" />
                    <span>Reproducir</span>
                  </button>
                </article>
              </div>
            )}

            {songs.length > 0 && (
              <div className={top ? "search-songs-col" : "search-songs-col search-songs-col--full"}>
                <h2 className="section-title" style={{ marginBottom: 8 }}>
                  Canciones
                </h2>
                {renderTrackList(songs.slice(0, 4))}
              </div>
            )}
          </section>

          {albums.length > 0 && renderCardGrid(albums.slice(0, 4), "Álbumes y EPs")}
          {songs.length > 4 && (
            <section aria-label="Más canciones">
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h2 className="section-title section-title--sm">Más canciones</h2>
              </div>
              {renderTrackList(songs.slice(4, 10))}
            </section>
          )}
        </>
      )}

      {!loading && !error && hasAny && filter === "songs" && songs.length > 0 && (
        <section aria-label="Canciones">
          <h1 className="section-title" style={{ marginBottom: 12 }}>
            Canciones
          </h1>
          {renderTrackList(songs)}
        </section>
      )}

      {!loading && !error && hasAny && filter === "videos" && videos.length > 0 && (
        <section aria-label="Videos de YouTube">
          <h1 className="section-title" style={{ marginBottom: 12 }}>
            Videos YT
          </h1>
          {renderTrackList(videos)}
        </section>
      )}

      {!loading && !error && hasAny && filter === "albums" && albums.length > 0 && (
        renderCardGrid(albums, "Álbumes y EPs")
      )}

      {!loading && !error && hasAny && filter === "artists" && artists.length > 0 && (
        renderArtistsGrid(artists)
      )}
    </main>
  );
}
