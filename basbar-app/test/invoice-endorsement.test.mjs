import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../src/lib/project-analysis.ts";
import { totals } from "../src/lib/flow.ts";

test("Başka projeye ciro, geçmiş portföy ve iki faturanın nakitsiz mahsubu",()=>{
 const day="2026-10-01", later="2026-11-01";
 const doc=(id,project,kind,party)=>({id,project,kind,party,invoice:id,day,amount:"150000",currency:"TRY",ref:id});
 const book={accounts:[],cards:[],meta:{},shares:[],payments:[],docs:[],parties:[],bills:[],
   journal:[doc("sale","p","sale","120"),doc("buy",null,"purchase","320"),{id:"offset",ref:"ciro",amount:"100000",day:later,dr:"320",cr:"120",currency:"TRY"}],
   alloc:["sale","buy"].map(invoice=>({invoice,payment:"offset",amount:100000})),
   linked:[{id:"cek",project:"p",party:"120",invoice:"sale",issued:day,due:later,amount:100000,currency:"TRY",ref:"C1",instrument:"cheque",outgoing:false,payment:"offset",endorsement:{party:"320",project:null,invoice:"buy"}}]};
 const report=(project,asof)=>analyze(book,project,day,asof,"TRY").totals.map(n=>n/100);
 assert.equal(report("p",day)[7],100000);
 assert.equal(report("p",later)[7],0);
 assert.equal(report("p",later)[15],50000);
 assert.equal(report("general",later)[14],50000);
 assert.equal(report("general",later)[17],100000);
 assert.equal(report("general",later)[18],150000);
 assert.equal(report("general",later)[2],0);
 assert.equal(report("p",later)[3],0);
 const summary=totals([{kind:"sale",amount:"150000",payments:[{amount:"100000",noncash:true}],promises:[]}]);
 assert.equal(summary[3],0n);
 assert.equal(summary[9],5000000n);
});