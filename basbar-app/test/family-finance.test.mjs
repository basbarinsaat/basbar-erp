import test from "node:test";
import assert from "node:assert/strict";
import {
  cents, formatMoney, summarizeFamily, nextFamilyDue, sqlAmount, parseFamilyInputCents,
} from "../src/lib/family-finance.ts";

test("family currency decimals never lose cents", () => {
  assert.equal(cents("125000.50"), 12500050n);
  assert.equal(formatMoney(12500050n,"TRY"),"125.000,50 TRY");
  assert.equal(sqlAmount("1250.50"),"1250.50");
  assert.equal(sqlAmount("1.250,50"),"1250.50");
  assert.equal(sqlAmount("1250,50"),"1250.50");
  assert.equal(parseFamilyInputCents("1.250.000,01"),125000001n);
  assert.throws(()=>sqlAmount("12,345"));
  assert.throws(()=>cents("0.001"));
  assert.throws(()=>cents("1e6"));
});
test("cash, credit card debt and transfers are accounted separately", () => {
  const accounts=[
    {id:"bank",kind:"bank",label:"Banka",currency:"TRY",opening_balance:"1000.00"},
    {id:"card",kind:"credit_card",label:"Kart",currency:"TRY",opening_balance:"100.00"},
  ];
  const rows=[
    {id:"e",household_id:"familyA",kind:"expense",account_id:"card",currency:"TRY",amount:"250.00",occurred_on:"2026-12-05"},
    {id:"t1",household_id:"familyA",kind:"transfer_out",account_id:"bank",currency:"TRY",amount:"200.00",occurred_on:"2026-12-06"},
    {id:"t2",household_id:"familyA",kind:"transfer_in",account_id:"card",currency:"TRY",amount:"200.00",occurred_on:"2026-12-06"},
  ];
  const r=summarizeFamily(rows,accounts,"familyA","2026-12-01","2026-12-31");
  assert.equal(r.expenses.TRY,25000n);
  assert.equal(r.income.TRY,0n);
  assert.equal(r.balances.get("bank"),80000n);
  assert.equal(r.balances.get("card"),15000n);
});
test("cross-family and cross-currency records fail closed", () => {
  const base={id:"x",household_id:"familyB",kind:"expense",account_id:null,currency:"TRY",amount:"20.00",occurred_on:"2026-12-02"};
  assert.throws(()=>summarizeFamily([base],[],"familyA","2026-12-01","2026-12-31"));
  assert.throws(()=>summarizeFamily([{...base,household_id:"familyA",account_id:"a"}],
    [{id:"a",kind:"bank",currency:"USD",opening_balance:"0.00",label:"A"}],
    "familyA","2026-12-01","2026-12-31"));
});
test("recurring bill days stay stable over month-end and year boundaries", () => {
  const e={id:"o",label:"Elektrik",currency:"TRY",expected_amount:"200.00",frequency:"monthly",next_due_date:"2026-01-31",is_active:true};
  assert.equal(nextFamilyDue(e,"2026-02-01"),"2026-02-28");
  assert.equal(nextFamilyDue(e,"2026-04-01"),"2026-04-30");
  assert.equal(nextFamilyDue({...e,frequency:"yearly",next_due_date:"2024-02-29"},"2025-01-01"),"2025-02-28");
});

test("append-only reversal cancels account debt and expenses exactly once", () => {
 const accounts=[{id:"card",kind:"credit_card",label:"Kart",currency:"TRY",opening_balance:"0.00"}];
 const rows=[
  {id:"expense",household_id:"A",account_id:"card",kind:"expense",currency:"TRY",amount:"725.50",occurred_on:"2026-12-12"},
  {id:"undo",household_id:"A",account_id:"card",kind:"expense",currency:"TRY",amount:"725.50",occurred_on:"2026-12-15",reverses_transaction_id:"expense"},
 ];
 const result=summarizeFamily(rows,accounts,"A","2026-12-01","2026-12-31");
 assert.equal(result.expenses.TRY,0n);
 assert.equal(result.balances.get("card"),0n);
 assert.throws(()=>summarizeFamily([...rows, {...rows[1],id:"undo2"}],accounts,"A","2026-12-01","2026-12-31"));
 assert.throws(()=>summarizeFamily([rows[1]],accounts,"A","2026-12-01","2026-12-31"));
});
