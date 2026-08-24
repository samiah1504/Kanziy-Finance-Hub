const ngnFormat = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

const ngnCompactFormat = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  notation: 'compact',
  maximumFractionDigits: 1
})

export function ngn(value: number | null | undefined): string {
  return ngnFormat.format(Number(value ?? 0))
}

export function ngnCompact(value: number | null | undefined): string {
  return ngnCompactFormat.format(Number(value ?? 0))
}

export function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''))
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  })
}

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

/** '2026-01-15' -> 'January 2026' */
export function monthLabel(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number)
  if (!y || !m) return isoDate
  return `${MONTH_NAMES[m - 1]} ${y}`
}

/** 'YYYY-MM' key from an ISO date */
export function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7)
}

/** 'YYYY-MM' -> 'January 2026' */
export function monthKeyLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  if (!y || !m) return key
  return `${MONTH_NAMES[m - 1]} ${y}`
}

/** First day of month as ISO date for a 'YYYY-MM' key */
export function monthKeyToDate(key: string): string {
  return `${key}-01`
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Inclusive list of 'YYYY-MM' keys between two ISO dates */
export function monthKeysBetween(startISO: string, endISO: string): string[] {
  const keys: string[] = []
  let [y, m] = startISO.slice(0, 7).split('-').map(Number)
  const end = endISO.slice(0, 7)
  while (true) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    keys.push(key)
    if (key >= end || keys.length > 600) break
    m += 1
    if (m > 12) { m = 1; y += 1 }
  }
  return keys
}

export function lastDayOfMonth(key: string): string {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(Date.UTC(y, m, 0))
  return d.toISOString().slice(0, 10)
}
