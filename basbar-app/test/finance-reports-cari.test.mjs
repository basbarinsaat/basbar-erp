import test from "node:test";
import assert from "node:assert/strict";
import {buildReport,defaults,reportWorkbookRows} from "../src/lib/finance-reports.ts";
import {partyBook,distribution,ageBucket,partyReport} from "../src/lib/cari-analysis.ts";
const data={accounts:[{code:"B",type:"bank"}],projects:[{id:"X",name:"Bir"},{id:"Y",name:"İki"}],parties:[{code:"A",name:"Birinci"},{code:"C",name:"İkinci"}],linked:[],bills:[],journal:[],reportAlloc:[]};
const entry=(id,day,dr,cr,v,extra={})=>({id,ref:id,day,dr,cr,amount:String(v),currency:"TRY",kind:"",description:"",project:null,...extra});
const ledger={...data,journal:[entry("1","2026-01-01","A","R",100),entry("2","2026-01-02","E","C",100),entry("3","2026-01-03","B","A",40),entry("4","2026-01-03","B","A",50,{currency:"USD"})]};
test("Her cari ve para biriminin kendi bakiyesi vardır",()=>{const r=buildReport(ledger,"detail",defaults,"TRY");assert.deepEqual(r.rows.map(t=>t.cells.at(-1)),["-100,00","100,00","-60,00"]);assert.equal(r.totals.at(-1)[1],4000);assert.equal(buildReport(ledger,"detail",defaults,"USD").totals.at(-1)[1],5000)});
test("Devir, gruplama ve iki taraflı virman",()=>{const d={...ledger,journal:[...ledger.journal,entry("5","2026-02-04","A","C",10)]};const r=buildReport(d,"detail",{...defaults,from:"2026-02-01",groupByParty:true},"TRY");assert.deepEqual(r.rows.filter(r=>r.role==="total").map(r=>r.cells.at(-1)),["-60,00","100,00"]);assert.deepEqual(r.rows.filter(r=>r.key==="5").map(r=>r.cells.at(-1)),["-70,00","110,00"]);assert.equal(r.totals.at(-1)[1],4000)});
test("En eski vadeden 300.000 TL dağıtım ve kısmi açık bakiye",()=>{const values=[100000,150000,250000];const invoices=values.map((v,i)=>entry("e"+i,"2026-01-01","E","C",v,{invoice:"i"+i,kind:"purchase",party:"C",due:"2026-02-0"+(i+1)}));const d={...data,journal:[...invoices,entry("pay","2026-01-20","C","B",300000)]};let b=partyBook(d,"C","TRY","2026-02-01");assert.equal(b.payments[0].available,30000000);const parts=distribution(b.invoices,30000000);assert.deepEqual(parts,{i0:10000000,i1:15000000,i2:5000000});d.reportAlloc=Object.entries(parts).map(([invoice,v])=>({invoice,amount:String(v/100),payment:"pay"}));b=partyBook(d,"C","TRY","2026-02-01");assert.deepEqual(b.invoices.map(i=>i.open),[0,0,20000000]);assert.equal(b.payments[0].available,0)});
test("Açık çek, karşılıksız belge ve iade geçmiş tarihte ayrı hesaplanır",()=>{const d={...data,journal:[entry("E","2026-01-01","E","C",300,{invoice:"I",party:"C"})],linked:[{id:"ch",invoice:"I",issued:"2026-01-02",party:"C",outgoing:true,instrument:"cheque",amount:200,currency:"TRY",custody:[{seq:2,day:"2026-02-02",status:"bounce"},{seq:3,day:"2026-02-03",status:"returned"}]}]};for(const [day,open] of [["2026-01-01",30000],["2026-01-02",10000],["2026-02-02",10000],["2026-02-03",30000]])assert.equal(partyBook(d,"C","TRY",day).invoices[0].open,open)});
test("İptal önceki dönem bakiyesini korur",()=>{const d={...data,journal:[entry("E","2026-01-01","E","C",300,{invoice:"I",party:"C"}),entry("r","2026-02-01","C","E",300,{reverses:"E"})]};assert.equal(partyBook(d,"C","TRY","2026-01-31").balance,30000);assert.equal(partyBook(d,"C","TRY","2026-02-01").invoices.length,0);assert.equal(partyBook(d,"C","TRY","2026-02-01").balance,0)});
test("Vade dilimleri ve Excel toplamı",()=>{for(const [n,k] of [[-1,0],[0,1],[1,2],[30,2],[31,3],[60,3],[61,4],[90,4],[91,5],[180,5],[181,6]])assert.equal(ageBucket("2026-12-01",new Date(Date.parse("2026-12-01")-n*86400000).toISOString().slice(0,10)),k);const r=partyReport(ledger,{},1,"TRY","2026-12-01","");assert.equal(r.totals.at(-1)[1],4000);assert.deepEqual(reportWorkbookRows(r,"","","","","").at(-2),["Genel net bakiye",40])});
test("Bir ödemenin proje payları ekstre ve proje kayıtlarıyla mutabık",()=>{
 const invoices=["X","Y"].map((p,i)=>entry("e"+p,"2026-01-01","E","C",100,{invoice:"i"+p,party:"C",kind:"purchase",project:p}));
 const d={...data,originProject:{pay:"general"},journal:[...invoices,entry("pay","2026-01-02","C","B",80)],reportAlloc:[{invoice:"iX",payment:"pay",amount:"30",project:"X"},{invoice:"iY",payment:"pay",amount:"50",project:"Y"}]};
 const rows=partyReport(d,{},11,"TRY","2026-01-31","İkinci").rows;
 assert.deepEqual(rows.map(r=>[r.cells[1],r.cells[4],r.cells[8]]),[["Bir","30,00","70,00"],["İki","50,00","50,00"]]);
 for(const [p,expected] of [["X",7000],["Y",5000]])assert.equal(buildReport(d,"statement",{...defaults,project:p},"TRY","C").totals.at(-1)[1],expected);
});
test("Grup ara toplamları iki ticari rolde cari bakiyesini çoğaltmaz",()=>{
 const d=partyReport(ledger,{A:{group:"Grup",subgroup:"Alt",role:"both"},C:{group:"Grup",subgroup:"Alt"}},6,"TRY","2026-12-01","");
 assert.equal(d.totals.at(-1)[1],4000);assert.deepEqual(d.rows.map(r=>r.cells.at(-1)),["40,00","40,00"]);
});
test("İşaretli avansın riskte yalnızca mahsup edilmemiş kısmı kalır",()=>{
 const d={...data,journal:[entry("p","2026-01-01","C","B",200),entry("unmarked","2026-01-01","C","B",50),entry("i","2026-01-02","expense","C",100,{kind:"purchase",invoice:"inv",party:"C"})],advances:["p"],reportAlloc:[{payment:"p",invoice:"inv",amount:"100",project:"general"}]};
 const r=partyReport(d,{},7,"TRY","2026-02-01","İkinci");
 assert.equal(r.rows[0].cells[r.headers.indexOf("Verilen avans")],"100,00");assert.equal(r.rows[0].cells[r.headers.indexOf("Toplam risk")],"100,00");
});
