import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // "auto" detects the virtual register import in pwaUpdate.ts. Setting this to false
      // also disables automatic skipWaiting and clientsClaim, leaving old tabs in control.
      injectRegister: "auto",
      includeAssets: ["favicon.ico", "apple-touch-icon-180x180.png", "icon.svg"],
      manifest: {
        name: "Canastra",
        short_name: "Canastra",
        description: "Canastra online para jogar com a família e os amigos.",
        lang: "pt-BR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        // Chrome/Android: a link to the site opens in the installed app, reusing its window.
        launch_handler: { client_mode: ["navigate-existing", "auto"] },
        orientation: "portrait",
        theme_color: "#0a3a28",
        background_color: "#06281c",
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // The page itself is not precached: it's fetched network-first on every launch, so an
        // installed app opens the latest version right away (assets are hashed, so a new page
        // simply asks for new files). The cached copy is only used offline.
        globPatterns: ["**/*.{js,css,svg,png,ico}"],
        // Shows new-table notices and opens the table when one is tapped.
        importScripts: ["push-sw.js"],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: { cacheName: "pages", networkTimeoutSeconds: 4 },
          },
        ],
      },
    }),
  ],
});
