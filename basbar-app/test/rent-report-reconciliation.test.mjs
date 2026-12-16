import test from "node:test";
import assert from "node:assert/strict";
import { assertRentReportReconciliation } from "../src/lib/rent-report-reconciliation.ts";

const company = "company-a";
const today = "2026-12-11";

function fixture() {
  const summary = {
    company_id: company, report_date: today,
    month_start: "2026-12-01", month_end: "2026-12-31",
    properties: { total: 1, rented: 1, vacant: 0 },
    contracts: { ending_30_days: 0 },
    financials: ["TRY", "USD", "EUR"].map((currency) => ({
      currency, month_gross_accrual: 120, month_collections: 20,
      total_receivable: currency === "TRY" ? 100 : 0,
      overdue_receivable: currency === "TRY" ? 100 : 0,
    })),
  };
  const aging = [{
    currency: "TRY", open_accrual_count: 1, total_receivable: 100,
    not_due: 0, overdue_1_30: 100, overdue_31_60: 0,
    overdue_61_90: 0, overdue_over_90: 0, total_overdue: 100,
  }];
  const receivables = [{
    accrual_id: "a1", currency: "TRY", due_date: "2026-12-10",
    overdue_days: 1, is_overdue: true, remaining_amount: 100,
  }];
  const risks = [{
    tenant_id: "t1", tenant_name: "Example tenant", currency: "TRY",
    overdue_receivable: 100, max_overdue_days: 1,
  }];
  return { summary, aging, receivables, risks };
}

const verify = (s) => assertRentReportReconciliation(
  s.summary, s.aging, s.receivables, s.risks, company, today,
);

test("Dört ayrı kiracı/alacak/vade/özet JSONB kaynağı aynı kurla mutabık", () => {
  const f = fixture();
  assert.doesNotThrow(() => verify(f));
  const noDebt = fixture();
  noDebt.summary.financials[0].total_receivable = 0;
  noDebt.summary.financials[0].overdue_receivable = 0;
  noDebt.aging = [];
  noDebt.receivables = [];
  noDebt.risks = [];
  assert.doesNotThrow(() => verify(noDebt));
});

test("Şirketler arası sızıntı ve farklı rapor tarihi toplamı durdurur", () => {
  const f = fixture();
  assert.throws(() => assertRentReportReconciliation(
    f.summary, f.aging, f.receivables, f.risks, "company-b", today,
  ), /şirketi/);
  f.summary.report_date = "2026-12-01";
  assert.throws(() => verify(f), /tarihi/);
});

test("Eksik tahakkuk, eksik risk ve tutarsız vade toplama izin verilmez", () => {
  const missing = fixture();
  missing.receivables = [];
  assert.throws(() => verify(missing), /uyușmuyor|uyuşmuyor/);
  const noRisk = fixture();
  noRisk.risks = [];
  assert.throws(() => verify(noRisk), /uyuşmuyor/);
  const wrongBucket = fixture();
  wrongBucket.aging[0].overdue_1_30 = 99;
  assert.throws(() => verify(wrongBucket), /uyuşmuyor/);
  const wrongCount = fixture();
  wrongCount.aging[0].open_accrual_count = 2;
  assert.throws(() => verify(wrongCount), /sayısı/);
});

test("Tekrarlanan ID, bozuk para, yanlış gecikme ve aynı para birimi riski engellenir", () => {
  const duplicate = fixture();
  duplicate.receivables.push({ ...duplicate.receivables[0] });
  assert.throws(() => verify(duplicate), /mükerrer/);

  const invalidCurrency = fixture();
  invalidCurrency.receivables[0].currency = "ABC";
  assert.throws(() => verify(invalidCurrency), /para birimi/);

  const fractional = fixture();
  fractional.receivables[0].remaining_amount = 100.001;
  assert.throws(() => verify(fractional), /hassasiyeti/);

  const wrongOverdue = fixture();
  wrongOverdue.receivables[0].is_overdue = false;
  assert.throws(() => verify(wrongOverdue), /tahakkuk\/vade/);

  const duplicates = fixture();
  duplicates.aging.push({ ...duplicates.aging[0] });
  assert.throws(() => verify(duplicates), /Mükerrer/);
});
