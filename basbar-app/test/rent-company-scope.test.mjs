import test from "node:test";
import assert from "node:assert/strict";
import {
  assertRentCompanyRecords, assertRentBalanceBindings, assertRentLeaseRelations,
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

test("Sözleşme, kiracı ve taşınmaz aynı şirkette bulunmalı", () => {
  const validLease = [{ id: "lease-a", property_id: "property-a", tenant_id: "tenant-a" }];
  const properties = [{ id: "property-a" }];
  const tenants = [{ id: "tenant-a" }];
  assert.doesNotThrow(() => assertRentLeaseRelations(validLease, properties, tenants));
  assert.throws(() => assertRentLeaseRelations(validLease, [], tenants), /taşınmazı/);
  assert.throws(() => assertRentLeaseRelations(validLease, properties, []), /kiracısı/);
  assert.doesNotThrow(() => assertRentLeaseRelations([], properties, tenants));
});
