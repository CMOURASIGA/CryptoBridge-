import test from 'node:test';
import assert from 'node:assert/strict';
import {replay,type Rule} from '../src/strategy-replay.js';
// Source: https://1bitcoin.in/brl/2-years, retrieved 2026-12-08.
// Monthly last observations at 23:59 UTC, January 2025 through October 2026.
// Reference prices, not exchange fills. Monthly sample is insufficient for standard MACD warmup.
// Do not interpolate missing daily data or relabel monthly observations as daily.
const monthly=[59809059,49673048,47049042,53447803,59932286,58185532,64788763,58816730,60670316,58892691,48260992,48272196,41367038,34362278,35424408,37933031,37090753,30311605,31917458,40707381,43283193,42130931];
const points=monthly.map((v,i)=>({timestamp:Date.UTC(2025,i+1,0,23,59),priceCents:BigInt(v)}));
test('real monthly fixture is retained but rejected as insufficient for common warmup',()=>{
 assert.equal(points.length,22);
 for(const rule of ['EMA','MACD','RSI','HOLD'] as Rule[])assert.throws(()=>replay(points,rule),/Invalid replay configuration/);
});
