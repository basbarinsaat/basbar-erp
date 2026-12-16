import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeIssuedCheques,
  exportIssuedChequeCsv,
} from "../src/lib/cheque-portfolio.ts";

const companyId = "company-A";
const asOf = "2026-12-10";
const cheque = (id, dueDate, amount = "100.00", extra = {}) => ({
  id, companyId, projectId: "project-A",
  reference: "VERILEN-CEK-" + id,
  issueDate: "2026-12-01",
  dueDate, clearedDate: null, currency: "TRY", amount,
  ...extra,
});

test("Vadesi geçmiş ve 0/30/31/60/61/90/91 gün sınırları doğru ayrılır", () => {
  const rows = [
    cheque("late", "2026-12-09"),
    cheque("today", "2026-12-10"),
    cheque("day30", "2027-01-09"),
    cheque("day31", "2027-01-10"),
    cheque("day60", "2027-02-08"),
    cheque("day61", "2027-02-09"),
    cheque("day90", "2027-03-10"),
    cheque("day91", "2027-03-11"),
  ];
  const report = summarizeIssuedCheques(companyId, rows, asOf);
  assert.deepEqual(report.counts, {
    total: 8, outstanding: 8, overdue: 1, recordedCleared: 0,
  });
  const summary = report.totals.TRY;
  assert.equal(summary.outstandingCents, BigInt(80000));
  assert.equal(summary.overdueCents, BigInt(10000));
  assert.equal(summary.due30Cents, BigInt(20000));
  assert.equal(summary.due31to60Cents, BigInt(20000));
  assert.equal(summary.due61to90Cents, BigInt(20000));
  assert.equal(summary.laterCents, BigInt(10000));
  assert.equal(report.rows[0].id, "late");
  assert.equal(report.rows[0].daysToDue, -1);
});

test("Kayıtlı kapanış bankaca doğrulama kabul edilmez, ayrı toplamda kalır", () => {
  const report = summarizeIssuedCheques(companyId, [
    cheque("paid", "2026-12-09", "100.00", { clearedDate: "2026-12-08" }),
    cheque("open", "2027-02-01", "600.00"),
  ], asOf);
  assert.equal(report.counts.outstanding, 1);
  assert.equal(report.counts.recordedCleared, 1);
  assert.equal(report.totals.TRY.outstandingCents, BigInt(60000));
  assert.equal(report.totals.TRY.recordedClearedCents, BigInt(10000));
  assert.equal(report.rows.at(-1).status, "cleared_recorded");
});

test("Gelecekteki kapanış tarihi geçmiş rapordaki çek borcunu azaltamaz", () => {
  const rows = [cheque("futurePaid", "2026-12-09", "500.00", {
    clearedDate: "2026-12-12",
  })];
  const before = summarizeIssuedCheques(companyId, rows, asOf);
  const after = summarizeIssuedCheques(companyId, rows, "2026-12-12");
  assert.equal(before.counts.outstanding, 1);
  assert.equal(before.counts.overdue, 1);
  assert.equal(after.counts.outstanding, 0);
  assert.equal(after.counts.recordedCleared, 1);
});

test("Düzenleme tarihi ileri bir çek erken rapora alınmaz", () => {
  const report = summarizeIssuedCheques(companyId, [
    cheque("future", "2027-01-01", "100000.00", { issueDate: "2026-12-11" }),
    cheque("current", "2027-01-01", "50.00"),
  ], asOf);
  assert.equal(report.counts.total, 1);
  assert.equal(report.totals.TRY.outstandingCents, BigInt(5000));
});

test("BAŞBAR, BAŞBAR Yılmaz, TRY, USD ve EUR birbirinden ayrılır", () => {
  const report = summarizeIssuedCheques(companyId, [
    cheque("try", "2026-12-15", "1.500,50"),
    cheque("usd", "2027-01-01", "2.000,00", { currency: "USD" }),
    cheque("eur", "2027-02-05", "300.00", { currency: "EUR" }),
    cheque("differentCompany", "2027-01-01", "1000000.00", {
      companyId: "company-B",
    }),
  ], asOf);
  assert.equal(report.counts.total, 3);
  assert.equal(report.totals.TRY.outstandingCents, BigInt(150050));
  assert.equal(report.totals.USD.outstandingCents, BigInt(200000));
  assert.equal(report.totals.EUR.outstandingCents, BigInt(30000));
});

