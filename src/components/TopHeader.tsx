import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import backIcon from "../assets/icons/back.svg";
import forwardIcon from "../assets/icons/forward.svg";
import paletteIcon from "../assets/icons/palette.svg";
import { ACCENT_PRESETS, ThemeSettings } from "../data/theme";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

export interface YtmAccount {
  connected: boolean;
  name: string;
  email: string;
  avatarUrl: string | null;
}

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
  onToggleLiquidGlass: () => void;
  account: YtmAccount;
  authError: string | null;
  onLoginGoogle: (forceChooseAccount: boolean) => void;
  onLogout: () => void;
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
  onToggleLiquidGlass,
  account,
  authError,
  onLoginGoogle,
  onLogout,
}: TopHeaderProps) {
  const [themeOpen, setThemeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const rightAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    try {
      const win = getCurrentWindow();
      void win.isMaximized().then(setIsMaximized).catch(() => {});
      void win
        .onResized(async () => {
          try {
            setIsMaximized(await win.isMaximized());
          } catch {
            // Ignorar si la ventana se cerró
          }
        })
        .then((fn) => {
          unlisten = fn;
        });
    } catch {
      // Ejecutando fuera de Tauri
    }
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!themeOpen && !profileOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (rightAreaRef.current && !rightAreaRef.current.contains(event.target as Node)) {
        setThemeOpen(false);
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setThemeOpen(false);
        setProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [themeOpen, profileOpen]);

  const activePreset = ACCENT_PRESETS.find((p) => p.id === theme.presetId);
  const displayName = account.connected ? account.name : "Iniciar sesión";
  const initial = (account.name || "S").slice(0, 1).toUpperCase();

  const handleHeaderDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("button, input, label, [role='menu'], [role='dialog']")) {
      return;
    }
    withWindow((w) => w.toggleMaximize());
  };

  return (
    <header
      className="top-header"
      data-tauri-drag-region
      onDoubleClick={handleHeaderDoubleClick}
      onPointerMove={handleLiquidPointerMove}
      onPointerLeave={handleLiquidPointerLeave}
    >
      <div className="header-left" data-tauri-drag-region>
        <div className="brand-mark" data-tauri-drag-region>
          <span className="brand-icon" aria-hidden="true">
            <span className="brand-bar brand-bar--1" />
            <span className="brand-bar brand-bar--2" />
            <span className="brand-bar brand-bar--3" />
          </span>
          <span className="brand-name">Soniq</span>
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

        <div
          className="status-pill"
          title={
            account.connected
              ? `Conectado como ${account.name}`
              : "Inicia sesión con tu cuenta de Google"
          }
        >
          <span className={`status-dot ${account.connected ? "" : "status-dot--idle"}`} />
          <span>{account.connected ? "YT Music" : "Sin cuenta"}</span>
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

      <div className="header-right" ref={rightAreaRef}>
        <button
          type="button"
          className={`theme-trigger ${themeOpen ? "theme-trigger--open" : ""}`}
          onClick={() => {
            setProfileOpen(false);
            setThemeOpen((prev) => !prev);
          }}
          aria-expanded={themeOpen}
        >
          <img src={paletteIcon} width={14} height={14} alt="" />
          <span>Tema</span>
          <span className="theme-swatch-mini" />
        </button>

        <button
          type="button"
          className={`profile-pill ${profileOpen ? "profile-pill--open" : ""}`}
          onClick={() => {
            setThemeOpen(false);
            setProfileOpen((prev) => !prev);
          }}
          aria-expanded={profileOpen}
          aria-haspopup="menu"
        >
          {account.connected && account.avatarUrl ? (
            <img
              src={account.avatarUrl}
              alt=""
              className="profile-avatar-img"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="profile-avatar">
              {account.connected ? (
                initial
              ) : (
                <span className="material-symbol" style={{ fontSize: 16 }}>
                  person
                </span>
              )}
            </span>
          )}
          <span className="profile-name">{displayName}</span>
          <span
            className={`material-symbol profile-chevron ${
              profileOpen ? "profile-chevron--open" : ""
            }`}
            aria-hidden="true"
          >
            expand_more
          </span>
        </button>

        <div className="win-divider" aria-hidden="true" />

        <div className="win-controls" aria-label="Controles de ventana">
          <button
            type="button"
            className="win-btn"
            title="Minimizar"
            aria-label="Minimizar ventana"
            onClick={() => withWindow((w) => w.minimize())}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1 5h8" stroke="currentColor" strokeWidth="1.1" />
            </svg>
          </button>

          <button
            type="button"
            className="win-btn"
            title={isMaximized ? "Restaurar" : "Maximizar"}
            aria-label={isMaximized ? "Restaurar ventana" : "Maximizar ventana"}
            onClick={() => withWindow((w) => w.toggleMaximize())}
          >
            {isMaximized ? (
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path
                  d="M2.5 3.5h4.5v4.5H2.5zM3.5 3.5V2h4.5v4.5H7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.05"
                />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <rect
                  x="1.5"
                  y="1.5"
                  width="7"
                  height="7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.05"
                />
              </svg>
            )}
          </button>

          <button
            type="button"
            className="win-btn win-btn--close"
            title="Cerrar"
            aria-label="Cerrar ventana"
            onClick={() => withWindow((w) => w.close())}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path
                d="M1.5 1.5l7 7M8.5 1.5l-7 7"
                stroke="currentColor"
                strokeWidth="1.15"
              />
            </svg>
          </button>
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

            <div className="theme-toggle-row">
              <div>
                <div className="theme-toggle-label">Liquid Glass</div>
                <div className="theme-toggle-sub">Refracción y brillo especular</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={theme.liquidGlass}
                aria-label="Activar o desactivar Liquid Glass"
                className={`lg-switch ${theme.liquidGlass ? "lg-switch--on" : ""}`}
                onClick={onToggleLiquidGlass}
              >
                <span className="lg-switch__thumb" />
              </button>
            </div>
          </div>
        )}

        {profileOpen && (
          <div className="profile-menu" role="menu" aria-label="Menú de cuenta">
            <div className="profile-menu__head">
              {account.connected && account.avatarUrl ? (
                <img
                  src={account.avatarUrl}
                  alt=""
                  className="profile-menu__avatar-img"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="profile-menu__avatar">
                  {account.connected ? (
                    initial
                  ) : (
                    <span className="material-symbol" style={{ fontSize: 20 }}>
                      person
                    </span>
                  )}
                </div>
              )}
              <div className="profile-menu__meta">
                <div className="profile-menu__name">{account.name}</div>
                <div className="profile-menu__email">
                  {account.connected
                    ? account.email || "Conectado a YouTube Music"
                    : "Sin cuenta de YouTube Music"}
                </div>
              </div>
            </div>

            {authError && <div className="profile-menu__error">{authError}</div>}

            <div className="profile-menu__actions">
              {!account.connected ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item menu-item--primary"
                    onClick={() => {
                      setProfileOpen(false);
                      onLoginGoogle(false);
                    }}
                  >
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      login
                    </span>
                    <span>Iniciar sesión con Google</span>
                  </button>
                  <p className="profile-menu__hint">
                    Abre el acceso nativo de YouTube Music en tu equipo.
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => {
                      setProfileOpen(false);
                      onLoginGoogle(true);
                    }}
                  >
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      switch_account
                    </span>
                    <span>Cambiar cuenta de Google</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item menu-item--danger"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                  >
                    <span className="material-symbol" style={{ fontSize: 18 }}>
                      logout
                    </span>
                    <span>Cerrar sesión</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
