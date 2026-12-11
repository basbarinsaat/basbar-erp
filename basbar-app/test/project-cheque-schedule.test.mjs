import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProjectChequeSchedule,
  exportProjectChequeScheduleCsv,
} from "../src/lib/project-cheque-schedule.ts";

const asOf = "2026-12-10";
const cheque = (id, dueDate, extra = {}) => ({
  id, documentId: "invoice-1", date: "2026-12-01",
  kind: "cheque", amount: "100.25", dueDate,
  clearedDate: null, reference: "CEK-" + id,
  ...extra,
});

test("Takvim dilimleri çakışmaz, açık çek tutarıyla mutabık kalır", () => {
  const dates = [
    ["late", "2026-12-09", "overdue"],
    ["day0", "2026-12-10", "due_0_7"],
    ["day7", "2026-12-17", "due_0_7"],
    ["day8", "2026-12-18", "due_8_30"],
    ["day30", "2027-01-09", "due_8_30"],
    ["day31", "2027-01-10", "due_31_60"],
    ["day60", "2027-02-08", "due_31_60"],
    ["day61", "2027-02-09", "due_61_90"],
    ["day90", "2027-03-10", "due_61_90"],
    ["day91", "2027-03-11", "due_after_90"],
  ];
  const report = buildProjectChequeSchedule(
    dates.map(([id, dueDate]) => cheque(id, dueDate)), asOf);
  assert.equal(report.rows.length, 10);
  assert.equal(report.totalCents, 100250n);
  for (const [id, , expected] of dates) {
    assert.equal(report.rows.find((row) => row.id === id).bucket, expected);
  }
  assert.deepEqual(report.rows.map((row) => row.id), dates.map(([id]) => id));
  assert.equal(Object.values(report.bucketTotals)
    .reduce((sum, amount) => sum + amount, 0n), report.totalCents);
});

test("Gelecek tarihli düzenleme ve gelecekte kapanmış çek geçmiş rapora doğru girer", () => {
  const rows = [
    cheque("not-yet", "2027-01-20", { date: "2026-12-11" }),
    cheque("future-close", "2026-12-09", { clearedDate: "2026-12-12" }),
    cheque("closed", "2026-12-09", { clearedDate: "2026-12-08" }),
    { ...cheque("bank", "2026-12-09"), kind: "bank" },
  ];
  const before = buildProjectChequeSchedule(rows, asOf);
  const after = buildProjectChequeSchedule(rows, "2026-12-12");
  assert.deepEqual(before.rows.map((row) => row.id), ["future-close"]);
  assert.deepEqual(after.rows.map((row) => row.id), ["not-yet"]);
});

test("CSV Türkçe ve kuruş doğru, Excel formülü metin olarak emniyetli", () => {
  const report = buildProjectChequeSchedule([
    cheque("x", "2026-12-15", {
      reference: '=HYPERLINK("https://example.invalid","x")',
      documentId: " +SUM(A1)",
      amount: "1.500,75",
    }),
  ], asOf);
  const csv = exportProjectChequeScheduleCsv(report);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.endsWith("\r\n"));
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
  assert.match(csv, /"' \+SUM\(A1\)"/);
  assert.match(csv, /"1500\.75";"due_0_7";"2026-12-10";"DOĞRULANMADI"/);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 2);
});

test("Bozuk veya mükerrer çekler ve uygunsuz rapor tarihi reddedilir", () => {
  const base = cheque("x", "2026-12-15");
  assert.throws(() => buildProjectChequeSchedule([base, base], asOf));
  assert.throws(() => buildProjectChequeSchedule([{ ...base, amount: "-1.00" }], asOf));
  assert.throws(() => buildProjectChequeSchedule([{ ...base, dueDate: "2026-11-30" }], asOf));
  assert.throws(() => buildProjectChequeSchedule([{ ...base, clearedDate: "2026-11-30" }], asOf));
  assert.throws(() => buildProjectChequeSchedule([base], "2026-02-30"));
  const report = buildProjectChequeSchedule([base], asOf);
  assert.throws(() => exportProjectChequeScheduleCsv({
    ...report,
    rows: [{ ...report.rows[0], amountCents: -100n }],
  }));
});
