export interface Option { value: string; label: string }

export type FieldType =
  | 'date' | 'text' | 'textarea' | 'money' | 'number' | 'percent'
  | 'select' | 'boolean'

export interface FieldDef {
  key: string
  label: string
  type: FieldType
  required?: boolean
  options?: Option[]
  /** dynamic option sources resolved by RegisterPage */
  optionsFrom?: 'expenseCategories' | 'bankAccounts' | 'relatedBusinesses'
  hint?: string
  showIf?: (values: Record<string, any>) => boolean
  defaultValue?: any
  fullWidth?: boolean
}

export interface ListColumn {
  key: string
  label: string
  type?: 'money' | 'date' | 'text' | 'boolean'
  render?: (row: any) => string
}

export interface RegisterConfig {
  table: string
  title: string
  singular: string
  description?: string
  /** Prominent reminder banner, e.g. "Investor funding is NOT revenue." */
  guard?: string
  fields: FieldDef[]
  listColumns: ListColumn[]
  /** money columns totalled in the footer row */
  totalKeys?: string[]
  /** returns an error message, or null when valid */
  validate?: (values: Record<string, any>) => string | null
  /** warn before saving when another row matches on all these keys */
  dupCheckKeys?: string[]
  /** extra dropdown filters over list columns (e.g. bank transaction type) */
  filterFields?: { key: string; label: string; options: Option[] }[]
  exportName: string
}
