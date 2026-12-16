import { figures, totals } from "../src/lib/flow.ts";
import assert from "node:assert/strict";
import test from "node:test";
test("Açık taahhüt kalan borç içindedir, maliyet ve nakde tekrar eklenmez", () => {
  const a = {
    kind: "purchase",
    amount: "300000.00",
    payments: [{ amount: "100000.00" }],
    promises: [{ type: "cheque", amount: "200000.00" }],
  };
  assert.equal(figures(a).available, 0n);
  assert.deepEqual(totals([a]), [
    30000000n,
    0n,
    10000000n,
    0n,
    20000000n,
    0n,
    0n,
    0n,
    20000000n,
    0n,
    -10000000n,
    -30000000n,
  ]);
  const b = {
    ...a,
    kind: "sale",
    payments: [{ amount: "300000" }],
    promises: [],
  };
  assert.deepEqual(totals([a, b]).slice(-2), [20000000n, 0n]);
});
