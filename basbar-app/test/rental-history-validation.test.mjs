import test from "node:test";
import assert from "node:assert/strict";
import { validateRentalReportingHistory } from "../src/lib/rental-history-validation.ts";

const reference = "2026-12";
function fixture() {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: new Date(Date.UTC(2026, 10 - i, 1)).toISOString().slice(0, 10),
    gross: "100.01",
    cash: "80.02",
    last_year_gross: "99.99",
    last_year_cash: "70.00",
  }));
  return { months, totals: {
    gross: "1200.12",
    cash: "960.24",
    last_year_gross: "1199.88",
    last_year_cash: "840.00",
  } };
}

test("12 tamamlanmış ay ve dört sütunun kuruş hassas toplamı kabul edilir", () => {
  const source = fixture();
  const result = validateRentalReportingHistory(source, reference);
  assert.deepEqual(result, source);
  assert.equal(result.months[0].month, "2026-11-01");
  assert.equal(result.months[11].month, "2025-12-01");
});

test("Eksik, sırasız, mükerrer ve yanlış döneme ait ay raporu reddedilir", () => {
  const missing = fixture();
  missing.months.pop();
  assert.throws(() => validateRentalReportingHistory(missing, reference), /dönemi/);
  const reversed = fixture();
  reversed.months.reverse();
  assert.throws(() => validateRentalReportingHistory(reversed, reference), /sırasız/);
  const duplicate = fixture();
  duplicate.months[2].month = duplicate.months[1].month;
  assert.throws(() => validateRentalReportingHistory(duplicate, reference), /mükerrer/);
  assert.throws(() => validateRentalReportingHistory(fixture(), "2027-01"), /sırasız/);
});

test("Eksik ondalık, yanlış bakiye ve sahte toplama izin verilmez", () => {
  const mismatch = fixture();
  mismatch.totals.cash = "960.25";
  assert.throws(() => validateRentalReportingHistory(mismatch, reference), /toplamlarla uyuşmuyor/);
  const broken = fixture();
  broken.months[0].gross = "100.001";
  assert.throws(() => validateRentalReportingHistory(broken, reference), /mali tutar/);
  for (const bad of ["1,25", "NaN", "Infinity", "1e10", "", "10.123", "1.234.56"]) {
    const sample = fixture();
    sample.months[0].cash = bad;
    assert.throws(() => validateRentalReportingHistory(sample, reference), /mali tutar/);
  }
  const missingTotal = fixture();
  delete missingTotal.totals.gross;
  assert.throws(() => validateRentalReportingHistory(missingTotal, reference));
  assert.throws(() => validateRentalReportingHistory(null, reference));
});

test("Büyük değerler ve negatif mali düzeltmeler BigInt kuruş ile tam toplanır", () => {
  const source = fixture();
  for (const month of source.months) month.cash = "-0.01";
  source.totals.cash = "-0.12";
  assert.equal(validateRentalReportingHistory(source, reference).totals.cash, "-0.12");
  for (const month of source.months) month.gross = "90071992547409.91";
  source.totals.gross = "1080863910568918.92";
  assert.equal(validateRentalReportingHistory(source, reference).totals.gross, "1080863910568918.92");
});
