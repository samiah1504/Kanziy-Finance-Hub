import { useEffect, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const NAV = [
  { to: '/', label: 'Dashboard', ico: '📊' },
  { to: '/transactions', label: 'Transactions', ico: '🧾' },
  { to: '/bank', label: 'Bank', ico: '🏦' },
  { to: '/reports', label: 'Reports', ico: '📈' },
  { to: '/settings', label: 'Settings', ico: '⚙️' }
]

export function Layout({ children }: { children: ReactNode }) {
  const { profile, company, role, signOut } = useAuth()
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  return (
    <div className="app-shell">
      <nav className="bottom-nav no-print" aria-label="Main navigation">
        {NAV.map(n => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="ico" aria-hidden>{n.ico}</span>
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      <div style={{ flex: 1, minWidth: 0 }}>
        <header className="app-header no-print">
          <div className="brand">
            Kanziy Finance Hub
            <small>{company?.name ?? 'Financial & Management Accounts'}</small>
          </div>
          <div className="spacer" />
          <div className="who">
            {profile?.full_name || profile?.email}
            {role && <div style={{ opacity: .7 }}>{role}</div>}
          </div>
          <button
            className="btn-sm" onClick={signOut}
            style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.35)' }}
          >
            Sign out
          </button>
        </header>
        {!online && (
          <div className="offline-banner no-print">
            You are offline. Reports and saved screens remain available; new entries need a connection.
          </div>
        )}
        <main className="app-main">{children}</main>
      </div>
    </div>
  )
}
