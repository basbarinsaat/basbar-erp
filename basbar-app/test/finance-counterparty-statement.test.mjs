import test from "node:test";
import assert from "node:assert/strict";
import {
  exportCounterpartyReconciliationCsv,
  exportCounterpartyStatementCsv,
  reconcileCounterpartyBalance,
  validateCounterpartyStatement,
} from "../src/lib/finance-counterparty-statement.ts";

const scope = {
  companyId: "0b6d3b71-c65c-4eeb-9afa-a2b8947b5fb6",
  accountCode: "120.A",
  currency: "TRY",
  start: "2026-12-10",
  end: "2026-12-12",
};

function raw() {
  return {
    company_id: scope.companyId, account_code: scope.accountCode, currency: scope.currency,
    start_date: scope.start, end_date: scope.end,
    opening: "100.25", debit: "25.15", credit: "36.55", closing: "88.85", movement_count: 3,
    movements: [
      { id: "8a91a79e-2f36-4f28-ab28-9d23e7034e8b", date: scope.start,
        source_reference: "CAR-1", description: "Cari alacak", side: "debit", amount: "25.15" },
      { id: "6b67294f-abef-409d-9f2e-2b39e67cdd19", date: scope.end,
        source_reference: "CAR-2", description: "Ters fiş", side: "credit", amount: "25.15" },
      { id: "272b62a4-191d-4f4d-8335-3134abcb4dab", date: scope.end,
        source_reference: "CAR-3", description: "Tahsilat", side: "credit", amount: "11.40" },
    ],
  };
}

test("Açılış, ters fiş ve dönem hareketlerinden kuruş hassasiyetinde koşan bakiye üretir", () => {
  const report = validateCounterpartyStatement(raw(), scope);
  assert.equal(report.closing, "88.85");
  assert.deepEqual(report.movements.map((row) => row.running), ["125.40", "100.25", "88.85"]);

  const large = raw();
  large.opening = "100000000000000001.00";
  large.closing = "99999999999999989.60";
  assert.equal(validateCounterpartyStatement(large, scope).movements[0].running,
    "100000000000000026.15");
});

test("Hareketsiz dönem önceki devri korur", () => {
  const input = { ...raw(), opening: "-17.55", debit: "0", credit: "0.00", closing: "-17.55",
    movement_count: 0, movements: [] };
  assert.equal(validateCounterpartyStatement(input, scope).closing, "-17.55");
});

test("Şirket, hesap, para birimi ve tarihler istek kapsamıyla birebir uyuşur", () => {
  for (const mismatch of [
    { company_id: "69803db3-b49b-4c09-91a7-e579f68632ac" },
    { account_code: "320" }, { currency: "EUR" },
    { start_date: "2026-12-09" }, { end_date: "2026-12-13" },
  ]) {
    assert.throws(() => validateCounterpartyStatement({ ...raw(), ...mismatch }, scope), /uyuşmuyor/);
  }
  assert.throws(() => validateCounterpartyStatement(raw(), { ...scope, start: "2026-02-30" }), /dönemi/);
});

test("Eksik, mükerrer, hatalı tarihteki ve tutarsız hareketler güvenli biçimde reddedilir", () => {
  for (const edit of [
    (r) => { r.movement_count = 2; },
    (r) => { r.movements[0].date = "2026-12-09"; },
    (r) => { r.movements[2].date = "2026-12-11"; },
    (r) => { r.movements[1].id = r.movements[0].id.toUpperCase(); },
    (r) => { r.movements[0].side = "unknown"; },
    (r) => { r.movements[0].amount = "0"; },
    (r) => { r.movements[0].amount = "-25.15"; },
    (r) => { r.movements[0].amount = 25.15; },
    (r) => { r.debit = "25.16"; },
    (r) => { r.credit = "36.550"; },
    (r) => { r.closing = "88.86"; },
  ]) {
    const data = raw();
    edit(data);
    assert.throws(() => validateCounterpartyStatement(data, scope), /Cari ekstre/);
  }
});

