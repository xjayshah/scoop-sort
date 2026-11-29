import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), {
    name: 'offline-precache',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(file => file.endsWith('.js') || file.endsWith('.css')).map(file => `/${file}`)
      this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) })
    },
  }],
})