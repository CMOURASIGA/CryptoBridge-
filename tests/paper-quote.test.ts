import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePaperQuote} from '../src/paper-quote.js';
import type {Ticker} from '../src/domain.js';
const now=Date.UTC(2026,11,8,12);
const iso=(n:number)=>new Date(n).toISOString();
const q:Ticker={exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'100',buy:'99',sell:'101',sourceTimestamp:iso(now-1000),fetchedAt:iso(now)};
test('fresh source and retrieval accepted',()=>assert.equal(validatePaperQuote(q,now),100));
test('stale, missing and future source times rejected',()=>{
 for(const sourceTimestamp of [null,iso(now-60001),iso(now+1),'invalid']) assert.throws(()=>validatePaperQuote({...q,sourceTimestamp},now),{code:'STALE_PAPER_QUOTE'});
});
test('stale retrieval cannot be used',()=>assert.throws(()=>validatePaperQuote({...q,sourceTimestamp:iso(now-70000),fetchedAt:iso(now-65000)},now),{code:'STALE_PAPER_QUOTE'}));
test('invalid price rejected',()=>assert.throws(()=>validatePaperQuote({...q,last:'0'},now),{code:'INVALID_PAPER_QUOTE'}));
