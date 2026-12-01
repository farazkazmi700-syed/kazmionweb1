import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api': process.env.API_PROXY ?? env.API_PROXY ?? 'http://localhost:3000',
  }
  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
  }
})
