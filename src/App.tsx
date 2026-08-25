import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { PeriodProvider } from './lib/period'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { Transactions } from './pages/Transactions'
import { Inventory } from './pages/Inventory'
import { Bank } from './pages/Bank'
import { RelatedBusinesses } from './pages/RelatedBusinesses'
import { Reports } from './pages/Reports'
import { ReportPnL } from './pages/reports/ReportPnL'
import { ReportBalanceSheet } from './pages/reports/ReportBalanceSheet'
import { ReportCashFlow } from './pages/reports/ReportCashFlow'
import { ReportSchedules } from './pages/reports/ReportSchedules'
import { TaxVat } from './pages/reports/TaxVat'
import { TaxCit } from './pages/reports/TaxCit'
import { Audit } from './pages/reports/Audit'
import { ManagementAccounts } from './pages/reports/ManagementAccounts'
import { Documents } from './pages/Documents'
import { Settings } from './pages/Settings'
import { RegisterPage } from './components/RegisterPage'
import {
  salesConfig, otherIncomeConfig, purchasesConfig, expensesConfig,
  investorFundingConfig, loansConfig, capitalConfig, fixedAssetsConfig,
  taxEntriesConfig
} from './registers/configs'

function AppRoutes() {
  const { loading, session, company, membershipError, signOut } = useAuth()

  if (loading) return <div className="center-screen"><div className="spinner" /></div>
  if (!session) return <Login />

  if (!company) {
    return (
      <div className="center-screen">
        <div className="card auth-card">
          <h2>Almost there</h2>
          <p className="muted">
            {membershipError ?? 'Loading your company access…'}
          </p>
          <button className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
          <button style={{ marginLeft: 8 }} onClick={signOut}>Sign out</button>
        </div>
      </div>
    )
  }

  return (
    <PeriodProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/transactions/sales" element={<RegisterPage key="sales" config={salesConfig} />} />
          <Route path="/transactions/other-income" element={<RegisterPage key="oi" config={otherIncomeConfig} />} />
          <Route path="/transactions/purchases" element={<RegisterPage key="pur" config={purchasesConfig} />} />
          <Route path="/transactions/expenses" element={<RegisterPage key="exp" config={expensesConfig} />} />
          <Route path="/transactions/investor-funding" element={<RegisterPage key="inv" config={investorFundingConfig} />} />
          <Route path="/transactions/loans" element={<RegisterPage key="loan" config={loansConfig} />} />
          <Route path="/transactions/capital" element={<RegisterPage key="cap" config={capitalConfig} />} />
          <Route path="/transactions/fixed-assets" element={<RegisterPage key="fa" config={fixedAssetsConfig} />} />
          <Route path="/transactions/tax-entries" element={<RegisterPage key="tax" config={taxEntriesConfig} />} />
          <Route path="/transactions/inventory" element={<Inventory />} />
          <Route path="/transactions/related" element={<RelatedBusinesses />} />
          <Route path="/bank" element={<Bank />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/reports/pnl" element={<ReportPnL />} />
          <Route path="/reports/balance-sheet" element={<ReportBalanceSheet />} />
          <Route path="/reports/cash-flow" element={<ReportCashFlow />} />
          <Route path="/reports/schedules" element={<ReportSchedules />} />
          <Route path="/reports/vat" element={<TaxVat />} />
          <Route path="/reports/cit" element={<TaxCit />} />
          <Route path="/reports/audit" element={<Audit />} />
          <Route path="/reports/management-accounts" element={<ManagementAccounts />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </PeriodProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
