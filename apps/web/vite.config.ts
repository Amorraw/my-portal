import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// Ports can be moved with FINANCE_WEB_PORT / FINANCE_API_PORT (tools/dev/run-dev.mjs).
const webPort = Number(process.env.FINANCE_WEB_PORT || 5173)
const apiPort = Number(process.env.FINANCE_API_PORT || 3000)

export default defineConfig({
  plugins: [react()],
  server: {
    port: webPort,
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://localhost:${apiPort}`,
        changeOrigin: true,
        ws: true
      }
    }
  }
})
