import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeReceivedInstruments,
  exportReceivedInstrumentsCsv,
  exportReceivedInstrumentFollowupCsv,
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

test("CSV çıktısı değiştirilmiş vade dilimini, kuruşu veya alt toplamları reddeder", () => {
  const rows = [instrument("1", "2026-12-10", { amount: "100.25" })];
  const report = summarizeReceivedInstruments(companyId, rows, asOf);
  const valid = exportReceivedInstrumentsCsv(report);
  assert.ok(valid.includes('"100.25";"due_0_30"'));
  report.rows[0].bucket = "overdue";
  assert.throws(() => exportReceivedInstrumentsCsv(report), /vade bilgisi/);
  report.rows[0].bucket = "due_0_30";
  report.rows[0].amountCents += 1n;
  assert.throws(() => exportReceivedInstrumentsCsv(report), /vade bilgisi/);
  report.rows[0].amountCents -= 1n;
  report.totals.TRY.chequeCents += 1n;
  assert.throws(() => exportReceivedInstrumentsCsv(report), /ara toplamları/);
});

test("Geçmiş raporda düzenlenmemiş çek sonradan CSV içine eklenemez", () => {
  const report = summarizeReceivedInstruments(companyId, [
    instrument("past", "2027-01-01"),
  ], asOf);
  report.rows.push({
    ...report.rows[0],
    id: "future",
    issueDate: "2026-12-11",
  });
  report.instrumentCount = 2;
  assert.throws(() => exportReceivedInstrumentsCsv(report));
});

test("Aynı belge türündeki farklı kimlikli referanslar iki kez alacak sayılmaz", () => {
  const first = instrument("first", "2027-01-01", { reference: "ÇEK-İ" });
  const sameReference = instrument("second", "2027-02-01", { reference: "çek-i" });
  assert.throws(() =>
    summarizeReceivedInstruments(companyId, [first, sameReference], asOf),
  /referansı.*tekrarlanıyor/);
  const differentKind = {
    ...sameReference, kind: "received_note",
  };
  const report = summarizeReceivedInstruments(companyId, [first, differentKind], asOf);
  assert.equal(report.instrumentCount, 2);
  assert.equal(report.totals.TRY.totalCents, 20050n);
});

test("Alınan çek/senet taslağı 500 belgeyi aşarsa finans raporu durdurulur", () => {
  const rows = Array.from({ length: 501 }, (_, i) => instrument(
    "entry-" + i, "2027-01-01", { reference: "CHQ-" + i },
  ));
  assert.throws(() => summarizeReceivedInstruments(companyId, rows, asOf), /sınırı/);
  assert.equal(summarizeReceivedInstruments(
    companyId, rows, asOf, 20000,
  ).instrumentCount, 501);
  assert.equal(summarizeReceivedInstruments(
    companyId, rows.slice(0, 500), asOf,
  ).instrumentCount, 500);
});

test("Diğer şirketin kalabalık portföyü bu şirketin 500 limitini tüketmez", () => {
  const foreign = Array.from({ length: 501 }, (_, i) => instrument(
    "B-" + i, "2027-02-01", {
      companyId: "company-B", reference: "B-REF-" + i,
    },
  ));
  const local = instrument("A-1", "2027-01-01");
  const result = summarizeReceivedInstruments(companyId, [...foreign, local], asOf);
  assert.equal(result.instrumentCount, 1);
  assert.equal(result.totals.TRY.totalCents, 10025n);
});

test("Alınan çek ve senetlerde 0–7 gün yaklaşan vade ayrı, toplamla çakışmadan izlenir", () => {
  const report = summarizeReceivedInstruments(companyId, [
    instrument("late", "2026-12-09"),
    instrument("today", "2026-12-10"),
    instrument("day7", "2026-12-17"),
    instrument("day8", "2026-12-18", { kind: "received_note" }),
    instrument("future", "2026-12-17", { issueDate: "2026-12-11" }),
  ], asOf);
  assert.equal(report.instrumentCount, 4);
  assert.equal(report.overdueCount, 1);
  assert.equal(report.dueNext7Count, 2);
  assert.equal(report.totals.TRY.due7Cents, 20050n);
  assert.equal(report.totals.TRY.due30Cents, 30075n);
  assert.equal(report.totals.TRY.totalCents, 40100n);
  const tampered = { ...report, dueNext7Count: 5 };
  assert.throws(() => exportReceivedInstrumentsCsv(tampered), /tutarsız/);
});

test("Takip CSV'si yalnız gecikmiş ve yedi gün içinde vadesi gelen belgeleri ayırır", () => {
  const report = summarizeReceivedInstruments(companyId, [
    instrument("past", "2026-12-09", { reference: '=PAY("danger")' }),
    instrument("today", "2026-12-10"),
    instrument("seven", "2026-12-17", { currency: "USD" }),
    instrument("eight", "2026-12-18", { currency: "EUR" }),
  ], asOf);
  const csv = exportReceivedInstrumentFollowupCsv(report);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.equal(csv.split("\r\n").filter(Boolean).length, 4);
  assert.match(csv, /VADESİ GEÇMİŞ/);
  assert.match(csv, /7 GÜN İÇİNDE/);
  assert.match(csv, /"'=PAY\(""danger""\)"/);
  assert.match(csv, /HENÜZ PLANLANMADI/);
  assert.match(csv, /DOĞRULANMADI/);
  assert.ok(!csv.includes("ALINAN-eight"));
  report.totals.TRY.totalCents += 1n;
  assert.throws(() => exportReceivedInstrumentFollowupCsv(report), /tutarsız/);
});

test("Takip edilecek belge yoksa yalnızca açıklamalı başlıklı CSV oluşturulur", () => {
  const r = summarizeReceivedInstruments(companyId, [
    instrument("future", "2027-02-10"),
  ], asOf);
  const csv = exportReceivedInstrumentFollowupCsv(r);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 1);
});
