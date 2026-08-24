import { useAuth } from '../../lib/auth'
import { usePeriod, INCORPORATION_DATE } from '../../lib/period'
import { useFinancialData } from '../../lib/useFinancialData'
import { computePnL } from '../../lib/reports'
import { ngn, monthKeyLabel } from '../../lib/format'
import { PeriodBar } from '../../components/PeriodBar'
import { exportSingleSheet } from '../../lib/excel'

export function ReportPnL() {
  const { company } = useAuth()
  const period = usePeriod()
  const { data, loading, error } = useFinancialData(period.end)

  if (error) return <div className="alert error">{error}</div>
  const pnl = data ? computePnL(data, period.start, period.end) : null

  function exportExcel() {
    if (!pnl) return
    exportSingleSheet('Profit-and-Loss.xlsx', 'Profit & Loss', [
      [company?.name ?? ''], ['Profit & Loss Statement'], [period.label], [],
      ['REVENUE', ''],
      ['Furniture Sales (net)', pnl.furnitureSales],
      ['Other Operating Income', pnl.otherOperatingIncome],
      ['Total Revenue', pnl.totalRevenue],
      [],
      ['COST OF SALES', ''],
      ['Opening Inventory', pnl.openingInventory],
      ['Purchases', pnl.purchases],
      ['Less: Closing Inventory', -pnl.closingInventory],
      ['Adjustments', pnl.inventoryAdjustments],
      ['Cost of Goods Sold', pnl.cogs],
      [],
      ['GROSS PROFIT', pnl.grossProfit],
      [],
      ['OPERATING EXPENSES', ''],
      ...pnl.expensesByCategory.map(c => [c.category, c.amount] as any),
      ['Total Operating Expenses', pnl.totalOperatingExpenses],
      [],
      ['NET PROFIT / (LOSS)', pnl.netProfit]
    ])
  }

  return (
    <div>
      <div className="page-head">
        <div><h1>Profit &amp; Loss</h1><p>{period.label}</p></div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!pnl}>⬇ Excel</button>
          <button className="btn-sm" onClick={() => window.print()}>🖨 Print / PDF</button>
        </div>
      </div>
      <PeriodBar />
      {loading || !pnl ? <div className="spinner" /> : (
        <div className="card">
          <h2>{company?.name}</h2>
          <p className="muted">Profit &amp; Loss Statement — {period.label}</p>
          <div className="table-wrap">
            <table className="data">
              <tbody>
                <tr className="section"><td colSpan={2}>Revenue</td></tr>
                <tr><td>Furniture Sales (net of refunds &amp; discounts)</td><td className="num">{ngn(pnl.furnitureSales)}</td></tr>
                <tr><td>Other Operating Income</td><td className="num">{ngn(pnl.otherOperatingIncome)}</td></tr>
                <tr className="total"><td>Total Revenue</td><td className="num">{ngn(pnl.totalRevenue)}</td></tr>

                <tr className="section"><td colSpan={2}>Cost of Sales</td></tr>
                <tr><td>Opening Inventory</td><td className="num">{ngn(pnl.openingInventory)}</td></tr>
                <tr><td>Purchases</td><td className="num">{ngn(pnl.purchases)}</td></tr>
                <tr><td>Less: Closing Inventory</td><td className="num">({ngn(pnl.closingInventory)})</td></tr>
                {pnl.inventoryAdjustments !== 0 && (
                  <tr><td>Inventory Adjustments</td><td className="num">{ngn(pnl.inventoryAdjustments)}</td></tr>
                )}
                <tr className="total"><td>Cost of Goods Sold</td><td className="num">{ngn(pnl.cogs)}</td></tr>

                <tr className="total"><td>Gross Profit <span className="muted">({pnl.grossMargin}% margin)</span></td>
                  <td className={`num ${pnl.grossProfit >= 0 ? 'pos' : 'neg'}`}>{ngn(pnl.grossProfit)}</td></tr>

                <tr className="section"><td colSpan={2}>Operating Expenses</td></tr>
                {pnl.expensesByCategory.length === 0 && (
                  <tr><td colSpan={2} className="muted">No expenses recorded in this period.</td></tr>
                )}
                {pnl.expensesByCategory.map(c => (
                  <tr key={c.category}><td>{c.category}</td><td className="num">{ngn(c.amount)}</td></tr>
                ))}
                <tr className="total"><td>Total Operating Expenses</td><td className="num">{ngn(pnl.totalOperatingExpenses)}</td></tr>

                <tr className="total"><td>NET PROFIT / (LOSS)</td>
                  <td className={`num ${pnl.netProfit >= 0 ? 'pos' : 'neg'}`}>{ngn(pnl.netProfit)}</td></tr>
              </tbody>
            </table>
          </div>

          {period.mode !== 'month' && pnl.cogsMonths.length > 1 && (
            <>
              <hr className="divider" />
              <h3>Monthly COGS in this period</h3>
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>Month</th><th className="num">Opening</th><th className="num">Purchases</th><th className="num">Closing</th><th className="num">COGS</th></tr></thead>
                  <tbody>
                    {pnl.cogsMonths.map(m => (
                      <tr key={m.month}>
                        <td>{monthKeyLabel(m.month)}</td>
                        <td className="num">{ngn(m.opening)}</td>
                        <td className="num">{ngn(m.purchases)}</td>
                        <td className="num">{ngn(m.closing)}</td>
                        <td className="num">{ngn(m.cogs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className="muted" style={{ marginTop: 10 }}>
            Investor funding, loans and capital contributions are excluded from this statement —
            they are financing, not revenue. Data source: {INCORPORATION_DATE} onward.
          </p>
        </div>
      )}
    </div>
  )
}
