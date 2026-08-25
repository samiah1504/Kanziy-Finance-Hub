import type { FinancialData } from './reportData'
import { monthKey, monthKeysBetween, num, round2 } from './format'
import { computeRbBalances, rbMovesBank } from './related'

/**
 * Management-accounts computation engine.
 *
 * Core principle enforced throughout:
 *   Revenue = Furniture Sales + Other Operating Income ONLY.
 *   Investor funding, loans and capital contributions are FINANCING and are
 *   never included in revenue or profit.
 *   Cash flow ≠ profit — they are computed separately.
 */

const inRange = (start: string, end: string) => (r: any) =>
  r.entry_date >= start && r.entry_date <= end

const sum = (rows: any[], col: string) => round2(rows.reduce((s, r) => s + num(r[col]), 0))

// ---------------------------------------------------------------------------
// COGS
// ---------------------------------------------------------------------------
export interface MonthCogs {
  month: string // YYYY-MM
  opening: number
  purchases: number
  purchasesOverridden: boolean
  closing: number
  adjustments: number
  cogs: number
  hasInventoryRecord: boolean
}

/**
 * Monthly COGS. When an inventory record exists for a month:
 *   COGS = opening + purchases − closing + adjustments
 * (purchases defaults to the Purchase Register total for the month unless
 * overridden). When no record exists, purchases are treated as fully sold in
 * the month (opening = closing = 0), which matches Kanziy's buy-to-order
 * model where closing inventory is typically low or zero.
 */
export function computeMonthlyCogs(data: FinancialData, start: string, end: string): MonthCogs[] {
  const months = monthKeysBetween(start, end)
  const invByMonth = new Map<string, any>(
    data.inventoryPeriods.map(r => [monthKey(r.period_month), r])
  )
  return months.map(mk => {
    const monthPurchases = sum(
      data.purchases.filter(p => monthKey(p.entry_date) === mk),
      'amount'
    )
    const inv = invByMonth.get(mk)
    if (!inv) {
      return {
        month: mk, opening: 0, purchases: monthPurchases, purchasesOverridden: false,
        closing: 0, adjustments: 0, cogs: monthPurchases, hasInventoryRecord: false
      }
    }
    const purchases = inv.purchases_override != null ? num(inv.purchases_override) : monthPurchases
    const cogs = round2(num(inv.opening_inventory) + purchases - num(inv.closing_inventory) + num(inv.adjustments))
    return {
      month: mk,
      opening: num(inv.opening_inventory),
      purchases,
      purchasesOverridden: inv.purchases_override != null,
      closing: num(inv.closing_inventory),
      adjustments: num(inv.adjustments),
      cogs,
      hasInventoryRecord: true
    }
  })
}

export function totalCogs(months: MonthCogs[]): number {
  return round2(months.reduce((s, m) => s + m.cogs, 0))
}

/** Closing inventory value at a date: latest recorded closing on/before it. */
export function inventoryAt(data: FinancialData, date: string): number {
  const rows = data.inventoryPeriods
    .filter(r => monthKey(r.period_month) <= date.slice(0, 7))
    .sort((a, b) => (a.period_month < b.period_month ? -1 : 1))
  if (!rows.length) return 0
  return num(rows[rows.length - 1].closing_inventory)
}

// ---------------------------------------------------------------------------
// PROFIT & LOSS
// ---------------------------------------------------------------------------
export interface PnL {
  start: string
  end: string
  furnitureSales: number
  otherOperatingIncome: number
  totalRevenue: number
  openingInventory: number
  purchases: number
  closingInventory: number
  inventoryAdjustments: number
  cogs: number
  grossProfit: number
  grossMargin: number
  expensesByCategory: { category: string; amount: number }[]
  loanInterestExpense: number
  totalOperatingExpenses: number
  netProfit: number
  cogsMonths: MonthCogs[]
}

