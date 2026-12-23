import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import { CSSProperties, useEffect, useState } from "react";
import abbeyRoadImg from "../assets/albums/abbey-road.jpg";
import afterHoursImg from "../assets/albums/after-hours.jpg";
import atadoATuAmorImg from "../assets/albums/atado-a-tu-amor.jpg";
import californicationImg from "../assets/albums/californication.jpg";
import discoveryImg from "../assets/albums/discovery.jpg";
import dtmfImg from "../assets/albums/dtmf.jpg";
import formulaOfLoveImg from "../assets/albums/formula-of-love.jpg";
import fromZeroImg from "../assets/albums/from-zero.jpg";
import futureNostalgiaImg from "../assets/albums/future-nostalgia.jpg";
import hitMeHardAndSoftImg from "../assets/albums/hit-me-hard-and-soft.jpg";
import hybridTheoryImg from "../assets/albums/hybrid-theory.jpg";
import laTrenzaImg from "../assets/albums/la-trenza.jpg";
import losExtraterrestresImg from "../assets/albums/los-extraterrestres.jpg";
import mapOfTheSoul7Img from "../assets/albums/map-of-the-soul-7.jpg";
import sourImg from "../assets/albums/sour.jpg";
import thrillerImg from "../assets/albums/thriller.jpg";
import unVeranoSinTiImg from "../assets/albums/un-verano-sin-ti.jpg";
import { KodaMark } from "./KodaMark";
import {
  handleLiquidPointerLeave,
  handleLiquidPointerMove,
} from "../utils/liquidSpecular";

const TERMS_URL = "https://github.com/VitoNez5198/koda/blob/main/TERMS.md";

interface LoginViewProps {
  authError: string | null;
  loginPending: boolean;
  onLoginGoogle: () => void;
}

interface CollageAlbum {
  id: string;
  title: string;
  cover: string;
  left: string;
  top: string;
  width: string;
  rot: number;
  zIndex: number;
}

const COLLAGE_ALBUMS: CollageAlbum[] = [
  {
    id: "thriller",
    title: "Thriller — Michael Jackson",
    cover: thrillerImg,
    left: "47%",
    top: "17%",
    width: "15.5%",
    rot: -13,
    zIndex: 2,
  },
  {
    id: "hybrid-theory",
    title: "Hybrid Theory — Linkin Park",
    cover: hybridTheoryImg,
    left: "56%",
    top: "7%",
    width: "17.5%",
    rot: -10,
    zIndex: 4,
  },
  {
    id: "un-verano-sin-ti",
    title: "Un Verano Sin Ti — Bad Bunny",
    cover: unVeranoSinTiImg,
    left: "72%",
    top: "4%",
    width: "18%",
    rot: 11,
    zIndex: 7,
  },
  {
    id: "future-nostalgia",
    title: "Future Nostalgia — Dua Lipa",
    cover: futureNostalgiaImg,
    left: "87%",
    top: "14%",
    width: "17%",
    rot: 14,
    zIndex: 5,
  },
  {
    id: "la-trenza",
    title: "La Trenza — Mon Laferte",
    cover: laTrenzaImg,
    left: "46%",
    top: "39%",
    width: "14.5%",
    rot: -14,
    zIndex: 3,
  },
  {
    id: "hit-me-hard-and-soft",
    title: "HIT ME HARD AND SOFT — Billie Eilish",
    cover: hitMeHardAndSoftImg,
    left: "57%",
    top: "39%",
    width: "16%",
    rot: -7,
    zIndex: 5,
  },
  {
    id: "los-extraterrestres",
    title: "Los Extraterrestres — Wisin y Yandel",
    cover: losExtraterrestresImg,
    left: "69%",
    top: "36%",
    width: "15.5%",
    rot: 6,
    zIndex: 4,
  },
  {
    id: "map-of-the-soul-7",
    title: "MAP OF THE SOUL : 7 — BTS",
    cover: mapOfTheSoul7Img,
    left: "84%",
    top: "40%",
    width: "18%",
    rot: 22,
    zIndex: 6,
  },
  {
    id: "atado-a-tu-amor",
    title: "Atado a Tu Amor — Chayanne",
    cover: atadoATuAmorImg,
    left: "53%",
    top: "57%",
    width: "14%",
    rot: -16,
    zIndex: 4,
  },
  {
    id: "discovery",
    title: "Discovery — Daft Punk",
    cover: discoveryImg,
    left: "62%",
    top: "58%",
    width: "16%",
    rot: -5,
    zIndex: 6,
  },
  {
    id: "after-hours",
    title: "After Hours — The Weeknd",
    cover: afterHoursImg,
    left: "73%",
    top: "51%",
    width: "16.5%",
    rot: 5,
    zIndex: 8,
  },
  {
    id: "abbey-road",
    title: "Abbey Road — The Beatles",
    cover: abbeyRoadImg,
    left: "86%",
    top: "61%",
    width: "16.5%",
    rot: 11,
    zIndex: 7,
  },
  {
    id: "from-zero",
    title: "From Zero — Linkin Park",
    cover: fromZeroImg,
    left: "40%",
    top: "67%",
    width: "16%",
    rot: -12,
    zIndex: 6,
  },
  {
    id: "californication",
    title: "Californication — Red Hot Chili Peppers",
    cover: californicationImg,
    left: "48%",
    top: "76%",
    width: "15.5%",
    rot: 7,
    zIndex: 7,
  },
  {
    id: "sour",
    title: "SOUR — Olivia Rodrigo",
    cover: sourImg,
    left: "59%",
    top: "77%",
    width: "15.5%",
    rot: -2,
    zIndex: 10,
  },
  {
    id: "formula-of-love",
    title: "Formula of Love — TWICE",
    cover: formulaOfLoveImg,
    left: "72%",
    top: "73%",
    width: "14.5%",
    rot: 8,
    zIndex: 9,
  },
  {
    id: "dtmf",
    title: "DeBÍ TiRAR MáS FOToS — Bad Bunny",
    cover: dtmfImg,
    left: "81%",
    top: "76%",
    width: "16.5%",
    rot: -5,
    zIndex: 11,
  },
];

