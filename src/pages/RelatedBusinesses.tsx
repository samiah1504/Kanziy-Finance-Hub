import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ngn, num, todayISO, formatDate, MONTH_NAMES } from '../lib/format'
import { Modal } from '../components/Modal'
import { Attachments } from '../components/Attachments'
import { exportSingleSheet } from '../lib/excel'
import {
  RB_TYPES, rbTypeMeta, rbTypeLabel, rbSignedAmount, computeRbBalances
} from '../lib/related'

type Tab = 'transactions' | 'businesses' | 'reconciliation'

/**
 * Related Businesses / Intercompany module.
 * Tracks money moving between Kanziy and separate related businesses
 * (first: Coodles World). These records NEVER appear in Kanziy sales,
 * revenue, VAT turnover or profit — only in the bank reconciliation,
 * the intercompany balance and the balance sheet receivable/payable.
 */
export function RelatedBusinesses() {
  const { company, canEdit } = useAuth()
  const [tab, setTab] = useState<Tab>('transactions')
  const [businesses, setBusinesses] = useState<any[]>([])
  const [txns, setTxns] = useState<any[]>([])
  const [bankAccounts, setBankAccounts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (!company) return
    setLoading(true)
    const [b, t, a] = await Promise.all([
      supabase.from('related_businesses').select('*')
        .eq('company_id', company.id).order('name'),
      supabase.from('related_business_transactions').select('*')
        .eq('company_id', company.id)
        .order('entry_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('bank_accounts').select('id, bank_name, account_identifier')
        .eq('company_id', company.id).order('bank_name')
    ])
    if (b.error) setError(b.error.message)
    else if (t.error) setError(t.error.message)
    setBusinesses(b.data ?? [])
    setTxns(t.data ?? [])
    setBankAccounts(a.data ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [company?.id])

  const businessName = (id: string) => businesses.find(b => b.id === id)?.name ?? '—'
  const balances = useMemo(() => computeRbBalances(businesses, txns), [businesses, txns])

  if (error?.includes('schema cache') || error?.includes('does not exist')) {
    return (
      <div className="alert warn">
        The Related Businesses tables are not in your database yet. Run{' '}
        <code>supabase/patches/002-related-businesses.sql</code> in the Supabase SQL Editor
        (browser only — see the file in the GitHub repository), then reload this page.
      </div>
    )
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>🔄 Related Businesses</h1>
          <p>Track transactions involving other businesses — never counted as Kanziy revenue.</p>
        </div>
      </div>
      <div className="alert info">
        Kanziy and its related businesses are separate legal entities. Money passing through
        Kanziy's bank on their behalf is recorded here so every bank line can be explained —
        it is excluded from Kanziy's sales, revenue, VAT turnover and profit.
      </div>
      {error && !loading && <div className="alert error">{error}</div>}

      <div className="seg no-print" style={{ marginBottom: 14 }}>
        <button className={tab === 'transactions' ? 'on' : ''} onClick={() => setTab('transactions')}>Transactions</button>
        <button className={tab === 'businesses' ? 'on' : ''} onClick={() => setTab('businesses')}>Businesses</button>
        <button className={tab === 'reconciliation' ? 'on' : ''} onClick={() => setTab('reconciliation')}>Reconciliation</button>
      </div>

      {loading ? <div className="spinner" /> : (
        <>
          {tab === 'transactions' && (
            <RbTransactions
              txns={txns} businesses={businesses} bankAccounts={bankAccounts}
              businessName={businessName} canEdit={canEdit} reload={load}
            />
          )}
          {tab === 'businesses' && (
            <RbBusinesses balances={balances} businesses={businesses} canEdit={canEdit} reload={load} />
          )}
          {tab === 'reconciliation' && (
            <RbReconciliation businesses={businesses} txns={txns} />
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
function RbTransactions({ txns, businesses, bankAccounts, businessName, canEdit, reload }: {
  txns: any[]; businesses: any[]; bankAccounts: any[]
  businessName: (id: string) => string
  canEdit: boolean; reload: () => Promise<void>
}) {
  const [editing, setEditing] = useState<any | null>(null)
  const [bizFilter, setBizFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('all')
  const [showVoid, setShowVoid] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const years = useMemo(
    () => [...new Set(txns.map(t => String(t.entry_date).slice(0, 4)))].sort().reverse(),
    [txns]
  )
  const filtered = txns.filter(t => {
    if (!showVoid && t.status === 'void') return false
    if (bizFilter !== 'all' && t.related_business_id !== bizFilter) return false
    const d = String(t.entry_date)
    if (yearFilter !== 'all' && d.slice(0, 4) !== yearFilter) return false
    if (monthFilter !== 'all' && d.slice(5, 7) !== monthFilter) return false
    return true
  })
  const active = filtered.filter(t => t.status !== 'void')
  const totalIn = active.filter(t => t.direction === 'in').reduce((s, t) => s + num(t.amount), 0)
  const totalOut = active.filter(t => t.direction === 'out').reduce((s, t) => s + num(t.amount), 0)

  async function voidRow(row: any) {
    const reason = window.prompt('Void this transaction? It stays in the audit trail. Enter a reason:')
    if (reason == null) return
    const { error: err } = await supabase.from('related_business_transactions')
      .update({ status: 'void', void_reason: reason || 'No reason given' }).eq('id', row.id)
    if (err) { setError(err.message); return }
    await reload()
  }

  function exportExcel() {
    exportSingleSheet('Related-Business-Transactions.xlsx', 'Related Business Txns', [
      ['Related Business Transactions (NOT Kanziy revenue)'], [],
      ['Date', 'Related Business', 'Transaction Type', 'Direction', 'Money In', 'Money Out', 'Description', 'Reference'],
      ...active.map(t => [
        t.entry_date, businessName(t.related_business_id), rbTypeLabel(t.transaction_type),
        t.direction === 'in' ? 'Money In' : 'Money Out',
        t.direction === 'in' ? num(t.amount) : '', t.direction === 'out' ? num(t.amount) : '',
        t.description ?? '', t.reference ?? ''
      ] as any),
      ['TOTAL', '', '', '', totalIn, totalOut, '', '']
    ])
  }

  return (
    <div>
      {error && <div className="alert error">{error}</div>}
      <div className="filters no-print">
        <select value={bizFilter} onChange={e => setBizFilter(e.target.value)} aria-label="Business filter">
          <option value="all">All businesses</option>
          {businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={yearFilter} onChange={e => setYearFilter(e.target.value)} aria-label="Year filter">
          <option value="all">All years</option>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={monthFilter} onChange={e => setMonthFilter(e.target.value)} aria-label="Month filter">
          <option value="all">All months</option>
          {MONTH_NAMES.map((n, i) => <option key={n} value={String(i + 1).padStart(2, '0')}>{n}</option>)}
        </select>
        <label className="muted" style={{ whiteSpace: 'nowrap' }}>
          <input type="checkbox" checked={showVoid} onChange={e => setShowVoid(e.target.checked)} />
          Show void
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn-sm" onClick={exportExcel} disabled={!active.length}>⬇ Excel</button>
        {canEdit && (
          <button className="btn-primary" onClick={() => setEditing({})}>+ Add transaction</button>
        )}
      </div>

      <div className="card">
        {filtered.length === 0 ? (
          <div className="empty">No related business transactions yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Date</th><th>Business</th><th>Type</th>
                  <th className="num">Money In</th><th className="num">Money Out</th>
                  <th>Reference</th><th />
                </tr>
              </thead>
              <tbody>
                {filtered.map(t => (
                  <tr key={t.id}
                    className={(t.status === 'void' ? 'void ' : '') + (canEdit ? 'clickable' : '')}
                    onClick={() => canEdit && setEditing(t)}>
                    <td>{formatDate(t.entry_date)}</td>
                    <td>{businessName(t.related_business_id)}</td>
                    <td>
                      {rbTypeLabel(t.transaction_type)}
                      {rbTypeMeta(t.transaction_type).memoOnly && <span className="mini">memo — no balance effect</span>}
                      {t.description && <span className="mini">{t.description}</span>}
                    </td>
                    <td className="num">{t.direction === 'in' ? ngn(t.amount) : ''}</td>
                    <td className="num">{t.direction === 'out' ? ngn(t.amount) : ''}</td>
                    <td>{t.reference ?? '—'}</td>
                    <td className="num">
                      {canEdit && t.status !== 'void' && (
                        <button className="btn-sm btn-danger" onClick={e => { e.stopPropagation(); voidRow(t) }}>Void</button>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="total">
                  <td>TOTAL</td><td /><td />
                  <td className="num">{ngn(totalIn)}</td>
                  <td className="num">{ngn(totalOut)}</td>
                  <td colSpan={2}>Net: {ngn(totalIn - totalOut)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing !== null && (
        <RbTxnForm
          row={editing} businesses={businesses} bankAccounts={bankAccounts}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await reload() }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
function RbTxnForm({ row, businesses, bankAccounts, onClose, onSaved }: {
  row: any; businesses: any[]; bankAccounts: any[]
  onClose: () => void; onSaved: () => void
}) {
  const { company } = useAuth()
  const isNew = !row.id
  const [v, setV] = useState({
    entry_date: row.entry_date ?? todayISO(),
    related_business_id: row.related_business_id ?? (businesses[0]?.id ?? ''),
    transaction_type: row.transaction_type ?? 'sale_received',
    direction: row.direction ?? 'in',
    amount: String(row.amount ?? ''),
    description: row.description ?? '',
    bank_account_id: row.bank_account_id ?? '',
    reference: row.reference ?? '',
    notes: row.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const meta = rbTypeMeta(v.transaction_type)
  const directionLocked = meta.fixedDirection != null

  function setType(type: string) {
    const m = rbTypeMeta(type)
    setV(x => ({ ...x, transaction_type: type, direction: m.fixedDirection ?? x.direction }))
  }

  async function save() {
    setError(null)
    if (!v.related_business_id) { setError('Select the related business.'); return }
    if (num(v.amount) <= 0) { setError('Enter an amount greater than zero.'); return }
    const payload = {
      entry_date: v.entry_date,
      related_business_id: v.related_business_id,
      transaction_type: v.transaction_type,
      direction: directionLocked ? meta.fixedDirection : v.direction,
      amount: num(v.amount),
      description: v.description,
      bank_account_id: v.bank_account_id || null,
      reference: v.reference || null,
      notes: v.notes || null
    }
    setSaving(true)
    let err
    if (isNew) {
      ({ error: err } = await supabase.from('related_business_transactions')
        .insert({ ...payload, company_id: company!.id }))
    } else {
      ({ error: err } = await supabase.from('related_business_transactions')
        .update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (err) { setError(err.message); return }
    onSaved()
  }

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} related business transaction`} onClose={onClose}>
      <div className="alert info">
        This will NOT appear in Kanziy sales, revenue, VAT turnover or profit — only in the
        bank reconciliation and the related business balance.
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="form-grid">
        <label className="field">
          <span>Date *</span>
          <input type="date" value={v.entry_date} onChange={e => setV({ ...v, entry_date: e.target.value })} />
        </label>
        <label className="field">
          <span>Related business *</span>
          <select value={v.related_business_id} onChange={e => setV({ ...v, related_business_id: e.target.value })}>
            {businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="field full">
          <span>Transaction type *</span>
          <select value={v.transaction_type} onChange={e => setType(e.target.value)}>
            {RB_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          {meta.hint && <span className="hint">{meta.hint}</span>}
        </label>
        <label className="field">
          <span>Amount (₦) *</span>
          <input type="number" step="0.01" min={0} inputMode="decimal" value={v.amount}
            onChange={e => setV({ ...v, amount: e.target.value })} />
        </label>
        <label className="field">
          <span>Direction *</span>
          <select value={directionLocked ? meta.fixedDirection! : v.direction}
            disabled={directionLocked}
            onChange={e => setV({ ...v, direction: e.target.value })}>
            <option value="in">Money In</option>
            <option value="out">Money Out</option>
          </select>
          {directionLocked && <span className="hint">Set automatically by the transaction type.</span>}
        </label>
        <label className="field">
          <span>Bank account</span>
          <select value={v.bank_account_id} onChange={e => setV({ ...v, bank_account_id: e.target.value })}>
            <option value="">— none / not through Kanziy bank —</option>
            {bankAccounts.map(a => (
              <option key={a.id} value={a.id}>{a.bank_name} — {a.account_identifier}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Reference</span>
          <input value={v.reference} onChange={e => setV({ ...v, reference: e.target.value })} />
        </label>
        <label className="field full">
          <span>Description</span>
          <input value={v.description} onChange={e => setV({ ...v, description: e.target.value })}
            placeholder="e.g. Coodles World customer payment — toy order" />
        </label>
        <label className="field full">
          <span>Notes</span>
          <textarea rows={2} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} />
        </label>
      </div>

      {!isNew && (
        <>
          <hr className="divider" />
          <Attachments table="related_business_transactions" recordId={row.id} />
        </>
      )}

      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
function RbBusinesses({ balances, businesses, canEdit, reload }: {
  balances: ReturnType<typeof computeRbBalances>
  businesses: any[]; canEdit: boolean; reload: () => Promise<void>
}) {
  const [editing, setEditing] = useState<any | null>(null)

  return (
    <div className="card">
      <h2>
        Related businesses
        {canEdit && (
          <button className="btn-sm btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing({})}>
            + Add related business
          </button>
        )}
      </h2>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Business Name</th><th>Relationship</th><th>Status</th>
              <th className="num">Current Balance</th><th>Position</th><th>Last Transaction</th>
            </tr>
          </thead>
          <tbody>
            {balances.map(b => (
              <tr key={b.id} className={canEdit ? 'clickable' : ''}
                onClick={() => canEdit && setEditing(businesses.find(x => x.id === b.id))}>
                <td><strong>{b.name}</strong></td>
                <td>{b.relationship}</td>
                <td><span className={`badge ${b.status === 'active' ? 'green' : 'gray'}`}>{b.status}</span></td>
                <td className="num">{ngn(Math.abs(b.balance))}</td>
                <td>{b.statusText}</td>
                <td>{b.lastDate ? formatDate(b.lastDate) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing !== null && (
        <RbBusinessForm row={editing} onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await reload() }} />
      )}
    </div>
  )
}

function RbBusinessForm({ row, onClose, onSaved }: { row: any; onClose: () => void; onSaved: () => void }) {
  const { company } = useAuth()
  const isNew = !row.id
  const [v, setV] = useState({
    name: row.name ?? '',
    relationship: row.relationship ?? 'Related Business',
    status: row.status ?? 'active',
    opening_balance: String(row.opening_balance ?? 0),
    notes: row.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!v.name.trim()) { setError('Business name is required.'); return }
    setSaving(true); setError(null)
    const payload = { ...v, name: v.name.trim(), opening_balance: num(v.opening_balance) }
    let err
    if (isNew) {
      ({ error: err } = await supabase.from('related_businesses')
        .insert({ ...payload, company_id: company!.id }))
    } else {
      ({ error: err } = await supabase.from('related_businesses').update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (err) {
      setError(err.message.includes('duplicate') ? 'A related business with that name already exists.' : err.message)
      return
    }
    onSaved()
  }

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} related business`} onClose={onClose}>
      {error && <div className="alert error">{error}</div>}
      <div className="form-grid">
        <label className="field"><span>Business name *</span>
          <input value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></label>
        <label className="field"><span>Relationship</span>
          <input value={v.relationship} onChange={e => setV({ ...v, relationship: e.target.value })} /></label>
        <label className="field"><span>Status</span>
          <select value={v.status} onChange={e => setV({ ...v, status: e.target.value })}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select></label>
        <label className="field"><span>Opening balance (₦, signed)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.opening_balance}
            onChange={e => setV({ ...v, opening_balance: e.target.value })} />
          <span className="hint">Positive = Kanziy owed them at the start; negative = they owed Kanziy. Usually 0.</span></label>
        <label className="field full"><span>Notes</span>
          <textarea rows={2} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></label>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
function RbReconciliation({ businesses, txns }: { businesses: any[]; txns: any[] }) {
  const [bizId, setBizId] = useState(businesses[0]?.id ?? '')
  const biz = businesses.find(b => b.id === bizId)

  const statement = useMemo(() => {
    if (!biz) return []
    const rows = txns
      .filter(t => t.related_business_id === bizId && t.status !== 'void')
      .sort((a, b) => (a.entry_date < b.entry_date ? -1 : a.entry_date > b.entry_date ? 1 : 0))
    let running = num(biz.opening_balance)
    return rows.map(t => {
      running = Math.round((running + rbSignedAmount(t)) * 100) / 100
      return { ...t, running }
    })
  }, [bizId, txns, biz])

  if (!biz) return <div className="empty">No related businesses yet.</div>

  const closing = statement.length ? statement[statement.length - 1].running : num(biz.opening_balance)
  const totalIn = statement.filter(t => t.direction === 'in' && !rbTypeMeta(t.transaction_type).memoOnly)
    .reduce((s, t) => s + num(t.amount), 0)
  const totalOut = statement.filter(t => t.direction === 'out' && !rbTypeMeta(t.transaction_type).memoOnly)
    .reduce((s, t) => s + num(t.amount), 0)
  const position =
    Math.abs(closing) < 0.01 ? 'Settled — nothing owed either way'
      : closing > 0 ? `Kanziy owes ${biz.name} ${ngn(closing)}` : `${biz.name} owes Kanziy ${ngn(Math.abs(closing))}`

  function exportExcel() {
    exportSingleSheet(`${biz!.name}-Reconciliation.xlsx`, 'Reconciliation', [
      [`${biz!.name} — Intercompany Reconciliation with Kanziy`], [],
      ['Opening balance', num(biz!.opening_balance)],
      [],
      ['Date', 'Type', 'Description', 'Money In', 'Money Out', 'Reference', 'Running Balance'],
      ...statement.map(t => [
        t.entry_date, rbTypeLabel(t.transaction_type), t.description ?? '',
        t.direction === 'in' ? num(t.amount) : '', t.direction === 'out' ? num(t.amount) : '',
        t.reference ?? '', t.running
      ] as any),
      [],
      ['Total money in', totalIn],
      ['Total money out', totalOut],
      ['Net movement', Math.round((totalIn - totalOut) * 100) / 100],
      ['Closing balance', closing],
      ['Position', position]
    ])
  }

  return (
    <div>
      <div className="filters no-print">
        <select value={bizId} onChange={e => setBizId(e.target.value)} aria-label="Business">
          {businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button className="btn-sm" onClick={exportExcel}>⬇ Excel</button>
        <button className="btn-sm" onClick={() => window.print()}>🖨 Print / PDF</button>
      </div>

      <div className="grid-stats" style={{ marginBottom: 14 }}>
        <div className="stat"><div className="label">Total received (in)</div><div className="value">{ngn(totalIn)}</div></div>
        <div className="stat"><div className="label">Total transferred (out)</div><div className="value">{ngn(totalOut)}</div></div>
        <div className="stat"><div className="label">Net movement</div><div className="value">{ngn(totalIn - totalOut)}</div></div>
        <div className="stat"><div className="label">Current position</div>
          <div className={`value ${closing > 0 ? 'neg' : 'pos'}`} style={{ fontSize: '.9rem' }}>{position}</div></div>
      </div>

      <div className="card">
        <h2>{biz.name} — statement</h2>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date</th><th>Type</th><th>Description</th>
                <th className="num">Money In</th><th className="num">Money Out</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5}><em>Opening balance</em></td>
                <td className="num">{ngn(biz.opening_balance)}</td>
              </tr>
              {statement.map(t => (
                <tr key={t.id}>
                  <td>{formatDate(t.entry_date)}</td>
                  <td>{rbTypeLabel(t.transaction_type)}
                    {rbTypeMeta(t.transaction_type).memoOnly && <span className="mini">memo</span>}</td>
                  <td>{t.description || '—'}{t.reference && <span className="mini">Ref: {t.reference}</span>}</td>
                  <td className="num">{t.direction === 'in' ? ngn(t.amount) : ''}</td>
                  <td className="num">{t.direction === 'out' ? ngn(t.amount) : ''}</td>
                  <td className="num">{ngn(t.running)}</td>
                </tr>
              ))}
              <tr className="total">
                <td colSpan={3}>CLOSING BALANCE — {position}</td>
                <td className="num">{ngn(totalIn)}</td>
                <td className="num">{ngn(totalOut)}</td>
                <td className="num">{ngn(closing)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          Balance convention: positive = Kanziy owes {biz.name}; negative = {biz.name} owes Kanziy.
          Memo records (e.g. “their funds used by Kanziy”) do not change the balance.
        </p>
      </div>
    </div>
  )
}
