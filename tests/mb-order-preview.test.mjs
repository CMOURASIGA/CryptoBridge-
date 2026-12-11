import test from 'node:test';
import assert from 'node:assert/strict';
import {previewOrder,publicPreviewQuote} from '../scripts/mb-order-preview.mjs';
import {createBalanceSession} from '../scripts/mb-balances-local.mjs';
const now=Date.now(),timestamp=new Date(now).toISOString();
const snapshot={status:'ready',updatedAt:timestamp,balances:[{asset:'BRL',available:'1000',onHold:'0',total:'1000'},{asset:'BTC',available:'0.01',onHold:'0',total:'0.01'}]};
const quote={pair:'BTC-BRL',source:'MB_PUBLIC',last:'300000',timestamp};
const args={side:'BUY',quantity:'0.001',price:'300000',feePercent:'0.5',quote,snapshot,now};
test('manual buy and sell estimates use fixed decimal arithmetic',()=>{
 assert.deepEqual(previewOrder(args),{ok:true,gross:'300.00',fee:'1.50',total:'301.50'});
 assert.deepEqual(previewOrder({...args,side:'SELL'}),{ok:true,gross:'300.00',fee:'1.50',total:'298.50'});
});
test('missing quote, stale quote, stale balance, insufficient funds and invalid values fail closed',()=>{
 for(const [change,code] of [
  [{quote:null},'QUOTE_UNAVAILABLE'],
  [{quote:{...quote,timestamp:new Date(now-60001).toISOString()}},'QUOTE_EXPIRED'],
  [{snapshot:{...snapshot,updatedAt:new Date(now-120001).toISOString()}},'BALANCE_UNAVAILABLE'],
  [{quantity:'0.004'},'INSUFFICIENT_BALANCE'],
  [{side:'SELL',quantity:'0.02'},'INSUFFICIENT_BALANCE'],
  [{quantity:'-1'},'INVALID_VALUES'],[{price:'NaN'},'INVALID_VALUES'],[{feePercent:'101'},'INVALID_VALUES'],[{side:'AUTO'},'INVALID_VALUES']
 ])assert.deepEqual(previewOrder({...args,...change}),{ok:false,code});
});
test('public quote makes exactly one unauthenticated GET and fails closed',async()=>{
 let calls=0;
 const result=await publicPreviewQuote(async(url,opts)=>{
  calls++;assert.equal(url,'https://api.mercadobitcoin.net/api/v4/tickers?symbols=BTC-BRL');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,undefined);
  return new Response(JSON.stringify([{pair:'BTC-BRL',last:'300000',date:Math.floor(now/1000)}]));
 });
 assert.equal(calls,1);assert.equal(result.last,'300000');
 assert.equal(await publicPreviewQuote(async()=>{throw Error('unavailable');}),null);
});
test('authorized one-shot page includes calculator with no network or form submission permission',async()=>{
 const {server,secret}=createBalanceSession(snapshot,{quote});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  const r=await fetch(origin+'/account-real',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:secret}).toString()});
  assert.equal(r.status,200);const html=await r.text();
  assert.match(html,/Prévia local de ordem/);assert.match(html,/Calcular prévia/);assert.match(r.headers.get('content-security-policy'),/connect-src 'none'; form-action 'none'/);
  const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
  new Function(script);assert.ok(!script.includes('fetch('));assert.ok(!html.includes(secret));
  for(const path of ['/orders','/withdraw','/transfer'])assert.equal((await fetch(origin+path,{method:'POST'})).status,405);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
