import test from "node:test";
import assert from "node:assert/strict";
import {buildFamilyBillCalendar,summarizeBillAlerts} from "../src/lib/family-bills.ts";
const bill={id:"el",label:"Elektrik",currency:"TRY",expected_amount:"500.00",
  frequency:"monthly",next_due_date:"2026-10-31",is_active:true};
test("unpaid old recurring bill remains overdue, never silently rolls forward",()=>{
 const list=buildFamilyBillCalendar([bill],[],"A","2026-12-15",7,40);
 assert.deepEqual(list.slice(0,3).map(x=>[x.due_date,x.status]),[
  ["2026-10-31","overdue"],["2026-11-30","overdue"],["2026-12-31","later"]]);
 assert.deepEqual(summarizeBillAlerts(list),{overdue:2,upcoming:0});
});
test("settled occurrences disappear but later unpaid periods remain",()=>{
 const list=buildFamilyBillCalendar([bill],[{id:"s",household_id:"A",
  obligation_id:"el",due_date:"2026-10-31",transaction_id:"t"}],"A","2026-12-15",7,40);
 assert.equal(list.length,2);
 assert.equal(list.some(x=>x.due_date==="2026-10-31"),false);
 assert.equal(list.find(x=>x.due_date==="2026-11-30").status,"overdue");
});
test("yearly recurring leap day correctly clamps to February 28",()=>{
 const yearly={...bill,frequency:"yearly",next_due_date:"2024-02-29"};
 const list=buildFamilyBillCalendar([yearly],[],"A","2025-02-28",7,1);
 assert.ok(list.some(x=>x.due_date==="2025-02-28"&&x.status==="upcoming"));
});
test("tampered other-household, duplicate and malformed dates fail closed",()=>{
 const settlement={id:"x",household_id:"B",obligation_id:"el",due_date:"2026-10-31",transaction_id:"tx"};
 assert.throws(()=>buildFamilyBillCalendar([bill],[settlement],"A","2026-12-15"));
 assert.throws(()=>buildFamilyBillCalendar([bill,bill],[],"A","2026-12-15"));
 assert.throws(()=>buildFamilyBillCalendar([bill],[],"A","2026-02-30"));
});
