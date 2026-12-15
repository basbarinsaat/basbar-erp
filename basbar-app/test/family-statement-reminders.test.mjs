import test from "node:test";import assert from "node:assert/strict";
import {statementDueStatus} from "../src/lib/family-statement-reminders.ts";
const acc={id:"A",label:"Kart",kind:"credit_card",owner_person_id:"P",statement_cycle_months:1};
test("missing account has a reminder",()=>{
 assert.equal(statementDueStatus(acc,[],"2026-12-15").status,"missing");
});
test("monthly cycle reports next due after covered month",()=>{
 const r=[{account_id:"A",period_start:"2026-11-01",period_end:"2026-11-30",submitted_at:"2026-12-02"}];
 assert.equal(statementDueStatus(acc,r,"2026-12-15").status,"scheduled");
 assert.equal(statementDueStatus(acc,r,"2027-01-12").status,"overdue");
});
test("quarterly cycle does not request monthly uploads",()=>{
 const q={...acc,statement_cycle_months:3};
 const r=[{account_id:"A",period_start:"2026-10-01",period_end:"2026-12-31",submitted_at:"2027-01-02"}];
 assert.equal(statementDueStatus(q,r,"2027-02-12").status,"scheduled");
});
