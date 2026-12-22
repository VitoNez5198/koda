import { useEffect, useState } from "react";
import { AppSettings } from "../data/appSettings";
import { ACCENT_PRESETS, ThemeSettings } from "../data/theme";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";
import { MiniPlayerSettingsSection } from "./MiniPlayerSettingsSection";

type SettingsSection = "appearance" | "playback" | "mini-player" | "system";

interface SettingsModalProps {
  theme: ThemeSettings;
  settings: AppSettings;
  appVersion: string;
  checkingUpdate: boolean;
  onSelectPreset: (presetId: string) => void;
  onCustomAccent: (hex: string) => void;
  onToggleLiquidGlass: () => void;
  onToggleDynamicBackdrop: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onCheckUpdates: () => void;
  onClose: () => void;
}

const SECTIONS: { id: SettingsSection; label: string; icon: string }[] = [
  { id: "appearance", label: "Apariencia", icon: "palette" },
  { id: "playback", label: "Reproducción", icon: "tune" },
  { id: "mini-player", label: "Mini reproductor", icon: "picture_in_picture_alt" },
  { id: "system", label: "Sistema", icon: "desktop_windows" },
];

function SettingsSwitchRow({
  label,
  sub,
  checked,
  disabled = false,
  onToggle,
}: {
  label: string;
  sub: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={`settings-row ${disabled ? "settings-row--disabled" : ""}`}>
      <div className="settings-row__text">
        <div className="settings-row__label">{label}</div>
        <div className="settings-row__sub">{sub}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={`lg-switch ${checked ? "lg-switch--on" : ""}`}
        onClick={onToggle}
      >
        <span className="lg-switch__thumb" />
      </button>
    </div>
  );
}

