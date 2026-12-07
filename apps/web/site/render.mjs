import { mkdir, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { errors, link, pages } from './pages.mjs'

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c')
const assets = '/kazlytics/'
const brand = `<a href="/" class="brand"><img src="${assets}logo.svg" alt="" width="40" height="40">Kazlytics</a>`
const cookieSettings = `<button class="text-button" type="button" data-cookie-settings>Cookie settings</button>`

const contactForm = `<p id="contact-status" role="status">Checking support availability…</p>
<form id="contact-form" class="tool-form contact-form card" hidden>
<label>Your email<input type="email" name="email" autocomplete="email" required maxlength="254"></label>
<label>Topic<select name="topic"><option value="support">Account support</option><option value="feedback">Product feedback</option><option value="privacy">Privacy request</option></select></label>
<label class="wide">Your message<textarea name="message" minlength="10" maxlength="1500" rows="6" required></textarea></label>
<div hidden aria-hidden="true"><label>Leave this empty<input name="website" autocomplete="off" tabindex="-1" maxlength="100"></label></div>
<div id="contact-challenge" class="wide" hidden></div>
<button class="button primary" type="submit">Send message</button>
</form>`

export function siteSettings(env) {
  const siteUrl = env.SITE_URL ? new URL(env.SITE_URL) : null
  if (
    siteUrl &&
    (siteUrl.protocol !== 'https:' ||
      siteUrl.href !== siteUrl.origin + '/' ||
      siteUrl.username ||
      siteUrl.password)
  )
    throw new Error('SITE_URL must be an HTTPS origin')
  const analytics = env.GA4_MEASUREMENT_ID || ''
  const verification = env.GOOGLE_SITE_VERIFICATION || ''
  if (analytics && !/^G-[A-Z0-9]{4,20}$/.test(analytics))
    throw new Error('Invalid GA4_MEASUREMENT_ID')
  if (verification && !/^[a-zA-Z0-9_-]{1,160}$/.test(verification))
    throw new Error('Invalid GOOGLE_SITE_VERIFICATION')
  return { origin: siteUrl?.origin || '', analytics, verification }
}

function navigation() {
  return `<header class="site-header"><div class="container header-row">
    ${brand}
    <nav aria-label="Main navigation">${[
      ['/features', 'Features'],
      ['/tools', 'Tools'],
      ['/pricing', 'Plans'],
      ['/blog', 'Guides'],
    ]
      .map(([path, label]) => link(path, label))
      .join('')}</nav>
    <div class="header-actions">${link('/login', 'Sign in', 'login')}${link('/signup', 'Get started', 'button primary')}</div>
  </div></header>`
}

function footer() {
  return `<footer class="site-footer"><div class="container footer-grid">
    <div>${brand}<p>Research. Rank. Profit.</p><p>A Kazmion product</p></div>
    <nav aria-label="Explore"><strong>Explore</strong>${link('/about', 'About')}${link('/help', 'Help')}${link('/contact', 'Contact')}${link('/etsy-profit-calculator', 'Profit calculator')}</nav>
    <nav aria-label="Legal"><strong>Legal</strong>${link('/privacy', 'Privacy')}${link('/terms', 'Terms')}${link('/cookies', 'Cookies')}${link('/data-deletion', 'Data deletion')}${cookieSettings}</nav>
    <div><label for="site-theme">Appearance</label><select id="site-theme" data-theme-picker><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></div>
  </div></footer>`
}

function schema(page, path, origin) {
  const website = {
    '@type': 'WebSite',
    '@id': origin + '/#website',
    url: origin + '/',
    name: 'Kazlytics',
    publisher: { '@id': origin + '/#organization' },
  }
  const entities = [
    {
      '@type': 'Organization',
      '@id': origin + '/#organization',
      name: 'Kazmion',
      url: origin + '/',
      logo: origin + assets + 'logo.svg',
    },
    website,
  ]
  if (page.home)
    entities.push({
      '@type': 'SoftwareApplication',
      name: 'Kazlytics',
      url: origin + '/',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web browser',
      description: page.description,
    })
  else {
    const parent = path.startsWith('/blog/') ? '/blog' : null
    entities.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        ['Home', '/'],
        ...(parent ? [['Seller guides', parent]] : []),
        [page.title, path],
      ].map(([name, part], index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name,
        item: origin + part,
      })),
    })
  }
  return { '@context': 'https://schema.org', '@graph': entities }
}

