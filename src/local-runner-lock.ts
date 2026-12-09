import {createServer} from 'node:net';
import {open,readFile,unlink,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
// The OS releases this socket when the owning process exits unexpectedly.
// A collision between different directories fails closed rather than allowing two owners.
const guidance='Feche a outra janela do simulador e tente novamente. Se a dúvida persistir, reinicie o Windows; não apague runner.lock nem journal.json.';
export function ownerState(raw:string):'ACTIVE'|'DEAD'|'UNKNOWN'{
 const value=raw.trim();
 if(!/^[1-9][0-9]*$/.test(value))return 'UNKNOWN';
 const pid=Number(value);
 if(!Number.isSafeInteger(pid)||pid>2147483647)return 'UNKNOWN';
 try{process.kill(pid,0);return 'ACTIVE';}
 catch(e){return (e as NodeJS.ErrnoException).code==='ESRCH'?'DEAD':'UNKNOWN';}
}
export async function acquireRunnerLock(dir:string){
 const canonical=await realpath(dir);
 const key=process.platform==='win32'?canonical.toLowerCase():canonical;
 const port=20000+createHash('sha256').update(key).digest().readUInt16BE(0)%29000;
 const gate=createServer(socket=>socket.destroy());
 await new Promise<void>((resolve,reject)=>{
  gate.once('error',reject);
  gate.listen({host:'127.0.0.1',port,exclusive:true},resolve);
 }).catch(()=>{throw Error('RUNNER_GATE_BUSY: '+guidance);});
 const releaseGate=()=>new Promise<void>((resolve,reject)=>gate.close(e=>e?reject(e):resolve()));
 const path=join(dir,'runner.lock');
 try{
  let raw:string|undefined;
  try{raw=await readFile(path,'utf8');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  if(raw!==undefined){
   const state=ownerState(raw);
   if(state!=='DEAD')throw Error('RUNNER_OWNER_'+state+': '+guidance);
   // All updated runners hold the kernel gate. Legacy runners cannot acquire
   // while this existing file remains; only a proven dead owner is removed.
   if(await readFile(path,'utf8')!==raw)throw Error('RUNNER_LOCK_CHANGED: '+guidance);
   await unlink(path);
   console.log('Trava residual recuperada; diário preservado.');
  }
  const lock=await open(path,'wx',0o600);
  try{await lock.writeFile(String(process.pid));}catch(e){await lock.close();throw e;}
  return async()=>{try{await lock.close();if(await readFile(path,'utf8')===String(process.pid))await unlink(path);}finally{await releaseGate();}};
 }catch(e){await releaseGate();throw e;}
}
