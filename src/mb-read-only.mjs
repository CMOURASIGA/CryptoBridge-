const BASE='https://api.mercadobitcoin.net/api/v4';
export class ReadOnlyError extends Error {}
const fail=code=>{throw new ReadOnlyError(code);};
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const decimal=x=>typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x);
export async function readOnlyProbe(options={}){return readAccount(options,false);}
export async function readBalancesOnly(options={}){return readAccount(options,true);}
async function readAccount({confirmed=false,clientId,clientSecret,transport=fetch}={},balancesOnly){
 if(confirmed!==true)fail('DISABLED');
 if(typeof clientId!=='string'||typeof clientSecret!=='string'||!clientId||!clientSecret)fail('MISSING_LOCAL_INPUT');
 let token;
 async function call(stage,path,method,body){
  const headers={Accept:'application/json'};
  if(stage==='AUTH')headers['Content-Type']='application/x-www-form-urlencoded';
  else headers.Authorization='Bearer '+token;
  let response;
  try{response=await transport(BASE+path,{method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{fail(stage+'_NETWORK_ERROR');}
  if(!response.ok)fail(stage+'_HTTP_'+response.status);
  if(!response.headers.get('content-type')?.includes('application/json'))fail(stage+'_INVALID_RESPONSE');
  try{return await response.json();}catch{fail(stage+'_INVALID_RESPONSE');}
 }
 try{
  const auth=await call('AUTH','/oauth2/token','POST',new URLSearchParams({grant_type:'client_credentials',scope:'global',client_id:clientId,client_secret:clientSecret}).toString());
  clientId=clientSecret=undefined;
  if(!obj(auth)||typeof auth.access_token!=='string'||!/^[A-Za-z0-9._~+/=-]+$/.test(auth.access_token)||String(auth.token_type).toLowerCase()!=='bearer')fail('AUTH_INVALID_RESPONSE');
  token=auth.access_token;auth.access_token='';
  const accounts=await call('ACCOUNTS','/accounts','GET');
  if(!Array.isArray(accounts)||accounts.length!==1||!obj(accounts[0])||typeof accounts[0].id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(accounts[0].id))fail('ACCOUNT_SELECTION_REQUIRED_OR_INVALID');
  const path='/accounts/'+accounts[0].id;
  const balances=await call('BALANCES',path+'/balances','GET');
  if(!Array.isArray(balances)||!balances.every(b=>obj(b)&&typeof b.symbol==='string'&&/^[A-Za-z0-9_-]{1,30}$/.test(b.symbol)&&[b.available,b.on_hold,b.total].every(decimal)))fail('BALANCES_INVALID_RESPONSE');
  if(balancesOnly)return {balances:balances.map(b=>({asset:b.symbol,available:b.available,onHold:b.on_hold,total:b.total})),updatedAt:new Date().toISOString()};
  const orders=await call('ORDERS',path+'/orders?size=20','GET');
  if(!obj(orders)||!Array.isArray(orders.items))fail('ORDERS_INVALID_RESPONSE');
  const recent=orders.items.slice(0,20).map(o=>{
   if(!obj(o)||typeof o.instrument!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(o.instrument)||!['buy','sell'].includes(o.side)||!['created','working','cancelled','filled'].includes(o.status)||!decimal(o.filledQty)||!decimal(o.qty)||!Number.isSafeInteger(o.created_at)||o.created_at<0||o.created_at>253402300799)fail('ORDERS_INVALID_RESPONSE');
   return {market:o.instrument,side:o.side,status:o.status,quantity:o.qty,filled:o.filledQty,createdAt:new Date(o.created_at*1000).toISOString()};
  });
  return {balances:balances.map(b=>({asset:b.symbol,available:b.available,onHold:b.on_hold,total:b.total})),recentOrders:recent,historyLimit:20};
 }finally{token=clientId=clientSecret=undefined;}
}
