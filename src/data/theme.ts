export interface AccentPreset {
  id: string;
  name: string;
  accent: string;
  secondary: string;
}

export interface ThemeSettings {
  presetId: string;
  accent: string;
  secondary: string;
  glassIntensity: number;
  dynamicBackdrop: boolean;
  liquidGlass: boolean;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "magenta", name: "Magenta", accent: "#ff4c84", secondary: "#7a5afd" },
  { id: "violeta", name: "Violeta", accent: "#7c5cff", secondary: "#3b82f6" },
  { id: "cian", name: "Cian", accent: "#22c7e8", secondary: "#6366f1" },
  { id: "ambar", name: "Ámbar", accent: "#f59e0b", secondary: "#ef4444" },
  { id: "esmeralda", name: "Esmeralda", accent: "#16c47f", secondary: "#06b6d4" },
  { id: "coral", name: "Coral", accent: "#ff6b4a", secondary: "#ec4899" },
  { id: "indigo", name: "Índigo", accent: "#5b7cfa", secondary: "#8b5cf6" },
  { id: "lima", name: "Lima", accent: "#84cc16", secondary: "#10b981" },
  { id: "rosa", name: "Rosa Eléctrico", accent: "#e843c8", secondary: "#8b5cf6" },
  { id: "hielo", name: "Hielo", accent: "#7dd3fc", secondary: "#38bdf8" },
];

export const DEFAULT_THEME: ThemeSettings = {
  presetId: "magenta",
  accent: "#ff4c84",
  secondary: "#7a5afd",
  glassIntensity: 42,
  dynamicBackdrop: true,
  liquidGlass: true,
};

const STORAGE_KEY = "soniq.theme";

export function loadTheme(): ThemeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THEME;
    const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
    return {
      ...DEFAULT_THEME,
      ...parsed,
    };
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(theme: ThemeSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

export function applyTheme(theme: ThemeSettings): void {
  const root = document.documentElement;
  const alpha = Math.max(0.18, Math.min(0.85, theme.glassIntensity / 100));
  const blur = Math.round(14 + (theme.glassIntensity / 100) * 32);

  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--accent-secondary", theme.secondary);
  root.style.setProperty("--glass-alpha", alpha.toFixed(2));
  root.style.setProperty("--glass-blur", `${blur}px`);
  root.dataset.liquidGlass = theme.liquidGlass ? "on" : "off";
  root.style.setProperty("--glass-saturation", theme.liquidGlass ? "190%" : "125%");
}
