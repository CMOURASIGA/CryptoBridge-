'use client';
import {useEffect,useRef,useState} from 'react';
import {appendObservation,emptyPaper,paperSummary,type PaperState} from '../src/live-paper.js';
import type {Ticker} from '../src/domain.js';
const KEY='cryptobridge-paper-v1';
const brl=(n:bigint)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(n)/100);
const date=(n:number|string|null)=>n===null?'Não informado':new Date(n).toLocaleString('pt-BR');
export default function LivePaper(){
 const [state,setState]=useState<PaperState>(emptyPaper);
 const [quote,setQuote]=useState<Ticker|null>(null);
 const [status,setStatus]=useState('PAUSED: aguardando consulta');
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 const [checked,setChecked]=useState<number|null>(null);
 useEffect(()=>{try{const raw=localStorage.getItem(KEY);if(raw){const parsed=JSON.parse(raw) as PaperState;if(parsed.version!==1)throw Error('Versão inválida');paperSummary(parsed);setState(parsed);}setReady(true);}catch{setStatus('PAUSED: armazenamento local indisponível ou inválido');}},[]);
 async function refresh(){
  if(!ready||lock.current)return;
  lock.current=true;setBusy(true);
  try{
   const response=await fetch('/api/paper-quote',{cache:'no-store'});
   const data=await response.json();
   setQuote(data.quote??null);setChecked(data.checkedAt??Date.now());
   if(!response.ok||data.status!=='FRESH'){setStatus('PAUSED: '+(data.reason??'Cotação indisponível'));return;}
   const raw=localStorage.getItem(KEY);
   const current=raw?JSON.parse(raw) as PaperState:emptyPaper();
   const next=appendObservation(current,data.quote,Date.now());
   paperSummary(next);
   localStorage.setItem(KEY,JSON.stringify(next));setState(next);setStatus('FRESH');
  }catch(e){setStatus('PAUSED: '+(e instanceof Error?e.message:'Falha na consulta'));}
  finally{lock.current=false;setBusy(false);}
 }
 useEffect(()=>{if(status!=='FRESH'||!quote)return;const timeout=setTimeout(()=>setStatus('PAUSED: validade expirada; consulte novamente'),Math.max(0,60000-(Date.now()-Date.parse(quote.sourceTimestamp??''))));return()=>clearTimeout(timeout);},[status,quote]);
 const summary=paperSummary(state);
 return <section style={{display:'grid',gap:12}}>
 <h2>Paper Trading BTC/BRL</h2><p>Somente simulação local. Sem conta, sem ordens reais. Estratégia: {summary.strategy}. Saldo inicial fictício R$ 1.000,00; taxa estimada 1%; preço de venda ofertado e deslizamento de 0,05% na compra.</p>
 <button disabled={!ready||busy} onClick={refresh}>{busy?'Consultando...':'Consultar cotação e avançar simulação'}</button>
 <p role="status"><strong>{status==='FRESH'?'Cotação atualizada':status}</strong></p>
 <p>Fonte: Mercado Bitcoin API pública v4. Preço: {quote?Number(quote.last).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Indisponível'}<br/>Horário da cotação: {date(quote?.sourceTimestamp??null)}<br/>Última consulta: {date(checked)}</p>
 <p>Saldo fictício disponível: <strong>{brl(summary.cashCents)}</strong><br/>BTC fictício: {(Number(summary.units)/1e8).toFixed(8)}<br/>Patrimônio na última observação válida: {brl(summary.equityCents)}<br/>Taxas estimadas: {brl(summary.feesPaidCents)}</p>
 <p>Observações distintas: {state.observations.length}. A primeira gera um sinal demonstrativo; a próxima cotação distinta e válida permite uma única compra fictícia. Atualizações repetidas não geram nova operação.</p>
 <h3>Sinais fictícios</h3>{summary.signals.map(s=><p key={s.time}>{date(s.time)} | {s.type}</p>)}
 <h3>Operações fictícias</h3>{summary.operations.map(o=><p key={o.executionTime}>Sinal: {date(o.signalTime)} | Execução simulada: {date(o.executionTime)} | Valor: {brl(o.gross)} | Taxa: {brl(o.fee)} | Deslizamento estimado: {brl(o.estimatedSlippage)}</p>)}
 <small>Carteira armazenada neste navegador. Consulta manual nesta versão; não funciona em segundo plano.</small>
 </section>;
}
