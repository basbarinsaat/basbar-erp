import test from "node:test";
import assert from "node:assert/strict";
import { validateFinanceJournalRows } from "../src/lib/finance-journal-validation.ts";

const today = "2026-12-11";
const row = {
  id: "3a749673-54b3-4fcd-936f-a701938e3dc2",
  entry_date: "2026-12-10",
  debit_account: "102.01",
  credit_account: "120.01",
  amount: "1.000",
  description: "Test transfer",
  source_reference: "BANK-00001",
  reverses_entry_id: null,
  is_reversed: false,
};
const valid = { ...row, amount: "1000.00" };

test("Mali fişlerin son 50 kayıt sınırı ve kaynak şekli güvenle doğrulanır", () => {
  assert.deepEqual(validateFinanceJournalRows([valid], today), [valid]);
  assert.deepEqual(validateFinanceJournalRows([], today), []);
  const fifty = Array.from({ length: 50 }, (_, i) => ({
    ...valid,
    id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  }));
  assert.equal(validateFinanceJournalRows(fifty, today).length, 50);
  assert.throws(() => validateFinanceJournalRows([...fifty, valid], today), /50 kayıt/);
});

test("Mali fiş sahte ID, mükerrer ve kronoloji bozukluklarını reddeder", () => {
  assert.throws(() => validateFinanceJournalRows([valid, valid], today), /tutarsız/);
  assert.throws(() => validateFinanceJournalRows([{ ...valid, id: "not-uuid" }], today), /tutarsız/);
  assert.throws(() => validateFinanceJournalRows([{ ...valid, entry_date: "2026-12-12" }], today), /tutarsız/);
  assert.throws(() => validateFinanceJournalRows([
    valid, { ...valid, id: "3a749673-54b3-4fcd-936f-a701938e3dc3", entry_date: "2026-12-11" },
  ], today), /tutarsız/);
  assert.throws(() => validateFinanceJournalRows({}, today), /kaynağı/);
});

test("Mali fişlerin kuruşları, borç/alacak hesapları ve ters kayıt alanları doğrulanır", () => {
  for (const invalid of [
    { ...valid, amount: "0" },
    { ...valid, amount: "-10.00" },
    { ...valid, amount: "10.001" },
    { ...valid, amount: "NaN" },
    { ...valid, debit_account: "120.01" },
    { ...valid, credit_account: "abc" },
    { ...valid, description: "" },
    { ...valid, source_reference: "" },
    { ...valid, reverses_entry_id: "broken" },
    { ...valid, is_reversed: "false" },
  ]) {
    assert.throws(() => validateFinanceJournalRows([invalid], today), /tutarsız/);
  }
  assert.deepEqual(validateFinanceJournalRows([
    { ...valid, reverses_entry_id: "3a749673-54b3-4fcd-936f-a701938e3dc3", is_reversed: true },
  ], today).length, 1);
});

test("Mali fiş kendi kendini tersleyemez; büyük/küçük UUID tekrarı reddedilir", () => {
  assert.throws(() => validateFinanceJournalRows([
    { ...valid, reverses_entry_id: valid.id },
  ], today), /tutarsız/);
  const mixed = "3A749673-54B3-4FCD-936F-A701938E3DC2";
  assert.throws(() => validateFinanceJournalRows([
    valid, { ...valid, id: mixed },
  ], today), /tutarsız/);
});
