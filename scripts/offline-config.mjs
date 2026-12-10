import {createServer} from 'node:http';
import {serveAccountDemo} from './offline-account-demo.mjs';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const host='127.0.0.1',port=4785;
export function createConfigServer(){
 const nonce=randomBytes(18).toString('base64');
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CryptoBridge | Configuração fictícia</title><style nonce="${nonce}">body{font:16px system-ui;background:#f3f5f7;color:#1c2833;max-width:580px;margin:48px auto;padding:20px}main{background:white;border:1px solid #ddd;padding:24px;border-radius:12px}label,input,button{display:block;margin:12px 0}input{padding:10px;width:90%}button{padding:12px}small{color:#586575}</style><main><small>LOCAL · DEMONSTRAÇÃO · TRADING BLOQUEADO</small><h1>Configuração de acesso</h1><p>Não insira credenciais reais. Os campos são somente exemplos fictícios e não podem ser editados. Nenhum valor será enviado ou salvo.</p><label>Identificador fictício<input type="password" value="DEMO-ID" readonly autocomplete="off"></label><label>Segredo fictício<input type="password" value="DEMO-SECRET" readonly autocomplete="off"></label><label><input id="confirm" type="checkbox"> Confirmo que este é um teste fictício.</label><button id="test" disabled>Testar bloqueio</button><p id="status" role="status">Ativação real indisponível.</p><small>Sem autenticação, conexão de conta, armazenamento ou negociação.</small></main><script nonce="${nonce}">const c=document.getElementById('confirm'),b=document.getElementById('test');c.onchange=()=>{b.disabled=!c.checked};b.onclick=()=>{if(c.checked)document.getElementById('status').textContent='Teste fictício concluído. Credenciais reais e ativação permanecem bloqueadas.'};</script></html>`;
 return createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
  if(req.socket.remoteAddress!==host||req.headers.host!==host+':'+req.socket.localPort){res.writeHead(403);return res.end();}
  if(req.method!=='GET'){res.writeHead(405);return res.end();}
  if(req.url!=='/'){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
 });
}
if(process.argv[2]==='--demo-only'&&process.argv.length===3){
 const server=createConfigServer();server.on('error',()=>{console.error('CONFIG_LOCAL_UNAVAILABLE');process.exitCode=1;});server.listen(port,host,()=>console.log('Configuração fictícia: http://127.0.0.1:4785/'));
}

