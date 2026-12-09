import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {offlineEmaCycle} from '../src/offline-ema-cycle.js';
import type {Ticker} from '../src/domain.js';
export const fixtureLimits={capitalCents:100000,orderCents:10000,exposureCents:15000,lossCents:5000,spreadBps:30};
export function* fixtureTicks(){
 const start=Date.UTC(2026,11,9,12);
 // Gradual rise, then moderate decline; no forced liquidation.
 const prices=[...Array.from({length:35},(_,i)=>300000+i*20),...Array.from({length:40},(_,i)=>300680-(i+1)*50)];
 for(const [i,price] of prices.entries()){
  const now=start+i*30000,stamp=new Date(now).toISOString();
  const quote:Ticker={exchange:'mercado_bitcoin',pair:'BTC-BRL',currency:'BRL',last:String(price),buy:String(price-10),sell:String(price+10),sourceTimestamp:stamp,fetchedAt:stamp};
  yield {quote,now};
 }
}
async function main(){
 if(process.argv.length!==3||process.argv[2]!=='--demo-only')throw Error('OFFLINE_DISABLED');
 const dir=await mkdtemp(join(tmpdir(),'cb-ema-demo-'));
 try{
  const result=await offlineEmaCycle({dir,limits:fixtureLimits,ticks:fixtureTicks(),enabled:true});
  console.log(JSON.stringify({...result,limits:fixtureLimits}));
  if(!result.operations.some(o=>o.side==='BUY')||!result.operations.some(o=>o.side==='SELL'))throw Error('DEMO_EXPECTED_BUY_AND_SELL');
 }finally{await rm(dir,{recursive:true,force:true});}
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/offline-ema-demo.ts'))main().catch(e=>{console.error(e instanceof Error?e.message:'OFFLINE_DEMO_FAILED');process.exitCode=1;});
