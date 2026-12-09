import {readFile,mkdir,writeFile,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {setTimeout as sleep} from 'node:timers/promises';
import {acquireRunnerLock,ownerState} from '../src/local-runner-lock.js';
import {offlineEmaCycle} from '../src/offline-ema-cycle.js';
import {fixtureLimits,fixtureTicks} from './offline-ema-demo.js';
const command=process.argv[2];
const dir=resolve(process.env.CB_OFFLINE_DIR??join(homedir(),'.cryptobridge-offline-continuous'));
const pause=join(dir,'pause.request');
const journal=join(dir,'offline-intents.json');
const lock=join(dir,'runner.lock');
async function readOptional(path:string){try{return await readFile(path,'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}}
async function main(){
 if(process.argv.length!==4||process.argv[3]!=='--fixtures-only'||!['start','stop','status'].includes(command??''))throw Error('OFFLINE_DISABLED');
 if(command==='status'){
  const raw=await readOptional(lock),data=await readOptional(journal);
  const j=data===null?null:JSON.parse(data);
  console.log(JSON.stringify({mode:'OFFLINE_ONLY',process:raw===null?'PAUSED':ownerState(raw),observations:j?.cycle?.history?.length??0,baseline:j?.cycle?.baseline??null,limits:j?.cycle?.limits??null,stopped:j?.stopped??false,orders:j?.orders?.map((o:{intent:{id:string;side:string};state:string;filled:number})=>({id:o.intent.id,side:o.intent.side,state:o.state,filled:o.filled}))??[]}));
  return;
 }
 if(command==='stop'){
  const raw=await readOptional(lock);
  if(raw===null||ownerState(raw)==='DEAD'){console.log('OFFLINE_ALREADY_PAUSED');return;}
  if(ownerState(raw)!=='ACTIVE')throw Error('OFFLINE_OWNER_UNKNOWN');
  await writeFile(pause,raw,{mode:0o600});console.log('OFFLINE_PAUSE_REQUESTED');return;
 }
 await mkdir(dir,{recursive:true,mode:0o700});
 const release=await acquireRunnerLock(dir);
 const controller=new AbortController();
 const abort=()=>controller.abort();
 process.once('SIGINT',abort);process.once('SIGTERM',abort);
 try{
  // Ignore old pause requests only after taking exclusive ownership.
  await unlink(pause).catch(e=>{if(e.code!=='ENOENT')throw e;});
  const interval=process.env.CB_OFFLINE_TEST_INTERVAL_MS===undefined?30000:Number(process.env.CB_OFFLINE_TEST_INTERVAL_MS);
  if(!Number.isSafeInteger(interval)||interval<10||interval>30000)throw Error('INVALID_FIXTURE_INTERVAL');
  const ticks=[...fixtureTicks()];
  const first=JSON.parse((await readOptional(journal))??'null');
  let cursor=first?.cycle?.history?.length??0;
  // Fixed, deterministic fixture timeline; repeat price pattern on subsequent
  // blocks but keep timestamps increasing across restarts.
  const start=ticks[0]!.now;
  async function* stream(){
   while(!controller.signal.aborted){
    if(await readOptional(pause)===String(process.pid))break;
    const now=start+cursor*30000,stamp=new Date(now).toISOString();
    const q=ticks[cursor%ticks.length]!.quote;
    yield {now,quote:{...q,sourceTimestamp:stamp,fetchedAt:stamp}};
    cursor++;
    try{await sleep(interval,undefined,{signal:controller.signal});}catch(e){if(!controller.signal.aborted)throw e;}
   }
  }
  console.log('OFFLINE_CONTINUOUS_STARTED');
  const result=await offlineEmaCycle({dir,limits:fixtureLimits,ticks:stream(),enabled:true});
  console.log(JSON.stringify({mode:result.mode,reason:result.reason,observations:result.observations,stopped:result.stopped,submissions:result.submissions}));
 }finally{process.removeListener('SIGINT',abort);process.removeListener('SIGTERM',abort);await release();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'OFFLINE_PROCESS_FAILED');process.exitCode=1;});
