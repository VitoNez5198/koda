import { AppSettings, MiniPlayerStyle } from "../data/appSettings";
import { ACCENT_PRESETS, ThemeSettings } from "../data/theme";
import "../styles/mini-player-settings.css";

interface MiniPlayerSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

const STYLE_OPTIONS: {
  id: MiniPlayerStyle;
  label: string;
  dims: string;
}[] = [
  { id: "capsule", label: "Cápsula", dims: "320 × 64" },
  { id: "card", label: "Tarjeta", dims: "296 × 106" },
  { id: "cover", label: "Portada", dims: "168 × 168" },
];

export function MiniPlayerSettingsSection({
  settings,
  theme,
  onUpdateSettings,
}: MiniPlayerSettingsSectionProps) {
  const disabled = !settings.miniPlayerEnabled;
  const activeCustomPreset = ACCENT_PRESETS.find(
    (p) =>
      p.accent.toLowerCase() === settings.miniPlayerCustomAccent.toLowerCase(),
  );
  const activeAccentLabel =
    settings.miniPlayerAccentMode === "app"
      ? "Mismo que Koda"
      : activeCustomPreset
        ? activeCustomPreset.name
        : settings.miniPlayerCustomAccent.toUpperCase();

  return (
    <>
      <div className="settings-group">
        <div className="settings-row">
          <div className="settings-row__text">
            <div className="settings-row__label">
              Activar mini reproductor flotante
            </div>
            <div className="settings-row__sub">
              Aparece al minimizar Koda a la barra de tareas o bandeja y se
              oculta al restaurar la ventana
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.miniPlayerEnabled}
            aria-label="Activar mini reproductor flotante"
            className={`lg-switch ${settings.miniPlayerEnabled ? "lg-switch--on" : ""}`}
            onClick={() =>
              onUpdateSettings({
                miniPlayerEnabled: !settings.miniPlayerEnabled,
              })
            }
          >
            <span className="lg-switch__thumb" />
          </button>
        </div>

        <div className={`settings-row__text ${disabled ? "settings-row--disabled" : ""}`}>
          <div className="settings-row__label">Diseño del mini reproductor</div>
          <div className="settings-row__sub">
            Elige el formato y tamaño de la ventana flotante
          </div>
        </div>

        <div className="mp-style-grid" role="radiogroup" aria-label="Diseño del mini reproductor">
          {STYLE_OPTIONS.map((opt) => {
            const active = settings.miniPlayerStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                className={`mp-style-card ${active ? "mp-style-card--active" : ""}`}
                onClick={() => onUpdateSettings({ miniPlayerStyle: opt.id })}
              >
                <div className="mp-style-preview" aria-hidden="true">
                  {opt.id === "capsule" && (
                    <div className="mp-wire mp-wire--capsule">
                      <span className="mp-wire__thumb-sm" />
                      <div className="mp-wire__lines">
                        <span className="mp-wire__line" />
                        <span className="mp-wire__line mp-wire__line--short" />
                      </div>
                      <div className="mp-wire__eq">
                        <span style={{ height: 4 }} />
                        <span style={{ height: 8 }} />
                        <span style={{ height: 5 }} />
                      </div>
                    </div>
                  )}
                  {opt.id === "card" && (
                    <div className="mp-wire mp-wire--card">
                      <span className="mp-wire__thumb-md" />
                      <div className="mp-wire__lines">
                        <span className="mp-wire__line" />
                        <span className="mp-wire__line mp-wire__line--short" />
                      </div>
                      <span className="mp-wire__bar" />
                    </div>
                  )}
                  {opt.id === "cover" && (
                    <div className="mp-wire mp-wire--cover">
                      <div className="mp-wire__veil">
                        <span className="mp-wire__dot" />
                      </div>
                      <span className="mp-wire__bar" />
                    </div>
                  )}
                </div>

                <div className="mp-style-info">
                  <span className="mp-style-title">{opt.label}</span>
                  <span className="mp-style-dims">{opt.dims}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="settings-group">
        <div className={`settings-row ${disabled ? "settings-row--disabled" : ""}`}>
          <div className="settings-row__text">
            <div className="settings-row__label">Opacidad en reposo</div>
            <div className="settings-row__sub">
              Transparencia cuando el cursor no está encima
            </div>
          </div>
          <div className="mp-opacity-control">
            <input
              type="range"
              min={20}
              max={85}
              step={1}
              disabled={disabled}
              aria-label="Opacidad en reposo"
              className="mp-range-input"
              value={settings.miniPlayerIdleOpacity}
              onChange={(e) =>
                onUpdateSettings({
                  miniPlayerIdleOpacity: Number(e.target.value),
                })
              }
            />
            <span className="mp-opacity-value">
              {settings.miniPlayerIdleOpacity}%
            </span>
          </div>
        </div>

        <div className={`settings-row ${disabled ? "settings-row--disabled" : ""}`}>
          <div className="settings-row__text">
            <div className="settings-row__label">Portada en reposo</div>
            <div className="settings-row__sub">
              Cobra color completo automáticamente al pasar el mouse
            </div>
          </div>
          <div className="settings-segmented" role="group" aria-label="Portada en reposo">
            <button
              type="button"
              disabled={disabled}
              className={`settings-segmented__btn ${
                settings.miniPlayerIdleCover === "desaturated"
                  ? "settings-segmented__btn--active"
                  : ""
              }`}
              onClick={() =>
                onUpdateSettings({ miniPlayerIdleCover: "desaturated" })
              }
            >
              Desaturada
            </button>
            <button
              type="button"
              disabled={disabled}
              className={`settings-segmented__btn ${
                settings.miniPlayerIdleCover === "soft"
                  ? "settings-segmented__btn--active"
                  : ""
              }`}
              onClick={() => onUpdateSettings({ miniPlayerIdleCover: "soft" })}
            >
              Color suave
            </button>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group__head">
          <span className="settings-row__label">Color de énfasis</span>
          <span className="theme-popover__tag">{activeAccentLabel}</span>
        </div>

        <div className={`settings-row ${disabled ? "settings-row--disabled" : ""}`}>
          <div className="settings-row__text">
            <div className="settings-row__label">Origen del color</div>
            <div className="settings-row__sub">
              Usa el tema principal de Koda o define uno independiente
            </div>
          </div>
          <div className="settings-segmented" role="group" aria-label="Origen del color de énfasis">
            <button
              type="button"
              disabled={disabled}
              className={`settings-segmented__btn ${
                settings.miniPlayerAccentMode === "app"
                  ? "settings-segmented__btn--active"
                  : ""
              }`}
              onClick={() => onUpdateSettings({ miniPlayerAccentMode: "app" })}
            >
              Mismo que Koda
            </button>
            <button
              type="button"
              disabled={disabled}
              className={`settings-segmented__btn ${
                settings.miniPlayerAccentMode === "custom"
                  ? "settings-segmented__btn--active"
                  : ""
              }`}
              onClick={() =>
                onUpdateSettings({
                  miniPlayerAccentMode: "custom",
                  miniPlayerCustomAccent:
                    settings.miniPlayerCustomAccent || theme.accent,
                  miniPlayerCustomSecondary:
                    settings.miniPlayerCustomSecondary || theme.secondary,
                })
              }
            >
              Personalizado
            </button>
          </div>
        </div>

        {settings.miniPlayerAccentMode === "custom" && (
          <div className={disabled ? "settings-row--disabled" : ""}>
            <div className="theme-grid">
              {ACCENT_PRESETS.map((preset) => {
                const isActive =
                  settings.miniPlayerCustomAccent.toLowerCase() ===
                  preset.accent.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    className={`accent-dot ${isActive ? "accent-dot--active" : ""}`}
                    style={{
                      background: `linear-gradient(135deg, ${preset.accent}, ${preset.secondary})`,
                    }}
                    title={preset.name}
                    aria-label={preset.name}
                    onClick={() =>
                      onUpdateSettings({
                        miniPlayerCustomAccent: preset.accent,
                        miniPlayerCustomSecondary: preset.secondary,
                      })
                    }
                  />
                );
              })}
            </div>

            <div className="theme-custom-row" style={{ marginTop: 10 }}>
              <span>Color libre</span>
              <label className="color-picker-wrap">
                <span>{settings.miniPlayerCustomAccent.toUpperCase()}</span>
                <input
                  type="color"
                  disabled={disabled}
                  className="color-picker-input"
                  value={settings.miniPlayerCustomAccent}
                  onChange={(e) =>
                    onUpdateSettings({
                      miniPlayerCustomAccent: e.target.value,
                      miniPlayerCustomSecondary: e.target.value,
                    })
                  }
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
