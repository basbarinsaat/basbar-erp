import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeReceivedInstruments,
  exportReceivedInstrumentsCsv,
} from "../src/lib/received-instruments.ts";

const companyId = "company-A";
const asOf = "2026-12-10";
const instrument = (id, dueDate, extra = {}) => ({
  id, companyId, kind: "received_cheque",
  reference: "ALINAN-" + id,
  counterparty: "Örnek müşteri",
  issueDate: "2026-12-01", dueDate,
  currency: "TRY", amount: "100.25",
  ...extra,
});

test("Alınan çek ve senetler ayrı, para birimleri ve vade dilimleri bağımsız", () => {
  const items = [
    instrument("late", "2026-12-09"),
    instrument("day0", "2026-12-10"),
    instrument("day30", "2027-01-09"),
    instrument("day31", "2027-01-10", { kind: "received_note" }),
    instrument("day60", "2027-02-08", { kind: "received_note" }),
    instrument("day61", "2027-02-09"),
    instrument("day90", "2027-03-10"),
    instrument("day91", "2027-03-11", { currency: "USD" }),
    instrument("eur", "2027-01-01", { currency: "EUR", amount: "200.00" }),
    instrument("foreign", "2026-12-09", {
      companyId: "company-B", amount: "10000000.00",
    }),
  ];
  const r = summarizeReceivedInstruments(companyId, items, asOf);
  assert.equal(r.instrumentCount, 9);
  assert.equal(r.overdueCount, 1);
  assert.equal(r.totals.TRY.totalCents, 70175n);
  assert.equal(r.totals.TRY.chequeCents, 50125n);
  assert.equal(r.totals.TRY.noteCents, 20050n);
  assert.equal(r.totals.TRY.overdueCents, 10025n);
  assert.equal(r.totals.TRY.due30Cents, 20050n);
  assert.equal(r.totals.TRY.due31to60Cents, 20050n);
  assert.equal(r.totals.TRY.due61to90Cents, 20050n);
  assert.equal(r.totals.USD.laterCents, 10025n);
  assert.equal(r.totals.EUR.due30Cents, 20000n);
});

test("Henüz düzenlenmemiş alınan çek vade raporuna erken alınmaz", () => {
  const r = summarizeReceivedInstruments(companyId, [
    instrument("future", "2027-01-01", { issueDate: "2026-12-11" }),
    instrument("current", "2027-01-01"),
  ], asOf);
  assert.equal(r.instrumentCount, 1);
  assert.equal(r.rows[0].id, "current");
});

test("İleri tarihli ve bozuk kayıtlar ile mükerrer kimlikler kontrol edilir", () => {
  const item = instrument("x", "2027-01-01");
  assert.throws(() => summarizeReceivedInstruments(companyId, [item, item], asOf));
  assert.throws(() => summarizeReceivedInstruments(companyId, [
    { ...item, amount: "0" },
  ], asOf));
  assert.throws(() => summarizeReceivedInstruments(companyId, [
    { ...item, amount: "-1.00" },
  ], asOf));
  assert.throws(() => summarizeReceivedInstruments(companyId, [
    { ...item, currency: "BTC" },
  ], asOf));
  assert.throws(() => summarizeReceivedInstruments(companyId, [
    { ...item, dueDate: "2026-11-30" },
  ], asOf));
  assert.throws(() => summarizeReceivedInstruments(companyId, [
    { ...item, kind: "issued_cheque" },
  ], asOf));
  assert.throws(() => summarizeReceivedInstruments("", [item], asOf));
});

test("Alınan çek senet CSV dosyası sahte tahsilat üretmez ve formülleri engeller", () => {
  const r = summarizeReceivedInstruments(companyId, [
    instrument("x", "2027-01-01", {
      reference: '=HYPERLINK("https://example.invalid","x")',
      counterparty: " +CMD",
      amount: "1.500,75",
    }),
  ], asOf);
  const csv = exportReceivedInstrumentsCsv(r);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
  assert.match(csv, /"' \+CMD"/);
  assert.match(csv, /"1500\.75";"due_0_30";"2026-12-10";"DOĞRULANMADI"/);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 2);
  assert.ok(!csv.includes("TAHSİL EDİLDİ"));
  r.rows[0].companyId = "company-B";
  assert.throws(() => exportReceivedInstrumentsCsv(r));
});

test("Alınan çekler verilen proje çeklerini azaltmaz; rapor yalnız alınanları toplar", () => {
  const report = summarizeReceivedInstruments(companyId, [
    instrument("c", "2027-01-01", { amount: "100000.00" }),
    instrument("s", "2027-02-01", {
      kind: "received_note", amount: "50000.00",
    }),
  ], asOf);
  assert.equal(report.totals.TRY.totalCents, 15000000n);
  assert.equal(report.totals.TRY.chequeCents, 10000000n);
  assert.equal(report.totals.TRY.noteCents, 5000000n);
});
