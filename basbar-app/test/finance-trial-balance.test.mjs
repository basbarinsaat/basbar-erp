import test from "node:test";
import assert from "node:assert/strict";
import {
  validateTrialBalance,
  exportTrialBalanceCsv,
} from "../src/lib/finance-trial-balance.ts";

const period = { start: "2026-12-01", end: "2026-12-11" };
const baseline = () => ({
  period_entry_count: 1,
  rows: [
    { account: "100", opening: "0.00", debit: "1200.25",
      credit: "0", closing: "1200.25" },
    { account: "600", opening: "0", debit: "0",
      credit: "1200.25", closing: "-1200.25" },
  ],
  totals: {
    opening_debit: "0", opening_credit: "0",
    debit: "1200.25", credit: "1200.25",
    closing_debit: "1200.25", closing_credit: "1200.25",
  },
});

test("Çift taraflı mizan toplamı ve borç/alacak eşitliği kuruşla denetlenir", () => {
  const data = baseline();
  assert.deepEqual(validateTrialBalance(data, "TRY", period), data);
  assert.equal(exportTrialBalanceCsv(data, period, "TRY")
    .split("\r\n").filter(Boolean).length, 3);
});

test("Tarihsel açılış bakiyesi olsa bile kapanış ve toplamlar mutabık kalır", () => {
  const source = {
    period_entry_count: 0,
    rows: [
      { account: "100", opening: "500.50", debit: "0",
        credit: "0", closing: "500.50" },
      { account: "300", opening: "-500.50", debit: "0",
        credit: "0", closing: "-500.50" },
    ],
    totals: {
      opening_debit: "500.50", opening_credit: "500.50",
      debit: "0", credit: "0",
      closing_debit: "500.50", closing_credit: "500.50",
    },
  };
  assert.equal(validateTrialBalance(source, "USD", period).rows.length, 2);
});

test("CSV formül enjeksiyonunu hesap adı/id değerlerinde engeller", () => {
  const source = baseline();
  source.rows[0].account = '=HYPERLINK("https://example.invalid","x")';
  const csv = exportTrialBalanceCsv(source, period, "TRY");
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""x""\)"/);
  assert.match(csv, /"1200\.25"/);
});

test("Sahte mükerrer hesap, kapanış, ondalık ve hesap eşitsizliği reddedilir", () => {
  const mutations = [
    (r) => { r.rows[1].account = "100"; },
    (r) => { r.rows[0].closing = "1200.24"; },
    (r) => { r.rows[1].credit = "1200.24"; },
    (r) => { r.rows[0].debit = "1200.251"; },
    (r) => { r.rows[1].opening = "10"; },
    (r) => { r.totals.credit = "1199.99"; },
    (r) => { r.totals.closing_credit = "0"; },
    (r) => { r.period_entry_count = -1; },
  ];
  for (const mutation of mutations) {
    const r = baseline();
    mutation(r);
    assert.throws(() => validateTrialBalance(r, "TRY", period));
  }
});

test("Geçersiz tarih, bilinmeyen para birimi veya büyük tutar güvenilmez", () => {
  assert.throws(() => validateTrialBalance(baseline(), "BTC", period));
  assert.throws(() => validateTrialBalance(baseline(), "TRY", {
    start: "2026-12-12", end: "2026-12-11",
  }));
  assert.throws(() => validateTrialBalance(baseline(), "TRY", {
    start: "2026-02-30", end: "2026-12-11",
  }));
  const tooLarge = baseline();
  tooLarge.rows[0].debit = "9999999999999999";
  assert.throws(() => validateTrialBalance(tooLarge, "TRY", period));
});
