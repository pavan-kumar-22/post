import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Words in every screen go through shared/i18n, so Telugu can be shown.
  plugins: [react({ jsxImportSource: '@shared/i18n' }), tailwindcss()],
  // Colours and components shared with the other website: ../shared
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('../shared', import.meta.url)) },
    dedupe: ['react', 'react-dom', 'react-router-dom'],
  },
  // Used straight from the source, so a changed translation is never stale.
  optimizeDeps: { exclude: ['@shared/i18n'] },
  server: {
    fs: { allow: ['..'] },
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
