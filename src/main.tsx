import { ConvexProvider, ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { getSavedName, keepStorage } from "./lib/session";
import "./lib/installPrompt";
import { startPwaUpdates } from "./lib/pwaUpdate";
import "./index.css";

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
if (!convexUrl) throw new Error("VITE_CONVEX_URL is not set. Run `pnpm dev:backend` first.");

const convex = new ConvexReactClient(convexUrl);

startPwaUpdates();

// Returning players: keep the saved name and device token from being cleared.
if (getSavedName()) keepStorage();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexProvider client={convex}>
      <App />
    </ConvexProvider>
  </StrictMode>,
);
