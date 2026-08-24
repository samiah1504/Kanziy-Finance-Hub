import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ngn, num, monthKey, monthKeyLabel, todayISO, lastDayOfMonth, round2 } from '../../lib/format'
import { Modal } from '../../components/Modal'
import { exportSingleSheet } from '../../lib/excel'

/**
 * VAT working papers — strictly manual. The system never adds VAT to sales,
 * never treats sales as VAT-inclusive, and never derives input VAT that
 * suppliers did not document. "Prefill" only copies register figures into the
 * editable form when the user explicitly asks, for manual review.
 */
export function TaxVat() {
  const { company, canEdit } = useAuth()
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<any | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (!company) return
    const { data, error: err } = await supabase.from('vat_workings').select('*')
      .eq('company_id', company.id).order('period_month', { ascending: false })
    if (err) setError(err.message)
    setRows(data ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [company?.id])

  function exportExcel() {
    exportSingleSheet('VAT-Working.xlsx', 'VAT Working', [
      ['VAT Working Papers'],
      ['All figures entered after manual review of Nigerian VAT rules and supporting documents.'],
      [],
      ['Month', 'Taxable Sales', 'Exempt Sales', 'Output VAT', 'Documented Input VAT', 'VAT Payable', 'Remitted', 'Relevant Turnover', 'Status'],
      ...rows.map(r => [monthKeyLabel(monthKey(r.period_month)), num(r.taxable_sales), num(r.exempt_sales),
        num(r.output_vat), num(r.input_vat_documented), num(r.vat_payable), num(r.vat_remitted),
        num(r.relevant_turnover), r.filing_status])
    ])
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>VAT Working Papers</h1>
          <p>Manual monthly VAT workings — reviewed against applicable Nigerian tax rules.</p>
        </div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!rows.length}>⬇ Excel</button>
          {canEdit && <button className="btn-primary" onClick={() => setEditing({})}>+ Add month</button>}
        </div>
      </div>

      <div className="alert info">
        The system does <strong>not</strong> add VAT to sales, does not treat sales as
        VAT-inclusive, and does not invent input VAT from purchases. Enter figures after manual
        review; the optional prefill only copies register totals into the form for you to check.
        {company?.vat_registered === false && ' Company VAT registration is not yet recorded — see Settings.'}
      </div>
      {error && <div className="alert error">{error}</div>}

      <div className="card">
        {loading ? <div className="spinner" /> : rows.length === 0 ? (
          <div className="empty">No VAT workings yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Month</th><th className="num">Taxable Sales</th><th className="num">Output VAT</th>
                  <th className="num">Input VAT (doc.)</th><th className="num">VAT Payable</th>
                  <th className="num">Remitted</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className={canEdit ? 'clickable' : ''} onClick={() => canEdit && setEditing(r)}>
                    <td>{monthKeyLabel(monthKey(r.period_month))}</td>
                    <td className="num">{ngn(r.taxable_sales)}</td>
                    <td className="num">{ngn(r.output_vat)}</td>
                    <td className="num">{ngn(r.input_vat_documented)}</td>
                    <td className="num"><strong>{ngn(r.vat_payable)}</strong></td>
                    <td className="num">{ngn(r.vat_remitted)}</td>
                    <td><span className={`badge ${r.filing_status === 'filed' ? 'green' : r.filing_status === 'reviewed' ? 'amber' : 'gray'}`}>{r.filing_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing !== null && (
        <VatForm row={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load() }} />
      )}
    </div>
  )
}

