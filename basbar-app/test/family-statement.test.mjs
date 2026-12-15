import test from "node:test";
import assert from "node:assert/strict";
import { parseFamilyStatementCsv, familyStatementKind } from "../src/lib/family-statement.ts";

const header="tarih;islem_no;aciklama;tutar;para_birimi;kategori\n";
test("personal bank CSV parses Turkish negative and quoted semicolon",()=>{
 const rows=parseFamilyStatementCsv(header+'15.12.2026;ISLEM-0001;"Market; alışveriş";-1.250,50;TRY;Market\n',
  "TRY","2026-12-15");
 assert.equal(rows.length,1);
 assert.equal(rows[0].amountCents,-125050n);
 assert.equal(rows[0].description,"Market; alışveriş");
 assert.equal(familyStatementKind(rows[0].amountCents,"bank"),"expense");
});
test("card credits reduce debt and do not create false income",()=>{
 assert.equal(familyStatementKind(25000n,"credit_card"),"expense");
 assert.equal(familyStatementKind(-25000n,"credit_card"),"transfer_in");
 assert.equal(familyStatementKind(25000n,"bank"),"income");
});
test("file rejects duplicate reference, future date, invalid currency and empty rows",()=>{
 assert.throws(()=>parseFamilyStatementCsv(header,"TRY","2026-12-15"));
 const row="2026-12-15;TX-000001;Market;-10.00;TRY;Market\n";
 assert.throws(()=>parseFamilyStatementCsv(header+row+row,"TRY","2026-12-15"));
 assert.throws(()=>parseFamilyStatementCsv(header+row.replace("2026-12-15","2026-12-16"),"TRY","2026-12-15"));
 assert.throws(()=>parseFamilyStatementCsv(header+row.replace(";TRY;",";USD;"),"TRY","2026-12-15"));
 assert.throws(()=>parseFamilyStatementCsv(header+row.replace("-10.00","0.00"),"TRY","2026-12-15"));
 assert.throws(()=>parseFamilyStatementCsv(header+row.replace("TX-000001","X"),"TRY","2026-12-15"));
});
