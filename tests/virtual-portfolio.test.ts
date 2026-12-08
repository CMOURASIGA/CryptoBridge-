import test from 'node:test';
import assert from 'node:assert/strict';
import {VirtualPortfolio} from '../src/virtual-portfolio.js';
import type {Ticker} from '../src/domain.js';
const t=Date.UTC(2025,0,1);
const day=86400000;
// Synthetic historical fixtures, not actual market observations.
test('historical round trip includes both fees and net P&L',()=>{
 const p=new VirtualPortfolio(100000n,100n);
 p.record('BUY',100000000n,50000n,t);
 const a=p.snapshot(60000n,t+day);
 assert.equal(a.cashCents,49500n);assert.equal(a.netResultCents,9500n);assert.equal(a.netLiquidationResultCents,8900n);
 p.record('SELL',100000000n,60000n,t+day);
 const b=p.snapshot(60000n,t+day);
 assert.equal(b.cashCents,108900n);assert.equal(b.feesPaidCents,1100n);assert.equal(b.netResultCents,8900n);assert.equal(b.units,0n);
});
test('loss and fractional holdings are accounted for',()=>{
 const p=new VirtualPortfolio(100000n,100n);
 p.record('BUY',50000000n,50000n,t);
 p.record('SELL',50000000n,40000n,t+day);
 assert.equal(p.snapshot(40000n,t+day).netResultCents,-5450n);
});
test('insufficient cash, holdings and out-of-order entries fail without mutation',()=>{
 const p=new VirtualPortfolio(100000n,100n);
 assert.throws(()=>p.record('BUY',300000000n,50000n,t));
 assert.throws(()=>p.record('SELL',1n,50000n,t));
 p.record('BUY',100000000n,50000n,t);
 assert.throws(()=>p.record('SELL',100000000n,60000n,t));
 assert.equal(p.snapshot(50000n,t).entries.length,1);
});
test('live virtual valuation rejects stale or missing source timestamps',()=>{
 const p=new VirtualPortfolio(100000n,100n);
 const q:Ticker={exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'100',buy:'99',sell:'101',sourceTimestamp:new Date(t-60001).toISOString(),fetchedAt:new Date(t).toISOString()};
 assert.throws(()=>p.snapshotWithQuote(q,t),{code:'STALE_PAPER_QUOTE'});
 assert.throws(()=>p.snapshotWithQuote({...q,sourceTimestamp:null},t),{code:'STALE_PAPER_QUOTE'});
 assert.equal(p.snapshotWithQuote({...q,sourceTimestamp:new Date(t).toISOString()},t).cashCents,100000n);
});
test('fee rounding is conservative at cent precision',()=>{
 const p=new VirtualPortfolio(100n,1n);
 const e=p.record('BUY',100000000n,1n,t);
 assert.equal(e.feeCents,1n);assert.equal(p.snapshot(1n,t).cashCents,98n);
});
