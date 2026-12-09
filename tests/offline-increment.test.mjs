import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:http';
import {openOfflineEngine,FictionalAdapter} from '../src/offline-execution.mjs';
import {createConfigServer} from '../scripts/offline-config.mjs';
test('fresh adapter reconciles persisted fictitious acceptance without resending',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-durable-'));let engine;
 try{
  engine=await openOfflineEngine({dir,enabled:true,adapter:new FictionalAdapter('TIMEOUT_AFTER_ACCEPT')});
  const i={id:'demo-1',pair:'BTC-BRL',side:'BUY',units:100,limitCents:30000000};
  assert.equal((await engine.submit(i)).state,'UNCERTAIN');
  await engine.close();engine=undefined;
  const adapter=new FictionalAdapter();
  engine=await openOfflineEngine({dir,enabled:true,adapter});
  assert.equal((await engine.reconcile()).state,'FILLED');
  assert.equal(adapter.submitCount,0);
  await assert.rejects(engine.submit(i),/DUPLICATE_INTENT/);
 }finally{if(engine)await engine.close();await rm(dir,{recursive:true,force:true});}
});
test('configuration preview masks fixed demo values and refuses all submissions',async()=>{
 const server=createConfigServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port,url='http://127.0.0.1:'+port;
 try{
  const r=await fetch(url);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
  assert.match(r.headers.get('content-security-policy'),/connect-src 'none'/);
  const html=await r.text();assert.equal((html.match(/type="password"/g)||[]).length,2);assert.equal((html.match(/readonly/g)||[]).length,2);
  assert.match(html,/id="test" disabled/);assert.doesNotMatch(html,/localStorage|sessionStorage|<form/);
  const denied=await fetch(url,{method:'POST',body:'DEMO-ONLY'});assert.equal(denied.status,405);assert.equal(await denied.text(),'');
  const hostile=await new Promise((resolve,reject)=>{const q=request(url,{headers:{Host:'external.example'}},r=>{r.resume();resolve(r.statusCode);});q.on('error',reject);q.end();});assert.equal(hostile,403);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
