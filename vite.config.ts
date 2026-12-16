import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Relative URLs allow the same artifact on /, an HTTPS subdirectory and native shells.
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  // Lower static class blocks in lazy PDF.js chunks and Vite worker bundles.
  // Static, non-Vite PDF workers use the same floor in src/pdf/assets.mjs.
  build: { target: ['es2022', 'chrome86', 'safari16.4', 'firefox115'] },
  plugins: [
    react(),
    {
      name: 'reader-service-worker-bootstrap',
      apply: 'build',
      transformIndexHtml(html) {
        const policy = [
          "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
          "font-src 'self' blob: data:", "img-src 'self' blob: data:", "connect-src 'self' blob: data:",
          "worker-src 'self' blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
          "object-src 'none'", "frame-src 'none'",
        ].join('; ')
        return {
          html: html.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${policy}">`),
          tags: [{ tag: 'script', attrs: { src: './register-reader.js', defer: true }, injectTo: 'head' }],
        }
      },
    },
    VitePWA({
      injectRegister: false,
      registerType: 'prompt',
      includeManifestIcons: false,
      manifest: {
        name: 'Universal Reader', short_name: 'Reader',
        description: 'Your private, offline book and document library.',
        start_url: './', scope: './', display: 'standalone', orientation: 'any',
        theme_color: '#235447', background_color: '#fbf9f3',
        categories: ['books', 'education', 'productivity'],
        icons: [
          { src: './icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: './icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: './maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only static application files. A user's books never enter Cache Storage.
        globPatterns: ['**/*'],
        globIgnores: ['**/*.map', '**/sw.js', '**/workbox-*.js', '**/manifest.webmanifest'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        inlineWorkboxRuntime: true,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        clientsClaim: true,
        // Never replace an app running a reading session or an import.
        skipWaiting: false,
      },
    }),
  ],
})
