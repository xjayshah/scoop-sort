import { defineConfig, defaultAssetName } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  images: ['public/icon.svg'],
  preset: {
    transparent: { sizes: [32, 192, 512] },
    maskable: { sizes: [512], padding: .15, resizeOptions: { background: '#fff3e0' } },
    apple: { sizes: [180], resizeOptions: { background: '#fff3e0' } },
    assetName(type, size) {
      if (type === 'maskable') return 'pwa-maskable-512x512.png'
      if (type === 'apple') return 'apple-touch-icon.png'
      if (size.width === 32) return 'favicon-32.png'
      return defaultAssetName(type, size)
    },
  },
})