import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build can be loaded by a desktop shell (Tauri / Electron).
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    proxy: {
      // Hugging Face Inference Providers (OpenAI-compatible router), proxied in dev to avoid CORS.
      '/hf': {
        target: 'https://router.huggingface.co',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/hf/, ''),
      },
    },
  },
})
