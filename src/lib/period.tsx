import {
  createContext, useContext, useMemo, useState, type ReactNode
} from 'react'
import { lastDayOfMonth, monthKeyLabel, monthKeyToDate, todayISO, formatDate } from './format'

export type PeriodMode = 'month' | 'ytd' | 'range'

export interface PeriodState {
  mode: PeriodMode
  /** 'YYYY-MM' when mode = month */
  month: string
  /** custom range */
  rangeStart: string
  rangeEnd: string
  setMode: (m: PeriodMode) => void
  setMonth: (m: string) => void
  setRange: (start: string, end: string) => void
  /** Resolved inclusive ISO date range for the current selection */
  start: string
  end: string
  label: string
}

const PeriodContext = createContext<PeriodState | null>(null)

const EARLIEST = '2025-12-15' // Kanziy incorporation date

export function currentMonthKey(): string {
  return todayISO().slice(0, 7)
}

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<PeriodMode>('month')
  const [month, setMonth] = useState(currentMonthKey())
  const [rangeStart, setRangeStart] = useState(EARLIEST)
  const [rangeEnd, setRangeEnd] = useState(todayISO())

  const value = useMemo<PeriodState>(() => {
    let start: string, end: string, label: string
    if (mode === 'month') {
      start = monthKeyToDate(month)
      end = lastDayOfMonth(month)
      label = monthKeyLabel(month)
    } else if (mode === 'ytd') {
      const year = month.slice(0, 4)
      start = year === '2025' ? EARLIEST : `${year}-01-01`
      end = lastDayOfMonth(month)
      label = `Year to date — ${formatDate(start)} to ${formatDate(end)}`
    } else {
      start = rangeStart
      end = rangeEnd
      label = `${formatDate(start)} – ${formatDate(end)}`
    }
    return {
      mode, month, rangeStart, rangeEnd,
      setMode, setMonth,
      setRange: (s, e) => { setRangeStart(s); setRangeEnd(e) },
      start, end, label
    }
  }, [mode, month, rangeStart, rangeEnd])

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
}

export function usePeriod(): PeriodState {
  const ctx = useContext(PeriodContext)
  if (!ctx) throw new Error('usePeriod must be used inside PeriodProvider')
  return ctx
}

export { EARLIEST as INCORPORATION_DATE }
