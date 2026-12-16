import test from "node:test";
import assert from "node:assert/strict";
import {
  parseStatementCsv,
  suggestBankReconciliation,
} from "../src/lib/bank-reconciliation.ts";

const companyId = "company-A";
const cheque = {
  id: "c1", companyId, kind: "cheque",
  issueDate: "2026-11-10", dueDate: "2027-01-10", clearedDate: null,
  reference: "CEK-000001", currency: "TRY",
  amount: "600000.00", bankAccountId: "TR-BANK-1",
};
const bank = {
  id: "bank-tx-1", companyId, bankAccountId: "TR-BANK-1",
  date: "2026-12-10", reference: "BANK-TX-1",
  description: "Çek CEK-000001 tahsil",
  currency: "TRY", signedAmount: "-600.000,00",
};

function run(payments = [cheque], statement = [bank], asOf = "2026-12-10") {
  return suggestBankReconciliation(payments, statement, companyId, asOf);
}

test("Exact unique cheque and bank reference produce review-only proposal", () => {
  const result = run();
  assert.equal(result.suggestions[0].status, "reference_match");
  assert.deepEqual(result.suggestions[0].bankRowIds, ["TR-BANK-1|bank-tx-1"]);
  assert.equal(cheque.clearedDate, null); // never mutated or marked as paid
  assert.equal(result.unmatchedBankRowIds.length, 0);
});

test("Same TL value with no verified bank account remains manual review", () => {
  const result = run([{ ...cheque, bankAccountId: null }]);
  assert.equal(result.suggestions[0].status, "needs_review");
});

test("Matching amount without cheque reference is only a possibility", () => {
  const result = run([cheque], [{ ...bank, description: "Genel banka borç işlemi" }]);
  assert.equal(result.suggestions[0].status, "needs_review");
});

test("Ambiguous two cheques matching same bank transaction never auto-selects", () => {
  const second = { ...cheque, id: "c2", reference: "CEK-000002" };
  const result = run([cheque, second]);
  assert.equal(result.suggestions[0].status, "ambiguous");
  assert.equal(result.suggestions[1].status, "ambiguous");
});

test("One cheque and two same-amount bank withdrawals is ambiguous", () => {
  const second = { ...bank, id: "bank-tx-2" };
  const result = run([cheque], [bank, second]);
  assert.equal(result.suggestions[0].status, "ambiguous");
  assert.equal(result.suggestions[0].bankRowIds.length, 2);
});

test("Different company or currency cannot create false match", () => {
  assert.equal(run([cheque], [{ ...bank, companyId: "company-B" }])
    .suggestions[0].status, "not_found");
  assert.equal(run([cheque], [{ ...bank, currency: "USD" }])
    .suggestions[0].status, "not_found");
  assert.equal(run([{ ...cheque, companyId: "company-B" }]).suggestions.length, 0);
});

test("Same bank movement id at two accounts stays distinct and ambiguous without known account", () => {
  const secondAccount = { ...bank, bankAccountId: "TR-BANK-2" };
  const result = run([{ ...cheque, bankAccountId: null }], [bank, secondAccount]);
  assert.equal(result.suggestions[0].status, "ambiguous");
  assert.deepEqual(result.suggestions[0].bankRowIds, [
    "TR-BANK-1|bank-tx-1", "TR-BANK-2|bank-tx-1",
  ]);
});

test("Wrong bank account never cross-links the payment", () => {
  assert.equal(run([cheque], [{ ...bank, bankAccountId: "TR-BANK-2" }])
    .suggestions[0].status, "not_found");
});

test("Wrong sign, amount, or date cannot be interpreted as cheque cash", () => {
  assert.equal(run([cheque], [{ ...bank, signedAmount: "600000" }])
    .suggestions[0].status, "not_found");
  assert.deepEqual(run([cheque], [{ ...bank, signedAmount: "600000" }])
    .incomingBankRowIds, ["TR-BANK-1|bank-tx-1"]);
  assert.equal(run([cheque], [{ ...bank, signedAmount: "-599.999,99" }])
    .suggestions[0].status, "not_found");
  assert.equal(run([cheque], [{ ...bank, date: "2026-11-01" }])
    .suggestions[0].status, "not_found");
});

