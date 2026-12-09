import {replay,type Point} from './strategy-replay.js';
export function compare(points:readonly Point[]){
 return (['EMA','HOLD'] as const).map(rule=>{
  const r=replay(points,rule);
  let peak=r.initial,maxDrawdown=0;
  for(const p of r.equityCurve){if(p.equityCents>peak)peak=p.equityCents;maxDrawdown=Math.max(maxDrawdown,Number(peak-p.equityCents)/Number(peak)*100);}
  const frictionCents=r.fills.reduce((sum,f,i)=>sum+((f.fillCents>f.referenceCents?f.fillCents-f.referenceCents:f.referenceCents-f.fillCents)*r.entries[i]!.units+99999999n)/100000000n,0n);
  return {rule,initialCents:r.initial,finalCents:r.cashCents,netCents:r.netResultCents,feesCents:r.feesPaidCents,estimatedSpreadAndSlippageCents:frictionCents,operations:r.entries.length,maxDrawdownPct:maxDrawdown};
 });
}
