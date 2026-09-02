import { num } from '../lib/format'
import type { RegisterConfig } from './types'

/**
 * Kobo-tolerant "greater than": naira amounts are entered to 2 decimal
 * places, but naive float addition (e.g. 2701573.42 + 202618.01) produces
 * values like 2904191.4299999997, which made exactly-equal amounts fail
 * validation. Treat differences under half a kobo as equal.
 */
const gt = (a: number, b: number) => a - b > 0.005

/**
 * Register definitions. These drive the generic RegisterPage: form fields,
 * list columns, totals, validation and duplicate checks per register.
 *
 * The separation of registers IS the core accounting control:
 * sales / other income / purchases / expenses / investor funding / loans /
 * capital contributions each live in their own table so financing inflows
 * can never leak into revenue.
 */

export const salesConfig: RegisterConfig = {
  table: 'sales_entries',
  title: 'Sales Register',
  singular: 'Sales entry',
  description:
    'Summarized daily or monthly furniture sales from the operational system. Not an order tracker — no customer or product details here.',
  exportName: 'Sales Register',
  fields: [
    { key: 'entry_date', label: 'Date', type: 'date', required: true, hint: 'For monthly totals use any date in the month (e.g. the last day).' },
    {
      key: 'entry_level', label: 'Entry level', type: 'select', required: true, defaultValue: 'monthly',
      options: [
        { value: 'monthly', label: 'Monthly total' },
        { value: 'daily', label: 'Daily total' }
      ]
    },
    { key: 'description', label: 'Description', type: 'text', required: true, defaultValue: 'Furniture sales' },
    { key: 'gross_amount', label: 'Gross sales (₦)', type: 'money', required: true },
    { key: 'refunds', label: 'Refunds / returns (₦)', type: 'money' },
    { key: 'discounts', label: 'Discounts / adjustments (₦)', type: 'money' },
    { key: 'amount_received', label: 'Amount received (₦)', type: 'money', hint: 'Cash actually collected. The rest becomes accounts receivable.' },
    { key: 'source_reference', label: 'Source / reference', type: 'text', hint: 'e.g. operational system report ref.' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'description', label: 'Description' },
    { key: 'gross_amount', label: 'Gross', type: 'money' },
    { key: 'refunds', label: 'Refunds', type: 'money' },
    { key: 'discounts', label: 'Discounts', type: 'money' },
    { key: 'net_sales', label: 'Net Sales', type: 'money' },
    { key: 'amount_received', label: 'Received', type: 'money' },
    { key: 'receivable', label: 'Receivable', type: 'money' }
  ],
  totalKeys: ['gross_amount', 'refunds', 'discounts', 'net_sales', 'amount_received', 'receivable'],
  validate: v => {
    if (gt(num(v.refunds) + num(v.discounts), num(v.gross_amount))) {
      return 'Refunds + discounts cannot exceed gross sales.'
    }
    if (gt(num(v.amount_received), num(v.gross_amount) - num(v.refunds) - num(v.discounts))) {
      return 'Amount received cannot exceed net sales. If this inflow is not from sales (e.g. investor funding or a loan), record it in the correct register.'
    }
    return null
  },
  dupCheckKeys: ['entry_date', 'gross_amount']
}

