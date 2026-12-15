import test from "node:test";
import assert from "node:assert/strict";
import { statementPeriod, previousStatementPeriod, statementUploadStatus } from "../src/lib/family-statement-periods.mjs";

test("Aralık ayı ve yıl geçişi doğru kapanır", () => {
  assert.deepEqual(statementPeriod("2026-12-15", "monthly"), {
    cadence: "monthly", start: "2026-12-01", end: "2026-12-31"
  });
  assert.deepEqual(previousStatementPeriod("2027-01-01", "quarterly"), {
    cadence: "quarterly", start: "2026-10-01", end: "2026-12-31"
  });
});
test("Şubat ve artık yıl", () => {
  assert.equal(statementPeriod("2028-02-04", "monthly").end, "2028-02-29");
  assert.equal(statementPeriod("2027-02-04", "monthly").end, "2027-02-28");
});
test("Eksik ekstreye tolerans süresi sonunda uyarı", () => {
  const input = { today: "2027-01-06", cadence: "monthly", graceDays: 5 };
  assert.equal(statementUploadStatus(input).overdue, true);
  assert.equal(statementUploadStatus({ ...input, uploadedPeriods: [
    { start: "2026-12-01", end: "2026-12-31" }
  ] }).overdue, false);
  assert.equal(statementUploadStatus({ ...input, today: "2027-01-05" }).overdue, false);
});
test("Henüz kapanmamış döneme uyarı verilmez", () => {
  assert.equal(statementUploadStatus({ today: "2026-12-15", cadence: "quarterly" }).expected.end, "2026-09-30");
});
test("Bozuk tarih ve sıklık reddedilir", () => {
  assert.throws(() => statementPeriod("2026-02-30", "monthly"));
  assert.throws(() => statementPeriod("2026-12-15", "weekly"));
});