test("Already-cleared cheque is not cleared or counted again", () => {
  const result = run([{ ...cheque, clearedDate: "2026-12-10" }]);
  assert.equal(result.suggestions[0].status, "already_cleared");
  assert.deepEqual(result.suggestions[0].bankRowIds, []);
});

test("Bank payments may match only within a short posting window; cash never matches", () => {
  const payment = {
    ...cheque, kind: "bank", reference: "HVL-0001",
    issueDate: "2026-12-06", dueDate: null,
  };
  assert.equal(run([payment]).suggestions[0].status, "needs_review");
  assert.equal(run([{ ...payment, kind: "cash" }]).suggestions[0].status,
    "cash_not_applicable");
  assert.equal(run([payment], [{ ...bank, date: "2026-11-01" }])
    .suggestions[0].status, "not_found");
});

test("Repeated bank transaction and payment identities fail closed", () => {
  assert.throws(() => run([cheque], [bank, bank]));
  assert.throws(() => run([cheque, cheque]));
});

test("Delimited CSV parses quoted Turkish bank rows and correct debit sign", () => {
  const csv = 'tarih;hesap;islem_no;aciklama;tutar;para_birimi\r\n' +
    '10.12.2026;TR-BANK-1;bank-tx-1;"Ödeme; çek CEK-000001";-600.000,00;TRY\r\n' +
    '10.12.2026;TR-BANK-1;bank-tx-2;"Ücret ""tahsil""";-50,00;TRY';
  const result = parseStatementCsv(csv, companyId);
  assert.equal(result.length, 2);
  assert.equal(result[0].date, "2026-12-10");
  assert.equal(result[0].description, "Ödeme; çek CEK-000001");
  assert.equal(result[1].description, 'Ücret "tahsil"');
  assert.equal(run([cheque], result).suggestions[0].status, "reference_match");
});

test("Bad CSV columns, duplicated bank ids, invalid currency and amount rejected", () => {
  assert.throws(() => parseStatementCsv("tarih;tutar\n10.12.2026;100", companyId));
  const header = "tarih;hesap;islem_no;aciklama;tutar;para_birimi\n";
  const item = "2026-12-10;TR-BANK-1;TX-1;Deneme;-50,00;TRY\n";
  assert.throws(() => parseStatementCsv(header + item + item, companyId));
  assert.throws(() => parseStatementCsv(header + item.replace(";TRY", ";BTC"), companyId));
  assert.throws(() => parseStatementCsv(header + item.replace("-50,00", "0,00"), companyId));
  assert.throws(() => parseStatementCsv(header + item.replace("-50,00", "-50,001"), companyId));
  assert.throws(() => parseStatementCsv(header + item.replace("2026-12-10", "2026-02-30"), companyId));
  assert.throws(() => parseStatementCsv(header + '2026-12-10;TR-BANK-1;TX-1;"bad;-50,00;TRY', companyId));
});

test("Unknown future and incoming transactions are excluded from candidates", () => {
  const future = { ...bank, date: "2026-12-15" };
  const result = run([cheque], [future]);
  assert.equal(result.suggestions[0].status, "not_found");
  assert.deepEqual(result.ignoredFutureRowIds, ["TR-BANK-1|bank-tx-1"]);
});

test("Gelecekte kapanmış çek geçmiş raporda hâlâ inceleme adayıdır", () => {
  const futureCleared = { ...cheque, clearedDate: "2026-12-12" };
  const historical = run([futureCleared], [bank], "2026-12-10");
  assert.equal(historical.suggestions[0].status, "reference_match");
  assert.deepEqual(historical.suggestions[0].bankRowIds, ["TR-BANK-1|bank-tx-1"]);
  const current = run([futureCleared], [bank], "2026-12-12");
  assert.equal(current.suggestions[0].status, "already_cleared");
  assert.deepEqual(current.suggestions[0].bankRowIds, []);
  assert.equal(futureCleared.clearedDate, "2026-12-12");
});