export const otherIncomeConfig: RegisterConfig = {
  table: 'other_income',
  title: 'Other Income Register',
  singular: 'Other income entry',
  description: 'Legitimate operating income other than furniture sales.',
  guard:
    'Investor funding, loans and capital contributions are NOT income — record them in their own registers.',
  exportName: 'Other Income Register',
  fields: [
    { key: 'entry_date', label: 'Date', type: 'date', required: true },
    { key: 'income_type', label: 'Income type', type: 'text', required: true, hint: 'e.g. Delivery income, Interior consultation fees.' },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'amount', label: 'Amount (₦)', type: 'money', required: true },
    { key: 'amount_received', label: 'Amount received (₦)', type: 'money' },
    { key: 'source', label: 'Source', type: 'text' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'income_type', label: 'Type' },
    { key: 'description', label: 'Description' },
    { key: 'amount', label: 'Amount', type: 'money' },
    { key: 'amount_received', label: 'Received', type: 'money' },
    { key: 'outstanding', label: 'Outstanding', type: 'money' }
  ],
  totalKeys: ['amount', 'amount_received', 'outstanding'],
  validate: v => {
    const t = String(v.income_type ?? '').toLowerCase()
    if (/invest|loan|capital|share/.test(t)) {
      return 'That looks like financing, not income. Investor funding, loans and capital contributions must be recorded in their own registers.'
    }
    if (gt(num(v.amount_received), num(v.amount))) return 'Amount received cannot exceed the income amount.'
    return null
  },
  dupCheckKeys: ['entry_date', 'amount', 'income_type']
}

const PURCHASE_CATEGORIES = [
  'Furniture / Resale goods', 'Raw materials', 'Fabrication / Production',
  'Finishing & Fittings', 'Other purchases'
].map(c => ({ value: c, label: c }))

export const purchasesConfig: RegisterConfig = {
  table: 'purchases',
  title: 'Purchase Register',
  singular: 'Purchase',
  description: 'Purchases from local suppliers. Feeds Cost of Goods Sold.',
  guard:
    'VAT is recorded ONLY where the supplier actually charged and documented it. The system never calculates 7.5% automatically.',
  exportName: 'Purchase Register',
  fields: [
    { key: 'entry_date', label: 'Date', type: 'date', required: true },
    { key: 'supplier_name', label: 'Supplier name', type: 'text', required: true },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'category', label: 'Purchase category', type: 'select', required: true, options: PURCHASE_CATEGORIES, defaultValue: 'Furniture / Resale goods' },
    { key: 'amount', label: 'Amount (₦)', type: 'money', required: true },
    { key: 'amount_paid', label: 'Amount paid (₦)', type: 'money' },
    { key: 'payment_date', label: 'Payment date', type: 'date', defaultValue: '' },
    {
      key: 'payment_method', label: 'Payment method', type: 'select',
      options: ['Bank transfer', 'Cash', 'POS/Card', 'Cheque', 'Other'].map(m => ({ value: m, label: m }))
    },
    { key: 'invoice_available', label: 'Invoice available?', type: 'boolean' },
    { key: 'invoice_number', label: 'Invoice number', type: 'text', showIf: v => Boolean(v.invoice_available) },
    { key: 'vat_charged', label: 'VAT charged / shown by supplier?', type: 'boolean' },
    {
      key: 'vat_amount', label: 'VAT amount (₦)', type: 'money',
      showIf: v => Boolean(v.vat_charged),
      hint: 'Only the VAT actually shown on the supplier’s invoice/receipt.'
    },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'supplier_name', label: 'Supplier' },
    { key: 'category', label: 'Category' },
    { key: 'amount', label: 'Amount', type: 'money' },
    { key: 'amount_paid', label: 'Paid', type: 'money' },
    { key: 'outstanding', label: 'Outstanding', type: 'money' },
    { key: 'invoice_available', label: 'Invoice?', type: 'boolean' },
    { key: 'vat_amount', label: 'VAT (doc.)', type: 'money' }
  ],
  totalKeys: ['amount', 'amount_paid', 'outstanding', 'vat_amount'],
  validate: v => {
    if (!v.vat_charged && num(v.vat_amount) > 0) {
      return 'VAT amount can only be entered when the supplier actually charged/documented VAT.'
    }
    if (gt(num(v.amount_paid), num(v.amount) + num(v.vat_amount))) {
      return 'Amount paid cannot exceed the purchase amount plus documented VAT.'
    }
    return null
  },
  dupCheckKeys: ['entry_date', 'supplier_name', 'amount']
}

