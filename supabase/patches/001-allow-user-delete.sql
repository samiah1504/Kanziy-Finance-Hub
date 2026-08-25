-- ============================================================================
-- PATCH 001 — Allow deleting users from Supabase Authentication -> Users
--
-- Only needed for databases created from schema.sql BEFORE 25 Aug 2026.
-- (Fresh installs of the current schema.sql already include this behaviour.)
--
-- Problem: financial records store who created them (created_by). The
-- original foreign keys blocked deleting any user who had created records,
-- so the dashboard's "Delete user" failed silently.
--
-- Fix: when a user is deleted, keep every financial record and the full
-- audit history, but blank the created_by/uploaded_by/closed_by link
-- (ON DELETE SET NULL). The audit_logs table still holds the original
-- user id for every change, so history attribution is preserved.
--
-- HOW TO USE: Supabase -> SQL Editor -> New query -> paste this file -> Run.
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'bank_accounts', 'sales_entries', 'other_income', 'purchases', 'expenses',
    'investor_funding', 'loans', 'capital_contributions', 'fixed_assets',
    'bank_transactions', 'inventory_periods', 'vat_workings', 'cit_workings',
    'tax_entries'
  ]
  loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_created_by_fkey');
    execute format(
      'alter table public.%I add constraint %I foreign key (created_by) references public.profiles (id) on delete set null',
      t, t || '_created_by_fkey');
  end loop;
end $$;

alter table public.supporting_documents
  drop constraint if exists supporting_documents_uploaded_by_fkey;
alter table public.supporting_documents
  add constraint supporting_documents_uploaded_by_fkey
  foreign key (uploaded_by) references public.profiles (id) on delete set null;

alter table public.financial_periods
  drop constraint if exists financial_periods_closed_by_fkey;
alter table public.financial_periods
  add constraint financial_periods_closed_by_fkey
  foreign key (closed_by) references public.profiles (id) on delete set null;

-- Done. Deleting a user from Authentication -> Users now works even when
-- they have created financial records; the records themselves are kept.
