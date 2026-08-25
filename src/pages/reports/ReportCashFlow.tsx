import { useAuth } from '../../lib/auth'
import { usePeriod } from '../../lib/period'
import { useFinancialData } from '../../lib/useFinancialData'
import { computeCashFlow, computePnL } from '../../lib/reports'
import { ngn } from '../../lib/format'
import { PeriodBar } from '../../components/PeriodBar'
import { exportSingleSheet } from '../../lib/excel'

export function ReportCashFlow() {
  const { company } = useAuth()
  const period = usePeriod()
  const { data, loading, error } = useFinancialData(period.end)

  if (error) return <div className="alert error">{error}</div>
  const cf = data ? computeCashFlow(data, period.start, period.end) : null
  const pnl = data ? computePnL(data, period.start, period.end) : null

  function exportExcel() {
    if (!cf) return
    exportSingleSheet('Cash-Flow.xlsx', 'Cash Flow', [
      [company?.name ?? ''], ['Cash Flow Statement'], [period.label], [],
      ['OPERATING ACTIVITIES', ''],
      ['Customer receipts', cf.customerReceipts],
      ['Other operating receipts', cf.otherOperatingReceipts],
      ['Supplier payments', -cf.supplierPayments],
      ['Operating expense payments', -cf.operatingExpensePayments],
      ['Salaries', -cf.salaryPayments],
      ['Tax payments', -cf.taxPayments],
      ['Net operating cash flow', cf.netOperating],
      [],
      ['INVESTING ACTIVITIES', ''],
      ['Fixed asset purchases', -cf.fixedAssetPurchases],
      ['Net investing cash flow', cf.netInvesting],
      [],
      ['FINANCING ACTIVITIES', ''],
      ['Investor funding received', cf.investorFundingReceived],
      ['Loans received', cf.loansReceived],
      ['Capital contributions', cf.capitalContributions],
      ['Loan principal repayments', -cf.loanPrincipalRepaid],
      ['Loan interest paid', -cf.loanInterestPaid],
      ['Investor returns / repayments', -cf.investorReturnsPaid],
      ['Net financing cash flow', cf.netFinancing],
      [],
      ['RELATED BUSINESS MOVEMENTS (intercompany — NOT revenue)', ''],
      ['Related business inflows', cf.relatedInflows],
      ['Related business outflows', -cf.relatedOutflows],
      ['Net related business movement', cf.netRelated],
      [],
      ['NET CASH MOVEMENT', cf.netCashMovement]
    ])
  }

  const Row = ({ label, value, neg, strong }: { label: string; value: number; neg?: boolean; strong?: boolean }) => (
    <tr className={strong ? 'total' : ''}>
      <td>{label}</td>
      <td className={`num ${strong ? (value >= 0 ? 'pos' : 'neg') : ''}`}>
        {neg && value !== 0 ? `(${ngn(value)})` : ngn(strong ? value : value)}
      </td>
    </tr>
  )

  return (
    <div>
      <div className="page-head">
        <div><h1>Cash Flow</h1><p>{period.label}</p></div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!cf}>⬇ Excel</button>
          <button className="btn-sm" onClick={() => window.print()}>🖨 Print / PDF</button>
        </div>
      </div>
      <PeriodBar />
      {loading || !cf || !pnl ? <div className="spinner" /> : (
        <>
          <div className="alert info">
            Cash flow is <strong>not</strong> the same as profit. Net profit for this period is{' '}
            <strong>{ngn(pnl.netProfit)}</strong>; net cash movement is{' '}
            <strong>{ngn(cf.netCashMovement)}</strong>. The difference comes from receivables,
            payables, inventory and financing flows.
          </div>
          <div className="card">
            <h2>{company?.name}</h2>
            <p className="muted">Cash Flow Statement — {period.label}</p>
            <div className="table-wrap">
              <table className="data">
                <tbody>
                  <tr className="section"><td colSpan={2}>Operating activities</td></tr>
                  <Row label="Customer receipts" value={cf.customerReceipts} />
                  <Row label="Other operating receipts" value={cf.otherOperatingReceipts} />
                  <Row label="Supplier payments" value={cf.supplierPayments} neg />
                  <Row label="Operating expense payments" value={cf.operatingExpensePayments} neg />
                  <Row label="Salaries" value={cf.salaryPayments} neg />
                  <Row label="Tax payments" value={cf.taxPayments} neg />
                  <Row label="Net cash from operating activities" value={cf.netOperating} strong />

                  <tr className="section"><td colSpan={2}>Investing activities</td></tr>
                  <Row label="Fixed asset purchases" value={cf.fixedAssetPurchases} neg />
                  <Row label="Net cash from investing activities" value={cf.netInvesting} strong />

                  <tr className="section"><td colSpan={2}>Financing activities</td></tr>
                  <Row label="Investor funding received" value={cf.investorFundingReceived} />
                  <Row label="Loans received" value={cf.loansReceived} />
                  <Row label="Capital contributions" value={cf.capitalContributions} />
                  <Row label="Loan principal repayments" value={cf.loanPrincipalRepaid} neg />
                  <Row label="Loan interest paid" value={cf.loanInterestPaid} neg />
                  <Row label="Investor returns / repayments" value={cf.investorReturnsPaid} neg />
                  <Row label="Net cash from financing activities" value={cf.netFinancing} strong />

                  {(cf.relatedInflows > 0 || cf.relatedOutflows > 0) && (
                    <>
                      <tr className="section"><td colSpan={2}>Related business movements (intercompany — not revenue)</td></tr>
                      <Row label="Related business inflows" value={cf.relatedInflows} />
                      <Row label="Related business outflows" value={cf.relatedOutflows} neg />
                      <Row label="Net related business movement" value={cf.netRelated} strong />
                    </>
                  )}

                  <Row label="NET CASH MOVEMENT FOR THE PERIOD" value={cf.netCashMovement} strong />
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
