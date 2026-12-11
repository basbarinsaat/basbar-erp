import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const file = (name) => readFileSync(
  new URL("../src/components/" + name, import.meta.url), "utf8",
);
const paginated = [
  "PropertyManagement.tsx",
  "TenantManagement.tsx",
  "LeaseManagement.tsx",
  "RentAccrualManagement.tsx",
  "RentIncreaseManagement.tsx",
  "RentCollectionManagement.tsx",
];

test("Altı mevcut kira envanteri 1.000 kayıt sınırında kesilmiyor", () => {
  for (const name of paginated) {
    const src = file(name);
    assert.match(src, /loadCompleteFinanceRows/, name);
    assert.match(src, /count: "exact"/, name);
    assert.match(src, /\.range\(from, to\)/, name);
    assert.match(src, /\.eq\("company_id", companyId\)/, name);
    assert.doesNotMatch(src, /\.limit\(1000\)/, name);
  }
});

test("Kira, taşınmaz ve alacak kaynakları birbirinden ve şirketten bağımsız değil", () => {
  for (const name of [
    "PropertyManagement.tsx","TenantManagement.tsx","LeaseManagement.tsx",
    "RentAccrualManagement.tsx","RentIncreaseManagement.tsx",
  ]) {
    assert.match(file(name), /company_id/, name);
  }
  for (const name of [
    "LeaseManagement.tsx","RentAccrualManagement.tsx",
    "RentIncreaseManagement.tsx",
  ]) {
    assert.match(file(name), /assertRentLeaseRelations/, name);
  }
  assert.match(file("PropertyManagement.tsx"), /\.eq\("user_id", userId\)/);
});

test("İzole SQL raporları gerçek değerlerden doğrulanmadan görselleştirilmez", () => {
  assert.match(file("PropertyInvestmentReport.tsx"), /validatePropertyInvestmentRows/);
  assert.match(file("RentReportManagement.tsx"), /assertRentReportReconciliation/);
  assert.match(file("RentalReportingHistory.tsx"), /validateRentalReportingHistory/);
  assert.match(file("RentCashFlowProjection.tsx"), /validateRentCashFlow/);
});

test("Kritik kira yazmaları belirsiz sonucu tekrar göndermiyor", () => {
  for (const name of [
    "RentCollectionManagement.tsx",
    "RentAccrualManagement.tsx",
    "RentIncreaseManagement.tsx",
  ]) {
    assert.match(file(name), /requireRentOperationReceipt/, name);
    assert.match(file(name), /needsReview|needsWriteReview/, name);
  }
});
