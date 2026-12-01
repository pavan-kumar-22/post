import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The launcher passes another port when this one is busy.
    port: Number(process.env.OWNER_PORT ?? 5183),
    strictPort: true,
    // Call the backend as /api/..., for example fetch('/api/products').
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.API_PORT ?? 3000}`,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
