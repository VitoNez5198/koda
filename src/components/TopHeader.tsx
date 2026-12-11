import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import backIcon from "../assets/icons/back.svg";
import forwardIcon from "../assets/icons/forward.svg";
import paletteIcon from "../assets/icons/palette.svg";
import { ACCENT_PRESETS, ThemeSettings } from "../data/theme";

interface TopHeaderProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onGoHome: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  theme: ThemeSettings;
  onSelectPreset: (presetId: string) => void;
  onCustomAccent: (hex: string) => void;
  profileName: string;
}

function withWindow(action: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  try {
    const win = getCurrentWindow();
    void action(win);
  } catch {
    // Ejecutando fuera de Tauri
  }
}

export function TopHeader({
  searchQuery,
  onSearchChange,
  searchInputRef,
  onGoHome,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  theme,
  onSelectPreset,
  onCustomAccent,
  profileName,
}: TopHeaderProps) {
  const [themeOpen, setThemeOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!themeOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setThemeOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [themeOpen]);

  const activePreset = ACCENT_PRESETS.find((p) => p.id === theme.presetId);

  return (
    <header className="top-header" data-tauri-drag-region>
      <div className="header-left">
        <div className="window-controls" aria-label="Controles de ventana">
          <button
            type="button"
            className="win-dot win-dot--close"
            title="Cerrar"
            aria-label="Cerrar ventana"
            onClick={() => withWindow((w) => w.close())}
          />
          <button
            type="button"
            className="win-dot win-dot--min"
            title="Minimizar"
            aria-label="Minimizar ventana"
            onClick={() => withWindow((w) => w.minimize())}
          />
          <button
            type="button"
            className="win-dot win-dot--max"
            title="Maximizar"
            aria-label="Maximizar ventana"
            onClick={() => withWindow((w) => w.toggleMaximize())}
          />
        </div>

        <div className="history-nav">
          <button
            type="button"
            className="circle-btn"
            aria-label="Atrás"
            disabled={!canGoBack}
            onClick={onBack}
          >
            <img src={backIcon} width={15} height={15} alt="" />
          </button>
          <button
            type="button"
            className="circle-btn"
            aria-label="Adelante"
            disabled={!canGoForward}
            onClick={onForward}
          >
            <img src={forwardIcon} width={15} height={15} alt="" />
          </button>
        </div>

        <div className="status-pill" title="Motor listo para YouTube Music">
          <span className="status-dot" />
          <span>YT Music</span>
        </div>
      </div>

      <div className="header-center">
        <button
          type="button"
          className="home-btn home-btn--active"
          aria-label="Inicio"
          title="Inicio"
          onClick={onGoHome}
        >
          <span className="material-symbol" style={{ fontSize: 18 }}>
            home
          </span>
        </button>

        <label className="search-field">
          <span className="material-symbol search-field__icon" aria-hidden="true">
            search
          </span>
          <input
            ref={searchInputRef}
            type="text"
            className="search-field__input"
            placeholder="¿Qué quieres reproducir?"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-field__clear"
              aria-label="Limpiar búsqueda"
              onClick={() => onSearchChange("")}
            >
              <span className="material-symbol" style={{ fontSize: 16 }}>
                close
              </span>
            </button>
          )}
        </label>
      </div>

      <div className="header-right" ref={popoverRef}>
        <button
          type="button"
          className={`theme-trigger ${themeOpen ? "theme-trigger--open" : ""}`}
          onClick={() => setThemeOpen((prev) => !prev)}
          aria-expanded={themeOpen}
        >
          <img src={paletteIcon} width={14} height={14} alt="" />
          <span>Tema</span>
          <span className="theme-swatch-mini" />
        </button>

        <div className="profile-pill" title={`Perfil local: ${profileName}`}>
          <span className="profile-avatar">{profileName.slice(0, 1).toUpperCase()}</span>
          <span>{profileName}</span>
        </div>

        {themeOpen && (
          <div className="theme-popover" role="dialog" aria-label="Color de acento">
            <div className="theme-popover__head">
              <h3 className="theme-popover__title">Color de acento</h3>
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
        )}
      </div>
    </header>
  );
}
