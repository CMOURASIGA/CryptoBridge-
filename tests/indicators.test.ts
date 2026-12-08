import test from 'node:test';
import assert from 'node:assert/strict';
import { emaSeries, macd } from '../src/reference-analysis.js';
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-9);
test('EMA uses SMA seed and standard smoothing',()=>{
 assert.deepEqual(emaSeries([1,2,3,4,5],3),[2,3,4]);
 near(emaSeries([2,4,8],2).at(-1)!,19/3);
});
test('MACD constant series is zero',()=>{
 const m=macd(Array(60).fill(100)); near(m.value,0);near(m.signal,0);near(m.histogram,0);
});
test('MACD linear series has exact steady difference',()=>{
 const m=macd(Array.from({length:60},(_,i)=>100+i));near(m.value,7);near(m.signal,7);near(m.histogram,0);
});
test('EMA rejects insufficient or nonfinite data',()=>{
 assert.throws(()=>emaSeries([1],2));assert.throws(()=>emaSeries([1,NaN],2));
});
