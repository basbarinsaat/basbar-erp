import assert from "node:assert/strict";
import {test} from "node:test";
import {calc,withholding} from "../src/lib/trade.ts";
import {analyze} from "../src/lib/project-analysis.ts";

test("Satır vergileri ve kuruş yuvarlaması",()=>{
 const l={qty:"1",price:"10000",discount:"0",vat:"20",excise:"1000",tenths:"7"};
 assert.deepEqual(calc(l),[1000000,0,220000,1320000]);
 assert.equal(withholding(l),154000);
 assert.deepEqual(calc({...l,qty:"5",price:"5000",excise:"",tenths:""}),[2500000,0,500000,3000000]);
 assert.equal(withholding({...l,price:"0.05",excise:"0",tenths:"5"}),1);
});
test("Tevkifat ve kısmi vergi ödemesi rapor tarihinde ayrı izlenir",()=>{
 const base={day:"2026-12-01",currency:"TRY",project:null};
 const book={accounts:[],cards:[{code:"102",type:"bank"}],meta:{},shares:[],payments:[],docs:[],parties:[],bills:[],alloc:[],linked:[],
 journal:[{...base,id:"a",ref:"f",invoice:"i",kind:"service_in",party:"320",amount:"11660",details:{withheld:1540}},
 {...base,id:"t",ref:"vergi",taxSource:"a",amount:"1540",dr:"740",cr:"360"},
 {...base,id:"p",day:"2026-12-02",ref:"ödeme",taxSettlement:"a",amount:"500",dr:"360",cr:"102"}]};
 const asof=day=>analyze(book,"general","",day,"TRY").totals.map(n=>n/100);
 assert.equal(asof("2026-12-01")[18],13200);
 assert.equal(asof("2026-12-01")[20],13200);
 assert.equal(asof("2026-12-01")[19],0);
 const after=asof("2026-12-02");
 assert.equal(after[18],13200);assert.equal(after[26],1040);assert.equal(after[19],500);assert.equal(after[20],12700);assert.equal(after[16],0);
});