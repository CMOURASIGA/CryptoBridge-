import test from 'node:test';
import {get} from 'node:http';
import assert from 'node:assert/strict';
import {accountDemoState,renderAccountDemo} from '../scripts/offline-account-demo.mjs';
import {createProtectedConfigServer} from '../scripts/offline-config.mjs';
const at=new Date('2026-12-10T12:34:56Z');
test('fixed fictitious asset totals and explicit disconnected state',()=>{
 const s=accountDemoState('balances',at);
 assert.equal(s.connected,false);assert.equal(s.source,'FIXTURE_ONLY');assert.equal(s.updatedAt,at.toISOString());
 assert.deepEqual(s.rows.map(r=>r.asset),['BTC','BRL','ETH']);
 for(const r of s.rows){const scaled=x=>BigInt(x.replace('.','').padEnd(x.includes('.')?x.indexOf('.')+8: x.length+8,'0'));assert.equal(scaled(r.available)+scaled(r.reserved),scaled(r.total));}
 assert.deepEqual(accountDemoState('balances',new Date()).rows,s.rows);
 const html=renderAccountDemo(s,'test');
 for(const label of ['Ativo','Disponível','Em ordens','Total','Conta real não conectada','0,01250000','2026-12-10T12:34:56.000Z','09:34:56'])assert.ok(html.includes(label),label);
});
test('empty and error never render old balances or successful timestamp',()=>{
 const empty=accountDemoState('empty',at),error=accountDemoState('error',at);
 assert.deepEqual(empty.rows,[]);assert.deepEqual(error.rows,[]);assert.equal(error.updatedAt,null);
 for(const state of [empty,error]){
  const html=renderAccountDemo(state,'test');
  assert.ok(!html.includes('<tbody>'));assert.ok(!html.includes('0,01250000'));assert.ok(!html.includes('850,00'));assert.ok(html.includes('Conta real não conectada'));
 }
 assert.ok(renderAccountDemo(empty).includes('Nenhum ativo'));
 assert.ok(renderAccountDemo(error).includes('Indisponível'));
 assert.ok(!renderAccountDemo(error).includes('<time '));
 assert.throws(()=>accountDemoState('real'),/INVALID_DEMO_SCENARIO/);
});
test('local navigation, read-only fixture routes, no cache or credential requirement', {timeout:10000},async()=>{
 const server=createProtectedConfigServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const config=await fetch(base);assert.match(await config.text(),/href="\/account-demo"/);
  for(const [suffix,status,fragment] of [['',200,'<tbody>'],['?scenario=empty',200,'Nenhum ativo'],['?scenario=error',503,'Nenhum saldo atual disponível'],['',200,'<tbody>']]){
   const r=await fetch(base+'/account-demo'+suffix);const html=await r.text();
   assert.equal(r.status,status);assert.equal(r.headers.get('cache-control'),'no-store');assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
   assert.ok(html.includes(fragment));assert.ok(html.includes('href="/"'));assert.ok(!html.includes('type="password"'));
   if(suffix)assert.ok(!html.includes('0,01250000'));
  }
  assert.equal((await fetch(base+'/account-demo',{method:'POST',body:'{}'})).status,405);
  assert.equal((await fetch(base+'/account-demo?scenario=real')).status,405);
  // fetch may normalize Host to the URL authority. Use the native HTTP
  // client and observe the header actually received before asserting denial.
  let receivedHost;
  server.prependOnceListener('request',req=>{receivedHost=req.headers.host;});
  const denied=await new Promise((resolve,reject)=>{
   const req=get(base+'/account-demo',{headers:{Host:'example.invalid'}},res=>{
    res.resume();res.once('end',()=>resolve(res.statusCode));res.once('error',reject);
   });
   req.setTimeout(3000,()=>req.destroy(Error('HOST_TEST_TIMEOUT')));
   req.once('error',reject);
  });
  assert.equal(receivedHost,'example.invalid','server must receive deliberately invalid Host');
  assert.equal(denied,403);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
