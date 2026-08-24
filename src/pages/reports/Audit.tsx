import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import { usePeriod, INCORPORATION_DATE } from '../../lib/period'
import { loadFinancialData } from '../../lib/reportData'
import { buildManagementAccountsWorkbook } from '../../lib/managementAccounts'
import { exportWorkbook } from '../../lib/excel'
import { PeriodBar } from '../../components/PeriodBar'

/**
 * Audit Reports pack: schedules A–I exported to a single Excel workbook.
 * A Sales, B Purchases, C Expenses, D Investor Funding, E Loans,
 * F Capital Contributions, G Bank Reconciliation, H VAT Working, I CIT Working.
 */
export function Audit() {
  const { company } = useAuth()
  const period = usePeriod()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function generate() {
    if (!company) return
    setBusy(true); setError(null); setDone(false)
    try {
      const data = await loadFinancialData(company.id, period.end)
      const sheets = buildManagementAccountsWorkbook(
        data, company.name, company.incorporation_date ?? INCORPORATION_DATE,
        period.start, period.end, period.label
      )
      const byName = (n: string) => sheets.find(s => s.name === n)!
      exportWorkbook(`Audit-Schedules-${period.end}.xlsx`, [
        { name: 'A Sales Schedule', rows: byName('Sales Schedule').rows },
        { name: 'B Purchase Schedule', rows: byName('Purchase Report').rows },
        { name: 'C Expense Schedule', rows: byName('Expense Report').rows },
        { name: 'D Investor Funding', rows: byName('Investor Funding').rows },
        { name: 'E Loan Schedule', rows: byName('Loan Schedule').rows },
        { name: 'F Capital Contributions', rows: byName('Capital Contributions').rows },
        { name: 'G Bank Reconciliation', rows: byName('Bank Reconciliation').rows },
        { name: 'H VAT Working', rows: byName('VAT Working').rows },
        { name: 'I CIT Working', rows: byName('Tax Working').rows }
      ])
      setDone(true)
    } catch (e: any) {
      setError(e.message ?? 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  const SCHEDULES = [
    ['A', 'Sales Schedule', 'Monthly sales figures with detail'],
    ['B', 'Purchase Schedule', 'Monthly supplier purchases, invoice coverage, documented VAT'],
    ['C', 'Expense Schedule', 'Monthly operating expenses by category'],
    ['D', 'Investor Funding Schedule', 'All investor funding received and outstanding'],
    ['E', 'Loan Schedule', 'Loans received, repayments (principal vs interest) and balances'],
    ['F', 'Capital Contribution Schedule', 'Capital contributions received'],
    ['G', 'Bank Reconciliation', 'Classification of bank inflows and outflows vs registers'],
    ['H', 'VAT Working', 'Monthly VAT working papers (where applicable)'],
    ['I', 'CIT Working', 'Profit and manual tax adjustments']
  ]

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Audit Schedules</h1>
          <p>Tax-audit-ready schedules generated from the registers for the selected period.</p>
        </div>
      </div>
      <PeriodBar />
      {error && <div className="alert error">{error}</div>}
      {done && <div className="alert info">✓ Audit pack downloaded.</div>}
      <div className="card">
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Ref</th><th>Schedule</th><th>Contents</th></tr></thead>
            <tbody>
              {SCHEDULES.map(([ref, name, desc]) => (
                <tr key={ref}><td><strong>{ref}</strong></td><td>{name}</td><td className="muted">{desc}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn-primary" onClick={generate} disabled={busy}>
            {busy ? 'Generating…' : `⬇ Export Audit Schedules A–I (${period.label})`}
          </button>
        </div>
      </div>
    </div>
  )
}
