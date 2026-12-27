import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { 'import.meta.env.VITE_JARVIS_TARGET': JSON.stringify('ios') },
  build: { outDir: 'dist', emptyOutDir: true },
})
