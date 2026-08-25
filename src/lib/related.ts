import { num, round2 } from './format'

/**
 * Related Businesses / Intercompany logic.
 *
 * Kanziy and its related businesses (first: Coodles World) are SEPARATE legal
 * entities. Money passing through Kanziy's bank on a related business's
 * behalf is tracked here so every bank line can be explained — it is NEVER
 * Kanziy sales, revenue, VAT turnover or profit. Nothing in this module is
 * read by the P&L or VAT engines.
 *
 * Balance convention (per related business):
 *   balance = opening balance + money in − money out
 *   positive  → "Kanziy owes <business>"   (Kanziy holds/received their value)
 *   negative  → "<business> owes Kanziy"   (Kanziy gave/spent value for them)
 */

export interface RbTypeMeta {
  value: string
  label: string
  /** 'in' | 'out' | null (null = user chooses) */
  fixedDirection: 'in' | 'out' | null
  /** true when the type involves NO movement on Kanziy's own bank */
  noBankMovement: boolean
  /** true = memo record only, excluded from the intercompany balance */
  memoOnly: boolean
  hint?: string
}

export const RB_TYPES: RbTypeMeta[] = [
  {
    value: 'sale_received', label: 'Their sale received in Kanziy account',
    fixedDirection: 'in', noBankMovement: false, memoOnly: false,
    hint: 'A related business customer paid into Kanziy’s bank. NOT Kanziy revenue.'
  },
  {
    value: 'funds_used', label: 'Their funds used by Kanziy',
    fixedDirection: 'in', noBankMovement: true, memoOnly: true,
    hint: 'Memo only — the obligation was already created when their money was received, so this does not change the balance again.'
  },
  {
    value: 'transfer_in', label: 'Transfer received from them',
    fixedDirection: 'in', noBankMovement: false, memoOnly: false,
    hint: 'They sent money to Kanziy (e.g. to support cash flow). NOT revenue.'
  },
  {
    value: 'transfer_out', label: 'Kanziy transfer to them',
    fixedDirection: 'out', noBankMovement: false, memoOnly: false
  },
  {
    value: 'funding_provided', label: 'Kanziy funding provided to them',
    fixedDirection: 'out', noBankMovement: false, memoOnly: false
  },
  {
    value: 'expense_paid_for_them', label: 'Kanziy paid expense on their behalf',
    fixedDirection: 'out', noBankMovement: false, memoOnly: false,
    hint: 'NOT a Kanziy expense — it becomes money they owe Kanziy.'
  },
  {
    value: 'expense_paid_by_them', label: 'They paid expense on behalf of Kanziy',
    fixedDirection: 'in', noBankMovement: true, memoOnly: false,
    hint: 'No movement on Kanziy’s bank — increases what Kanziy owes them.'
  },
  {
    value: 'reimbursement', label: 'Reimbursement',
    fixedDirection: null, noBankMovement: false, memoOnly: false,
    hint: 'Money In = they reimbursed Kanziy; Money Out = Kanziy reimbursed them.'
  },
  {
    value: 'other', label: 'Other related business transaction',
    fixedDirection: null, noBankMovement: false, memoOnly: false
  }
]

export const rbTypeMeta = (value: string): RbTypeMeta =>
  RB_TYPES.find(t => t.value === value) ?? RB_TYPES[RB_TYPES.length - 1]

export const rbTypeLabel = (value: string) => rbTypeMeta(value).label

/** Signed balance effect of one transaction (0 for memo-only records). */
export function rbSignedAmount(txn: any): number {
  const meta = rbTypeMeta(txn.transaction_type)
  if (meta.memoOnly) return 0
  return txn.direction === 'in' ? num(txn.amount) : -num(txn.amount)
}

/** Does this transaction move Kanziy's own bank? (used by cash flow / recon) */
export function rbMovesBank(txn: any): boolean {
  return !rbTypeMeta(txn.transaction_type).noBankMovement
}

export interface RbBalance {
  id: string
  name: string
  relationship: string
  status: string
  openingBalance: number
  totalIn: number
  totalOut: number
  netMovement: number
  balance: number
  statusText: string
  lastDate: string | null
  txnCount: number
}

/** Balance and totals per related business, from posted transactions up to `end`. */
export function computeRbBalances(
  businesses: any[],
  transactions: any[],
  end?: string
): RbBalance[] {
  return businesses.map(b => {
    const txns = transactions.filter(t =>
      t.related_business_id === b.id &&
      t.status !== 'void' &&
      (!end || t.entry_date <= end)
    )
    const totalIn = round2(txns.filter(t => t.direction === 'in' && !rbTypeMeta(t.transaction_type).memoOnly)
      .reduce((s, t) => s + num(t.amount), 0))
    const totalOut = round2(txns.filter(t => t.direction === 'out' && !rbTypeMeta(t.transaction_type).memoOnly)
      .reduce((s, t) => s + num(t.amount), 0))
    const netMovement = round2(totalIn - totalOut)
    const balance = round2(num(b.opening_balance) + netMovement)
    const statusText =
      Math.abs(balance) < 0.01 ? 'Settled'
        : balance > 0 ? `Kanziy owes ${b.name}` : `${b.name} owes Kanziy`
    const dates = txns.map(t => t.entry_date).sort()
    return {
      id: b.id, name: b.name, relationship: b.relationship, status: b.status,
      openingBalance: num(b.opening_balance),
      totalIn, totalOut, netMovement, balance, statusText,
      lastDate: dates.length ? dates[dates.length - 1] : null,
      txnCount: txns.length
    }
  })
}
