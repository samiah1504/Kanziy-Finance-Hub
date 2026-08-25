import type { FinancialData } from './reportData'
import {
  computePnL, computeBalanceSheet, computeCashFlow, computeReconciliation,
  computeMonthlyCogs, groupByMonth, groupBy
} from './reports'
import { exportWorkbook, type Row, type SheetDef } from './excel'
import { formatDate, monthKey, monthKeyLabel, num } from './format'
import { computeRbBalances, rbTypeLabel } from './related'

/**
 * Builds the full Management Accounts workbook (14 sheets) for a period.
 * Used for both Monthly and Year-to-Date management accounts.
 */
export function buildManagementAccountsWorkbook(
  data: FinancialData,
  companyName: string,
  incorporationDate: string,
  start: string,
  end: string,
  periodLabel: string
): SheetDef[] {
  const pnl = computePnL(data, start, end)
  const bs = computeBalanceSheet(data, incorporationDate, end)
  const cf = computeCashFlow(data, start, end)
  const recon = computeReconciliation(data, start, end)
  const r = (row: any) => row.entry_date >= start && row.entry_date <= end
  const head = (title: string): Row[] => [
    [companyName],
    [title],
    [`Period: ${periodLabel}`],
    [`Prepared: ${formatDate(new Date().toISOString().slice(0, 10))}`],
    []
  ]

  // -- Sheet 1: Management Summary ------------------------------------------
  const summary: Row[] = [
    ...head('Management Summary'),
    ['PROFITABILITY (for the period)', ''],
    ['Furniture Sales (net)', pnl.furnitureSales],
    ['Other Operating Income', pnl.otherOperatingIncome],
    ['Total Revenue', pnl.totalRevenue],
    ['Cost of Goods Sold', pnl.cogs],
    ['Gross Profit', pnl.grossProfit],
    ['Operating Expenses', pnl.totalOperatingExpenses],
    ['Net Profit / (Loss)', pnl.netProfit],
    [],
    ['FINANCIAL POSITION (as at ' + formatDate(end) + ')', ''],
    ['Cash / Bank', bs.cashBank],
    ['Accounts Receivable', bs.accountsReceivable],
    ['Inventory', bs.inventory],
    ['Supplier & Expense Payables', bs.accountsPayable],
    ['Investor Liabilities', bs.investorLiabilities],
    ['Loans Outstanding', bs.loansOutstanding],
    ['Tax Payables', bs.taxPayables],
    ['Due from Related Businesses', bs.dueFromRelated],
    ['Due to Related Businesses', bs.dueToRelated],
    ['Total Equity', bs.totalEquity],
    [],
    ['FINANCING (for the period — NOT revenue)', ''],
    ['Investor Funding Received', cf.investorFundingReceived],
    ['Loans Received', cf.loansReceived],
    ['Capital Contributions', cf.capitalContributions],
    [],
    ['Note: Investor funding, loans and capital contributions are financing', ''],
    ['inflows. They are excluded from revenue and profit.', '']
  ]

  // -- Sheet 2: Profit & Loss ----------------------------------------------
  const pl: Row[] = [
    ...head('Profit & Loss Statement'),
    ['REVENUE', ''],
    ['Furniture Sales (net of refunds & discounts)', pnl.furnitureSales],
    ['Other Operating Income', pnl.otherOperatingIncome],
    ['Total Revenue', pnl.totalRevenue],
    [],
    ['COST OF SALES', ''],
    ['Opening Inventory', pnl.openingInventory],
    ['Purchases', pnl.purchases],
    ['Less: Closing Inventory', -pnl.closingInventory],
    ['Inventory Adjustments', pnl.inventoryAdjustments],
    ['Cost of Goods Sold', pnl.cogs],
    [],
    ['GROSS PROFIT', pnl.grossProfit],
    ['Gross Margin %', pnl.grossMargin],
    [],
    ['OPERATING EXPENSES', ''],
    ...pnl.expensesByCategory.map(c => [c.category, c.amount] as Row),
    ['Total Operating Expenses', pnl.totalOperatingExpenses],
    [],
    ['NET PROFIT / (LOSS)', pnl.netProfit]
  ]

  // -- Sheet 3: Balance Sheet ----------------------------------------------
  const bsRows: Row[] = [
    ...head('Balance Sheet as at ' + formatDate(end)),
    ['ASSETS', ''],
    ['Cash / Bank', bs.cashBank],
    ['Accounts Receivable', bs.accountsReceivable],
    ['Inventory', bs.inventory],
    ['Fixed Assets (at cost)', bs.fixedAssets],
    ['Due from Related Businesses', bs.dueFromRelated],
    ['TOTAL ASSETS', bs.totalAssets],
    [],
    ['LIABILITIES', ''],
    ['Accounts Payable', bs.accountsPayable],
    ['Investor Liabilities', bs.investorLiabilities],
    ['Loans Outstanding (principal + interest)', bs.loansOutstanding],
    ['Tax Payables', bs.taxPayables],
    ['Due to Related Businesses', bs.dueToRelated],
    ['TOTAL LIABILITIES', bs.totalLiabilities],
    [],
    ['EQUITY', ''],
    ['Share Capital', bs.shareCapital],
    ['Additional Capital Contributions', bs.additionalCapital],
    ['Investor Funding (equity-classified)', bs.investorEquity],
    ['Retained Earnings / Current Period P&L', bs.retainedEarnings],
    ['TOTAL EQUITY', bs.totalEquity],
    [],
    ['Total Liabilities + Equity', bs.liabilitiesPlusEquity],
    ['Check: Assets − (Liabilities + Equity)', bs.imbalance],
    [
      bs.balanced
        ? 'BALANCED'
        : 'WARNING: Balance sheet does not balance — review cash/bank entries vs registers.',
      ''
    ]
  ]

  // -- Sheet 4: Cash Flow ---------------------------------------------------
  const cfRows: Row[] = [
    ...head('Cash Flow Statement'),
    ['Note: cash flow is NOT the same as profit.', ''],
    [],
    ['OPERATING ACTIVITIES', ''],
    ['Customer receipts', cf.customerReceipts],
    ['Other operating receipts', cf.otherOperatingReceipts],
    ['Supplier payments', -cf.supplierPayments],
    ['Operating expense payments', -cf.operatingExpensePayments],
    ['Salaries', -cf.salaryPayments],
    ['Tax payments', -cf.taxPayments],
    ['Net cash from operating activities', cf.netOperating],
    [],
    ['INVESTING ACTIVITIES', ''],
    ['Fixed asset purchases', -cf.fixedAssetPurchases],
    ['Net cash from investing activities', cf.netInvesting],
    [],
    ['FINANCING ACTIVITIES', ''],
    ['Investor funding received', cf.investorFundingReceived],
    ['Loans received', cf.loansReceived],
    ['Capital contributions', cf.capitalContributions],
    ['Loan principal repayments', -cf.loanPrincipalRepaid],
    ['Loan interest paid', -cf.loanInterestPaid],
    ['Investor returns / repayments', -cf.investorReturnsPaid],
    ['Net cash from financing activities', cf.netFinancing],
    [],
    ['RELATED BUSINESS MOVEMENTS (intercompany — NOT revenue)', ''],
    ['Related business inflows', cf.relatedInflows],
    ['Related business outflows', -cf.relatedOutflows],
    ['Net related business movement', cf.netRelated],
    [],
    ['NET CASH MOVEMENT FOR THE PERIOD', cf.netCashMovement]
  ]

  // -- Sheet 5: Sales Schedule ---------------------------------------------
  const salesMonthly = groupByMonth(
    data.sales.filter(r),
    ['gross_amount', 'refunds', 'discounts', 'net_sales', 'amount_received', 'receivable'],
    start, end
  )
  const salesRows: Row[] = [
    ...head('Monthly Sales Schedule'),
    ['Month', 'Gross Sales', 'Refunds', 'Discounts', 'Net Sales', 'Amount Received', 'Receivables'],
    ...salesMonthly.map(m => [
      monthKeyLabel(m.month), m.gross_amount, m.refunds, m.discounts,
      m.net_sales, m.amount_received, m.receivable
    ] as Row),
    [
      'TOTAL',
      salesMonthly.reduce((s, m) => s + m.gross_amount, 0),
      salesMonthly.reduce((s, m) => s + m.refunds, 0),
      salesMonthly.reduce((s, m) => s + m.discounts, 0),
      salesMonthly.reduce((s, m) => s + m.net_sales, 0),
      salesMonthly.reduce((s, m) => s + m.amount_received, 0),
      salesMonthly.reduce((s, m) => s + m.receivable, 0)
    ],
    [],
    ['DETAIL', ''],
    ['Date', 'Description', 'Gross', 'Refunds', 'Discounts', 'Net Sales', 'Received', 'Receivable', 'Source/Ref'],
    ...data.sales.filter(r).map(s => [
      s.entry_date, s.description, num(s.gross_amount), num(s.refunds), num(s.discounts),
      num(s.net_sales), num(s.amount_received), num(s.receivable), s.source_reference ?? ''
    ] as Row)
  ]

  // -- Sheet 6: Purchase Report --------------------------------------------
  const purch = data.purchases.filter(r)
  const bySupplier = groupBy(purch, 'supplier_name', ['amount', 'amount_paid', 'outstanding', 'vat_amount'])
  const purchRows: Row[] = [
    ...head('Purchase Report'),
    ['Total purchases', purch.reduce((s, p) => s + num(p.amount), 0)],
    ['Purchases paid', purch.reduce((s, p) => s + num(p.amount_paid), 0)],
    ['Purchases outstanding', purch.reduce((s, p) => s + num(p.outstanding), 0)],
    ['With supporting invoice', purch.filter(p => p.invoice_available).reduce((s, p) => s + num(p.amount), 0)],
    ['Without supporting invoice', purch.filter(p => !p.invoice_available).reduce((s, p) => s + num(p.amount), 0)],
    ['VAT actually documented by suppliers', purch.reduce((s, p) => s + num(p.vat_amount), 0)],
    [],
    ['BY SUPPLIER', ''],
    ['Supplier', 'Purchases', 'Paid', 'Outstanding', 'Documented VAT'],
    ...bySupplier.map(g => [g.key, g.amount, g.amount_paid, g.outstanding, g.vat_amount] as Row),
    [],
    ['DETAIL', ''],
    ['Date', 'Supplier', 'Description', 'Category', 'Amount', 'Paid', 'Outstanding',
     'Invoice?', 'Invoice No.', 'VAT Documented?', 'VAT Amount'],
    ...purch.map(p => [
      p.entry_date, p.supplier_name, p.description, p.category, num(p.amount),
      num(p.amount_paid), num(p.outstanding), p.invoice_available ? 'Yes' : 'No',
      p.invoice_number ?? '', p.vat_charged ? 'Yes' : 'No', num(p.vat_amount)
    ] as Row)
  ]

  // -- Sheet 7: Expense Report ---------------------------------------------
  const exp = data.expenses.filter(r)
  const byCat = groupBy(exp, 'category', ['total_amount', 'amount_paid', 'outstanding'])
  const expRows: Row[] = [
    ...head('Expense Report'),
    ['Total expenses', exp.reduce((s, e) => s + num(e.total_amount), 0)],
    ['Expenses paid', exp.reduce((s, e) => s + num(e.amount_paid), 0)],
    ['Expenses outstanding', exp.reduce((s, e) => s + num(e.outstanding), 0)],
    [],
    ['BY CATEGORY', ''],
    ['Category', 'Amount', 'Paid', 'Outstanding'],
    ...byCat.map(g => [g.key, g.total_amount, g.amount_paid, g.outstanding] as Row),
    [],
    ['DETAIL', ''],
    ['Date', 'Category', 'Description', 'Vendor', 'Amount', 'VAT (documented)',
     'Total', 'Paid', 'Outstanding', 'Payment Method'],
    ...exp.map(e => [
      e.entry_date, e.category, e.description, e.vendor ?? '', num(e.amount),
      num(e.vat_amount), num(e.total_amount), num(e.amount_paid), num(e.outstanding),
      e.payment_method ?? ''
    ] as Row)
  ]

  // -- Sheet 8: Investor Funding Schedule -----------------------------------
  const inv = data.investorFunding
  const invRows: Row[] = [
    ...head('Investor Funding Schedule (NOT revenue)'),
    ['Investor', 'Date Received', 'Type', 'Classification', 'Agreement Ref', 'Maturity',
     'Amount Received', 'Amount Returned', 'Return/Profit Paid', 'Outstanding Balance'],
    ...inv.map(f => [
      f.investor_name, f.entry_date, f.investment_type, f.classification,
      f.agreement_reference ?? '', f.maturity_date ?? '',
      num(f.amount_received), num(f.amount_returned), num(f.return_paid),
      num(f.outstanding_balance)
    ] as Row),
    [
      'TOTAL', '', '', '', '', '',
      inv.reduce((s, f) => s + num(f.amount_received), 0),
      inv.reduce((s, f) => s + num(f.amount_returned), 0),
      inv.reduce((s, f) => s + num(f.return_paid), 0),
      inv.reduce((s, f) => s + num(f.outstanding_balance), 0)
    ],
    [],
    ['Received in this period', cf.investorFundingReceived]
  ]

  // -- Sheet 9: Loan Schedule ----------------------------------------------
  const loanRows: Row[] = [
    ...head('Loan Schedule (proceeds are NOT revenue)'),
    ['Lender', 'Date Received', 'Principal', 'Interest Rate %', 'Interest Amount',
     'Repayment Date', 'Principal Repaid', 'Interest Paid',
     'Outstanding Principal', 'Outstanding Interest'],
    ...data.loans.map(l => [
      l.lender, l.entry_date, num(l.principal_amount), l.interest_rate ?? '',
      num(l.interest_amount), l.repayment_date ?? '', num(l.principal_repaid),
      num(l.interest_paid), num(l.outstanding_principal), num(l.outstanding_interest)
    ] as Row),
    [
      'TOTAL', '',
      data.loans.reduce((s, l) => s + num(l.principal_amount), 0), '',
      data.loans.reduce((s, l) => s + num(l.interest_amount), 0), '',
      data.loans.reduce((s, l) => s + num(l.principal_repaid), 0),
      data.loans.reduce((s, l) => s + num(l.interest_paid), 0),
      data.loans.reduce((s, l) => s + num(l.outstanding_principal), 0),
      data.loans.reduce((s, l) => s + num(l.outstanding_interest), 0)
    ]
  ]

  // -- Sheet 10: Capital Contributions --------------------------------------
  const capRows: Row[] = [
    ...head('Capital Contribution Schedule (NOT revenue)'),
    ['Contributor', 'Date', 'Type', 'Amount'],
    ...data.capitalContributions.map(c => [
      c.contributor, c.entry_date,
      c.contribution_type === 'share_capital' ? 'Share Capital'
        : c.contribution_type === 'additional_capital' ? 'Additional Capital' : 'Other',
      num(c.amount)
    ] as Row),
    ['TOTAL', '', '', data.capitalContributions.reduce((s, c) => s + num(c.amount), 0)]
  ]

  // -- Sheet 11: Inventory / COGS -------------------------------------------
  const cogsMonths = computeMonthlyCogs(data, start, end)
  const invCogsRows: Row[] = [
    ...head('Inventory / Cost of Goods Sold'),
    ['COGS = Opening Inventory + Purchases − Closing Inventory + Adjustments', ''],
    [],
    ['Month', 'Opening', 'Purchases', 'Closing', 'Adjustments', 'COGS', 'Inventory record?'],
    ...cogsMonths.map(m => [
      monthKeyLabel(m.month), m.opening, m.purchases, m.closing, m.adjustments,
      m.cogs, m.hasInventoryRecord ? 'Yes' : 'No (purchases treated as sold)'
    ] as Row),
    ['TOTAL', '', '', '', '', cogsMonths.reduce((s, m) => s + m.cogs, 0), '']
  ]

  // -- Sheet 12: VAT Working -------------------------------------------------
  const vat = data.vatWorkings.filter(v => v.period_month >= start.slice(0, 7) + '-01' && v.period_month <= end)
  const vatRows: Row[] = [
    ...head('VAT Working Paper'),
    ['VAT figures are entered after manual review — the system never invents', ''],
    ['VAT on sales or input VAT that suppliers did not document.', ''],
    [],
    ['Month', 'Taxable Sales', 'Exempt Sales', 'Output VAT', 'Documented Input VAT',
     'VAT Payable', 'VAT Remitted', 'Relevant Turnover', 'Status'],
    ...vat.map(v => [
      monthKeyLabel(monthKey(v.period_month)), num(v.taxable_sales), num(v.exempt_sales),
      num(v.output_vat), num(v.input_vat_documented), num(v.vat_payable),
      num(v.vat_remitted), num(v.relevant_turnover), v.filing_status
    ] as Row)
  ]

  // -- Sheet 13: Tax Working (CIT / WHT / PAYE) ------------------------------
  const taxRows: Row[] = [
    ...head('Tax Working Papers (CIT / WHT / PAYE)'),
    ['CIT WORKINGS', ''],
    ['Fiscal Year', 'Accounting Profit', 'Disallowed Expenses', 'Exempt Income',
     'Capital Allowances', 'Other Adjustments', 'Taxable Profit', 'CIT Rate %',
     'CIT Amount', 'CIT Paid', 'Status'],
    ...data.citWorkings.map(c => [
      c.fiscal_year, num(c.accounting_profit), num(c.disallowed_expenses),
      num(c.exempt_income), num(c.capital_allowances), num(c.other_adjustments),
      num(c.taxable_profit), c.cit_rate_applied ?? '', num(c.cit_amount),
      num(c.cit_paid), c.filing_status
    ] as Row),
    [],
    ['WHT / PAYE / OTHER TAX OBLIGATIONS', ''],
    ['Date', 'Tax Type', 'Description', 'Amount Due', 'Remitted', 'Outstanding', 'Reference'],
    ...data.taxEntries.filter(r).map(t => [
      t.entry_date, t.tax_type, t.description, num(t.amount_due),
      num(t.amount_remitted), num(t.outstanding), t.reference ?? ''
    ] as Row)
  ]

  // -- Sheet 14: Bank Reconciliation -----------------------------------------
  const reconRows: Row[] = [
    ...head('Bank Reconciliation'),
    ['Reconciles bank inflows against Sales + Other Income + Investor Funding', ''],
    ['+ Loans + Capital Contributions + other legitimate inflows.', ''],
    [],
    ['INFLOWS', 'Bank Credits', 'Per Registers', 'Difference'],
    ...recon.inflows.map(x => [x.label, x.bankAmount, x.registerAmount ?? '', x.difference ?? ''] as Row),
    ['TOTAL BANK INFLOWS', recon.totalBankInflows, recon.totalRegisterInflows,
     Math.round((recon.totalBankInflows - recon.totalRegisterInflows) * 100) / 100],
    [],
    ['OUTFLOWS', 'Bank Debits', 'Per Registers', 'Difference'],
    ...recon.outflows.map(x => [x.label, x.bankAmount, x.registerAmount ?? '', x.difference ?? ''] as Row),
    ['TOTAL BANK OUTFLOWS', recon.totalBankOutflows, '', ''],
    [],
    ['Unreconciled bank transactions in period', recon.unreconciledCount]
  ]

  // Related Business Transactions section (intercompany — never revenue)
  const rbTxns = data.relatedBusinessTransactions.filter(r)
  const rbName = (id: string) => data.relatedBusinesses.find((b: any) => b.id === id)?.name ?? '—'
  const rbIn = rbTxns.filter((t: any) => t.direction === 'in').reduce((s: number, t: any) => s + num(t.amount), 0)
  const rbOut = rbTxns.filter((t: any) => t.direction === 'out').reduce((s: number, t: any) => s + num(t.amount), 0)
  reconRows.push(
    [],
    ['RELATED BUSINESS TRANSACTIONS (intercompany — NOT revenue)', ''],
    ['Date', 'Description', 'Related Business', 'Transaction Type', 'Money In', 'Money Out', 'Reference'],
    ...rbTxns.map((t: any) => [
      t.entry_date, t.description ?? '', rbName(t.related_business_id),
      rbTypeLabel(t.transaction_type),
      t.direction === 'in' ? num(t.amount) : '', t.direction === 'out' ? num(t.amount) : '',
      t.reference ?? ''
    ] as Row),
    ['TOTAL related-business inflows / outflows', '', '', '', rbIn, rbOut, ''],
    ['Net related-business movement', Math.round((rbIn - rbOut) * 100) / 100],
    [],
    ['RELATED BUSINESS BALANCES (as at ' + formatDate(end) + ')', ''],
    ['Business', 'Opening', 'Money In', 'Money Out', 'Balance', 'Position'],
    ...computeRbBalances(data.relatedBusinesses, data.relatedBusinessTransactions, end)
      .map(b => [b.name, b.openingBalance, b.totalIn, b.totalOut, b.balance, b.statusText] as Row)
  )

  return [
    { name: 'Management Summary', rows: summary },
    { name: 'Profit & Loss', rows: pl },
    { name: 'Balance Sheet', rows: bsRows },
    { name: 'Cash Flow', rows: cfRows },
    { name: 'Sales Schedule', rows: salesRows },
    { name: 'Purchase Report', rows: purchRows },
    { name: 'Expense Report', rows: expRows },
    { name: 'Investor Funding', rows: invRows },
    { name: 'Loan Schedule', rows: loanRows },
    { name: 'Capital Contributions', rows: capRows },
    { name: 'Inventory COGS', rows: invCogsRows },
    { name: 'VAT Working', rows: vatRows },
    { name: 'Tax Working', rows: taxRows },
    { name: 'Bank Reconciliation', rows: reconRows }
  ]
}

export function exportManagementAccounts(
  data: FinancialData,
  companyName: string,
  incorporationDate: string,
  start: string,
  end: string,
  periodLabel: string,
  fileName: string
) {
  const sheets = buildManagementAccountsWorkbook(
    data, companyName, incorporationDate, start, end, periodLabel
  )
  exportWorkbook(fileName, sheets)
}
