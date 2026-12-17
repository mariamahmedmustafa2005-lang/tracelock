import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev` starts this dev server and the API (server/index.ts) together.
// Everything under /api is forwarded to the API on port 3001, so the browser
// only ever talks to http://localhost:5173.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: false },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: false },
    },
  },
})
