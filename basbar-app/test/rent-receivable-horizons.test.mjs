import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeRentReceivables,
  formatRentReceivable,
  formatDecimalCurrency,
} from "../src/lib/rent-receivable-horizons.ts";

const date = "2026-12-11";
const row = (due_date, remaining_amount, currency = "TRY") =>
  ({ due_date, remaining_amount, currency });

test("Kesinleşmiş kira alacakları için 30/60/90/365 gün toplamları birikimlidir", () => {
  const source = [
    row("2026-12-10", 100.25),
    row("2026-12-11", 200.00),
    row("2027-01-10", 300.00),
    row("2027-01-11", 400.00),
    row("2027-02-09", 500.00),
    row("2027-02-10", 600.00),
    row("2027-03-11", 700.00),
    row("2027-03-12", 800.00),
    row("2027-12-11", 900.00),
    row("2027-12-12", 1000.00),
  ];
  const result = summarizeRentReceivables(source, date, "TRY");
  assert.equal(result.overdue, 10025n);
  assert.deepEqual(result.upcoming.map((x) => x.amount),
    [50000n, 140000n, 270000n, 440000n]);
  assert.equal(result.excluded, 0);
});

test("Diğer para birimi karışmaz, hatalı tutar veya vade sessizce eklenmez", () => {
  const result = summarizeRentReceivables([
    row(date, 1.25),
    row(date, 900, "USD"),
    row("2026-02-30", 500),
    row(date, -5),
    row(date, 1.234),
    row(date, 1, "BTC"),
  ], date, "TRY");
  assert.equal(result.upcoming[0].amount, 125n);
  assert.equal(result.excluded, 4);
});

test("Hatalı rapor tarihi veya para birimi sıfır toplam gibi gösterilmez", () => {
  assert.throws(() => summarizeRentReceivables([], "2026-02-30", "TRY"));
  assert.throws(() => summarizeRentReceivables([], date, "BTC"));
});

test("Büyük güvenli kuruş değerleri para formatında hassas kalır", () => {
  assert.match(formatRentReceivable(1234567890123n, "TRY"), /12\.345\.678\.901,23/);
  assert.match(formatDecimalCurrency("12345678901.23", "TRY"), /12\.345\.678\.901,23/);
  assert.equal(formatDecimalCurrency("abc", "TRY"), "—");
});
