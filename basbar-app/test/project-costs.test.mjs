import test from "node:test";
import assert from "node:assert/strict";
import { summarizeProjectCosts } from "../src/lib/project-costs.ts";

const cost = (amount = "1000000.00") => ({
  id: "inv1",
  kind: "invoice",
  date: "2026-01-01",
  reference: "F-001",
  description: "Taşeron hakediş",
  amount,
});

const bank = {
  id: "bank1",
  documentId: "inv1",
  kind: "bank",
  amount: "400000.00",
  date: "2026-01-15",
  reference: "HAVALE-1",
};

const cheque = {
  id: "cheque1",
  documentId: "inv1",
  kind: "cheque",
  amount: "600000.00",
  date: "2026-01-15",
  dueDate: "2026-04-15",
  clearedDate: null,
  reference: "ÇEK-1",
};

test("Verilen çek maliyettir, banka ödemesi olmadan nakit çıkışına girmez", () => {
  const summary = summarizeProjectCosts([cost()], [bank, cheque], "2026-02-01");
  assert.equal(summary.committedCents, 100_000_000n);
  assert.equal(summary.disbursedCents, 40_000_000n);
  assert.equal(summary.outstandingCents, 60_000_000n);
  assert.equal(summary.unpaidChequeCents, 60_000_000n);
  assert.equal(summary.uncoveredCents, 0n);
  assert.equal(summary.chequeDueNext90Cents, 60_000_000n);
});

test("Ödenen çek yalnız nakdi artırır; maliyeti ikinci kez artırmaz", () => {
  const settled = { ...cheque, clearedDate: "2026-04-16" };
  const before = summarizeProjectCosts([cost()], [bank, settled], "2026-04-15");
  const after = summarizeProjectCosts([cost()], [bank, settled], "2026-04-16");
  assert.equal(before.disbursedCents, 40_000_000n);
  assert.equal(before.unpaidChequeCents, 60_000_000n);
  assert.equal(after.disbursedCents, 100_000_000n);
  assert.equal(after.committedCents, 100_000_000n);
  assert.equal(after.outstandingCents, 0n);
  assert.equal(after.unpaidChequeCents, 0n);
});

test("Ödenmemiş fatura maliyete girer, nakit çıkışına girmez", () => {
  const summary = summarizeProjectCosts([cost("200000.00")], [], "2026-12-01");
  assert.equal(summary.committedCents, 20_000_000n);
  assert.equal(summary.disbursedCents, 0n);
  assert.equal(summary.uncoveredCents, 20_000_000n);
});

test("Faturasız belgeli nakit gider bir kez maliyet, bir kez ödeme olur", () => {
  const doc = { ...cost("50000.00"), kind: "cash_expense" };
  const payment = { ...bank, kind: "cash", amount: "50000.00" };
  const summary = summarizeProjectCosts([doc], [payment], "2026-01-31");
  assert.equal(summary.committedCents, 5_000_000n);
  assert.equal(summary.disbursedCents, 5_000_000n);
  assert.equal(summary.outstandingCents, 0n);
});

test("Tedarikçi avansı nakit çıkışı, maliyet değil", () => {
  const advance = { ...bank, documentId: null, amount: "100000.00" };
  const summary = summarizeProjectCosts([], [advance], "2026-12-01");
  assert.equal(summary.committedCents, 0n);
  assert.equal(summary.disbursedCents, 10_000_000n);
  assert.equal(summary.advanceCents, 10_000_000n);
  assert.equal(summary.outstandingCents, 0n);
});

test("Tarih kesimi sadece o güne kadarki tahakkuk ve nakdi dahil eder", () => {
  const newer = { ...cost(), date: "2026-05-01" };
  const summary = summarizeProjectCosts([newer], [bank], "2026-04-30");
  assert.equal(summary.committedCents, 0n);
  assert.equal(summary.disbursedCents, 40_000_000n);
  assert.equal(summary.unmatchedCents, 40_000_000n);
});

test("Maliyet üzeri ödeme gizlenmez, uyarı ve fark ayrı verilir", () => {
  const summary = summarizeProjectCosts([cost("100000.00")], [bank], "2026-12-01");
  assert.equal(summary.outstandingCents, 0n);
  assert.equal(summary.overpaidCents, 30_000_000n);
  assert.equal(summary.warnings.length, 1);
});

