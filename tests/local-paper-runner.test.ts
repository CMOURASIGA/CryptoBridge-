import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runLocalPaper,readJournal,display} from '../src/local-paper-runner.js';
import {paperSummary} from '../src/live-paper.js';
import type {Ticker} from '../src/domain.js';
test('automatic simulated cycles without browser, resume and reject duplicate or stale quotes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-paper-'));
 try{
  let now=Date.UTC(2026,11,9,12);
  const quote=(t:number):Ticker=>({exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:new Date(t).toISOString(),fetchedAt:new Date(t).toISOString()});
  const first=await runLocalPaper({dir,intervalMs:5,maxCycles:2,now:()=>now,getQuote:async()=>quote(now+=1000)});
  assert.equal(first.cycles,2);assert.equal(first.paper.observations.length,2);assert.equal(paperSummary(first.paper).operations.length,1);
  const restored=await readJournal(dir);assert.deepEqual(restored,first);
  const duplicate=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote:async()=>quote(now)});
  assert.equal(duplicate.status,'PAUSED');assert.equal(duplicate.reason,'REPEATED_OR_OLDER_QUOTE');
  const stale=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote:async()=>quote(now-61000)});
  assert.equal(stale.reason,'STALE_PAPER_QUOTE');
  const failed=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote:async()=>{throw Error('offline');}});
  assert.equal(failed.status,'PAUSED');assert.deepEqual(failed.paper,first.paper);assert.equal(failed.cycles,5);
  assert.equal(JSON.parse(display(failed)).operations.length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
