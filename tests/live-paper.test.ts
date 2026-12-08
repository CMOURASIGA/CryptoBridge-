import test from 'node:test';
import assert from 'node:assert/strict';
import {appendObservation,emptyPaper,paperSummary,type PaperState} from '../src/live-paper.js';
import type {Ticker} from '../src/domain.js';
const t=Date.UTC(2026,11,8,12);
function quote(time:number):Ticker{return {exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:new Date(time).toISOString(),fetchedAt:new Date(time).toISOString()};}
test('fresh observations create one signal and one subsequent fictitious fill across reloads',()=>{
 const first=appendObservation(emptyPaper(),quote(t),t);
 assert.equal(paperSummary(first).signals.length,1);assert.equal(paperSummary(first).operations.length,0);
 const restored=JSON.parse(JSON.stringify(first)) as PaperState;
 assert.deepEqual(appendObservation(restored,quote(t),t+1000),first);
 const second=appendObservation(restored,quote(t+2000),t+2000);
 const result=paperSummary(second);
 assert.equal(result.operations.length,1);assert.equal(result.operations[0]!.signalTime,t);assert.equal(result.operations[0]!.executionTime,t+2000);
 assert.ok(result.feesPaidCents>0n);assert.equal(result.cashCents,100000n-result.operations[0]!.gross-result.operations[0]!.fee);
 assert.equal(paperSummary(appendObservation(JSON.parse(JSON.stringify(second)),quote(t+3000),t+3000)).operations.length,1);
});
test('missing, stale or future quotes cannot mutate journal',()=>{
 const state=appendObservation(emptyPaper(),quote(t),t);
 for(const q of [{...quote(t),sourceTimestamp:null},quote(t-61000),quote(t+1000)])assert.throws(()=>appendObservation(state,q,t),{code:'STALE_PAPER_QUOTE'});
 assert.equal(state.observations.length,1);assert.equal(paperSummary(state).operations.length,0);
});