test("Geciken çek vadeden sonra ayrı sınıflandırılır", () => {
  const summary = summarizeProjectCosts([cost()], [cheque], "2026-05-01");
  assert.equal(summary.chequeOverdueCents, 60_000_000n);
  assert.equal(summary.chequeDueNext90Cents, 0n);
});

test("Mükerrer ödeme kimlikleri ve geçersiz tutarlar reddedilir", () => {
  assert.throws(() => summarizeProjectCosts([cost()], [bank, bank], "2026-12-01"));
  assert.throws(() => summarizeProjectCosts([cost("1.234,567")], [], "2026-12-01"));
});

test("Farklı belgelerin kalan borçları birbirinin ödemesini mahsup etmez", () => {
  const docs = [
    cost("100000.00"),
    { ...cost("200000.00"), id: "inv2", reference: "F-002" },
  ];
  const payments = [{ ...bank, amount: "150000.00" }];
  const summary = summarizeProjectCosts(docs, payments, "2026-12-01");
  assert.equal(summary.committedCents, 30_000_000n);
  assert.equal(summary.disbursedCents, 15_000_000n);
  assert.equal(summary.outstandingCents, 20_000_000n);
  assert.equal(summary.overpaidCents, 5_000_000n);
});

test("Gelecek dönem kayıtlarının hataları kesim tarihi gerisinde gizlenemez", () => {
  const futureDocument = { ...cost(), id: "future", date: "2027-01-01" };
  const futurePayment = { ...bank, id: "future-pay", date: "2027-01-02" };
  assert.throws(() => summarizeProjectCosts([futureDocument, futureDocument], [], "2026-12-10"), /tekrarlanıyor/);
  assert.throws(() => summarizeProjectCosts([{ ...futureDocument, amount: "0" }], [], "2026-12-10"));
  assert.throws(() => summarizeProjectCosts([], [{ ...futurePayment, kind: "unknown" }], "2026-12-10"));
  assert.throws(() => summarizeProjectCosts([], [{ ...futurePayment, amount: "-10" }], "2026-12-10"));
  assert.throws(() => summarizeProjectCosts([], [futurePayment, futurePayment], "2026-12-10"));
  assert.equal(summarizeProjectCosts([futureDocument], [futurePayment], "2026-12-10").committedCents, 0n);
});

test("Hatalı çek vadesi ve tarihsiz gerçek ödeme maliyet raporuna giremez", () => {
  assert.throws(() => summarizeProjectCosts([cost()], [
    { ...cheque, dueDate: "2026-01-01" },
  ], "2026-12-10"), /vade/);
  assert.throws(() => summarizeProjectCosts([cost()], [
    { ...cheque, clearedDate: "2026-01-01" },
  ], "2026-12-10"), /kapanış/);
  assert.throws(() => summarizeProjectCosts([cost()], [
    { ...bank, kind: "cheque", dueDate: undefined },
  ], "2026-12-10"));
  assert.throws(() => summarizeProjectCosts([cost()], [
    { ...bank, kind: "bank", clearedDate: "2026-02-30" },
  ], "2026-12-10"));
  assert.throws(() => summarizeProjectCosts([{ ...cost(), kind: "invalid" }], [], "2026-12-10"));
  assert.throws(() => summarizeProjectCosts([cost()], [{ ...bank, id: "" }], "2026-12-10"));
});

