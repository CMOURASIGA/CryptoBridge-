import {signal} from './strategy-replay.js';
import {validatePaperQuote} from './paper-quote.js';
import type {Ticker} from './domain.js';
// @ts-ignore standalone JavaScript module, intentionally offline
import {openOfflineEngine,FictionalAdapter} from './offline-execution.mjs';
const SCALE=100000000n;
const ceil=(n:bigint,d:bigint)=>(n+d-1n)/d;
type Limits={capitalCents:number;orderCents:number;exposureCents:number;lossCents:number;spreadBps:number};
type Tick={quote:Ticker;now:number};
type Intent={id:string;pair:string;side:'BUY'|'SELL';units:number;limitCents:number};
type Order={intent:Intent;state:string;filled:number};
export async function offlineEmaCycle({dir,limits,ticks,enabled=false,scenario='FILLED'}:{dir:string;limits:Limits;ticks:AsyncIterable<Tick>|Iterable<Tick>;enabled?:boolean;scenario?:string}){
 if(!enabled)throw Error('OFFLINE_DISABLED');
 if(!limits||!['capitalCents','orderCents','exposureCents','lossCents','spreadBps'].every(k=>Number.isSafeInteger(limits[k as keyof Limits])&&limits[k as keyof Limits]>0)||limits.orderCents>limits.capitalCents||limits.exposureCents>limits.capitalCents||limits.lossCents>limits.capitalCents||limits.spreadBps>10000)throw Error('INVALID_RISK_LIMITS');
 const cap=BigInt(limits.capitalCents),maxOrder=BigInt(limits.orderCents),maxExposure=BigInt(limits.exposureCents),maxLoss=BigInt(limits.lossCents);
 const adapter=new FictionalAdapter(scenario);
 const engine=await openOfflineEngine({dir,enabled:true,adapter});
 const history:number[]=[];let last=-1,reason='END_OF_FIXTURES',accepted=0,discarded=0;
 let cash=cap,units=0n,day='',baseline=cap;
 const operations: {side:string;grossCents:string;feeCents:string}[]=[];
 function reconstruct(){
  cash=cap;units=0n;operations.length=0;
  for(const o of engine.snapshot().orders as Order[]){
   if(o.state!=='FILLED')continue;
   const q=BigInt(o.filled),p=BigInt(o.intent.limitCents);
   const gross=o.intent.side==='BUY'?ceil(q*p,SCALE):q*p/SCALE;
   const fee=ceil(gross,100n);
   if(o.intent.side==='BUY'){cash-=gross+fee;units+=q;}else{cash+=gross-fee;units-=q;}
   if(cash<0n||units<0n)throw Error('INVALID_OFFLINE_POSITION');
   operations.push({side:o.intent.side,grossCents:String(gross),feeCents:String(fee)});
  }
 }
 try{
  // This first cut only starts a new session on a fresh diary. Existing
  // intentions can be reconciled, but risk day and signal history are not reset.
  if(engine.snapshot().orders.length){await engine.reconcile();throw Error('EXISTING_SESSION_REQUIRES_REVIEW');}
  for await(const {quote,now} of ticks){
   if(engine.snapshot().stopped){reason='MANUAL_STOP';break;}
   let price:number;
   try{price=validatePaperQuote(quote,now);if(quote.pair!=='BTC-BRL')throw Error('PAIR');}catch{discarded++;continue;}
   const stamp=Date.parse(quote.sourceTimestamp!);
   if(stamp<=last){discarded++;continue;}last=stamp;
   const bid=Number(quote.buy),ask=Number(quote.sell);
   if(ask<bid||(ask-bid)/((ask+bid)/2)*10000>limits.spreadBps){discarded++;continue;}
   const mark=BigInt(Math.floor(price*100));
   const equity=cash+units*mark/SCALE;
   const date=new Date(now).toISOString().slice(0,10);
   if(date!==day){day=date;baseline=equity;}
   if(baseline-equity>=maxLoss){reason='DAILY_LOSS_LIMIT';await engine.stop();break;}
   if(units*mark/SCALE>maxExposure){reason='EXPOSURE_LIMIT';await engine.stop();break;}
   const target=signal('EMA',history,units>0n);
   accepted++;history.push(price);
   if(history.length<35)continue;
   const side=target&&units===0n?'BUY':!target&&units>0n?'SELL':null;
   if(!side)continue;
   const p=side==='BUY'?ceil(BigInt(Math.ceil(Math.max(ask,price)*100))*10005n,10000n):BigInt(Math.floor(Math.min(bid,price)*100))*9995n/10000n;
   const budget=[cash,maxOrder,maxExposure].reduce((a,b)=>a<b?a:b)*100n/101n;
   const q=side==='BUY'?budget*SCALE/p:units;
   if(q<=0n)continue;
   const gross=side==='BUY'?ceil(q*p,SCALE):q*p/SCALE,fee=ceil(gross,100n);
   if(gross<=0n||gross+fee>maxOrder||side==='BUY'&&(gross+fee>cash||gross>maxExposure)){reason='ORDER_LIMIT';await engine.stop();break;}
   const result=await engine.submit({id:'ema-'+stamp,pair:'BTC-BRL',side,units:Number(q),limitCents:Number(p)});
   if(result.state!=='FILLED'){reason='UNCONFIRMED_EXECUTION';await engine.stop();break;}
   reconstruct();
  }
  return {mode:'OFFLINE_ONLY',accepted,discarded,reason,operations,cashCents:String(cash),units:String(units),submissions:adapter.submitCount,stopped:engine.snapshot().stopped};
 }finally{await engine.close();}
}
