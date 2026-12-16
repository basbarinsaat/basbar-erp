import test from "node:test";
import assert from "node:assert/strict";
import {
  eligibleInvoicePaymentSources,
  prepareInvoiceSourceReversal,
  summarizeCounterpartyOpenInvoices,
  validateFinanceInvoiceOverview,
} from "../src/lib/finance-invoice-validation.ts";

const invoice = (id, change = {}) => ({
  id, number: "FTR-" + id,
  account_code: "120.01", party_name: "Örnek Kiracı",
  kind: "customer", issue_date: "2026-12-01", due_date: "2026-12-31",
  amount: "1000.25", allocated: "600.10", remaining: "400.15",
  status: "open", source_reference: "JRN-" + id, ...change,
});
const paymentSource = (id, change = {}) => ({
  id, account_code: "120.01", party_name: "Örnek Kiracı",
  kind: "customer", entry_date: "2026-12-01",
  source_reference: "PMT-" + id, available: "50.25", ...change,
});
const overview = () => ({
  source_row_limit: 20000,
  can_edit: true,
  invoices: [invoice("1")],
  invoice_sources: [],
  payment_sources: [paymentSource("2")],
});

test("Fatura ters kaydı şirket, para birimi ve gösterilen mahsup tutarıyla gönderilir", () => {
  const companyId = "70000000-0000-4000-8000-000000000001";
  const invoiceId = "70000000-0000-4000-8000-000000000002";
  const row = invoice(invoiceId, {
    status: "settled", amount: "9999999999999999.99", allocated: "9999999999999999.99", remaining: "0",
  });
  assert.deepEqual(prepareInvoiceSourceReversal(row, companyId, "USD", " Kaynak fiş hatalı ", true), {
    p_company_id: companyId,
    p_invoice_id: invoiceId,
    p_currency: "USD",
    p_expected_allocated: "9999999999999999.99",
    p_reason: "Kaynak fiş hatalı",
  });
});

test("Fatura ters kaydı açık onay, gerekçe, geçerli kapsam ve kuruş ister", () => {
  const companyId = "70000000-0000-4000-8000-000000000001";
  const row = invoice("70000000-0000-4000-8000-000000000002");
  for (const [candidate, company, currency, reason, confirmed] of [
    [row, companyId, "TRY", "Gerekçe", false],
    [row, companyId, "TRY", " \t\n ", true],
    [row, companyId, "TRY", "x".repeat(501), true],
    [row, companyId, "GBP", "Gerekçe", true],
    [row, "şirket-yok", "TRY", "Gerekçe", true],
    [{ ...row, id: "fatura-yok" }, companyId, "TRY", "Gerekçe", true],
    [{ ...row, status: "reversed" }, companyId, "TRY", "Gerekçe", true],
    [{ ...row, allocated: "4.005" }, companyId, "TRY", "Gerekçe", true],
    [{ ...row, allocated: 12.00 }, companyId, "TRY", "Gerekçe", true],
  ]) {
    assert.throws(() => prepareInvoiceSourceReversal(candidate, company, currency, reason, confirmed));
  }
});

test("Kesin kuruşlu mahsup sonrası kalan fatura borcu doğrulanır", () => {
  const data = overview();
  assert.deepEqual(validateFinanceInvoiceOverview(data), data);
});

test("Faturalar aynı kaynakta tekrar etmez ve ayrık açık/kapanmış durumdadır", () => {
  const data = overview();
  data.invoices.push(invoice("1"));
  assert.throws(() => validateFinanceInvoiceOverview(data), /Fatura kimliği/);
  const settled = overview();
  settled.invoices[0] = invoice("1", {
    allocated: "1000.25", remaining: "0", status: "settled",
  });
  assert.equal(validateFinanceInvoiceOverview(settled).invoices[0].status, "settled");
  settled.invoices[0].remaining = "0.01";
  assert.throws(() => validateFinanceInvoiceOverview(settled), /tutarsız/);
});

test("Eksik veya hatalı fatura/tahsilat para tutarları bloke edilir", () => {
  for (const change of [
    { allocated: "800.00" }, { remaining: "400.14" },
    { amount: "1e3" }, { amount: "1000.001" },
    { allocated: "-1.00" }, { amount: "0" },
    { status: "open", remaining: "0" },
    { issue_date: "2026-02-30" },
    { due_date: "2026-11-30" },
    { kind: "unknown" },
    { account_code: "" },
  ]) {
    const data = overview();
    data.invoices = [invoice("1", change)];
    assert.throws(() => validateFinanceInvoiceOverview(data));
  }
});

