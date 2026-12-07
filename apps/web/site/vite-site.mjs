import { errors, pages } from './pages.mjs'
import {
  renderError,
  renderPage,
  robots,
  sitemap,
  writeSite,
} from './render.mjs'

const appRoute =
  /^\/(?:login|signup|forgot-password|resend-verification|verify-email|reset-password|etsy-result|app(?:\/(?:admin|billing|shops|settings(?:\/connections)?|assistant|optimizer|watch|profit|market-library|keywords(?:\/[a-z\d-]+)?|products(?:\/[a-z\d-]+)?|market-shops(?:\/[a-z\d-]+)?))?)$/i
const resources =
  /^\/(?:api(?:\/|$)|@|src\/|node_modules\/|assets\/|kazlytics\/|demo-market-products\.webp$|favicon\.(?:ico|svg)$)/
const csp = [
  "default-src 'self'",
  "script-src 'self' https://www.googletagmanager.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.etsystatic.com https://www.google-analytics.com",
  "font-src 'self'",
  "connect-src 'self' https://challenges.cloudflare.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
  'frame-src https://challenges.cloudflare.com',
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export function publicSite(settings) {
  const middleware = (server, built) => {
    server.middlewares.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      const url = new URL(req.url ?? '/', 'http://localhost')
      const pathname = url.pathname
      const path = pathname.replace(/\/+$/, '') || '/'
      if (resources.test(path)) return next()
      const directError = /^\/(403|404|500|503)(?:\.html)?$/.exec(path)
      const status = directError ? Number(directError[1]) : 404
      const page = pages.get(path)
      const app = appRoute.test(path)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
      res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=()',
      )
      if (built || !app) res.setHeader('Content-Security-Policy', csp)
      if ((page || app) && path !== pathname) {
        res.writeHead(308, { Location: path + url.search })
        return res.end()
      }
      if (app) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow')
        res.setHeader('Cache-Control', 'no-store')
        if (built) req.url = '/workspace.html'
        return next()
      }
      const send = (code, type, text) => {
        res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' })
        res.end(req.method === 'HEAD' ? undefined : text)
      }
      if (path === '/robots.txt')
        return send(200, 'text/plain', robots(settings))
      if (path === '/sitemap.xml')
        return send(200, 'application/xml', sitemap(settings))
      if (page) return send(200, 'text/html', renderPage(page, path, settings))
      if (!errors.has(status)) return next()
      res.setHeader('X-Robots-Tag', 'noindex, nofollow')
      if (status === 503) res.setHeader('Retry-After', '60')
      return send(status, 'text/html', renderError(status, settings))
    })
  }
  return {
    name: 'kazlytics-public-site',
    transformIndexHtml() {
      return settings.analytics
        ? [
            {
              tag: 'meta',
              attrs: {
                name: 'kazlytics-analytics',
                content: settings.analytics,
              },
              injectTo: 'head',
            },
          ]
        : []
    },
    configureServer(server) {
      middleware(server, false)
    },
    configurePreviewServer(server) {
      middleware(server, true)
    },
    async writeBundle(options) {
      await writeSite(options.dir, settings)
    },
  }
}
