import { execFileSync } from 'node:child_process'
import { copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function repositoryName(): string {
  // GitHub Actions provides this even when the checkout uses an authenticated URL.
  const repository = process.env.GITHUB_REPOSITORY?.split('/').pop()
  if (repository) return repository
  try {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    const name = remote.match(/[:/]([^/]+?)(?:\.git)?\/?$/)?.[1]
    if (name) return name
  } catch { /* A source archive may not have a Git remote. */ }
  return 'scoop-sort'
}

// Workbox autoUpdate reloads every tab on activation. Keep automatic activation,
// but let the player choose when to reload instead of interrupting a puzzle.
function deferAutomaticReload(): Plugin {
  return {
    name: 'defer-pwa-reload',
    enforce: 'post',
    transform(code, id) {
      if (!id.includes('virtual:pwa-register')) return
      const original = 'window.location.reload();'
      if (!code.includes(original)) throw new Error('PWA registration changed: review the deferred-update transform before upgrading vite-plugin-pwa.')
      return code.replace(original, 'try { sessionStorage.setItem("scoop-sort-pwa-pending-update-v1", "1"); } catch {} window.dispatchEvent(new Event("scoop-sort-update-ready"));')
    },
  }
}

function spaFallback(): Plugin {
  let output = 'dist'
  return {
    name: 'pages-fallback',
    apply: 'build',
    configResolved(config) { output = resolve(config.root, config.build.outDir) },
    async closeBundle() { await copyFile(resolve(output, 'index.html'), resolve(output, '404.html')) },
  }
}

export default defineConfig(({ command }) => ({
  base: command === 'serve' && process.env.NODE_ENV !== 'production' ? '/' : `/${repositoryName()}/`,
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Scoop Sort', short_name: 'ScoopSort', id: './',
        description: 'Endless ice-cream sorting puzzle — stack scoops, clear cones.',
        start_url: './', scope: './', display: 'standalone', orientation: 'any',
        background_color: '#fff3e0', theme_color: '#fff3e0', categories: ['games', 'puzzle'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2,mp3}'],
        globIgnores: ['**/404.html'],
        cleanupOutdatedCaches: true, clientsClaim: true, skipWaiting: true,
        navigateFallback: 'index.html',
        runtimeCaching: [
          { urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i, handler: 'StaleWhileRevalidate', options: { cacheName: 'google-fonts-stylesheets', cacheableResponse: { statuses: [0, 200] } } },
          { urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i, handler: 'CacheFirst', options: { cacheName: 'google-fonts-webfonts', expiration: { maxEntries: 30, maxAgeSeconds: 31536000 }, cacheableResponse: { statuses: [0, 200] } } },
        ],
      },
    }),
    deferAutomaticReload(),
    spaFallback(),
  ],
}))