test("Ters kayıtta kalan sıfır ama muhasebe alacağı otomatik tahsil edilmiş sayılmaz", () => {
  const reversed = overview();
  reversed.invoices = [invoice("1", {
    allocated: "0", remaining: "0", status: "reversed",
  })];
  assert.equal(validateFinanceInvoiceOverview(reversed)
    .invoices[0].status, "reversed");
});

test("100 kayıt artık tam görülebilir, 20000 üst sınırında eksik rapor engellenir", () => {
  for (const key of ["invoices", "invoice_sources", "payment_sources"]) {
    const report = overview();
    report[key] = Array.from({ length: 100 }, (_, i) =>
      key === "invoices" ? invoice(String(i)) :
      key === "payment_sources" ? paymentSource(String(i)) : {
        ...paymentSource(String(i)), amount: "100.25",
      });
    assert.equal(validateFinanceInvoiceOverview(report)[key].length, 100);
    report[key] = Array.from({ length: 20000 }, (_, i) =>
      key === "invoices" ? invoice(String(i)) :
      key === "payment_sources" ? paymentSource(String(i)) : {
        ...paymentSource(String(i)), amount: "100.25",
      });
    assert.throws(() => validateFinanceInvoiceOverview(report), /20000 kayıt sınırına/);
  }
});

test("Mükerrer mahsup kaynağı, üç ondalık ve negatif kullanılabilir tutar reddedilir", () => {
  const data = overview();
  data.payment_sources.push(paymentSource("2"));
  assert.throws(() => validateFinanceInvoiceOverview(data), /mükerrer/);
  data.payment_sources.pop();
  data.payment_sources[0].available = "1.001";
  assert.throws(() => validateFinanceInvoiceOverview(data));
  data.payment_sources[0].available = "-100";
  assert.throws(() => validateFinanceInvoiceOverview(data));
});

test("Eski production RPC sürümünde 100 satır yanlışlıkla tam kabul edilmez", () => {
  const report = overview();
  delete report.source_row_limit;
  report.invoices = Array.from({ length: 100 }, (_, i) =>
    invoice(String(i)));
  assert.throws(() => validateFinanceInvoiceOverview(report), /100 kayıt sınırına/);
  report.invoices.pop();
  assert.equal(validateFinanceInvoiceOverview(report).invoices.length, 99);
});

test("Bilinmeyen sunucu kaynak sınırı veya sahte sürüm bilgisi reddedilir", () => {
  const r = overview();
  r.source_row_limit = 1000000;
  assert.throws(() => validateFinanceInvoiceOverview(r), /sunucu sürümü/);
});

test("Cari açık faturalar mahsup sonrası tam kuruşla ve sadece seçili hesap için toplanır", () => {
  const report = overview();
  report.invoices = [
    invoice("large", { amount: "9999999999999999.99", allocated: "0.00", remaining: "9999999999999999.99" }),
    invoice("late", { status: "overdue", due_date: "2026-12-13" }),
    invoice("other", { account_code: "120.02" }),
    invoice("settled", { status: "settled", remaining: "0", allocated: "1000.25" }),
    invoice("reversed", { status: "reversed", remaining: "0", allocated: "0" }),
  ];
  const rows = validateFinanceInvoiceOverview(report).invoices;
  const result = summarizeCounterpartyOpenInvoices(rows, { code: "120.01", kind: "customer" });
  assert.deepEqual(result.rows.map(({ id }) => id), ["late", "large"]);
  assert.equal(result.totalCents, 1000000000000040014n);
  assert.equal(result.overdueCents, 40015n);
  assert.throws(() => summarizeCounterpartyOpenInvoices(rows, { code: "120.01", kind: "supplier" }),
    /Cari hesap türü/);
});

test("Yanlış cari türündeki ödeme kaynağı faturaya bağlanabilir görünmez", () => {
  const selected = invoice("target");
  const sources = [
    paymentSource("good"),
    paymentSource("wrong-kind", { kind: "supplier" }),
    paymentSource("wrong-account", { account_code: "320.01" }),
  ];
  assert.deepEqual(eligibleInvoicePaymentSources(selected, sources).map(s => s.id), ["good"]);
  assert.deepEqual(eligibleInvoicePaymentSources(
    invoice("supplier", { kind: "supplier" }), sources,
  ).map(s => s.id), ["wrong-kind"]);
});
