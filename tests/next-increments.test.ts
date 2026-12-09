import test from 'node:test';
import assert from 'node:assert/strict';
import {readAccountDemo} from '../src/account-read-demo.js';
import {compare} from '../src/public-comparison.js';
import {SimulationGuard} from '../src/simulation-guard.js';
test('account demo disabled by default, read-only fixture isolated',()=>{
 assert.throws(()=>readAccountDemo(),/DISABLED/);
 const a=readAccountDemo(true);assert.equal(a.privateAccountEnabled,false);assert.equal(a.tradingEnabled,false);assert.equal(a.source,'MOCK_ONLY');
 assert.equal(a.balances.length,2);assert.equal(a.history.length,1);
 a.balances[0]!.available='0';assert.equal(readAccountDemo(true).balances[0]!.available,'1000.00');
});
test('comparison includes costs and drawdown under common assumptions',()=>{
 const points=Array.from({length:90},(_,i)=>({timestamp:Date.UTC(2025,0,i+1),priceCents:BigInt(Math.round(30000000+5000000*Math.sin(i/5)))}));
 const [ema,hold]=compare(points);assert.equal(ema!.initialCents,hold!.initialCents);assert.equal(hold!.operations,2);
 for(const r of [ema!,hold!]){assert.equal(r.finalCents-r.initialCents,r.netCents);assert.ok(r.feesCents>0n);assert.ok(r.estimatedSpreadAndSlippageCents>0n);assert.ok(r.maxDrawdownPct>=0&&r.maxDrawdownPct<=100);}
});
test('simulated limits, duplicate, pending reconciliation and stop',()=>{
 const g=new SimulationGuard(10000n,15000n);
 const r={id:'a',grossCents:9000n,feeCents:100n,timestamp:Date.UTC(2026,11,9)};
 assert.throws(()=>g.reserve({...r,grossCents:10000n}),/ORDER_LIMIT/);
 g.reserve(r);assert.throws(()=>g.reserve({...r,id:'b'}),/RECONCILIATION_PENDING/);g.reconcile(r);
 assert.throws(()=>g.reserve(r),/DUPLICATE/);assert.throws(()=>g.reserve({...r,id:'b'}),/DAILY_LIMIT/);
 const next={...r,id:'b',timestamp:r.timestamp+86400000};g.reserve(next);
 assert.throws(()=>g.reconcile({...next,feeCents:0n}),/EXECUTION_MISMATCH/);
 assert.throws(()=>g.reserve({...next,id:'c'}),/STOPPED/);
 const stopped=new SimulationGuard(10000n,15000n);stopped.stop();assert.throws(()=>stopped.reserve(r),/STOPPED/);
});
