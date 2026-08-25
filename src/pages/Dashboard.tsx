import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { usePeriod, INCORPORATION_DATE } from '../lib/period'
import { useFinancialData } from '../lib/useFinancialData'
import { computePnL, computeBalanceSheet, computeCashFlow } from '../lib/reports'
import { computeRbBalances } from '../lib/related'
import { ngn } from '../lib/format'
import { PeriodBar } from '../components/PeriodBar'

function Stat({ label, value, sub, signed }: {
  label: string; value: number; sub?: string; signed?: boolean
}) {
  const cls = signed ? (value >= 0 ? 'pos' : 'neg') : ''
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className={`value ${cls}`}>{ngn(value)}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  )
}

export function Dashboard() {
  const { company } = useAuth()
  const period = usePeriod()
  const { data, loading, error } = useFinancialData(period.end)

  if (error) return <div className="alert error">{error}</div>

  const pnl = data ? computePnL(data, period.start, period.end) : null
  const bs = data && company
    ? computeBalanceSheet(data, company.incorporation_date ?? INCORPORATION_DATE, period.end)
    : null
  const cf = data ? computeCashFlow(data, period.start, period.end) : null

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p>{period.label}</p>
        </div>
      </div>
      <PeriodBar />

      {loading || !pnl || !bs || !cf ? <div className="spinner" /> : (
        <>
          <h2>Revenue</h2>
          <div className="grid-stats">
            <Stat label="Furniture Sales (net)" value={pnl.furnitureSales} />
            <Stat label="Other Operating Income" value={pnl.otherOperatingIncome} />
            <Stat label="Total Revenue" value={pnl.totalRevenue} />
            <Stat label="Customer Receipts (cash)" value={cf.customerReceipts} sub="Cash received ≠ revenue" />
          </div>

          <h2 style={{ marginTop: 18 }}>Profitability</h2>
          <div className="grid-stats">
            <Stat label="Cost of Goods Sold" value={pnl.cogs} />
            <Stat label="Gross Profit" value={pnl.grossProfit} signed sub={`Margin ${pnl.grossMargin}%`} />
            <Stat label="Operating Expenses" value={pnl.totalOperatingExpenses} />
            <Stat label="Net Profit / (Loss)" value={pnl.netProfit} signed sub="Profit ≠ cash received" />
          </div>

          <h2 style={{ marginTop: 18 }}>Financial Position <span className="muted">as at {period.end}</span></h2>
          <div className="grid-stats">
            <Stat label="Cash / Bank" value={bs.cashBank} />
            <Stat label="Accounts Receivable" value={bs.accountsReceivable} />
            <Stat label="Inventory" value={bs.inventory} />
            <Stat label="Supplier & Expense Payables" value={bs.accountsPayable} />
            <Stat label="Investor Liabilities" value={bs.investorLiabilities} />
            <Stat label="Loans Outstanding" value={bs.loansOutstanding} />
            <Stat label="Tax Payables" value={bs.taxPayables} />
            <Stat label="Equity" value={bs.totalEquity} signed />
          </div>

          <h2 style={{ marginTop: 18 }}>Financing <span className="muted">— never counted as revenue</span></h2>
          <div className="grid-stats">
            <Stat label="Investor Funding Received" value={cf.investorFundingReceived} />
            <Stat label="Loans Received" value={cf.loansReceived} />
            <Stat label="Capital Contributions" value={cf.capitalContributions} />
            <Stat label="Net Cash Movement" value={cf.netCashMovement} signed />
          </div>

          {data && data.relatedBusinesses.length > 0 && (
            <>
              <h2 style={{ marginTop: 18 }}>Related Businesses <span className="muted">— separate entities, never revenue</span></h2>
              <div className="grid-2">
                {computeRbBalances(data.relatedBusinesses, data.relatedBusinessTransactions, period.end)
                  .map(b => (
                    <Link key={b.id} to="/transactions/related" className="card" style={{ marginBottom: 0 }}>
                      <strong style={{ color: 'var(--ink)' }}>🔄 {b.name}</strong>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700, margin: '4px 0', color: 'var(--ink)' }}>
                        {ngn(Math.abs(b.balance))}
                      </div>
                      <div className={b.balance > 0 ? 'neg' : 'pos'} style={{ fontSize: '.82rem', fontWeight: 600 }}>
                        {b.statusText}
                      </div>
                      <div className="muted" style={{ marginTop: 4 }}>
                        Received {ngn(b.totalIn)} · Transferred {ngn(b.totalOut)} · Net {ngn(b.netMovement)}
                      </div>
                    </Link>
                  ))}
              </div>
            </>
          )}

          {!bs.balanced && (
            <div className="alert warn" style={{ marginTop: 16 }}>
              ⚠ Balance sheet check: Assets differ from Liabilities + Equity by{' '}
              <strong>{ngn(bs.imbalance)}</strong>. This usually means bank transactions and
              register entries are not yet fully reconciled — see{' '}
              <Link to="/reports/balance-sheet">Balance Sheet</Link> and{' '}
              <Link to="/bank">Bank Reconciliation</Link>.
            </div>
          )}

          <div className="card" style={{ marginTop: 16 }}>
            <h2>Quick actions</h2>
            <div className="btn-row">
              <Link className="btn" to="/transactions/sales">+ Sales</Link>
              <Link className="btn" to="/transactions/purchases">+ Purchase</Link>
              <Link className="btn" to="/transactions/expenses">+ Expense</Link>
              <Link className="btn" to="/bank">Bank</Link>
              <Link className="btn btn-primary" to="/reports/management-accounts">
                Generate Management Accounts
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
