import { usePeriod } from '../lib/period'
import { MONTH_NAMES } from '../lib/format'

const YEARS = (() => {
  const out: number[] = []
  const current = new Date().getFullYear()
  for (let y = 2025; y <= current + 1; y++) out.push(y)
  return out
})()

/**
 * Global period selector: Month / Year-to-date / custom date range.
 * Drives the dashboard and every report.
 */
export function PeriodBar() {
  const p = usePeriod()
  const [year, month] = p.month.split('-')

  return (
    <div className="period-bar no-print">
      <div className="seg" role="tablist" aria-label="Period mode">
        <button className={p.mode === 'month' ? 'on' : ''} onClick={() => p.setMode('month')}>Monthly</button>
        <button className={p.mode === 'ytd' ? 'on' : ''} onClick={() => p.setMode('ytd')}>Year-to-date</button>
        <button className={p.mode === 'range' ? 'on' : ''} onClick={() => p.setMode('range')}>Date range</button>
      </div>

      {p.mode !== 'range' && (
        <>
          {p.mode === 'month' && (
            <select
              aria-label="Month"
              value={month}
              onChange={e => p.setMonth(`${year}-${e.target.value}`)}
            >
              {MONTH_NAMES.map((name, i) => {
                const mm = String(i + 1).padStart(2, '0')
                return <option key={mm} value={mm}>{name}</option>
              })}
            </select>
          )}
          <select
            aria-label="Year"
            value={year}
            onChange={e => p.setMonth(`${e.target.value}-${p.mode === 'month' ? month : '12'}`)}
          >
            {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {p.mode === 'ytd' && (
            <select
              aria-label="Up to month"
              value={month}
              onChange={e => p.setMonth(`${year}-${e.target.value}`)}
            >
              {MONTH_NAMES.map((name, i) => {
                const mm = String(i + 1).padStart(2, '0')
                return <option key={mm} value={mm}>to end of {name}</option>
              })}
            </select>
          )}
        </>
      )}

      {p.mode === 'range' && (
        <>
          <input
            type="date" aria-label="Start date" value={p.rangeStart}
            onChange={e => p.setRange(e.target.value, p.rangeEnd)}
          />
          <span className="muted">to</span>
          <input
            type="date" aria-label="End date" value={p.rangeEnd}
            onChange={e => p.setRange(p.rangeStart, e.target.value)}
          />
        </>
      )}
    </div>
  )
}