export function computePnL(data: FinancialData, start: string, end: string): PnL {
  const sales = data.sales.filter(inRange(start, end))
  const other = data.otherIncome.filter(inRange(start, end))
  const furnitureSales = sum(sales, 'net_sales')
  const otherOperatingIncome = sum(other, 'amount')
  const totalRevenue = round2(furnitureSales + otherOperatingIncome)

  const cogsMonths = computeMonthlyCogs(data, start, end)
  const cogs = totalCogs(cogsMonths)
  const first = cogsMonths[0]
  const last = cogsMonths[cogsMonths.length - 1]

  const grossProfit = round2(totalRevenue - cogs)

  const expenses = data.expenses.filter(inRange(start, end))
  const byCat = new Map<string, number>()
  for (const e of expenses) {
    byCat.set(e.category, round2((byCat.get(e.category) ?? 0) + num(e.total_amount)))
  }
  // Interest on loans repaid in the period is an expense (principal is not).
  // Interest expense is recognised via interest_paid entered on the loan
  // register; the loan's own entry_date drives which period receives it only
  // when repayment_date is not set.
  const loanInterestExpense = round2(
    data.loans
      .filter(l => {
        const d = l.repayment_date ?? l.entry_date
        return d >= start && d <= end
      })
      .reduce((s, l) => s + num(l.interest_paid), 0)
  )

  const expensesByCategory = [...byCat.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
  if (loanInterestExpense > 0) {
    expensesByCategory.push({ category: 'Loan Interest', amount: loanInterestExpense })
  }
  const totalOperatingExpenses = round2(
    expensesByCategory.reduce((s, c) => s + c.amount, 0)
  )

  return {
    start, end,
    furnitureSales, otherOperatingIncome, totalRevenue,
    openingInventory: first?.opening ?? 0,
    purchases: round2(cogsMonths.reduce((s, m) => s + m.purchases, 0)),
    closingInventory: last?.closing ?? 0,
    inventoryAdjustments: round2(cogsMonths.reduce((s, m) => s + m.adjustments, 0)),
    cogs,
    grossProfit,
    grossMargin: totalRevenue > 0 ? round2((grossProfit / totalRevenue) * 100) : 0,
    expensesByCategory,
    loanInterestExpense,
    totalOperatingExpenses,
    netProfit: round2(grossProfit - totalOperatingExpenses),
    cogsMonths
  }
}

// ---------------------------------------------------------------------------
// BALANCE SHEET (as at a date; cumulative from incorporation)
// ---------------------------------------------------------------------------
export interface BalanceSheet {
  asAt: string
  cashBank: number
  accountsReceivable: number
  inventory: number
  fixedAssets: number
  /** balances where a related business owes Kanziy (asset) */
  dueFromRelated: number
  totalAssets: number
  accountsPayable: number
  investorLiabilities: number
  loansOutstanding: number
  taxPayables: number
  /** balances where Kanziy owes a related business (liability) */
  dueToRelated: number
  totalLiabilities: number
  shareCapital: number
  additionalCapital: number
  investorEquity: number
  retainedEarnings: number
  totalEquity: number
  liabilitiesPlusEquity: number
  imbalance: number
  balanced: boolean
}

/** Cash per the bank register: opening balances + credits − debits to date. */
export function cashAt(data: FinancialData, date: string): number {
  const opening = data.bankAccounts.reduce((s, a) => {
    if (a.opening_date && a.opening_date > date) return s
    return s + num(a.opening_balance)
  }, 0)
  const txns = data.bankTransactions.filter(t => t.entry_date <= date)
  return round2(opening + sum(txns, 'credit') - sum(txns, 'debit'))
}

export function computeBalanceSheet(
  data: FinancialData,
  incorporationDate: string,
  asAt: string
): BalanceSheet {
  const upTo = (rows: any[]) => rows.filter(r => r.entry_date <= asAt)

  const cashBank = cashAt(data, asAt)
  const accountsReceivable = round2(
    sum(upTo(data.sales), 'receivable') + sum(upTo(data.otherIncome), 'outstanding')
  )
  const inventory = inventoryAt(data, asAt)
  const fixedAssets = sum(upTo(data.fixedAssets), 'cost')
  // Intercompany balances: negative = the related business owes Kanziy
  // (asset); positive = Kanziy owes the related business (liability).
  const rbBalances = computeRbBalances(
    data.relatedBusinesses, data.relatedBusinessTransactions, asAt
  )
  const dueFromRelated = round2(rbBalances.filter(b => b.balance < 0)
    .reduce((s, b) => s + Math.abs(b.balance), 0))
  const dueToRelated = round2(rbBalances.filter(b => b.balance > 0)
    .reduce((s, b) => s + b.balance, 0))
  const totalAssets = round2(
    cashBank + accountsReceivable + inventory + fixedAssets + dueFromRelated
  )

  const accountsPayable = round2(
    sum(upTo(data.purchases), 'outstanding') +
    sum(upTo(data.expenses), 'outstanding') +
    round2(upTo(data.fixedAssets).reduce((s, f) => s + num(f.cost) - num(f.amount_paid), 0))
  )
  const investorLiabilities = sum(
    upTo(data.investorFunding).filter(f => f.classification === 'liability'),
    'outstanding_balance'
  )
  const loansOutstanding = round2(
    sum(upTo(data.loans), 'outstanding_principal') + sum(upTo(data.loans), 'outstanding_interest')
  )
  const vatPayable = round2(
    data.vatWorkings
      .filter(v => v.period_month <= asAt)
      .reduce((s, v) => s + Math.max(0, num(v.vat_payable) - num(v.vat_remitted)), 0)
  )
  const otherTax = sum(upTo(data.taxEntries), 'outstanding')
  const citPayable = round2(
    data.citWorkings.reduce((s, c) => s + Math.max(0, num(c.cit_amount) - num(c.cit_paid)), 0)
  )
  const taxPayables = round2(vatPayable + otherTax + citPayable)
  const totalLiabilities = round2(
    accountsPayable + investorLiabilities + loansOutstanding + taxPayables + dueToRelated
  )

  const caps = upTo(data.capitalContributions)
  const shareCapital = sum(caps.filter(c => c.contribution_type === 'share_capital'), 'amount')
  const additionalCapital = sum(caps.filter(c => c.contribution_type !== 'share_capital'), 'amount')
  const investorEquity = sum(
    upTo(data.investorFunding).filter(f => f.classification === 'equity'),
    'outstanding_balance'
  )
  const lifetime = computePnL(data, incorporationDate, asAt)
  // Investor returns paid on liability-classified funding reduce retained
  // earnings (they are a financing cost, not an operating expense).
  const investorReturnsPaid = sum(upTo(data.investorFunding), 'return_paid')
  const retainedEarnings = round2(lifetime.netProfit - investorReturnsPaid)
  const totalEquity = round2(shareCapital + additionalCapital + investorEquity + retainedEarnings)

  const liabilitiesPlusEquity = round2(totalLiabilities + totalEquity)
  const imbalance = round2(totalAssets - liabilitiesPlusEquity)

  return {
    asAt, cashBank, accountsReceivable, inventory, fixedAssets, dueFromRelated, totalAssets,
    accountsPayable, investorLiabilities, loansOutstanding, taxPayables, dueToRelated, totalLiabilities,
    shareCapital, additionalCapital, investorEquity, retainedEarnings, totalEquity,
    liabilitiesPlusEquity, imbalance,
    balanced: Math.abs(imbalance) < 0.01
  }
}

// ---------------------------------------------------------------------------
// CASH FLOW (cash flow ≠ profit — built from amounts actually received/paid)
// ---------------------------------------------------------------------------
export interface CashFlow {
  start: string
  end: string
  customerReceipts: number
  otherOperatingReceipts: number
  supplierPayments: number
  operatingExpensePayments: number
  salaryPayments: number
  taxPayments: number
  netOperating: number
  fixedAssetPurchases: number
  netInvesting: number
  investorFundingReceived: number
  loansReceived: number
  loanPrincipalRepaid: number
  loanInterestPaid: number
  investorReturnsPaid: number
  capitalContributions: number
  netFinancing: number
  /** Related business (intercompany) bank movements — NOT revenue/expenses */
  relatedInflows: number
  relatedOutflows: number
  netRelated: number
  netCashMovement: number
}

export function computeCashFlow(data: FinancialData, start: string, end: string): CashFlow {
  const r = inRange(start, end)
  const customerReceipts = sum(data.sales.filter(r), 'amount_received')
  const otherOperatingReceipts = sum(data.otherIncome.filter(r), 'amount_received')

  const expensesInRange = data.expenses.filter(r)
  const salaryPayments = sum(
    expensesInRange.filter(e => e.category === 'Salaries & Wages'), 'amount_paid'
  )
  const operatingExpensePayments = round2(
    sum(expensesInRange, 'amount_paid') - salaryPayments
  )
  const supplierPayments = sum(data.purchases.filter(r), 'amount_paid')
  const taxPayments = round2(
    sum(data.taxEntries.filter(r), 'amount_remitted') +
    data.vatWorkings
      .filter(v => v.period_month >= start.slice(0, 7) + '-01' && v.period_month <= end)
      .reduce((s, v) => s + num(v.vat_remitted), 0)
  )
  const netOperating = round2(
    customerReceipts + otherOperatingReceipts -
    supplierPayments - operatingExpensePayments - salaryPayments - taxPayments
  )

  const fixedAssetPurchases = sum(data.fixedAssets.filter(r), 'amount_paid')
  const netInvesting = round2(-fixedAssetPurchases)

  const investorFundingReceived = sum(data.investorFunding.filter(r), 'amount_received')
  const loansReceived = sum(data.loans.filter(r), 'principal_amount')
  const repaidInRange = data.loans.filter(l => {
    const d = l.repayment_date ?? l.entry_date
    return d >= start && d <= end
  })
  const loanPrincipalRepaid = sum(repaidInRange, 'principal_repaid')
  const loanInterestPaid = sum(repaidInRange, 'interest_paid')
  const investorReturnsPaid = round2(
    sum(data.investorFunding.filter(r), 'amount_returned') +
    sum(data.investorFunding.filter(r), 'return_paid')
  )
  const capitalContributions = sum(data.capitalContributions.filter(r), 'amount')
  const netFinancing = round2(
    investorFundingReceived + loansReceived + capitalContributions -
    loanPrincipalRepaid - loanInterestPaid - investorReturnsPaid
  )

  // Related business (intercompany) movements through Kanziy's bank.
  // These are custody/loan-like flows, never revenue or operating expenses.
  const rbTxns = data.relatedBusinessTransactions.filter(r).filter(rbMovesBank)
  const relatedInflows = sum(rbTxns.filter(t => t.direction === 'in'), 'amount')
  const relatedOutflows = sum(rbTxns.filter(t => t.direction === 'out'), 'amount')
  const netRelated = round2(relatedInflows - relatedOutflows)

  return {
    start, end,
    customerReceipts, otherOperatingReceipts, supplierPayments,
    operatingExpensePayments, salaryPayments, taxPayments, netOperating,
    fixedAssetPurchases, netInvesting,
    investorFundingReceived, loansReceived, loanPrincipalRepaid,
    loanInterestPaid, investorReturnsPaid, capitalContributions, netFinancing,
    relatedInflows, relatedOutflows, netRelated,
    netCashMovement: round2(netOperating + netInvesting + netFinancing + netRelated)
  }
}

// ---------------------------------------------------------------------------
// BANK RECONCILIATION (bank inflows/outflows vs classified register totals)
// ---------------------------------------------------------------------------
export interface ReconRow {
  label: string
  bankAmount: number
  registerAmount: number | null
  difference: number | null
}

export interface Reconciliation {
  inflows: ReconRow[]
  outflows: ReconRow[]
  totalBankInflows: number
  totalBankOutflows: number
  totalRegisterInflows: number
  unreconciledCount: number
}

const INFLOW_TYPES: [string, string][] = [
  ['customer_sales', 'Customer Sales'],
  ['other_income', 'Other Income'],
  ['investor_funding', 'Investor Funding'],
  ['loan_received', 'Loans Received'],
  ['capital_contribution', 'Capital Contributions'],
  ['related_business', 'Related Business (NOT revenue)'],
  ['internal_transfer', 'Internal Transfers In'],
  ['refund', 'Refunds In'],
  ['other', 'Other / Unclassified']
]

const OUTFLOW_TYPES: [string, string][] = [
  ['supplier_purchase', 'Supplier Purchases'],
  ['operating_expense', 'Operating Expenses'],
  ['salary', 'Salaries'],
  ['tax_payment', 'Tax Payments'],
  ['loan_repayment', 'Loan Repayments'],
  ['investor_return', 'Investor Returns'],
  ['fixed_asset', 'Fixed Assets'],
  ['related_business', 'Related Business'],
  ['internal_transfer', 'Internal Transfers Out'],
  ['refund', 'Refunds Out'],
  ['other', 'Other / Unclassified']
]

export function computeReconciliation(data: FinancialData, start: string, end: string): Reconciliation {
  const r = inRange(start, end)
  const txns = data.bankTransactions.filter(r)
  const creditBy = (type: string) => sum(txns.filter(t => t.transaction_type === type), 'credit')
  const debitBy = (type: string) => sum(txns.filter(t => t.transaction_type === type), 'debit')

  const cf = computeCashFlow(data, start, end)
  const registerFor: Record<string, number | null> = {
    customer_sales: cf.customerReceipts,
    other_income: cf.otherOperatingReceipts,
    investor_funding: cf.investorFundingReceived,
    loan_received: cf.loansReceived,
    capital_contribution: cf.capitalContributions,
    related_business: cf.relatedInflows,
    internal_transfer: null,
    refund: null,
    other: null
  }
  const registerOut: Record<string, number | null> = {
    supplier_purchase: cf.supplierPayments,
    operating_expense: cf.operatingExpensePayments,
    salary: cf.salaryPayments,
    tax_payment: cf.taxPayments,
    loan_repayment: round2(cf.loanPrincipalRepaid + cf.loanInterestPaid),
    investor_return: cf.investorReturnsPaid,
    fixed_asset: cf.fixedAssetPurchases,
    related_business: cf.relatedOutflows,
    internal_transfer: null,
    refund: null,
    other: null
  }

  const inflows: ReconRow[] = INFLOW_TYPES.map(([type, label]) => {
    const bankAmount = creditBy(type)
    const registerAmount = registerFor[type]
    return {
      label, bankAmount, registerAmount,
      difference: registerAmount == null ? null : round2(bankAmount - registerAmount)
    }
  })
  const outflows: ReconRow[] = OUTFLOW_TYPES.map(([type, label]) => {
    const bankAmount = debitBy(type)
    const registerAmount = registerOut[type]
    return {
      label, bankAmount, registerAmount,
      difference: registerAmount == null ? null : round2(bankAmount - registerAmount)
    }
  })

  return {
    inflows, outflows,
    totalBankInflows: sum(txns, 'credit'),
    totalBankOutflows: sum(txns, 'debit'),
    totalRegisterInflows: round2(
      cf.customerReceipts + cf.otherOperatingReceipts + cf.investorFundingReceived +
      cf.loansReceived + cf.capitalContributions + cf.relatedInflows
    ),
    unreconciledCount: txns.filter(t => t.reconciliation_status === 'unreconciled').length
  }
}

// ---------------------------------------------------------------------------
// MONTHLY BREAKDOWN HELPERS (for schedules/reports)
// ---------------------------------------------------------------------------
export interface MonthGroup {
  month: string
  count: number
  [col: string]: any
}

export function groupByMonth(rows: any[], cols: string[], start: string, end: string): MonthGroup[] {
  const months = monthKeysBetween(start, end)
  return months.map(mk => {
    const inMonth = rows.filter(r => monthKey(r.entry_date) === mk)
    const out: Record<string, number> = {}
    for (const c of cols) out[c] = sum(inMonth, c)
    return { month: mk, count: inMonth.length, ...out }
  })
}

export function groupBy(rows: any[], keyCol: string, cols: string[]) {
  const map = new Map<string, any[]>()
  for (const r of rows) {
    const k = r[keyCol] ?? '—'
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(r)
  }
  return [...map.entries()].map(([key, group]) => {
    const out: Record<string, any> = { key, count: group.length }
    for (const c of cols) out[c] = sum(group, c)
    return out
  }).sort((a, b) => (b[cols[0]] ?? 0) - (a[cols[0]] ?? 0))
}
