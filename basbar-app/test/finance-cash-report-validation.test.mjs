import test from "node:test";
import assert from "node:assert/strict";
import { validateFinanceCashReport } from "../src/lib/finance-cash-report-validation.ts";

const report = () => ({
  accounts: [
    { code: "100", name: "Kasa", kind: "cash", is_active: true, balance: "1200.25" },
    { code: "102", name: "Banka", kind: "bank", is_active: true, balance: "-100.75" },
  ],
  movements: [
    { id: "j1", code: "100", date: "2026-12-11",
      source_reference: "KASA-1", description: "Tahsilat", amount: "200.25" },
    { id: "j2", code: "102", date: "2026-12-10",
      source_reference: "BANK-1", description: "Ödeme", amount: "-100.75" },
  ],
});

test("Kesinleşmiş kasa/banka hesapları ve son hareketler güvenli biçimde doğrulanır", () => {
  const data = report();
  assert.deepEqual(validateFinanceCashReport(data), data);
});

test("Mizan bakiyesi son 50 hareket toplamından türetilmez", () => {
  const data = report();
  data.accounts[0].balance = "5000000.01";
  assert.equal(validateFinanceCashReport(data).accounts[0].balance, "5000000.01");
});

test("Yanlış para hassasiyeti, mükerrer kod ve güvenilmez hareket reddedilir", () => {
  const edits = [
    (x) => { x.accounts[0].balance = "1.234"; },
    (x) => { x.accounts[0].balance = "1e3"; },
    (x) => { x.accounts[1].code = "100"; },
    (x) => { x.accounts[0].kind = "btc"; },
    (x) => { x.movements[0].code = "999"; },
    (x) => { x.movements[0].date = "2026-02-30"; },
    (x) => { x.movements[0].amount = "NaN"; },
    (x) => { x.movements.push({ ...x.movements[0] }); },
    (x) => { x.movements[1].description = ""; },
  ];
  for (const edit of edits) {
    const data = report(); edit(data);
    assert.throws(() => validateFinanceCashReport(data));
  }
});

test("Banka kaydı yoksa sıfır muhasebe bakiyesi uydurulmaz", () => {
  const empty = { accounts: [], movements: [] };
  assert.deepEqual(validateFinanceCashReport(empty), empty);
  assert.throws(() => validateFinanceCashReport({ accounts: [] }));
  assert.throws(() => validateFinanceCashReport(null));
});
