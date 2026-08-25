import { num } from '../lib/format'
import type { RegisterConfig } from './types'

export const TXN_TYPES = [
  { value: 'customer_sales', label: 'Customer Sales' },
  { value: 'other_income', label: 'Other Income' },
  { value: 'supplier_purchase', label: 'Supplier Purchase' },
  { value: 'operating_expense', label: 'Operating Expense' },
  { value: 'investor_funding', label: 'Investor Funding' },
  { value: 'loan_received', label: 'Loan Received' },
  { value: 'loan_repayment', label: 'Loan Repayment' },
  { value: 'capital_contribution', label: 'Capital Contribution' },
  { value: 'investor_return', label: 'Investor Return' },
  { value: 'salary', label: 'Salary' },
  { value: 'tax_payment', label: 'Tax Payment' },
  { value: 'refund', label: 'Refund' },
  { value: 'internal_transfer', label: 'Internal Transfer' },
  { value: 'fixed_asset', label: 'Fixed Asset' },
  { value: 'related_business', label: 'Related Business' },
  { value: 'other', label: 'Other' }
]

export const txnTypeLabel = (v: string) =>
  TXN_TYPES.find(t => t.value === v)?.label ?? v

export const bankTxnConfig: RegisterConfig = {
  table: 'bank_transactions',
  title: 'Bank Transactions',
  singular: 'Bank transaction',
  description:
    'Manual entry or CSV import of bank statement lines, classified by type so inflows reconcile against the registers.',
  guard:
    'Classify every credit honestly: investor funding, loans and capital contributions are NOT customer sales. Internal transfers must never inflate revenue.',
  exportName: 'Bank Transactions',
  fields: [
    { key: 'entry_date', label: 'Date', type: 'date', required: true },
    { key: 'bank_account_id', label: 'Bank account', type: 'select', required: true, optionsFrom: 'bankAccounts' },
    { key: 'description', label: 'Description', type: 'text', required: true },
    { key: 'credit', label: 'Credit / inflow (₦)', type: 'money' },
    { key: 'debit', label: 'Debit / outflow (₦)', type: 'money' },
    { key: 'transaction_type', label: 'Transaction type', type: 'select', required: true, options: TXN_TYPES, defaultValue: 'other' },
    {
      key: 'related_business_id', label: 'Related business', type: 'select',
      optionsFrom: 'relatedBusinesses', defaultValue: '',
      showIf: v => v.transaction_type === 'related_business',
      hint: 'Which related business this money belongs to (e.g. Coodles World). Record the detail under Transactions → Related Businesses.'
    },
    {
      key: 'reconciliation_status', label: 'Reconciliation status', type: 'select', required: true,
      defaultValue: 'unreconciled',
      options: [
        { value: 'unreconciled', label: 'Unreconciled' },
        { value: 'reconciled', label: 'Reconciled (linked to a financial record)' },
        { value: 'query', label: 'Query / investigating' }
      ]
    },
    { key: 'notes', label: 'Notes / linked record reference', type: 'textarea' }
  ],
  listColumns: [
    { key: 'entry_date', label: 'Date', type: 'date' },
    { key: 'description', label: 'Description' },
    { key: 'transaction_type', label: 'Type', render: r => txnTypeLabel(r.transaction_type) },
    { key: 'credit', label: 'Credit', type: 'money' },
    { key: 'debit', label: 'Debit', type: 'money' },
    {
      key: 'reconciliation_status', label: 'Status',
      render: r => r.reconciliation_status === 'reconciled' ? '✓ Reconciled'
        : r.reconciliation_status === 'query' ? '? Query' : 'Unreconciled'
    }
  ],
  totalKeys: ['credit', 'debit'],
  filterFields: [
    { key: 'transaction_type', label: 'Type', options: TXN_TYPES },
    {
      key: 'reconciliation_status', label: 'Status',
      options: [
        { value: 'unreconciled', label: 'Unreconciled' },
        { value: 'reconciled', label: 'Reconciled' },
        { value: 'query', label: 'Query' }
      ]
    }
  ],
  validate: v => {
    const credit = num(v.credit), debit = num(v.debit)
    if (credit > 0 && debit > 0) return 'A transaction is either a credit OR a debit, not both.'
    if (credit === 0 && debit === 0) return 'Enter a credit or debit amount.'
    if (!v.bank_account_id) return 'Select a bank account (create one under Bank → Accounts first).'
    if (debit > 0 && ['customer_sales', 'investor_funding', 'loan_received', 'capital_contribution'].includes(v.transaction_type)) {
      return 'That transaction type is an inflow — it should be a credit, not a debit.'
    }
    if (v.transaction_type === 'related_business' && !v.related_business_id) {
      return 'Select which related business this transaction belongs to.'
    }
    return null
  },
  dupCheckKeys: ['entry_date', 'bank_account_id', 'credit', 'debit']
}
