import { useAuth } from '../../lib/auth'
import { usePeriod, INCORPORATION_DATE } from '../../lib/period'
import { useFinancialData } from '../../lib/useFinancialData'
import { computeBalanceSheet } from '../../lib/reports'
import { ngn, formatDate } from '../../lib/format'
import { PeriodBar } from '../../components/PeriodBar'
import { exportSingleSheet } from '../../lib/excel'

export function ReportBalanceSheet() {
  const { company } = useAuth()
  const period = usePeriod()
  const { data, loading, error } = useFinancialData(period.end)

  if (error) return <div className="alert error">{error}</div>
  const bs = data && company
    ? computeBalanceSheet(data, company.incorporation_date ?? INCORPORATION_DATE, period.end)
    : null

  function exportExcel() {
    if (!bs) return
    exportSingleSheet('Balance-Sheet.xlsx', 'Balance Sheet', [
      [company?.name ?? ''], [`Balance Sheet as at ${formatDate(period.end)}`], [],
      ['ASSETS', ''],
      ['Cash / Bank', bs.cashBank],
      ['Accounts Receivable', bs.accountsReceivable],
      ['Inventory', bs.inventory],
      ['Fixed Assets (at cost)', bs.fixedAssets],
      ['Due from Related Businesses', bs.dueFromRelated],
      ['TOTAL ASSETS', bs.totalAssets],
      [],
      ['LIABILITIES', ''],
      ['Accounts Payable', bs.accountsPayable],
      ['Investor Liabilities', bs.investorLiabilities],
      ['Loans Outstanding', bs.loansOutstanding],
      ['Tax Payables', bs.taxPayables],
      ['Due to Related Businesses', bs.dueToRelated],
      ['TOTAL LIABILITIES', bs.totalLiabilities],
      [],
      ['EQUITY', ''],
      ['Share Capital', bs.shareCapital],
      ['Additional Capital', bs.additionalCapital],
      ['Investor Funding (equity)', bs.investorEquity],
      ['Retained Earnings / Current P&L', bs.retainedEarnings],
      ['TOTAL EQUITY', bs.totalEquity],
      [],
      ['Liabilities + Equity', bs.liabilitiesPlusEquity],
      ['Check (Assets − Liab − Equity)', bs.imbalance]
    ])
  }

  const Row = ({ label, value, strong }: { label: string; value: number; strong?: boolean }) => (
    <tr className={strong ? 'total' : ''}><td>{label}</td><td className="num">{ngn(value)}</td></tr>
  )

  return (
    <div>
      <div className="page-head">
        <div><h1>Balance Sheet</h1><p>as at {formatDate(period.end)}</p></div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!bs}>⬇ Excel</button>
          <button className="btn-sm" onClick={() => window.print()}>🖨 Print / PDF</button>
        </div>
      </div>
      <PeriodBar />
      {loading || !bs ? <div className="spinner" /> : (
        <>
          {!bs.balanced && (
            <div className="alert warn">
              ⚠ <strong>Total Assets ≠ Total Liabilities + Equity.</strong> Difference:{' '}
              <strong>{ngn(bs.imbalance)}</strong>. Common causes: bank transactions not yet
              entered or classified, register cash amounts that don't match the bank, or
              opening balances not set. Use Bank → Reconciliation to trace it.
            </div>
          )}
          {bs.balanced && <div className="alert info">✓ The balance sheet balances.</div>}
          <div className="card">
            <h2>{company?.name}</h2>
            <p className="muted">Balance Sheet as at {formatDate(period.end)}</p>
            <div className="table-wrap">
              <table className="data">
                <tbody>
                  <tr className="section"><td colSpan={2}>Assets</td></tr>
                  <Row label="Cash / Bank" value={bs.cashBank} />
                  <Row label="Accounts Receivable" value={bs.accountsReceivable} />
                  <Row label="Inventory" value={bs.inventory} />
                  <Row label="Fixed Assets (at cost)" value={bs.fixedAssets} />
                  {bs.dueFromRelated > 0 && <Row label="Due from Related Businesses" value={bs.dueFromRelated} />}
                  <Row label="TOTAL ASSETS" value={bs.totalAssets} strong />

                  <tr className="section"><td colSpan={2}>Liabilities</td></tr>
                  <Row label="Accounts Payable (suppliers & expenses)" value={bs.accountsPayable} />
                  <Row label="Investor Liabilities" value={bs.investorLiabilities} />
                  <Row label="Loans Outstanding (principal + interest)" value={bs.loansOutstanding} />
                  <Row label="Tax Payables" value={bs.taxPayables} />
                  {bs.dueToRelated > 0 && <Row label="Due to Related Businesses" value={bs.dueToRelated} />}
                  <Row label="TOTAL LIABILITIES" value={bs.totalLiabilities} strong />

                  <tr className="section"><td colSpan={2}>Equity</td></tr>
                  <Row label="Share Capital" value={bs.shareCapital} />
                  <Row label="Additional Capital Contributions" value={bs.additionalCapital} />
                  <Row label="Investor Funding (equity-classified)" value={bs.investorEquity} />
                  <Row label="Retained Earnings / Current Period P&L" value={bs.retainedEarnings} />
                  <Row label="TOTAL EQUITY" value={bs.totalEquity} strong />

                  <Row label="TOTAL LIABILITIES + EQUITY" value={bs.liabilitiesPlusEquity} strong />
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
