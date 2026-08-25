-- ============================================================================
-- PATCH 002 — RELATED BUSINESSES / INTERCOMPANY TRANSACTIONS
--
-- Adds the Related Businesses module (first related business: Coodles World).
-- Money moving between Kanziy and a related business — or passing through
-- Kanziy's bank on a related business's behalf — is tracked here so it can
-- be explained in the bank reconciliation WITHOUT ever becoming Kanziy
-- sales, revenue, VAT turnover or profit.
--
-- HOW TO USE: Supabase -> SQL Editor -> New query -> paste this file -> Run.
-- (Fresh installs of the current schema.sql already include all of this.)
-- ============================================================================

-- 1. Related businesses register --------------------------------------------
create table if not exists public.related_businesses (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  name            text not null,
  relationship    text not null default 'Related Business',
  status          text not null default 'active' check (status in ('active', 'inactive')),
  -- Signed opening balance at the start of record-keeping:
  --   positive = Kanziy owed this business, negative = this business owed Kanziy.
  opening_balance numeric(18, 2) not null default 0,
  notes           text,
  created_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (company_id, name)
);

-- 2. Intercompany transactions ----------------------------------------------
create table if not exists public.related_business_transactions (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id) on delete cascade,
  related_business_id uuid not null references public.related_businesses (id) on delete restrict,
  entry_date          date not null,
  transaction_type    text not null check (transaction_type in (
                        'sale_received',        -- their customer paid into Kanziy's account
                        'funds_used',           -- their funds used by Kanziy (memo — no balance change)
                        'transfer_in',          -- they transferred money to Kanziy
                        'transfer_out',         -- Kanziy transferred money to them
                        'funding_provided',     -- Kanziy funding provided to them
                        'expense_paid_for_them',-- Kanziy paid an expense on their behalf
                        'expense_paid_by_them', -- they paid an expense on Kanziy's behalf
                        'reimbursement',        -- either direction
                        'other')),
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

-- 3. Bank transactions: allow "related_business" classification -------------
alter table public.bank_transactions
  drop constraint if exists bank_transactions_transaction_type_check;
alter table public.bank_transactions
  add constraint bank_transactions_transaction_type_check check (transaction_type in (
    'customer_sales', 'other_income', 'supplier_purchase', 'operating_expense',
    'investor_funding', 'loan_received', 'loan_repayment', 'capital_contribution',
    'salary', 'tax_payment', 'refund', 'internal_transfer', 'fixed_asset',
    'investor_return', 'related_business', 'other'));
alter table public.bank_transactions
  add column if not exists related_business_id uuid
  references public.related_businesses (id) on delete set null;

-- 4. Standard triggers (updated_at/updated_by, audit log, no hard delete) ----
drop trigger if exists related_businesses_updated on public.related_businesses;
create trigger related_businesses_updated
  before update on public.related_businesses
  for each row execute function public.set_updated_fields();
drop trigger if exists related_businesses_audit on public.related_businesses;
create trigger related_businesses_audit
  after insert or update or delete on public.related_businesses
  for each row execute function public.audit_row_change();

drop trigger if exists related_business_transactions_updated on public.related_business_transactions;
create trigger related_business_transactions_updated
  before update on public.related_business_transactions
  for each row execute function public.set_updated_fields();
drop trigger if exists related_business_transactions_audit on public.related_business_transactions;
create trigger related_business_transactions_audit
  after insert or update or delete on public.related_business_transactions
  for each row execute function public.audit_row_change();
drop trigger if exists related_business_transactions_no_delete on public.related_business_transactions;
create trigger related_business_transactions_no_delete
  before delete on public.related_business_transactions
  for each row execute function public.prevent_posted_delete();

-- 5. Row Level Security (same pattern as every other financial table) --------
alter table public.related_businesses enable row level security;
alter table public.related_business_transactions enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['related_businesses', 'related_business_transactions']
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

-- 6. Seed the first related business ----------------------------------------
insert into public.related_businesses (company_id, name, relationship, status)
values ('a1b2c3d4-0000-4000-8000-000000000001', 'Coodles World', 'Related Business', 'active')
on conflict (company_id, name) do nothing;

-- 7. Refresh the API cache so the app sees the new tables immediately --------
notify pgrst, 'reload schema';

-- Done. In the app: Transactions -> Related Businesses.
