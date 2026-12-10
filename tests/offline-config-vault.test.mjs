import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createProtectedConfigServer,fixtureVault} from '../scripts/offline-config.mjs';
test('Windows protected fixture configuration survives subprocess restart and stays separate', {skip:process.platform!=='win32',timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cb-config-'));const previous=process.env.CB_CONFIG_FIXTURE_TEST_DIR;
 process.env.CB_CONFIG_FIXTURE_TEST_DIR=dir;
 const journal=join(dir,'simulation-sentinel.json');await writeFile(journal,'{"mode":"OFFLINE_ONLY","stopped":true}');
 const sentinel=await readFile(journal);
 const server=createProtectedConfigServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  const page=await fetch(origin);const html=await page.text();
  const token=html.match(/'X-Config-Token':'([a-f0-9]+)'/)[1];
  assert.equal((html.match(/type="password"/g)||[]).length,2);
  const call=async(action,fixture=1,confirmed=true)=>fetch(origin+'/state',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Config-Token':token},body:JSON.stringify({action,fixture,confirmed})});
  const expectState=async(response,expected,label)=>{
   assert.equal(response.status,200,label+' HTTP '+response.status+(response.status===500?' '+(await response.clone().json().catch(()=>({error:'INVALID_ERROR_RESPONSE'}))).error:''));
   assert.match(response.headers.get('content-type')??'',/^application\/json/);
   assert.deepEqual(await response.json(),{configured:expected},label);
  };
  await expectState(await call('status'),false,'initial status');
  assert.equal((await call('save',1,false)).status,400);
  assert.equal((await call('save',3)).status,400);
  assert.equal((await fetch(origin+'/state',{method:'POST',body:'{}'})).status,403);
  await expectState(await call('save'),true,'initial save');
  const encrypted=await readFile(join(dir,'fixture.dpapi'));
  assert.ok(!encrypted.includes(Buffer.from('DEMO-SECRET-1')));
  assert.ok(!encrypted.includes(Buffer.from('DEMO-ID-1')));
  const fresh=spawnSync(process.execPath,['--input-type=module','-e',"import {fixtureVault} from './scripts/offline-config.mjs'; console.log(await fixtureVault('status'))"],{encoding:'utf8',timeout:20000,env:process.env});
  assert.equal(fresh.status,0);assert.equal(fresh.stdout.trim(),'CONFIGURED');
  // Deny delete sharing to force replacement failure while keeping the old
  // ciphertext readable. The child releases the handle when stdin closes.
  const {spawn}=await import('node:child_process');
  const locker=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$p=Join-Path $env:CB_CONFIG_FIXTURE_TEST_DIR 'fixture.dpapi'; $f=[IO.File]::Open($p,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read); try { [Console]::WriteLine('LOCKED'); [void][Console]::ReadLine() } finally { $f.Dispose() }"],{stdio:['pipe','pipe','pipe'],windowsHide:true});
  const closed=new Promise(resolve=>locker.once('close',resolve));
  try{
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('LOCK_TIMEOUT')),10000);locker.once('error',e=>{clearTimeout(timer);reject(e);});locker.stdout.once('data',x=>{clearTimeout(timer);if(String(x).trim()==='LOCKED')resolve();else reject(Error('LOCK_FAILED'));});});
   const failed=await call('save',2);
   assert.equal(failed.status,500,'locked replacement must fail');
   assert.deepEqual(await failed.json(),{error:'CONFIG_OPERATION_FAILED_REPLACE'});
   assert.deepEqual(await readFile(join(dir,'fixture.dpapi')),encrypted,'failed replacement preserves previous ciphertext');
  }finally{locker.stdin.end();const timer=setTimeout(()=>locker.kill(),5000);await closed;clearTimeout(timer);}
  await expectState(await call('status'),true,'status after failed replacement');
  await expectState(await call('save',2),true,'replacement');
  const second=await readFile(join(dir,'fixture.dpapi'));assert.notDeepEqual(second,encrypted);
  assert.ok(!second.includes(Buffer.from('DEMO-SECRET-2')));
  await assert.rejects(fixtureVault('save',['invalid','invalid']),/FIXTURE_ONLY/);
  await expectState(await call('remove'),false,'remove');
  assert.equal(await fixtureVault('status'),'NOT_CONFIGURED');
  assert.deepEqual(await readFile(journal),sentinel);
  assert.deepEqual(await readdir(dir),['simulation-sentinel.json']);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));if(previous===undefined)delete process.env.CB_CONFIG_FIXTURE_TEST_DIR;else process.env.CB_CONFIG_FIXTURE_TEST_DIR=previous;await rm(dir,{recursive:true,force:true});}
});
