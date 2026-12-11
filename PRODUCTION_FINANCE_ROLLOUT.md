# BAŞBAR ERP — Production finance core rollout (2026-12-10)

## What was actually deployed

The existing **production Supabase** project had company, rental and property
tables but **zero** `finance_*` tables and no
`public.get_finance_cash_accounts(uuid,text)` RPC. The Next.js "Banka ve
Kasa bilgileri yüklenemedi" message was therefore a missing-database-module
failure, not a Codespaces build error.

An isolated fixture database confirmed the existing finance SQL tests for
cash accounts, account plan, journals and invoice payments. A **BEGIN /
ROLLBACK dry-run of the complete migration bundle on production** also
succeeded before applying the migration. The following repository migration
contents were then applied to production **once**, as a single atomic
Supabase migration:

- `20261209152106_add_finance_journal.sql`
- `20261209152252_disambiguate_finance_journal_retry.sql`
- `20261209152500_add_finance_trial_balance.sql`
- `20261209152828_add_finance_journal_reversals.sql`
- `20261209153131_add_finance_account_plan.sql`
- `20261209153235_prevent_posting_to_inactive_finance_accounts.sql`
- `20261209153538_add_finance_income_report.sql`
- `20261209153857_add_finance_cash_accounts.sql`
- `20261209194757_add_finance_counterparties.sql`
- `20261209195802_add_finance_invoice_tracking.sql`

**Production Supabase migration history**:
`20261210145730_basbar_finance_core_initial_20261210`.

The trigger function `public.rls_auto_enable()` was callable directly by
anonymous users before the rollout. Its EXECUTE privilege was revoked from
PUBLIC, anon and authenticated via production migration
`20261210145843_restrict_rls_auto_enable_function_20261210`. This matches
the existing repository restriction SQL.

## Verified outcome

- `public.finance_journal_entries`, `finance_accounts`,
  `finance_counterparties`, `finance_invoices` and
  `finance_invoice_allocations` exist with **RLS enabled**.
- Core finance RPCs exist and can be executed by authorized signed-in users;
  the checked RPCs were **not executable by anon**.
- Real financial data was **not imported, migrated, fabricated or altered**.
  Production finance chart, journal and invoice tables were empty immediately
  after deployment (0 rows each).
- Existing company (2), membership (2), lease (1), and audit log (49)
  counts remained unchanged across the schema rollout.
- After deployment, the unmodified repository's
  `supabase/tests/finance_cash_accounts.sql` and
  `supabase/tests/finance_invoices.sql` ran on production using temporary
  synthetic company/users/transactions inside **BEGIN / ROLLBACK**. Both
  passed and left no fixture records.

**Caution:** A zero finance journal balance means *no transactions have
been posted in this module*. It does NOT prove the bank has a zero actual
balance or that the company has no invoices/liabilities. No bank login,
bank feed, IBAN, actual cash holding or opening balance has been verified.

## Which features remain gated

The later construction project, bank statement import and two-person cheque
match schemas in:

- `20261210151817_add_construction_project_cost_ledger.sql`
- `20261210151821_add_bank_statement_import_ledger.sql`
- `20261210151825_add_cheque_match_review_queue.sql`

have **not** been applied to production. The UI should explicitly show
these features as unavailable and continue to offer a clearly labeled
synthetic demo. Never interpret an unverified CSV bank statement as cheque
clearance; the reviewer queue never posts to finance.

## First-run cash account setup

`FinanceCashFirstRun` offers a **user-confirmed**, company-scoped,
audited action to create the empty Turkish chart control accounts
`100 Kasa` (cash) and `102 Bankalar` (bank). It checks write permission
and existing account definitions, refuses inactive/conflicting codes,
and handles partial retries safely. It never sets an opening balance,
creates a real bank account or changes the other company's chart.
**No account master rows were created by this rollout.**

## Important migration-history caution

The live project already had a pre-existing baseline schema with no
corresponding migration-history entries. The finance bundle was applied
under **one production migration version**, not the ten individual
repository file versions. Do **not** run `supabase db push`, automatic
schema replay or migration-history repair against production without
first reconciling the history with this record and reviewing a real
backup/restoration plan. Existing rental data must remain untouched.
New changes should be developed and tested on the isolated
`basbar-erp-test` project before approval.

## Remaining security and operational work

Supabase security advisors also reported that breached-password
protection is disabled (Auth setting), and existing RLS-guarded
SECURITY DEFINER RPCs are exposed to signed-in users. The verified
`rls_auto_enable()` anonymous execution finding was fixed, but the
other warnings require a dedicated security review. Production has
not been claimed as accounting-audited or bank-reconciled.
