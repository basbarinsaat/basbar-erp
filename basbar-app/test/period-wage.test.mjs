import test from "node:test";
import assert from "node:assert/strict";
import {periodWage} from "../src/lib/period-wage.ts";
test("Sözleşme, ücretsiz izin, avans ve ödeme",()=>{
 const r=periodWage(3303000,15,15,0,0,0,true,false,200000,5000,100000);
 assert.equal(r.earned,1651500);assert.equal(r.net,1403775);assert.equal(r.remaining,1098775);
 const zero=periodWage(3303000,0,0,0,0,0,true,false,0,0,0);
 assert.equal(zero.remaining,0);
 assert.throws(()=>periodWage(3303000,15,0,0,0,0,true,false,0,0,0));
 assert.throws(()=>periodWage(3303000,31,30,0,0,0,true,false,0,0,0));
});