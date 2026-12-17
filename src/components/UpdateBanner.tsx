import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

interface UpdateBannerProps {
  version: string;
  notes?: string;
  downloading: boolean;
  progressPct: number | null;
  error: string | null;
  onInstall: () => void;
  onDismiss: () => void;
}

export function UpdateBanner({
  version,
  notes,
  downloading,
  progressPct,
  error,
  onInstall,
  onDismiss,
}: UpdateBannerProps) {
  return (
    <aside
      className="glass-pane update-banner"
      role="status"
      aria-live="polite"
      aria-label={`Actualización disponible v${version}`}
      onPointerMove={handleLiquidPointerMove}
      onPointerLeave={handleLiquidPointerLeave}
    >
      <div className="update-banner__head">
        <div className="update-banner__icon" aria-hidden="true">
          <span className="material-symbol" style={{ fontSize: 18 }}>
            system_update
          </span>
        </div>
        <div className="update-banner__meta">
          <div className="update-banner__title">
            Actualización disponible · v{version}
          </div>
          {notes && !downloading && (
            <div className="update-banner__notes">{notes}</div>
          )}
        </div>
      </div>

      {downloading && (
        <div className="update-banner__progress-wrap">
          <div className="update-banner__progress-track">
            <div
              className="update-banner__progress-fill"
              style={{ width: `${progressPct ?? 100}%` }}
            />
          </div>
          <div className="update-banner__progress-label">
            {progressPct !== null && progressPct < 100
              ? `Descargando actualización… ${progressPct}%`
              : "Instalando y reiniciando…"}
          </div>
        </div>
      )}

      {error && <div className="update-banner__error">{error}</div>}

      <div className="update-banner__actions">
        <button
          type="button"
          className="update-banner__later"
          disabled={downloading}
          onClick={onDismiss}
        >
          Más tarde
        </button>
        <button
          type="button"
          className="primary-cta update-banner__install"
          disabled={downloading}
          onClick={onInstall}
        >
          {downloading ? "Actualizando…" : "Actualizar ahora"}
        </button>
      </div>
    </aside>
  );
}