test("Geçersiz çek kapanış, vade, para birimi ve işlem türü eşleştirmeyi durdurur", () => {
  assert.throws(() => run([{ ...cheque, clearedDate: "2026-02-30" }]));
  assert.throws(() => run([{ ...cheque, clearedDate: "2026-11-01" }]));
  assert.throws(() => run([{ ...cheque, dueDate: "2027-02-30" }]));
  assert.throws(() => run([{ ...cheque, dueDate: "2026-11-01" }]));
  assert.throws(() => run([{ ...cheque, currency: "BTC" }]));
  assert.throws(() => run([{ ...cheque, kind: "unknown" }]));
  assert.equal(run([{ ...cheque, clearedDate: "2026-12-11" }])
    .suggestions[0].status, "reference_match");
});

test("Farklı şirketlerde aynı ödeme ID'si yerel banka önerisini silemez", () => {
  const foreign = { ...cheque, companyId: "company-B", reference: "OTHER-CEK" };
  const first = run([cheque, foreign], [bank]);
  const second = run([foreign, cheque], [bank]);
  for (const report of [first, second]) {
    assert.equal(report.suggestions.length, 1);
    assert.equal(report.suggestions[0].paymentId, "c1");
    assert.equal(report.suggestions[0].status, "reference_match");
    assert.deepEqual(report.suggestions[0].bankRowIds, ["TR-BANK-1|bank-tx-1"]);
  }
});

test("Başka şirketin bozuk veya tekrarlanan satırları BAŞBAR raporunu durdurmaz", () => {
  const malformedBank = { ...bank, companyId: "company-B",
    id: "", currency: "BTC", signedAmount: "invalid" };
  const malformedPayment = { ...cheque, companyId: "company-B",
    id: "", kind: "invalid", amount: "invalid", issueDate: "wrong" };
  const report = run([malformedPayment, cheque], [malformedBank, malformedBank, bank]);
  assert.equal(report.suggestions.length, 1);
  assert.equal(report.suggestions[0].status, "reference_match");
  assert.deepEqual(report.suggestions[0].bankRowIds, ["TR-BANK-1|bank-tx-1"]);
});

test("Yalnız başlık içeren banka ekstresi aktarım/ön izlemede kabul edilmez", () => {
  const header = "tarih;hesap;islem_no;aciklama;tutar;para_birimi";
  assert.throws(() => parseStatementCsv(header, companyId), /en az bir banka hareketi/);
  assert.throws(() => parseStatementCsv(header + "\r\n", companyId), /en az bir banka hareketi/);
  assert.throws(() => parseStatementCsv(header + "\n; ; ; ; ;\n", companyId), /en az bir banka hareketi/);
  const valid = parseStatementCsv(header +
    "\n2026-12-10;TR-BANK-1;TX-1;Ödeme;-0,01;TRY", companyId);
  assert.equal(valid.length, 1);
  assert.equal(valid[0].signedAmount, "-0,01");
});

test("Banka açıklamasındaki uzatılmış referans tam eşleşme sayılmaz", () => {
  const falsePositive = run([cheque], [{
    ...bank, description: "Çek CEK-0000012 tahsil",
  }]);
  assert.equal(falsePositive.suggestions[0].status, "needs_review");
  assert.equal(falsePositive.suggestions[0].bankRowIds.length, 1);
  assert.equal(cheque.clearedDate, null);
});

test("Noktalama farkı normalize edilir ancak referans yalnız tam token olmalıdır", () => {
  const exact = run([cheque], [{
    ...bank, description: "Çek CEK.000001 tahsil",
  }]);
  assert.equal(exact.suggestions[0].status, "reference_match");
  const embedded = run([cheque], [{
    ...bank, description: "Belge XCEK-000001 sonu",
  }]);
  assert.equal(embedded.suggestions[0].status, "needs_review");
});