test("Verilen çekler gelecek nakit takviminde 7/8/30/31/60/61/90/91 günlere ayrılır", () => {
  const asOf = "2026-12-10";
  const due = [
    ["late", "2026-12-09", "chequeOverdueCents"],
    ["today", "2026-12-10", "chequeDue0to7Cents"],
    ["day7", "2026-12-17", "chequeDue0to7Cents"],
    ["day8", "2026-12-18", "chequeDue8to30Cents"],
    ["day30", "2027-01-09", "chequeDue8to30Cents"],
    ["day31", "2027-01-10", "chequeDue31to60Cents"],
    ["day60", "2027-02-08", "chequeDue31to60Cents"],
    ["day61", "2027-02-09", "chequeDue61to90Cents"],
    ["day90", "2027-03-10", "chequeDue61to90Cents"],
    ["day91", "2027-03-11", "chequeDueAfter90Cents"],
  ];
  const rows = due.map(([id, dueDate]) => ({
    ...cheque, id, dueDate, date: "2026-12-01",
    documentId: null, amount: "100.00", reference: id,
  }));
  const summary = summarizeProjectCosts([], rows, asOf);
  assert.equal(summary.unpaidChequeCents, 100000n);
  assert.equal(summary.chequeOverdueCents, 10000n);
  assert.equal(summary.chequeDue0to7Cents, 20000n);
  assert.equal(summary.chequeDue8to30Cents, 20000n);
  assert.equal(summary.chequeDue31to60Cents, 20000n);
  assert.equal(summary.chequeDue61to90Cents, 20000n);
  assert.equal(summary.chequeDueAfter90Cents, 10000n);
  assert.equal(summary.chequeDueNext90Cents, 80000n);
  const allBuckets = summary.chequeOverdueCents +
    summary.chequeDue0to7Cents + summary.chequeDue8to30Cents +
    summary.chequeDue31to60Cents + summary.chequeDue61to90Cents +
    summary.chequeDueAfter90Cents;
  assert.equal(allBuckets, summary.unpaidChequeCents);
  assert.equal(summary.disbursedCents, 0n);
});

test("Gelecekte bankada kapanacağı kaydedilen çek geçmiş nakit takviminde açık kalır", () => {
  const futurePaid = {
    ...cheque, id: "future-paid", date: "2026-12-01",
    dueDate: "2026-12-10", clearedDate: "2026-12-12",
  };
  const before = summarizeProjectCosts([cost()], [futurePaid], "2026-12-10");
  const after = summarizeProjectCosts([cost()], [futurePaid], "2026-12-12");
  assert.equal(before.chequeDue0to7Cents, 60_000_000n);
  assert.equal(before.disbursedCents, 0n);
  assert.equal(after.chequeDue0to7Cents, 0n);
  assert.equal(after.unpaidChequeCents, 0n);
  assert.equal(after.disbursedCents, 60_000_000n);
});

test("Farklı kimliklerle aynı belge numarası iki kere maliyete eklenmez", () => {
  assert.throws(
    () => summarizeProjectCosts([
      cost("100.00"),
      { ...cost("200.00"), id: "inv2", reference: " F-001 " },
    ], [], "2026-12-15"),
    /belge numarası tekrarlanıyor/,
  );
});

test("Farklı ödeme kimlikleriyle aynı referans iki kez nakit çıkışına girmez", () => {
  assert.throws(
    () => summarizeProjectCosts([cost()], [
      bank,
      { ...bank, id: "bank2", reference: " HAVALE-1 " },
    ], "2026-12-15"),
    /referansı tekrarlanıyor/,
  );
});

test("Henüz gerçekleşmemiş mükerrer belgeler ve ödemeler de reddedilir", () => {
  assert.throws(
    () => summarizeProjectCosts([
      { ...cost(), date: "2027-01-01" },
      { ...cost(), id: "inv2", date: "2027-01-02" },
    ], [], "2026-12-15"),
    /belge numarası tekrarlanıyor/,
  );
  assert.throws(
    () => summarizeProjectCosts([], [
      { ...bank, date: "2027-01-01" },
      { ...bank, id: "bank2", date: "2027-01-02" },
    ], "2026-12-15"),
    /referansı tekrarlanıyor/,
  );
});

test("Farklı referanslı geçerli belgeler ve ödemeler ayrı hesaplanır", () => {
  const summary = summarizeProjectCosts([
    cost("100.00"),
    { ...cost("200.00"), id: "inv2", reference: "F-002" },
  ], [
    { ...bank, amount: "50.00" },
    { ...bank, id: "bank2", documentId: "inv2", reference: "HAVALE-2", amount: "60.00" },
  ], "2026-12-15");
  assert.equal(summary.committedCents, 30000n);
  assert.equal(summary.disbursedCents, 11000n);
});
