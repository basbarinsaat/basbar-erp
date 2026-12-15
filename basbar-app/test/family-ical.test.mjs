import test from "node:test";
import assert from "node:assert/strict";
import {exportFamilyBillIcs} from "../src/lib/family-ical.ts";
const row={obligation_id:"11111111-1111-4111-8111-111111111111",
  label:"Elektrik; ortak, fatura",due_date:"2026-12-24",status:"upcoming",
  expected_amount:"1200.00",currency:"TRY",settlement_id:null};
test("family calendar has reminders and escapes user provided labels",()=>{
 const ics=exportFamilyBillIcs([row],new Date("2026-12-15T12:00:00.000Z"),3);
 assert.match(ics,/BEGIN:VCALENDAR\r\n/);
 assert.match(ics,/SUMMARY:Ödeme: Elektrik\\; ortak\\, fatura/);
 assert.match(ics,/DTSTART;VALUE=DATE:20261224/);
 assert.match(ics,/TRIGGER:-P3D/);
 assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
});
test("duplicate or malformed calendar rows are refused",()=>{
 assert.throws(()=>exportFamilyBillIcs([row,row],new Date(),3));
 assert.throws(()=>exportFamilyBillIcs([{...row,due_date:"bad"}],new Date(),3));
 assert.throws(()=>exportFamilyBillIcs([row],new Date(),80));
});