function VatForm({ row, onClose, onSaved }: { row: any; onClose: () => void; onSaved: () => void }) {
  const { company } = useAuth()
  const isNew = !row.id
  const [month, setMonth] = useState(isNew ? todayISO().slice(0, 7) : monthKey(row.period_month))
  const [v, setV] = useState({
    taxable_sales: String(row.taxable_sales ?? 0),
    exempt_sales: String(row.exempt_sales ?? 0),
    output_vat: String(row.output_vat ?? 0),
    input_vat_documented: String(row.input_vat_documented ?? 0),
    vat_remitted: String(row.vat_remitted ?? 0),
    remittance_date: row.remittance_date ?? '',
    relevant_turnover: String(row.relevant_turnover ?? 0),
    filing_status: row.filing_status ?? 'draft',
    notes: row.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prefillNote, setPrefillNote] = useState<string | null>(null)

  const payable = round2(num(v.output_vat) - num(v.input_vat_documented))

  /** Copies register figures into the editable fields — only on explicit request. */
  async function prefill() {
    if (!company) return
    const start = `${month}-01`
    const end = lastDayOfMonth(month)
    const [sales, purch] = await Promise.all([
      supabase.from('sales_entries').select('net_sales, status').eq('company_id', company.id)
        .gte('entry_date', start).lte('entry_date', end),
      supabase.from('purchases').select('vat_amount, status').eq('company_id', company.id)
        .gte('entry_date', start).lte('entry_date', end)
    ])
    const netSales = round2((sales.data ?? []).filter((s: any) => s.status !== 'void')
      .reduce((t: number, s: any) => t + num(s.net_sales), 0))
    const docInputVat = round2((purch.data ?? []).filter((p: any) => p.status !== 'void')
      .reduce((t: number, p: any) => t + num(p.vat_amount), 0))
    setV(x => ({
      ...x,
      taxable_sales: String(netSales),
      relevant_turnover: String(netSales),
      input_vat_documented: String(docInputVat)
    }))
    setPrefillNote(
      `Prefilled from registers: net sales ${ngn(netSales)}, supplier-documented input VAT ${ngn(docInputVat)}. ` +
      'Review every figure — adjust taxable vs exempt sales and enter output VAT manually per the applicable rules.'
    )
  }

  async function save() {
    setSaving(true); setError(null)
    const payload = {
      period_month: `${month}-01`,
      taxable_sales: num(v.taxable_sales),
      exempt_sales: num(v.exempt_sales),
      output_vat: num(v.output_vat),
      input_vat_documented: num(v.input_vat_documented),
      vat_remitted: num(v.vat_remitted),
      remittance_date: v.remittance_date || null,
      relevant_turnover: num(v.relevant_turnover),
      filing_status: v.filing_status,
      notes: v.notes
    }
    let err
    if (isNew) ({ error: err } = await supabase.from('vat_workings').insert({ ...payload, company_id: company!.id }))
    else ({ error: err } = await supabase.from('vat_workings').update(payload).eq('id', row.id))
    setSaving(false)
    if (err) {
      setError(err.message.includes('duplicate') ? 'A VAT working for this month already exists.' : err.message)
      return
    }
    onSaved()
  }

  const F = ({ k, label, hint }: { k: keyof typeof v; label: string; hint?: string }) => (
    <label className="field">
      <span>{label}</span>
      <input type="number" step="0.01" min={0} inputMode="decimal" value={v[k] as string}
        onChange={e => setV({ ...v, [k]: e.target.value })} />
      {hint && <span className="hint">{hint}</span>}
    </label>
  )

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} VAT working — ${monthKeyLabel(month)}`} onClose={onClose}>
      {error && <div className="alert error">{error}</div>}
      {prefillNote && <div className="alert warn">{prefillNote}</div>}
      <div className="btn-row" style={{ marginBottom: 10 }}>
        <button className="btn-sm" onClick={prefill}>Prefill from registers (review required)</button>
      </div>
      <div className="form-grid">
        <label className="field">
          <span>Month *</span>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} disabled={!isNew} />
        </label>
        <F k="taxable_sales" label="Taxable sales (₦)" />
        <F k="exempt_sales" label="VAT-exempt / non-taxable (₦)" />
        <F k="output_vat" label="Output VAT (₦)" hint="Entered manually — never auto-calculated from sales." />
        <F k="input_vat_documented" label="Documented input VAT (₦)" hint="Only VAT actually documented by suppliers." />
        <F k="relevant_turnover" label="Relevant turnover (₦)" />
        <F k="vat_remitted" label="VAT remitted (₦)" />
        <label className="field">
          <span>Remittance date</span>
          <input type="date" value={v.remittance_date} onChange={e => setV({ ...v, remittance_date: e.target.value })} />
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
      <div className="alert info">VAT payable (output − documented input): <strong>{ngn(payable)}</strong></div>
      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}