export function SettingsModal({
  theme,
  settings,
  appVersion,
  checkingUpdate,
  onSelectPreset,
  onCustomAccent,
  onToggleLiquidGlass,
  onToggleDynamicBackdrop,
  onUpdateSettings,
  onCheckUpdates,
  onClose,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>("appearance");
  const activePreset = ACCENT_PRESETS.find((p) => p.id === theme.presetId);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="settings-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="glass-pane settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Configuración de Koda"
        onPointerMove={handleLiquidPointerMove}
        onPointerLeave={handleLiquidPointerLeave}
      >
        <aside className="settings-sidebar" aria-label="Secciones de configuración">
          <h2 className="settings-sidebar__title">Configuración</h2>
          <nav className="settings-nav">
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-btn ${
                  section === item.id ? "settings-nav-btn--active" : ""
                }`}
                onClick={() => setSection(item.id)}
              >
                <span className="material-symbol" style={{ fontSize: 18 }}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
          <div className="settings-sidebar__foot">Koda v{appVersion}</div>
        </aside>

        <div className="settings-content">
          <div className="settings-header">
            <h3 className="settings-header__title">
              {SECTIONS.find((s) => s.id === section)?.label}
            </h3>
            <button
              type="button"
              className="circle-btn"
              aria-label="Cerrar configuración"
              onClick={onClose}
            >
              <span className="material-symbol" style={{ fontSize: 18 }}>
                close
              </span>
            </button>
          </div>

          <div className="settings-body scroller">
            {section === "appearance" && (
              <>
                <div className="settings-group">
                  <div className="settings-group__head">
                    <span className="settings-row__label">Color de énfasis</span>
                    <span className="theme-popover__tag">
                      {activePreset ? activePreset.name : theme.accent.toUpperCase()}
                    </span>
                  </div>

                  <div className="theme-grid">
                    {ACCENT_PRESETS.map((preset) => {
                      const isActive = theme.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className={`accent-dot ${isActive ? "accent-dot--active" : ""}`}
                          style={{
                            background: `linear-gradient(135deg, ${preset.accent}, ${preset.secondary})`,
                          }}
                          title={preset.name}
                          aria-label={preset.name}
                          onClick={() => onSelectPreset(preset.id)}
                        />
                      );
                    })}
                  </div>

                  <div className="theme-custom-row">
                    <span>Color libre</span>
                    <label className="color-picker-wrap">
                      <span>{theme.accent.toUpperCase()}</span>
                      <input
                        type="color"
                        className="color-picker-input"
                        value={theme.accent}
                        onChange={(e) => onCustomAccent(e.target.value)}
                      />
                    </label>
                  </div>
                </div>

                <div className="settings-group">
                  <SettingsSwitchRow
                    label="Liquid Glass"
                    sub="Refracción y brillo especular en paneles"
                    checked={theme.liquidGlass}
                    onToggle={onToggleLiquidGlass}
                  />
                  <SettingsSwitchRow
                    label="Fondo dinámico"
                    sub="Adapta la luz ambiental a la portada actual"
                    checked={theme.dynamicBackdrop}
                    onToggle={onToggleDynamicBackdrop}
                  />
                </div>
              </>
            )}

            {section === "playback" && (
              <div className="settings-group">
                <SettingsSwitchRow
                  label="Recordar última canción y cola"
                  sub="Restaura la pista y cola anterior al abrir Koda"
                  checked={settings.rememberPlayback}
                  onToggle={() =>
                    onUpdateSettings({ rememberPlayback: !settings.rememberPlayback })
                  }
                />
                <SettingsSwitchRow
                  label="Reanudar en el segundo exacto"
                  sub="Continúa desde el minuto donde cerraste en lugar de 0:00"
                  checked={settings.rememberPosition}
                  disabled={!settings.rememberPlayback}
                  onToggle={() =>
                    onUpdateSettings({ rememberPosition: !settings.rememberPosition })
                  }
                />

                <div className="settings-row">
                  <div className="settings-row__text">
                    <div className="settings-row__label">Calidad de audio</div>
                    <div className="settings-row__sub">
                      Bitrate preferido para nuevas pistas
                    </div>
                  </div>
                  <div className="settings-segmented" role="group" aria-label="Calidad de audio">
                    <button
                      type="button"
                      className={`settings-segmented__btn ${
                        settings.audioQuality === "256"
                          ? "settings-segmented__btn--active"
                          : ""
                      }`}
                      onClick={() => onUpdateSettings({ audioQuality: "256" })}
                    >
                      Alta (256 kbps)
                    </button>
                    <button
                      type="button"
                      className={`settings-segmented__btn ${
                        settings.audioQuality === "128"
                          ? "settings-segmented__btn--active"
                          : ""
                      }`}
                      onClick={() => onUpdateSettings({ audioQuality: "128" })}
                    >
                      Ahorro (128 kbps)
                    </button>
                  </div>
                </div>

                <SettingsSwitchRow
                  label="Abrir vista grande al reproducir"
                  sub="Expande el reproductor al elegir una canción"
                  checked={settings.autoOpenExpanded}
                  onToggle={() =>
                    onUpdateSettings({ autoOpenExpanded: !settings.autoOpenExpanded })
                  }
                />
              </div>
            )}

            {section === "mini-player" && (
              <MiniPlayerSettingsSection
                settings={settings}
                theme={theme}
                onUpdateSettings={onUpdateSettings}
              />
            )}

            {section === "system" && (
              <>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="settings-row__text">
                      <div className="settings-row__label">Al minimizar la ventana</div>
                      <div className="settings-row__sub">
                        Al cerrar siempre se sale de Koda
                      </div>
                    </div>
                    <div className="settings-segmented" role="group" aria-label="Al minimizar la ventana">
                      <button
                        type="button"
                        className={`settings-segmented__btn ${
                          !settings.minimizeToTray ? "settings-segmented__btn--active" : ""
                        }`}
                        onClick={() => onUpdateSettings({ minimizeToTray: false })}
                      >
                        Barra de tareas
                      </button>
                      <button
                        type="button"
                        className={`settings-segmented__btn ${
                          settings.minimizeToTray ? "settings-segmented__btn--active" : ""
                        }`}
                        onClick={() => onUpdateSettings({ minimizeToTray: true })}
                      >
                        Bandeja del sistema
                      </button>
                    </div>
                  </div>

                  <SettingsSwitchRow
                    label="Iniciar con Windows"
                    sub="Abre Koda automáticamente al encender tu PC"
                    checked={settings.startWithWindows}
                    onToggle={() =>
                      onUpdateSettings({
                        startWithWindows: !settings.startWithWindows,
                      })
                    }
                  />
                  <SettingsSwitchRow
                    label="Iniciar minimizado"
                    sub="Arranca oculto en la bandeja al iniciar Windows"
                    checked={settings.startMinimized}
                    disabled={!settings.startWithWindows}
                    onToggle={() =>
                      onUpdateSettings({
                        startMinimized: !settings.startMinimized,
                      })
                    }
                  />
                </div>

                <div className="settings-group">
                  <SettingsSwitchRow
                    label="Buscar actualizaciones al iniciar"
                    sub="Comprueba nuevas versiones en segundo plano"
                    checked={settings.autoCheckUpdates}
                    onToggle={() =>
                      onUpdateSettings({
                        autoCheckUpdates: !settings.autoCheckUpdates,
                      })
                    }
                  />

                  <div className="settings-row">
                    <div className="settings-row__text">
                      <div className="settings-row__label">Versión instalada</div>
                      <div className="settings-row__sub">Koda v{appVersion}</div>
                    </div>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={checkingUpdate}
                      onClick={onCheckUpdates}
                    >
                      <span
                        className={`material-symbol ${checkingUpdate ? "spin-icon" : ""}`}
                        style={{ fontSize: 16 }}
                      >
                        {checkingUpdate ? "progress_activity" : "system_update"}
                      </span>
                      <span>
                        {checkingUpdate ? "Buscando…" : "Buscar actualizaciones"}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
