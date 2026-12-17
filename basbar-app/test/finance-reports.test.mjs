import test from "node:test";
import assert from "node:assert/strict";
import {buildReport,defaults,titles} from "../src/lib/finance-reports.ts";
const data={parties:[{code:"C",name:"Örnek Ticaret ve Hizmet İşletmesi"}],accounts:[{code:"B",name:"Örnek Banka Hesabı",type:"bank"}],journal:[],projects:[],linked:[],bills:[]};
function entry(id,day,dr,cr,amount,extras={}){return {id,day,dr,cr,amount,kind:"",party:"C",currency:"TRY",project:null,description:"Örnek hareket",ref:id,clock:"10:15",...extras}}
data.journal=[entry("001","2025-01-02","B","C","415000"),entry("002","2025-01-03","C","B","455000")];
const get=(k,f={},code="")=>buildReport(data,k,{...defaults,...f},"TRY",code);
const reports={statement:get("statement",{},"C"),bank:get("bank",{from:"2025-01-03"},"B")};
assert.deepEqual(reports.statement.totals.map(x=>x[1]),[0,41500000,45500000,-4000000]);
assert.deepEqual(reports.bank.totals.map(x=>x[1]),[41500000,0,45500000,-4000000]);
data.journal=[entry("F0001","2025-01-05","EXP","C","592422.93",{invoice:"I",kind:"service_in",details:{lines:[{sku:"H1",name:"Örnek danışmanlık hizmeti",note:"Ocak dönemi",price:"493685.77",qty:"1",unit:"adet",vat:"20",discount:"0"}],vat:98737.16}})];
reports.invoice=get("invoice");assert.deepEqual(reports.invoice.totals.slice(0,3).map(x=>x[1]),[49368577,9873716,59242293]);
data.journal=Array.from({length:50},(_,i)=>entry("F"+i,"2025-01-05","EXP","C","120",{invoice:"I"+i,kind:"service_in",details:{vat:20,lines:[{name:"Örnek şarj hizmeti",sku:"H",note:"Deneme",price:"100",qty:"1",unit:"kWh",vat:"20",discount:"0"}]}}));reports.detail=get("detail");assert.equal(reports.detail.rows.length,150);
for(const instrument of ["cheque","note"])for(const [i,amount] of [350000,250000].entries())data.bills.push({instrument,id:instrument+i,ref:"000"+i,due:"2025-01-30",issued:"2024-10-02",outgoing:true,party:"C",bank:"Örnek Banka",amount,currency:"TRY",events:[{day:"2024-10-02",status:"held",project:null,party:"C"}]});
for(const k of ["cheque","note"]){reports[k]=get(k,{month:"2025-01"});assert.equal(reports[k].totals[0][1],60000000);assert.equal(get(k,{month:"2024-10"}).totals[0][1],0)}
const split={...data,originProject:{pay:"general"},reportAlloc:[{payment:"pay",invoice:"i",amount:"60",project:"A"},{payment:"pay",invoice:"j",amount:"40",project:"B"}],journal:[entry("pay","2025-01-01","C","B","120")]};
for(const [project,out] of [["A",6000],["B",4000],["general",2000]]){
 assert.equal(buildReport(split,"bank",{...defaults,project},"TRY","B").totals[2][1],out);
}
const historical={...data,bills:[{...data.bills[0],events:[...data.bills[0].events,{day:"2025-01-30",status:"paid",party:"C",project:null}]}]};
assert.equal(buildReport(historical,"cheque",{...defaults,asOf:"2025-01-29",status:"open"},"TRY").rows.length,2);
assert.equal(buildReport(historical,"cheque",{...defaults,asOf:"2025-01-30",status:"open"},"TRY").rows.length,0);
test("FIN-001 · Banka ve cari sıralaması ile yürüyen bakiye",()=>{
const dated=(id,clock,created)=>({...entry(id,"2026-01-10","B","C","1"),clock,created});
const unordered={...data,bills:[],journal:[dated("z","15:00","2026-01-10T07:00Z"),dated("c","09:00","2026-01-10T08:30Z"),dated("b","09:00:00","2026-01-10T07:30Z"),dated("a","09:00","2026-01-10T07:30Z")]};
for(const [kind,code] of [["bank","B"],["statement","C"]]){
 const rows=buildReport(unordered,kind,defaults,"TRY",code).rows.filter(r=>r.key);
 assert.deepEqual(rows.map(r=>r.key),["a","b","c","z"]);
 assert.deepEqual(rows.map(r=>r.cells.at(-1)),["1,00","2,00","3,00","4,00"]);
}
});
test("FIN-002 · Keşide, tahsil hesabı, fiilî hesap ve portföy",()=>{
const instrument={...data.bills[0],bank:"Düzenleyen",events:[{day:"2026-01-01",status:"held",party:"C",project:null},{day:"2026-01-05",status:"bank",account:"B1",party:"C",project:null},{day:"2026-02-01",status:"paid",account:"B1",party:"C",project:null}]};
const instrumentReport=f=>buildReport({...data,bills:[instrument]},"cheque",{...defaults,...f},"TRY");
assert.equal(instrumentReport({bank:"Düzenleyen",collection:"B1",portfolio:"bank",asOf:"2026-01-31"}).rows.length,2);
assert.equal(instrumentReport({settlement:"B1",asOf:"2026-01-31"}).rows.length,0);
assert.equal(instrumentReport({collection:"B1",settlement:"B1",portfolio:"outside"}).rows.length,2);
assert.ok(instrumentReport({}).headers.includes("Çek numarası"));
});
test("FIN-003 · Önceki dönem faturası, ters kayıt ve güncel durum",()=>{
const jan=entry("original","2026-01-15","EXP","C","120",{kind:"purchase",invoice:"i",details:{vat:20,lines:[]}});
const feb=entry("reverse","2026-02-03","C","EXP","120",{reverses:jan.id});
const corrected={...data,journal:[feb,jan]};
const febReport=buildReport(corrected,"invoice",{...defaults,from:"2026-02-01",to:"2026-02-28"},"TRY");
assert.deepEqual(febReport.totals.slice(0,3).map(x=>x[1]),[-10000,-2000,-12000]);
assert.match(febReport.rows[0].cells[2],/Önceki dönem düzeltmesi/);
assert.equal(buildReport(corrected,"statement",{...defaults,from:"2026-02-01"},"TRY","C").totals.at(-1)[1],0);
const statusReport=buildReport(corrected,"invoice",{...defaults,invoiceView:"status"},"TRY");
assert.match(statusReport.rows[0].cells[2],/İptal edilen/);
assert.equal(statusReport.rows[0].cells[7],"120,00");
assert.equal(statusReport.totals[2][1],0);
});
