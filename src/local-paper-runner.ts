import {mkdir,readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {MercadoBitcoinAdapter} from './market/mercado-bitcoin.js';
import {appendObservation,emptyPaper,paperSummary,type PaperState} from './live-paper.js';
import type {Ticker} from './domain.js';
import {ProviderError} from './domain.js';

export type Journal={version:1;cycles:number;lastExecution:string|null;status:string;reason:string|null;paper:PaperState};
const fresh=():Journal=>({version:1,cycles:0,lastExecution:null,status:'NOT_STARTED',reason:null,paper:emptyPaper()});
export async function readJournal(dir:string):Promise<Journal>{
 try{const j=JSON.parse(await readFile(join(dir,'journal.json'),'utf8')) as Journal;if(j.version!==1||!Number.isSafeInteger(j.cycles)||j.cycles<0||j.paper?.version!==1||!Array.isArray(j.paper.observations))throw Error('Invalid journal');paperSummary(j.paper);return j;}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return fresh();throw e;}
}
async function save(dir:string,j:Journal){const file=join(dir,'journal.json');await writeFile(file+'.tmp',JSON.stringify(j,null,2),{mode:0o600});await rename(file+'.tmp',file);}
export function display(j:Journal){
 const s=paperSummary(j.paper);
 return JSON.stringify({runnerMode:'SIMULATED_ONLY',cycles:j.cycles,lastExecution:j.lastExecution,status:j.status,reason:j.reason,lastValidQuote:j.paper.observations.at(-1)?.quote??null,valuation:'last accepted observation, not necessarily current',...s},(_,v)=>typeof v==='bigint'?v.toString():v,2);
}
export async function runLocalPaper(options:{dir:string;intervalMs:number;maxCycles?:number;getQuote?:()=>Promise<Ticker>;now?:()=>number;signal?:AbortSignal;onCycle?:(j:Journal)=>void}){
 const {dir,intervalMs,signal}=options;
 if(!Number.isSafeInteger(intervalMs)||intervalMs<1)throw Error('Invalid interval');
 await mkdir(dir,{recursive:true,mode:0o700});
 const lockPath=join(dir,'runner.lock');
 const lock=await open(lockPath,'wx',0o600);
 try{
  await lock.writeFile(String(process.pid));
  let j=await readJournal(dir);
  const getQuote=options.getQuote??(()=>new MercadoBitcoinAdapter().getTicker('BTC-BRL'));
  const now=options.now??Date.now;
  for(let i=0;!signal?.aborted&&(options.maxCycles===undefined||i<options.maxCycles);i++){
   let status='PAUSED',reason:string|null=null,paper=j.paper;
   try{
    const quote=await getQuote();
    if(signal?.aborted)break;
    const next=appendObservation(paper,quote,now());
    if(next===paper){status='PAUSED';reason='REPEATED_OR_OLDER_QUOTE';}
    else{paperSummary(next);paper=next;status='FRESH';}
   }catch(e){reason=e instanceof ProviderError?e.code:'QUOTE_OR_SIMULATION_ERROR';}
   if(signal?.aborted)break;
   j={version:1,cycles:j.cycles+1,lastExecution:new Date(now()).toISOString(),status,reason,paper};
   await save(dir,j);options.onCycle?.(j);
   if(options.maxCycles!==undefined&&i+1>=options.maxCycles)break;
   try{await sleep(intervalMs,undefined,{signal});}catch(e){if(!signal?.aborted)throw e;}
  }
  return j;
 }finally{await lock.close();await unlink(lockPath);}
}
