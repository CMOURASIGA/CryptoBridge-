import {homedir} from 'node:os';
import {join} from 'node:path';
import {display,readJournal,runLocalPaper} from './local-paper-runner.js';

const dir=join(homedir(),'.cryptobridge-paper-v03');
async function main(){
 const command=process.argv[2]??'run';
 if(command==='status'){console.log(display(await readJournal(dir)));return;}
 if(command==='stop'){console.log(display(await runLocalPaper({dir,intervalMs:30000,stopRequested:true})));return;}
 if(command!=='run')throw Error('Use run, status ou stop.');
 const count=process.argv[3]===undefined?undefined:Number(process.argv[3]);
 if(count!==undefined&&(!Number.isSafeInteger(count)||count<1||count>100))throw Error('Quantidade de ciclos inválida.');
 const stop=new AbortController();
 process.once('SIGINT',()=>stop.abort());
 process.once('SIGTERM',()=>stop.abort());
 console.log('SIMULAÇÃO EXCLUSIVA BTC/BRL | Ctrl+C para pausar | '+dir);
 await runLocalPaper({dir,intervalMs:30000,maxCycles:count,signal:stop.signal,onCycle:j=>console.log(display(j))});
 console.log('Processo encerrado. Carteira preservada.');
}
main().catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exitCode=1;});
