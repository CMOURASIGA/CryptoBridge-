import test from 'node:test';
import assert from 'node:assert/strict';
import {createBalanceSession} from '../scripts/mb-balances-local.mjs';
import {chromium} from 'playwright';
const snapshot={status:'ready',balances:[{asset:'BRL',available:'100.00',onHold:'20.00',total:'120.00'}],updatedAt:'2026-12-10T12:00:00Z'};
test('Chrome native form reproduces null Origin with old policy and succeeds with same-origin', {timeout:60000},async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const oldPolicy of [true,false]){
   const {server,secret}=createBalanceSession(snapshot);
   let receivedOrigin;
   server.prependListener('request',(req,res)=>{
    if(req.method==='POST')receivedOrigin=req.headers.origin;
    if(oldPolicy&&req.method==='GET'){
     const original=res.setHeader;
     res.setHeader=function(name,value){return original.call(this,name,name.toLowerCase()==='referrer-policy'?'no-referrer':value);};
    }
   });
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
   const origin='http://127.0.0.1:'+server.address().port;
   const context=await browser.newContext();
   try{
    const page=await context.newPage();
    const form=await page.goto(origin+'/account-real');
    assert.equal(form.status(),200);
    assert.equal(form.headers()['referrer-policy'],oldPolicy?'no-referrer':'same-origin');
    await page.locator('input[name=code]').fill(secret);
    const responsePromise=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===origin+'/account-real');
    await page.getByRole('button',{name:'Exibir consulta'}).click();
    const response=await responsePromise;
    assert.equal(receivedOrigin,oldPolicy?'null':origin);
    assert.equal(response.status(),oldPolicy?403:200);
    if(!oldPolicy){
     assert.match(await page.locator('body').innerText(),/120\.00/);
     assert.equal(response.headers()['referrer-policy'],'no-referrer');
     await page.goto(origin+'/account-real');
     await page.locator('input[name=code]').fill(secret);
     const replay=page.waitForResponse(r=>r.request().method()==='POST'&&r.url()===origin+'/account-real');
     await page.getByRole('button',{name:'Exibir consulta'}).click();
     assert.equal((await replay).status(),410);
    }
    console.log(oldPolicy?'CHROME_OLD_POLICY_NULL_ORIGIN_403':'CHROME_NATIVE_FORM_SAME_ORIGIN_200_REPLAY_410');
   }finally{await context.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  }
 }finally{await browser.close();}
});
