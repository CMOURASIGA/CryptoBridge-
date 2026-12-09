import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {display,readJournal} from './local-paper-runner.js';
export async function panelStatus(dir:string){
 const journal=await readJournal(dir);
 let processState='PAUSED';
 try{
  const raw=await readFile(join(dir,'runner.lock'),'utf8');
  const pid=Number(raw);
  if(!Number.isSafeInteger(pid)||pid<=0)processState='UNKNOWN_LOCK';
  else{
   try{process.kill(pid,0);processState=journal.lastExecution&&Date.now()-Date.parse(journal.lastExecution)<90000?'ACTIVE_RECENT_CYCLE':'PROCESS_PRESENT_AWAITING_CYCLE';}
   catch(e){processState=(e as NodeJS.ErrnoException).code==='ESRCH'?'STALE_LOCK':'UNKNOWN_LOCK';}
  }
 }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const data=JSON.parse(display(journal));
 const age=data.lastValidQuote?.sourceTimestamp?Date.now()-Date.parse(data.lastValidQuote.sourceTimestamp):NaN;
 return {...data,processState,quoteFreshNow:Number.isFinite(age)&&age>=0&&age<=60000};
}
const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CryptoBridge local</title><style>body{font:16px system-ui;background:#f4f6f8;color:#172b36;max-width:920px;margin:32px auto;padding:0 18px}h1{font-size:30px}small{color:#526572}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.tile,section{background:white;border:1px solid #dce3e7;border-radius:12px;padding:16px;margin-bottom:12px}.tile strong{display:block;font-size:22px;margin-top:8px}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:9px;border-bottom:1px solid #ddd}pre{white-space:pre-wrap}code{background:#e6ecef;padding:3px}button{padding:8px} </style><main><small>EXCLUSIVAMENTE SIMULADO · LOCALHOST</small><h1>CryptoBridge | Painel local</h1><p>Somente leitura da carteira da v0.3. Fechar esta aba não interrompe o agente.</p><section><b id="state">Consultando...</b><p id="detail"></p><small>Inicie com <code>npm run paper:run</code> em outro terminal. Pause com Ctrl+C no terminal do agente.</small></section><div class="grid" id="tiles"></div><section><h2>Cotação pública BTC/BRL</h2><p id="quote"></p></section><section><h2>Comparação periódica BTC/BRL</h2><p>Carteiras independentes de R$ 1.000. Ambas aguardam 34 observações aceitas; primeira execução na próxima cotação distinta. EMA por observação, não por dia. Taxa 1%, preço bid/ask e deslizamento 0,05%. Sem liquidação artificial.</p><div class="grid" id="comparison"></div></section><section><h2>Sinais e operações fictícias</h2><p id="strategy"></p><p id="signals"></p><div style="overflow:auto"><table><thead><tr><th>Sinal</th><th>Execução</th><th>Valor</th><th>Taxa</th><th>Deslizamento</th></tr></thead><tbody id="ops"></tbody></table></div></section><small>Atualização a cada 3 segundos. Sem credenciais, sem ordens reais. Valores patrimoniais usam a última cotação aceita.</small></main><script>
const el=id=>document.getElementById(id),money=n=>Number(n)/100,brl=n=>money(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),date=n=>n?new Date(n).toLocaleString('pt-BR'):'Não disponível';
const labels={PAUSED:'Pausado / processo encerrado',ACTIVE_RECENT_CYCLE:'Processo ativo (ciclo recente)',PROCESS_PRESENT_AWAITING_CYCLE:'Processo presente, aguardando ciclo',STALE_LOCK:'Processo não encontrado; trava residual',UNKNOWN_LOCK:'Estado do processo indeterminado'};
async function refresh(){try{const r=await fetch('/status',{cache:'no-store'});if(!r.ok)throw Error('Falha ao ler carteira');const s=await r.json();el('state').textContent=labels[s.processState]||s.processState;el('detail').textContent='Último ciclo: '+date(s.lastExecution)+' | Ciclos: '+s.cycles+' | Resultado do ciclo: '+s.status+(s.reason?' / '+s.reason:'');el('tiles').replaceChildren();for(const [k,v] of [['Saldo fictício',brl(s.cashCents)],['Patrimônio estimado',brl(s.equityCents)],['Taxas',brl(s.feesPaidCents)],['BTC fictício',(Number(s.units)/1e8).toFixed(8)]]){const d=document.createElement('div');d.className='tile';d.append(k);const b=document.createElement('strong');b.textContent=v;d.append(b);el('tiles').append(d)}const q=s.lastValidQuote;el('quote').textContent=q?'Mercado Bitcoin | '+Number(q.last).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' | '+date(q.sourceTimestamp)+' | '+(s.quoteFreshNow?'Dentro da validade':'Desatualizada'):'Nenhuma cotação aceita';el('comparison').replaceChildren();for(const a of s.comparison){const d=document.createElement('div');d.className='tile';const h=document.createElement('strong');h.textContent=a.rule==='EMA'?'EMA 12/26':'Comprar e manter';d.append(h);for(const line of ['Estado: '+({WARMUP:'Aguardando dados suficientes',READY:'Em acompanhamento',BLOCKED:'Bloqueado',GLOBAL_STOP:'Parada global'}[a.state]||a.state)+(a.reason?' / '+a.reason:''),'Observações: '+a.observations+' / 34 (+1 para execução)','Atualização: '+date(a.lastUpdate),'Saldo: '+brl(a.cashCents),'Patrimônio: '+brl(a.equityCents),'Resultado: '+brl(a.netResultCents),'Taxas: '+brl(a.feesPaidCents),'Operações: '+a.entries.length]){const p=document.createElement('p');p.textContent=line;d.append(p)}el('comparison').append(d)}el('strategy').textContent=s.strategy;el('signals').textContent=s.signals.map(x=>date(x.time)+' | '+x.type).join(' ; ')||'Nenhum sinal';el('ops').replaceChildren();for(const o of s.operations){const tr=document.createElement('tr');for(const v of [date(o.signalTime),date(o.executionTime),brl(o.gross),brl(o.fee),brl(o.estimatedSlippage)]){const td=document.createElement('td');td.textContent=v;tr.append(td)}el('ops').append(tr)}}catch(e){el('state').textContent='Painel sem acesso ao estado';el('detail').textContent=e.message;for(const id of ['tiles','quote','strategy','signals','ops','comparison'])el(id).replaceChildren()}}refresh();setInterval(refresh,3000);
</script></html>`;
export function createPanel(dir:string){
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const host=req.headers.host??'';
  if(req.socket.remoteAddress!=='127.0.0.1'||host!==('127.0.0.1:'+req.socket.localPort)){res.writeHead(403);res.end();return;}
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
  if(req.url==='/status'){try{const data=await panelStatus(dir);res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data));}catch{res.writeHead(503);res.end('Journal unavailable');}return;}
  res.writeHead(404);res.end();
 });
}
