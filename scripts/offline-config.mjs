import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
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
