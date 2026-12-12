import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import { kashaloApi } from './server/plugin.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // The Kashalo API (accounts, email codes, Google sign-in, saved data) runs inside `npm run dev`.
  plugins: [react(), kashaloApi(loadEnv(mode, process.cwd(), ''))],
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
}))
