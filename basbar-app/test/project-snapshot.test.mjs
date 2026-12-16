import test from "node:test";
import assert from "node:assert/strict";
import { summarize, paymentState } from "../src/lib/project-snapshot.ts";
const base = { company_id: "a", project_id: "p", currency: "TRY" };
const start = "2026-01-02",
  end = "2026-04-02";
const doc = {
  ...base,
  id: "i",
  kind: "invoice",
  document_date: start,
  reference: "A",
  description: "Mal",
  amount: "300000",
};
const transfer = {
  ...base,
  document_id: "i",
  kind: "bank",
  issue_date: start,
  reference: "B",
  amount: "100000",
  cleared_date: null,
};
const cheque = {
  ...transfer,
  kind: "cheque",
  reference: "C",
  amount: "200000",
  due_date: end,
  cleared_date: end,
};
test("Çek ödemesi maliyeti veya geçmiş günün açık çekini değiştirmez", () => {
  for (const [day, cash, open] of [
    [end, 300000, 0],
    [start, 100000, 200000],
  ]) {
    const s = summarize([doc], [transfer, cheque], "a", "p", "TRY", day);
    assert.deepEqual(
      [s.committed, s.cashOut, s.pendingCheque],
      [30000000n, BigInt(cash * 100), BigInt(open * 100)],
    );
  }
  assert.equal(
    paymentState({ ...cheque, cleared_date: null }, "2026-04-03"),
    "Vadesi geçti",
  );
  assert.equal(paymentState(cheque, start), "Açık");
  assert.throws(() =>
    summarize([doc], [transfer, transfer], "a", "p", "TRY", end),
  );
  assert.throws(() => summarize([doc], [cheque], "b", "p", "TRY", end));
});
