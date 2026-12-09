import {mkdir,readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {MercadoBitcoinAdapter} from './market/mercado-bitcoin.js';
import {appendObservation,emptyPaper,paperSummary,type PaperState} from './live-paper.js';
import type {Ticker} from './domain.js';
import {ProviderError} from './domain.js';
import {periodicComparison} from './periodic-comparison.js';
import {SimulationGuard} from './simulation-guard.js';
type GuardRecord={id:string;grossCents:string;feeCents:string;timestamp:number};
type GuardState={orderLimit:string;dailyLimit:string;stopped:boolean;reason:string|null;confirmed:GuardRecord[]};
const defaultGuard=():GuardState=>({orderLimit:'10000',dailyLimit:'20000',stopped:false,reason:null,confirmed:[]});
function records(paper:PaperState):GuardRecord[]{return paperSummary(paper).operations.map(o=>({id:'BTC-BRL:'+o.signalTime,grossCents:String(o.gross),feeCents:String(o.fee),timestamp:o.executionTime}));}
function restoreGuard(g:GuardState){const guard=new SimulationGuard(BigInt(g.orderLimit),BigInt(g.dailyLimit));for(const r of g.confirmed){const entry={...r,grossCents:BigInt(r.grossCents),feeCents:BigInt(r.feeCents)};guard.reserve(entry);guard.reconcile(entry);}if(g.stopped)guard.stop();return guard;}
function migrate(paper:PaperState):GuardState{return {...defaultGuard(),confirmed:records(paper)};}
function verifyGuard(g:GuardState,paper:PaperState){if(typeof g.stopped!=='boolean'||!Array.isArray(g.confirmed)||JSON.stringify(g.confirmed)!==JSON.stringify(records(paper)))throw Error('GUARD_JOURNAL_MISMATCH');restoreGuard(g);}

export type Journal={version:1;cycles:number;lastExecution:string|null;status:string;reason:string|null;paper:PaperState;guard?:GuardState};
const fresh=():Journal=>({version:1,cycles:0,lastExecution:null,status:'NOT_STARTED',reason:null,paper:emptyPaper(),guard:defaultGuard()});
export async function readJournal(dir:string):Promise<Journal>{
 try{const j=JSON.parse(await readFile(join(dir,'journal.json'),'utf8')) as Journal;if(j.version!==1||!Number.isSafeInteger(j.cycles)||j.cycles<0||j.paper?.version!==1||!Array.isArray(j.paper.observations))throw Error('Invalid journal');paperSummary(j.paper);if(j.guard)verifyGuard(j.guard,j.paper);return j;}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return fresh();throw e;}
}
async function save(dir:string,j:Journal){const file=join(dir,'journal.json');await writeFile(file+'.tmp',JSON.stringify(j,null,2),{mode:0o600});await rename(file+'.tmp',file);}
export function display(j:Journal){
 const s=paperSummary(j.paper);
 return JSON.stringify({runnerMode:'SIMULATED_ONLY',cycles:j.cycles,lastExecution:j.lastExecution,status:j.status,reason:j.reason,lastValidQuote:j.paper.observations.at(-1)?.quote??null,valuation:'last accepted observation, not necessarily current',guard:j.guard??migrate(j.paper),comparison:periodicComparison(j.paper,j.guard??migrate(j.paper)),...s},(_,v)=>typeof v==='bigint'?v.toString():v,2);
}
export async function runLocalPaper(options:{dir:string;intervalMs:number;maxCycles?:number;getQuote?:()=>Promise<Ticker>;now?:()=>number;signal?:AbortSignal;onCycle?:(j:Journal)=>void;limits?:{orderCents:bigint;dailyCents:bigint};stopRequested?:boolean}){
 const {dir,intervalMs,signal}=options;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<1)throw Error('Invalid interval');
 await mkdir(dir,{recursive:true,mode:0o700});
 const lockPath=join(dir,'runner.lock');
 const lock=await open(lockPath,'wx',0o600);
 try{
  await lock.writeFile(String(process.pid));
  let j=await readJournal(dir);
  let g=j.guard??migrate(j.paper);
  if(options.limits){if(j.cycles!==0)throw Error('LIMITS_ALREADY_PERSISTED');g={...g,orderLimit:String(options.limits.orderCents),dailyLimit:String(options.limits.dailyCents)};}
  verifyGuard(g,j.paper);
  if(options.stopRequested){g={...g,stopped:true,reason:'MANUAL_STOP'};j={...j,guard:g,status:'PAUSED',reason:'MANUAL_STOP'};await save(dir,j);return j;}
  const getQuote=options.getQuote??(()=>new MercadoBitcoinAdapter().getTicker('BTC-BRL'));
  const now=options.now??Date.now;
  for(let i=0;!signal?.aborted&&(options.maxCycles===undefined||i<options.maxCycles);i++){
   let status='PAUSED',reason:string|null=null,paper=j.paper;
   try{
    if(g.stopped)throw new ProviderError('GUARD_STOPPED',g.reason??'STOPPED');
    const quote=await getQuote();
    if(signal?.aborted)break;
    const next=appendObservation(paper,quote,now());
    if(next===paper){status='PAUSED';reason='REPEATED_OR_OLDER_QUOTE';}
    else{
     const proposed=records(next);const guard=restoreGuard(g);
     try{
      for(const r of proposed.slice(g.confirmed.length)){const entry={...r,grossCents:BigInt(r.grossCents),feeCents:BigInt(r.feeCents)};guard.reserve(entry);guard.reconcile(entry);}
      const candidate={...g,confirmed:proposed};verifyGuard(candidate,next);g=candidate;paper=next;status='FRESH';
     }catch(e){const code=e instanceof Error?e.message:'GUARD_ERROR';g={...g,stopped:true,reason:code};throw new ProviderError(code,'Simulated operation blocked');}
    }
   }catch(e){reason=e instanceof ProviderError?e.code:'QUOTE_OR_SIMULATION_ERROR';}
   if(signal?.aborted)break;
   j={version:1,cycles:j.cycles+1,lastExecution:new Date(now()).toISOString(),status,reason,paper,guard:g};
   await save(dir,j);options.onCycle?.(j);
   if(options.maxCycles!==undefined&&i+1>=options.maxCycles)break;
   try{await sleep(intervalMs,undefined,{signal});}catch(e){if(!signal?.aborted)throw e;}
  }
  return j;
 }finally{await lock.close();await unlink(lockPath);}
}
