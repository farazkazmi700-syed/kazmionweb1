;(() => {
  const key = 'sellerscope-theme'
  const choices = new Set(['system', 'light', 'dark'])
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  let preference = 'system'
  try {
    const saved = localStorage.getItem(key)
    if (choices.has(saved)) preference = saved
  } catch {
    // Appearance still follows the system when storage is unavailable.
  }
  function apply() {
    document.documentElement.dataset.theme =
      preference === 'system' ? (media.matches ? 'dark' : 'light') : preference
  }
  window.kazlyticsTheme = {
    get: () => preference,
    set(value) {
      if (!choices.has(value)) return
      preference = value
      try {
        localStorage.setItem(key, value)
      } catch {
        /* The current page still updates. */
      }
      apply()
    },
  }
  media.addEventListener('change', apply)
  window.addEventListener('storage', (event) => {
    if (event.key !== key) return
    preference = choices.has(event.newValue) ? event.newValue : 'system'
    apply()
  })
  apply()
})()
