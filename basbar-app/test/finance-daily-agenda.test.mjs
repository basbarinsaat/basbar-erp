import test from "node:test";
import assert from "node:assert/strict";
import { summarizeDailyInvoices } from "../src/lib/finance-daily-agenda.ts";

const today = "2026-12-15";
const invoice = (id, change = {}) => ({
  id, number: `F-${id}`, account_code: "120.01", party_name: "Örnek cari",
  kind: "customer", issue_date: "2026-12-01", due_date: today,
  amount: "12.34", allocated: "0.01", remaining: "12.33", status: "open",
  source_reference: `FIŞ-${id}`, ...change,
});
const overview = (invoices) => ({ can_edit: false, invoices, invoice_sources: [], payment_sources: [] });

test("Alacak ve borç günlük gündemi aynı günü, gecikmeyi ve vade sınırlarını ayırır", () => {
  const report = summarizeDailyInvoices(overview([
    invoice("30", { due_date: "2027-01-14", kind: "supplier" }),
    invoice("late", { due_date: "2026-12-14", status: "overdue" }),
    invoice("today", { kind: "supplier" }), invoice("7", { due_date: "2026-12-22" }),
    invoice("31", { due_date: "2027-01-15" }),
    invoice("settled", { allocated: "12.34", remaining: "0", status: "settled" }),
    invoice("reversed", { remaining: "0", status: "reversed" }),
  ]), today);
  assert.deepEqual(report.rows.map(({ id }) => id), ["late", "today", "7", "30"]);
  assert.equal(report.amounts.customer.overdue.cents, 1233n);
  assert.equal(report.amounts.supplier.today.cents, 1233n);
  assert.equal(report.amounts.customer.next7.count, 1);
  assert.equal(report.amounts.supplier.next30.count, 1);
});

test("Mali gündem kuruş hassasiyetini korur ve eksik fatura kaynağını durdurur", () => {
  const report = summarizeDailyInvoices(overview([
    invoice("large", { amount: "9999999999999999.99", allocated: "0.00", remaining: "9999999999999999.99" }),
    invoice("one", { amount: "0.01", allocated: "0.00", remaining: "0.01" }),
  ]), today);
  assert.equal(report.amounts.customer.today.cents, 1000000000000000000n);
  assert.throws(() => summarizeDailyInvoices(overview(Array.from({ length: 100 }, (_, i) => invoice(String(i)))), today));
  assert.throws(() => summarizeDailyInvoices(overview([]), "2026-02-30"));
});