export function fixtureVault(action,values=[]){
 if(process.platform!=='win32'||!['status','save','remove'].includes(action))return Promise.reject(Error('CONFIG_OPERATION_FAILED'));
 if(action==='save'&&(!/^DEMO-ID-[0-9]{1,8}$/.test(values[0]??'')||!/^DEMO-SECRET-[0-9]{1,8}$/.test(values[1]??'')))return Promise.reject(Error('FIXTURE_ONLY'));
 return new Promise((resolve,reject)=>{
  const p=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./offline-config-vault.ps1',import.meta.url)),'-Action',action],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let out='',err='',failed=false;const timer=setTimeout(()=>{failed=true;p.kill();},15000);
  p.stdout.on('data',x=>{out+=String(x);if(out.length>100){failed=true;p.kill();}});
  p.stderr.on('data',x=>{if(err.length<128)err+=String(x).slice(0,128-err.length);});p.stdin.on('error',()=>{failed=true;});
  p.on('error',()=>{clearTimeout(timer);reject(Error('CONFIG_OPERATION_FAILED'));});
  p.on('close',code=>{clearTimeout(timer);const state=out.trim();if(failed||code!==0||!['CONFIGURED','NOT_CONFIGURED'].includes(state)){const stage=/^CONFIG_OPERATION_FAILED_(INIT|INPUT|PROTECT|WRITE|VERIFY|REPLACE|MOVE|STATUS)$/.test(err.trim())?err.trim():'CONFIG_OPERATION_FAILED';reject(Error(stage));}else resolve(state);});
  p.stdin.end(action==='save'?values.join('\n')+'\n':'');
 });
}
export function createProtectedConfigServer(){
 const token=randomBytes(32).toString('hex');let busy=false;
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>CryptoBridge | Configuração protegida</title><meta name="viewport" content="width=device-width,initial-scale=1"><style nonce="${token}">body{font:16px system-ui;background:#f3f5f7;color:#1c2833;max-width:580px;margin:48px auto;padding:20px}main{background:white;padding:24px;border-radius:12px}label,input,button{display:block;margin:12px 0}input{padding:10px}button{padding:10px}</style><nav aria-label="Navegação local"><a href="/" aria-current="page">Configuração</a> · <a href="/account-demo">Conta Mercado Bitcoin — demonstração</a></nav><main><small>WINDOWS · DPAPI · SOMENTE FICTÍCIO</small><h1>Configuração de acesso</h1><p>Não digite chaves reais. Apenas valores de teste fixos são aceitos. Trading bloqueado.</p><p id="state" role="status">Consultando...</p><label>Identificador fictício<input type="password" readonly autocomplete="off" value="DEMO-ID-1" id="id"></label><label>Segredo fictício<input type="password" readonly autocomplete="off" value="DEMO-SECRET-1" id="secret"></label><button id="alternate">Selecionar outro par fictício</button><label><input type="checkbox" id="confirm"> Confirmo teste fictício local.</label><button id="save" disabled>Cadastrar / substituir</button><button id="remove" disabled>Remover</button><p id="message" role="status"></p></main><script nonce="${token}">const e=id=>document.getElementById(id);let n=1;const enable=()=>{e('save').disabled=e('remove').disabled=!e('confirm').checked};e('confirm').onchange=enable;e('alternate').onclick=()=>{n=n===1?2:1;e('id').value='DEMO-ID-'+n;e('secret').value='DEMO-SECRET-'+n;};async function run(action){e('message').textContent='';e('save').disabled=e('remove').disabled=true;try{const r=await fetch('/state',{method:'POST',headers:{'Content-Type':'application/json','X-Config-Token':'${token}'},body:JSON.stringify({action,confirmed:action==='status'||e('confirm').checked,fixture:n})});if(!r.ok)throw Error();const x=await r.json();e('state').textContent=x.configured?'Configurada (fictícia)':'Não configurada';}catch{e('message').textContent='Operação não concluída.';}finally{enable();}}e('save').onclick=()=>run('save');e('remove').onclick=()=>run('remove');run('status');</script></html>`;
 return createServer(async(req,res)=>{
  const origin='http://127.0.0.1:'+req.socket.localPort;
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+token+"'; style-src 'nonce-"+token+"'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
  const end=code=>{res.writeHead(code);res.end();};
  if(req.socket.remoteAddress!==host||req.headers.host!=='127.0.0.1:'+req.socket.localPort)return end(403);
  if(serveAccountDemo(req,res,token))return;
  if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
  if(req.method!=='POST'||req.url!=='/state')return end(405);
  if(req.headers.origin!==origin||req.headers['x-config-token']!==token||req.headers['content-type']!=='application/json')return end(403);
  if(busy)return end(409);busy=true;
  try{
   let body='';for await(const chunk of req){body+=chunk.toString();if(body.length>256){return end(413);}}
   const v=JSON.parse(body);
   if(!v||Object.keys(v).sort().join(',')!=='action,confirmed,fixture'||v.confirmed!==true||![1,2].includes(v.fixture)||!['status','save','remove'].includes(v.action))return end(400);
   const state=await fixtureVault(v.action,['DEMO-ID-'+v.fixture,'DEMO-SECRET-'+v.fixture]);
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({configured:state==='CONFIGURED'}));
  }catch(e){const code=/^CONFIG_OPERATION_FAILED(?:_(INIT|INPUT|PROTECT|WRITE|VERIFY|REPLACE|MOVE|STATUS))?$/.test(e?.message??'')?e.message:'CONFIG_OPERATION_FAILED';res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:code}));}finally{busy=false;}
 });
}
if(process.argv[2]==='--protected-fixtures-only'&&process.argv.length===3){
 if(process.platform!=='win32'){console.error('WINDOWS_REQUIRED');process.exitCode=1;}
 else{const server=createProtectedConfigServer();server.on('error',()=>{console.error('CONFIG_LOCAL_UNAVAILABLE');process.exitCode=1;});server.listen(port,host,()=>console.log('Configuração protegida fictícia: http://127.0.0.1:4785/'));}
}
