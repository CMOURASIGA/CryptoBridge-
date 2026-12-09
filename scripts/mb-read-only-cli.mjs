import {readOnlyProbe,ReadOnlyError} from '../src/mb-read-only.mjs';
async function main(){
 if(process.platform!=='win32'||process.env.CI||process.env.GITHUB_ACTIONS||process.argv.length!==3||process.argv[2]!=='--manual-read-only'||process.stdin.isTTY||!process.stdout.isTTY)throw new ReadOnlyError('DISABLED');
 let input='';
 try{
  for await(const chunk of process.stdin){input+=chunk.toString('utf8');if(input.length>8192)throw new ReadOnlyError('INVALID_LOCAL_INPUT');}
  const lines=input.split(/\r?\n/);
  if(lines.length!==3||lines[2]!==''||!lines[0]||!lines[1])throw new ReadOnlyError('INVALID_LOCAL_INPUT');
  input='';
  const pending=readOnlyProbe({confirmed:true,clientId:lines[0],clientSecret:lines[1]});
  lines.fill('');
  const r=await pending;
  console.log('Consulta local concluida. Saldos e ate 20 ordens recentes; nao e extrato completo.');
  console.table(r.balances);
  console.table(r.recentOrders);
 }finally{input='';}
}
main().catch(e=>{console.error(e instanceof ReadOnlyError?e.message:'LOCAL_READ_FAILED');process.exitCode=1;});
