import test from "node:test";
import assert from "node:assert/strict";
import { validateRentCashFlowProjection } from "../src/lib/rent-cash-flow-validation.ts";

const baseline = () => ({
  report_date: "2026-12-11", currency: "TRY",
  incomplete_leases: 1,
  horizons: [
    { days: 30, net: "1000.00", vat: "200.00", gross: "1200.00", uncertain_periods: 1 },
    { days: 60, net: "2000.00", vat: "400.00", gross: "2400.00", uncertain_periods: 1 },
    { days: 90, net: "3000.00", vat: "600.00", gross: "3600.00", uncertain_periods: 2 },
    { days: 365, net: "12000.00", vat: "2400.00", gross: "14400.00", uncertain_periods: 5 },
  ],
});

test("30/60/90/365 günlük birikimli KDV ayrımını kuruşla doğrular", () => {
  assert.deepEqual(validateRentCashFlowProjection(baseline(), "TRY"), baseline());
});

test("Başka para birimi veya geçersiz dönem güvenilir rapor sayılmaz", () => {
  const altered = [
    { currency: "USD" }, { currency: "BTC" },
    { report_date: "2026-02-30" }, { incomplete_leases: -1 },
    { incomplete_leases: 1.5 }, { horizons: [] },
  ];
  for (const patch of altered) {
    assert.throws(() => validateRentCashFlowProjection({
      ...baseline(), ...patch,
    }, "TRY"));
  }
});

test("Hatalı brüt/KDV, eksik ondalık ve azalan dönemler raporu durdurur", () => {
  const variants = [
    (x) => { x.horizons[0].gross = "1199.99"; },
    (x) => { x.horizons[0].net = "1000.001"; },
    (x) => { x.horizons[0].vat = "-1.00"; },
    (x) => { x.horizons[1].net = "500.00"; },
    (x) => { x.horizons[1].uncertain_periods = 0; },
    (x) => { x.horizons[1].days = 31; },
    (x) => { x.horizons[2].gross = "12e6"; },
    (x) => { x.horizons[3].gross = "99999999999999999.99"; },
    (x) => { x.horizons[2].uncertain_periods = null; },
  ];
  for (const change of variants) {
    const snapshot = baseline();
    change(snapshot);
    assert.throws(() => validateRentCashFlowProjection(snapshot, "TRY"));
  }
});

test("Boş fakat doğru dört dönemli projeksiyon sıfır olarak gösterilebilir", () => {
  const blank = baseline();
  for (const h of blank.horizons) {
    h.net = "0";
    h.vat = "0";
    h.gross = "0";
    h.uncertain_periods = 0;
  }
  blank.incomplete_leases = 0;
  assert.equal(validateRentCashFlowProjection(blank, "TRY").horizons[3].gross, "0");
});
