import test from "node:test";
import assert from "node:assert/strict";
import { validateManagementReport, validateManagementReportSource } from "../src/lib/management-rent-validation.ts";

const summary = () => ({
  properties: { total: 10, rented: 8, vacant: 2 },
  contracts: { ending_30_days: 1 },
  financials: [
    {
      currency: "TRY", month_gross_accrual: 200000.50,
      month_collections: 100000.25, total_receivable: 500000.75,
      overdue_receivable: 200000.50,
    },
    {
      currency: "USD", month_gross_accrual: 500.25,
      month_collections: 100.00, total_receivable: 1000.25,
      overdue_receivable: 500.25,
    },
  ],
});
const risks = () => [
  {
    tenant_id: "tenant-1", tenant_name: "Kiracı A",
    currency: "TRY", overdue_receivable: 1000.25, max_overdue_days: 15,
  },
  {
    tenant_id: "tenant-1", tenant_name: "Kiracı A",
    currency: "USD", overdue_receivable: 200.25, max_overdue_days: 10,
  },
];

test("Yetkili şirket yönetim raporu para birimleri ve kiracı riskleri ayrı kalır", () => {
  const r = validateManagementReport(summary(), risks());
  assert.equal(r.summary.properties.total, 10);
  assert.equal(r.summary.financials.length, 2);
  assert.equal(r.risks.length, 2);
  assert.equal(r.risks[0].currency, "TRY");
  assert.equal(r.risks[1].currency, "USD");
});

test("Mükerrer para birimi veya kiracı/para birimi riski reddedilir", () => {
  const duplicatedFinancial = summary();
  duplicatedFinancial.financials[1].currency = "TRY";
  assert.throws(() => validateManagementReport(duplicatedFinancial, risks()));
  const duplicatedRisk = [...risks(), risks()[0]];
  assert.throws(() => validateManagementReport(summary(), duplicatedRisk), /mükerrer/);
});

test("Bakiye, oran ve taşınmaz adetleri hatalıysa sahte yönetici sonucu gösterilmez", () => {
  const edits = [
    (s) => { s.financials[0].total_receivable = -1; },
    (s) => { s.financials[0].overdue_receivable = 900000; },
    (s) => { s.financials[0].month_gross_accrual = Number.NaN; },
    (s) => { s.financials[0].month_collections = Number.POSITIVE_INFINITY; },
    (s) => { s.financials[0].month_collections = 1.001; },
    (s) => { s.properties.total = 5; },
    (s) => { s.properties.rented = -1; },
    (s) => { s.contracts.ending_30_days = 1.4; },
  ];
  for (const edit of edits) {
    const s = summary(); edit(s);
    assert.throws(() => validateManagementReport(s, risks()));
  }
});

test("Kiracı raporunda güvensiz isim, gecikme veya para birimi reddedilir", () => {
  for (const mutation of [
    { tenant_name: "" },
    { tenant_name: "\n=SUM(A1)" },
    { currency: "BTC" },
    { overdue_receivable: -1 },
    { overdue_receivable: 1.123 },
    { max_overdue_days: -1 },
    { tenant_id: "" },
  ]) {
    assert.throws(() => validateManagementReport(
      summary(), [{ ...risks()[0], ...mutation }],
    ));
  }
});

test("Boş rapor geçerli olabilir; yanlış biçimlendirilmiş RPC gövdesi olamaz", () => {
  assert.equal(validateManagementReport({
    properties: { total: 0, rented: 0, vacant: 0 },
    contracts: { ending_30_days: 0 },
    financials: [],
  }, []).risks.length, 0);
  assert.throws(() => validateManagementReport(null, []));
  assert.throws(() => validateManagementReport(summary(), null));
});

test("Kiracı riski şirketin genel gecikmiş alacağını aşamaz", () => {
  const broken = summary();
  broken.financials[0].overdue_receivable = 500.00;
  assert.throws(() => validateManagementReport(broken, risks()), /şirket gecikmiş alacak/);

  const missing = summary();
  missing.financials = missing.financials.filter((item) => item.currency !== "USD");
  assert.throws(() => validateManagementReport(missing, risks()), /şirket gecikmiş alacak/);

  const valid = summary();
  valid.financials[0].overdue_receivable = 1000.25;
  assert.equal(validateManagementReport(valid, risks()).risks.length, 2);
});


test("Yönetici raporu şirketi, İstanbul günü ve aylık dönem sınırları doğrulanır", () => {
  const source = {
    ...summary(),
    company_id: "company-A",
    report_date: "2026-12-11",
    month_start: "2026-12-01",
    month_end: "2026-12-31",
  };
  assert.equal(validateManagementReportSource(source, "company-A", "2026-12-11"), "2026-12-11");
  assert.equal(validateManagementReportSource({
    ...source, report_date: "2026-12-10",
  }, "company-A", "2026-12-11"), "2026-12-10");
  assert.throws(() => validateManagementReportSource(source, "company-B", "2026-12-11"), /şirketi/);
  assert.throws(() => validateManagementReportSource({
    ...source, report_date: "2026-12-09",
  }, "company-A", "2026-12-11"), /tarihi/);
  assert.throws(() => validateManagementReportSource({
    ...source, report_date: "2026-12-12",
  }, "company-A", "2026-12-11"), /tarihi/);
  assert.throws(() => validateManagementReportSource({
    ...source, month_end: "2026-12-30",
  }, "company-A", "2026-12-11"), /sınırı/);
  assert.throws(() => validateManagementReportSource({
    ...source, month_start: "2026-11-01",
  }, "company-A", "2026-12-11"), /sınırı/);
  assert.throws(() => validateManagementReportSource(null, "company-A", "2026-12-11"), /şirketi/);
});
