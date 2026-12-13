import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the demo build from /<repo>/; everywhere else it's the root.
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  server: {
    // Lets `npm run dev` reach the API without nginx in front.
    // Inside docker-compose, nginx routes /api to the backend instead.
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
