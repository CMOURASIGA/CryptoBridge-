import test from 'node:test';
import assert from 'node:assert/strict';
import {VirtualPortfolio} from '../src/virtual-portfolio.js';
// Source: https://1bitcoin.in/brl/2-years ; last recorded price (UTC), retrieved 2026-12-08.
// Fixed dates and quantity, not a trading strategy. Reference observations, not exchange fills.
const sample=[['2025-01-31T23:59:00Z',59809059n],['2025-02-28T23:59:00Z',49673048n],['2025-03-31T23:59:00Z',47049042n]] as const;
test('fixed real BTC/BRL reference replay reconciles every step without future data',()=>{
 const p=new VirtualPortfolio(100000n,100n);const units=100000n;
 const [first,middle,last]=sample;
 const buy=p.record('BUY',units,first[1],Date.parse(first[0]));
 assert.equal(buy.grossCents,59810n);assert.equal(buy.feeCents,599n);
 assert.equal(p.snapshot(first[1],Date.parse(first[0])).cashCents,39591n);
 const mark=p.snapshot(middle[1],Date.parse(middle[0]));
 assert.equal(mark.marketValueCents,49673n);assert.equal(mark.equityCents,89264n);
 const sell=p.record('SELL',units,last[1],Date.parse(last[0]));
 assert.equal(sell.grossCents,47049n);assert.equal(sell.feeCents,471n);
 const end=p.snapshot(last[1],Date.parse(last[0]));
 assert.equal(end.cashCents,86169n);assert.equal(end.units,0n);assert.equal(end.feesPaidCents,1070n);assert.equal(end.netResultCents,-13831n);
 assert.equal(end.cashCents,100000n-buy.grossCents-buy.feeCents+sell.grossCents-sell.feeCents);
});
