import {MercadoBitcoinAdapter} from '../../../src/market/mercado-bitcoin.js';
import {validatePaperQuote} from '../../../src/paper-quote.js';
import {ProviderError} from '../../../src/domain.js';
export const dynamic='force-dynamic';
export async function GET(){
 const headers={'Cache-Control':'no-store'};
 try{
  const quote=await new MercadoBitcoinAdapter().getTicker('BTC-BRL');
  const now=Date.now();
  try{validatePaperQuote(quote,now);return Response.json({status:'FRESH',quote,checkedAt:now},{headers});}
  catch(e){return Response.json({status:'PAUSED',quote,checkedAt:now,reason:e instanceof ProviderError?e.code:'INVALID_QUOTE'},{headers,status:503});}
 }catch(e){return Response.json({status:'PAUSED',quote:null,checkedAt:Date.now(),reason:e instanceof ProviderError?e.code:'QUOTE_UNAVAILABLE'},{headers,status:503});}
}
