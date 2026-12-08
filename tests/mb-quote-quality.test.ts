import test from 'node:test';
import assert from 'node:assert/strict';
import { MercadoBitcoinAdapter } from '../src/market/mercado-bitcoin.js';

const adapter = (overrides: Record<string, unknown> = {}, status = 200) =>
 new MercadoBitcoinAdapter((async () => new Response(JSON.stringify([{pair:'BTC-BRL',last:'100',buy:'99',sell:'101',date:Date.now(),...overrides}]), {status,headers:{'content-type':'application/json'}})) as typeof fetch);

test('rejects zero prices in each quote field', async () => {
 for (const field of ['last','buy','sell']) await assert.rejects(adapter({[field]:'0'}).getTicker('BTC-BRL'), {code:'INVALID_PROVIDER_RESPONSE'});
});
test('missing, invalid or implausible source date never becomes retrieval time', async () => {
 for (const date of [undefined, null, -1, 1e100, Date.now()+3600000]) {
  const quote=await adapter({date}).getTicker('BTC-BRL');
  assert.equal(quote.sourceTimestamp,null);
  assert.ok(Number.isFinite(Date.parse(quote.fetchedAt)));
 }
});
test('valid source time is normalized independently of retrieval time', async () => {
 const ms=Date.now()-1000;
 for (const date of [Math.floor(ms/1000),ms,ms*1000,ms*1000000]) {
  const quote=await adapter({date}).getTicker('BTC-BRL');
  assert.ok(quote.sourceTimestamp);
  assert.ok(Math.abs(Date.parse(quote.sourceTimestamp!)-ms)<1000);
 }
});
test('provider HTTP 403 fails closed',async()=>{
 await assert.rejects(adapter({},403).getTicker('BTC-BRL'),{code:'PROVIDER_HTTP_ERROR'});
});
