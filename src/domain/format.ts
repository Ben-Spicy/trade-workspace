const CURRENCY: Record<string, string> = {
  USD: 'USD',
  USDT: 'USD',
  USDC: 'USD',
}

/** Signed money for a result: +$275.20 / -$64.80. USDT is shown in dollars. */
export function formatMoney(value: number, currency = 'USD', digits = 2): string {
  const formatted = formatLevel(Math.abs(value), currency, digits)
  if (value > 0) return `+${formatted}`
  if (value < 0) return `-${formatted}`
  return formatted
}

/** A level, such as equity, without a plus sign. */
export function formatLevel(value: number, currency = 'USD', digits = 2): string {
  const code = CURRENCY[currency] ?? 'USD'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

/** Prices keep two decimals above 1, and up to four for smaller quotes. */
export function formatPrice(value: number): string {
  const digits = Math.abs(value) >= 1 ? 2 : 4
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits > 2 ? 2 : digits,
    maximumFractionDigits: digits,
  }).format(value)
}

export function formatPlain(value: number, digits = 2): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

export function formatPercent(value: number | null, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${(value * 100).toFixed(digits)}%`
}

export function formatCompact(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1000) {
    const compact = abs >= 10000 ? `${Math.round(abs / 100) / 10}k` : `${(abs / 1000).toFixed(1)}k`
    return value < 0 ? `-${compact}` : compact
  }
  return formatPlain(value, 0)
}

export function formatR(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}R`
}

export function parseDecimal(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim()
  if (!cleaned) return Number.NaN
  return Number(cleaned)
}
