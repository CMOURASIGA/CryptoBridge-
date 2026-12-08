import {ProviderError,type Ticker} from './domain.js';
import {validatePaperQuote} from './paper-quote.js';

const SCALE=100000000n;
type Side='BUY'|'SELL';
type Entry=Readonly<{side:Side;units:bigint;priceCents:bigint;grossCents:bigint;feeCents:bigint;timestamp:number}>;
const fail=(message:string):never=>{throw new ProviderError('INVALID_VIRTUAL_SCENARIO',message);};
const ceil=(n:bigint,d:bigint)=>(n+d-1n)/d;

/** Offline educational accounting only; no exchange actions or credentials. */
export class VirtualPortfolio {
 private cash:bigint;
 private units=0n;
 private fees=0n;
 private lastTime=-1;
 private entries:Entry[]=[];
 constructor(private readonly initialCents:bigint,private readonly feeBps:bigint,readonly pair='BTC-BRL'){
  if(initialCents<=0n||feeBps<0n||feeBps>10000n||!/^[A-Z0-9]{2,15}-BRL$/.test(pair))fail('Invalid virtual portfolio configuration.');
  this.cash=initialCents;
 }
 /** Explicit hypothetical historical inputs, chronological, no inferred trades. */
 record(side:Side,units:bigint,priceCents:bigint,timestamp:number):Entry {
  if((side!=='BUY'&&side!=='SELL')||units<=0n||priceCents<=0n||!Number.isSafeInteger(timestamp)||timestamp<0||timestamp<=this.lastTime)fail('Invalid or nonchronological scenario entry.');
  const gross=side==='BUY'?ceil(units*priceCents,SCALE):units*priceCents/SCALE;
  if(gross<=0n)fail('Notional below one cent.');
  const fee=ceil(gross*this.feeBps,10000n);
  if(side==='BUY'){
   if(gross+fee>this.cash)fail('Insufficient fictitious cash.');
   this.cash-=gross+fee;this.units+=units;
  }else{
   if(units>this.units)fail('Insufficient fictitious holdings.');
   this.cash+=gross-fee;this.units-=units;
  }
  this.fees+=fee;this.lastTime=timestamp;
  const entry=Object.freeze({side,units,priceCents,grossCents:gross,feeCents:fee,timestamp});
  this.entries.push(entry);return entry;
 }
 snapshot(priceCents:bigint,asOf:number){
  if(priceCents<=0n||!Number.isSafeInteger(asOf)||asOf<0||asOf<this.lastTime)fail('Invalid valuation point.');
  const marketValueCents=this.units*priceCents/SCALE;
  const estimatedExitFeeCents=ceil(marketValueCents*this.feeBps,10000n);
  const equityCents=this.cash+marketValueCents;
  return {mode:'VIRTUAL_ONLY' as const,cashCents:this.cash,units:this.units,feesPaidCents:this.fees,marketValueCents,equityCents,netResultCents:equityCents-this.initialCents,estimatedExitFeeCents,netLiquidationResultCents:equityCents-estimatedExitFeeCents-this.initialCents,entries:[...this.entries]};
 }
 snapshotWithQuote(quote:Ticker,now:number){
  if(quote.pair!==this.pair)fail('Quote pair mismatch.');
  const price=validatePaperQuote(quote,now);
  const cents=Math.floor(price*100);
  if(!Number.isSafeInteger(cents)||cents<=0)fail('Unsupported valuation price.');
  return this.snapshot(BigInt(cents),now);
 }
}
