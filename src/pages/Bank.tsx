import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { usePeriod } from '../lib/period'
import { useFinancialData } from '../lib/useFinancialData'
import { computeReconciliation, cashAt } from '../lib/reports'
import { ngn, num, todayISO } from '../lib/format'
import { PeriodBar } from '../components/PeriodBar'
import { Modal } from '../components/Modal'
import { RegisterPage } from '../components/RegisterPage'
import { bankTxnConfig, TXN_TYPES } from '../registers/bankConfig'
import { rbTypeLabel } from '../lib/related'
import { exportSingleSheet } from '../lib/excel'
import * as XLSX from 'xlsx'

type Tab = 'transactions' | 'accounts' | 'import' | 'reconciliation'

export function Bank() {
  const [tab, setTab] = useState<Tab>('transactions')
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Bank</h1>
          <p>Bank transaction register & reconciliation — not an online banking integration.</p>
        </div>
      </div>
      <div className="seg no-print" style={{ marginBottom: 14 }}>
        <button className={tab === 'transactions' ? 'on' : ''} onClick={() => setTab('transactions')}>Transactions</button>
        <button className={tab === 'accounts' ? 'on' : ''} onClick={() => setTab('accounts')}>Accounts</button>
        <button className={tab === 'import' ? 'on' : ''} onClick={() => setTab('import')}>Import Statement</button>
        <button className={tab === 'reconciliation' ? 'on' : ''} onClick={() => setTab('reconciliation')}>Reconciliation</button>
      </div>
      {tab === 'transactions' && <RegisterPage key="txns" config={bankTxnConfig} />}
      {tab === 'accounts' && <BankAccounts />}
      {tab === 'import' && <CsvImport onDone={() => setTab('transactions')} />}
      {tab === 'reconciliation' && <Reconciliation />}
    </div>
  )
}

