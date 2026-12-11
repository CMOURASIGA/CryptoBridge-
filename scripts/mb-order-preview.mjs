// Pure calculator. No network, credentials, storage or order submission.
export function previewOrder({side,quantity,price,feePercent,quote,snapshot,now=Date.now()}){
 const fail=code=>({ok:false,code});
 const scale=100000000n;
 const parse=(v,d=8)=>{
  if(typeof v!=='string'||!new RegExp('^[0-9]{1,12}(?:\\.[0-9]{1,'+d+'})?$').test(v))throw Error('INVALID');
  const [a,b='']=v.split('.');return BigInt(a)*10n**BigInt(d)+BigInt(b.padEnd(d,'0'));
 };
 const ceil=(a,b)=>(a+b-1n)/b;
 if(!quote||quote.pair!=='BTC-BRL'||quote.source!=='MB_PUBLIC')return fail('QUOTE_UNAVAILABLE');
 const t=Date.parse(quote.timestamp),s=Date.parse(snapshot?.updatedAt);
 if(!Number.isFinite(t)||t>now||now-t>60000)return fail('QUOTE_EXPIRED');
 if(snapshot?.status!=='ready'||!Number.isFinite(s)||s>now||now-s>120000)return fail('BALANCE_UNAVAILABLE');
 try{
  if(!['BUY','SELL'].includes(side))return fail('INVALID_VALUES');
  const q=parse(quantity),p=parse(price,2),fee=parse(feePercent,4);
  if(q<=0n||p<=0n||fee>1000000n||parse(quote.last,8)<=0n)return fail('INVALID_VALUES');
  const gross=side==='BUY'?ceil(q*p,scale):q*p/scale;
  const cost=ceil(gross*fee,1000000n);
  if(gross<=0n||cost>gross)return fail('INVALID_VALUES');
  const asset=side==='BUY'?'BRL':'BTC',rows=snapshot.balances.filter(r=>r.asset===asset);
  if(rows.length!==1)return fail('INSUFFICIENT_BALANCE');
  const available=parse(rows[0].available);
  if(side==='BUY'?(gross+cost)*1000000n>available:q>available)return fail('INSUFFICIENT_BALANCE');
  const format=v=>(v/100n).toString()+'.'+(v%100n).toString().padStart(2,'0');
  return {ok:true,gross:format(gross),fee:format(cost),total:format(side==='BUY'?gross+cost:gross-cost)};
 }catch{return fail('INVALID_VALUES');}
}
export async function publicPreviewQuote(transport=fetch){
 try{
  const r=await transport('https://api.mercadobitcoin.net/api/v4/tickers?symbols=BTC-BRL',{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
  if(!r.ok)return null;
  const data=await r.json(),v=Array.isArray(data)&&data.length===1?data[0]:null;
  if(!v||v.pair!=='BTC-BRL'||typeof v.last!=='string'||!/^[0-9]{1,12}(?:\.[0-9]{1,8})?$/.test(v.last)||!Number.isFinite(Number(v.date)))return null;
  const timestamp=new Date(Number(v.date)*1000).toISOString();
  return {pair:'BTC-BRL',source:'MB_PUBLIC',last:v.last,timestamp};
 }catch{return null;}
}
export function previewMarkup(snapshot,quote){
 if(snapshot.status!=='ready')return '';
 // Only minimal available amounts, never API credentials or account identifier.
 const data={status:'ready',updatedAt:snapshot.updatedAt,balances:snapshot.balances.filter(r=>['BTC','BRL'].includes(r.asset)).map(r=>({asset:r.asset,available:r.available}))};
 const json=v=>JSON.stringify(v).replace(/</g,'\\u003c');
 return '<section><h2>Prévia local de ordem BTC/BRL</h2><p>Escolha os valores. Não envia ordem. Taxa estimada em BRL, informe a taxa aplicável no site oficial. Não é recomendação.</p><p id="quote"></p><form id="preview" autocomplete="off"><label>Lado <select id="side"><option value="">Selecione</option><option value="BUY">Compra</option><option value="SELL">Venda</option></select></label> <label>Quantidade BTC <input id="qty" inputmode="decimal" required></label> <label>Preço limite BRL <input id="price" inputmode="decimal" required></label> <label>Taxa estimada (%) <input id="fee" inputmode="decimal" required></label><button type="submit">Calcular prévia</button></form><p id="result" role="status"></p><p>Confira valores, taxas e disponibilidade novamente na tela oficial antes de decidir. Nenhum envio automático.</p></section><script id="preview-script">'+
 'const snapshot='+json(data)+',quote='+json(quote)+';const previewOrder='+previewOrder.toString()+';const el=id=>document.getElementById(id);const labels={QUOTE_UNAVAILABLE:"Cotação indisponível",QUOTE_EXPIRED:"Cotação vencida",BALANCE_UNAVAILABLE:"Saldo indisponível ou vencido",INVALID_VALUES:"Valores inválidos",INSUFFICIENT_BALANCE:"Saldo insuficiente"};const invalidate=()=>{el("result").textContent="";};const tick=()=>{const valid=quote&&Date.now()-Date.parse(quote.timestamp)<=60000&&Date.now()>=Date.parse(quote.timestamp);el("quote").textContent=valid?"Referência pública MB: R$ "+quote.last+" | válida até "+new Date(Date.parse(quote.timestamp)+60000).toLocaleString("pt-BR"):"Cotação indisponível ou vencida";if(!valid||Date.now()-Date.parse(snapshot.updatedAt)>120000)invalidate();};el("preview").addEventListener("input",invalidate);el("preview").addEventListener("submit",e=>{e.preventDefault();const r=previewOrder({side:el("side").value,quantity:el("qty").value,price:el("price").value,feePercent:el("fee").value,quote,snapshot});el("result").textContent=r.ok?"Valor bruto R$ "+r.gross+" | Taxa estimada R$ "+r.fee+" | Total estimado R$ "+r.total:labels[r.code];});tick();setInterval(tick,1000);</script>';
}
