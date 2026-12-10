import test from 'node:test';
import assert from 'node:assert/strict';
import {get} from 'node:http';
import {readBalancesOnly} from '../src/mb-read-only.mjs';
import {createBalanceSession,querySnapshot,renderRealBalances} from '../scripts/mb-balances-local.mjs';
const base='https://api.mercadobitcoin.net/api/v4';
const input={confirmed:true,clientId:'fake-id',clientSecret:'fake-secret'};
function mock(balances=[{symbol:'BRL',available:'100.00',on_hold:'20.00',total:'120.00'}],failure=null){
 const calls=[];
 const transport=async(url,opts)=>{
  calls.push([url,opts.method]);
  const step=calls.length;
  assert.equal(url,[base+'/oauth2/token',base+'/accounts',base+'/accounts/fake-account/balances'][step-1]);
  assert.equal(opts.method,step===1?'POST':'GET');
  assert.equal(opts.redirect,'error');
  if(step>1)assert.equal(opts.headers.Authorization,'Bearer fake-token');
  const data=[{access_token:'fake-token',token_type:'bearer'},[{id:'fake-account'}],balances][step-1];
  return new Response(JSON.stringify(data),{status:failure===step?403:200,headers:{'Content-Type':'application/json'}});
 };
 return {calls,transport};
}
test('only authentication, account discovery and balances are requested',async()=>{
 const m=mock();const result=await readBalancesOnly({...input,transport:m.transport});
 assert.equal(m.calls.length,3);assert.deepEqual(result.balances,[{asset:'BRL',available:'100.00',onHold:'20.00',total:'120.00'}]);
 assert.ok(!JSON.stringify(result).includes('fake-token'));assert.ok(!JSON.stringify(result).includes('fake-account'));
 assert.ok(Number.isFinite(Date.parse(result.updatedAt)));
});
test('denial and malformed balances fail closed without any fictitious fallback',async()=>{
 for(const step of [1,2,3]){
  const m=mock(undefined,step);const s=await querySnapshot({...input,transport:m.transport});
  assert.deepEqual(s,{status:'error',balances:[],updatedAt:null});assert.equal(m.calls.length,step);
  assert.ok(!renderRealBalances(s).includes('120.00'));
 }
 const invalid=mock([{symbol:'BRL',available:'bad',on_hold:'0',total:'0'}]);
 assert.equal((await querySnapshot({...input,transport:invalid.transport})).status,'error');
 const empty=mock([]);assert.match(renderRealBalances(await querySnapshot({...input,transport:empty.transport})),/Nenhum ativo/);
 const disabled=mock();assert.equal((await querySnapshot({...input,confirmed:false,transport:disabled.transport})).status,'error');assert.equal(disabled.calls.length,0);
});
test('loopback snapshot requires local session code, consumes once, no cache', {timeout:10000},async()=>{
 const m=mock();const snapshot=await querySnapshot({...input,transport:m.transport});
 const {server,secret}=createBalanceSession(snapshot);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const post=(code,requestOrigin=origin)=>fetch(origin+'/account-real',{method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code}).toString()});
 try{
  const page=await fetch(origin+'/account-real');assert.equal(page.status,200);assert.equal(page.headers.get('referrer-policy'),'same-origin');assert.ok(!(await page.text()).includes('120.00'));
  assert.equal(await new Promise((resolve,reject)=>{const q=get(origin+'/account-real',{headers:{Host:'example.invalid'}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});q.on('error',reject);}),403);
  assert.equal((await post(secret,'http://example.invalid')).status,403);
  assert.equal((await post(secret,'null')).status,403);
  assert.equal((await fetch(origin+'/account-real',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:secret}).toString()})).status,403);
  const malformed='é'+'a'.repeat(63);
  const oversized='é'.repeat(64);
  const encodedSize=code=>Buffer.byteLength(new URLSearchParams({code}).toString(),'utf8');
  assert.ok(encodedSize(malformed)<=256,'malformed code must reach code validation');
  assert.equal((await post(malformed)).status,403);
  assert.ok(encodedSize(oversized)>256,'oversized encoded body must reach size guard');
  assert.equal((await post(oversized)).status,413);
  assert.equal((await post('0'.repeat(64))).status,403);
  const result=await post(secret);assert.equal(result.status,200);assert.match(result.headers.get('cache-control'),/no-store/);assert.equal(result.headers.get('referrer-policy'),'no-referrer');
  const html=await result.text();assert.match(html,/120\.00/);assert.match(html,/somente leitura/);assert.ok(!html.includes('fake-token'));assert.ok(!html.includes('fake-secret'));
  assert.equal((await post(secret)).status,410);
  assert.equal(m.calls.length,3);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('expired snapshot cannot be consumed even with valid code and origin', {timeout:10000},async()=>{
 const {server,secret}=createBalanceSession({status:'ready',balances:[],updatedAt:new Date().toISOString()},{ttlMs:10});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  await new Promise(resolve=>setTimeout(resolve,50));
  const result=await fetch(origin+'/account-real',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:secret}).toString()});
  assert.equal(result.status,410);assert.ok(!(await result.text()).includes('<table>'));
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
