import {open,readFile,rename,unlink,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const fail=code=>{throw Error(code);};
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const terminal=s=>s==='FILLED'||s==='REJECTED';
function validIntent(i){return i&&validId(i.id)&&['BUY','SELL'].includes(i.side)&&positive(i.units)&&positive(i.limitCents)&&i.pair==='BTC-BRL';}
function validate(s){
 if(!s||s.version!==1||typeof s.stopped!=='boolean'||!Array.isArray(s.orders))fail('INVALID_JOURNAL');
 const seen=new Set();
 for(const o of s.orders){
  if(!validIntent(o.intent)||seen.has(o.intent.id)||!['PENDING','UNCERTAIN','PARTIAL','FILLED','REJECTED'].includes(o.state)||!Number.isSafeInteger(o.filled)||o.filled<0||o.filled>o.intent.units)fail('INVALID_JOURNAL');
  if((o.state==='FILLED'&&o.filled!==o.intent.units)||(o.state==='REJECTED'&&o.filled!==0)||(o.state==='PARTIAL'&&(o.filled===0||o.filled===o.intent.units))||(o.state==='PENDING'&&o.filled!==0))fail('INVALID_JOURNAL');
  seen.add(o.intent.id);
 }
 if(s.orders.filter(o=>!terminal(o.state)).length>1)fail('INVALID_JOURNAL');
 return s;
}
// Only a fictitious adapter can be constructed by this module.
// It has no URL, network transport, credentials or production mode.
export class FictionalAdapter{
 #orders=new Map();
 #submits=0;
 #scenario;
 #dir;
 async attach(dir){
  this.#dir=dir;
  try{const rows=JSON.parse(await readFile(join(dir,'offline-fixture.json'),'utf8'));if(!Array.isArray(rows))fail('INVALID_FIXTURE_STORE');this.#orders=new Map(rows.map(r=>{if(!validId(r.id)||!['FILLED','PARTIAL','REJECTED'].includes(r.state)||!Number.isSafeInteger(r.filled)||r.filled<0)fail('INVALID_FIXTURE_STORE');return [r.id,r];}));if(this.#orders.size!==rows.length)fail('INVALID_FIXTURE_STORE');}catch(e){if(e.code!=='ENOENT')throw e;this.#orders=new Map();}
 }
 async persist(){
  if(!this.#dir)fail('FIXTURE_NOT_ATTACHED');
  const path=join(this.#dir,'offline-fixture.json'),tmp=path+'.'+randomUUID();
  let f;try{f=await open(tmp,'wx',0o600);await f.writeFile(JSON.stringify([...this.#orders.values()]));await f.sync();await f.close();f=undefined;await rename(tmp,path);}finally{if(f)await f.close();await unlink(tmp).catch(()=>{});}
 }
 constructor(scenario='FILLED'){
  if(!['FILLED','TIMEOUT_AFTER_ACCEPT','TIMEOUT_BEFORE_ACCEPT','PARTIAL','REJECTED'].includes(scenario))fail('INVALID_FIXTURE');
  this.#scenario=scenario;
 }
 get submitCount(){return this.#submits;}
 async submit(i){
  this.#submits++;
  if(this.#orders.has(i.id))fail('DUPLICATE_FIXTURE');
  if(this.#scenario==='TIMEOUT_BEFORE_ACCEPT')fail('FIXTURE_TIMEOUT');
  const state=this.#scenario==='PARTIAL'?'PARTIAL':this.#scenario==='REJECTED'?'REJECTED':'FILLED';
  const filled=state==='FILLED'?i.units:state==='PARTIAL'?Math.floor(i.units/2):0;
  const r={id:i.id,state,filled};
  this.#orders.set(i.id,r);
  await this.persist();
  if(this.#scenario==='TIMEOUT_AFTER_ACCEPT')fail('FIXTURE_TIMEOUT');
  return structuredClone(r);
 }
 async lookup(id){return structuredClone(this.#orders.get(id)??null);}
}
// No default activation; caller must explicitly choose offline fixtures.
// A stale writer lock is intentionally not reclaimed in this increment.
/**
 * @param {{dir:string, enabled?:boolean, adapter:FictionalAdapter}} options
 */
export async function openOfflineEngine({dir,enabled=false,adapter}){
 if(enabled!==true||!dir||Object.getPrototypeOf(adapter??{})!==FictionalAdapter.prototype)fail('OFFLINE_DISABLED');
 await mkdir(dir,{recursive:true,mode:0o700});
 const lockPath=join(dir,'offline-writer.lock');
 const lock=await open(lockPath,'wx',0o600);
 const path=join(dir,'offline-intents.json');
 let state,closed=false,busy=false,failed=false;
 try{
  try{state=validate(JSON.parse(await readFile(path,'utf8')));}
  catch(e){if(e.code!=='ENOENT')throw e;state={version:1,stopped:false,orders:[]};}
  await adapter.attach(dir);
 }catch(e){await lock.close();await unlink(lockPath);throw e;}
 async function persist(next){
  validate(next);
  const tmp=join(dir,'offline-'+randomUUID()+'.tmp');
  let f;
  try{f=await open(tmp,'wx',0o600);await f.writeFile(JSON.stringify(next));await f.sync();await f.close();f=undefined;await rename(tmp,path);state=next;}
  catch(e){failed=true;throw e;}
  finally{if(f)await f.close();await unlink(tmp).catch(()=>{});}
 }
 async function exclusive(fn){
  if(closed||failed||busy)fail('ENGINE_UNAVAILABLE');
  busy=true;try{return await fn();}finally{busy=false;}
 }
 async function apply(o,r){
  // Null/not found is not proof of rejection. Never resend.
  let next={...o,state:'UNCERTAIN'};
  if(r&&r.id===o.intent.id&&Number.isSafeInteger(r.filled)&&r.filled>=o.filled&&r.filled<=o.intent.units){
   if(r.state==='FILLED'&&r.filled===o.intent.units||r.state==='REJECTED'&&r.filled===0||r.state==='PARTIAL'&&r.filled>0&&r.filled<o.intent.units)next={...o,state:r.state,filled:r.filled};
  }
  await persist({...state,orders:state.orders.map(x=>x.intent.id===o.intent.id?next:x)});
  return structuredClone(next);
 }
 return {
  snapshot:()=>structuredClone(state),
  checkpoint:cycle=>exclusive(()=>persist({...state,cycle:structuredClone(cycle)})),
  submit:i=>exclusive(async()=>{
   if(state.stopped)fail('MANUAL_STOP');
   if(!validIntent(i))fail('INVALID_INTENT');
   if(state.orders.some(o=>o.intent.id===i.id))fail('DUPLICATE_INTENT');
   if(state.orders.some(o=>!terminal(o.state)))fail('UNRESOLVED_INTENT');
   const o={intent:structuredClone(i),state:'PENDING',filled:0};
   await persist({...state,orders:[...state.orders,o]});
   let result;try{result=await adapter.submit(structuredClone(o.intent));}catch{result=null;}
   return apply(o,result);
  }),
  reconcile:()=>exclusive(async()=>{
   const o=state.orders.find(o=>!terminal(o.state));
   if(!o)return null;
   let r;try{r=await adapter.lookup(o.intent.id);}catch{r=null;}
   return apply(o,r);
  }),
  stop:()=>exclusive(()=>persist({...state,stopped:true})),
  close:async()=>{if(busy)fail('ENGINE_BUSY');if(closed)return;closed=true;await lock.close();await unlink(lockPath);}
 };
}
