import test from "node:test";
import assert from "node:assert/strict";
import { validateFinanceCounterpartyReport } from "../src/lib/finance-counterparty-validation.ts";

const id = "475a0399-ee83-4911-a91d-15b70494f425";

function report() {
  return {
    can_edit: true,
    parties: [
      { code: "120", name: "Satış müşterisi", kind: "customer", is_active: true, balance: "125.30" },
      { code: "320", name: "Parça tedarikçisi", kind: "supplier", is_active: false, balance: "180.24" },
    ],
    movements: [
      { id, code: "120", date: "2026-12-11",
        source_reference: "F-1", description: "Mahsup\nBelge notu", amount: "-20.01" },
      { id, code: "320", date: "2026-12-11",
        source_reference: "F-1", description: "Mahsup\nBelge notu", amount: "-20.01" },
    ],
    editable_accounts: [{ code: "120.A", name: "Başka alıcı", kind: "asset" }],
  };
}

test("Geçerli cari rapor aynı fişin iki cari bacağını ve kesinleşmiş büyük bakiyeyi korur", () => {
  const data = report();
  // An aggregate can exceed numeric(18,2) even when each movement fits it.
  data.parties[0].balance = "120000000000000001.10";
  assert.deepEqual(validateFinanceCounterpartyReport(data), data);
});

test("Boş ve salt okunur raporlar düzenleme seçeneği içermeden kabul edilir", () => {
  const empty = { can_edit: false, parties: [], movements: [], editable_accounts: [] };
  assert.deepEqual(validateFinanceCounterpartyReport(empty), empty);
  const readOnly = { ...report(), can_edit: false, editable_accounts: [] };
  assert.deepEqual(validateFinanceCounterpartyReport(readOnly), readOnly);
  assert.throws(
    () => validateFinanceCounterpartyReport({ ...report(), can_edit: false }),
    /düzenleme yetkisi/,
  );
});

test("Eksik zarf veya sunucu hareket sınırı dışındaki yanıt reddedilir", () => {
  for (const data of [null, [], {}, { ...report(), can_edit: "true" }, { ...report(), parties: {} },
    { ...report(), movements: Array(51).fill(report().movements[0]) }]) {
    assert.throws(() => validateFinanceCounterpartyReport(data), /Cari rapor kaynağı/);
  }
});

test("Geçersiz parti ve muhasebe seçeneği raporun tamamını reddeder", () => {
  const edits = [
    (x) => { x.parties[1].code = "120"; },
    (x) => { x.parties[0].is_active = "true"; },
    (x) => { x.parties[0].kind = "liability"; },
    (x) => { x.parties[0].balance = 125.30; },
    (x) => { x.parties[0].balance = "1.004"; },
    (x) => { x.editable_accounts[0].code = "120"; },
    (x) => { x.editable_accounts[0].kind = "revenue"; },
    (x) => { x.editable_accounts.push({ ...x.editable_accounts[0] }); },
  ];
  for (const edit of edits) {
    const data = report();
    edit(data);
    assert.throws(() => validateFinanceCounterpartyReport(data), /Cari hesap|Cari hesaba/);
  }
});

test("Geçersiz tarih, yetim hareket, sıfır kayıt ve mükerrer fiş bacağı reddedilir", () => {
  const edits = [
    (x) => { x.movements[0].date = "2026-02-30"; },
    (x) => { x.movements[0].date = 20260228; },
    (x) => { x.movements[0].id = "j1"; },
    (x) => { x.movements[0].code = "999"; },
    (x) => { x.movements[0].amount = "-0.00"; },
    (x) => { x.movements[0].amount = "1e2"; },
    (x) => { x.movements[0].amount = "10000000000000000.00"; },
    (x) => { x.movements.push({ ...x.movements[0], id: id.toUpperCase() }); },
  ];
  for (const edit of edits) {
    const data = report();
    edit(data);
    assert.throws(() => validateFinanceCounterpartyReport(data), /Cari hareket/);
  }
});
