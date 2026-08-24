import { useEffect, useState } from 'react'
import { useAuth } from './auth'
import { loadFinancialData, type FinancialData } from './reportData'

/** Loads all financial data for the company up to `endDate`. */
export function useFinancialData(endDate: string) {
  const { company } = useAuth()
  const [data, setData] = useState<FinancialData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadFlag, setReloadFlag] = useState(0)

  useEffect(() => {
    if (!company) return
    let cancelled = false
    setLoading(true); setError(null)
    loadFinancialData(company.id, endDate)
      .then(d => { if (!cancelled) setData(d) })
      .catch(e => { if (!cancelled) setError(e.message ?? 'Failed to load financial data') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [company?.id, endDate, reloadFlag])

  return { data, loading, error, reload: () => setReloadFlag(f => f + 1) }
}
