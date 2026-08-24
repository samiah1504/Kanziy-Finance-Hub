import { useState } from 'react'
import { supabase, supabaseConfigured } from '../lib/supabase'

type Mode = 'login' | 'signup' | 'reset'

export function Login() {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setNotice(null)
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password })
        if (err) throw err
      } else if (mode === 'signup') {
        const { error: err } = await supabase.auth.signUp({
          email, password,
          options: { data: { full_name: fullName } }
        })
        if (err) throw err
        setNotice('Account created. If email confirmation is enabled, check your inbox, then sign in.')
        setMode('login')
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin
        })
        if (err) throw err
        setNotice('Password reset email sent — check your inbox.')
        setMode('login')
      }
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="center-screen">
      <div className="card auth-card">
        <div className="auth-logo">
          <div className="mark">K</div>
          <h1>Kanziy Finance Hub</h1>
          <p className="muted">Financial &amp; Management Accounts<br />Kanziy Home &amp; Interiors Limited</p>
        </div>

        {!supabaseConfigured && (
          <div className="alert warn">
            Supabase is not configured. Set <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> (see README).
          </div>
        )}
        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert info">{notice}</div>}

        <form onSubmit={submit}>
          {mode === 'signup' && (
            <label className="field">
              <span>Full name</span>
              <input value={fullName} onChange={e => setFullName(e.target.value)} required autoComplete="name" />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          {mode !== 'reset' && (
            <label className="field">
              <span>Password</span>
              <input
                type="password" value={password} onChange={e => setPassword(e.target.value)}
                required minLength={8}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              />
            </label>
          )}
          <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy || !supabaseConfigured}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset email'}
          </button>
        </form>

        <hr className="divider" />
        <div className="muted" style={{ textAlign: 'center' }}>
          {mode !== 'login' && <a href="#" onClick={e => { e.preventDefault(); setMode('login') }}>Sign in</a>}
          {mode === 'login' && (
            <>
              <a href="#" onClick={e => { e.preventDefault(); setMode('signup') }}>Create account</a>
              {' · '}
              <a href="#" onClick={e => { e.preventDefault(); setMode('reset') }}>Forgot password?</a>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