test("500 hareket tam kabul edilir ve 501 hareket kesilmeden reddedilir", () => {
  const data = raw();
  const rows = Array.from({ length: 501 }, (_, index) => ({
    ...data.movements[0],
    id: "8a91a79e-2f36-4f28-ab28-" + String(index).padStart(12, "0"),
    amount: "0.01",
  }));
  const opening = { ...data, opening: "0", credit: "0" };
  const accepted = { ...opening, movements: rows.slice(0, 500), movement_count: 500,
    debit: "5.00", closing: "5.00" };
  assert.equal(validateCounterpartyStatement(accepted, scope).movements.at(-1).running, "5.00");
  const rejected = { ...opening, movements: rows, movement_count: 501,
    debit: "5.01", closing: "5.01" };
  assert.throws(() => validateCounterpartyStatement(rejected, scope), /500 kayıt sınırı/);
});

test("CSV kapsamı ve koşan bakiyeyi içerir, metin formüllerini etkisizleştirir", () => {
  const input = raw();
  input.movements[0].source_reference = "=1+1";
  input.movements[0].description = '\t@ETKISIZ("not")';
  const report = validateCounterpartyStatement(input, scope);
  const csv = exportCounterpartyStatementCsv(report);
  assert.ok(csv.startsWith('\uFEFF"Şirket Kimliği"'));
  assert.match(csv, /"120\.A";"TRY";"2026-12-10";"2026-12-12";"Açılış"/);
  assert.ok(csv.includes(`"'=1+1";"'\t@ETKISIZ(""not"")";"25.15";"";"125.40"`));
  assert.match(csv, /"Kapanış";"2026-12-12";"";"";"25.15";"36.55";"88.85"/);
  assert.throws(() => exportCounterpartyStatementCsv({ ...report, debit: "0" }), /toplamı/);
});

const counterpartyEvidence = {
  date: scope.end, reference: "Mutabakat belgesi 1", amount: "88,85", direction: "receivable",
};

test("Cari mutabakat aynı tarihli elle bildirilen tutarı kuruş hassasiyetiyle karşılaştırır", () => {
  assert.deepEqual(reconcileCounterpartyBalance(raw(), scope, counterpartyEvidence), {
    date: scope.end, reference: "Mutabakat belgesi 1", closing: "88.85", external: "88.85", difference: "0.00",
  });
  const large = { ...raw(), opening: "100000000000000001.00", closing: "99999999999999989.60" };
  assert.equal(reconcileCounterpartyBalance(large, scope, {
    ...counterpartyEvidence, amount: "99999999999999989,59",
  }).difference, "0.01");
  const payable = reconcileCounterpartyBalance(raw(), scope, {
    ...counterpartyEvidence, amount: "2.15", direction: "payable",
  });
  assert.equal(payable.external, "-2.15");
  assert.equal(payable.difference, "91.00");
});

test("Mutabakat tarih, şirket, para birimi ve eksik ekstre farklarını reddeder", () => {
  assert.throws(() => reconcileCounterpartyBalance(raw(), scope, {
    ...counterpartyEvidence, date: "2026-12-11",
  }), /kapanış tarihi/);
  assert.throws(() => reconcileCounterpartyBalance(raw(), { ...scope, currency: "USD" }, counterpartyEvidence), /uyuşmuyor/);
  assert.throws(() => reconcileCounterpartyBalance({ ...raw(), company_id: "farklı" }, scope, counterpartyEvidence), /uyuşmuyor/);
  assert.throws(() => reconcileCounterpartyBalance({ ...raw(), movement_count: 4 }, scope, counterpartyEvidence), /hareket listesi/);
  for (const amount of ["", "1.234", "1.000,01", "0,001", "-15.00", "1e3"]) {
    assert.throws(() => reconcileCounterpartyBalance(raw(), scope, { ...counterpartyEvidence, amount }), /binlik ayırıcı/);
  }
  assert.throws(() => reconcileCounterpartyBalance(raw(), scope, {
    ...counterpartyEvidence, reference: "\n ",
  }), /belge numarası/);
});

test("Mutabakat CSV'sine kapsam ve kaynak işlenir, formül girişleri kaçırılır", () => {
  const csv = exportCounterpartyReconciliationCsv(raw(), scope, {
    ...counterpartyEvidence, reference: '=TOPLA("1")', amount: "90,00",
  });
  assert.ok(csv.startsWith('\uFEFF"Şirket Kimliği"'));
  assert.ok(csv.includes(`"${scope.companyId}";"120.A";"TRY";"2026-12-10";"2026-12-12"`));
  assert.ok(csv.includes(`"'=TOPLA(""1"")";"88.85";"90.00";"'-1.15"`));
});
