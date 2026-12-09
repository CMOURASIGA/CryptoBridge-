import {emaSeries,macd} from './reference-analysis.js';
import {VirtualPortfolio} from './virtual-portfolio.js';
export type Point={timestamp:number;priceCents:bigint};
export type Rule='EMA'|'MACD'|'RSI'|'HOLD';
const SCALE=100000000n, BPS=10000n;
const ceil=(n:bigint,d:bigint)=>(n+d-1n)/d;
export function signal(rule:Rule,p:readonly number[],holding:boolean):boolean {
 if(p.length<34) return false;
 if(rule==='HOLD')return true;
 if(rule==='EMA')return emaSeries(p,12).at(-1)!>emaSeries(p,26).at(-1)!;
 if(rule==='MACD')return macd(p).histogram>0;
 let gain=0,loss=0;
 for(let i=1;i<=14;i++){const d=p[i]!-p[i-1]!;gain+=Math.max(d,0)/14;loss+=Math.max(-d,0)/14;}
 for(let i=15;i<p.length;i++){const d=p[i]!-p[i-1]!;gain=(gain*13+Math.max(d,0))/14;loss=(loss*13+Math.max(-d,0))/14;}
 const r=loss===0?(gain===0?50:100):100-100/(1+gain/loss);
 return holding?r<70:r<30;
}
export function replay(points:readonly Point[],rule:Rule,initial=100000n,fee=100n,halfSpread=10n,slippage=5n){
 const friction=halfSpread+slippage;
 if(points.length<36||initial<=0n||fee<0n||fee>10000n||halfSpread<0n||slippage<0n||friction>=BPS)throw Error('Invalid replay configuration');
 for(let i=0;i<points.length;i++){const p=points[i]!;if(!Number.isSafeInteger(p.timestamp)||p.timestamp<0||p.priceCents<=0n||p.priceCents>BigInt(Number.MAX_SAFE_INTEGER)||(i>0&&p.timestamp<=points[i-1]!.timestamp))throw Error('Invalid historical chronology or price');}
 const wallet=new VirtualPortfolio(initial,fee);
 const equityCurve:{timestamp:number;equityCents:bigint}[]=[];
 const history:number[]=[];let units=0n;let pending=false;
 const fills:{signalTime:number;fillTime:number;side:'BUY'|'SELL';referenceCents:bigint;fillCents:bigint}[]=[];
 for(let i=0;i<points.length;i++){
  const p=points[i]!;
  if(i>=34){
   const target=i===points.length-1?false:pending;
   if(target&&units===0n){
    const price=ceil(p.priceCents*(BPS+friction),BPS);
    const cash=wallet.snapshot(p.priceCents,p.timestamp).cashCents;
    const budget=cash*BPS/(BPS+fee);
    const q=budget*SCALE/price;
    if(q>0n&&budget>0n){wallet.record('BUY',q,price,p.timestamp);units=q;fills.push({signalTime:points[i-1]!.timestamp,fillTime:p.timestamp,side:'BUY',referenceCents:p.priceCents,fillCents:price});}
   }else if(!target&&units>0n){
    const price=p.priceCents*(BPS-friction)/BPS;
    wallet.record('SELL',units,price,p.timestamp);units=0n;fills.push({signalTime:points[i-1]!.timestamp,fillTime:p.timestamp,side:'SELL',referenceCents:p.priceCents,fillCents:price});
   }
  }
  equityCurve.push({timestamp:p.timestamp,equityCents:wallet.snapshot(p.priceCents,p.timestamp).equityCents});
  history.push(Number(p.priceCents));pending=signal(rule,history,units>0n);
 }
 const last=points.at(-1)!;
 return {rule,replayMode:'HISTORICAL_SIMULATION_ONLY',initial,fee,halfSpread,slippage,fills,equityCurve,...wallet.snapshot(last.priceCents,last.timestamp)};
}
