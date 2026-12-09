import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openOfflineEngine,FictionalAdapter} from '../src/offline-execution.mjs';
const intent={id:'fixture-001',pair:'BTC-BRL',side:'BUY',units:100,limitCents:30000000};
const withDir=fn=>async()=>{const dir=await mkdtemp(join(tmpdir(),'cb-offline-'));try{await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}};
test('disabled by default and intent persisted before fictitious submission',withDir(async dir=>{
 const adapter=new FictionalAdapter();
 await assert.rejects(openOfflineEngine({dir,adapter}),/OFFLINE_DISABLED/);
 const submit=adapter.submit.bind(adapter);
 adapter.submit=async i=>{
  const saved=JSON.parse(await readFile(join(dir,'offline-intents.json'),'utf8'));
  assert.equal(saved.orders[0].state,'PENDING');
  assert.deepEqual(saved.orders[0].intent,i);
  return submit(i);
 };
 const e=await openOfflineEngine({dir,enabled:true,adapter});
 try{assert.equal((await e.submit(intent)).state,'FILLED');assert.equal(adapter.submitCount,1);await assert.rejects(e.submit(intent),/DUPLICATE_INTENT/);}
 finally{await e.close();}
}));
test('timeout after acceptance: reconcile by lookup after reopen, never resubmit',withDir(async dir=>{
 const adapter=new FictionalAdapter('TIMEOUT_AFTER_ACCEPT');
 let e=await openOfflineEngine({dir,enabled:true,adapter});
 try{assert.equal((await e.submit(intent)).state,'UNCERTAIN');await assert.rejects(e.submit({...intent,id:'other'}),/UNRESOLVED_INTENT/);}
 finally{await e.close();}
 e=await openOfflineEngine({dir,enabled:true,adapter});
 try{assert.equal((await e.reconcile()).state,'FILLED');assert.equal(adapter.submitCount,1);await assert.rejects(e.submit(intent),/DUPLICATE_INTENT/);}
 finally{await e.close();}
}));
test('timeout before acceptance or lost adapter state: not found remains uncertain after restart',withDir(async dir=>{
 const adapter=new FictionalAdapter('TIMEOUT_BEFORE_ACCEPT');
 let e=await openOfflineEngine({dir,enabled:true,adapter});
 try{assert.equal((await e.submit(intent)).state,'UNCERTAIN');}finally{await e.close();}
 const replacement=new FictionalAdapter();
 e=await openOfflineEngine({dir,enabled:true,adapter:replacement});
 try{assert.equal((await e.reconcile()).state,'UNCERTAIN');await assert.rejects(e.submit(intent),/DUPLICATE_INTENT/);await assert.rejects(e.submit({...intent,id:'other'}),/UNRESOLVED_INTENT/);assert.equal(replacement.submitCount,0);}
 finally{await e.close();}
}));
test('persisted pending intent from interruption is reconciled without submission',withDir(async dir=>{
 await writeFile(join(dir,'offline-intents.json'),JSON.stringify({version:1,stopped:false,orders:[{intent,state:'PENDING',filled:0}]}));
 const adapter=new FictionalAdapter();
 const e=await openOfflineEngine({dir,enabled:true,adapter});
 try{await assert.rejects(e.submit({...intent,id:'other'}),/UNRESOLVED_INTENT/);assert.equal((await e.reconcile()).state,'UNCERTAIN');assert.equal(adapter.submitCount,0);}
 finally{await e.close();}
}));
test('partial fill blocks additional intent and preserves cumulative fill on inconsistent lookup',withDir(async dir=>{
 const adapter=new FictionalAdapter('PARTIAL');
 const e=await openOfflineEngine({dir,enabled:true,adapter});
 try{assert.equal((await e.submit(intent)).filled,50);await assert.rejects(e.submit({...intent,id:'other'}),/UNRESOLVED_INTENT/);adapter.lookup=async()=>({id:intent.id,state:'FILLED',filled:49});const r=await e.reconcile();assert.equal(r.state,'UNCERTAIN');assert.equal(r.filled,50);assert.equal(adapter.submitCount,1);}
 finally{await e.close();}
}));
test('single writer and persistent manual stop',withDir(async dir=>{
 const adapter=new FictionalAdapter();
 let e=await openOfflineEngine({dir,enabled:true,adapter});
 try{await assert.rejects(openOfflineEngine({dir,enabled:true,adapter}),{code:'EEXIST'});await e.stop();}
 finally{await e.close();}
 e=await openOfflineEngine({dir,enabled:true,adapter});
 try{await assert.rejects(e.submit(intent),/MANUAL_STOP/);assert.equal(adapter.submitCount,0);}
 finally{await e.close();}
}));
test('corrupt journal fails closed',withDir(async dir=>{
 await writeFile(join(dir,'offline-intents.json'),'{broken');
 const adapter=new FictionalAdapter();
 await assert.rejects(openOfflineEngine({dir,enabled:true,adapter}));
 assert.equal(adapter.submitCount,0);
}));

test('graceful close releases writer file and socket once; reopen same directory',withDir(async dir=>{
 const first=await openOfflineEngine({dir,enabled:true,adapter:new FictionalAdapter()});
 let next;
 try{
  assert.equal((await first.submit(intent)).state,'FILLED');
  const before=await readFile(join(dir,'offline-intents.json'),'utf8');
  await first.close();
  await first.close();
  await assert.rejects(readFile(join(dir,'offline-writer.lock')),{code:'ENOENT'});
  next=await openOfflineEngine({dir,enabled:true,adapter:new FictionalAdapter()});
  assert.equal(await readFile(join(dir,'offline-intents.json'),'utf8'),before);
  assert.equal(next.snapshot().orders.length,1);
  await assert.rejects(next.submit(intent),/DUPLICATE_INTENT/);
  await first.close();
  assert.equal(await readFile(join(dir,'offline-writer.lock'),'utf8'),String(process.pid));
  await assert.rejects(openOfflineEngine({dir,enabled:true,adapter:new FictionalAdapter()}),{code:'EEXIST'});
 }finally{if(next)await next.close();await first.close();}
 await assert.rejects(readFile(join(dir,'offline-writer.lock')),{code:'ENOENT'});
}));
test('close while busy rejects without releasing writer ownership',withDir(async dir=>{
 const adapter=new FictionalAdapter();
 let unblock,entered;
 const ready=new Promise(resolve=>{entered=resolve;});
 const hold=new Promise(resolve=>{unblock=resolve;});
 const submit=adapter.submit.bind(adapter);
 adapter.submit=async i=>{entered();await hold;return submit(i);};
 const e=await openOfflineEngine({dir,enabled:true,adapter});
 const pending=e.submit(intent);
 try{await ready;await assert.rejects(e.close(),/ENGINE_BUSY/);await assert.rejects(openOfflineEngine({dir,enabled:true,adapter:new FictionalAdapter()}),{code:'EEXIST'});}
 finally{unblock();try{await pending;}finally{await e.close();}}
 await assert.rejects(readFile(join(dir,'offline-writer.lock')),{code:'ENOENT'});
}));
