import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/tokens.css";
import { getWindowRole } from "./utils/tauriRuntime";

async function bootstrap() {
  const role = getWindowRole();
  document.documentElement.dataset.windowRole = role;

  const root = ReactDOM.createRoot(
    document.getElementById("root") as HTMLElement,
  );

  if (role === "mini-player") {
    await import("./mini-player/mini-player.css");
    const { MiniPlayerApp } = await import("./mini-player/MiniPlayerApp");
    root.render(
      <React.StrictMode>
        <MiniPlayerApp />
      </React.StrictMode>,
    );
    return;
  }

  await import("./styles/app.css");
  const { default: App } = await import("./App");
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void bootstrap();
