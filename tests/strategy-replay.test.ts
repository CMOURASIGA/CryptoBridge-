import test from 'node:test';
import assert from 'node:assert/strict';
import {replay,signal,type Rule} from '../src/strategy-replay.js';
const points=Array.from({length:80},(_,i)=>({timestamp:Date.UTC(2025,0,1+i),priceCents:BigInt(50000000+Math.round(5000000*Math.sin(i/5)))}));
const rules:Rule[]=['EMA','MACD','RSI','HOLD'];
test('future changes cannot affect earlier fills',()=>{
 const changed=points.map((p,i)=>i>=60?{...p,priceCents:p.priceCents*2n}:p);
 for(const rule of rules){
  const a=replay(points,rule),b=replay(changed,rule);
  assert.deepEqual(a.fills.filter(f=>f.fillTime<points[60]!.timestamp),b.fills.filter(f=>f.fillTime<points[60]!.timestamp));
  for(const f of a.fills)assert.ok(f.signalTime<f.fillTime);
 }
});
test('all strategies reconcile cash and deduct adverse spread, slippage and fees',()=>{
 for(const rule of rules){
  const r=replay(points,rule);let cash=r.initial;
  for(let i=0;i<r.entries.length;i++){
   const e=r.entries[i]!,f=r.fills[i]!;
   assert.ok(e.feeCents>0n);
   assert.ok(f.side==='BUY'?f.fillCents>f.referenceCents:f.fillCents<f.referenceCents);
   cash+=e.side==='BUY'?-e.grossCents-e.feeCents:e.grossCents-e.feeCents;
  }
  assert.equal(r.cashCents,cash);assert.equal(r.units,0n);assert.equal(r.netResultCents,cash-r.initial);
 }
 const free=replay(points,'HOLD',100000n,0n,0n,0n);
 const paid=replay(points,'HOLD');
 assert.ok(paid.cashCents<free.cashCents);
});
test('common warmup and chronology',()=>{
 for(const rule of rules)assert.equal(signal(rule,Array(33).fill(100),false),false);
 assert.throws(()=>replay([...points].reverse(),'EMA'));
 assert.equal(replay(points,'HOLD').entries.length,2);
});
