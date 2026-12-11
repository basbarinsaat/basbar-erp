import test from "node:test";
import assert from "node:assert/strict";
import { summarizeRentCollections } from "../src/lib/rent-collection-summary.ts";

const collection = (id, amount, currency = "TRY", status = "posted") =>
  ({ id, amount, currency, status });
const balance = (accrual_id, remaining_amount, overdue_days, currency = "TRY") =>
  ({ accrual_id, remaining_amount, overdue_days, currency });
const allocation = (collection_id, allocated_amount, available_amount) =>
  ({ collection_id, allocated_amount, available_amount });

test("Onaylı tahsilat, açık alacak ve dağıtılmamış bakiye kuruş bazlı tutarlıdır", () => {
  const results = summarizeRentCollections([
    collection("a", 400.25),
    collection("b", "100.75"),
    collection("draft", "900", "TRY", "draft"),
    collection("cancelled", "800", "TRY", "cancelled"),
    collection("usd", "100.50", "USD"),
  ], [
    balance("d1", 500.25, 12),
    balance("d2", 150.5, 0),
    balance("u1", 75.25, 2, "USD"),
  ], [
    allocation("a", 300.10, 100.15),
    allocation("b", "100.75", 0),
    allocation("usd", 0, "100.50"),
  ], true);
  const tryResult = results.find((r) => r.currency === "TRY");
  const usd = results.find((r) => r.currency === "USD");
  assert.equal(tryResult.collectedCents, 50100n);
  assert.equal(tryResult.availableCents, 10015n);
  assert.equal(tryResult.remainingCents, 65075n);
  assert.equal(tryResult.overdueCents, 50025n);
  assert.equal(tryResult.postedCount, 2);
  assert.equal(tryResult.openDebtCount, 2);
  assert.equal(usd.collectedCents, 10050n);
  assert.equal(usd.availableCents, 10050n);
  assert.equal(usd.overdueCents, 7525n);
});

test("Bakiyelere erişim yoksa alacak tutarı tahmin edilmez", () => {
  const rows = summarizeRentCollections([
    collection("posted", 250.75),
  ], [], [], false);
  assert.equal(rows[0].collectedCents, 25075n);
  assert.equal(rows[0].remainingCents, null);
  assert.equal(rows[0].overdueCents, null);
  assert.equal(rows[0].availableCents, null);
  assert.equal(rows[0].openDebtCount, null);
});

test("Mükerrer ID, sahte bakiye, onaysız mahsup ve tutarsız kuruşlar reddedilir", () => {
  const valid = collection("posted", 100);
  const a = allocation("posted", 50, 50);
  assert.throws(() => summarizeRentCollections([valid, valid], [], [a], true), /mükerrer|geçersiz/i);
  assert.throws(() => summarizeRentCollections([valid], [], [
    allocation("draft", 0, 100),
  ], true), /onaysız/);
  assert.throws(() => summarizeRentCollections([valid], [], [
    allocation("posted", 50, 49.99),
  ], true), /uyuşmuyor/);
  assert.throws(() => summarizeRentCollections([valid], [], [], true), /eksik/);
  assert.throws(() => summarizeRentCollections([valid], [
    balance("one", 100, 10), balance("one", 100, 5),
  ], [a], true), /mükerrer/);
  assert.throws(() => summarizeRentCollections([valid], [
    balance("one", 100, -1),
  ], [a], true), /gecikme/);
});

test("Bilinmeyen para birimi ve hassasiyeti bozuk tutarlar hesaplanmaz", () => {
  for (const row of [
    collection("a", "100", "BTC"),
    collection("a", -0.01),
    collection("a", 1.005),
    collection("a", 0),
    collection("a", Number.MAX_SAFE_INTEGER),
    collection("a", 50, "TRY", "approved"),
  ]) {
    assert.throws(() => summarizeRentCollections([row], [], [], false));
  }
  assert.throws(() => summarizeRentCollections([collection("a", 1)], [
    balance("one", 1.001, 0),
  ], [allocation("a", 0, 1)], true));
});
