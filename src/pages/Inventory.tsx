import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ngn, num, monthKey, monthKeyLabel, todayISO } from '../lib/format'
import { Modal } from '../components/Modal'
import { exportSingleSheet } from '../lib/excel'

/**
 * Accounting-only inventory: one row per month with opening/closing values.
 * COGS = Opening + Purchases − Closing + Adjustments.
 * Months without a row treat purchases as fully sold (buy-to-order model).
 */
export function Inventory() {
  const { company, canEdit } = useAuth()
  const [rows, setRows] = useState<any[]>([])
  const [purchTotals, setPurchTotals] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<any | null>(null)

  async function load() {
    if (!company) return
    setLoading(true)
    const [inv, purch] = await Promise.all([
      supabase.from('inventory_periods').select('*')
        .eq('company_id', company.id).order('period_month', { ascending: false }),
      supabase.from('purchases').select('entry_date, amount, status')
        .eq('company_id', company.id)
    ])
    if (inv.error) setError(inv.error.message)
    setRows(inv.data ?? [])
    const map = new Map<string, number>()
    for (const p of purch.data ?? []) {
      if ((p as any).status === 'void') continue
      const mk = monthKey((p as any).entry_date)
      map.set(mk, (map.get(mk) ?? 0) + num((p as any).amount))
    }
    setPurchTotals(map)
    setLoading(false)
  }

  useEffect(() => { load() }, [company?.id])

  const computed = useMemo(() => rows.map(r => {
    const mk = monthKey(r.period_month)
    const purchases = r.purchases_override != null ? num(r.purchases_override) : (purchTotals.get(mk) ?? 0)
    const cogs = num(r.opening_inventory) + purchases - num(r.closing_inventory) + num(r.adjustments)
    return { ...r, mk, purchases, cogs }
  }), [rows, purchTotals])

  function exportExcel() {
    exportSingleSheet('Inventory-COGS.xlsx', 'Inventory COGS', [
      ['Inventory / Cost of Goods Sold'],
      ['COGS = Opening + Purchases − Closing + Adjustments'],
      [],
      ['Month', 'Opening', 'Purchases', 'Closing', 'Adjustments', 'COGS'],
      ...computed.map(r => [monthKeyLabel(r.mk), num(r.opening_inventory), r.purchases,
        num(r.closing_inventory), num(r.adjustments), r.cogs])
    ])
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Inventory / COGS</h1>
          <p>Financial inventory values only — not warehouse stock management.</p>
        </div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!computed.length}>⬇ Excel</button>
          {canEdit && <button className="btn-primary" onClick={() => setEditing({})}>+ Add month</button>}
        </div>
      </div>

      <div className="alert info">
        COGS = Opening Inventory + Purchases − Closing Inventory + Adjustments. Because Kanziy
        buys against confirmed customer orders, closing inventory can legitimately be low or zero.
        Months without a record here treat that month's purchases as fully sold.
      </div>
      {error && <div className="alert error">{error}</div>}

      <div className="card">
        {loading ? <div className="spinner" /> : computed.length === 0 ? (
          <div className="empty">No monthly inventory records yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">Opening</th>
                  <th className="num">Purchases</th>
                  <th className="num">Closing</th>
                  <th className="num">Adjustments</th>
                  <th className="num">COGS</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {computed.map(r => (
                  <tr key={r.id} className={canEdit ? 'clickable' : ''} onClick={() => canEdit && setEditing(r)}>
                    <td>{monthKeyLabel(r.mk)}</td>
                    <td className="num">{ngn(r.opening_inventory)}</td>
                    <td className="num">
                      {ngn(r.purchases)}
                      {r.purchases_override != null && <span className="mini">manual override</span>}
                    </td>
                    <td className="num">{ngn(r.closing_inventory)}</td>
                    <td className="num">{ngn(r.adjustments)}</td>
                    <td className="num"><strong>{ngn(r.cogs)}</strong></td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing !== null && (
        <InventoryForm
          row={editing}
          purchTotals={purchTotals}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load() }}
        />
      )}
    </div>
  )
}

function InventoryForm({ row, purchTotals, onClose, onSaved }: {
  row: any
  purchTotals: Map<string, number>
  onClose: () => void
  onSaved: () => void
}) {
  const { company } = useAuth()
  const isNew = !row.id
  const [month, setMonth] = useState<string>(isNew ? todayISO().slice(0, 7) : monthKey(row.period_month))
  const [opening, setOpening] = useState<string>(String(row.opening_inventory ?? 0))
  const [closing, setClosing] = useState<string>(String(row.closing_inventory ?? 0))
  const [adjustments, setAdjustments] = useState<string>(String(row.adjustments ?? 0))
  const [override, setOverride] = useState<string>(row.purchases_override != null ? String(row.purchases_override) : '')
  const [notes, setNotes] = useState<string>(row.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const autoPurchases = purchTotals.get(month) ?? 0
  const purchases = override !== '' ? num(override) : autoPurchases
  const cogs = num(opening) + purchases - num(closing) + num(adjustments)

  async function save() {
    setSaving(true); setError(null)
    const payload = {
      period_month: `${month}-01`,
      opening_inventory: num(opening),
      closing_inventory: num(closing),
      adjustments: num(adjustments),
      purchases_override: override === '' ? null : num(override),
      notes
    }
    let err
    if (isNew) {
      ({ error: err } = await supabase.from('inventory_periods')
        .insert({ ...payload, company_id: company!.id }))
    } else {
      ({ error: err } = await supabase.from('inventory_periods').update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (err) {
      setError(err.message.includes('duplicate') ? 'A record for this month already exists.' : err.message)
      return
    }
    onSaved()
  }

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} inventory month`} onClose={onClose}>
      {error && <div className="alert error">{error}</div>}
      <div className="form-grid">
        <label className="field">
          <span>Month *</span>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} disabled={!isNew} />
        </label>
        <label className="field">
          <span>Opening inventory (₦)</span>
          <input type="number" step="0.01" min={0} inputMode="decimal" value={opening} onChange={e => setOpening(e.target.value)} />
        </label>
        <label className="field">
          <span>Purchases (₦)</span>
          <input
            type="number" step="0.01" min={0} inputMode="decimal" value={override}
            placeholder={`Auto from Purchase Register: ${ngn(autoPurchases)}`}
            onChange={e => setOverride(e.target.value)}
          />
          <span className="hint">Leave blank to use the Purchase Register total for the month.</span>
        </label>
        <label className="field">
          <span>Closing inventory (₦)</span>
          <input type="number" step="0.01" min={0} inputMode="decimal" value={closing} onChange={e => setClosing(e.target.value)} />
          <span className="hint">Zero is fine when everything purchased was delivered to customers.</span>
        </label>
        <label className="field">
          <span>Adjustments (₦, + or −)</span>
          <input type="number" step="0.01" inputMode="decimal" value={adjustments} onChange={e => setAdjustments(e.target.value)} />
          <span className="hint">Write-offs, damage, corrections.</span>
        </label>
        <label className="field full">
          <span>Notes</span>
          <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
        </label>
      </div>
      <div className="alert info">
        Cost of Goods Sold for {monthKeyLabel(month)}: <strong>{ngn(cogs)}</strong>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}