export const expensesConfig: RegisterConfig = {
  table: 'expenses',
  title: 'Expense Register',
  singular: 'Expense',
  description: 'Operating expenses. Feeds directly into the Profit & Loss.',
  exportName: 'Expense Register',
  fields: [
    { key: 'entry_date', label: 'Date', type: 'date', required: true },
    { key: 'category', label: 'Expense category', type: 'select', required: true, optionsFrom: 'expenseCategories' },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'vendor', label: 'Vendor / payee', type: 'text' },
    { key: 'amount', label: 'Amount (₦)', type: 'money', required: true },
    { key: 'vat_documented', label: 'VAT documented?', type: 'boolean' },
    {
      key: 'vat_amount', label: 'VAT amount (₦)', type: 'money',
      showIf: v => Boolean(v.vat_documented),
      hint: 'Only where VAT is actually shown on the receipt/invoice.'
    },
    { key: 'amount_paid', label: 'Amount paid (₦)', type: 'money' },
    {
      key: 'payment_method', label: 'Payment method', type: 'select',
      options: ['Bank transfer', 'Cash', 'POS/Card', 'Cheque', 'Other'].map(m => ({ value: m, label: m }))
    },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'category', label: 'Category' },
    { key: 'description', label: 'Description' },
    { key: 'vendor', label: 'Vendor' },
    { key: 'total_amount', label: 'Total', type: 'money' },
    { key: 'amount_paid', label: 'Paid', type: 'money' },
    { key: 'outstanding', label: 'Outstanding', type: 'money' }
  ],
  totalKeys: ['total_amount', 'amount_paid', 'outstanding'],
  validate: v => {
    if (!v.vat_documented && num(v.vat_amount) > 0) {
      return 'VAT amount can only be entered when VAT was actually documented.'
    }
    if (gt(num(v.amount_paid), num(v.amount) + num(v.vat_amount))) {
      return 'Amount paid cannot exceed the total expense (amount + VAT).'
    }
    return null
  },
  dupCheckKeys: ['entry_date', 'amount', 'category']
}

export const investorFundingConfig: RegisterConfig = {
  table: 'investor_funding',
  title: 'Investor Funding Register',
  singular: 'Investor funding',
  guard:
    'Investor funding is NOT revenue. It never appears in sales, revenue or profit — only in financing, liabilities or equity.',
  exportName: 'Investor Funding Schedule',
  fields: [
    { key: 'investor_name', label: 'Investor name / ID', type: 'text', required: true },
    { key: 'entry_date', label: 'Date received', type: 'date', required: true },
    { key: 'amount_received', label: 'Amount received (₦)', type: 'money', required: true },
    {
      key: 'investment_type', label: 'Investment type', type: 'select', required: true,
      defaultValue: 'Fixed-return investment',
      options: [
        'Fixed-return investment', 'Profit-share investment', 'Convertible investment',
        'Equity investment', 'Other'
      ].map(t => ({ value: t, label: t }))
    },
    {
      key: 'classification', label: 'Balance sheet classification', type: 'select', required: true,
      defaultValue: 'liability',
      options: [
        { value: 'liability', label: 'Liability (repayable to investor)' },
        { value: 'equity', label: 'Equity (ownership stake)' }
      ],
      hint: 'Controls where it appears on the Balance Sheet — never in revenue.'
    },
    { key: 'agreement_reference', label: 'Agreement reference', type: 'text' },
    { key: 'maturity_date', label: 'Maturity date', type: 'date', defaultValue: '' },
    { key: 'return_arrangement', label: 'Profit / return arrangement', type: 'text' },
    { key: 'amount_returned', label: 'Amount returned (₦)', type: 'money', hint: 'Principal repaid to the investor so far.' },
    { key: 'return_paid', label: 'Return / profit paid (₦)', type: 'money' },
    { key: 'bank_account_id', label: 'Bank account', type: 'select', optionsFrom: 'bankAccounts', defaultValue: '' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'investor_name', label: 'Investor' },
    { key: 'entry_date', label: 'Received', type: 'date' },
    { key: 'investment_type', label: 'Type' },
    { key: 'classification', label: 'Class', render: r => r.classification === 'equity' ? 'Equity' : 'Liability' },
    { key: 'amount_received', label: 'Received', type: 'money' },
    { key: 'amount_returned', label: 'Returned', type: 'money' },
    { key: 'return_paid', label: 'Return Paid', type: 'money' },
    { key: 'outstanding_balance', label: 'Outstanding', type: 'money' }
  ],
  totalKeys: ['amount_received', 'amount_returned', 'return_paid', 'outstanding_balance'],
  validate: v => {
    if (gt(num(v.amount_returned), num(v.amount_received))) {
      return 'Amount returned cannot exceed the amount received.'
    }
    return null
  },
  dupCheckKeys: ['entry_date', 'investor_name', 'amount_received']
}

