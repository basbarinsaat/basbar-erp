import assert from "node:assert/strict";
import test from "node:test";
import {
  budgetMonthEnd,
  normalizeBudgetAmount,
  validateFinanceMonthBudget,
} from "../src/lib/finance-monthly-budget.ts";

const scope = { companyId: "company-a", currency: "TRY", month: "2024-02-01" };
const booked = {
  entry_count: 2, revenue: "1000.05", expense: "123.45", result: "876.60", unclassified: [], rows: [
    { code: "600", name: "Gelir", kind: "revenue", amount: "1000.05" },
    { code: "770", name: "Gider", kind: "expense", amount: "123.45" },
  ],
};
const plan = { planned_revenue: "1100.02", planned_expense: "120.01", source_reference: "PLAN-2024-02",
  updated_at: "2024-01-30T16:00:00+00:00", revision: 2 };
const report = (changes = {}) => ({
  company_id: scope.companyId, currency: scope.currency, month: scope.month, can_edit: true,
  report_date: "2024-03-01", plan, actual: booked, actual_through: "2024-02-29", ...changes,
});

test("Bütçe ayı yıl sınırını ve artık yılı korur", () => {
  assert.equal(budgetMonthEnd("2024-02-01"), "2024-02-29");
  assert.equal(budgetMonthEnd("2025-02-01"), "2025-02-28");
  assert.equal(budgetMonthEnd("2026-12-01"), "2026-12-31");
  assert.throws(() => budgetMonthEnd("2026-02-02"));
  assert.throws(() => budgetMonthEnd("0000-01-01"));
});

test("Türkçe bütçe girişi açık sıfırı ve en büyük geçerli kuruşu ayırır", () => {
  assert.equal(normalizeBudgetAmount("0"), "0.00");
  assert.equal(normalizeBudgetAmount("9.999.999.999.999.999,99"), "9999999999999999.99");
  for (const value of ["", "-1,00", "10,001", "10000000000000000", "1e2"]) {
    assert.equal(normalizeBudgetAmount(value), null);
  }
});

test("Tamamlanan ayın gelir, gider ve net farkı doğrulanmış kuruşlardan hesaplanır", () => {
  const result = validateFinanceMonthBudget(report(), scope);
  assert.deepEqual(result.variance, { revenue: -9997n, expense: 344n, result: -10341n });
  assert.equal(result.status, "complete");
  assert.equal(result.plan.sourceReference, "PLAN-2024-02");
  assert.equal(result.plan.revision, 2);
  assert.equal(validateFinanceMonthBudget(report({ plan: null }), scope).variance, null);
});

test("Kısmi ve boş dönemlerden ya da sınıflandırılmamış fişlerden kesin fark üretilmez", () => {
  for (const date of ["2024-02-14", "2024-02-29"]) {
    const partial = validateFinanceMonthBudget(report({ report_date: date, actual_through: date }), scope);
    assert.equal(partial.status, "partial");
    assert.equal(partial.actual.revenue, 100005n);
    assert.equal(partial.variance, null);
  }
  const empty = validateFinanceMonthBudget(report({ actual: { entry_count: 0, revenue: "0", expense: "0", result: null,
    rows: [], unclassified: [] } }), scope);
  assert.equal(empty.status, "empty");
  assert.equal(empty.actual, null);
  const incomplete = validateFinanceMonthBudget(report({ actual: { ...booked, result: null, unclassified: ["900"] } }), scope);
  assert.equal(incomplete.status, "unclassified");
  assert.equal(incomplete.variance, null);
  const future = validateFinanceMonthBudget(report({ report_date: "2024-01-31", actual_through: null, actual: null }), scope);
  assert.equal(future.status, "future");
  assert.equal(future.actual, null);
});

test("Yanlış şirket, para, dönem, sayısal JSON tutarı ve eksik gerçekleşen reddedilir", () => {
  for (const change of [
    { company_id: "company-b" }, { currency: "EUR" }, { month: "2024-01-01" },
    { actual_through: "2024-02-28" }, { plan: { ...plan, planned_expense: 120.01 } },
    { actual: { ...booked, expense: "123.46" } }, { actual: null },
  ]) {
    assert.throws(() => validateFinanceMonthBudget(report(change), scope));
  }
});
