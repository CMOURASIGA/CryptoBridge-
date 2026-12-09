import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {createPanel} from '../src/local-paper-panel.js';
import {runLocalPaper} from '../src/local-paper-runner.js';
const dir=await mkdtemp(join(tmpdir(),'cb-daily-proof-'));
const server=createPanel(dir);
let browser;
try{
 const now=Date.now(),stamp=new Date(now).toISOString();
 const quote={exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:'300000',buy:'299900',sell:'300100',sourceTimestamp:stamp,fetchedAt:stamp};
 await runLocalPaper({dir,intervalMs:5,maxCycles:2,now:()=>now,getQuote:async()=>quote});
 const original=await readFile(join(dir,'journal.json'),'utf8');
 const journal=JSON.parse(original);
 assert.equal(journal.reason,'REPEATED_OR_OLDER_QUOTE');
 assert.equal(journal.paper.observations.length,1);
 await writeFile(join(dir,'runner.lock'),String(process.pid));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 const chrome=process.env.PANEL_BROWSER;
 assert.ok(chrome,'PANEL_BROWSER must point to existing Chromium browser');
 browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+join(dir,'browser'),url],{stdio:'ignore'});
 let port;
 for(let i=0;i<40;i++){try{port=Number((await readFile(join(dir,'browser','DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await sleep(250);}}
 assert.ok(port,'Browser debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const tab=tabs.find(t=>t.type==='page'&&t.url===url+'/')??tabs.find(t=>t.type==='page');
 assert.ok(tab);
 const ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let id=0;
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;const listener=e=>{const m=JSON.parse(e.data);if(m.id!==n)return;ws.removeEventListener('message',listener);if(m.error)reject(Error(JSON.stringify(m.error)));else resolve(m.result);};ws.addEventListener('message',listener);ws.send(JSON.stringify({id:n,method,params}));});
 try{
  const evaluate=async()=> (await cdp('Runtime.evaluate',{expression:"({bars:[...document.querySelectorAll('progress')].map(p=>[p.value,p.max]),reason:document.getElementById('quoteReason')?.textContent,comparison:document.getElementById('comparison')?.innerText,state:document.getElementById('state')?.textContent})",returnByValue:true})).result.value;
  let dom;
  for(let i=0;i<30;i++){dom=await evaluate();if(dom?.bars?.length===2)break;await sleep(250);}
  assert.deepEqual(dom.bars,[[1,34],[1,34]]);
  assert.match(dom.reason,/REPEATED_OR_OLDER_QUOTE/);
  assert.match(dom.reason,/Aguardando uma nova observação/);
  assert.equal(dom.comparison.match(/Faltam 33/g)?.length,2);
  assert.match(dom.state,/Processo ativo/);
  console.log('PANEL_DAILY_DOM_PASS',JSON.stringify(dom));
  const shot=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
  await writeFile('panel-daily-proof.png',Buffer.from(shot.data,'base64'));
  await rm(join(dir,'runner.lock'));
  for(let i=0;i<20;i++){dom=await evaluate();if(dom.state?.includes('Pausado'))break;await sleep(250);}
  assert.match(dom.state,/Pausado/);
  assert.equal(await readFile(join(dir,'journal.json'),'utf8'),original);
  console.log('PANEL_DAILY_PAUSE_HISTORY_PASS',JSON.stringify(dom));
 }finally{ws.close();}
}finally{
 browser?.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await sleep(500);await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:500});
}
