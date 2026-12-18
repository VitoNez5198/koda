export type WindowRole = "main" | "mini-player";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getWindowRole(): WindowRole {
  if (typeof window === "undefined") return "main";
  const role = new URLSearchParams(window.location.search).get("window");
  return role === "mini-player" ? "mini-player" : "main";
}
