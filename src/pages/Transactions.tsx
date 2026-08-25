import { Link } from 'react-router-dom'

const ITEMS = [
  { to: '/transactions/sales', title: 'Sales', desc: 'Daily or monthly furniture sales totals', ico: '🛋️' },
  { to: '/transactions/other-income', title: 'Other Income', desc: 'Operating income other than furniture sales', ico: '➕' },
  { to: '/transactions/purchases', title: 'Purchases', desc: 'Supplier purchases (feeds COGS)', ico: '📦' },
  { to: '/transactions/expenses', title: 'Expenses', desc: 'Operating expenses by category', ico: '🧾' },
  { to: '/transactions/investor-funding', title: 'Investor Funding', desc: 'Financing — never revenue', ico: '🤝' },
  { to: '/transactions/loans', title: 'Loans', desc: 'Loan proceeds & repayments', ico: '🏛️' },
  { to: '/transactions/capital', title: 'Capital Contributions', desc: 'Share & additional capital', ico: '🧱' },
  { to: '/transactions/fixed-assets', title: 'Fixed Assets', desc: 'Assets for long-term business use', ico: '🏗️' },
  { to: '/transactions/related', title: 'Related Businesses', desc: 'Track transactions involving other businesses', ico: '🔄' },
  { to: '/transactions/inventory', title: 'Inventory / COGS', desc: 'Monthly opening, closing & COGS', ico: '📊' }
]

export function Transactions() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Transactions</h1>
          <p>Each type of money movement has its own register — that separation keeps revenue clean.</p>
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
