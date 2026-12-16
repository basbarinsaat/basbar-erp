import test from 'node:test'
import assert from 'node:assert/strict'
import {calc,blank,extraFlows} from '../src/lib/trade.ts'
test('Fatura kuruş, miktar ve iskonto',()=>{
 const item={...blank(),price:'5000',qty:'5',vat:'20'}
 assert.deepEqual(calc(item),[2500000,0,500000,3000000])
 assert.deepEqual(calc({...item,discount:'10'}),[2500000,250000,450000,2700000])
 assert.deepEqual(calc({...item,qty:'0,1',price:'0.05'}),[1,0,0,1])
})
test('Belgenin dönem sonu durumu ve projesi hareket tarihinden gelir',()=>{
 const bill={currency:'TRY',amount:200000,instrument:'cheque',outgoing:true,events:[{day:'2026-01-01',status:'held',project:'p'},{day:'2026-04-01',status:'paid',project:'p',entry:'j'}]}
 const report=(day,p='p')=>extraFlows({bills:[bill],journal:[]},day,'TRY',p,'')
 assert.equal(report('2026-01-01')[4],20000000n)
 assert.equal(report('2026-04-01')[4],0n)
 assert.equal(report('2026-04-01')[2],20000000n)
 bill.outgoing=false
 bill.events[1]={day:'2026-04-01',status:'endorse',project:null}
 assert.equal(report('2026-04-01','general')[8],20000000n)
 assert.equal(report('2026-04-01','general')[3],0n)
 assert.equal(report('2026-01-01')[5],20000000n)
})
