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
      // Registered from src/lib/pwaUpdate.ts, which also checks for updates when the app resumes.
      injectRegister: false,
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
        globPatterns: ["**/*.{js,css,html,svg,png,ico}"],
        navigateFallback: "/index.html",
      },
    }),
  ],
});
