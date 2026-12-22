import { useEffect, useState } from "react";
import { PlaylistItem, PlaylistPrivacy, Track } from "../data/mockLibrary";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";
import { CoverPlaceholder } from "./CoverPlaceholder";

export type PlaylistEditorModalState =
  | { mode: "create"; seedTrack?: Track | null }
  | { mode: "edit"; playlist: PlaylistItem }
  | { mode: "delete"; playlist: PlaylistItem };

interface PlaylistEditorModalProps {
  state: PlaylistEditorModalState;
  connected: boolean;
  pending: boolean;
  onClose: () => void;
  onCreate: (data: {
    title: string;
    description: string;
    privacyStatus: PlaylistPrivacy;
    seedTrack?: Track | null;
  }) => void;
  onEdit: (
    playlist: PlaylistItem,
    patch: {
      title: string;
      description: string;
      privacyStatus?: PlaylistPrivacy;
    },
  ) => void;
  onDelete: (playlist: PlaylistItem) => void;
}

const PRIVACY_OPTIONS: { id: PlaylistPrivacy; label: string }[] = [
  { id: "PRIVATE", label: "Privada" },
  { id: "UNLISTED", label: "No listada" },
  { id: "PUBLIC", label: "Pública" },
];

export function PlaylistEditorModal({
  state,
  connected,
  pending,
  onClose,
  onCreate,
  onEdit,
  onDelete,
}: PlaylistEditorModalProps) {
  const [title, setTitle] = useState(() =>
    state.mode === "edit" ? state.playlist.title : "",
  );
  const [description, setDescription] = useState(() =>
    state.mode === "edit" ? (state.playlist.description ?? "") : "",
  );
  const [privacy, setPrivacy] = useState<PlaylistPrivacy | "KEEP">(() => {
    if (state.mode === "create") return "PRIVATE";
    if (state.mode === "edit") return state.playlist.privacy ?? "KEEP";
    return "PRIVATE";
  });

  useEffect(() => {
    if (state.mode === "edit") {
      setTitle(state.playlist.title);
      setDescription(state.playlist.description ?? "");
      setPrivacy(state.playlist.privacy ?? "KEEP");
    } else if (state.mode === "create") {
      setTitle("");
      setDescription("");
      setPrivacy("PRIVATE");
    }
  }, [state]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, pending]);

  const showPrivacy =
    (state.mode === "create" && connected) ||
    (state.mode === "edit" && connected && Boolean(state.playlist.browseId));

  const trimmedTitle = title.trim();
  const canSubmit = state.mode === "delete" || trimmedTitle.length > 0;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || !canSubmit) return;

    if (state.mode === "create") {
      onCreate({
        title: trimmedTitle,
        description: description.trim(),
        privacyStatus: privacy === "KEEP" ? "PRIVATE" : privacy,
        seedTrack: state.seedTrack ?? null,
      });
      return;
    }

    if (state.mode === "edit") {
      onEdit(state.playlist, {
        title: trimmedTitle,
        description: description.trim(),
        privacyStatus: privacy === "KEEP" ? undefined : privacy,
      });
      return;
    }

    onDelete(state.playlist);
  };

  const heading =
    state.mode === "create"
      ? "Nueva playlist"
      : state.mode === "edit"
        ? "Editar playlist"
        : "Eliminar playlist";

  return (
    <div
      className="settings-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div
        className="glass-pane playlist-modal"
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onPointerMove={handleLiquidPointerMove}
        onPointerLeave={handleLiquidPointerLeave}
      >
        <div className="settings-header">
          <h3 className="settings-header__title">{heading}</h3>
          <button
            type="button"
            className="circle-btn"
            aria-label="Cerrar"
            disabled={pending}
            onClick={onClose}
          >
            <span className="material-symbol" style={{ fontSize: 18 }}>
              close
            </span>
          </button>
        </div>

        <form className="playlist-modal__form" onSubmit={handleSubmit}>
          {state.mode === "delete" ? (
            <p className="playlist-modal__message">
              {state.playlist.browseId
                ? `Se eliminará "${state.playlist.title}" de tu cuenta de YouTube Music. Esta acción no se puede deshacer.`
                : `Se eliminará "${state.playlist.title}" de tu biblioteca local.`}
            </p>
          ) : (
            <>
              {state.mode === "create" && state.seedTrack && (
                <div className="playlist-modal__seed">
                  <div
                    className="playlist-modal__seed-cover"
                    style={{ background: state.seedTrack.coverGradient }}
                  >
                    {state.seedTrack.thumbnailUrl ? (
                      <img
                        src={state.seedTrack.thumbnailUrl}
                        alt=""
                        className="cover-img"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <CoverPlaceholder size="sm" />
                    )}
                  </div>
                  <div className="playlist-modal__seed-meta">
                    <span className="playlist-modal__seed-title">
                      {state.seedTrack.title}
                    </span>
                    <span className="playlist-modal__seed-sub">
                      {state.seedTrack.artist}
                    </span>
                  </div>
                </div>
              )}

              <label className="playlist-modal__field">
                <span className="playlist-modal__label">Nombre</span>
                <input
                  type="text"
                  className="playlist-modal__input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Noche de estudio"
                  maxLength={150}
                  autoFocus
                  disabled={pending}
                />
              </label>

              <label className="playlist-modal__field">
                <span className="playlist-modal__label">Descripción</span>
                <textarea
                  className="playlist-modal__textarea"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Opcional"
                  rows={3}
                  maxLength={500}
                  disabled={pending}
                />
              </label>

              {showPrivacy && (
                <div className="playlist-modal__field">
                  <span className="playlist-modal__label">Privacidad</span>
                  <div
                    className="settings-segmented playlist-modal__privacy"
                    role="group"
                    aria-label="Privacidad de la playlist"
                  >
                    {state.mode === "edit" && !state.playlist.privacy && (
                      <button
                        type="button"
                        disabled={pending}
                        className={`settings-segmented__btn ${
                          privacy === "KEEP" ? "settings-segmented__btn--active" : ""
                        }`}
                        onClick={() => setPrivacy("KEEP")}
                      >
                        Sin cambiar
                      </button>
                    )}
                    {PRIVACY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={pending}
                        className={`settings-segmented__btn ${
                          privacy === opt.id ? "settings-segmented__btn--active" : ""
                        }`}
                        onClick={() => setPrivacy(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="playlist-modal__footer">
            <button
              type="button"
              className="secondary-pill-btn"
              disabled={pending}
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={state.mode === "delete" ? "danger-btn" : "primary-cta"}
              disabled={pending || !canSubmit}
            >
              {pending
                ? "Guardando…"
                : state.mode === "create"
                  ? "Crear"
                  : state.mode === "edit"
                    ? "Guardar"
                    : "Eliminar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