function withWindow(action: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  try {
    const win = getCurrentWindow();
    void action(win);
  } catch {
    // Ejecutando fuera de Tauri
  }
}

export function LoginView({
  authError,
  loginPending,
  onLoginGoogle,
}: LoginViewProps) {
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

  const handleBarDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    withWindow((w) => w.toggleMaximize());
  };

  return (
    <div className="login-stage">
      <div
        className="login-winbar"
        data-tauri-drag-region
        onDoubleClick={handleBarDoubleClick}
      >
        <div className="login-winbar__spacer" data-tauri-drag-region />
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

      <div className="login-collage" aria-hidden="true">
        {COLLAGE_ALBUMS.map((album) => {
          const style = {
            left: album.left,
            top: album.top,
            width: album.width,
            zIndex: album.zIndex,
            "--rot": `${album.rot}deg`,
          } as CSSProperties;

          return (
            <div key={album.id} className="album-sleeve" style={style}>
              <div className="album-sleeve__cover">
                <img
                  src={album.cover}
                  alt={album.title}
                  className="album-sleeve__img"
                  draggable={false}
                />
              </div>
            </div>
          );
        })}
      </div>

      <main className="login-content">
        <section
          className="login-glass-card"
          aria-label="Iniciar sesión en Koda"
          onPointerMove={handleLiquidPointerMove}
          onPointerLeave={handleLiquidPointerLeave}
        >
          <div className="login-brand-row">
            <KodaMark size={40} className="login-brand-svg" />
            <span className="login-brand-name">Koda</span>
          </div>

          <div className="login-copy">
            <h1 className="login-heading">Iniciar sesión</h1>
            <p className="login-subheading">Koda — YouTube Music Player</p>
          </div>

          <button
            type="button"
            className="google-login-btn"
            disabled={loginPending}
            onClick={onLoginGoogle}
          >
            {loginPending ? (
              <span className="material-symbol spin-icon" style={{ fontSize: 18 }}>
                progress_activity
              </span>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.28v3.12A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.12Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.12c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            <span>
              {loginPending ? "Abriendo Google…" : "Iniciar sesión con Google"}
            </span>
          </button>

          {authError && (
            <div className="login-error-banner" role="alert">
              <span
                className="material-symbol login-error-banner__icon"
                style={{ fontSize: 18 }}
                aria-hidden="true"
              >
                error
              </span>
              <span>{authError}</span>
            </div>
          )}

          <p className="login-terms">
            Al continuar, aceptas los{" "}
            <button
              type="button"
              className="login-terms__link"
              onClick={() => {
                void openUrl(TERMS_URL).catch(() => {
                  window.open(TERMS_URL, "_blank", "noopener,noreferrer");
                });
              }}
            >
              términos y condiciones
            </button>
          </p>
        </section>
      </main>
    </div>
  );
}
