import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// icon.svg is full-bleed (felt to the edges), so no padding: iOS and browsers round the corners.
// The maskable icon comes from icon-maskable.svg (pwa-assets.maskable.config.ts), whose art
// sits inside Android's safe zone.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, sizes: [] },
    apple: { ...minimal2023Preset.apple, padding: 0 },
  },
  images: ["public/icon.svg"],
});
