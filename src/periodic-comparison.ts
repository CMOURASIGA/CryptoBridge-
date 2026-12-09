import {VirtualPortfolio} from './virtual-portfolio.js';
import {SimulationGuard} from './simulation-guard.js';
import {signal} from './strategy-replay.js';
import {validatePaperQuote} from './paper-quote.js';
import type {PaperState} from './live-paper.js';
const SCALE=100000000n;
const ceil=(n:bigint,d:bigint)=>(n+d-1n)/d;
export function periodicComparison(paper:PaperState,limits:{orderLimit:string;dailyLimit:string;stopped:boolean}){
 const observations=paper.observations;
 return (['EMA','HOLD'] as const).map(rule=>{
  const wallet=new VirtualPortfolio(100000n,100n);
  const cap=BigInt(limits.orderLimit),daily=BigInt(limits.dailyLimit);
  const guard=new SimulationGuard(cap,daily);
  const history:number[]=[];
  let pending=false,blocked:string|null=null,lastPrice=1n,lastTime=0;
  for(let i=0;i<observations.length;i++){
   const o=observations[i]!;
   const p=validatePaperQuote(o.quote,o.observedAt);
   lastPrice=BigInt(Math.floor(p*100));lastTime=o.observedAt;
   const s=wallet.snapshot(lastPrice,lastTime);
   // Both strategies enter only after the same 34 accepted observations.
   if(i>=34&&!blocked){
    const side=pending&&s.units===0n?'BUY':!pending&&s.units>0n?'SELL':null;
    if(side){
     const price=side==='BUY'?ceil(BigInt(Math.ceil(Math.max(p,Number(o.quote.sell))*100))*10005n,10000n):BigInt(Math.floor(Math.min(p,Number(o.quote.buy))*100))*9995n/10000n;
     const budget=(cap<s.cashCents?cap:s.cashCents)*10000n/10100n;
     const units=side==='BUY'?budget*SCALE/price:s.units;
     if(units>0n){
      const gross=side==='BUY'?ceil(units*price,SCALE):units*price/SCALE;
      const fee=ceil(gross*100n,10000n);
      const req={id:rule+':'+o.quote.sourceTimestamp,grossCents:gross,feeCents:fee,timestamp:lastTime};
      try{guard.reserve(req);const fill=wallet.record(side,units,price,lastTime);guard.reconcile({...req,grossCents:fill.grossCents,feeCents:fill.feeCents,timestamp:fill.timestamp});}
      catch(e){blocked=e instanceof Error?e.message:'SIMULATION_ERROR';guard.stop();}
     }
    }
   }
   history.push(p);pending=signal(rule,history,wallet.snapshot(lastPrice,lastTime).units>0n);
  }
  const s=wallet.snapshot(lastPrice,lastTime);
  return {rule,initialCents:100000n,observations:history.length,warmupRequired:34,lastUpdate:observations.at(-1)?.quote.sourceTimestamp??null,state:limits.stopped?'GLOBAL_STOP':blocked?'BLOCKED':history.length<35?'WARMUP':'READY',reason:blocked,...s};
 });
}
