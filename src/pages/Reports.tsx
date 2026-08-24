import { Link } from 'react-router-dom'

const ITEMS = [
  { to: '/reports/management-accounts', title: 'Management Accounts', desc: 'Generate monthly or year-to-date accounts (14-sheet Excel workbook)', ico: '📘' },
  { to: '/reports/pnl', title: 'Profit & Loss', desc: 'Revenue, COGS, gross profit, expenses, net profit', ico: '📈' },
  { to: '/reports/balance-sheet', title: 'Balance Sheet', desc: 'Assets, liabilities and equity with balance check', ico: '⚖️' },
  { to: '/reports/cash-flow', title: 'Cash Flow', desc: 'Operating, investing and financing activities', ico: '💧' },
  { to: '/reports/schedules', title: 'Monthly Schedules', desc: 'Sales, purchases, expenses and funding by month', ico: '🗓️' },
  { to: '/reports/vat', title: 'VAT Working', desc: 'Manual VAT working papers by month', ico: '🧮' },
  { to: '/reports/cit', title: 'CIT Working', desc: 'Company income tax working by fiscal year', ico: '🏛️' },
  { to: '/transactions/tax-entries', title: 'WHT / PAYE', desc: 'Withholding tax and PAYE obligations', ico: '📋' },
  { to: '/reports/audit', title: 'Audit Schedules', desc: 'Export the full A–I audit pack to Excel', ico: '🗂️' },
  { to: '/documents', title: 'Documents', desc: 'All supporting documents on record', ico: '📎' }
]

export function Reports() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p>All reports are generated automatically from the registers — no manual calculations.</p>
        </div>
      </div>
      <div className="grid-2">
        {ITEMS.map(i => (
          <Link key={i.to} to={i.to} className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 0 }}>
            <span style={{ fontSize: '1.5rem' }} aria-hidden>{i.ico}</span>
            <span>
              <strong style={{ color: 'var(--ink)' }}>{i.title}</strong>
              <span className="muted" style={{ display: 'block' }}>{i.desc}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
