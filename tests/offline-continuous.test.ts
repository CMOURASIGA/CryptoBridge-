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
const diagnostics=new WeakMap<ChildProcess,{stdout:string;stderr:string;result:Promise<{code:number|null;signal:string|null}>}>();
function launch(dir:string){
 const child=spawn(process.execPath,args('start'),{env:envFor(dir),stdio:['ignore','pipe','pipe']});
 const d={stdout:'',stderr:'',result:new Promise<{code:number|null;signal:string|null}>((resolve,reject)=>{
  child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));
 })};
 child.stdout.on('data',x=>{d.stdout+=String(x);});child.stderr.on('data',x=>{d.stderr+=String(x);});
 diagnostics.set(child,d);return child;
}
async function exit(child:ChildProcess,label:string){
 const d=diagnostics.get(child)!;
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([d.result,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' EXIT_TIMEOUT '+JSON.stringify({pid:child.pid,stdout:d.stdout,stderr:d.stderr}))),10000);})]);
  console.log('CHILD_EXIT',JSON.stringify({label,pid:child.pid,...result,stdout:d.stdout,stderr:d.stderr}));return result;
 }finally{if(timer)clearTimeout(timer);}
}
function ctl(dir:string,cmd:string){
 try{return execFileSync(process.execPath,args(cmd),{env:envFor(dir),encoding:'utf8',timeout:10000,killSignal:'SIGKILL',stdio:['ignore','pipe','pipe']});}
 catch(e){const x=e as {status?:number;signal?:string;code?:string;stdout?:string;stderr?:string};console.log('CONTROL_EXIT',JSON.stringify({cmd,status:x.status,signal:x.signal,code:x.code,stdout:x.stdout,stderr:x.stderr}));if(x.code==='ETIMEDOUT')throw Error('CONTROL_TIMEOUT '+cmd);throw e;}
}
test('two processes: reject concurrent start, kill owner, recover checkpoint and pause',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-continuous-'));let a:ChildProcess|undefined,b:ChildProcess|undefined;
 try{
  a=launch(dir);
  await until(async()=> (await read(dir)).orders.some((o:{state:string})=>o.state==='FILLED'));
  const before=await read(dir);
  assert.throws(()=>ctl(dir,'start'),/RUNNER_GATE_BUSY|RUNNER_OWNER_ACTIVE/);
  const dead=exit(a,'forced exit A');assert.equal(a.kill('SIGKILL'),true);const killed=await dead;assert.notEqual(killed.code,0);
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
  const status=JSON.parse(ctl(dir,'status'));assert.equal(status.process,'ACTIVE');assert.equal(status.ownerPid,b.pid);
  assert.match(ctl(dir,'stop'),new RegExp('OFFLINE_PAUSE_REQUESTED '+b.pid+'\\b'));
  const ended=await exit(b,'pause B');assert.equal(ended.code,0);
  const logs=diagnostics.get(b)!;assert.match(logs.stdout,new RegExp('OFFLINE_PAUSE_RECEIVED '+b.pid+'\\b'));assert.match(logs.stdout,new RegExp('OFFLINE_OWNER_RELEASED '+b.pid+'\\b'));
  assert.equal(JSON.parse(ctl(dir,'status')).process,'PAUSED');
  console.log('CONTINUOUS_RESTART_PASS',JSON.stringify({before:saved.cycle.history.length,after:resumed.cycle.history.length,baseline:resumed.cycle.baseline}));
 }catch(e){for(const c of [a,b])if(c){const d=diagnostics.get(c);console.log('CHILD_DIAGNOSTIC',JSON.stringify({pid:c.pid,exitCode:c.exitCode,signal:c.signalCode,stdout:d?.stdout,stderr:d?.stderr}));}throw e;}finally{for(const c of [a,b])if(c&&c.exitCode===null&&c.signalCode===null){const done=exit(c,'cleanup');c.kill('SIGKILL');await done;}await rm(dir,{recursive:true,force:true});}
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
