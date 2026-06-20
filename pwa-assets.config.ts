import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  // Square source (logo composited on the dark theme bg, within the maskable
  // safe zone) so maskable + transparent + apple variants render consistently.
  images: ['public/logo-square.png'],
  preset: minimal2023Preset,
})