export const loansConfig: RegisterConfig = {
  table: 'loans',
  title: 'Loan Register',
  singular: 'Loan',
  guard:
    'Loan proceeds are NOT revenue. Repayments are split: principal reduces the loan balance; interest is an expense.',
  exportName: 'Loan Schedule',
  fields: [
    { key: 'lender', label: 'Lender', type: 'text', required: true },
    { key: 'entry_date', label: 'Date received', type: 'date', required: true },
    { key: 'principal_amount', label: 'Principal amount (₦)', type: 'money', required: true },
    { key: 'interest_rate', label: 'Interest rate (% p.a.)', type: 'percent' },
    { key: 'interest_amount', label: 'Total interest amount (₦)', type: 'money' },
    { key: 'repayment_date', label: 'Repayment date', type: 'date', defaultValue: '' },
    { key: 'principal_repaid', label: 'Principal repaid (₦)', type: 'money', hint: 'Reduces the loan balance — not an expense.' },
    { key: 'interest_paid', label: 'Interest paid (₦)', type: 'money', hint: 'Recognised as loan interest expense in the P&L.' },
    { key: 'agreement_reference', label: 'Loan agreement reference', type: 'text' },
    { key: 'bank_account_id', label: 'Bank account', type: 'select', optionsFrom: 'bankAccounts', defaultValue: '' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'lender', label: 'Lender' },
    { key: 'entry_date', label: 'Received', type: 'date' },
    { key: 'principal_amount', label: 'Principal', type: 'money' },
    { key: 'interest_amount', label: 'Interest', type: 'money' },
    { key: 'principal_repaid', label: 'Prin. Repaid', type: 'money' },
    { key: 'interest_paid', label: 'Int. Paid', type: 'money' },
    { key: 'outstanding_principal', label: 'O/S Principal', type: 'money' },
    { key: 'outstanding_interest', label: 'O/S Interest', type: 'money' }
  ],
  totalKeys: [
    'principal_amount', 'interest_amount', 'principal_repaid', 'interest_paid',
    'outstanding_principal', 'outstanding_interest'
  ],
  validate: v => {
    if (gt(num(v.principal_repaid), num(v.principal_amount))) {
      return 'Principal repaid cannot exceed the principal amount.'
    }
    if (gt(num(v.interest_paid), num(v.interest_amount))) {
      return 'Interest paid cannot exceed the total interest amount — update the total interest first if more interest accrued.'
    }
    return null
  },
  dupCheckKeys: ['entry_date', 'lender', 'principal_amount']
}

