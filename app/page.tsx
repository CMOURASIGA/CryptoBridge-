'use client';
import {useState} from 'react';
import LivePaper from './live-paper.js';
import {replay,type Rule} from '../src/strategy-replay.js';

const points=Array.from({length:180},(_,i)=>({timestamp:Date.UTC(2025,0,1+i),priceCents:BigInt(Math.round(50000000+8000000*Math.sin(i/12)+35000*i))}));
const money=(v:bigint)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v)/100);
const rules:Rule[]=['HOLD','EMA','MACD','RSI'];
export default function Home(){
 const [tab,setTab]=useState<'demo'|'paper'>('paper');
 const [capital,setCapital]=useState('1000');
 const [rule,setRule]=useState<Rule>('EMA');
 const [result,setResult]=useState<ReturnType<typeof replay>|null>(null);
 const [error,setError]=useState('');
 function run(){
  try{
   const amount=Number(capital);
   if(!Number.isFinite(amount)||amount<100||amount>1000000)throw Error('Informe saldo entre R$ 100 e R$ 1.000.000.');
   setResult(replay(points,rule,BigInt(Math.round(amount*100))));setError('');
  }catch(e){setResult(null);setError(e instanceof Error?e.message:'Falha na simulação.');}
 }
 return <main style={{display:'grid',gap:20}}>
 <header><p style={{color:'#176b52',fontWeight:700}}>CRYPTOBRIDGE / SIMULAÇÃO</p><h1>Simulador BTC/BRL</h1><p>Ambiente fictício. Sem cadastro, credenciais ou ordens reais.</p></header>
 <nav style={{display:'flex',gap:12}}><button onClick={()=>setTab('paper')} aria-pressed={tab==='paper'}>Cotações públicas</button><button onClick={()=>setTab('demo')} aria-pressed={tab==='demo'}>Demo sintética</button></nav>
 {tab==='paper'?<LivePaper/>:<>
 <section style={{background:'#eef5f3',padding:18,borderRadius:12,color:'#163b32'}}><strong>Cenário demonstrativo sintético</strong><p>180 observações diárias artificiais e fixas. Não são cotações reais nem previsão de retorno. Taxa 1%, spread total 0,20%, deslizamento 0,05% por operação. Aquecimento de 34 observações e liquidação final.</p></section>
 <form onSubmit={e=>{e.preventDefault();run();}} style={{display:'grid',gap:12}}>
 <label>Saldo inicial fictício (R$)<input style={{display:'block',padding:10,width:'100%',boxSizing:'border-box'}} type="number" min="100" max="1000000" step="0.01" required value={capital} onChange={e=>setCapital(e.target.value)}/></label>
 <label>Estratégia experimental<select style={{display:'block',padding:10,width:'100%'}} value={rule} onChange={e=>setRule(e.target.value as Rule)}>{rules.map(r=><option key={r} value={r}>{r==='HOLD'?'Compra e manutenção':r}</option>)}</select></label>
 <button style={{background:'#176b52',color:'white',padding:14,border:0,borderRadius:8,fontWeight:700,cursor:'pointer'}} type="submit">Rodar simulação</button>
 </form>
 {error&&<p role="alert">{error}</p>}
 {result&&<section aria-live="polite"><h2>Resultado da simulação: {result.rule}</h2>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12}}>{[['Saldo final',money(result.cashCents)],['Resultado líquido',money(result.netResultCents)],['Taxas pagas',money(result.feesPaidCents)],['Operações',String(result.entries.length)]].map(([label,value])=><div key={label} style={{border:'1px solid #ccd5d2',padding:14,borderRadius:8}}><small>{label}</small><h3>{value}</h3></div>)}</div>
 <p>Spread e deslizamento incorporados ao preço de cada operação. Diferença estimada de execução: {money(result.fills.reduce((sum,f,i)=>sum+((f.fillCents>f.referenceCents?f.fillCents-f.referenceCents:f.referenceCents-f.fillCents)*result.entries[i]!.units+99999999n)/100000000n,0n))}.</p>
 <h3>Operações fictícias</h3><div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead><tr><th>Data UTC</th><th>Tipo</th><th>Valor</th><th>Taxa</th></tr></thead><tbody>{result.entries.map(e=><tr key={e.timestamp}><td>{new Date(e.timestamp).toISOString().slice(0,10)}</td><td>{e.side==='BUY'?'Compra':'Venda'}</td><td>{money(e.grossCents)}</td><td>{money(e.feeCents)}</td></tr>)}</tbody></table></div>
 {!result.entries.length&&<p>Nenhuma operação no cenário escolhido.</p>}</section>}
 </>}
 <footer><small>Simulação educacional. Não representa recomendação financeira. Endpoint MCP público: /api/mcp.</small></footer>
 </main>;
}
