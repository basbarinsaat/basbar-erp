import test from "node:test";
import assert from "node:assert/strict";
import {
  assertRentCompanyRecords, assertRentBalanceBindings,
} from "../src/lib/rent-company-scope.ts";

const companyId = "basbar";
const leases = [{ id: "lease-a", company_id: companyId }];
const collection = {
  id: "col-a", company_id: companyId, lease_id: "lease-a", status: "posted",
};
const accrual = { accrual_id: "acc-a", lease_id: "lease-a" };
const balance = { collection_id: "col-a" };

test("Kira kaynakları ve posted tahsilat bakiyeleri tek şirket altında doğru bağlanır", () => {
  assert.doesNotThrow(() => assertRentCompanyRecords([collection], companyId));
  assert.doesNotThrow(() => assertRentCompanyRecords(leases, companyId));
  assert.doesNotThrow(() => assertRentBalanceBindings(
    leases, [collection], [accrual], [balance],
  ));
  assert.doesNotThrow(() => assertRentBalanceBindings([], [], [], []));
});

test("BAŞBAR ile BAŞBAR Yılmaz verileri aynı kira raporuna giremez", () => {
  assert.throws(() => assertRentCompanyRecords([collection], "basbar-yilmaz"), /farklı şirket/);
  assert.throws(() => assertRentCompanyRecords([
    collection, { ...collection, id: "col-b", company_id: "basbar-yilmaz" },
  ], companyId), /farklı şirket/);
  assert.throws(() => assertRentCompanyRecords([
    collection, collection,
  ], companyId), /mükerrer/);
});

test("Yabancı sözleşme, taslak tahsilat ve sahipsiz tahakkuk bakiye toplamına alınamaz", () => {
  assert.throws(() => assertRentBalanceBindings(
    [], [collection], [], [],
  ), /sözleşme/);
  assert.throws(() => assertRentBalanceBindings(
    leases, [collection], [{ ...accrual, lease_id: "other" }], [],
  ), /tahakkuk/);
  assert.throws(() => assertRentBalanceBindings(
    leases, [collection], [accrual, accrual], [],
  ), /tahakkuk/);
  assert.throws(() => assertRentBalanceBindings(
    leases, [{ ...collection, status: "draft" }], [], [balance],
  ), /onaylı/);
  assert.throws(() => assertRentBalanceBindings(
    leases, [collection], [], [{ collection_id: "stranger" }],
  ), /onaylı/);
  assert.throws(() => assertRentBalanceBindings(
    leases, [collection], [], [balance, balance],
  ), /onaylı/);
});
