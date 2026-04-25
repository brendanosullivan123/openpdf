import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@shared': resolve(__dirname, 'src/shared')
    }
  },
  // Tauri expects the dev server at this port
  server: {
    port: 5173,
    strictPort: true
  },
  // Build output goes to dist/, which Tauri bundles
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
})
