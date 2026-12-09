type Request={id:string;grossCents:bigint;feeCents:bigint;timestamp:number};
export class SimulationGuard{
 private stopped=false;
 private seen=new Set<string>();
 private daily=new Map<string,bigint>();
 private pending:Request|null=null;
 constructor(private readonly orderLimit:bigint,private readonly dailyLimit:bigint){if(orderLimit<=0n||dailyLimit<orderLimit)throw Error('INVALID_LIMITS');}
 stop(){this.stopped=true;}
 reserve(r:Request){
  if(this.stopped)throw Error('STOPPED');
  if(this.pending)throw Error('RECONCILIATION_PENDING');
  if(!r.id||this.seen.has(r.id))throw Error('DUPLICATE');
  if(!Number.isSafeInteger(r.timestamp)||r.timestamp<0||r.timestamp>8640000000000000||r.grossCents<=0n||r.feeCents<0n)throw Error('INVALID_REQUEST');
  const day=new Date(r.timestamp).toISOString().slice(0,10),total=r.grossCents+r.feeCents;
  if(total>this.orderLimit)throw Error('ORDER_LIMIT');
  if((this.daily.get(day)??0n)+total>this.dailyLimit)throw Error('DAILY_LIMIT');
  this.seen.add(r.id);this.daily.set(day,(this.daily.get(day)??0n)+total);this.pending={...r};
 }
 reconcile(fill:Request){
  const p=this.pending;
  if(!p||fill.id!==p.id||fill.grossCents!==p.grossCents||fill.feeCents!==p.feeCents||fill.timestamp!==p.timestamp){this.stop();throw Error('EXECUTION_MISMATCH');}
  this.pending=null;
 }
}
