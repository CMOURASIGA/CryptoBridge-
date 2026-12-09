import test from 'node:test';
import assert from 'node:assert/strict';
import {readOnlyProbe} from '../src/mb-read-only.mjs';
const options={confirmed:true,clientId:'fixture-id',clientSecret:'fixture-secret'};
const base='https://api.mercadobitcoin.net/api/v4';
const fixtures=[{access_token:'fixture-token',token_type:'bearer'},[{id:'fixture-account'}],[{symbol:'BRL',available:'100.00',on_hold:'0',total:'100.00'}],{items:[{instrument:'BTC-BRL',side:'buy',status:'filled',qty:'0.001',filledQty:'0.001',created_at:1796828760}]}];
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
test('only explicit manual opt-in; exactly one token POST and three GETs',async()=>{
 const calls=[];const transport=async(url,init)=>{calls.push({url,init});return response(structuredClone(fixtures[calls.length-1]));};
 await assert.rejects(readOnlyProbe({...options,confirmed:false,transport}),/DISABLED/);
 assert.equal(calls.length,0);
 const result=await readOnlyProbe({...options,transport});
 assert.deepEqual(calls.map(c=>[c.init.method,c.url]),[['POST',base+'/oauth2/token'],['GET',base+'/accounts'],['GET',base+'/accounts/fixture-account/balances'],['GET',base+'/accounts/fixture-account/orders?size=20']]);
 assert.equal(new URLSearchParams(calls[0].init.body).get('scope'),'global');
 assert.equal(new URLSearchParams(calls[0].init.body).get('grant_type'),'client_credentials');
 for(const c of calls){assert.equal(c.init.redirect,'error');assert.equal(c.init.cache,'no-store');}
 for(const c of calls.slice(1)){assert.equal(c.init.headers.Authorization,'Bearer fixture-token');assert.equal(c.init.body,undefined);}
 assert.equal(result.balances[0].total,'100.00');assert.equal(result.recentOrders.length,1);
 assert.doesNotMatch(JSON.stringify(result),/fixture-(token|secret|id|account)/);
});
for(const status of [401,403])for(const stage of [0,1,2,3])test('HTTP '+status+' at stage '+stage+' stops all subsequent requests',async()=>{
 let calls=0;const transport=async()=>{const i=calls++;return i===stage?response({message:'fixture-secret'},status):response(structuredClone(fixtures[i]));};
 await assert.rejects(readOnlyProbe({...options,transport}),{message:['AUTH','ACCOUNTS','BALANCES','ORDERS'][stage]+'_HTTP_'+status});
 assert.equal(calls,stage+1);
});
test('rejects ambiguous accounts and path injection, no extra calls',async()=>{
 for(const accounts of [[{id:'one'},{id:'two'}],[{id:'../withdraw'}]]){
  let calls=0;await assert.rejects(readOnlyProbe({...options,transport:async()=>response(calls++===0?fixtures[0]:accounts)}),/ACCOUNT_SELECTION_REQUIRED_OR_INVALID/);assert.equal(calls,2);
 }
});
test('network errors do not leak original error or credentials',async()=>{
 await assert.rejects(readOnlyProbe({...options,transport:async()=>{throw Error('fixture-secret');}}),{message:'AUTH_NETWORK_ERROR'});
});
