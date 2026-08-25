-- ============================================================================
-- KANZIY FINANCE HUB — SUPABASE DATABASE SCHEMA
-- Financial & Management Accounts System
-- Kanziy Home & Interiors Limited (incorporated 15 December 2025)
--
-- HOW TO USE (browser only — no terminal required):
--   1. Open your Supabase project in the browser.
--   2. Go to: SQL Editor -> New query.
--   3. Paste this ENTIRE file and click "Run".
--   4. Done. All tables, security rules, triggers and the storage bucket
--      for supporting documents are created.
--
-- The first user who signs up in the app automatically becomes the Admin
-- for Kanziy Home & Interiors Limited. Every later signup becomes a Viewer
-- until an Admin changes their role in Settings -> Users.
--
-- Core accounting principle enforced by this schema:
--   Sales, Other Income, Investor Funding, Loans and Capital Contributions
--   live in SEPARATE tables. Nothing here ever reclassifies financing
--   inflows as revenue, and VAT is never invented where it was not
--   documented.
-- ============================================================================

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. COMPANIES
-- ============================================================================
create table if not exists public.companies (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  incorporation_date    date not null,
  base_currency         text not null default 'NGN',
  fiscal_year_start_month int not null default 1 check (fiscal_year_start_month between 1 and 12),
  vat_registered        boolean not null default false,
  vat_registration_date date,
  tin                   text,
  rc_number             text,
  address               text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- ============================================================================
-- 2. USER PROFILES & COMPANY MEMBERSHIP (ROLES)
-- ============================================================================
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.company_members (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null default 'viewer' check (role in ('admin', 'accountant', 'viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id)
);

-- ============================================================================
-- SECURITY HELPER FUNCTIONS
-- (security definer so RLS policies can check membership without recursion)
-- ============================================================================
create or replace function public.member_role(p_company uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.company_members
  where company_id = p_company and user_id = auth.uid()
  limit 1
$$;

create or replace function public.is_member(p_company uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.company_members
    where company_id = p_company and user_id = auth.uid()
  )
$$;

create or replace function public.can_edit(p_company uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.member_role(p_company) in ('admin', 'accountant'), false)
$$;

create or replace function public.is_admin(p_company uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.member_role(p_company) = 'admin', false)
$$;

-- ============================================================================
-- 3. FINANCIAL PERIODS (month locking for closed periods)
-- ============================================================================
create table if not exists public.financial_periods (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  period_month date not null, -- always the 1st of the month
  status       text not null default 'open' check (status in ('open', 'closed')),
  closed_by    uuid references public.profiles (id) on delete set null,
  closed_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, period_month)
);

-- ============================================================================
-- 4. BANK ACCOUNTS
-- ============================================================================
create table if not exists public.bank_accounts (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete cascade,
  bank_name          text not null,
  account_identifier text not null, -- account number or nickname
  account_name       text not null default '',
  currency           text not null default 'NGN',
  opening_balance    numeric(18, 2) not null default 0,
  opening_date       date,
  is_active          boolean not null default true,
  notes              text,
  created_by         uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ============================================================================
-- 5. SALES REGISTER (daily or monthly summarized furniture sales)
--    NOT an order-management system: no customers, products or delivery.
-- ============================================================================
create table if not exists public.sales_entries (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  entry_date       date not null,
  entry_level      text not null default 'monthly' check (entry_level in ('daily', 'monthly')),
  description      text not null default 'Furniture sales',
  gross_amount     numeric(18, 2) not null default 0 check (gross_amount >= 0),
  refunds          numeric(18, 2) not null default 0 check (refunds >= 0),
  discounts        numeric(18, 2) not null default 0 check (discounts >= 0),
  net_sales        numeric(18, 2) generated always as (gross_amount - refunds - discounts) stored,
  amount_received  numeric(18, 2) not null default 0 check (amount_received >= 0),
  receivable       numeric(18, 2) generated always as (gross_amount - refunds - discounts - amount_received) stored,
  source_reference text, -- reference to the operational system report
  notes            text,
  status           text not null default 'posted' check (status in ('posted', 'void')),
  void_reason      text,
  created_by       uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists sales_entries_company_date_idx on public.sales_entries (company_id, entry_date);

-- ============================================================================
-- 6. OTHER OPERATING INCOME
--    Investor funding, loans and capital contributions must NOT go here —
--    they have their own registers below.
-- ============================================================================
create table if not exists public.other_income (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  entry_date      date not null,
  income_type     text not null,
  description     text not null default '',
  amount          numeric(18, 2) not null default 0 check (amount >= 0),
  amount_received numeric(18, 2) not null default 0 check (amount_received >= 0),
  outstanding     numeric(18, 2) generated always as (amount - amount_received) stored,
  source          text,
  notes           text,
  status          text not null default 'posted' check (status in ('posted', 'void')),
  void_reason     text,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Validation: financing inflows cannot be recorded as income.
  constraint other_income_not_financing check (
    lower(income_type) not in ('investor funding', 'investment', 'loan', 'loans',
                               'capital contribution', 'capital', 'share capital')
  )
);
create index if not exists other_income_company_date_idx on public.other_income (company_id, entry_date);

-- ============================================================================
-- 7. SUPPLIER PURCHASE REGISTER
--    VAT is recorded ONLY when the supplier actually documented it.
--    The database refuses a VAT amount when vat_charged = false.
-- ============================================================================
create table if not exists public.purchases (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id) on delete cascade,
  entry_date          date not null,
  supplier_name       text not null,
  description         text not null default '',
  category            text not null default 'Furniture / Resale goods',
  amount              numeric(18, 2) not null default 0 check (amount >= 0),
  amount_paid         numeric(18, 2) not null default 0 check (amount_paid >= 0),
  outstanding         numeric(18, 2) generated always as (amount - amount_paid) stored,
  payment_date        date,
  payment_method      text,
  invoice_available   boolean not null default false,
  invoice_number      text,
  vat_charged         boolean not null default false,
  vat_amount          numeric(18, 2) not null default 0 check (vat_amount >= 0),
  notes               text,
  status              text not null default 'posted' check (status in ('posted', 'void')),
  void_reason         text,
  created_by          uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by          uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- Validation: never invent input VAT that was not documented.
  constraint purchases_vat_only_when_documented check (vat_charged or vat_amount = 0)
);
create index if not exists purchases_company_date_idx on public.purchases (company_id, entry_date);
create index if not exists purchases_supplier_idx on public.purchases (company_id, supplier_name);

-- ============================================================================
-- 8. EXPENSE CATEGORIES (defaults seeded below; custom ones can be added)
-- ============================================================================
create table if not exists public.expense_categories (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name       text not null,
  is_default boolean not null default false,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name)
);

-- ============================================================================
-- 9. OPERATING EXPENSE REGISTER
-- ============================================================================
create table if not exists public.expenses (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id) on delete cascade,
  entry_date     date not null,
  category       text not null,
  description    text not null default '',
  vendor         text,
  amount         numeric(18, 2) not null default 0 check (amount >= 0),
  vat_documented boolean not null default false,
  vat_amount     numeric(18, 2) not null default 0 check (vat_amount >= 0),
  total_amount   numeric(18, 2) generated always as (amount + vat_amount) stored,
  amount_paid    numeric(18, 2) not null default 0 check (amount_paid >= 0),
  outstanding    numeric(18, 2) generated always as (amount + vat_amount - amount_paid) stored,
  payment_method text,
  notes          text,
  status         text not null default 'posted' check (status in ('posted', 'void')),
  void_reason    text,
  created_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint expenses_vat_only_when_documented check (vat_documented or vat_amount = 0)
);
create index if not exists expenses_company_date_idx on public.expenses (company_id, entry_date);
create index if not exists expenses_category_idx on public.expenses (company_id, category);

-- ============================================================================
-- 10. INVESTOR FUNDING REGISTER — NOT revenue, ever.
-- ============================================================================
create table if not exists public.investor_funding (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id) on delete cascade,
  entry_date          date not null, -- date received
  investor_name       text not null,
  investment_type     text not null default 'Fixed-return investment',
  classification      text not null default 'liability' check (classification in ('liability', 'equity')),
  agreement_reference text,
  maturity_date       date,
  return_arrangement  text, -- profit/return arrangement description
  amount_received     numeric(18, 2) not null default 0 check (amount_received >= 0),
  amount_returned     numeric(18, 2) not null default 0 check (amount_returned >= 0),
  return_paid         numeric(18, 2) not null default 0 check (return_paid >= 0),
  outstanding_balance numeric(18, 2) generated always as (amount_received - amount_returned) stored,
  bank_account_id     uuid references public.bank_accounts (id),
  notes               text,
  status              text not null default 'posted' check (status in ('posted', 'void')),
  void_reason         text,
  created_by          uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by          uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists investor_funding_company_date_idx on public.investor_funding (company_id, entry_date);

-- ============================================================================
-- 11. LOAN REGISTER — proceeds are NOT revenue; repayments split
--     principal (balance sheet) from interest (expense).
-- ============================================================================
create table if not exists public.loans (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  entry_date           date not null, -- date received
  lender               text not null,
  principal_amount     numeric(18, 2) not null default 0 check (principal_amount >= 0),
  interest_rate        numeric(9, 4), -- % per annum (informational)
  interest_amount      numeric(18, 2) not null default 0 check (interest_amount >= 0),
  repayment_date       date,
  principal_repaid     numeric(18, 2) not null default 0 check (principal_repaid >= 0),
  interest_paid        numeric(18, 2) not null default 0 check (interest_paid >= 0),
  outstanding_principal numeric(18, 2) generated always as (principal_amount - principal_repaid) stored,
  outstanding_interest  numeric(18, 2) generated always as (interest_amount - interest_paid) stored,
  agreement_reference  text,
  bank_account_id      uuid references public.bank_accounts (id),
  notes                text,
  status               text not null default 'posted' check (status in ('posted', 'void')),
  void_reason          text,
  created_by           uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by           uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists loans_company_date_idx on public.loans (company_id, entry_date);

-- ============================================================================
-- 12. CAPITAL CONTRIBUTION REGISTER — NOT revenue.
-- ============================================================================
create table if not exists public.capital_contributions (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id) on delete cascade,
  entry_date        date not null,
  contributor       text not null,
  amount            numeric(18, 2) not null default 0 check (amount >= 0),
  contribution_type text not null default 'share_capital'
                    check (contribution_type in ('share_capital', 'additional_capital', 'other')),
  bank_account_id   uuid references public.bank_accounts (id),
  notes             text,
  status            text not null default 'posted' check (status in ('posted', 'void')),
  void_reason       text,
  created_by        uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists capital_contributions_company_date_idx on public.capital_contributions (company_id, entry_date);

-- ============================================================================
-- 13. FIXED ASSET REGISTER (financial record only, feeds Balance Sheet and
--     investing activities in the Cash Flow)
-- ============================================================================
create table if not exists public.fixed_assets (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id) on delete cascade,
  entry_date     date not null, -- purchase date
  description    text not null,
  asset_category text not null default 'Equipment',
  cost           numeric(18, 2) not null default 0 check (cost >= 0),
  amount_paid    numeric(18, 2) not null default 0 check (amount_paid >= 0),
  notes          text,
  status         text not null default 'posted' check (status in ('posted', 'void')),
  void_reason    text,
  created_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists fixed_assets_company_date_idx on public.fixed_assets (company_id, entry_date);

-- ============================================================================
-- 13b. RELATED BUSINESSES / INTERCOMPANY TRANSACTIONS
--      Kanziy and related businesses (e.g. Coodles World) are SEPARATE legal
--      entities. Money passing through Kanziy's bank on a related business's
--      behalf is tracked here so it can be explained in the reconciliation —
--      it is NEVER Kanziy sales, revenue, VAT turnover or profit.
-- ============================================================================
create table if not exists public.related_businesses (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  name            text not null,
  relationship    text not null default 'Related Business',
  status          text not null default 'active' check (status in ('active', 'inactive')),
  -- Signed opening balance: positive = Kanziy owed this business,
  -- negative = this business owed Kanziy.
  opening_balance numeric(18, 2) not null default 0,
  notes           text,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (company_id, name)
);

create table if not exists public.related_business_transactions (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id) on delete cascade,
  related_business_id uuid not null references public.related_businesses (id) on delete restrict,
  entry_date          date not null,
  transaction_type    text not null check (transaction_type in (
                        'sale_received', 'funds_used', 'transfer_in', 'transfer_out',
                        'funding_provided', 'expense_paid_for_them',
                        'expense_paid_by_them', 'reimbursement', 'other')),
  direction           text not null check (direction in ('in', 'out')),
  amount              numeric(18, 2) not null default 0 check (amount >= 0),
  description         text not null default '',
  bank_account_id     uuid references public.bank_accounts (id),
  reference           text,
  notes               text,
  status              text not null default 'posted' check (status in ('posted', 'void')),
  void_reason         text,
  created_by          uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by          uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists rbt_company_date_idx
  on public.related_business_transactions (company_id, entry_date);
create index if not exists rbt_business_date_idx
  on public.related_business_transactions (related_business_id, entry_date);

-- ============================================================================
-- 14. BANK TRANSACTION REGISTER (manual entry or CSV import; used to
--     reconcile total bank inflows against Sales + Other Income +
--     Investor Funding + Loans + Capital Contributions + other inflows)
-- ============================================================================
create table if not exists public.bank_transactions (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references public.companies (id) on delete cascade,
  bank_account_id       uuid not null references public.bank_accounts (id) on delete restrict,
  entry_date            date not null,
  description           text not null default '',
  debit                 numeric(18, 2) not null default 0 check (debit >= 0),
  credit                numeric(18, 2) not null default 0 check (credit >= 0),
  transaction_type      text not null default 'other' check (transaction_type in (
                          'customer_sales', 'other_income', 'supplier_purchase',
                          'operating_expense', 'investor_funding', 'loan_received',
                          'loan_repayment', 'capital_contribution', 'salary',
                          'tax_payment', 'refund', 'internal_transfer',
                          'fixed_asset', 'investor_return', 'related_business', 'other')),
  related_business_id   uuid references public.related_businesses (id) on delete set null,
  linked_table          text,
  linked_id             uuid,
  reconciliation_status text not null default 'unreconciled'
                        check (reconciliation_status in ('unreconciled', 'reconciled', 'query')),
  import_batch          text,
  notes                 text,
  status                text not null default 'posted' check (status in ('posted', 'void')),
  void_reason           text,
  created_by            uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by            uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint bank_txn_one_side check (debit = 0 or credit = 0),
  constraint bank_txn_has_amount check (debit > 0 or credit > 0)
);
create index if not exists bank_transactions_company_date_idx on public.bank_transactions (company_id, entry_date);
create index if not exists bank_transactions_account_idx on public.bank_transactions (bank_account_id, entry_date);
-- Duplicate detection support (client warns; a hard unique constraint would
-- block genuinely repeated same-day same-amount transactions).
create index if not exists bank_transactions_dup_idx
  on public.bank_transactions (bank_account_id, entry_date, debit, credit);

-- ============================================================================
-- 15. INVENTORY / COGS (accounting only — not warehouse management)
--     COGS = Opening Inventory + Purchases - Closing Inventory + Adjustments
--     purchases_override lets you replace the automatic purchases total for
--     the month; leave it empty to use the Purchase Register total.
--     Closing inventory may legitimately be low/zero because Kanziy buys
--     against confirmed customer orders.
-- ============================================================================
create table if not exists public.inventory_periods (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies (id) on delete cascade,
  period_month       date not null, -- 1st of month
  opening_inventory  numeric(18, 2) not null default 0 check (opening_inventory >= 0),
  purchases_override numeric(18, 2) check (purchases_override >= 0),
  closing_inventory  numeric(18, 2) not null default 0 check (closing_inventory >= 0),
  adjustments        numeric(18, 2) not null default 0, -- +/- write-offs etc.
  notes              text,
  created_by         uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (company_id, period_month)
);

-- ============================================================================
-- 16. TAX WORKING PAPERS
--     The system NEVER auto-determines tax liability. These are manual
--     working papers; the app can PREFILL figures from the registers, but
--     only when the user explicitly clicks "prefill", and every figure
--     stays editable for manual review under Nigerian tax rules.
-- ============================================================================
create table if not exists public.vat_workings (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  period_month         date not null, -- 1st of month
  taxable_sales        numeric(18, 2) not null default 0 check (taxable_sales >= 0),
  exempt_sales         numeric(18, 2) not null default 0 check (exempt_sales >= 0),
  output_vat           numeric(18, 2) not null default 0 check (output_vat >= 0),
  input_vat_documented numeric(18, 2) not null default 0 check (input_vat_documented >= 0),
  vat_payable          numeric(18, 2) generated always as (output_vat - input_vat_documented) stored,
  vat_remitted         numeric(18, 2) not null default 0 check (vat_remitted >= 0),
  remittance_date      date,
  relevant_turnover    numeric(18, 2) not null default 0 check (relevant_turnover >= 0),
  filing_status        text not null default 'draft' check (filing_status in ('draft', 'reviewed', 'filed')),
  notes                text,
  created_by           uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by           uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (company_id, period_month)
);

create table if not exists public.cit_workings (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references public.companies (id) on delete cascade,
  fiscal_year           int not null,
  period_start          date,
  period_end            date,
  accounting_profit     numeric(18, 2) not null default 0, -- may be negative (loss)
  disallowed_expenses   numeric(18, 2) not null default 0,
  exempt_income         numeric(18, 2) not null default 0,
  capital_allowances    numeric(18, 2) not null default 0,
  other_adjustments     numeric(18, 2) not null default 0,
  taxable_profit        numeric(18, 2) generated always as
    (accounting_profit + disallowed_expenses - exempt_income - capital_allowances + other_adjustments) stored,
  cit_rate_applied      numeric(9, 4), -- entered manually after review of applicable rules
  cit_amount            numeric(18, 2) not null default 0 check (cit_amount >= 0),
  cit_paid              numeric(18, 2) not null default 0 check (cit_paid >= 0),
  filing_status         text not null default 'draft' check (filing_status in ('draft', 'reviewed', 'filed')),
  notes                 text,
  created_by            uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by            uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (company_id, fiscal_year)
);

-- WHT / PAYE / other tax obligations
create table if not exists public.tax_entries (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  entry_date      date not null,
  tax_type        text not null check (tax_type in ('WHT', 'PAYE', 'CIT', 'VAT', 'Other')),
  description     text not null default '',
  amount_due      numeric(18, 2) not null default 0 check (amount_due >= 0),
  amount_remitted numeric(18, 2) not null default 0 check (amount_remitted >= 0),
  outstanding     numeric(18, 2) generated always as (amount_due - amount_remitted) stored,
  remittance_date date,
  reference       text,
  notes           text,
  status          text not null default 'posted' check (status in ('posted', 'void')),
  void_reason     text,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists tax_entries_company_date_idx on public.tax_entries (company_id, entry_date);

-- ============================================================================
-- 17. SUPPORTING DOCUMENTS (metadata; the file itself lives in
--     Supabase Storage bucket "documents")
-- ============================================================================
create table if not exists public.supporting_documents (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  linked_table text not null,
  linked_id    uuid not null,
  file_path    text not null, -- path inside the "documents" bucket
  file_name    text not null,
  content_type text,
  file_size    bigint,
  uploaded_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists supporting_documents_link_idx
  on public.supporting_documents (company_id, linked_table, linked_id);

-- ============================================================================
-- 18. AUDIT LOG (immutable history of material changes)
-- ============================================================================
create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid,
  table_name text not null,
  record_id  uuid,
  action     text not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  old_data   jsonb,
  new_data   jsonb
);
create index if not exists audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index if not exists audit_logs_company_idx on public.audit_logs (company_id, changed_at);

-- ============================================================================
-- SHARED TRIGGERS
-- ============================================================================

-- Keep updated_at / updated_by current on every change.
create or replace function public.set_updated_fields()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.updated_at := now();
  if to_jsonb(new) ? 'updated_by' then
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;

-- Write every insert/update/delete on financial tables to the audit log.
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_company uuid;
  v_id uuid;
begin
  if tg_op = 'DELETE' then
    v_company := old.company_id; v_id := old.id;
  else
    v_company := new.company_id; v_id := new.id;
  end if;
  insert into public.audit_logs (company_id, table_name, record_id, action, changed_by, old_data, new_data)
  values (
    v_company, tg_table_name, v_id, tg_op, auth.uid(),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Posted financial transactions can never be hard-deleted — use Void instead.
create or replace function public.prevent_posted_delete()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.status = 'posted' then
    raise exception 'Posted financial records cannot be deleted. Set status to void instead.';
  end if;
  return old;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'sales_entries', 'other_income', 'purchases', 'expenses',
    'investor_funding', 'loans', 'capital_contributions', 'fixed_assets',
    'bank_transactions', 'inventory_periods', 'vat_workings', 'cit_workings',
    'tax_entries', 'bank_accounts', 'related_businesses',
    'related_business_transactions'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_fields()',
      t || '_updated', t);

    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()',
      t || '_audit', t);
  end loop;

  foreach t in array array[
    'sales_entries', 'other_income', 'purchases', 'expenses',
    'investor_funding', 'loans', 'capital_contributions', 'fixed_assets',
    'bank_transactions', 'tax_entries', 'related_business_transactions'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format(
      'create trigger %I before delete on public.%I for each row execute function public.prevent_posted_delete()',
      t || '_no_delete', t);
  end loop;
end $$;

-- ============================================================================
-- NEW USER BOOTSTRAP
-- First signup becomes Admin of the seeded company; later signups are Viewers.
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  seed_company uuid;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;

  select id into seed_company from public.companies order by created_at asc limit 1;
  if seed_company is not null then
    if not exists (select 1 from public.company_members where company_id = seed_company) then
      insert into public.company_members (company_id, user_id, role)
      values (seed_company, new.id, 'admin');
    else
      insert into public.company_members (company_id, user_id, role)
      values (seed_company, new.id, 'viewer');
    end if;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
alter table public.companies             enable row level security;
alter table public.profiles              enable row level security;
alter table public.company_members       enable row level security;
alter table public.financial_periods     enable row level security;
alter table public.bank_accounts         enable row level security;
alter table public.sales_entries         enable row level security;
alter table public.other_income          enable row level security;
alter table public.purchases             enable row level security;
alter table public.expense_categories    enable row level security;
alter table public.expenses              enable row level security;
alter table public.investor_funding      enable row level security;
alter table public.loans                 enable row level security;
alter table public.capital_contributions enable row level security;
alter table public.fixed_assets          enable row level security;
alter table public.bank_transactions     enable row level security;
alter table public.inventory_periods     enable row level security;
alter table public.vat_workings          enable row level security;
alter table public.cit_workings          enable row level security;
alter table public.tax_entries           enable row level security;
alter table public.supporting_documents  enable row level security;
alter table public.related_businesses    enable row level security;
alter table public.related_business_transactions enable row level security;
alter table public.audit_logs            enable row level security;

-- companies
drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies
  for select using (public.is_member(id));
drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies
  for update using (public.is_admin(id)) with check (public.is_admin(id));

-- profiles: users see their own profile plus co-members of their companies
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1 from public.company_members m1
      join public.company_members m2 on m1.company_id = m2.company_id
      where m1.user_id = auth.uid() and m2.user_id = public.profiles.id
    )
  );
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- company_members: members can see the member list; only admins manage it
drop policy if exists company_members_select on public.company_members;
create policy company_members_select on public.company_members
  for select using (public.is_member(company_id));
drop policy if exists company_members_insert on public.company_members;
create policy company_members_insert on public.company_members
  for insert with check (public.is_admin(company_id));
drop policy if exists company_members_update on public.company_members;
create policy company_members_update on public.company_members
  for update using (public.is_admin(company_id)) with check (public.is_admin(company_id));
drop policy if exists company_members_delete on public.company_members;
create policy company_members_delete on public.company_members
  for delete using (public.is_admin(company_id) and user_id <> auth.uid());

-- Standard policy set for financial tables:
--   read  = any member (admin / accountant / viewer)
--   write = admin / accountant only
--   delete = blocked for posted records by trigger; void records deletable
--            by admin/accountant (bank_accounts/categories: admin only below)
do $$
declare
  t text;
begin
  foreach t in array array[
    'financial_periods', 'bank_accounts', 'sales_entries', 'other_income',
    'purchases', 'expense_categories', 'expenses', 'investor_funding',
    'loans', 'capital_contributions', 'fixed_assets', 'bank_transactions',
    'inventory_periods', 'vat_workings', 'cit_workings', 'tax_entries',
    'supporting_documents', 'related_businesses', 'related_business_transactions'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select using (public.is_member(company_id))',
      t || '_select', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format(
      'create policy %I on public.%I for insert with check (public.can_edit(company_id))',
      t || '_insert', t);

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      'create policy %I on public.%I for update using (public.can_edit(company_id)) with check (public.can_edit(company_id))',
      t || '_update', t);

    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for delete using (public.can_edit(company_id))',
      t || '_delete', t);
  end loop;
end $$;

-- audit_logs: members can read their company's history; nobody can edit it.
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select using (company_id is not null and public.is_member(company_id));
-- (no insert/update/delete policies — rows are written only by the
--  security-definer trigger, and history can never be modified via the API)

-- ============================================================================
-- SUPABASE STORAGE — supporting documents bucket
-- Files are stored under <company_id>/<record_table>/<record_id>/<filename>
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

drop policy if exists documents_read on storage.objects;
create policy documents_read on storage.objects
  for select using (
    bucket_id = 'documents'
    and public.is_member((split_part(name, '/', 1))::uuid)
  );
drop policy if exists documents_insert on storage.objects;
create policy documents_insert on storage.objects
  for insert with check (
    bucket_id = 'documents'
    and public.can_edit((split_part(name, '/', 1))::uuid)
  );
drop policy if exists documents_update on storage.objects;
create policy documents_update on storage.objects
  for update using (
    bucket_id = 'documents'
    and public.can_edit((split_part(name, '/', 1))::uuid)
  );
drop policy if exists documents_delete on storage.objects;
create policy documents_delete on storage.objects
  for delete using (
    bucket_id = 'documents'
    and public.can_edit((split_part(name, '/', 1))::uuid)
  );

-- ============================================================================
-- SEED DATA — Kanziy Home & Interiors Limited
-- ============================================================================
insert into public.companies (id, name, incorporation_date, base_currency)
values (
  'a1b2c3d4-0000-4000-8000-000000000001',
  'Kanziy Home & Interiors Limited',
  '2025-12-15',
  'NGN'
)
on conflict (id) do nothing;

insert into public.related_businesses (company_id, name, relationship, status)
values ('a1b2c3d4-0000-4000-8000-000000000001', 'Coodles World', 'Related Business', 'active')
on conflict (company_id, name) do nothing;

insert into public.expense_categories (company_id, name, is_default)
select 'a1b2c3d4-0000-4000-8000-000000000001', c.name, true
from (values
  ('Salaries & Wages'), ('Advertising & Marketing'), ('Logistics & Delivery'),
  ('Rent'), ('Utilities'), ('Electricity'), ('Internet & Telephone'),
  ('Fuel'), ('Packaging'), ('Repairs & Maintenance'), ('Bank Charges'),
  ('Professional Fees'), ('Accounting Fees'), ('Legal Fees'),
  ('Software & Subscriptions'), ('Insurance'), ('Office Expenses'),
  ('Other Operating Expenses')
) as c(name)
on conflict (company_id, name) do nothing;

-- ============================================================================
-- DONE. Next steps (all in the browser):
--   1. Authentication -> Providers: make sure Email is enabled.
--   2. Sign up in the Kanziy Finance Hub app — the first account becomes
--      the Admin automatically.
--   3. Add other staff; change their roles in the app under
--      Settings -> Users (Admin / Accountant / Viewer).
-- ============================================================================
