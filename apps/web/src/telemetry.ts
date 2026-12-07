type EventName =
  | 'sign_up'
  | 'login'
  | 'search'
  | 'keyword_research_completed'
  | 'product_research_completed'
  | 'listing_optimization_completed'
  | 'report_exported'

export function track(event: EventName) {
  const browser = window as Window & {
    kazlyticsTrack?: (name: EventName) => void
  }
  browser.kazlyticsTrack?.(event)
}
