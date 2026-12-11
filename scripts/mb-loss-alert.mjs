// Read-only arithmetic; no credentials, network, persistence or trading.
export function lossStep(state, input, now=Date.now()){
 const bad=code=>({state,code,event:false});
 const decimal=v=>typeof v==='string'&&/^[0-9]{1,12}(?:\.[0-9]{1,8})?$/.test(v);
 const num=v=>decimal(v)?Number(v):NaN;
 const fresh=(t,max)=>Number.isFinite(t)&&t<=now&&now-t<=max;
 const q=input.quote, qt=Date.parse(q?.timestamp);
 const price=num(q?.last);
 const quoteOK=q?.pair==='BTC-BRL'&&q?.source==='MB_PUBLIC'&&price>0&&fresh(qt,60000);
 const snap=input.snapshot,st=Date.parse(snap?.updatedAt);
 const row=a=>{const rows=(snap?.balances??[]).filter(r=>r.asset===a);return rows.length===1?num(rows[0].total):rows.length===0?0:NaN;};
 const btc=row('BTC'),brl=row('BRL');
 const balanceOK=snap?.status==='ready'&&fresh(st,120000)&&Number.isFinite(btc)&&Number.isFinite(brl);
 const estimate=quoteOK&&balanceOK?btc*price+brl:null;
 const base={state,estimate,balanceOK,quoteOK,quoteAt:quoteOK?q.timestamp:null,balanceAt:balanceOK?snap.updatedAt:null,event:false};
 if(input.reset)return {...base,state:null,code:'DISABLED'};
 if(input.configure){
  const limit=num(input.configure.limitBRL),reference=num(input.configure.referencePrice);
  if(!balanceOK||!quoteOK||btc<=0||!input.configure.confirmed||!(limit>0)||!(reference>0))return {...base,code:'CONFIG_INVALID'};
  // Reference is explicitly chosen by the user; BRL held constant for context.
  state={btc,brl,reference,limit,below:btc*(price-reference)<=-limit,lastQuoteAt:qt};
 }
 if(!state)return {...base,state,code:'DISABLED'};
 if(!quoteOK)return {...base,state,code:'QUOTE_UNAVAILABLE'};
 if(state.lastQuoteAt!==null&&qt<state.lastQuoteAt)return {...base,state,code:'QUOTE_UNAVAILABLE'};
 // Fixed BTC units: changes in holdings are not interpreted as investment loss.
 const difference=state.btc*(price-state.reference);
 const below=difference<=-state.limit;
 const event=below&&!state.below;
 return {...base,state:{...state,below,lastQuoteAt:qt},code:below?'BELOW':'ABOVE',difference,fixedValue:state.btc*price+state.brl,referenceValue:state.btc*state.reference+state.brl,event};
}
export function lossMarkup(snapshot,quote,access){
 if(snapshot?.status!=='ready')return '<section><h2>Alerta local</h2><p>Saldo indisponível. Alerta desabilitado.</p></section>';
 const data={status:'ready',updatedAt:snapshot.updatedAt,balances:snapshot.balances.filter(r=>['BTC','BRL'].includes(r.asset)).map(r=>({asset:r.asset,total:r.total}))};
 const json=v=>JSON.stringify(v).replace(/</g,'\\u003c');
 return '<section><h2>Alerta de variação da posição fixa BTC/BRL</h2><p>Cobertura: BTC total e BRL total da leitura autorizada; não representa a carteira inteira. A referência fixa a quantidade de BTC e o BRL da leitura. Aportes, retiradas e operações posteriores não entram na variação. Não é lucro/prejuízo realizado.</p><p>O alerta só funciona com a página e serviço local abertos; não protege contra perdas, não envia ordens e não monitora alterações da conta.</p><p id="loss-current"></p><p id="loss-source"></p><label>Preço BTC/BRL de referência escolhido <input id="loss-ref" inputmode="decimal" autocomplete="off"></label> <button type="button" id="loss-use">Usar cotação exibida</button> <label>Limite de redução em R$ <input id="loss-limit" inputmode="decimal" autocomplete="off"></label> <label><input type="checkbox" id="loss-confirm"> Confirmo a referência, quantidade fixa e limite</label> <button type="button" id="loss-enable">Configurar alerta</button> <button type="button" id="loss-reset">Desabilitar</button><p id="loss-status" role="status">Desabilitado</p><p id="loss-event" role="alert"></p></section><script id="loss-script">'+
 '(function(){const snap='+json(data)+',access='+json(access)+';let q='+json(quote)+',state=null,live=true,events=0;const step='+lossStep.toString()+';const el=id=>document.getElementById(id),money=n=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});function update(extra={}){const r=step(state,{snapshot:snap,quote:q,...extra});state=r.state;el("loss-current").textContent=r.estimate===null?"Estimativa da conta indisponível: saldo ou cotação vencidos/indisponíveis.":"Estimativa BTC + BRL da leitura: "+money(r.estimate);el("loss-source").textContent="Saldo: MB leitura autorizada "+snap.updatedAt+" | Cotação pública MB: "+(r.quoteOK?q.last+" BRL, "+r.quoteAt:"indisponível/vencida");if(!live){el("loss-status").textContent="Serviço indisponível. Alerta suspenso.";return;}if(r.event){events++;el("loss-event").textContent="Último cruzamento #"+events+" do limite da posição fixa em "+new Date().toLocaleString("pt-BR");}if(extra.reset){events=0;el("loss-event").textContent="";}el("loss-status").textContent=r.code==="CONFIG_INVALID"?"Configuração inválida: confirme referência e limite positivos com saldo e cotação válidos.":r.code==="DISABLED"?"Desabilitado":r.code==="QUOTE_UNAVAILABLE"?"Cotação indisponível/vencida; alerta suspenso.":(r.code==="BELOW"?"Abaixo do limite":"Acima do limite")+" | posição fixa (não saldo atual): "+money(r.fixedValue)+" | referência "+money(r.referenceValue)+" | diferença "+money(r.difference)+(r.balanceOK?"":" | saldo da conta vencido; somente posição histórica fixa, sem inferir perda da conta");}el("loss-use").onclick=()=>{if(q&&Date.now()-Date.parse(q.timestamp)<=60000)el("loss-ref").value=q.last;};el("loss-enable").onclick=()=>{if(!live)return;update({configure:{referencePrice:el("loss-ref").value,limitBRL:el("loss-limit").value,confirmed:el("loss-confirm").checked}});el("loss-confirm").checked=false;};el("loss-reset").onclick=()=>update({reset:true});async function poll(){try{const r=await fetch("/loss-quote",{method:"POST",headers:{"X-Loss-Session":access},cache:"no-store"});if(!r.ok)throw Error();q=await r.json();live=true;}catch{q=null;live=false;}update();}update();setInterval(()=>update(),1000);setInterval(poll,30000);})();</script>';
}
