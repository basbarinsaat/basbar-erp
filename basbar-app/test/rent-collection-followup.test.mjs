import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRentFollowupReport,
  exportRentFollowupCsv,
  exportRentMaturityCsv,
} from "../src/lib/rent-collection-followup.ts";

const asOf = "2026-12-11";
const item = (id, due_date, extra = {}) => ({
  accrual_id: id, tenant_name: "Örnek Kiracı", property_name: "Örnek Daire",
  due_date, currency: "TRY", remaining_amount: "100.25", ...extra,
});

test("Gecikmiş / 0-7 / 8-30 / 31-60 / 61-90 / 91-365 / sonrası vade sınırlamaları", () => {
  const cases = [
    ["late", "2026-12-10", "overdue"],
    ["today", "2026-12-11", "due_today_7"],
    ["day7", "2026-12-18", "due_today_7"],
    ["day8", "2026-12-19", "due_8_30"],
    ["day30", "2027-01-10", "due_8_30"],
    ["day31", "2027-01-11", "due_31_60"],
    ["day60", "2027-02-09", "due_31_60"],
    ["day61", "2027-02-10", "due_61_90"],
    ["day90", "2027-03-11", "due_61_90"],
    ["day91", "2027-03-12", "due_91_365"],
    ["day365", "2027-12-11", "due_91_365"],
    ["day366", "2027-12-12", "later"],
  ];
  const report = buildRentFollowupReport(cases.map(
    ([id, due]) => item(id, due)), asOf, "TRY");
  assert.equal(report.rows.length, 12);
  assert.equal(report.totalCents, 120300n);
  assert.equal(report.overdueCents, 10025n);
  assert.equal(report.dueNext7Cents, 20050n);
  for (const [id, , bucket] of cases) {
    assert.equal(report.rows.find((row) => row.accrualId === id).bucket, bucket);
  }
  assert.equal(Object.values(report.bucketTotals)
    .reduce((sum, amount) => sum + amount, 0n), report.totalCents);
});

test("Açık borçlar para birimine göre ayrılır ve kuruş hassasiyeti korunur", () => {
  const report = buildRentFollowupReport([
    item("try", "2026-12-01", { remaining_amount: 0.01 }),
    item("usd", "2026-12-01", { currency: "USD", remaining_amount: 100000 }),
    item("eur", "2026-12-01", { currency: "EUR", remaining_amount: 50000 }),
  ], asOf, "TRY");
  assert.equal(report.rows.length, 1);
  assert.equal(report.totalCents, 1n);
  assert.equal(report.excludedOtherCurrencies, 2);
});

test("Eksik veya tekrarlanan veri sessizce sıfıra çevrilmez", () => {
  const valid = item("a", "2026-12-01");
  for (const row of [
    { ...valid, due_date: "2026-02-30" },
    { ...valid, remaining_amount: "-100" },
    { ...valid, remaining_amount: 0 },
    { ...valid, remaining_amount: null },
    { ...valid, remaining_amount: 12.3456 },
    { ...valid, tenant_name: "" },
    { ...valid, property_name: null },
    { ...valid, currency: "BTC" },
  ]) {
    assert.throws(() => buildRentFollowupReport([row], asOf, "TRY"));
  }
  assert.throws(() => buildRentFollowupReport([valid, valid], asOf, "TRY"),
    /Mükerrer/);
  assert.throws(() => buildRentFollowupReport([valid], "2026-02-30", "TRY"));
  assert.throws(() => buildRentFollowupReport([valid], asOf, "BTC"));
});

test("CSV güvenli formül kaçışıyla yalnız gecikmiş ve 7 günlük takip belgelerini aktarır", () => {
  const report = buildRentFollowupReport([
    item("late", "2026-12-10", {
      tenant_name: '=HYPERLINK("https://example.invalid","x")',
      remaining_amount: "1.500,75",
    }),
    item("day7", "2026-12-18", { property_name: "+SUM(A1)" }),
    item("day8", "2026-12-19"),
  ].map((x) => ({ ...x, remaining_amount: x.remaining_amount === "1.500,75"
      ? "1500.75" : x.remaining_amount })), asOf, "TRY");
  const csv = exportRentFollowupCsv(report);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.equal(csv.split("\r\n").filter(Boolean).length, 3);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
  assert.match(csv, /"'\+SUM\(A1\)"/);
  assert.match(csv, /"1500\.75"/);
  assert.match(csv, /BANKA TEYİDİ YOK/);
  assert.ok(!csv.includes('"day8"'));
  assert.ok(!csv.includes("TAHSİL EDİLDİ"));
});

test("CSV dışa aktarmada değiştirilmiş gün, vade, bakiye ve toplam reddedilir", () => {
  const source = [item("a", "2026-12-10")];
  const mutated = [
    (r) => { r.rows[0].daysToDue = 0; },
    (r) => { r.rows[0].bucket = "later"; },
    (r) => { r.rows[0].amountCents = -1n; },
    (r) => { r.totalCents += 1n; },
    (r) => { r.bucketTotals.overdue += 1n; },
  ];
  for (const edit of mutated) {
    const r = buildRentFollowupReport(source, asOf, "TRY");
    edit(r);
    assert.throws(() => exportRentFollowupCsv(r));
  }
});

test("Tüm açık kira tahakkuklarının vade envanteri 30/60/90/365 dilimlerini CSV'ye aktarır", () => {
  const rows = [
    item("late", "2026-12-10", { tenant_name: '=1+2' }),
    item("today", "2026-12-11"),
    item("day8", "2026-12-19"),
    item("day31", "2027-01-11"),
    item("day61", "2027-02-10"),
    item("day91", "2027-03-12"),
    item("day366", "2027-12-12"),
  ];
  const report = buildRentFollowupReport(rows, asOf, "TRY");
  const csv = exportRentMaturityCsv(report);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 8);
  for (const row of rows) assert.ok(csv.includes('"' + row.accrual_id + '"'));
  assert.match(csv, /"'=1\+2"/);
  assert.match(csv, /"91 – 365 gün"/);
  assert.match(csv, /"365 günden sonra"/);
  assert.match(csv, /"MANUEL İNCELEME"/);
  assert.match(csv, /BANKA TEYİDİ YOK/);
  report.totalCents += 1n;
  assert.throws(() => exportRentMaturityCsv(report), /uyuşmuyor/);
});
