import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync,type ChildProcess} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fixtureLimits} from '../scripts/offline-ema-demo.js';
const args=(cmd:string)=>['--import','tsx','scripts/offline-continuous.ts',cmd,'--fixtures-only'];
const envFor=(dir:string)=>({...process.env,CB_OFFLINE_DIR:dir,CB_OFFLINE_TEST_INTERVAL_MS:'25'});
const read=async(dir:string)=>JSON.parse(await readFile(join(dir,'offline-intents.json'),'utf8'));
async function until(fn:()=>Promise<boolean>){for(let i=0;i<400;i++){try{if(await fn())return;}catch{}await sleep(25);}throw Error('CHECKPOINT_TIMEOUT');}
function launch(dir:string){return spawn(process.execPath,args('start'),{env:envFor(dir),stdio:'ignore'});}
function exit(child:ChildProcess){return new Promise<number|null>(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve(child.exitCode);else child.once('exit',resolve);});}
function ctl(dir:string,cmd:string){return execFileSync(process.execPath,args(cmd),{env:envFor(dir),encoding:'utf8'});}
test('two processes: reject concurrent start, kill owner, recover checkpoint and pause',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-continuous-'));let a:ChildProcess|undefined,b:ChildProcess|undefined;
 try{
  a=launch(dir);
  await until(async()=> (await read(dir)).orders.some((o:{state:string})=>o.state==='FILLED'));
  const before=await read(dir);
  assert.throws(()=>ctl(dir,'start'),/RUNNER_GATE_BUSY|RUNNER_OWNER_ACTIVE/);
  const dead=exit(a);a.kill('SIGKILL');await dead;
  const saved=await read(dir);
  assert.ok(saved.cycle.history.length>=before.cycle.history.length);
  b=launch(dir);
  await until(async()=> (await read(dir)).cycle.history.length>saved.cycle.history.length);
  const resumed=await read(dir);
  assert.deepEqual(resumed.cycle.history.slice(0,saved.cycle.history.length),saved.cycle.history);
  assert.equal(resumed.cycle.baseline,saved.cycle.baseline);
  assert.deepEqual(resumed.cycle.limits,fixtureLimits);
  assert.deepEqual(resumed.orders.slice(0,saved.orders.length),saved.orders);
  assert.equal(new Set(resumed.orders.map((o:{intent:{id:string}})=>o.intent.id)).size,resumed.orders.length);
  const status=JSON.parse(ctl(dir,'status'));assert.equal(status.process,'ACTIVE');
  assert.match(ctl(dir,'stop'),/OFFLINE_PAUSE_REQUESTED/);assert.equal(await exit(b),0);
  assert.equal(JSON.parse(ctl(dir,'status')).process,'PAUSED');
  console.log('CONTINUOUS_RESTART_PASS',JSON.stringify({before:saved.cycle.history.length,after:resumed.cycle.history.length,baseline:resumed.cycle.baseline}));
 }finally{for(const c of [a,b])if(c&&c.exitCode===null&&c.signalCode===null){const done=exit(c);c.kill('SIGKILL');await done;}await rm(dir,{recursive:true,force:true});}
});
test('uncertain persisted order without fixture confirmation never resubmitted by new process',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-continuous-uncertain-'));
 try{
  const now=Date.UTC(2026,11,9,12);
  const intent={id:'ema-'+now,pair:'BTC-BRL',side:'BUY',units:100,limitCents:30000000};
  await writeFile(join(dir,'offline-intents.json'),JSON.stringify({version:1,stopped:false,orders:[{intent,state:'PENDING',filled:0}],cycle:{version:1,limits:fixtureLimits,history:[300000],last:now,day:'2026-12-09',baseline:'100000'}}));
  assert.throws(()=>ctl(dir,'start'),/EXISTING_SESSION_REQUIRES_REVIEW/);
  const saved=await read(dir);assert.equal(saved.stopped,true);assert.equal(saved.orders.length,1);assert.equal(saved.orders[0].state,'UNCERTAIN');
  assert.throws(()=>ctl(dir,'start'),/EXISTING_SESSION_REQUIRES_REVIEW/);
  assert.deepEqual(await read(dir),saved);
  console.log('CONTINUOUS_UNCERTAIN_PASS');
 }finally{await rm(dir,{recursive:true,force:true});}
});
