import test from 'node:test';
import assert from 'node:assert/strict';
import {wage2026} from '../src/lib/wage-2026.ts';
test('2026 tam ay, kısmi ay ve SGDP',()=>{
 assert.equal(wage2026(3303000,0,0,true).net,2807550);
 const half=wage2026(1651500,0,0,true,15);
 assert.equal(half.stamp,0);assert.equal(half.tax,half.exempt);assert.equal(half.net,1403775);
 assert.equal(wage2026(20000000,0,0,true,15).insured,14863500);
 const retired=wage2026(3303000,0,0,true,30,true);
 assert.equal(retired.pension,247725);assert.equal(retired.unemployment,0);
 assert.equal(retired.exempt,421133);
 assert.throws(()=>wage2026(5000000,0,0,true,0));
 assert.throws(()=>wage2026(1000000,0,0,true,15));
});