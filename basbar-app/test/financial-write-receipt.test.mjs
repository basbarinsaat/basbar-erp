import test from "node:test";
import assert from "node:assert/strict";
import {
  requireFinanceWriteReceipt,
} from "../src/lib/financial-write-receipt.ts";

test("Journal entries, reversals, invoices and allocations confirm their own UUID", () => {
  const uuid = "975218f7-86c6-40d3-9522-8888e52842af";
  assert.equal(requireFinanceWriteReceipt(uuid), uuid);
  assert.equal(requireFinanceWriteReceipt(uuid.toUpperCase()), uuid.toUpperCase());
});

test("Empty, malformed, missing and substituted write receipts never confirm success", () => {
  for (const bad of [null, undefined, 0, true, [], {}, "", "done",
    "975218f7-86c6-40d3-9522", { id: "975218f7-86c6-40d3-9522-8888e52842af" }]) {
    assert.throws(() => requireFinanceWriteReceipt(bad), /sunucu kayıt kimliğiyle/);
  }
});
