import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // Keep the browser's Host paired with Origin for profile writes.
      '/api/business/': { target: 'http://localhost:8000', changeOrigin: false },
      '/api': 'http://localhost:8000',
    },
  },
  build: { chunkSizeWarningLimit: 6000 },
})
