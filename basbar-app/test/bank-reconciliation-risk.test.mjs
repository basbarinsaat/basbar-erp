import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeReconciliationRisk,
  bankAuditIstanbulDate,
  exportReconciliationRiskCsv,
} from "../src/lib/bank-reconciliation-risk.ts";

const companyId = "company-A";
const asOf = "2026-12-10";
const cheque = (id, dueDate, amount = "100000.00", currency = "TRY", extra = {}) => ({
  id, companyId, projectId: "PR-1",
  issueDate: "2026-12-01",
  dueDate,
  clearedDate: null,
  currency, amount,
  reference: "CHECK-" + id,
  ...extra,
});
const bank = (id, amount, currency = "TRY", extra = {}) => ({
  id, companyId, bankAccountCode: "102",
  transactionDate: "2026-12-08",
  currency, signedAmount: amount,
  sourceStatus: "unverified",
  ...extra,
});
const match = (id, chequePaymentId, bankStatementRowId, extra = {}) => ({
  id, companyId, chequePaymentId, bankStatementRowId,
  proposedDate: "2026-12-09",
  reviewedDate: null,
  status: "pending",
  ...extra,
});

test("Vade 0-30 / 31-60 / 61-90 / +90 ve geçmiş günleri ayırır", () => {
  const cs = [
    cheque("overdue", "2026-12-09", "100000.00"),
    cheque("near", "2026-12-15", "200000.00"),
    cheque("middle", "2027-01-15", "300000.00"),
    cheque("far", "2027-02-15", "400000.00"),
    cheque("later", "2027-04-01", "500000.00"),
  ];
  const result = summarizeReconciliationRisk(companyId, cs, [], [], asOf);
  assert.equal(result.chequeCount, 5);
  assert.equal(result.overdueCount, 1);
  assert.equal(result.totals.TRY.outstandingCents, 150_000_000n);
  assert.equal(result.totals.TRY.overdueCents, 10_000_000n);
  assert.equal(result.totals.TRY.due30Cents, 20_000_000n);
  assert.equal(result.totals.TRY.due31to60Cents, 30_000_000n);
  assert.equal(result.totals.TRY.due61to90Cents, 40_000_000n);
  assert.equal(result.totals.TRY.dueAfter90Cents, 50_000_000n);
  assert.equal(result.chequeRows[0].overdueDays, 1);
});

test("Öneri veya iki kişinin inceledi statüsü çeki ödenmiş yapmaz", () => {
  const cs = [cheque("a", "2027-01-01", "600000.00"),
    cheque("b", "2027-01-01", "500000.00")];
  const rows = [bank("ba", "-600000.00"), bank("bb", "-500000.00")];
  const reviews = [
    match("ma", "a", "ba"),
    match("mb", "b", "bb", {
      status: "reviewed_unverified",
      reviewedDate: "2026-12-10",
    }),
  ];
  const report = summarizeReconciliationRisk(companyId, cs, rows, reviews, asOf);
  assert.equal(report.chequeCount, 2);
  assert.equal(report.totals.TRY.outstandingCents, 110_000_000n);
  assert.equal(report.pendingReviewCount, 1);
  assert.equal(report.reviewedUnverifiedCount, 1);
  assert.equal(report.totals.TRY.awaitingReviewCents, 60_000_000n);
  assert.equal(report.totals.TRY.reviewedButUnverifiedCents, 50_000_000n);
  assert.equal(report.unmatchedBankOutflowCount, 0);
  assert.equal(cs[0].clearedDate, null);
  assert.equal(rows[0].sourceStatus, "unverified");
});

test("Eşleşmemiş banka çıkışları ayrı tutulur, çek borcuna eklenmez", () => {
  const cs = [cheque("a", "2027-01-01", "600000.00")];
  const rows = [bank("ba", "-600000.00"), bank("fee", "-100.00"),
    bank("incoming", "250000.00")];
  const report = summarizeReconciliationRisk(companyId, cs, rows, [
    match("ma", "a", "ba"),
  ], asOf);
  assert.equal(report.totals.TRY.outstandingCents, 60_000_000n);
  assert.equal(report.totals.TRY.unmatchedBankOutflowCents, 10_000n);
  assert.equal(report.unmatchedBankOutflowCount, 1);
});

test("Ödenmiş çek rapor tarihinde borçtan çıkar ama banka ekstresi ikinci gider yapmaz", () => {
  const cs = [cheque("paid", "2026-12-09", "100000.00", "TRY",
    { clearedDate: "2026-12-08" })];
  const report = summarizeReconciliationRisk(companyId, cs,
    [bank("payment", "-100000.00")], [], asOf);
  assert.equal(report.clearedCount, 1);
  assert.equal(report.chequeCount, 0);
  assert.equal(report.totals.TRY.outstandingCents, 0n);
  assert.equal(report.totals.TRY.unmatchedBankOutflowCents, 10_000_000n);
});

