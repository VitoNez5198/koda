import { KodaMark } from "./KodaMark";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

export type ConnectionMode = "connecting" | "offline" | "needs_login";

interface ConnectionOverlayProps {
  mode: ConnectionMode;
  variant: "fullscreen" | "banner";
  asOverlay?: boolean;
  retrying: boolean;
  onRetry: () => void;
  onReconnectGoogle: () => void;
}

export function ConnectionOverlay({
  mode,
  variant,
  asOverlay = false,
  retrying,
  onRetry,
  onReconnectGoogle,
}: ConnectionOverlayProps) {
  if (variant === "banner") {
    const isNeedsLogin = mode === "needs_login";
    return (
      <div
        className="connection-banner"
        role="status"
        aria-live="polite"
      >
        {isNeedsLogin ? (
          <span
            className="material-symbol connection-banner__icon"
            style={{ fontSize: 16 }}
            aria-hidden="true"
          >
            account_circle_off
          </span>
        ) : (
          <span className="connection-banner__spinner" aria-hidden="true" />
        )}

        <span className="connection-banner__text">
          {isNeedsLogin
            ? "Tu sesión de Google expiró"
            : retrying
              ? "Reconectando con YouTube Music…"
              : "Sin conexión a internet · Reconectando…"}
        </span>

        <button
          type="button"
          className="connection-banner__btn"
          disabled={!isNeedsLogin && retrying}
          onClick={isNeedsLogin ? onReconnectGoogle : onRetry}
        >
          {isNeedsLogin ? "Reconectar" : "Reintentar"}
        </button>
      </div>
    );
  }

  const title =
    mode === "connecting"
      ? "Conectando con YouTube Music"
      : mode === "offline"
        ? "Sin conexión a internet"
        : "Sesión de Google expirada";

  const subtitle =
    mode === "connecting"
      ? "Cargando tu biblioteca y recomendaciones…"
      : mode === "offline"
        ? retrying
          ? "Reconectando con YouTube Music…"
          : "Esperando conexión para sincronizar tu música…"
        : "Vuelve a iniciar sesión para cargar tu biblioteca.";

  return (
    <div
      className={`connection-stage ${asOverlay ? "connection-stage--overlay" : ""}`}
      role="status"
      aria-live="polite"
    >
      <div
        className="glass-pane connection-card"
        onPointerMove={handleLiquidPointerMove}
        onPointerLeave={handleLiquidPointerLeave}
      >
        <div className="connection-emblem" aria-hidden="true">
          {mode !== "needs_login" && <span className="connection-ring" />}
          <KodaMark size={46} className="connection-emblem__logo" />
          {mode === "offline" && (
            <span className="connection-emblem__badge">
              <span className="material-symbol" style={{ fontSize: 15 }}>
                wifi_off
              </span>
            </span>
          )}
          {mode === "needs_login" && (
            <span className="connection-emblem__badge">
              <span className="material-symbol" style={{ fontSize: 15 }}>
                person_off
              </span>
            </span>
          )}
        </div>

        <h1 className="connection-title">{title}</h1>
        <p className="connection-sub">{subtitle}</p>

        {mode === "offline" && (
          <div className="connection-actions">
            <button
              type="button"
              className="secondary-pill-btn"
              disabled={retrying}
              onClick={onRetry}
            >
              {retrying ? "Reconectando…" : "Reintentar ahora"}
            </button>
          </div>
        )}

        {mode === "needs_login" && (
          <div className="connection-actions">
            <button
              type="button"
              className="primary-cta"
              onClick={onReconnectGoogle}
            >
              Reconectar con Google
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
