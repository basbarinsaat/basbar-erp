import test from "node:test";
import assert from "node:assert/strict";
import { propose } from "../src/lib/item-alias.ts";
test("Birim, tedarikçi, tür ve özgün satır eşleşme sınırıdır", () => {
  const r = {
    kind: "hizmet",
    unit: "kWh",
    supplier: "A",
    original: "TRUGO Elektrik Şarj",
    service_name: "Elektrikli Araç Şarj Giderleri",
    item_id: null,
  };
  assert.equal(propose([r], r).current, r);
  for (const diff of [
    { unit: "adet" },
    { kind: "mal" },
    { supplier: "B" },
    { original: "EV Şarj Hizmeti" },
  ])
    assert.equal(propose([r], { ...r, ...diff }).current, undefined);
  for (const original of [
    "TRUGO Elektrik Şarj",
    "Araç Şarj Hizmeti",
    "Elektrikli Araç Enerji Bedeli",
    "EV Şarj Hizmeti",
    "Elektrik Şarj kWh",
  ])
    assert.equal(propose([], { ...r, original }).service, r.service_name);
});
