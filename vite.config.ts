import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: { host: '0.0.0.0', port: 3000, strictPort: true },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Surfers',
        short_name: 'Surfers',
        description: 'An endless run through a storm-soaked container port.',
        display: 'fullscreen',
        start_url: '/',
        background_color: '#0b0f13',
        theme_color: '#0b0f13',
        categories: ['games'],
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,webp,glb,hdr,woff2}'],
        maximumFileSizeToCacheInBytes: 6_000_000,
      },
    }),
  ],
})
