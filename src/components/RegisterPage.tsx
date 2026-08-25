import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { formatDate, ngn, num, todayISO, MONTH_NAMES } from '../lib/format'
import { Modal } from './Modal'
import { Attachments } from './Attachments'
import { exportSingleSheet, type Row } from '../lib/excel'
import type { FieldDef, RegisterConfig } from '../registers/types'

/**
 * Config-driven financial register: list + filters + totals + add/edit
 * modal + void (never delete) + duplicate warning + Excel export +
 * supporting-document attachments.
 */
export function RegisterPage({ config }: { config: RegisterConfig }) {
  const { company, canEdit } = useAuth()
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<any | null>(null) // row or {} for new
  const [yearFilter, setYearFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [showVoid, setShowVoid] = useState(false)

  // dynamic select options
  const [expenseCategories, setExpenseCategories] = useState<string[]>([])
  const [bankAccounts, setBankAccounts] = useState<{ id: string; label: string }[]>([])
  const [relatedBusinesses, setRelatedBusinesses] = useState<{ id: string; label: string }[]>([])
  const [fieldFilters, setFieldFilters] = useState<Record<string, string>>({})

  const needsCategories = config.fields.some(f => f.optionsFrom === 'expenseCategories')
  const needsBanks = config.fields.some(f => f.optionsFrom === 'bankAccounts')
  const needsRelated = config.fields.some(f => f.optionsFrom === 'relatedBusinesses')

  async function load() {
    if (!company) return
    setLoading(true); setError(null)
    const { data, error: err } = await supabase
      .from(config.table)
      .select('*')
      .eq('company_id', company.id)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
    if (err) setError(err.message)
    setRows(data ?? [])
    setLoading(false)
  }

  useEffect(() => {
    load()
    if (needsCategories && company) {
      supabase.from('expense_categories').select('name')
        .eq('company_id', company.id).eq('is_active', true).order('name')
        .then(({ data }) => setExpenseCategories((data ?? []).map((c: any) => c.name)))
    }
    if (needsBanks && company) {
      supabase.from('bank_accounts').select('id, bank_name, account_identifier')
        .eq('company_id', company.id).order('bank_name')
        .then(({ data }) => setBankAccounts(
          (data ?? []).map((a: any) => ({ id: a.id, label: `${a.bank_name} — ${a.account_identifier}` }))
        ))
    }
    if (needsRelated && company) {
      supabase.from('related_businesses').select('id, name')
        .eq('company_id', company.id).eq('status', 'active').order('name')
        .then(({ data }) => setRelatedBusinesses(
          (data ?? []).map((b: any) => ({ id: b.id, label: b.name }))
        ))
    }
  }, [company?.id, config.table])

  const years = useMemo(() => {
    const set = new Set(rows.map(r => String(r.entry_date).slice(0, 4)))
    return [...set].sort().reverse()
  }, [rows])

  const filtered = useMemo(() => rows.filter(r => {
    if (!showVoid && r.status === 'void') return false
    const d = String(r.entry_date)
    if (yearFilter !== 'all' && d.slice(0, 4) !== yearFilter) return false
    if (monthFilter !== 'all' && d.slice(5, 7) !== monthFilter) return false
    for (const [key, val] of Object.entries(fieldFilters)) {
      if (val !== 'all' && String(r[key] ?? '') !== val) return false
    }
    if (search) {
      const hay = JSON.stringify(r).toLowerCase()
      if (!hay.includes(search.toLowerCase())) return false
    }
    return true
  }), [rows, yearFilter, monthFilter, search, showVoid, fieldFilters])

  const totals = useMemo(() => {
    const out: Record<string, number> = {}
    for (const key of config.totalKeys ?? []) {
      out[key] = filtered
        .filter(r => r.status !== 'void')
        .reduce((s, r) => s + num(r[key]), 0)
    }
    return out
  }, [filtered, config.totalKeys])

  function cellValue(row: any, col: { key: string; type?: string; render?: (r: any) => string }) {
    if (col.render) return col.render(row)
    const v = row[col.key]
    if (col.type === 'money') return ngn(v)
    if (col.type === 'date') return formatDate(v)
    if (col.type === 'boolean') return v ? 'Yes' : 'No'
    return v ?? '—'
  }

  async function voidRow(row: any) {
    const reason = window.prompt(
      `Void this ${config.singular.toLowerCase()}? Posted records are never deleted — voiding keeps the audit trail. Enter a reason:`
    )
    if (reason == null) return
    const { error: err } = await supabase
      .from(config.table)
      .update({ status: 'void', void_reason: reason || 'No reason given' })
      .eq('id', row.id)
    if (err) { setError(err.message); return }
    await load()
  }

  function exportExcel() {
    const header: Row = config.listColumns.map(c => c.label)
    const body: Row[] = filtered.map(r =>
      config.listColumns.map(c => {
        if (c.type === 'money') return num(r[c.key])
        return cellValue(r, c) as string
      })
    )
    const totalRow: Row = config.listColumns.map((c, i) => {
      if (i === 0) return 'TOTAL'
      return config.totalKeys?.includes(c.key) ? totals[c.key] : ''
    })
    exportSingleSheet(
      `${config.exportName}.xlsx`,
      config.title.slice(0, 31),
      [[config.title], [], header, ...body, totalRow]
    )
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{config.title}</h1>
          {config.description && <p>{config.description}</p>}
        </div>
        <div className="btn-row">
          <button className="btn-sm" onClick={exportExcel} disabled={!filtered.length}>⬇ Excel</button>
          {canEdit && (
            <button className="btn-primary" onClick={() => setEditing({})}>
              + Add {config.singular}
            </button>
          )}
        </div>
      </div>

      {config.guard && <div className="alert info">{config.guard}</div>}
      {error && <div className="alert error">{error}</div>}

      <div className="filters no-print">
        <select value={yearFilter} onChange={e => setYearFilter(e.target.value)} aria-label="Year filter">
          <option value="all">All years</option>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={monthFilter} onChange={e => setMonthFilter(e.target.value)} aria-label="Month filter">
          <option value="all">All months</option>
          {MONTH_NAMES.map((n, i) => (
            <option key={n} value={String(i + 1).padStart(2, '0')}>{n}</option>
          ))}
        </select>
        {(config.filterFields ?? []).map(ff => (
          <select
            key={ff.key}
            value={fieldFilters[ff.key] ?? 'all'}
            onChange={e => setFieldFilters(f => ({ ...f, [ff.key]: e.target.value }))}
            aria-label={ff.label}
          >
            <option value="all">All — {ff.label}</option>
            {ff.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ))}
        <input
          placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)}
          aria-label="Search" style={{ flex: 1, minWidth: 140 }}
        />
        <label className="muted" style={{ whiteSpace: 'nowrap' }}>
          <input type="checkbox" checked={showVoid} onChange={e => setShowVoid(e.target.checked)} />
          Show void
        </label>
      </div>

      <div className="card">
        {loading ? <div className="spinner" /> : filtered.length === 0 ? (
          <div className="empty">No records yet. {canEdit ? `Use “+ Add ${config.singular}” to create the first one.` : ''}</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {config.listColumns.map(c => (
                    <th key={c.key} className={c.type === 'money' ? 'num' : ''}>{c.label}</th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr
                    key={r.id}
                    className={(r.status === 'void' ? 'void ' : '') + (canEdit ? 'clickable' : '')}
                    onClick={() => canEdit && setEditing(r)}
                  >
                    {config.listColumns.map(c => (
                      <td key={c.key} className={c.type === 'money' ? 'num' : ''}>
                        {cellValue(r, c)}
                      </td>
                    ))}
                    <td className="num">
                      {canEdit && r.status !== 'void' && (
                        <button
                          className="btn-sm btn-danger"
                          onClick={e => { e.stopPropagation(); voidRow(r) }}
                        >
                          Void
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {config.totalKeys && config.totalKeys.length > 0 && (
                  <tr className="total">
                    {config.listColumns.map((c, i) => (
                      <td key={c.key} className={c.type === 'money' ? 'num' : ''}>
                        {i === 0 ? 'TOTAL' : config.totalKeys!.includes(c.key) ? ngn(totals[c.key]) : ''}
                      </td>
                    ))}
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing !== null && (
        <RegisterForm
          config={config}
          row={editing}
          rows={rows}
          expenseCategories={expenseCategories}
          bankAccounts={bankAccounts}
          relatedBusinesses={relatedBusinesses}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load() }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

function RegisterForm({
  config, row, rows, expenseCategories, bankAccounts, relatedBusinesses, onClose, onSaved
}: {
  config: RegisterConfig
  row: any
  rows: any[]
  expenseCategories: string[]
  bankAccounts: { id: string; label: string }[]
  relatedBusinesses: { id: string; label: string }[]
  onClose: () => void
  onSaved: () => void
}) {
  const { company } = useAuth()
  const isNew = !row.id
  const [values, setValues] = useState<Record<string, any>>(() => {
    const v: Record<string, any> = {}
    for (const f of config.fields) {
      if (!isNew) v[f.key] = row[f.key] ?? defaultFor(f)
      else v[f.key] = defaultFor(f)
    }
    return v
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dupWarning, setDupWarning] = useState(false)

  function defaultFor(f: FieldDef) {
    if (f.defaultValue !== undefined) return f.defaultValue
    switch (f.type) {
      case 'date': return todayISO()
      case 'money': case 'number': case 'percent': return 0
      case 'boolean': return false
      default: return ''
    }
  }

  function set(key: string, value: any) {
    setValues(v => ({ ...v, [key]: value }))
    setDupWarning(false)
  }

  function optionsFor(f: FieldDef) {
    if (f.optionsFrom === 'expenseCategories') {
      return expenseCategories.map(c => ({ value: c, label: c }))
    }
    if (f.optionsFrom === 'bankAccounts') {
      return [{ value: '', label: '— none —' }, ...bankAccounts.map(a => ({ value: a.id, label: a.label }))]
    }
    if (f.optionsFrom === 'relatedBusinesses') {
      return relatedBusinesses.map(b => ({ value: b.id, label: b.label }))
    }
    return f.options ?? []
  }

  function findDuplicate(): boolean {
    if (!config.dupCheckKeys?.length) return false
    return rows.some(r =>
      r.id !== row.id &&
      r.status !== 'void' &&
      config.dupCheckKeys!.every(k => String(r[k] ?? '') === String(values[k] ?? ''))
    )
  }

  async function save(confirmDuplicate = false) {
    setError(null)
    for (const f of config.fields) {
      const visible = !f.showIf || f.showIf(values)
      if (f.required && visible && (values[f.key] === '' || values[f.key] == null)) {
        setError(`${f.label} is required.`); return
      }
    }
    const validationError = config.validate?.(values)
    if (validationError) { setError(validationError); return }

    if (!confirmDuplicate && findDuplicate()) {
      setDupWarning(true)
      return
    }

    const payload: Record<string, any> = {}
    for (const f of config.fields) {
      let v = values[f.key]
      if (f.type === 'money' || f.type === 'number' || f.type === 'percent') v = num(v)
      if (v === '' && (f.type === 'date' || f.type === 'select')) v = null
      payload[f.key] = v
    }

    setSaving(true)
    let err
    if (isNew) {
      ({ error: err } = await supabase.from(config.table).insert({ ...payload, company_id: company!.id }))
    } else {
      ({ error: err } = await supabase.from(config.table).update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (err) { setError(friendlyDbError(err.message)); return }
    onSaved()
  }

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} ${config.singular}`} onClose={onClose}>
      {config.guard && <div className="alert info">{config.guard}</div>}
      {error && <div className="alert error">{error}</div>}
      {dupWarning && (
        <div className="alert warn">
          ⚠ Possible duplicate: another record with the same key details already exists.
          Check before saving again — click “Save anyway” if this is genuinely a separate record.
        </div>
      )}
      <div className="form-grid">
        {config.fields.map(f => {
          if (f.showIf && !f.showIf(values)) return null
          const opts = optionsFor(f)
          return (
            <label key={f.key} className={`field ${f.fullWidth || f.type === 'textarea' ? 'full' : ''}`}>
              <span>{f.label}{f.required ? ' *' : ''}</span>
              {f.type === 'select' ? (
                <select value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                  {!f.required && !opts.some(o => o.value === '') && <option value="">—</option>}
                  {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : f.type === 'boolean' ? (
                <span style={{ display: 'flex', alignItems: 'center', minHeight: 38 }}>
                  <input
                    type="checkbox" checked={Boolean(values[f.key])}
                    onChange={e => set(f.key, e.target.checked)}
                  />
                  <span className="muted">Yes</span>
                </span>
              ) : f.type === 'textarea' ? (
                <textarea rows={2} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} />
              ) : (
                <input
                  type={f.type === 'date' ? 'date' : (f.type === 'text' ? 'text' : 'number')}
                  inputMode={f.type === 'money' || f.type === 'number' || f.type === 'percent' ? 'decimal' : undefined}
                  step={f.type === 'money' ? '0.01' : f.type === 'percent' ? '0.01' : undefined}
                  min={f.type === 'money' ? 0 : undefined}
                  value={values[f.key] ?? ''}
                  onChange={e => set(f.key, e.target.value)}
                />
              )}
              {f.hint && <span className="hint">{f.hint}</span>}
            </label>
          )
        })}
      </div>

      {!isNew && (
        <>
          <hr className="divider" />
          <Attachments table={config.table} recordId={row.id} />
        </>
      )}

      <div className="modal-actions">
        <button onClick={onClose}>Cancel</button>
        {dupWarning ? (
          <button className="btn-primary" disabled={saving} onClick={() => save(true)}>
            {saving ? 'Saving…' : 'Save anyway'}
          </button>
        ) : (
          <button className="btn-primary" disabled={saving} onClick={() => save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
      </div>
    </Modal>
  )
}

function friendlyDbError(message: string): string {
  if (message.includes('purchases_vat_only_when_documented') ||
      message.includes('expenses_vat_only_when_documented')) {
    return 'VAT amount can only be entered when VAT was actually charged/documented by the supplier. The system never invents VAT.'
  }
  if (message.includes('other_income_not_financing')) {
    return 'Investor funding, loans and capital contributions are NOT income. Record them in their own registers under Transactions.'
  }
  if (message.includes('bank_txn_one_side')) {
    return 'A bank transaction must be either a debit or a credit, not both.'
  }
  if (message.includes('row-level security')) {
    return 'You do not have permission to make this change. Ask an Admin to update your role.'
  }
  return message
}
