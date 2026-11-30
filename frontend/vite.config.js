import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The launcher passes other ports when the usual ones are busy.
    port: Number(process.env.WEB_PORT ?? 5180),
    // Cashfree returns the buyer to this port, so don't silently pick another.
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.API_PORT ?? 3000}`,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
