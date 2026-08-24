# Kanziy Finance Hub

**Financial & Management Accounts System for Kanziy Home & Interiors Limited**

A mobile-first Progressive Web App (PWA) for monthly bookkeeping, management
accounts, tax working papers and audit preparation — backed entirely by
[Supabase](https://supabase.com) (PostgreSQL, Auth, Storage, Row Level
Security) and deployable to Vercel or Netlify.

> This is **not** an operations/order-management system. Kanziy's separate
> operational system remains the source of customer orders, products and
> deliveries. This system takes summarized financial information and turns it
> into properly classified monthly financial reports.

---

## Core accounting principle

The system keeps these permanently separate — by database design, validation
rules and reporting logic:

| | |
|---|---|
| Sales | ≠ All bank inflows |
| Revenue | ≠ Investor funding |
| Revenue | ≠ Loans |
| Revenue | ≠ Capital contributions |
| Profit | ≠ Cash received |
| Purchases | ≠ Automatically claimable input VAT |

Bank credits are never auto-classified as revenue. VAT is never invented where
a supplier did not document it. Investor funding, loans and capital
contributions live in their own registers and appear only in
financing/liability/equity reporting.

## What's inside

- **Dashboard** — revenue, profitability, financial position and financing,
  by month, year-to-date or custom date range.
- **Registers** — Sales, Other Income, Purchases, Expenses, Investor Funding,
  Loans, Capital Contributions, Fixed Assets, WHT/PAYE, each with Excel
  export, duplicate warnings, void-instead-of-delete and document attachments.
- **Inventory / COGS** — monthly opening/closing values;
  COGS = Opening + Purchases − Closing + Adjustments (zero closing stock is
  fine for Kanziy's buy-to-order model).
- **Bank** — accounts, manual entry or CSV statement import, transaction
  classification and full inflow/outflow reconciliation against the registers.
- **Reports** — auto-generated P&L, Balance Sheet (with balance check), Cash
  Flow, monthly schedules, VAT working papers, CIT working papers.
- **Management Accounts** — one click generates a 14-sheet Excel workbook
  (monthly or any date range from incorporation, 15 December 2025, onward).
- **Audit Schedules** — the A–I audit pack exported to Excel.
- **Audit trail** — every change logged with who/when; posted transactions can
  be voided but never deleted.
- **Roles** — Admin, Accountant/Finance, Viewer (enforced by Supabase RLS).

---

## Setup — everything in the browser (no PowerShell, no terminal)

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) → sign in → **New project**.
2. Pick any project name (e.g. `kanziy-finance-hub`), a strong database
   password, and a region close to Nigeria (e.g. `eu-west-2` / London).

### 2. Create the database

1. In your Supabase project, open **SQL Editor → New query**.
2. Copy the **entire contents** of [`supabase/schema.sql`](supabase/schema.sql)
   from this repository, paste it in, and click **Run**.
3. That's it — all tables, security rules, triggers, the storage bucket for
   supporting documents, Kanziy's company record and the default expense
   categories are created.

### 3. Enable email login

Supabase → **Authentication → Providers** → make sure **Email** is enabled
(it is by default).

### 4. Deploy the app (Vercel or Netlify)

1. Import this GitHub repository in [Vercel](https://vercel.com/new) or
   [Netlify](https://app.netlify.com/start) — both auto-detect the Vite build.
2. Add two environment variables (from Supabase → **Project Settings → API**):

   | Name | Value |
   |------|-------|
   | `VITE_SUPABASE_URL` | your project URL, e.g. `https://xxxx.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | the **anon / public** key |

3. Deploy. Open the site on your phone or computer.

> Only the anon/public key goes in the frontend — it is designed for browser
> use and every request is checked by Row Level Security. **Never** put the
> `service_role` key anywhere in this project.

### 5. First sign-in

1. Open the deployed app → **Create account**.
2. **The first account to sign up automatically becomes the Admin** for
   Kanziy Home & Interiors Limited.
3. Staff sign up themselves afterwards; they start as **Viewer** until the
   Admin changes their role under **Settings → Users** (Admin / Accountant /
   Viewer).

### 6. Install it as an app

- **Android (Chrome):** menu ⋮ → *Add to Home screen / Install app*.
- **iPhone (Safari):** Share → *Add to Home Screen*.
- **Desktop (Chrome/Edge):** install icon in the address bar.

---

## Monthly workflow

1. Enter the month's **sales** totals (daily or monthly) from the operational
   system.
2. Enter **purchases** (with supplier VAT only where documented) and
   **expenses**.
3. Record any **investor funding, loans or capital contributions** in their
   own registers — never as sales.
4. Import or enter **bank transactions**, classify each one, and check
   **Bank → Reconciliation**.
5. Enter the month's **Inventory / COGS** record (closing stock may be zero).
6. Review the **VAT working** for the month (prefill, then review manually).
7. **Reports → Management Accounts → Generate** — download the 14-sheet
   Excel workbook.

Historical reconstruction: all registers accept backdated entries from
**15 December 2025** (incorporation) onward, and the year-to-date generator
covers any date range from that date.

---

## Architecture

```
Browser (PWA: React + Vite + TypeScript)
   │  @supabase/supabase-js (anon key + RLS)
   ▼
Supabase
   ├── PostgreSQL  – all financial tables, constraints, triggers, audit log
   ├── Auth        – email login, password reset
   ├── Storage     – "documents" bucket for supporting documents
   └── RLS         – company membership + role enforcement
```

- No separate backend server. No local database. Excel/CSV are used only for
  import/export — Supabase is the single source of truth.
- Money is stored as `numeric(18,2)`, never floating point.
- Reports are computed in the browser from the registers, so P&L, Balance
  Sheet, Cash Flow and the Excel exports always agree with the underlying
  transactions.

## For developers (optional — not needed to use the system)

```bash
npm install
cp .env.example .env   # fill in your Supabase URL + anon key
npm run dev            # local dev server
npm run build          # production build (output in dist/)
```

Tech: Vite 5, React 18, TypeScript, react-router, @supabase/supabase-js,
SheetJS (`xlsx`) for Excel export, `vite-plugin-pwa` (Workbox) for
installability/offline shell. Supabase API calls are never cached by the
service worker — financial data is always live.
