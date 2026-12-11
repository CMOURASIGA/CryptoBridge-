import {withLocalInput} from './mb-local-input.mjs';
import {readOnlyProbe,ReadOnlyError} from '../src/mb-read-only.mjs';
import {pathToFileURL} from 'node:url';
export const readCliInput=(stream,transport=fetch)=>withLocalInput(stream,readOnlyProbe,transport);
async function main(){
 if(process.platform!=='win32'||process.env.CI||process.env.GITHUB_ACTIONS||process.argv.length!==3||process.argv[2]!=='--manual-read-only'||process.stdin.isTTY||!process.stdout.isTTY)throw new ReadOnlyError('DISABLED');
 const r=await readCliInput(process.stdin);
  console.log('Consulta local concluida. Saldos e ate 20 ordens recentes; nao e extrato completo.');
  console.table(r.balances);
  console.table(r.recentOrders);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e instanceof ReadOnlyError?e.message:'LOCAL_READ_FAILED');process.exitCode=1;});
