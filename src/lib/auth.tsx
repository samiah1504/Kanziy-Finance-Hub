import {
  createContext, useContext, useEffect, useMemo, useState, type ReactNode
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from './supabase'

export type Role = 'admin' | 'accountant' | 'viewer'

export interface Company {
  id: string
  name: string
  incorporation_date: string
  base_currency: string
  fiscal_year_start_month: number
  vat_registered: boolean
  vat_registration_date: string | null
  tin: string | null
  rc_number: string | null
  address: string | null
}

export interface Profile {
  id: string
  email: string
  full_name: string
}

interface AuthState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  company: Company | null
  role: Role | null
  canEdit: boolean
  isAdmin: boolean
  membershipError: string | null
  refreshCompany: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [company, setCompany] = useState<Company | null>(null)
  const [role, setRole] = useState<Role | null>(null)
  const [membershipError, setMembershipError] = useState<string | null>(null)

  async function loadMembership(userId: string) {
    setMembershipError(null)
    const [{ data: prof }, { data: membership, error }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase
        .from('company_members')
        .select('role, companies(*)')
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle()
    ])
    setProfile((prof as Profile) ?? null)
    if (error) {
      setMembershipError(error.message)
    } else if (membership) {
      setRole(membership.role as Role)
      setCompany(membership.companies as unknown as Company)
    } else {
      setMembershipError(
        'Your account is not linked to a company yet. Ask an Admin to add you under Settings → Users.'
      )
    }
  }

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      return
    }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      if (data.session?.user) await loadMembership(data.session.user.id)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, s) => {
      setSession(s)
      if (s?.user) {
        await loadMembership(s.user.id)
      } else {
        setProfile(null); setCompany(null); setRole(null)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const value = useMemo<AuthState>(() => ({
    loading,
    session,
    profile,
    company,
    role,
    canEdit: role === 'admin' || role === 'accountant',
    isAdmin: role === 'admin',
    membershipError,
    refreshCompany: async () => {
      if (session?.user) await loadMembership(session.user.id)
    },
    signOut: async () => { await supabase.auth.signOut() }
  }), [loading, session, profile, company, role, membershipError])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
