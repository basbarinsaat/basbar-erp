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