test("Tarih kesimi öncesi açık, sonra kapanmış çek geçmişte hâlâ borçtur", () => {
  const cs = [cheque("later-paid", "2026-12-09", "100.00", "TRY",
    { clearedDate: "2026-12-12" })];
  const before = summarizeReconciliationRisk(companyId, cs, [], [], asOf);
  const after = summarizeReconciliationRisk(companyId, cs, [], [], "2026-12-12");
  assert.equal(before.chequeCount, 1);
  assert.equal(before.overdueCount, 1);
  assert.equal(after.chequeCount, 0);
  assert.equal(after.clearedCount, 1);
});

test("Farklı şirket ve para birimleri kesinlikle karışmaz", () => {
  const cs = [
    cheque("a", "2027-01-01", "100.00", "TRY"),
    cheque("b", "2027-01-01", "200.00", "USD"),
    cheque("c", "2027-01-01", "300.00", "EUR"),
    cheque("other", "2027-01-01", "10000000.00", "TRY",
      { companyId: "company-B" }),
  ];
  const banks = [
    bank("one", "-250.00", "USD"),
    bank("other", "-99999999.00", "TRY", { companyId: "company-B" }),
  ];
  const report = summarizeReconciliationRisk(companyId, cs, banks, [], asOf);
  assert.equal(report.chequeCount, 3);
  assert.equal(report.totals.TRY.outstandingCents, 10000n);
  assert.equal(report.totals.USD.outstandingCents, 20000n);
  assert.equal(report.totals.EUR.outstandingCents, 30000n);
  assert.equal(report.totals.USD.unmatchedBankOutflowCents, 25000n);
  assert.equal(report.totals.TRY.unmatchedBankOutflowCents, 0n);
});

test("Gelecek tarihte gelen inceleme geriye dönük borç kapatmaz", () => {
  const cs = [cheque("a", "2027-01-01", "1000.00")];
  const rows = [bank("ba", "-1000.00")];
  const reviews = [match("ma", "a", "ba", {
    status: "reviewed_unverified", reviewedDate: "2026-12-11",
  })];
  const report = summarizeReconciliationRisk(companyId, cs, rows, reviews, asOf);
  assert.equal(report.pendingReviewCount, 1);
  assert.equal(report.reviewedUnverifiedCount, 0);
  assert.equal(report.totals.TRY.outstandingCents, 100000n);
});

test("Geçmişte reddedilmiş öneri banka satırını rezerve etmez", () => {
  const cs = [cheque("a", "2027-01-01", "1000.00")];
  const rows = [bank("ba", "-1000.00")];
  const reviews = [match("ma", "a", "ba", {
    status: "rejected", reviewedDate: "2026-12-10",
  })];
  const report = summarizeReconciliationRisk(companyId, cs, rows, reviews, asOf);
  assert.equal(report.pendingReviewCount, 0);
  assert.equal(report.unmatchedBankOutflowCount, 1);
});

test("Çelişkili eşleşme veya eksik satır uyarı verir; ödeme oluşturmaz", () => {
  const cs = [cheque("a", "2027-01-01", "1000.00")];
  const rows = [bank("ba", "-999.00")];
  const report = summarizeReconciliationRisk(companyId, cs, rows,
    [match("ma", "a", "ba"), match("mb", "a", "missing")], asOf);
  assert.equal(report.warnings.length, 2);
  assert.equal(report.chequeRows[0].reviewStatus, "none");
  assert.equal(report.totals.TRY.outstandingCents, 100000n);
});

test("Mükerrer kimlik, geçersiz tarih ve yanlış tutar raporu durdurur", () => {
  const c = cheque("a", "2027-01-01", "100.00");
  assert.throws(() => summarizeReconciliationRisk(companyId, [c, c], [], [], asOf));
  assert.throws(() => summarizeReconciliationRisk(companyId,
    [{ ...c, dueDate: "2026-11-01" }], [], [], asOf));
  assert.throws(() => summarizeReconciliationRisk(companyId,
    [{ ...c, amount: "-100.00" }], [], [], asOf));
  assert.throws(() => summarizeReconciliationRisk(companyId,
    [c], [bank("ba", "-100.00"), bank("ba", "-100.00")], [], asOf));
  assert.throws(() => summarizeReconciliationRisk(companyId,
    [c], [bank("ba", "-100.00", "TRY", { sourceStatus: "verified" })], [], asOf));
  assert.throws(() => summarizeReconciliationRisk(companyId,
    [c], [], [], "2026-02-30"));
});

test("UTC gece saatleri İstanbul inceleme gününe dönüştürülür", () => {
  assert.equal(bankAuditIstanbulDate("2026-12-09T22:30:00Z"), "2026-12-10");
  assert.equal(bankAuditIstanbulDate("2026-12-10T01:30:00Z"), "2026-12-10");
  assert.throws(() => bankAuditIstanbulDate("not-a-timestamp"));
});

