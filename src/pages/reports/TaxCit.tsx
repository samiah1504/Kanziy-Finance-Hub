import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ngn, num, round2 } from '../../lib/format'
import { Modal } from '../../components/Modal'
import { exportSingleSheet } from '../../lib/excel'
import { loadFinancialData } from '../../lib/reportData'
import { computePnL } from '../../lib/reports'
import { INCORPORATION_DATE } from '../../lib/period'

/**
 * CIT working papers by fiscal year. Accounting profit can be prefilled from
 * the P&L on request; tax adjustments, the applicable rate and the final CIT
 * amount are entered manually after reviewing the applicable rules — the
 * system never determines tax liability by itself.
 */
export function TaxCit() {
  const { company, canEdit } = useAuth()
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<any | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (!company) return
    const { data, error: err } = await supabase.from('cit_workings').select('*')
      .eq('company_id', company.id).order('fiscal_year', { ascending: false })
    if (err) setError(err.message)
    setRows(data ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [company?.id])

  function exportExcel() {
    exportSingleSheet('CIT-Working.xlsx', 'CIT Working', [
      ['Company Income Tax Working Papers'],
      ['Adjustments, rates and CIT amounts entered after manual review of applicable rules.'],
      [],
      ['Fiscal Year', 'Accounting Profit', 'Disallowed Expenses', 'Exempt Income',
       'Capital Allowances', 'Other Adjustments', 'Taxable Profit', 'CIT Rate %', 'CIT Amount', 'CIT Paid', 'Status'],
      ...rows.map(r => [r.fiscal_year, num(r.accounting_profit), num(r.disallowed_expenses),
        num(r.exempt_income), num(r.capital_allowances), num(r.other_adjustments),
        num(r.taxable_profit), r.cit_rate_applied ?? '', num(r.cit_amount), num(r.cit_paid), r.filing_status])
    ])
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>CIT Working Papers</h1>
          <p>Company income tax workings by fiscal year — profit plus manual tax adjustments.</p>
        </div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!rows.length}>⬇ Excel</button>
          {canEdit && <button className="btn-primary" onClick={() => setEditing({})}>+ Add fiscal year</button>}
        </div>
      </div>
      <div className="alert info">
        The system never determines CIT liability automatically. It can prefill accounting profit
        from the P&amp;L; adjustments, the applicable rate and the CIT amount are entered manually
        after review of the applicable Nigerian rules.
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="card">
        {loading ? <div className="spinner" /> : rows.length === 0 ? (
          <div className="empty">No CIT workings yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Year</th><th className="num">Accounting Profit</th><th className="num">Taxable Profit</th>
                  <th className="num">CIT Amount</th><th className="num">CIT Paid</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className={canEdit ? 'clickable' : ''} onClick={() => canEdit && setEditing(r)}>
                    <td>{r.fiscal_year}</td>
                    <td className="num">{ngn(r.accounting_profit)}</td>
                    <td className="num">{ngn(r.taxable_profit)}</td>
                    <td className="num"><strong>{ngn(r.cit_amount)}</strong></td>
                    <td className="num">{ngn(r.cit_paid)}</td>
                    <td><span className={`badge ${r.filing_status === 'filed' ? 'green' : r.filing_status === 'reviewed' ? 'amber' : 'gray'}`}>{r.filing_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {editing !== null && (
        <CitForm row={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load() }} />
      )}
    </div>
  )
}

function CitForm({ row, onClose, onSaved }: { row: any; onClose: () => void; onSaved: () => void }) {
  const { company } = useAuth()
  const isNew = !row.id
  const [year, setYear] = useState<string>(String(row.fiscal_year ?? new Date().getFullYear()))
  const [v, setV] = useState({
    accounting_profit: String(row.accounting_profit ?? 0),
    disallowed_expenses: String(row.disallowed_expenses ?? 0),
    exempt_income: String(row.exempt_income ?? 0),
    capital_allowances: String(row.capital_allowances ?? 0),
    other_adjustments: String(row.other_adjustments ?? 0),
    cit_rate_applied: row.cit_rate_applied != null ? String(row.cit_rate_applied) : '',
    cit_amount: String(row.cit_amount ?? 0),
    cit_paid: String(row.cit_paid ?? 0),
    filing_status: row.filing_status ?? 'draft',
    notes: row.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prefillNote, setPrefillNote] = useState<string | null>(null)

  const taxableProfit = round2(
    num(v.accounting_profit) + num(v.disallowed_expenses) - num(v.exempt_income) -
    num(v.capital_allowances) + num(v.other_adjustments)
  )

  async function prefillProfit() {
    if (!company) return
    const y = Number(year)
    const start = y === 2025 ? INCORPORATION_DATE : `${y}-01-01`
    const end = `${y}-12-31`
    const data = await loadFinancialData(company.id, end)
    const pnl = computePnL(data, start, end)
    setV(x => ({ ...x, accounting_profit: String(pnl.netProfit) }))
    setPrefillNote(
      `Accounting profit prefilled from the P&L for ${start} – ${end}: ${ngn(pnl.netProfit)}. ` +
      'Enter tax adjustments and the applicable rate manually.'
    )
  }

  async function save() {
    setSaving(true); setError(null)
    const y = Number(year)
    const payload = {
      fiscal_year: y,
      period_start: y === 2025 ? INCORPORATION_DATE : `${y}-01-01`,
      period_end: `${y}-12-31`,
      accounting_profit: num(v.accounting_profit),
      disallowed_expenses: num(v.disallowed_expenses),
      exempt_income: num(v.exempt_income),
      capital_allowances: num(v.capital_allowances),
      other_adjustments: num(v.other_adjustments),
      cit_rate_applied: v.cit_rate_applied === '' ? null : num(v.cit_rate_applied),
      cit_amount: num(v.cit_amount),
      cit_paid: num(v.cit_paid),
      filing_status: v.filing_status,
      notes: v.notes
    }
    let err
    if (isNew) ({ error: err } = await supabase.from('cit_workings').insert({ ...payload, company_id: company!.id }))
    else ({ error: err } = await supabase.from('cit_workings').update(payload).eq('id', row.id))
    setSaving(false)
    if (err) {
      setError(err.message.includes('duplicate') ? 'A CIT working for this fiscal year already exists.' : err.message)
      return
    }
    onSaved()
  }

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} CIT working — ${year}`} onClose={onClose}>
      {error && <div className="alert error">{error}</div>}
      {prefillNote && <div className="alert warn">{prefillNote}</div>}
      <div className="btn-row" style={{ marginBottom: 10 }}>
        <button className="btn-sm" onClick={prefillProfit}>Prefill accounting profit from P&amp;L</button>
      </div>
      <div className="form-grid">
        <label className="field">
          <span>Fiscal year *</span>
          <input type="number" value={year} min={2025} onChange={e => setYear(e.target.value)} disabled={!isNew} />
        </label>
        <label className="field">
          <span>Accounting profit / (loss) (₦)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.accounting_profit}
            onChange={e => setV({ ...v, accounting_profit: e.target.value })} />
        </label>
        <label className="field">
          <span>Disallowed expenses (₦)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.disallowed_expenses}
            onChange={e => setV({ ...v, disallowed_expenses: e.target.value })} />
        </label>
        <label className="field">
          <span>Exempt income (₦)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.exempt_income}
            onChange={e => setV({ ...v, exempt_income: e.target.value })} />
        </label>
        <label className="field">
          <span>Capital allowances (₦)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.capital_allowances}
            onChange={e => setV({ ...v, capital_allowances: e.target.value })} />
        </label>
        <label className="field">
          <span>Other adjustments (₦, + or −)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.other_adjustments}
            onChange={e => setV({ ...v, other_adjustments: e.target.value })} />
        </label>
        <label className="field">
          <span>CIT rate applied (%)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.cit_rate_applied}
            onChange={e => setV({ ...v, cit_rate_applied: e.target.value })} />
          <span className="hint">Per the applicable rules for the company's size/turnover — entered manually.</span>
        </label>
        <label className="field">
          <span>CIT amount (₦)</span>
          <input type="number" step="0.01" min={0} inputMode="decimal" value={v.cit_amount}
            onChange={e => setV({ ...v, cit_amount: e.target.value })} />
          <span className="hint">Final figure after manual review — not auto-assessed.</span>
        </label>
        <label className="field">
          <span>CIT paid (₦)</span>
          <input type="number" step="0.01" min={0} inputMode="decimal" value={v.cit_paid}
            onChange={e => setV({ ...v, cit_paid: e.target.value })} />
        </label>
        <label className="field">
          <span>Status</span>
          <select value={v.filing_status} onChange={e => setV({ ...v, filing_status: e.target.value })}>
            <option value="draft">Draft</option>
            <option value="reviewed">Reviewed</option>
            <option value="filed">Filed</option>
          </select>
        </label>
        <label className="field full">
          <span>Notes</span>
          <textarea rows={2} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} />
        </label>
      </div>
      <div className="alert info">Taxable profit (after adjustments): <strong>{ngn(taxableProfit)}</strong></div>
      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}
