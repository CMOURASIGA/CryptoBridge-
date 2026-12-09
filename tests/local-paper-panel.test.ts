import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:http';
import {once} from 'node:events';
import {createPanel} from '../src/local-paper-panel.js';
test('read-only panel uses same journal, displays process state and rejects writes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-panel-'));
 const server=createPanel(dir);
 try{
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const a=server.address();assert.ok(a&&typeof a!=='string');
  const url='http://127.0.0.1:'+a.port;
  const html=await fetch(url);assert.equal(html.status,200);assert.match(await html.text(),/Painel local/);
  const rejected=await new Promise<number>((resolve,reject)=>{
   const req=request(url+'/status',{headers:{Host:'external.example'}},res=>{res.resume();resolve(res.statusCode??0);});req.on('error',reject);req.end();
  });
  assert.equal(rejected,403);
  const initial=await (await fetch(url+'/status')).json();assert.equal(initial.processState,'PAUSED');assert.equal(initial.cashCents,'100000');
  const now=Date.now();const stamp=new Date(now).toISOString();
  const journal={version:1,cycles:2,lastExecution:stamp,status:'FRESH',reason:null,paper:{version:1,observations:[{observedAt:now-1000,quote:{exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:new Date(now-1000).toISOString(),fetchedAt:new Date(now-1000).toISOString()}},{observedAt:now,quote:{exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300100',buy:'300000',sell:'300200',sourceTimestamp:stamp,fetchedAt:stamp}}]}};
  const raw=JSON.stringify(journal);await writeFile(join(dir,'journal.json'),raw);await writeFile(join(dir,'runner.lock'),String(process.pid));
  const active=await (await fetch(url+'/status')).json();assert.equal(active.processState,'ACTIVE_RECENT_CYCLE');assert.equal(active.operations.length,1);assert.equal(active.quoteFreshNow,true);assert.equal(active.cycles,2);
  assert.equal((await fetch(url+'/status',{method:'POST'})).status,405);assert.equal(await readFile(join(dir,'journal.json'),'utf8'),raw);
  await rm(join(dir,'runner.lock'));const paused=await (await fetch(url+'/status')).json();assert.equal(paused.processState,'PAUSED');assert.deepEqual(paused.operations,active.operations);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await rm(dir,{recursive:true,force:true});}
});
