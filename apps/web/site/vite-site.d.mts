import type { Plugin } from 'vite'
import type { siteSettings } from './render.mjs'
export function publicSite(settings: ReturnType<typeof siteSettings>): Plugin
