import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readBalancesOnly,ReadOnlyError} from '../src/mb-read-only.mjs';
import {pathToFileURL} from 'node:url';
const host='127.0.0.1';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const guidance=Object.freeze({
 AUTH:'Autenticação/permissão: confira a validade e a permissão somente leitura da chave no MB.',
 ACCOUNTS:'Leitura da conta: confirme se existe uma única conta acessível pela chave de leitura.',
 BALANCES:'Leitura de saldos: verifique a disponibilidade da consulta de saldos no MB.',
 NETWORK:'Conexão/timeout: confira a conexão local e a disponibilidade do serviço, sem alterar proteções de rede.',
 FORMAT:'Formato inesperado: a resposta não corresponde ao contrato esperado; solicite revisão técnica.'
});
export function classifyFailure(error){
 const code=error instanceof ReadOnlyError?error.message:'';
 const stage=/^(AUTH|ACCOUNTS|BALANCES)_(?:HTTP_[1-5][0-9]{2}|NETWORK_ERROR|INVALID_RESPONSE)$/.exec(code)?.[1]??(code==='ACCOUNT_SELECTION_REQUIRED_OR_INVALID'?'ACCOUNTS':'LOCAL');
 let category='FORMAT';
 if(/^(AUTH|ACCOUNTS|BALANCES)_NETWORK_ERROR$/.test(code))category='NETWORK';
 else if(/^(AUTH|ACCOUNTS|BALANCES)_HTTP_(401|403)$/.test(code)||['DISABLED','MISSING_LOCAL_INPUT'].includes(code))category='AUTH';
 else if(code==='ACCOUNT_SELECTION_REQUIRED_OR_INVALID')category='ACCOUNTS';
 else if(/^(AUTH|ACCOUNTS|BALANCES)_HTTP_[1-5][0-9]{2}$/.test(code))category=stage;
 return {stage,category};
}
export function renderRealBalances(snapshot){
 const ok=snapshot?.status==='ready';
 const rows=ok?snapshot.balances:[];
 const table=ok&&rows.length?'<table><thead><tr><th>Ativo</th><th>Disponível</th><th>Em ordens</th><th>Total</th></tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+escape(r.asset)+'</th><td>'+escape(r.available)+'</td><td>'+escape(r.onHold)+'</td><td>'+escape(r.total)+'</td></tr>').join('')+'</tbody></table>':ok?'<p>Nenhum ativo retornado.</p>':'<p role="alert">Consulta não disponível. Nenhum saldo atual disponível.</p><p>'+escape(Object.hasOwn(guidance,snapshot?.diagnostic?.category)?guidance[snapshot.diagnostic.category]:guidance.FORMAT)+'</p>';
 const date=ok?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'}).format(new Date(snapshot.updatedAt))+' (Brasília)':'Indisponível';
 return '<h1>Conta Mercado Bitcoin — real, somente leitura</h1><p>Consulta pontual. Não é saldo em tempo real contínuo. Negociação bloqueada.</p><p>Horário da consulta: '+escape(date)+'</p>'+table;
}
// No credentials or access token enter this HTTP server. Only an ephemeral
// snapshot is held in process memory; it expires and can be consumed once.
export function createBalanceSession(snapshot,{secret=randomBytes(32).toString('hex'),ttlMs=120000}={}){
 let current=snapshot;const deadline=Date.now()+ttlMs;
 const clear=()=>{current=null;};
 const timer=setTimeout(clear,ttlMs);timer.unref();
 const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store, no-cache, must-revalidate');res.setHeader('Pragma','no-cache');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const end=(code,body='')=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8'});res.end(body);};
  const origin='http://'+host+':'+req.socket.localPort;
  if(req.socket.remoteAddress!==host||req.headers.host!==host+':'+req.socket.localPort)return end(403);
  if(req.method==='GET'&&req.url==='/account-real'){res.setHeader('Referrer-Policy','same-origin');return end(200,'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Conta real | CryptoBridge</title><h1>Conta Mercado Bitcoin — somente leitura</h1><p>Digite o código de sessão mostrado no terminal local (não é a chave da corretora).</p><form action="/account-real" method="post" autocomplete="off"><input type="password" name="code" autocomplete="off" required maxlength="64"><button>Exibir consulta</button></form>');}
  if(req.method!=='POST'||req.url!=='/account-real')return end(405);
  if(req.headers.origin!==origin||req.headers['content-type']!=='application/x-www-form-urlencoded')return end(403);
  let body='',tooLarge=false;
  req.on('data',chunk=>{if(!tooLarge){body+=chunk.toString();if(body.length>256){tooLarge=true;body='';}}});
  req.on('end',()=>{
   if(tooLarge)return end(413);
   const form=new URLSearchParams(body);body='';
   const value=form.get('code')??'';
   if(form.size!==1||!/^[a-f0-9]{64}$/.test(value)||value.length!==secret.length||!timingSafeEqual(Buffer.from(value,'utf8'),Buffer.from(secret,'utf8')))return end(403);
   if(!current||Date.now()>=deadline){clear();return end(410,'Consulta expirada ou já exibida. Execute novamente no terminal.');}
   const html=renderRealBalances(current);clear();
   return end(200,'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Conta real | CryptoBridge</title><style>body{font:16px system-ui;max-width:900px;margin:32px auto;padding:16px}table{width:100%;border-collapse:collapse}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}</style>'+html+'<p>Feche esta página após comparar. Para nova consulta, execute novamente o procedimento local.</p>');
  });
 });
 server.once('close',()=>{clearTimeout(timer);clear();});return {server,secret};
}
export async function querySnapshot(options){
 try{const result=await readBalancesOnly(options);return {status:'ready',...result};}catch(error){return {status:'error',balances:[],updatedAt:null,diagnostic:classifyFailure(error)};}
}
export async function snapshotFromInput(stream,transport=fetch){
 let raw='';for await(const chunk of stream){raw+=chunk.toString();if(raw.length>8192)throw Error('INPUT_INVALID');}
 const lines=raw.split(/\r?\n/);raw='';
 if(lines.length!==3||lines[2]!==''||!lines[0]||!lines[1])throw Error('INPUT_INVALID');
 const pending=querySnapshot({confirmed:true,clientId:lines[0],clientSecret:lines[1],transport});lines.fill('');
 return await pending;
}
async function main(){
 if(process.platform!=='win32'||process.env.CI||process.env.GITHUB_ACTIONS||process.stdin.isTTY||!process.stdout.isTTY||process.argv.length!==3||process.argv[2]!=='--local-read-only')throw Error('LOCAL_ONLY');
 const snapshot=await snapshotFromInput(process.stdin);
 const {server,secret}=createBalanceSession(snapshot);
 server.on('error',()=>{console.error('LOCAL_SESSION_UNAVAILABLE');process.exitCode=1;});
 server.listen(4786,host,()=>{console.log('Abra http://127.0.0.1:4786/account-real');console.log('Código temporário da sessão: '+secret);console.log('Consulta única, válida por 2 minutos. Ctrl+C encerra.');});
 const timer=setTimeout(()=>{server.closeAllConnections();server.close();},120000);timer.unref();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('LOCAL_QUERY_FAILED');process.exitCode=1;});
