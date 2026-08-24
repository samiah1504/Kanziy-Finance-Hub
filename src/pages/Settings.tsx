import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'

export function Settings() {
  const { isAdmin, canEdit } = useAuth()
  return (
    <div>
      <div className="page-head">
        <div><h1>Settings</h1><p>Company, users, categories and audit history.</p></div>
      </div>
      <CompanySettings />
      {isAdmin && <UserManagement />}
      {canEdit && <CategoryManagement />}
      <AuditTrail />
    </div>
  )
}

// ---------------------------------------------------------------------------
function CompanySettings() {
  const { company, isAdmin, refreshCompany } = useAuth()
  const [v, setV] = useState({
    name: company?.name ?? '',
    tin: company?.tin ?? '',
    rc_number: company?.rc_number ?? '',
    address: company?.address ?? '',
    vat_registered: company?.vat_registered ?? false,
    vat_registration_date: company?.vat_registration_date ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function save() {
    if (!company) return
    setSaving(true); setMsg(null)
    const { error } = await supabase.from('companies').update({
      ...v,
      vat_registration_date: v.vat_registration_date || null
    }).eq('id', company.id)
    setSaving(false)
    setMsg(error ? error.message : '✓ Saved')
    if (!error) await refreshCompany()
  }

  return (
    <div className="card">
      <h2>Company</h2>
      {msg && <div className={`alert ${msg.startsWith('✓') ? 'info' : 'error'}`}>{msg}</div>}
      <div className="form-grid">
        <label className="field"><span>Company name</span>
          <input value={v.name} disabled={!isAdmin} onChange={e => setV({ ...v, name: e.target.value })} /></label>
        <label className="field"><span>Incorporation date</span>
          <input value={company?.incorporation_date ?? ''} disabled /></label>
        <label className="field"><span>TIN</span>
          <input value={v.tin ?? ''} disabled={!isAdmin} onChange={e => setV({ ...v, tin: e.target.value })} /></label>
        <label className="field"><span>RC number</span>
          <input value={v.rc_number ?? ''} disabled={!isAdmin} onChange={e => setV({ ...v, rc_number: e.target.value })} /></label>
        <label className="field"><span>VAT registered?</span>
          <span style={{ display: 'flex', alignItems: 'center', minHeight: 38 }}>
            <input type="checkbox" checked={v.vat_registered} disabled={!isAdmin}
              onChange={e => setV({ ...v, vat_registered: e.target.checked })} />
            <span className="muted">Yes</span>
          </span></label>
        <label className="field"><span>VAT registration / commencement date</span>
          <input type="date" value={v.vat_registration_date ?? ''} disabled={!isAdmin}
            onChange={e => setV({ ...v, vat_registration_date: e.target.value })} /></label>
        <label className="field full"><span>Address</span>
          <textarea rows={2} value={v.address ?? ''} disabled={!isAdmin}
            onChange={e => setV({ ...v, address: e.target.value })} /></label>
      </div>
      {isAdmin && (
        <button className="btn-primary" disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save company details'}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
function UserManagement() {
  const { company, profile } = useAuth()
  const [members, setMembers] = useState<any[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  async function load() {
    if (!company) return
    const { data } = await supabase.from('company_members')
      .select('id, role, user_id, profiles(email, full_name)')
      .eq('company_id', company.id)
    setMembers(data ?? [])
  }
  useEffect(() => { load() }, [company?.id])

  async function setRole(memberId: string, role: string) {
    setMsg(null)
    const { error } = await supabase.from('company_members').update({ role }).eq('id', memberId)
    setMsg(error ? error.message : '✓ Role updated')
    await load()
  }

  return (
    <div className="card">
      <h2>Users &amp; roles</h2>
      <p className="muted">
        New staff sign up in the app themselves and start as Viewer. Change their role here.
        Admin: full access · Accountant: enter/edit records and generate reports · Viewer: reports only.
      </p>
      {msg && <div className={`alert ${msg.startsWith('✓') ? 'info' : 'error'}`}>{msg}</div>}
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
          <tbody>
            {members.map(m => (
              <tr key={m.id}>
                <td>{m.profiles?.full_name || '—'}{m.user_id === profile?.id && ' (you)'}</td>
                <td>{m.profiles?.email}</td>
                <td>
                  <select
                    value={m.role}
                    disabled={m.user_id === profile?.id}
                    onChange={e => setRole(m.id, e.target.value)}
                    style={{ width: 'auto' }}
                  >
                    <option value="admin">Admin</option>
                    <option value="accountant">Accountant / Finance</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
function CategoryManagement() {
  const { company } = useAuth()
  const [cats, setCats] = useState<any[]>([])
  const [newCat, setNewCat] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  async function load() {
    if (!company) return
    const { data } = await supabase.from('expense_categories').select('*')
      .eq('company_id', company.id).order('name')
    setCats(data ?? [])
  }
  useEffect(() => { load() }, [company?.id])

  async function add() {
    if (!newCat.trim() || !company) return
    const { error } = await supabase.from('expense_categories')
      .insert({ company_id: company.id, name: newCat.trim() })
    setMsg(error ? (error.message.includes('duplicate') ? 'That category already exists.' : error.message) : null)
    setNewCat('')
    await load()
  }

  async function toggle(cat: any) {
    await supabase.from('expense_categories').update({ is_active: !cat.is_active }).eq('id', cat.id)
    await load()
  }

  return (
    <div className="card">
      <h2>Expense categories</h2>
      {msg && <div className="alert error">{msg}</div>}
      <div className="btn-row" style={{ marginBottom: 10 }}>
        <input placeholder="New category name" value={newCat} onChange={e => setNewCat(e.target.value)}
          style={{ width: 'auto', flex: 1, minWidth: 160 }} />
        <button className="btn-primary btn-sm" onClick={add}>+ Add</button>
      </div>
      <div className="btn-row">
        {cats.map(c => (
          <span key={c.id} className={`badge ${c.is_active ? 'green' : 'gray'}`}
            style={{ cursor: 'pointer' }} title={c.is_active ? 'Click to deactivate' : 'Click to reactivate'}
            onClick={() => toggle(c)}>
            {c.name}{!c.is_active && ' (inactive)'}
          </span>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 8 }}>Tap a category to deactivate/reactivate it. Default categories are seeded automatically.</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
function AuditTrail() {
  const { company } = useAuth()
  const [logs, setLogs] = useState<any[]>([])
  const [profiles, setProfiles] = useState<Map<string, string>>(new Map())
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!company || !open) return
    Promise.all([
      supabase.from('audit_logs').select('*')
        .eq('company_id', company.id).order('changed_at', { ascending: false }).limit(100),
      supabase.from('profiles').select('id, email, full_name')
    ]).then(([logRes, profRes]) => {
      setLogs(logRes.data ?? [])
      setProfiles(new Map((profRes.data ?? []).map((p: any) => [p.id, p.full_name || p.email])))
    })
  }, [company?.id, open])

  return (
    <div className="card">
      <h2>
        Audit trail
        <button className="btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setOpen(o => !o)}>
          {open ? 'Hide' : 'Show recent changes'}
        </button>
      </h2>
      <p className="muted">
        Every insert, update and void on financial records is logged automatically with who and
        when. Posted transactions can never be deleted — only voided.
      </p>
      {open && (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>When</th><th>Who</th><th>Table</th><th>Action</th></tr></thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={4} className="muted">No changes logged yet.</td></tr>}
              {logs.map(l => (
                <tr key={l.id}>
                  <td>{formatDateTime(l.changed_at)}</td>
                  <td>{profiles.get(l.changed_by) ?? '—'}</td>
                  <td>{l.table_name}</td>
                  <td>
                    <span className={`badge ${l.action === 'INSERT' ? 'green' : l.action === 'DELETE' ? 'red' : 'amber'}`}>
                      {l.action}
                    </span>
                    {l.new_data?.status === 'void' && l.old_data?.status === 'posted' && (
                      <span className="badge red" style={{ marginLeft: 4 }}>VOIDED</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
