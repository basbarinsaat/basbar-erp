import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRentOperationMoney,
  validateRentAllocation,
  requireRentOperationReceipt,
} from "../src/lib/rent-collection-operation-validation.ts";

const fixture = {
  collection: {
    id: "collection-1", lease_id: "lease-1", currency: "TRY", status: "posted",
  },
  accrual: {
    accrual_id: "accrual-1", lease_id: "lease-1",
    currency: "TRY", remaining_amount: "100.01",
  },
  balance: {
    collection_id: "collection-1", available_amount: "50.02",
  },
};

test("Turkish form amount is normalized to exact SQL cents", () => {
  assert.equal(normalizeRentOperationMoney("1.234,56"), "1234.56");
  assert.equal(normalizeRentOperationMoney("0,01"), "0.01");
  assert.equal(normalizeRentOperationMoney("9.999.999.999.999.999,99"),
    "9999999999999999.99");
  for (const invalid of ["", "0", "-1", "1,234", "NaN",
    "9.999.999.999.999.999.999,99"]) {
    assert.equal(normalizeRentOperationMoney(invalid), null);
  }
});

test("Rent allocation cannot exceed either available cash or remaining rent by one cent", () => {
  assert.equal(validateRentAllocation(fixture, "50,02"), "50.02");
  assert.throws(() => validateRentAllocation(fixture, "50,03"), /aşamaz/);
  const lessDebt = {
    ...fixture,
    accrual: { ...fixture.accrual, remaining_amount: "50.01" },
  };
  assert.throws(() => validateRentAllocation(lessDebt, "50,02"), /aşamaz/);
  assert.equal(validateRentAllocation(lessDebt, "50,01"), "50.01");
});

test("Rent allocation blocks cross-lease, cross-currency, draft and mismatched IDs", () => {
  const wrongs = [
    { ...fixture, collection: { ...fixture.collection, status: "draft" } },
    { ...fixture, accrual: { ...fixture.accrual, lease_id: "lease-2" } },
    { ...fixture, accrual: { ...fixture.accrual, currency: "EUR" } },
    { ...fixture, balance: { ...fixture.balance, collection_id: "other" } },
    { ...fixture, collection: { ...fixture.collection, currency: "BTC" } },
  ];
  for (const wrong of wrongs) {
    assert.throws(() => validateRentAllocation(wrong, "1,00"), /eşleşmiyor/);
  }
  assert.throws(() => validateRentAllocation(fixture, "0"), /Geçersiz/);
});

test("Invalid server receipt is never a successful rent collection, posting, allocation or cancellation", () => {
  const receipt = "1273e2a4-d909-40ba-b482-4ea9b53831ac";
  assert.equal(requireRentOperationReceipt(receipt), receipt);
  for (const invalid of [null, undefined, "", 0, true, {}, [], "not-uuid"]) {
    assert.throws(() => requireRentOperationReceipt(invalid), /kimliği doğrulanamadı/);
  }
});
