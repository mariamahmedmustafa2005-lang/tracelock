import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev server. `npm run dev` starts it and opens http://localhost:5173
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
  },
})