export const capitalConfig: RegisterConfig = {
  table: 'capital_contributions',
  title: 'Capital Contribution Register',
  singular: 'Capital contribution',
  guard: 'Capital contributions are NOT revenue. They appear in equity on the Balance Sheet.',
  exportName: 'Capital Contribution Schedule',
  fields: [
    { key: 'contributor', label: 'Contributor', type: 'text', required: true },
    { key: 'entry_date', label: 'Date', type: 'date', required: true },
    { key: 'amount', label: 'Amount (₦)', type: 'money', required: true },
    {
      key: 'contribution_type', label: 'Contribution type', type: 'select', required: true,
      defaultValue: 'share_capital',
      options: [
        { value: 'share_capital', label: 'Share Capital' },
        { value: 'additional_capital', label: 'Additional Capital' },
        { value: 'other', label: 'Other' }
      ]
    },
    { key: 'bank_account_id', label: 'Bank account', type: 'select', optionsFrom: 'bankAccounts', defaultValue: '' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'contributor', label: 'Contributor' },
    { key: 'entry_date', label: 'Date', type: 'date' },
    {
      key: 'contribution_type', label: 'Type',
      render: r => r.contribution_type === 'share_capital' ? 'Share Capital'
        : r.contribution_type === 'additional_capital' ? 'Additional Capital' : 'Other'
    },
    { key: 'amount', label: 'Amount', type: 'money' }
  ],
  totalKeys: ['amount'],
  dupCheckKeys: ['entry_date', 'contributor', 'amount']
}

export const fixedAssetsConfig: RegisterConfig = {
  table: 'fixed_assets',
  title: 'Fixed Asset Register',
  singular: 'Fixed asset',
  description: 'Assets bought for long-term business use (not for resale). Feeds the Balance Sheet and investing activities.',
  exportName: 'Fixed Asset Register',
  fields: [
    { key: 'entry_date', label: 'Purchase date', type: 'date', required: true },
    { key: 'description', label: 'Description', type: 'text', required: true },
    {
      key: 'asset_category', label: 'Category', type: 'select', required: true, defaultValue: 'Equipment',
      options: ['Equipment', 'Vehicles', 'Furniture & Fittings (own use)', 'Computers', 'Property', 'Other']
        .map(c => ({ value: c, label: c }))
    },
    { key: 'cost', label: 'Cost (₦)', type: 'money', required: true },
    { key: 'amount_paid', label: 'Amount paid (₦)', type: 'money' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'description', label: 'Description' },
    { key: 'asset_category', label: 'Category' },
    { key: 'cost', label: 'Cost', type: 'money' },
    { key: 'amount_paid', label: 'Paid', type: 'money' }
  ],
  totalKeys: ['cost', 'amount_paid'],
  dupCheckKeys: ['entry_date', 'description', 'cost']
}

export const taxEntriesConfig: RegisterConfig = {
  table: 'tax_entries',
  title: 'WHT / PAYE / Other Taxes',
  singular: 'Tax obligation',
  description: 'Working records of withholding tax, PAYE and other tax obligations. Amounts are entered after manual review — nothing is auto-assessed.',
  exportName: 'Tax Obligations',
  fields: [
    { key: 'entry_date', label: 'Date', type: 'date', required: true },
    {
      key: 'tax_type', label: 'Tax type', type: 'select', required: true, defaultValue: 'WHT',
      options: ['WHT', 'PAYE', 'CIT', 'VAT', 'Other'].map(t => ({ value: t, label: t }))
    },
    { key: 'description', label: 'Description', type: 'text' },
    { key: 'amount_due', label: 'Amount due (₦)', type: 'money', required: true },
    { key: 'amount_remitted', label: 'Amount remitted (₦)', type: 'money' },
    { key: 'remittance_date', label: 'Remittance date', type: 'date', defaultValue: '' },
    { key: 'reference', label: 'Reference', type: 'text' },
    { key: 'notes', label: 'Notes', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'tax_type', label: 'Type' },
    { key: 'description', label: 'Description' },
    { key: 'amount_due', label: 'Due', type: 'money' },
    { key: 'amount_remitted', label: 'Remitted', type: 'money' },
    { key: 'outstanding', label: 'Outstanding', type: 'money' }
  ],
  totalKeys: ['amount_due', 'amount_remitted', 'outstanding'],
  dupCheckKeys: ['entry_date', 'tax_type', 'amount_due']
}
