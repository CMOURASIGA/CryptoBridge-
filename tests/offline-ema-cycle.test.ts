import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {offlineEmaCycle} from '../src/offline-ema-cycle.js';
import {fixtureLimits,fixtureTicks} from '../scripts/offline-ema-demo.js';
const withDir=(fn:(dir:string)=>Promise<void>)=>async()=>{const dir=await mkdtemp(join(tmpdir(),'cb-ema-test-'));try{await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}};
test('actual command runs fictional EMA buy and sell without network',()=>{
 const result=JSON.parse(execFileSync(process.execPath,['--import','tsx','scripts/offline-ema-demo.ts','--demo-only'],{encoding:'utf8'}));
 assert.equal(result.mode,'OFFLINE_ONLY');assert.deepEqual(result.operations.map((o:{side:string})=>o.side),['BUY','SELL']);assert.equal(result.units,'0');
 assert.equal(result.accepted,75);assert.equal(result.discarded,0);assert.equal(result.stopped,false);
 for(const o of result.operations)assert.ok(Number(o.grossCents)+Number(o.feeCents)<=fixtureLimits.orderCents);
});
test('missing limits fail before execution',withDir(async dir=>{
 await assert.rejects(offlineEmaCycle({dir,enabled:true,limits:{...fixtureLimits,lossCents:0},ticks:fixtureTicks()}),/INVALID_RISK_LIMITS/);
}));
test('uncertain submission stops persistently; no subsequent order',withDir(async dir=>{
 const r=await offlineEmaCycle({dir,enabled:true,limits:fixtureLimits,ticks:fixtureTicks(),scenario:'TIMEOUT_AFTER_ACCEPT'});
 assert.equal(r.reason,'UNCONFIRMED_EXECUTION');assert.equal(r.submissions,1);assert.equal(r.stopped,true);
 const j=JSON.parse(await readFile(join(dir,'offline-intents.json'),'utf8'));assert.equal(j.orders[0].state,'UNCERTAIN');assert.equal(j.stopped,true);
 await assert.rejects(offlineEmaCycle({dir,enabled:true,limits:fixtureLimits,ticks:fixtureTicks()}),/EXISTING_SESSION_REQUIRES_REVIEW/);
}));
test('daily loss limit stops before another submission',withDir(async dir=>{
 const r=await offlineEmaCycle({dir,enabled:true,limits:{...fixtureLimits,lossCents:1},ticks:fixtureTicks()});
 assert.equal(r.reason,'DAILY_LOSS_LIMIT');assert.equal(r.submissions,1);assert.equal(r.stopped,true);
}));
test('invalid spread and old quotes are discarded before signal',withDir(async dir=>{
 const ticks=[...fixtureTicks()].map((t,i)=>i%2===0?{...t,quote:{...t.quote,buy:'1'}}:{...t,now:t.now+61000});
 const r=await offlineEmaCycle({dir,enabled:true,limits:fixtureLimits,ticks});
 assert.equal(r.accepted,0);assert.equal(r.discarded,75);assert.equal(r.submissions,0);
}));
test('exposure cap limits size even with larger order cap',withDir(async dir=>{
 const r=await offlineEmaCycle({dir,enabled:true,limits:{...fixtureLimits,exposureCents:5000},ticks:fixtureTicks()});
 assert.ok(r.operations.length>=1);assert.ok(Number(r.operations[0]!.grossCents)<=5000);
}));

test('resume across independent engine instances without resetting EMA or daily baseline',withDir(async dir=>{
 const ticks=[...fixtureTicks()];
 const first=await offlineEmaCycle({dir,enabled:true,limits:fixtureLimits,ticks:ticks.slice(0,35)});
 assert.equal(first.observations,35);assert.equal(first.submissions,1);assert.equal(first.operations[0]?.side,'BUY');
 const second=await offlineEmaCycle({dir,enabled:true,limits:fixtureLimits,ticks:ticks.slice(34)});
 assert.equal(second.observations,75);assert.equal(second.discarded,1);assert.equal(second.submissions,1);
 assert.deepEqual(second.operations.map(o=>o.side),['BUY','SELL']);assert.equal(second.units,'0');
 assert.equal(second.dailyBaselineCents,first.dailyBaselineCents);
}));
test('daily loss threshold survives restart with open position',withDir(async dir=>{
 const limits={...fixtureLimits,lossCents:1};
 const ticks=[...fixtureTicks()];
 const first=await offlineEmaCycle({dir,enabled:true,limits,ticks:ticks.slice(0,35)});
 assert.equal(first.submissions,1);
 const second=await offlineEmaCycle({dir,enabled:true,limits,ticks:ticks.slice(35)});
 assert.equal(second.reason,'DAILY_LOSS_LIMIT');assert.equal(second.submissions,0);assert.equal(second.stopped,true);
 assert.equal(second.dailyBaselineCents,first.dailyBaselineCents);
}));
test('changed limits on existing session fail closed',withDir(async dir=>{
 await offlineEmaCycle({dir,enabled:true,limits:fixtureLimits,ticks:[...fixtureTicks()].slice(0,34)});
 await assert.rejects(offlineEmaCycle({dir,enabled:true,limits:{...fixtureLimits,lossCents:9999},ticks:fixtureTicks()}),/INVALID_CYCLE_CHECKPOINT/);
}));
