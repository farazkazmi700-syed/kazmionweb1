import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { publicSite } from './site/vite-site.mjs'
import { siteSettings } from './site/render.mjs'

function workspaceEnvironment(): Record<string, string | undefined> {
  try {
    return parseEnv(readFileSync(resolve(process.cwd(), '../../.env'), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw error
  }
}

export default defineConfig(({ mode }) => {
  const appEnv = loadEnv(mode, process.cwd(), '')
  const env = { ...workspaceEnvironment(), ...appEnv, ...process.env }
  const proxy = {
    '/api':
      process.env.API_PROXY ?? appEnv.API_PROXY ?? 'http://localhost:3000',
  }
  return {
    plugins: [publicSite(siteSettings(env)), react()],
    server: { proxy },
    preview: { proxy },
  }
})
