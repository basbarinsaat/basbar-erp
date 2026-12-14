import test from "node:test";
import assert from "node:assert/strict";
import {
  financeComparisonDifference,
  financeComparisonPeriods,
  summarizeFinanceComparisonPeriod,
} from "../src/lib/finance-management-comparison.ts";

test("Ocak başında yalnız tamamlanan aylar ve bir yıl önceki karşılığı seçilir", () => {
  assert.deepEqual(financeComparisonPeriods("2026-01-01"), [
    { start: "2025-12-01", end: "2025-12-31" },
    { start: "2025-11-01", end: "2025-11-30" },
    { start: "2024-12-01", end: "2024-12-31" },
  ]);
});

test("Şubat karşılaştırması artık yılı ve geçersiz günü ele alır", () => {
  assert.deepEqual(financeComparisonPeriods("2024-03-13"), [
    { start: "2024-02-01", end: "2024-02-29" },
    { start: "2024-01-01", end: "2024-01-31" },
    { start: "2023-02-01", end: "2023-02-28" },
  ]);
  assert.throws(() => financeComparisonPeriods("2026-02-30"), /tarihi/);
});

const [recent, previous] = financeComparisonPeriods("2026-12-13");

function snapshot(revenue, expense, result) {
  return {
    entry_count: 2,
    revenue, expense, result,
    unclassified: [],
    rows: [
      { code: "600", name: "Gelir", kind: "revenue", amount: revenue },
      { code: "770", name: "Gider", kind: "expense", amount: expense },
    ],
  };
}

test("Dönem farkı sunucu tutarlarını doğruladıktan sonra kesin kuruşla hesaplanır", () => {
  const current = summarizeFinanceComparisonPeriod(snapshot("120.10", "35.12", "84.98"), "TRY", recent);
  const base = summarizeFinanceComparisonPeriod(snapshot("100.04", "40.15", "59.89"), "TRY", previous);
  assert.deepEqual(financeComparisonDifference(current, base), {
    revenue: 2006n,
    expense: -503n,
    result: 2509n,
  });
  assert.throws(
    () => summarizeFinanceComparisonPeriod(snapshot("120.10", "35.12", "84.99"), "TRY", recent),
    /uyuşmuyor/,
  );
});

test("Boş, sınıflandırılmamış ve alınamayan dönemlerden fark üretilmez", () => {
  const current = summarizeFinanceComparisonPeriod(snapshot("120.10", "35.12", "84.98"), "USD", recent);
  const noEntries = summarizeFinanceComparisonPeriod({
    entry_count: 0, revenue: "0", expense: "0", result: null, unclassified: [], rows: [],
  }, "USD", previous);
  assert.deepEqual(noEntries, { status: "empty" });
  const unclassified = summarizeFinanceComparisonPeriod({
    ...snapshot("120.10", "35.12", null), unclassified: ["689"],
  }, "USD", previous);
  assert.deepEqual(unclassified, { status: "unclassified" });
  for (const unavailable of [noEntries, unclassified, null]) {
    assert.equal(financeComparisonDifference(current, unavailable), null);
  }
});
