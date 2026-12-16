import test from "node:test";
import assert from "node:assert/strict";
import { payroll, statements } from "../src/lib/period-totals.ts";
test("Aylık ücret ve hareketler tek kez hesaplanır", () => {
  const base = { kind: "base", amount: "50000" };
  assert.equal(payroll([]).remaining, null);
  assert.equal(
    payroll([
      base,
      { kind: "overtime", amount: "1000" },
      { kind: "advance", amount: "2000" },
      { kind: "unpaid_leave", amount: "500" },
    ]).remaining,
    4850000n,
  );
  assert.throws(() => payroll([base, base]));
});
test("Dönem sonucu ile geçmişi içeren kapanış ayrıdır", () => {
  const rows = [
    { account: "102", closing: "500" },
    { account: "600", closing: "-500", debit: "0", credit: "200" },
  ];
  const r = statements(rows, [
    { code: "102", kind: "asset" },
    { code: "600", kind: "revenue" },
  ]);
  assert.equal(r.carry, 50000n);
  assert.equal(r.result, 20000n);
  assert.equal(statements(rows, []).missing.length, 2);
});
