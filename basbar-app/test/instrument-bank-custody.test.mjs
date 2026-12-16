import assert from "node:assert/strict";
import {test} from "node:test";
import {analyze} from "../src/lib/project-analysis.ts";
import {linkedBill} from "../src/lib/trade.ts";

test("Faturaya bağlı çek: portföy, bankada bekleme ve tek tahsilat",()=>{
 const project="p",currency="TRY",issued="2026-01-01",delivered="2026-01-05",paid="2026-02-02";
 const invoice={id:"f",invoice:"i",day:issued,project,currency,kind:"sale",party:"120",amount:"1000",ref:"F1"};
 const settlement={id:"s",day:paid,project,currency,dr:"102",cr:"120",amount:"1000",ref:"C1"};
 const cheque={id:"c",invoice:"i",payment:"s",issued,due:"2026-02-01",ref:"C1",party:"120",project,amount:1000,currency,instrument:"cheque",outgoing:false,
 custody:[{seq:2,day:delivered,status:"bank",prior:"held",project,account:"102",party:"120",description:"Bankaya teslim"}]};
 const book={accounts:[],parties:[],cards:[{code:"102",type:"bank"}],linked:[cheque],bills:[],docs:[],shares:[],payments:[],meta:{},journal:[invoice,settlement],alloc:[{invoice:"i",payment:"s",amount:1000}]};
 const report=to=>analyze(book,project,"",to,currency);
 for(const [day,state] of [[issued,"Beklemede"],[delivered,"Tahsilde"]]){
  const r=report(day);assert.equal(r.totals[3],0);assert.equal(r.totals[7],100000);
  assert.equal(r.rows.find(row=>row.id==="c").cells.at(-1),state);
 }
 const r=report(paid);assert.equal(r.totals[7],0);assert.equal(r.totals[3],100000);assert.equal(r.totals[5],100000);
 assert.deepEqual(linkedBill(cheque,book).events.map(e=>[e.seq,e.status]),[[1,"held"],[2,"bank"],[3,"paid"]]);
});
test("Verilen senedin iptali yalnızca taahhüdü kaldırır",()=>{
 const currency="TRY",project="p",issued="2026-01-01",cancelled="2026-02-01";
 const book={accounts:[],parties:[],cards:[],bills:[],docs:[],shares:[],payments:[],meta:{},alloc:[],
 journal:[{id:"f",invoice:"i",day:issued,project,currency,kind:"purchase",amount:"1000",party:"320"}],
 linked:[{id:"b",invoice:"i",issued,due:cancelled,project,currency,instrument:"note",amount:1000,outgoing:true,custody:[{day:cancelled,status:"cancel"}]}]};
 const r=(day)=>analyze(book,project,"",day,currency).totals.map(n=>n/100);
 assert.equal(r(issued)[10],1000);assert.equal(r(issued)[14],0);
 assert.equal(r(cancelled)[10],0);assert.equal(r(cancelled)[14],1000);
 assert.equal(r(cancelled)[18],1000);assert.equal(r(cancelled)[19],0);assert.equal(r(cancelled)[20],1000);
});