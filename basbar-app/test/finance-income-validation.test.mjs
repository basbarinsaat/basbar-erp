import test from "node:test";
import assert from "node:assert/strict";
import {
  validateIncomeReport,
  exportIncomeReportCsv,
} from "../src/lib/finance-income-validation.ts";

const args = ["TRY", "2026-12-01", "2026-12-11"];
const normal = () => ({
  entry_count: 2,
  revenue: "1000.25",
  expense: "200.75",
  result: "799.50",
  unclassified: [],
  rows: [
    { code: "600", name: "Satışlar", kind: "revenue", amount: "1000.25" },
    { code: "770", name: "Giderler", kind: "expense", amount: "200.75" },
  ],
});
test("Gelir eksi gider dönemi birebir kuruş tutarına mutabık olmalı", () => {
  const report = normal();
  assert.deepEqual(validateIncomeReport(report, ...args), report);
});

test("Sınıflandırılmamış muhasebe hesabı varken kesin dönem kârı görünmez", () => {
  const report = normal();
  report.unclassified = ["999"];
  report.result = null;
  assert.equal(validateIncomeReport(report, ...args).result, null);
  report.result = "799.50";
  assert.throws(() => validateIncomeReport(report, ...args), /Sınıflandırılmamış/);
});

test("Maliyet iadesi ve ters gelir kaydı gibi negatif hesap toplamları korunabilir", () => {
  const report = {
    entry_count: 1, revenue: "-200.00", expense: "-50.00",
    result: "-150.00", unclassified: [],
    rows: [
      { code: "600", name: "İade Gelir", kind: "revenue", amount: "-200.00" },
      { code: "770", name: "Gider İadesi", kind: "expense", amount: "-50.00" },
    ],
  };
  assert.equal(validateIncomeReport(report, ...args).result, "-150.00");
});

test("Sahte sonuç, eksik satır, tekrar kod ve bozuk dönemi durdurur", () => {
  const changes = [
    (r) => { r.result = "799.51"; },
    (r) => { r.revenue = "1000.24"; },
    (r) => { r.rows[0].amount = "1000.251"; },
    (r) => { r.rows[1].code = "600"; },
    (r) => { r.rows[0].kind = "asset"; },
    (r) => { r.unclassified = ["600"]; r.result = null; },
    (r) => { r.entry_count = -1; },
  ];
  for (const change of changes) {
    const r = normal(); change(r);
    assert.throws(() => validateIncomeReport(r, ...args));
  }
  assert.throws(() => validateIncomeReport(normal(), "BTC", args[1], args[2]));
  assert.throws(() => validateIncomeReport(normal(), "TRY", "2026-02-30", args[2]));
});

test("Boş dönem gelir veya kâr uydurmaz", () => {
  const noRecords = {
    entry_count: 0, revenue: "0", expense: "0",
    result: null, unclassified: [], rows: [],
  };
  assert.equal(validateIncomeReport(noRecords, ...args).result, null);
  noRecords.result = "0";
  assert.throws(() => validateIncomeReport(noRecords, ...args));
});

test("Dönem gelir/gider CSV'si tehlikeli hesap isimlerini formül olarak çalıştırmaz", () => {
  const report = normal();
  report.rows[0].name = '=HYPERLINK("https://example.invalid","x")';
  const csv = exportIncomeReportCsv(report, ...args);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
  assert.match(csv, /"DÖNEM SONUCU";"799\.50";"MALİ FİŞLERDEN"/);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 6);
});

test("Sınıflandırılmamış fişler CSV'de sahte kâr yaratmaz", () => {
  const report = normal();
  report.unclassified = ["999"];
  report.result = null;
  const csv = exportIncomeReportCsv(report, ...args);
  assert.match(csv, /DÖNEM SONUCU HESAPLANAMAZ/);
  assert.match(csv, /"BELİRLENEMEDİ";"KESİN SONUÇ YOK"/);
  assert.equal(csv.split("\r\n").filter(Boolean).length, 7);
  report.result = "799.50";
  assert.throws(() => exportIncomeReportCsv(report, ...args));
});
