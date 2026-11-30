import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Each build has an id. It is compiled into the app and published as /version.json, so a running
// app can tell when a newer release is live (utils/appUpdate.js) and the deploy step can record
// which files belong to which release (scripts/release-assets).
const BUILD_ID = new Date().toISOString().replace(/\D/g, '').slice(0, 14)

const versionFile = {
  name: 'version-file',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile],
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(BUILD_ID) },
})