test("Mükerrer çek ve geçersiz tarih/tutar reddedilir", () => {
  const base = cheque("a", "2027-01-01");
  assert.throws(() => summarizeIssuedCheques(companyId, [base, base], asOf));
  assert.throws(() => summarizeIssuedCheques(companyId, [
    { ...base, dueDate: "2026-02-30" },
  ], asOf));
  assert.throws(() => summarizeIssuedCheques(companyId, [
    { ...base, issueDate: "2027-01-03" },
  ], asOf));
  assert.throws(() => summarizeIssuedCheques(companyId, [
    { ...base, clearedDate: "2026-11-30" },
  ], asOf));
  assert.throws(() => summarizeIssuedCheques(companyId, [
    { ...base, amount: "-100.00" },
  ], asOf));
  assert.throws(() => summarizeIssuedCheques(companyId, [
    { ...base, amount: "0" },
  ], asOf));
  assert.throws(() => summarizeIssuedCheques(companyId, [
    { ...base, currency: "BTC" },
  ], asOf));
  assert.throws(() => summarizeIssuedCheques("", [base], asOf));
});

test("Boş yetkili çek defteri gerçek bakiye iddiası değildir; yalnız sıfır satır", () => {
  const report = summarizeIssuedCheques(companyId, [], asOf);
  assert.equal(report.counts.total, 0);
  assert.equal(report.totals.TRY.outstandingCents, BigInt(0));
  assert.equal(report.totals.USD.outstandingCents, BigInt(0));
});

test("CSV UTF-8, CRLF ve kuruş tutarıyla kayıpsız üretilir", () => {
  const report = summarizeIssuedCheques(companyId, [
    cheque("a", "2027-01-01", "1000.25", {
      reference: "TEST; ÇEK \"özel\"",
    }),
  ], asOf);
  const csv = exportIssuedChequeCsv(report, { "project-A": "BAŞBAR Nüans" });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"BAŞBAR Nüans";"TEST; ÇEK ""özel"""/);
  assert.match(csv, /"1000.25";"due_30";"2026-12-10"/);
  assert.ok(csv.endsWith("\r\n"));
  assert.equal(csv.split("\r\n").filter(Boolean).length, 2);
});

test("Referans/proje Excel formülü tetikleyemeyecek şekilde kaçırılır", () => {
  const report = summarizeIssuedCheques(companyId, [
    cheque("a", "2027-01-01", "30.50", {
      reference: "=HYPERLINK(\"https://example.invalid\",\"x\")",
    }),
    cheque("b", "2027-01-01", "40.50", {
      reference: " \t@SUM(A1:A2)",
      projectId: "project-B",
    }),
  ], asOf);
  const csv = exportIssuedChequeCsv(report, {
    "project-A": "+CMD",
    "project-B": "-CSV-INJECTION",
  });
  assert.match(csv, /"'\+CMD"/);
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /"'-CSV-INJECTION"/);
  assert.match(csv, /"' \t@SUM/);
});

test("CSV dış şirkete ait satır bulursa ihracı durdurur", () => {
  const report = summarizeIssuedCheques(companyId, [
    cheque("a", "2027-01-01"),
  ], asOf);
  report.rows[0].companyId = "company-B";
  assert.throws(() => exportIssuedChequeCsv(report));
});

test("Geçmiş tarihli CSV gelecekteki çek kapanışını gerçekleşmiş gibi göstermez", () => {
  const rows = [
    cheque("later", "2026-12-09", "500.00", { clearedDate: "2026-12-12" }),
    cheque("already", "2026-12-09", "200.00", { clearedDate: "2026-12-08" }),
  ];
  const historical = summarizeIssuedCheques(companyId, rows, asOf);
  assert.equal(historical.counts.outstanding, 1);
  const csv = exportIssuedChequeCsv(historical);
  const laterLine = csv.split("\r\n").find((line) => line.includes("VERILEN-CEK-later"));
  const alreadyLine = csv.split("\r\n").find((line) => line.includes("VERILEN-CEK-already"));
  assert.ok(laterLine);
  assert.ok(alreadyLine);
  assert.ok(laterLine.includes('"2026-12-09";"";"TRY"'));
  assert.ok(alreadyLine.includes('"2026-12-09";"2026-12-08";"TRY"'));
  assert.ok(!csv.includes("2026-12-12"));

  const current = summarizeIssuedCheques(companyId, rows, "2026-12-12");
  assert.equal(current.counts.recordedCleared, 2);
  assert.ok(exportIssuedChequeCsv(current).includes('"2026-12-12";"TRY"'));
});
