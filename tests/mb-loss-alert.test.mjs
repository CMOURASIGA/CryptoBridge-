import test from 'node:test';
import assert from 'node:assert/strict';
import {lossStep} from '../scripts/mb-loss-alert.mjs';
import {createBalanceSession} from '../scripts/mb-balances-local.mjs';
const now=Date.now(),stamp=new Date(now).toISOString();
const snapshot={status:'ready',updatedAt:stamp,balances:[{asset:'BTC',total:'0.1',available:'0.08',onHold:'0.02'},{asset:'BRL',total:'500',available:'400',onHold:'100'},{asset:'ETH',total:'100'}]};
const quote=(last='300000',at=now)=>({pair:'BTC-BRL',source:'MB_PUBLIC',last,timestamp:new Date(at).toISOString()});
const step=(state,last='300000',extra={},at=now)=>lossStep(state,{snapshot,quote:quote(last,at),...extra},at);
const config={referencePrice:'300000',limitBRL:'1000',confirmed:true};
test('disabled by default, totals counted once, confirmation required',()=>{
 const r=step(null);assert.equal(r.code,'DISABLED');assert.equal(r.estimate,30500);assert.equal(r.event,false);
 assert.equal(step(null,'300000',{configure:{...config,confirmed:false}}).code,'CONFIG_INVALID');
 assert.equal(step(null,'300000',{configure:{...config,limitBRL:'0'}}).code,'CONFIG_INVALID');
 assert.equal(step(null,'280000',{configure:config}).event,false);
});
test('cross once, deduplicate below limit, rearm after recovery',()=>{
 let r=step(null,'300000',{configure:config});assert.equal(r.event,false);
 r=step(r.state,'290000');assert.equal(r.event,true);assert.equal(r.difference,-1000);
 r=step(r.state,'280000');assert.equal(r.event,false);
 r=step(r.state,'300000');assert.equal(r.event,false);
 r=step(r.state,'290000');assert.equal(r.event,true);
});
test('balance changes excluded from fixed BTC metric, unavailable quotes never trigger',()=>{
 let r=step(null,'300000',{configure:config});
 const changed={...snapshot,balances:[{asset:'BTC',total:'0.01'},{asset:'BRL',total:'1'}]};
 r=step(r.state,'300000',{snapshot:changed});assert.equal(r.estimate,3001);assert.equal(r.difference,0);assert.equal(r.event,false);
 r=step(r.state,'300000',{quote:null});assert.equal(r.code,'QUOTE_UNAVAILABLE');assert.equal(r.event,false);assert.equal(r.estimate,null);
 r=step(r.state,'300000',{quote:quote('290000',now-60001)});assert.equal(r.event,false);
 r=step(r.state,'300000',{},now+120001);assert.equal(r.balanceOK,false);assert.equal(r.estimate,null);assert.equal(r.difference,0);assert.equal(r.event,false);
});
test('local route only serves public quote after one-shot authorized unlock',async()=>{
 let calls=0;
 const {server,secret}=createBalanceSession(snapshot,{quote:quote(),lossEnabled:true,quoteReader:async()=>{calls++;return quote();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const poll=(key,from=origin)=>fetch(origin+'/loss-quote',{method:'POST',headers:{Origin:from,'X-Loss-Session':key}});
 try{
  assert.equal((await poll('0'.repeat(64))).status,403);
  const res=await fetch(origin+'/account-real',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:secret}).toString()});
  assert.equal(res.status,200);assert.match(res.headers.get('content-security-policy'),/connect-src 'self'; form-action 'none'/);
  const html=await res.text();assert.match(html,/Alerta de variação/);assert.ok(!html.includes(secret));
  const key=html.match(/,access="([a-f0-9]{64})"/)[1];
  assert.equal((await poll(key,'http://example.invalid')).status,403);
  assert.equal((await poll(key)).status,200);assert.equal(calls,1);
  assert.equal((await poll(key)).status,429);assert.equal(calls,1);
  for(const path of ['/orders','/cancel','/withdraw','/transfer'])assert.equal((await fetch(origin+path,{method:'POST'})).status,405);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
