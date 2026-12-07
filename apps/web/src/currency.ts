export function formatCurrencyMinor(raw: string | null, currency: string) {
  if (raw === null) return 'Unavailable'
  const formatter = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  })
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2
  const value = BigInt(raw)
  const magnitude = value < 0n ? -value : value
  const divisor = 10n ** BigInt(digits)
  const whole = magnitude / divisor
  const signed = value < 0n ? (whole === 0n ? -0 : -whole) : whole
  return formatter
    .formatToParts(signed)
    .map((part) =>
      part.type === 'fraction'
        ? (magnitude % divisor).toString().padStart(digits, '0')
        : part.value,
    )
    .join('')
}
