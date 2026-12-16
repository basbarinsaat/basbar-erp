import test from "node:test";
import assert from "node:assert/strict";
import { financeJournalCsv, isValidJournalExportScope } from "../src/lib/finance-journal-export.ts";

const scope = {
  companyId: "95000000-0000-4000-8000-000000000001",
  currency: "TRY", start: "2026-12-01", end: "2026-12-15",
};
const today = "2026-12-15";
const entry = (index, change = {}) => ({
  id: `95000000-0000-4000-8001-${String(index).padStart(12, "0")}`,
  company_id: scope.companyId, currency: "TRY", entry_date: "2026-12-08",
  debit_account: "102", credit_account: "120.01", amount: "9007199254740993.01",
  source_reference: `BELGE-${index}`, description: "Sentetik fiş", reverses_entry_id: null,
  ...change,
});

test("Fiş CSV'si 1.001 kaydın tam kuruşunu, kaynak ve ters kayıt kimliğini korur", () => {
  const rows = Array.from({ length: 1001 }, (_, index) => entry(index));
  rows[1000].reverses_entry_id = rows[10].id;
  const csv = financeJournalCsv(rows, scope, today);
  assert.equal(csv.split("\r\n").length, 1003);
  assert.match(csv, /"9007199254740993\.01";"BELGE-1000"/);
  assert.ok(csv.trimEnd().endsWith(`"${rows[10].id}"`));
});

test("Fiş CSV'si formülleri kaçırır ve kapsam dışı veya mükerrer satırı reddeder", () => {
  const first = entry(1, { description: '  =HYPERLINK("örnek")' });
  const csv = financeJournalCsv([first], scope, today);
  assert.match(csv, /"'  =HYPERLINK\(""örnek""\)"/);
  for (const change of [
    { currency: "USD" }, { company_id: entry(4).id }, { entry_date: "2026-11-30" },
    { entry_date: "2026-12-07" }, { amount: 1.1 }, { source_reference: first.source_reference },
  ]) {
    assert.throws(() => financeJournalCsv([first, entry(2, change)], scope, today), /doğrulanamadı/);
  }
  assert.throws(() => financeJournalCsv([first, first], scope, today), /doğrulanamadı/);
});

test("Fiş CSV döneminin sınırı geleceği, geçersiz tarihi ve ters aralığı engeller", () => {
  assert.equal(isValidJournalExportScope(scope, today), true);
  assert.equal(isValidJournalExportScope({ ...scope, end: "2026-12-16" }, today), false);
  assert.equal(isValidJournalExportScope({ ...scope, start: "2026-02-30" }, today), false);
  assert.equal(isValidJournalExportScope({ ...scope, start: "2026-12-16" }, today), false);
});
