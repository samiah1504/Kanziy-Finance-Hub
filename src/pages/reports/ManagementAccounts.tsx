import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import { INCORPORATION_DATE } from '../../lib/period'
import { loadFinancialData } from '../../lib/reportData'
import { exportManagementAccounts } from '../../lib/managementAccounts'
import {
  MONTH_NAMES, lastDayOfMonth, monthKeyLabel, todayISO, formatDate
} from '../../lib/format'

const SHEETS = [
  'Management Summary', 'Profit & Loss', 'Balance Sheet', 'Cash Flow',
  'Monthly Sales Schedule', 'Purchase Report', 'Expense Report',
  'Investor Funding Schedule', 'Loan Schedule', 'Capital Contribution Schedule',
  'Inventory/COGS', 'VAT Working', 'Tax Working', 'Bank Reconciliation'
]

export function ManagementAccounts() {
  const { company } = useAuth()
  const now = todayISO()
  const [month, setMonth] = useState(now.slice(5, 7))
  const [year, setYear] = useState(now.slice(0, 4))
  const [ytdStart, setYtdStart] = useState(INCORPORATION_DATE)
  const [ytdEnd, setYtdEnd] = useState(now)
  const [busy, setBusy] = useState<'monthly' | 'ytd' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const years = (() => {
    const out: string[] = []
    for (let y = 2025; y <= new Date().getFullYear() + 1; y++) out.push(String(y))
    return out
  })()

  async function generateMonthly() {
    if (!company) return
    setBusy('monthly'); setError(null); setNotice(null)
    try {
      const key = `${year}-${month}`
      const start = key === '2025-12' ? INCORPORATION_DATE : `${key}-01`
      const end = lastDayOfMonth(key)
      const data = await loadFinancialData(company.id, end)
      exportManagementAccounts(
        data, company.name, company.incorporation_date ?? INCORPORATION_DATE,
        start, end, monthKeyLabel(key),
        `Management-Accounts-${key}.xlsx`
      )
      setNotice(`✓ Monthly management accounts for ${monthKeyLabel(key)} downloaded (14 sheets).`)
    } catch (e: any) {
      setError(e.message ?? 'Generation failed')
    } finally {
      setBusy(null)
    }
  }

  async function generateYtd() {
    if (!company) return
    if (ytdStart > ytdEnd) { setError('Start date must be before end date.'); return }
    setBusy('ytd'); setError(null); setNotice(null)
    try {
      const data = await loadFinancialData(company.id, ytdEnd)
      exportManagementAccounts(
        data, company.name, company.incorporation_date ?? INCORPORATION_DATE,
        ytdStart, ytdEnd, `${formatDate(ytdStart)} – ${formatDate(ytdEnd)}`,
        `Management-Accounts-${ytdStart}_to_${ytdEnd}.xlsx`
      )
      setNotice(`✓ Management accounts for ${formatDate(ytdStart)} – ${formatDate(ytdEnd)} downloaded (14 sheets).`)
    } catch (e: any) {
      setError(e.message ?? 'Generation failed')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Management Accounts</h1>
          <p>One click generates the full Excel workbook from the underlying registers.</p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert info">{notice}</div>}

      <div className="grid-2">
        <div className="card" style={{ marginBottom: 0 }}>
          <h2>Monthly management accounts</h2>
          <p className="muted">Select the month and year, then generate.</p>
          <div className="form-grid">
            <label className="field">
              <span>Month</span>
              <select value={month} onChange={e => setMonth(e.target.value)}>
                {MONTH_NAMES.map((n, i) => (
                  <option key={n} value={String(i + 1).padStart(2, '0')}>{n}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Year</span>
              <select value={year} onChange={e => setYear(e.target.value)}>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
          </div>
          <button className="btn-primary" disabled={busy !== null} onClick={generateMonthly}>
            {busy === 'monthly' ? 'Generating…' : 'GENERATE MONTHLY MANAGEMENT ACCOUNTS'}
          </button>
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <h2>Year-to-date / period accounts</h2>
          <p className="muted">
            Any period from incorporation ({formatDate(INCORPORATION_DATE)}) onward —
            e.g. 15 Dec 2025 to 31 Aug 2026.
          </p>
          <div className="form-grid">
            <label className="field">
              <span>Start date</span>
              <input type="date" min={INCORPORATION_DATE} value={ytdStart} onChange={e => setYtdStart(e.target.value)} />
            </label>
            <label className="field">
              <span>End date</span>
              <input type="date" min={INCORPORATION_DATE} value={ytdEnd} onChange={e => setYtdEnd(e.target.value)} />
            </label>
          </div>
          <button className="btn-primary" disabled={busy !== null} onClick={generateYtd}>
            {busy === 'ytd' ? 'Generating…' : 'GENERATE YEAR-TO-DATE MANAGEMENT ACCOUNTS'}
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h2>Workbook contents</h2>
        <ol style={{ margin: 0, paddingLeft: '1.4rem', columns: 2, fontSize: '.85rem' }}>
          {SHEETS.map(s => <li key={s}>{s}</li>)}
        </ol>
      </div>
    </div>
  )
}
