import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'

interface Doc {
  id: string
  file_path: string
  file_name: string
  file_size: number | null
  created_at: string
}

/**
 * Supporting documents for a financial record. Files live in the Supabase
 * Storage "documents" bucket; metadata lives in supporting_documents.
 */
export function Attachments({ table, recordId }: { table: string; recordId: string }) {
  const { company, canEdit } = useAuth()
  const [docs, setDocs] = useState<Doc[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (!company) return
    const { data } = await supabase
      .from('supporting_documents')
      .select('*')
      .eq('company_id', company.id)
      .eq('linked_table', table)
      .eq('linked_id', recordId)
      .order('created_at', { ascending: false })
    setDocs((data as Doc[]) ?? [])
  }

  useEffect(() => { load() }, [recordId])

  async function upload(file: File) {
    if (!company) return
    setBusy(true); setError(null)
    try {
      const safeName = file.name.replace(/[^\w.\-]+/g, '_')
      const path = `${company.id}/${table}/${recordId}/${Date.now()}_${safeName}`
      const { error: upErr } = await supabase.storage.from('documents').upload(path, file)
      if (upErr) throw upErr
      const { error: metaErr } = await supabase.from('supporting_documents').insert({
        company_id: company.id,
        linked_table: table,
        linked_id: recordId,
        file_path: path,
        file_name: file.name,
        content_type: file.type,
        file_size: file.size
      })
      if (metaErr) throw metaErr
      await load()
    } catch (e: any) {
      setError(e.message ?? 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  async function open(doc: Doc) {
    const { data, error: err } = await supabase.storage
      .from('documents')
      .createSignedUrl(doc.file_path, 60 * 10)
    if (err || !data?.signedUrl) { setError(err?.message ?? 'Could not open file'); return }
    window.open(data.signedUrl, '_blank')
  }

  return (
    <div>
      <h3>Supporting documents</h3>
      {error && <div className="alert error">{error}</div>}
      {docs.length === 0 && <p className="muted">No documents attached yet.</p>}
      <ul className="doc-list">
        {docs.map(d => (
          <li key={d.id}>
            <span aria-hidden>📎</span>
            <a href="#" onClick={e => { e.preventDefault(); open(d) }}>{d.file_name}</a>
            <span className="muted" style={{ marginLeft: 'auto' }}>{formatDateTime(d.created_at)}</span>
          </li>
        ))}
      </ul>
      {canEdit && (
        <label className="btn btn-sm" style={{ marginTop: 8 }}>
          {busy ? 'Uploading…' : '+ Attach document'}
          <input
            type="file" hidden disabled={busy}
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) upload(f)
              e.currentTarget.value = ''
            }}
          />
        </label>
      )}
    </div>
  )
}
