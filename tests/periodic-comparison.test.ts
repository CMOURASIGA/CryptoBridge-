import test from 'node:test';
import assert from 'node:assert/strict';
import {periodicComparison} from '../src/periodic-comparison.js';
import type {PaperState} from '../src/live-paper.js';
const limits={orderLimit:'10000',dailyLimit:'20000',stopped:false};
function fixture(n:number):PaperState{
 return {version:1,observations:Array.from({length:n},(_,i)=>{
  const time=Date.UTC(2026,11,9,12)+i*30000;
  const stamp=new Date(time).toISOString(),price=String(300000+i*10);
  return {observedAt:time,quote:{exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:price,buy:price,sell:price,sourceTimestamp:stamp,fetchedAt:stamp}};
 })};
}
test('both comparison wallets warm up without fills and then independently enter at next quote',()=>{
 const warm=periodicComparison(fixture(34),limits);
 for(const r of warm){assert.equal(r.state,'WARMUP');assert.equal(r.cashCents,100000n);assert.equal(r.entries.length,0);}
 const paper=fixture(35);const out=periodicComparison(paper,limits);
 for(const r of out){assert.equal(r.state,'READY');assert.equal(r.entries.length,1);assert.ok(r.feesPaidCents>0n);assert.ok(r.entries[0]!.grossCents+r.entries[0]!.feeCents<=10000n);assert.equal(r.entries[0]!.timestamp,paper.observations[34]!.observedAt);}
 assert.deepEqual(periodicComparison(JSON.parse(JSON.stringify(paper)),limits),out);
 assert.equal(periodicComparison(paper,{...limits,stopped:true})[0]!.state,'GLOBAL_STOP');
 assert.notEqual(out[0]!.entries,out[1]!.entries);
});
