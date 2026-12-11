import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readFile} from 'node:fs/promises';
import {readCliInput} from '../scripts/mb-read-only-cli.mjs';
import {snapshotFromInput,renderRealBalances} from '../scripts/mb-balances-local.mjs';
const stages=['AUTH','ACCOUNTS','BALANCES'];
const input=()=>Readable.from(Array.from(Buffer.from('fixture-é+&\r\nfixture-密=%\r\n'),b=>Buffer.from([b])));
function mock(failure=-1,status=403){
 const calls=[];
 return {calls,transport:async(url,opts)=>{
  const i=calls.length;calls.push({url,method:opts.method,body:opts.body,headers:opts.headers});
  const data=[{access_token:'fixture-token',token_type:'bearer'},[{id:'fixture-account'}],[{symbol:'BRL',available:'1',on_hold:'2',total:'3'}],{items:[]}][i];
  return new Response(JSON.stringify(data),{status:i===failure?status:200,headers:{'Content-Type':'application/json'}});
 }};
}
test('Windows launchers have identical masked input and pipe setup apart from prompt and executable arguments',async()=>{
 const files=await Promise.all(['mb-read-only.ps1','mb-balances-local.ps1'].map(p=>readFile(new URL('../scripts/'+p,import.meta.url),'utf8')));
 const normalize=s=>s.replace(/Read-Host 'Confirmed on MB site[^']+'/,"Read-Host 'CONFIRM'").replace(/\$psi\.Arguments = '[^']+'/,"$psi.Arguments = 'ENTRY'");
 assert.equal(normalize(files[0]),normalize(files[1]));
 assert.match(files[0],/AsSecureString/);assert.match(files[0],/RedirectStandardInput = \$true/);
});
test('both readers send identical first three requests, including split UTF-8 and escaped characters',async()=>{
 const a=mock(),b=mock();
 const cli=await readCliInput(input(),a.transport),panel=await snapshotFromInput(input(),b.transport);
 assert.equal(panel.status,'ready');assert.deepEqual(cli.balances,panel.balances);
 assert.equal(a.calls.length,4);assert.equal(b.calls.length,3);assert.deepEqual(a.calls.slice(0,3),b.calls);
 const form=new URLSearchParams(b.calls[0].body);
 assert.equal(form.get('client_id'),'fixture-é+&');assert.equal(form.get('client_secret'),'fixture-密=%');
 assert.ok(b.calls.every(c=>!c.url.includes('/orders')));
});
test('401 and 403 at each stage stop immediately and expose only fixed stage/code',async()=>{
 for(let i=0;i<3;i++)for(const status of [401,403]){
  const a=mock(i,status),b=mock(i,status);
  await assert.rejects(readCliInput(input(),a.transport),{message:stages[i]+'_HTTP_'+status});
  const panel=await snapshotFromInput(input(),b.transport);
  assert.deepEqual(a.calls,b.calls);assert.equal(b.calls.length,i+1);
  assert.equal(panel.diagnostic.stage,stages[i]);assert.equal(panel.diagnostic.reason,'HTTP_'+status);
  const html=renderRealBalances(panel);
  assert.ok(html.includes(['Token','Conta','Saldos'][i]+' | HTTP_'+status));
  assert.ok(!html.includes('fixture-'));assert.ok(!html.includes('<table>'));
 }
});
test('invalid local input never reaches transport in either flow',async()=>{
 const invalid=()=>Readable.from([Buffer.from([0xff,10,97,10])]);
 const a=mock(),b=mock();
 await assert.rejects(readCliInput(invalid(),a.transport),/INVALID_LOCAL_INPUT/);
 const panel=await snapshotFromInput(invalid(),b.transport);
 assert.equal(panel.diagnostic.stage,'LOCAL');assert.equal(panel.diagnostic.reason,'LOCAL_FAILURE');
 assert.equal(a.calls.length,0);assert.equal(b.calls.length,0);
});
