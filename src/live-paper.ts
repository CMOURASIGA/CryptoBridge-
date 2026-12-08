import type {Ticker} from './domain.js';
import {validatePaperQuote} from './paper-quote.js';
import {VirtualPortfolio} from './virtual-portfolio.js';

export type Observation={quote:Ticker;observedAt:number};
export type PaperState={version:1;observations:Observation[]};
export const emptyPaper=():PaperState=>({version:1,observations:[]});
export function appendObservation(state:PaperState,quote:Ticker,now:number):PaperState{
 validatePaperQuote(quote,now);
 if(quote.pair!=='BTC-BRL')throw Error('Par inválido');
 const previous=state.observations.at(-1);
 if(previous&&Date.parse(quote.sourceTimestamp!)<=Date.parse(previous.quote.sourceTimestamp!))return state;
 return {version:1,observations:[...state.observations,{quote,observedAt:now}]};
}
export function paperSummary(state:PaperState){
 const wallet=new VirtualPortfolio(100000n,100n);
 const signals:{time:number;type:string}[]=[];
 const operations:{signalTime:number;executionTime:number;gross:bigint;fee:bigint;estimatedSlippage:bigint}[]=[];
 let lastPrice=1n;
 for(let i=0;i<state.observations.length;i++){
  const o=state.observations[i]!;
  const p=validatePaperQuote(o.quote,o.observedAt);
  lastPrice=BigInt(Math.floor(p*100));
  if(i===0)signals.push({time:o.observedAt,type:'Entrada demonstrativa'});
  // Fixed educational scenario: one hypothetical purchase on next distinct fresh observation.
  if(i>=1&&operations.length===0){
   const reference=BigInt(Math.ceil(Math.max(Number(o.quote.sell),p)*100));
   const price=(reference*10005n+9999n)/10000n;
   const units=9900n*100000000n/price;
   if(units>0n&&o.observedAt>state.observations[0]!.observedAt){
    const entry=wallet.record('BUY',units,price,o.observedAt);
    operations.push({signalTime:state.observations[0]!.observedAt,executionTime:o.observedAt,gross:entry.grossCents,fee:entry.feeCents,estimatedSlippage:((price-reference)*units+99999999n)/100000000n});
   }
  }
 }
 return {strategy:'Cenário fixo: compra fictícia única de até R$ 100, com manutenção',signals,operations,...wallet.snapshot(lastPrice,state.observations.at(-1)?.observedAt??0)};
}
