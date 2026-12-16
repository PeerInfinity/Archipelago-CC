// node rig.mjs <repo root> <asks.jsonl.gz> <budget> <n> <shard i/k> : replays the recorded L72 -> L73 asks, one JSON row each.
// Switches come from the environment (SEEDLING_PHASE_SERIES_PARTIAL=1, ...). n asks are spread evenly over the clock phases.
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,,ROOT,file,B,N,sh='0/1']=process.argv; const [si,sk]=sh.split('/').map(Number);
const M=(p)=>import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J=await M('jsRuntimeSolver.js'); const {levelSource}=(await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const {restoreRequest}=await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const {CONTACT_FIDELITY:CF}=await M('contactFidelity.js');
const all=zlib.gunzipSync(fs.readFileSync(file)).toString().trim().split('\n').map(JSON.parse); const n=Math.min(+N,all.length);
if(si===0) console.error('pool',all.length,'n',n,'budget',B,'reprobe',CF.partialDodgeReprobe,'jam',CF.crusherJamAware);
for(let i=si;i<n;i+=sk){ const p=all[Math.floor(i*all.length/n)]; let q=p.request; try{q=restoreRequest(q);}catch(e){}
 const {passes=J.ANYTIME_PASSES,...t}=q; t.perTick=t.perTick.map(k=>new Set(k)); (await M('phaseSeriesPartial.js')).resetPhaseSeriesPartialCounts(); const t0=Date.now(); const x=J.solveAnytime({...t,budgetWork:+B,levelSource},{passes});
 const C=(await M('phaseSeriesPartial.js')).PHASE_SERIES_PARTIAL_COUNTS; console.log(JSON.stringify({cnt:{asked:C.asked,stops:C.stops,kept:C.kept,driven:C.driven},game:p.game,clk:q.staging.seam.time,phase:q.staging.seam.time%90,idle:q.perTick.length,ok:!!x.ok,ticks:x.plan?.solution?.length??null,hits:x.plan?.modelHits??null,work:x.work,passes:(x.passes??[]).map(z=>[z.pass,z.ok,z.ticks,z.work,z.limit]),sec:(Date.now()-t0)/1000,message:x.ok?undefined:String(x.message).replace(/\s+/g,' ').slice(0,600)})); }
