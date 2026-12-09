import {CoinGeckoReference} from './market/coingecko-reference.js';
import {compare} from './public-comparison.js';
async function main(){
 const h=await new CoinGeckoReference(fetch).getHistory('BTC-BRL',90);
 const points=h.points.filter(p=>p.date<new Date().toISOString().slice(0,10)).map(p=>({timestamp:Date.parse(p.date+'T23:59:59.999Z'),priceCents:BigInt(Math.round(p.priceBRL*100))}));
 console.log(JSON.stringify({source:'CoinGecko public aggregated daily reference, not exchange fills',first:h.points[0]?.date,last:new Date(points.at(-1)!.timestamp).toISOString(),observations:points.length,feeBps:100,halfSpreadBps:10,slippageBps:5,results:compare(points),notice:'Historical simulation only; no expected return'},(_,v)=>typeof v==='bigint'?v.toString():v,2));
}
main().catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exitCode=1;});