export function renderPage(page, path, settings) {
  const title = page.home
    ? 'Kazlytics - ' + page.title
    : page.title + ' | Kazlytics'
  const url = settings.origin && settings.origin + path
  const indexable = Boolean(url && !page.noindex)
  const social = settings.origin && settings.origin + assets + 'og-image.png'
  const body = page.contact ? contactForm : page.body || ''
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(page.description)}">
  <meta name="robots" content="${indexable ? 'index,follow' : 'noindex,follow'}">
  ${url && !page.noindex ? `<link rel="canonical" href="${escape(url)}">` : ''}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Kazlytics">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(page.description)}">
  ${url && !page.noindex ? `<meta property="og:url" content="${escape(url)}">` : ''}
  ${social ? `<meta property="og:image" content="${escape(social)}"><meta property="og:image:alt" content="Kazlytics. Research. Rank. Profit."><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ''}
  <meta name="twitter:card" content="${social ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${escape(title)}">
  <meta name="twitter:description" content="${escape(page.description)}">
  ${social ? `<meta name="twitter:image" content="${escape(social)}"><meta name="twitter:image:alt" content="Kazlytics. Research. Rank. Profit.">` : ''}
  ${page.home && settings.verification ? `<meta name="google-site-verification" content="${escape(settings.verification)}">` : ''}
  ${settings.analytics ? `<meta name="kazlytics-analytics" content="${escape(settings.analytics)}">` : ''}
  ${indexable ? `<script type="application/ld+json">${json(schema(page, path, settings.origin))}</script>` : ''}
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="apple-touch-icon" href="${assets}icon-180.png">
  <link rel="manifest" href="${assets}manifest.webmanifest">
  <link rel="preload" href="${assets}inter-latin.woff2" as="font" type="font/woff2" crossorigin>
  <script src="${assets}theme.js"></script>
  <link rel="stylesheet" href="${assets}site.css">
  <script src="${assets}site.js" defer></script>
</head>
<body>
  <a class="skip" href="#content">Skip to content</a>
  ${navigation()}
  <main id="content" tabindex="-1" class="container ${page.home ? 'home' : 'inner'}">
    ${
      page.home
        ? body
        : `<header class="page-head"><h1>${page.title}</h1><p>${page.description}</p></header>
      ${page.legal ? '<p class="notice">Draft for review. Operator and jurisdiction details must be confirmed before publication.</p>' : ''}
      ${body}${page.action ? `<p class="page-action">${page.action}</p>` : ''}`
    }
  </main>
  ${footer()}
</body></html>
`
}

export function renderError(status, settings) {
  const [title, description] = errors.get(status)
  return renderPage(
    {
      title,
      description,
      noindex: true,
      action: link('/', 'Return home', 'button primary'),
    },
    '/' + status,
    settings,
  )
}

export function sitemap(settings) {
  const entries = [...pages].filter(([, page]) => !page.noindex)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${settings.origin ? entries.map(([path]) => `  <url><loc>${escape(settings.origin + path)}</loc></url>`).join('\n') : ''}\n</urlset>\n`
}

export function robots(settings) {
  return settings.origin
    ? `User-agent: *\nDisallow: /app\nDisallow: /api\nDisallow: /admin\nSitemap: ${settings.origin}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n'
}

export async function writeSite(outDir, settings) {
  await rename(resolve(outDir, 'index.html'), resolve(outDir, 'workspace.html'))
  for (const [path, page] of pages) {
    if (path !== '/')
      await mkdir(resolve(outDir, '.' + path), { recursive: true })
    await writeFile(
      resolve(outDir, '.' + path, 'index.html'),
      renderPage(page, path, settings),
    )
  }
  for (const status of errors.keys())
    await writeFile(
      resolve(outDir, status + '.html'),
      renderError(status, settings),
    )
  await writeFile(resolve(outDir, 'robots.txt'), robots(settings))
  await writeFile(resolve(outDir, 'sitemap.xml'), sitemap(settings))
}