test("Eksik veya geriye dönük inceleme kararı borcu yanlışlıkla teyit etmez", () => {
  const cs = [cheque("a", "2027-01-01", "1000.00")];
  const rows = [bank("ba", "-1000.00")];
  const reviews = [
    match("m1", "a", "ba", {
      status: "reviewed_unverified", reviewedDate: null,
    }),
    match("m2", "a", "ba", {
      status: "pending", reviewedDate: "2026-12-09",
    }),
    match("m3", "a", "ba", {
      status: "rejected", proposedDate: "2026-12-10",
      reviewedDate: "2026-12-09",
    }),
  ];
  const report = summarizeReconciliationRisk(companyId, cs, rows, reviews, asOf);
  assert.equal(report.warnings.length, 3);
  assert.equal(report.chequeRows[0].reviewStatus, "none");
  assert.equal(report.totals.TRY.outstandingCents, 100000n);
});

test("Farklı banka hesaplarında aynı satır kimliği rapor toplamını sessizce ezemez", () => {
  const first = bank("shared-row", "-100.00", "TRY", { bankAccountCode: "102-A" });
  const second = bank("shared-row", "-200.00", "TRY", { bankAccountCode: "102-B" });
  assert.throws(
    () => summarizeReconciliationRisk(companyId, [], [first, second], [], asOf),
    /Tekrarlanan banka hareket kimliği/,
  );
  const separate = summarizeReconciliationRisk(companyId, [], [
    first, { ...second, id: "separate-row" },
  ], [], asOf);
  assert.equal(separate.unmatchedBankOutflowCount, 2);
  assert.equal(separate.totals.TRY.unmatchedBankOutflowCents, 30000n);
});

test("Banka işleminden önce girilmiş öneri geçerli mutabakat sayılmaz", () => {
  const cs = [cheque("a", "2027-01-01", "1000.00")];
  const rows = [bank("ba", "-1000.00", "TRY", { transactionDate: "2026-12-10" })];
  const invalid = summarizeReconciliationRisk(companyId, cs, rows,
    [match("ma", "a", "ba", { proposedDate: "2026-12-09" })], asOf);
  assert.equal(invalid.pendingReviewCount, 0);
  assert.equal(invalid.unmatchedBankOutflowCount, 1);
  assert.equal(invalid.warnings.length, 1);
  assert.equal(invalid.totals.TRY.outstandingCents, 100000n);

  const valid = summarizeReconciliationRisk(companyId, cs, rows,
    [match("ma", "a", "ba", { proposedDate: "2026-12-10" })], asOf);
  assert.equal(valid.pendingReviewCount, 1);
  assert.equal(valid.unmatchedBankOutflowCount, 0);
});

test("Tanımsız inceleme durumu banka satırını rezerve edemez", () => {
  const cs = [cheque("a", "2027-01-01", "1000.00")];
  const rows = [bank("ba", "-1000.00")];
  const invalid = summarizeReconciliationRisk(companyId, cs, rows,
    [match("ma", "a", "ba", { status: "approved" })], asOf);
  assert.equal(invalid.pendingReviewCount, 0);
  assert.equal(invalid.reviewedUnverifiedCount, 0);
  assert.equal(invalid.unmatchedBankOutflowCount, 1);
  assert.match(invalid.warnings[0], /durumu tanımsız/);
  assert.equal(invalid.totals.TRY.outstandingCents, 100000n);
});

test("Risk CSV açık çekleri orijinal para biriminde ve teyitsiz ibaresiyle verir", () => {
  const report = summarizeReconciliationRisk(companyId, [
    cheque("try", "2026-12-09", "500.25", "TRY", { reference: "=HYPERLINK(\"x\")" }),
    cheque("usd", "2027-01-01", "200.00", "USD"),
    cheque("closed", "2026-12-01", "900.00", "TRY",
      { clearedDate: "2026-12-08" }),
  ], [], [], asOf);
  const csv = exportReconciliationRiskCsv(report);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /"500\.25";"overdue"/);
  assert.match(csv, /"200\.00";"due_30"/);
  assert.match(csv, /BANKACA DOĞRULANMADI/);
  assert.ok(!csv.includes("CHECK-closed"));
  assert.equal(csv.split("\r\n").filter(Boolean).length, 3);
});

test("Risk CSV şirket yükümlülükleriyle tutarsız toplam veya sahte teyitte durur", () => {
  const report = summarizeReconciliationRisk(companyId, [
    cheque("a", "2027-01-01", "100.00"),
  ], [], [], asOf);
  report.totals.TRY.outstandingCents += 1n;
  assert.throws(() => exportReconciliationRiskCsv(report), /uyuşmuyor/);
  report.totals.TRY.outstandingCents -= 1n;
  report.chequeRows[0].bankSourceStatus = "verified";
  assert.throws(() => exportReconciliationRiskCsv(report), /geçersiz/);
  report.chequeRows[0].bankSourceStatus = "not_linked";
  assert.equal(exportReconciliationRiskCsv(report).split("\r\n").filter(Boolean).length, 2);
});
