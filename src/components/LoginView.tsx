import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import checkIcon from "../assets/icons/check.svg";
import loginIcon from "../assets/icons/login.svg";
import soniqMarkIcon from "../assets/icons/soniq-mark.svg";
import tabLocalIcon from "../assets/icons/tab-local.svg";
import tabYtmIcon from "../assets/icons/tab-ytm.svg";
import { ACCENT_PRESETS, ThemeSettings } from "../data/theme";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

interface LoginViewProps {
  theme: ThemeSettings;
  initialLocalName: string;
  authError: string | null;
  loginPending: boolean;
  onSelectPreset: (presetId: string) => void;
  onLoginGoogle: () => void;
  onEnterLocalProfile: (profileName: string, remember: boolean) => void;
}

type AccessMode = "ytm" | "local";

function withWindow(action: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  try {
    const win = getCurrentWindow();
    void action(win);
  } catch {
    // Ejecutando fuera de Tauri
  }
}

export function LoginView({
  theme,
  initialLocalName,
  authError,
  loginPending,
  onSelectPreset,
  onLoginGoogle,
  onEnterLocalProfile,
}: LoginViewProps) {
  const [mode, setMode] = useState<AccessMode>("ytm");
  const [localName, setLocalName] = useState<string>(initialLocalName);
  const [remember, setRemember] = useState<boolean>(true);
  const [isMaximized, setIsMaximized] = useState<boolean>(false);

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

  const previewPresets = ACCENT_PRESETS.slice(0, 5);
  const activePreset = ACCENT_PRESETS.find((p) => p.id === theme.presetId);
  const previewName = localName.trim() || (mode === "ytm" ? "Tu cuenta" : "Invitado");
  const previewInitial = previewName.slice(0, 1).toUpperCase();

  const handleHeaderDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    withWindow((w) => w.toggleMaximize());
  };

  return (
    <div className="login-screen">
      <header
        className="login-header"
        data-tauri-drag-region
        onDoubleClick={handleHeaderDoubleClick}
        onPointerMove={handleLiquidPointerMove}
        onPointerLeave={handleLiquidPointerLeave}
      >
        <div className="login-header__left" data-tauri-drag-region>
          <div className="login-brand-square" aria-hidden="true">
            <img src={soniqMarkIcon} width={15} height={15} alt="" />
          </div>
          <span className="brand-name">Soniq</span>
          <span className="login-badge">YouTube Music Nativo</span>
        </div>

        <div className="login-header__right">
          <span className="login-version">Uso local · v1.4</span>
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
        </div>
      </header>

      <main className="login-main scroller">
        <div className="login-grid">
          <section
            className="login-card login-preview-card"
            aria-label="Vista previa de tu entorno"
            onPointerMove={handleLiquidPointerMove}
            onPointerLeave={handleLiquidPointerLeave}
          >
            <div className="login-preview-top">
              <div className="login-preview-head">
                <span className="login-preview-label">Vista previa de tu entorno</span>
                <span className="login-privacy-pill">
                  <span className="material-symbol" style={{ fontSize: 13 }}>
                    lock
                  </span>
                  <span>Solo en este equipo</span>
                </span>
              </div>

              <div className="login-subcard login-user-card">
                <div className="login-avatar-ring">{previewInitial}</div>
                <div className="login-user-meta">
                  <div className="login-user-name">{previewName}</div>
                  <div className="login-user-sub">
                    {mode === "ytm"
                      ? "Sesión con YouTube Music"
                      : "Perfil local en este equipo"}
                  </div>
                </div>
              </div>

              <div className="login-subcard login-mini-card" aria-hidden="true">
                <div className="login-mini-row">
                  <div
                    className="login-mini-cover"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accent} 0%, ${theme.secondary} 100%)`,
                    }}
                  />
                  <div className="login-mini-meta">
                    <span className="login-mini-eyebrow">VISTA PREVIA</span>
                    <div className="login-mini-title">Nightcall (2026 Remaster)</div>
                    <div className="login-mini-artist">Kavinsky · OutRun</div>
                  </div>
                  <div className="login-mini-play">
                    <span className="material-symbol material-symbol--filled" style={{ fontSize: 18 }}>
                      play_arrow
                    </span>
                  </div>
                </div>

                <div className="login-mini-progress">
                  <div className="bar-track" style={{ cursor: "default" }}>
                    <div className="bar-fill" style={{ width: "40%" }} />
                  </div>
                  <div className="login-mini-times">
                    <span>1:42</span>
                    <span>4:18</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="login-accent-block">
              <div className="login-accent-head">
                <span className="login-accent-title">Color de acento</span>
                <span className="login-accent-name">
                  {activePreset ? activePreset.name : theme.accent.toUpperCase()}
                </span>
              </div>
              <div className="login-accent-row" role="radiogroup" aria-label="Elegir color de acento">
                {previewPresets.map((preset) => {
                  const isActive = theme.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      aria-label={preset.name}
                      title={preset.name}
                      className={`login-accent-dot ${isActive ? "login-accent-dot--active" : ""}`}
                      style={{
                        background: `linear-gradient(135deg, ${preset.accent}, ${preset.secondary})`,
                      }}
                      onClick={() => onSelectPreset(preset.id)}
                    />
                  );
                })}
              </div>
            </div>
          </section>

          <section
            className="login-card login-form-card"
            aria-label="Acceso a Soniq"
            onPointerMove={handleLiquidPointerMove}
            onPointerLeave={handleLiquidPointerLeave}
          >
            <div className="login-form-body">
              <div className="login-form-header">
                <h1 className="login-title">
                  Tu música de YouTube, en una app de escritorio real
                </h1>
                <p className="login-subtitle">
                  Conecta tu cuenta para traer tus playlists, mixes y letras sincronizadas, o crea un perfil local para personalizar tu espacio.
                </p>
              </div>

              <div className="login-tabs" role="tablist" aria-label="Modo de acceso">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "ytm"}
                  className={`login-tab ${mode === "ytm" ? "login-tab--active" : ""}`}
                  onClick={() => setMode("ytm")}
                >
                  <img src={tabYtmIcon} width={14} height={14} alt="" />
                  <span>Cuenta YouTube Music</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "local"}
                  className={`login-tab ${mode === "local" ? "login-tab--active" : ""}`}
                  onClick={() => setMode("local")}
                >
                  <img src={tabLocalIcon} width={14} height={14} alt="" />
                  <span>Perfil local rápido</span>
                </button>
              </div>

              {mode === "ytm" ? (
                <div className="login-tabpanel" role="tabpanel">
                  <div className="login-info-box">
                    <span className="material-symbol" style={{ fontSize: 20, color: "var(--accent)" }}>
                      verified_user
                    </span>
                    <div>
                      <div className="login-info-title">Acceso directo con Google</div>
                      <p className="login-info-desc">
                        Se abrirá una ventana segura en tu equipo para iniciar sesión y sincronizar tus playlists, Me gusta e historial sin servidores externos.
                      </p>
                    </div>
                  </div>

                  {authError && <div className="profile-menu__error">{authError}</div>}

                  <label className="login-checkbox">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={remember}
                      className={`login-checkbox-box ${remember ? "login-checkbox-box--checked" : ""}`}
                      onClick={() => setRemember((prev) => !prev)}
                    >
                      {remember && <img src={checkIcon} width={16} height={16} alt="" />}
                    </button>
                    <span>Recordar sesión y tema personalizado en este equipo</span>
                  </label>
                </div>
              ) : (
                <div className="login-tabpanel" role="tabpanel">
                  <label className="login-field">
                    <span className="login-field-label">Nombre de perfil local</span>
                    <input
                      type="text"
                      className="login-input"
                      placeholder="Tu nombre"
                      value={localName}
                      onChange={(e) => setLocalName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          onEnterLocalProfile(localName.trim() || "Invitado", remember);
                        }
                      }}
                    />
                    <span className="login-field-hint">
                      Visible en la barra superior y en tus playlists locales.
                    </span>
                  </label>

                  <label className="login-checkbox">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={remember}
                      className={`login-checkbox-box ${remember ? "login-checkbox-box--checked" : ""}`}
                      onClick={() => setRemember((prev) => !prev)}
                    >
                      {remember && <img src={checkIcon} width={16} height={16} alt="" />}
                    </button>
                    <span>Recordar sesión y tema personalizado en este equipo</span>
                  </label>
                </div>
              )}
            </div>

            <div className="login-footer">
              {mode === "ytm" ? (
                <button
                  type="button"
                  className="primary-cta"
                  disabled={loginPending}
                  onClick={onLoginGoogle}
                >
                  {loginPending ? (
                    <span className="material-symbol spin-icon" style={{ fontSize: 16 }}>
                      progress_activity
                    </span>
                  ) : (
                    <img src={loginIcon} width={15} height={15} alt="" />
                  )}
                  <span>{loginPending ? "Abriendo acceso…" : "Conectar y abrir reproductor"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="primary-cta"
                  onClick={() =>
                    onEnterLocalProfile(localName.trim() || "Invitado", remember)
                  }
                >
                  <img src={loginIcon} width={15} height={15} alt="" />
                  <span>Abrir en modo local</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
