import { usePeriod } from '../../lib/period'
import { useFinancialData } from '../../lib/useFinancialData'
import { groupByMonth, groupBy } from '../../lib/reports'
import { ngn, monthKeyLabel, num } from '../../lib/format'
import { PeriodBar } from '../../components/PeriodBar'
import { exportSingleSheet } from '../../lib/excel'

/** Monthly Sales / Purchase / Expense / Funding schedules. */
export function ReportSchedules() {
  const period = usePeriod()
  const { data, loading, error } = useFinancialData(period.end)

  if (error) return <div className="alert error">{error}</div>

  const inRange = (r: any) => r.entry_date >= period.start && r.entry_date <= period.end

  const salesMonthly = data ? groupByMonth(
    data.sales.filter(inRange),
    ['gross_amount', 'refunds', 'discounts', 'net_sales', 'amount_received', 'receivable'],
    period.start, period.end
  ) : []
  const purchasesMonthly = data ? groupByMonth(
    data.purchases.filter(inRange), ['amount', 'amount_paid', 'outstanding', 'vat_amount'],
    period.start, period.end
  ) : []
  const expensesMonthly = data ? groupByMonth(
    data.expenses.filter(inRange), ['total_amount', 'amount_paid', 'outstanding'],
    period.start, period.end
  ) : []
  const purchasesBySupplier = data
    ? groupBy(data.purchases.filter(inRange), 'supplier_name', ['amount', 'amount_paid', 'outstanding', 'vat_amount'])
    : []
  const expensesByCategory = data
    ? groupBy(data.expenses.filter(inRange), 'category', ['total_amount', 'amount_paid', 'outstanding'])
    : []
  const fundingMonthly = data ? groupByMonth(
    data.investorFunding.filter(inRange), ['amount_received'], period.start, period.end
  ) : []
  const loansMonthly = data ? groupByMonth(
    data.loans.filter(inRange), ['principal_amount'], period.start, period.end
  ) : []
  const capitalMonthly = data ? groupByMonth(
    data.capitalContributions.filter(inRange), ['amount'], period.start, period.end
  ) : []

  const totalOf = (rows: any[], key: string) => rows.reduce((s, r) => s + num(r[key]), 0)

  function exportAll() {
    exportSingleSheet('Monthly-Schedules.xlsx', 'Monthly Schedules', [
      ['Monthly Schedules', period.label], [],
      ['SALES'],
      ['Month', 'Gross Sales', 'Refunds', 'Discounts', 'Net Sales', 'Amount Received', 'Receivables'],
      ...salesMonthly.map(m => [monthKeyLabel(m.month), m.gross_amount, m.refunds, m.discounts, m.net_sales, m.amount_received, m.receivable] as any),
      [],
      ['PURCHASES'],
      ['Month', 'Purchases', 'Paid', 'Outstanding', 'Documented VAT'],
      ...purchasesMonthly.map(m => [monthKeyLabel(m.month), m.amount, m.amount_paid, m.outstanding, m.vat_amount] as any),
      [],
      ['EXPENSES'],
      ['Month', 'Total', 'Paid', 'Outstanding'],
      ...expensesMonthly.map(m => [monthKeyLabel(m.month), m.total_amount, m.amount_paid, m.outstanding] as any),
      [],
      ['FINANCING (NOT revenue)'],
      ['Month', 'Investor Funding', 'Loans Received', 'Capital Contributions'],
      ...fundingMonthly.map((m, i) => [
        monthKeyLabel(m.month), m.amount_received,
        loansMonthly[i]?.principal_amount ?? 0, capitalMonthly[i]?.amount ?? 0
      ] as any)
    ])
  }

  const Table = ({ title, headers, rows, totals }: {
    title: string; headers: string[]; rows: (string | number)[][]; totals?: (string | number)[]
  }) => (
    <div className="card">
      <h2>{title}</h2>
      <div className="table-wrap">
        <table className="data">
          <thead><tr>{headers.map((h, i) => <th key={h} className={i > 0 ? 'num' : ''}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={headers.length} className="muted">Nothing in this period.</td></tr>}
            {rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => (
                <td key={j} className={j > 0 ? 'num' : ''}>{typeof c === 'number' ? ngn(c) : c}</td>
              ))}</tr>
            ))}
            {totals && rows.length > 0 && (
              <tr className="total">{totals.map((c, j) => (
                <td key={j} className={j > 0 ? 'num' : ''}>{typeof c === 'number' ? ngn(c) : c}</td>
              ))}</tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )

  return (
    <div>
      <div className="page-head">
        <div><h1>Monthly Schedules</h1><p>{period.label}</p></div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportAll} disabled={!data}>⬇ Excel</button>
          <button className="btn-sm" onClick={() => window.print()}>🖨 Print / PDF</button>
        </div>
      </div>
      <PeriodBar />
      {loading || !data ? <div className="spinner" /> : (
        <>
          <Table
            title="Monthly Sales Report"
            headers={['Month', 'Gross Sales', 'Refunds', 'Discounts', 'Net Sales', 'Received', 'Receivables']}
            rows={salesMonthly.map(m => [monthKeyLabel(m.month), m.gross_amount, m.refunds, m.discounts, m.net_sales, m.amount_received, m.receivable])}
            totals={['TOTAL', totalOf(salesMonthly, 'gross_amount'), totalOf(salesMonthly, 'refunds'), totalOf(salesMonthly, 'discounts'), totalOf(salesMonthly, 'net_sales'), totalOf(salesMonthly, 'amount_received'), totalOf(salesMonthly, 'receivable')]}
          />
          <Table
            title="Monthly Purchase Report"
            headers={['Month', 'Purchases', 'Paid', 'Outstanding', 'Documented VAT']}
            rows={purchasesMonthly.map(m => [monthKeyLabel(m.month), m.amount, m.amount_paid, m.outstanding, m.vat_amount])}
            totals={['TOTAL', totalOf(purchasesMonthly, 'amount'), totalOf(purchasesMonthly, 'amount_paid'), totalOf(purchasesMonthly, 'outstanding'), totalOf(purchasesMonthly, 'vat_amount')]}
          />
          <Table
            title="Purchases by Supplier"
            headers={['Supplier', 'Purchases', 'Paid', 'Outstanding', 'Documented VAT']}
            rows={purchasesBySupplier.map(g => [g.key, g.amount, g.amount_paid, g.outstanding, g.vat_amount])}
          />
          <Table
            title="Monthly Expense Report"
            headers={['Month', 'Total Expenses', 'Paid', 'Outstanding']}
            rows={expensesMonthly.map(m => [monthKeyLabel(m.month), m.total_amount, m.amount_paid, m.outstanding])}
            totals={['TOTAL', totalOf(expensesMonthly, 'total_amount'), totalOf(expensesMonthly, 'amount_paid'), totalOf(expensesMonthly, 'outstanding')]}
          />
          <Table
            title="Expenses by Category"
            headers={['Category', 'Amount', 'Paid', 'Outstanding']}
            rows={expensesByCategory.map(g => [g.key, g.total_amount, g.amount_paid, g.outstanding])}
          />
          <Table
            title="Financing by Month (NOT revenue)"
            headers={['Month', 'Investor Funding', 'Loans Received', 'Capital Contributions']}
            rows={fundingMonthly.map((m, i) => [monthKeyLabel(m.month), m.amount_received, loansMonthly[i]?.principal_amount ?? 0, capitalMonthly[i]?.amount ?? 0])}
            totals={['TOTAL', totalOf(fundingMonthly, 'amount_received'), totalOf(loansMonthly, 'principal_amount'), totalOf(capitalMonthly, 'amount')]}
          />
        </>
      )}
    </div>
  )
}
