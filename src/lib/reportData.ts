import { supabase } from './supabase'

/**
 * Loads every posted financial record for a company from incorporation to
 * `endDate`. Volumes are small (summarized monthly bookkeeping), so loading
 * once and slicing client-side keeps every report consistent with the same
 * underlying data.
 */
export interface FinancialData {
  endDate: string
  sales: any[]
  otherIncome: any[]
  purchases: any[]
  expenses: any[]
  investorFunding: any[]
  loans: any[]
  capitalContributions: any[]
  fixedAssets: any[]
  bankAccounts: any[]
  bankTransactions: any[]
  inventoryPeriods: any[]
  vatWorkings: any[]
  citWorkings: any[]
  taxEntries: any[]
  relatedBusinesses: any[]
  relatedBusinessTransactions: any[]
}

async function all(table: string, companyId: string, endDate: string, dateCol = 'entry_date') {
  const rows: any[] = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    let q = supabase.from(table).select('*').eq('company_id', companyId)
    if (dateCol) q = q.lte(dateCol, endDate).order(dateCol, { ascending: true })
    const { data, error } = await q.range(from, from + pageSize - 1)
    if (error) throw new Error(`${table}: ${error.message}`)
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return rows
}

const posted = (rows: any[]) => rows.filter(r => r.status !== 'void')

export async function loadFinancialData(companyId: string, endDate: string): Promise<FinancialData> {
  const [
    sales, otherIncome, purchases, expenses, investorFunding, loans,
    capitalContributions, fixedAssets, bankAccounts, bankTransactions,
    inventoryPeriods, vatWorkings, citWorkings, taxEntries,
    relatedBusinesses, relatedBusinessTransactions
  ] = await Promise.all([
    all('sales_entries', companyId, endDate),
    all('other_income', companyId, endDate),
    all('purchases', companyId, endDate),
    all('expenses', companyId, endDate),
    all('investor_funding', companyId, endDate),
    all('loans', companyId, endDate),
    all('capital_contributions', companyId, endDate),
    all('fixed_assets', companyId, endDate),
    all('bank_accounts', companyId, endDate, ''),
    all('bank_transactions', companyId, endDate),
    all('inventory_periods', companyId, endDate, 'period_month'),
    all('vat_workings', companyId, endDate, 'period_month'),
    all('cit_workings', companyId, endDate, ''),
    all('tax_entries', companyId, endDate),
    all('related_businesses', companyId, endDate, ''),
    all('related_business_transactions', companyId, endDate)
  ])
  return {
    endDate,
    sales: posted(sales),
    otherIncome: posted(otherIncome),
    purchases: posted(purchases),
    expenses: posted(expenses),
    investorFunding: posted(investorFunding),
    loans: posted(loans),
    capitalContributions: posted(capitalContributions),
    fixedAssets: posted(fixedAssets),
    bankAccounts,
    bankTransactions: posted(bankTransactions),
    inventoryPeriods,
    vatWorkings,
    citWorkings,
    taxEntries: posted(taxEntries),
    relatedBusinesses,
    relatedBusinessTransactions: posted(relatedBusinessTransactions)
  }
}