// ---------------------------------------------------------------------------
function BankAccounts() {
  const { company, canEdit } = useAuth()
  const [accounts, setAccounts] = useState<any[]>([])
  const [editing, setEditing] = useState<any | null>(null)
  const [loading, setLoading] = useState(true)

  async function load() {
    if (!company) return
    const { data } = await supabase.from('bank_accounts').select('*')
      .eq('company_id', company.id).order('bank_name')
    setAccounts(data ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [company?.id])

  return (
    <div className="card">
      <h2>
        Bank accounts
        {canEdit && (
          <button className="btn-sm btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing({})}>
            + Add account
          </button>
        )}
      </h2>
      {loading ? <div className="spinner" /> : accounts.length === 0 ? (
        <div className="empty">No bank accounts yet. Add one before entering bank transactions.</div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>Bank</th><th>Account</th><th>Name</th><th className="num">Opening Balance</th><th>Opening Date</th><th>Active</th></tr>
            </thead>
            <tbody>
              {accounts.map(a => (
                <tr key={a.id} className={canEdit ? 'clickable' : ''} onClick={() => canEdit && setEditing(a)}>
                  <td>{a.bank_name}</td>
                  <td>{a.account_identifier}</td>
                  <td>{a.account_name}</td>
                  <td className="num">{ngn(a.opening_balance)}</td>
                  <td>{a.opening_date ?? '—'}</td>
                  <td>{a.is_active ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing !== null && (
        <AccountForm row={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load() }} />
      )}
    </div>
  )
}

function AccountForm({ row, onClose, onSaved }: { row: any; onClose: () => void; onSaved: () => void }) {
  const { company } = useAuth()
  const isNew = !row.id
  const [v, setV] = useState({
    bank_name: row.bank_name ?? '',
    account_identifier: row.account_identifier ?? '',
    account_name: row.account_name ?? '',
    opening_balance: String(row.opening_balance ?? 0),
    opening_date: row.opening_date ?? todayISO(),
    is_active: row.is_active ?? true,
    notes: row.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!v.bank_name || !v.account_identifier) { setError('Bank name and account number/identifier are required.'); return }
    setSaving(true); setError(null)
    const payload = { ...v, opening_balance: num(v.opening_balance), opening_date: v.opening_date || null }
    let err
    if (isNew) ({ error: err } = await supabase.from('bank_accounts').insert({ ...payload, company_id: company!.id }))
    else ({ error: err } = await supabase.from('bank_accounts').update(payload).eq('id', row.id))
    setSaving(false)
    if (err) { setError(err.message); return }
    onSaved()
  }

  return (
    <Modal title={`${isNew ? 'Add' : 'Edit'} bank account`} onClose={onClose}>
      {error && <div className="alert error">{error}</div>}
      <div className="form-grid">
        <label className="field"><span>Bank name *</span>
          <input value={v.bank_name} onChange={e => setV({ ...v, bank_name: e.target.value })} /></label>
        <label className="field"><span>Account number / identifier *</span>
          <input value={v.account_identifier} onChange={e => setV({ ...v, account_identifier: e.target.value })} /></label>
        <label className="field"><span>Account name</span>
          <input value={v.account_name} onChange={e => setV({ ...v, account_name: e.target.value })} /></label>
        <label className="field"><span>Opening balance (₦)</span>
          <input type="number" step="0.01" inputMode="decimal" value={v.opening_balance}
            onChange={e => setV({ ...v, opening_balance: e.target.value })} />
          <span className="hint">Balance at the date you start recording transactions.</span></label>
        <label className="field"><span>Opening date</span>
          <input type="date" value={v.opening_date ?? ''} onChange={e => setV({ ...v, opening_date: e.target.value })} /></label>
        <label className="field"><span>Active</span>
          <span style={{ display: 'flex', alignItems: 'center', minHeight: 38 }}>
            <input type="checkbox" checked={v.is_active} onChange={e => setV({ ...v, is_active: e.target.checked })} />
            <span className="muted">Yes</span>
          </span></label>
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
/** Simple CSV parser handling quoted fields. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else inQuotes = false
      } else cell += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(c => c.trim() !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some(c => c.trim() !== '')) rows.push(row)
  return rows
}

function parseDate(s: string): string | null {
  const t = s.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  const m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/) // DD/MM/YYYY
  if (m) {
    const [, d, mo, y] = m
    const year = y.length === 2 ? `20${y}` : y
    return `${year}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  return null
}

function CsvImport({ onDone }: { onDone: () => void }) {
  const { company, canEdit } = useAuth()
  const [accounts, setAccounts] = useState<any[]>([])
  const [accountId, setAccountId] = useState('')
  const [defaultType, setDefaultType] = useState('other')
  const [preview, setPreview] = useState<any[] | null>(null)
  const [existing, setExisting] = useState<any[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<number | null>(null)

  useEffect(() => {
    if (!company) return
    supabase.from('bank_accounts').select('id, bank_name, account_identifier')
      .eq('company_id', company.id).order('bank_name')
      .then(({ data }) => {
        setAccounts(data ?? [])
        if (data?.length === 1) setAccountId(data[0].id)
      })
    supabase.from('bank_transactions').select('entry_date, debit, credit, bank_account_id')
      .eq('company_id', company.id)
      .then(({ data }) => setExisting(data ?? []))
  }, [company?.id])

  function handleFile(file: File) {
    setError(null); setDone(null)
    const name = file.name.toLowerCase()
    if (name.endsWith('.pdf')) {
      setError(
        'PDF statements cannot be imported directly — amounts extracted from PDFs are unreliable for financial records. ' +
        'Download the statement from your bank in Excel or CSV format instead (every Nigerian bank portal offers this), ' +
        'then upload it here. You can still attach the PDF to records as a supporting document.'
      )
      return
    }
    const reader = new FileReader()
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      reader.onload = () => {
        try {
          const wb = XLSX.read(reader.result, { type: 'array' })
          const ws = wb.Sheets[wb.SheetNames[0]]
          const rows = (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }) as any[][])
            .map(r => r.map(c => String(c ?? '')))
          processRows(rows)
        } catch (e: any) {
          setError('Could not read the Excel file: ' + (e?.message ?? 'unknown error'))
        }
      }
      reader.readAsArrayBuffer(file)
    } else {
      reader.onload = () => processRows(parseCsv(String(reader.result)))
      reader.readAsText(file)
    }
  }

  function processRows(allRows: string[][]) {
    // Bank exports often have title/logo rows above the real header —
    // find the first row that contains a Date column plus an amount column.
    const isHeader = (r: string[]) => {
      const cells = r.map(c => c.trim().toLowerCase())
      return cells.some(c => c.includes('date')) &&
        cells.some(c => ['debit', 'credit', 'withdraw', 'deposit', 'amount', 'dr', 'cr']
          .some(n => c.includes(n)))
    }
    const headerIdx = allRows.slice(0, 25).findIndex(isHeader)
    if (headerIdx < 0 || allRows.length < headerIdx + 2) {
      setError('Could not find the required columns. The file needs a Date column plus Debit/Credit (or Amount) columns.')
      return
    }
    const rows = allRows.slice(headerIdx)
    const header = rows[0].map(h => h.trim().toLowerCase())
    const idx = (names: string[]) => header.findIndex(h => names.some(n => h.includes(n)))
    const iDate = idx(['date'])
    const iDesc = idx(['desc', 'narration', 'details', 'remark'])
    const iDebit = idx(['debit', 'withdraw', 'dr'])
    const iCredit = idx(['credit', 'deposit', 'cr'])
    const iAmount = idx(['amount'])
    {
      const parsed = rows.slice(1).map(r => {
        const date = parseDate(r[iDate] ?? '')
        const clean = (s?: string) => num(String(s ?? '').replace(/[₦,\s]/g, ''))
        let debit = iDebit >= 0 ? clean(r[iDebit]) : 0
        let credit = iCredit >= 0 ? clean(r[iCredit]) : 0
        if (iDebit < 0 && iCredit < 0 && iAmount >= 0) {
          const amt = clean(r[iAmount])
          if (amt >= 0) credit = amt; else debit = -amt
        }
        return {
          entry_date: date,
          description: (iDesc >= 0 ? r[iDesc] : '').trim() || 'Imported transaction',
          debit: Math.abs(debit),
          credit: Math.abs(credit),
          valid: Boolean(date) && (debit !== 0 || credit !== 0) && !(debit !== 0 && credit !== 0)
        }
      })
      setPreview(parsed)
    }
  }

  const dupCount = useMemo(() => {
    if (!preview) return 0
    return preview.filter(p => p.valid && existing.some(e =>
      e.bank_account_id === accountId && e.entry_date === p.entry_date &&
      num(e.debit) === p.debit && num(e.credit) === p.credit
    )).length
  }, [preview, existing, accountId])

  async function importRows() {
    if (!company || !accountId || !preview) return
    setBusy(true); setError(null)
    const batch = `import-${Date.now()}`
    const rows = preview.filter(p => p.valid).map(p => ({
      company_id: company.id,
      bank_account_id: accountId,
      entry_date: p.entry_date,
      description: p.description,
      debit: p.debit,
      credit: p.credit,
      transaction_type: defaultType,
      import_batch: batch
    }))
    // insert in chunks of 200
    for (let i = 0; i < rows.length; i += 200) {
      const { error: err } = await supabase.from('bank_transactions').insert(rows.slice(i, i + 200))
      if (err) { setError(err.message); setBusy(false); return }
    }
    setBusy(false)
    setDone(rows.length)
  }

  if (!canEdit) return <div className="alert warn">Your role is view-only — importing requires Accountant or Admin access.</div>

  return (
    <div className="card">
      <h2>Import bank statement (Excel or CSV)</h2>
      <p className="muted">
        Download your statement from the bank in <strong>Excel or CSV format</strong> (not PDF)
        and upload it here. Needs a Date column and Debit/Credit (or a single signed Amount)
        column — extra title rows above the header are handled automatically. After import,
        classify each transaction's type so reconciliation can compare bank inflows against
        the registers.
      </p>
      {error && <div className="alert error">{error}</div>}
      {done != null && (
        <div className="alert info">
          Imported {done} transactions. <a href="#" onClick={e => { e.preventDefault(); onDone() }}>Review and classify them →</a>
        </div>
      )}
      <div className="form-grid">
        <label className="field">
          <span>Bank account *</span>
          <select value={accountId} onChange={e => setAccountId(e.target.value)}>
            <option value="">— select —</option>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.bank_name} — {a.account_identifier}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Default transaction type</span>
          <select value={defaultType} onChange={e => setDefaultType(e.target.value)}>
            {TXN_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <span className="hint">Applied to every imported row; reclassify individual rows afterwards.</span>
        </label>
        <label className="field full">
          <span>Statement file (.xlsx, .xls or .csv)</span>
          <input type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={e => {
            const f = e.target.files?.[0]
            if (f) handleFile(f)
          }} />
        </label>
      </div>

      {preview && (
        <>
          <p>
            {preview.filter(p => p.valid).length} valid rows
            {preview.some(p => !p.valid) && `, ${preview.filter(p => !p.valid).length} skipped (bad date/amount)`}.
          </p>
          {dupCount > 0 && (
            <div className="alert warn">
              ⚠ {dupCount} row(s) look like duplicates of transactions already in the register
              (same account, date and amount). Check before importing.
            </div>
          )}
          <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
            <table className="data">
              <thead><tr><th>Date</th><th>Description</th><th className="num">Credit</th><th className="num">Debit</th><th /></tr></thead>
              <tbody>
                {preview.slice(0, 100).map((p, i) => (
                  <tr key={i} style={p.valid ? {} : { opacity: .4 }}>
                    <td>{p.entry_date ?? 'invalid'}</td>
                    <td>{p.description}</td>
                    <td className="num">{p.credit ? ngn(p.credit) : ''}</td>
                    <td className="num">{p.debit ? ngn(p.debit) : ''}</td>
                    <td>{p.valid ? '' : 'skipped'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn-primary" disabled={busy || !accountId || done != null} onClick={importRows}>
              {busy ? 'Importing…' : `Import ${preview.filter(p => p.valid).length} transactions`}
            </button>
            {!accountId && <span className="muted">Select a bank account first.</span>}
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
function Reconciliation() {
  const period = usePeriod()
  const { data, loading, error } = useFinancialData(period.end)

  if (error) return <div className="alert error">{error}</div>

  const recon = data ? computeReconciliation(data, period.start, period.end) : null
  const cash = data ? cashAt(data, period.end) : 0

  function exportExcel() {
    if (!recon) return
    exportSingleSheet('Bank-Reconciliation.xlsx', 'Bank Reconciliation', [
      ['Bank Reconciliation', period.label],
      [],
      ['INFLOWS', 'Bank Credits', 'Per Registers', 'Difference'],
      ...recon.inflows.map(x => [x.label, x.bankAmount, x.registerAmount ?? '', x.difference ?? ''] as any),
      ['TOTAL', recon.totalBankInflows, recon.totalRegisterInflows, ''],
      [],
      ['OUTFLOWS', 'Bank Debits', 'Per Registers', 'Difference'],
      ...recon.outflows.map(x => [x.label, x.bankAmount, x.registerAmount ?? '', x.difference ?? ''] as any),
      ['TOTAL', recon.totalBankOutflows, '', '']
    ])
  }

  return (
    <div>
      <PeriodBar />
      {loading || !recon ? <div className="spinner" /> : (
        <>
          <div className="grid-stats" style={{ marginBottom: 14 }}>
            <div className="stat"><div className="label">Bank inflows (period)</div><div className="value">{ngn(recon.totalBankInflows)}</div></div>
            <div className="stat"><div className="label">Register inflows (period)</div><div className="value">{ngn(recon.totalRegisterInflows)}</div>
              <div className="sub">Sales + other income + investor funding + loans + capital</div></div>
            <div className="stat"><div className="label">Bank outflows (period)</div><div className="value">{ngn(recon.totalBankOutflows)}</div></div>
            <div className="stat"><div className="label">Cash / bank balance</div><div className="value">{ngn(cash)}</div>
              <div className="sub">as at {period.end}</div></div>
          </div>
          {recon.unreconciledCount > 0 && (
            <div className="alert warn">
              {recon.unreconciledCount} bank transaction(s) in this period are still unreconciled.
            </div>
          )}
          <div className="card">
            <h2>Inflows — bank vs registers
              <button className="btn-sm" style={{ marginLeft: 'auto' }} onClick={exportExcel}>⬇ Excel</button>
            </h2>
            <ReconTable rows={recon.inflows} bankLabel="Bank Credits" />
          </div>
          <div className="card">
            <h2>Outflows — bank vs registers</h2>
            <ReconTable rows={recon.outflows} bankLabel="Bank Debits" />
          </div>
          <RelatedBusinessSection data={data!} start={period.start} end={period.end} />
          <div className="alert info">
            Differences usually mean: cash received/paid but not yet entered in a register, a
            register entry not yet reflected in the bank, or a mis-classified bank transaction.
            Investor funding, loans and capital contributions appearing under “Customer Sales”
            would overstate revenue — reclassify them.
          </div>
        </>
      )}
    </div>
  )
}

function RelatedBusinessSection({ data, start, end }: { data: any; start: string; end: string }) {
  const txns = (data.relatedBusinessTransactions as any[])
    .filter(t => t.entry_date >= start && t.entry_date <= end)
  if (!txns.length) return null
  const name = (id: string) =>
    (data.relatedBusinesses as any[]).find(b => b.id === id)?.name ?? '—'
  const totalIn = txns.filter(t => t.direction === 'in').reduce((s, t) => s + num(t.amount), 0)
  const totalOut = txns.filter(t => t.direction === 'out').reduce((s, t) => s + num(t.amount), 0)

  return (
    <div className="card">
      <h2>Related Business Transactions <span className="muted">— explained inflows/outflows, NOT revenue</span></h2>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Date</th><th>Description</th><th>Related Business</th><th>Type</th>
              <th className="num">Money In</th><th className="num">Money Out</th><th>Reference</th>
            </tr>
          </thead>
          <tbody>
            {txns.map(t => (
              <tr key={t.id}>
                <td>{t.entry_date}</td>
                <td>{t.description || '—'}</td>
                <td>{name(t.related_business_id)}</td>
                <td>{rbTypeLabel(t.transaction_type)}</td>
                <td className="num">{t.direction === 'in' ? ngn(t.amount) : ''}</td>
                <td className="num">{t.direction === 'out' ? ngn(t.amount) : ''}</td>
                <td>{t.reference ?? '—'}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={4}>TOTAL related-business inflows / outflows · Net movement {ngn(totalIn - totalOut)}</td>
              <td className="num">{ngn(totalIn)}</td>
              <td className="num">{ngn(totalOut)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ReconTable({ rows, bankLabel }: { rows: { label: string; bankAmount: number; registerAmount: number | null; difference: number | null }[]; bankLabel: string }) {
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr><th>Classification</th><th className="num">{bankLabel}</th><th className="num">Per Registers</th><th className="num">Difference</th></tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="num">{ngn(r.bankAmount)}</td>
              <td className="num">{r.registerAmount == null ? '—' : ngn(r.registerAmount)}</td>
              <td className="num">
                {r.difference == null ? '—' : (
                  <span className={Math.abs(r.difference) < 0.01 ? 'pos' : 'neg'}>
                    {Math.abs(r.difference) < 0.01 ? '✓' : ngn(r.difference)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
