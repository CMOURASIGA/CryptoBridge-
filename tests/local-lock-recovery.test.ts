import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {runLocalPaper,readJournal} from '../src/local-paper-runner.js';
import {acquireRunnerLock,ownerState} from '../src/local-runner-lock.js';
import type {Ticker} from '../src/domain.js';
test('dead owner recovery preserves diary; active and uncertain owners fail closed',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-lock-'));
 try{
  let now=Date.now();
  const getQuote=async():Promise<Ticker>=>{now+=1000;const stamp=new Date(now).toISOString();return {exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:stamp,fetchedAt:stamp};};
  const initial=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote});
  const file=join(dir,'runner.lock'),journal=join(dir,'journal.json');
  const before=await readFile(journal,'utf8');
  const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
  await once(child,'spawn');
  const pid=String(child.pid);
  try{
   await writeFile(file,pid);
   await assert.rejects(acquireRunnerLock(dir),/RUNNER_OWNER_ACTIVE/);
   assert.equal(await readFile(file,'utf8'),pid);
   assert.equal(await readFile(journal,'utf8'),before);
  }finally{const exited=once(child,'exit');child.kill('SIGKILL');await exited;}
  assert.equal(ownerState(pid),'DEAD');
  const results=await Promise.allSettled([acquireRunnerLock(dir),acquireRunnerLock(dir)]);
  const winners=results.filter(r=>r.status==='fulfilled');
  try{
   assert.equal(winners.length,1);
   assert.equal(results.filter(r=>r.status==='rejected').length,1);
   assert.equal(await readFile(journal,'utf8'),before);
   await assert.rejects(runLocalPaper({dir,intervalMs:5,maxCycles:1,getQuote}),/RUNNER_GATE_BUSY/);
  }finally{for(const w of winners)if(w.status==='fulfilled')await w.value();}
  const resumed=await runLocalPaper({dir,intervalMs:5,maxCycles:1,now:()=>now,getQuote});
  assert.equal(resumed.cycles,initial.cycles+1);
  assert.deepEqual(resumed.paper.observations[0],initial.paper.observations[0]);
  assert.equal(resumed.paper.observations.length,2);
  const saved=await readFile(journal,'utf8');
  await writeFile(file,'invalid');
  await assert.rejects(acquireRunnerLock(dir),/RUNNER_OWNER_UNKNOWN/);
  assert.equal(await readFile(file,'utf8'),'invalid');
  assert.equal(await readFile(journal,'utf8'),saved);
  assert.deepEqual(await readJournal(dir),resumed);
  console.log('LOCK_RECOVERY_PASS',process.platform,JSON.stringify({cycles:resumed.cycles,observations:resumed.paper.observations.length,activeBlocked:true,concurrentBlocked:true,uncertainPreserved:true}));
 }finally{await rm(dir,{recursive:true,force:true});}
});
