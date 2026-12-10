import {randomBytes} from 'node:crypto';
const rows=Object.freeze([
 Object.freeze({asset:'BTC',available:'0.01250000',reserved:'0.00250000',total:'0.01500000'}),
 Object.freeze({asset:'BRL',available:'850.00',reserved:'150.00',total:'1000.00'}),
 Object.freeze({asset:'ETH',available:'0.20000000',reserved:'0.05000000',total:'0.25000000'})
]);
export function accountDemoState(scenario='balances',now=new Date()){
 if(scenario==='error')return {status:'error',connected:false,source:'FIXTURE_ONLY',updatedAt:null,rows:[]};
 if(!['balances','empty'].includes(scenario))throw Error('INVALID_DEMO_SCENARIO');
 return {status:scenario==='empty'?'empty':'ready',connected:false,source:'FIXTURE_ONLY',updatedAt:now.toISOString(),rows:scenario==='empty'?[]:rows};
}
export function renderAccountDemo(state,nonce=randomBytes(18).toString('hex')){
 const ready=state.status==='ready',empty=state.status==='empty';
 const body=ready?'<table><caption>Saldos fictícios por ativo</caption><thead><tr><th scope="col">Ativo</th><th scope="col">Disponível</th><th scope="col">Em ordens</th><th scope="col">Total</th></tr></thead><tbody>'+state.rows.map(r=>'<tr><th scope="row">'+r.asset+'</th><td>'+r.available.replace('.',',')+'</td><td>'+r.reserved.replace('.',',')+'</td><td>'+r.total.replace('.',',')+'</td></tr>').join('')+'</tbody></table>':empty?'<p role="status">Nenhum ativo na demonstração.</p>':'<p role="alert">Não foi possível carregar a demonstração. Nenhum saldo atual disponível.</p>';
 const updated=ready||empty?'<time datetime="'+state.updatedAt+'">'+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'}).format(new Date(state.updatedAt))+' (Brasília)</time>':'Indisponível';
 return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CryptoBridge | Conta Mercado Bitcoin — demonstração</title><style nonce="${nonce}">body{font:16px system-ui;background:#f3f5f7;color:#1c2833;max-width:850px;margin:32px auto;padding:20px}main{background:white;padding:24px;border-radius:12px}nav{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:20px}a{color:#164a80}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:12px 8px;border-bottom:1px solid #ddd}th:first-child{text-align:left}caption{text-align:left;padding:8px 0}small{color:#586575}.scroll{overflow-x:auto}.notice{background:#fff3d8;padding:12px;border-radius:8px}</style><nav aria-label="Navegação local"><a href="/">Configuração</a><a href="/account-demo" aria-current="page">Conta Mercado Bitcoin — demonstração</a></nav><main><small>LOCAL · DADOS FICTÍCIOS · SOMENTE LEITURA</small><h1>Conta Mercado Bitcoin — demonstração</h1><p class="notice"><strong>Conta real não conectada.</strong> Valores fixos de exemplo, independentes da carteira simulada. Nenhuma consulta à corretora ou ordem real.</p><p>Atualização da demonstração: ${updated}</p><div class="scroll">${body}</div><p><a href="/account-demo">Atualizar demonstração</a></p><nav aria-label="Cenários fictícios"><a href="/account-demo">Com saldos</a><a href="/account-demo?scenario=empty">Sem ativos</a><a href="/account-demo?scenario=error">Erro de leitura</a></nav><small>Horário da renderização local, não da corretora. Nenhuma credencial é necessária.</small></main></html>`;
}
export function serveAccountDemo(req,res,nonce){
 if(req.method!=='GET')return false;
 const routes={'/account-demo':'balances','/account-demo?scenario=empty':'empty','/account-demo?scenario=error':'error'};
 if(!Object.hasOwn(routes,req.url))return false;
 const state=accountDemoState(routes[req.url]);
 res.writeHead(state.status==='error'?503:200,{'Content-Type':'text/html; charset=utf-8'});
 res.end(renderAccountDemo(state,nonce));return true;
}
