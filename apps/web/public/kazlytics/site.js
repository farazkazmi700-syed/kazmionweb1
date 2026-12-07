;(() => {
  const consentKey = 'kazlytics-consent-v1' // gitleaks:allow Public browser storage key.
  const measurementId =
    document.querySelector('meta[name="kazlytics-analytics"]')?.content || ''
  const optional = ['analytics', 'preferences', 'marketing']
  const allowedEvents = new Set([
    'sign_up',
    'login',
    'generate_lead',
    'search',
    'keyword_research_completed',
    'product_research_completed',
    'profit_calculation_completed',
    'listing_optimization_completed',
    'report_exported',
    'begin_checkout',
    'purchase',
  ])
  const blank = () => ({
    analytics: false,
    preferences: false,
    marketing: false,
  })
  function loadConsent() {
    try {
      const value = JSON.parse(localStorage.getItem(consentKey) || 'null')
      if (value && optional.every((key) => typeof value[key] === 'boolean'))
        return value
    } catch {
      /* Require a new choice when stored consent is invalid. */
    }
    return null
  }
  let consent = loadConsent()
  let loaded = false
  let lastLocation = ''
  function google(...args) {
    window.dataLayer ||= []
    window.dataLayer.push(args)
  }
  function pageView() {
    if (!loaded || !consent?.analytics) return
    const path = location.pathname.replace(
      /^\/app\/(keywords|products|market-shops)\/[^/]+$/,
      '/app/$1/detail',
    )
    const current = location.origin + path
    if (current === lastLocation) return
    lastLocation = current
    google('event', 'page_view', {
      page_location: current,
      page_title: 'Kazlytics',
      page_referrer: '',
    })
  }
  function configureAnalytics() {
    if (!/^G-[A-Z0-9]{4,20}$/.test(measurementId)) return
    window['ga-disable-' + measurementId] = !consent?.analytics
    if (!consent?.analytics) {
      if (loaded) google('consent', 'update', { analytics_storage: 'denied' })
      lastLocation = ''
      return
    }
    if (!loaded) {
      google('consent', 'default', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      })
      google('js', new Date())
      google('config', measurementId, {
        send_page_view: false,
        page_location: location.origin + '/',
        page_referrer: '',
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      })
      const script = document.createElement('script')
      script.src =
        'https://www.googletagmanager.com/gtag/js?id=' + measurementId
      script.async = true
      document.head.append(script)
      loaded = true
    }
    google('consent', 'update', { analytics_storage: 'granted' })
    pageView()
  }
  window.kazlyticsTrack = (event) => {
    if (loaded && consent?.analytics && allowedEvents.has(event))
      google('event', event, {
        page_location: location.origin + '/app',
        page_title: 'Kazlytics',
        page_referrer: '',
      })
  }
  window.addEventListener('kazlytics:navigation', pageView)

  const consentUi = document.createElement('div')
  consentUi.innerHTML = `<section id="cookie-banner" aria-labelledby="cookie-title" hidden>
    <h2 id="cookie-title">Cookie choices</h2><p>Choose whether Kazlytics can use optional analytics.</p>
    <div class="actions"><button type="button" data-consent="all" class="button outline">Accept all</button>
    <button type="button" data-consent="none" class="button outline">Reject non-essential</button>
    <button type="button" data-consent="edit" class="button outline">Customize</button></div></section>
    <dialog id="cookie-dialog" aria-labelledby="cookie-dialog-title"><form method="dialog">
      <h2 id="cookie-dialog-title">Cookie settings</h2>
      <p>Necessary storage supports sign-in and remembers these choices.</p>
      <label><input type="checkbox" name="analytics"> Analytics</label>
      <label><input type="checkbox" name="preferences"> Preferences</label>
      <label><input type="checkbox" name="marketing"> Marketing</label>
      <p>Kazlytics currently uses no optional marketing or preference trackers.</p>
      <div class="actions"><button class="button outline" value="cancel">Cancel</button><button class="button primary" value="save">Save choices</button></div>
    </form></dialog>`
  document.body.append(consentUi)
  const banner = document.getElementById('cookie-banner')
  const dialog = document.getElementById('cookie-dialog')
  banner.hidden =
    Boolean(consent) ||
    (document.documentElement.hasAttribute('data-workspace') && !measurementId)
  function saveConsent(value) {
    consent = value
    try {
      localStorage.setItem(consentKey, JSON.stringify(value))
    } catch {
      /* Local choice still applies. */
    }
    banner.hidden = true
    configureAnalytics()
  }
  function openConsent() {
    for (const key of optional)
      dialog.querySelector('[name="' + key + '"]').checked = Boolean(
        consent?.[key],
      )
    dialog.showModal()
  }
  document.addEventListener('click', (event) => {
    const button = event.target.closest(
      'button[data-consent], button[data-cookie-settings]',
    )
    if (!button) return
    if (button.dataset.consent === 'all')
      saveConsent({ analytics: true, preferences: true, marketing: true })
    else if (button.dataset.consent === 'none') saveConsent(blank())
    else openConsent()
  })
  dialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault()
    if (event.submitter?.value === 'save')
      saveConsent(
        Object.fromEntries(
          optional.map((key) => [
            key,
            dialog.querySelector('[name="' + key + '"]').checked,
          ]),
        ),
      )
    dialog.close()
  })
  window.addEventListener('storage', (event) => {
    if (event.key !== consentKey) return
    consent = loadConsent()
    banner.hidden =
      Boolean(consent) ||
      (document.documentElement.hasAttribute('data-workspace') &&
        !measurementId)
    configureAnalytics()
  })
  configureAnalytics()
  for (const select of document.querySelectorAll('[data-theme-picker]')) {
    select.value = window.kazlyticsTheme.get()
    select.addEventListener('change', () =>
      window.kazlyticsTheme.set(select.value),
    )
  }

  const calc = document.getElementById('profit-calculator')
  if (calc)
    calc.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = new FormData(calc)
      const minor = (name) => {
        const [whole, fraction = ''] = String(data.get(name) || '0').split('.')
        return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
      }
      const revenue = minor('revenue')
      const profit =
        revenue -
        minor('fees') -
        minor('ads') -
        minor('shipping') -
        minor('cost')
      const money = new Intl.NumberFormat(document.documentElement.lang, {
        style: 'currency',
        currency: String(data.get('currency')),
      })
      const margin = revenue
        ? ' · Margin ' +
          ((Number(profit) * 100) / Number(revenue)).toFixed(1) +
          '%'
        : ''
      document.getElementById('profit-result').textContent =
        'Estimated profit ' + money.format(Number(profit) / 100) + margin
      window.kazlyticsTrack('profit_calculation_completed')
    })

  const sku = document.getElementById('sku-generator')
  if (sku) {
    const output = sku.querySelector('output')
    const copy = sku.querySelector('[data-copy-sku]')
    const code = (value) =>
      String(value ?? '')
        .normalize('NFKD')
        .replace(/\p{Diacritic}/gu, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
    sku.addEventListener('submit', (event) => {
      event.preventDefault()
      const form = new FormData(sku)
      const product = code(form.get('product'))
      output.textContent = product
        ? [code(form.get('prefix')), product, code(form.get('variant'))]
            .filter(Boolean)
            .join('-')
        : 'Use at least one letter A–Z or a number in the product code.'
      copy.disabled = !product
      copy.textContent = 'Copy SKU'
    })
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(output.textContent)
        copy.textContent = 'Copied'
      } catch {
        copy.textContent = 'Select and copy the SKU'
      }
    })
  }

  const pricing = document.getElementById('public-pricing')
  if (pricing) {
    const status = pricing.querySelector('[data-pricing-status]')
    fetch('/api/v1/billing/catalog')
      .then(async (response) => {
        if (!response.ok) throw new Error('Pricing unavailable')
        const { data } = await response.json()
        const renderPrices = () => {
          const interval = pricing.querySelector(
            'input[name="public-interval"]:checked',
          ).value
          for (const item of pricing.querySelectorAll(
            '[data-price]:not([data-price="FREE"])',
          )) {
            const offer = data.offers.find(
              (entry) =>
                entry.plan === item.dataset.price &&
                entry.interval === interval,
            )
            if (!offer) {
              item.textContent = 'Price unavailable'
              continue
            }
            const money = new Intl.NumberFormat(undefined, {
              style: 'currency',
              currency: offer.currency,
            })
            const divisor = 10 ** money.resolvedOptions().maximumFractionDigits
            const month = data.offers.find(
              (entry) =>
                entry.plan === offer.plan && entry.interval === 'month',
            )
            const savings =
              interval === 'year' &&
              month?.currency === offer.currency &&
              month.amountMinor
                ? Math.floor(
                    100 * (1 - offer.amountMinor / (12 * month.amountMinor)),
                  )
                : 0
            item.textContent =
              money.format(offer.amountMinor / divisor) +
              ' / ' +
              interval +
              (savings > 0 ? ' · Save ' + savings + '%' : '')
          }
        }
        if (!data.checkoutEnabled)
          status.textContent = 'Paid checkout is currently unavailable.'
        pricing.addEventListener('change', renderPrices)
        renderPrices()
      })
      .catch(() => {
        status.textContent = 'Current prices could not be loaded.'
      })
  }

  const contact = document.getElementById('contact-form')
  if (!contact) return
  const status = document.getElementById('contact-status')
  const submit = contact.querySelector('button[type="submit"]')
  let challengeId
  async function prepareContact() {
    try {
      const response = await fetch('/api/v1/public/options')
      if (!response.ok) throw new Error('Options unavailable')
      const { data } = await response.json()
      if (!data.contact) {
        status.textContent =
          'The support form is unavailable. You can still find answers in Help.'
        return
      }
      if (data.turnstileSiteKey) {
        const script = document.createElement('script')
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        await new Promise((resolve, reject) => {
          script.onload = resolve
          script.onerror = reject
          document.head.append(script)
        })
        await new Promise((resolve, reject) => {
          window.turnstile.ready(() => {
            try {
              const challenge = document.getElementById('contact-challenge')
              challenge.hidden = false
              challengeId = window.turnstile.render(challenge, {
                sitekey: data.turnstileSiteKey,
                action: 'contact',
                size: 'flexible',
              })
              resolve()
            } catch (error) {
              reject(error)
            }
          })
        })
      }
      contact.hidden = false
      status.textContent = 'Leave out passwords, API keys, and payment details.'
    } catch {
      status.textContent =
        'The support form could not load. Please try again later.'
    }
  }
  contact.addEventListener('submit', async (event) => {
    event.preventDefault()
    const data = new FormData(contact)
    submit.disabled = true
    status.textContent = 'Sending your message…'
    try {
      const response = await fetch('/api/v1/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: data.get('email'),
          topic: data.get('topic'),
          message: data.get('message'),
          website: data.get('website'),
          challenge:
            challengeId === undefined
              ? undefined
              : window.turnstile.getResponse(challengeId),
        }),
      })
      if (!response.ok) {
        const error = await response.json().catch(() => null)
        status.textContent =
          error?.error?.message ||
          'Your message could not be sent. Please try again.'
        return
      }
      contact.reset()
      status.textContent = 'Your message was sent.'
      window.kazlyticsTrack('generate_lead')
    } catch {
      status.textContent = 'Your message could not be sent. Please try again.'
    } finally {
      if (challengeId !== undefined) window.turnstile.reset(challengeId)
      submit.disabled = false
    }
  })
  void prepareContact()
})()
