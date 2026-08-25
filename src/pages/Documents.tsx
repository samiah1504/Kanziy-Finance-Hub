import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'

const TABLE_LABELS: Record<string, string> = {
  sales_entries: 'Sales',
  other_income: 'Other Income',
  purchases: 'Purchase',
  expenses: 'Expense',
  investor_funding: 'Investor Funding',
  loans: 'Loan',
  capital_contributions: 'Capital Contribution',
  fixed_assets: 'Fixed Asset',
  bank_transactions: 'Bank Transaction',
  tax_entries: 'Tax',
  related_business_transactions: 'Related Business'
}

/** All supporting documents on record, with links to open them. */
export function Documents() {
  const { company } = useAuth()
  const [docs, setDocs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!company) return
    supabase.from('supporting_documents').select('*')
      .eq('company_id', company.id).order('created_at', { ascending: false }).limit(500)
      .then(({ data, error: err }) => {
        if (err) setError(err.message)
        setDocs(data ?? [])
        setLoading(false)
      })
  }, [company?.id])

  async function open(doc: any) {
    const { data, error: err } = await supabase.storage.from('documents')
      .createSignedUrl(doc.file_path, 600)
    if (err || !data?.signedUrl) { setError(err?.message ?? 'Could not open file'); return }
    window.open(data.signedUrl, '_blank')
  }

  const filtered = docs.filter(d =>
    !search || d.file_name.toLowerCase().includes(search.toLowerCase()) ||
    (TABLE_LABELS[d.linked_table] ?? d.linked_table).toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Supporting Documents</h1>
          <p>Invoices, receipts, agreements and evidence attached to financial records.</p>
        </div>
      </div>
      <div className="alert info">
        Attach documents from within each record: open the entry in its register and use
        “+ Attach document”. Files are stored securely in Supabase Storage.
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="filters">
        <input placeholder="Search documents…" value={search} onChange={e => setSearch(e.target.value)} style={{ flex: 1 }} />
      </div>
      <div className="card">
        {loading ? <div className="spinner" /> : filtered.length === 0 ? (
          <div className="empty">No documents yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>File</th><th>Attached to</th><th>Uploaded</th></tr></thead>
              <tbody>
                {filtered.map(d => (
                  <tr key={d.id}>
                    <td><a href="#" onClick={e => { e.preventDefault(); open(d) }}>📎 {d.file_name}</a></td>
                    <td>{TABLE_LABELS[d.linked_table] ?? d.linked_table}</td>
                    <td>{formatDateTime(d.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
