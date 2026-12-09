import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runLocalPaper,readJournal,display} from '../src/local-paper-runner.js';
import type {Ticker} from '../src/domain.js';
test('isolated automatic simulation blocks excessive purchase and retains stop on restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-guard-'));
 try{
  let now=Date.UTC(2026,11,9,12);let calls=0;
  const getQuote=async():Promise<Ticker>=>{calls++;now+=1000;return {exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:new Date(now).toISOString(),fetchedAt:new Date(now).toISOString()};};
  const j=await runLocalPaper({dir,intervalMs:5,maxCycles:2,now:()=>now,getQuote,limits:{orderCents:5000n,dailyCents:10000n}});
  assert.equal(j.cycles,2);assert.equal(j.reason,'ORDER_LIMIT');assert.equal(j.guard?.stopped,true);assert.equal(j.paper.observations.length,1);
  assert.equal(JSON.parse(display(j)).cashCents,'100000');assert.equal(JSON.parse(display(j)).operations.length,0);
  assert.deepEqual(await readJournal(dir),j);
  const resumed=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote});
  assert.equal(calls,2);assert.equal(resumed.reason,'GUARD_STOPPED');assert.deepEqual(resumed.guard,j.guard);assert.deepEqual(resumed.paper,j.paper);
  assert.equal(resumed.guard?.orderLimit,'5000');assert.equal(resumed.guard?.dailyLimit,'10000');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('confirmed operation and explicit stop survive restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-confirm-'));
 try{
  let now=Date.UTC(2026,11,9,12);
  const getQuote=async():Promise<Ticker>=>{now+=1000;return {exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:new Date(now).toISOString(),fetchedAt:new Date(now).toISOString()};};
  const j=await runLocalPaper({dir,intervalMs:5,maxCycles:2,now:()=>now,getQuote});
  assert.equal(j.guard?.confirmed.length,1);
  const next=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote});
  assert.deepEqual(next.guard?.confirmed,j.guard?.confirmed);
  const stopped=await runLocalPaper({dir,intervalMs:5,stopRequested:true});
  assert.equal(stopped.guard?.reason,'MANUAL_STOP');
  assert.deepEqual(await readJournal(dir),stopped);
 }finally{await rm(dir,{recursive:true,force:true});}
});
