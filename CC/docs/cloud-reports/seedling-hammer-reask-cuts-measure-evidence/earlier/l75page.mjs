// TREE=<root> node l75page.mjs <off|on> <extra idle k,..>
import fs from 'node:fs'; import {gunzipSync} from 'node:zlib'; import * as L from './lib.mjs';
const {restoreRequest}=await import(`${L.T}/scripts/procgen/seedlingSolveRequestCodec.js`);
const {createManualSession}=await import(`${L.T}/frontend/modules/seedlingDemo/watchManual.js`);
const rec=gunzipSync(fs.readFileSync(new URL('../inputs/game-asks.jsonl.gz',import.meta.url))).toString().split('\n').map(l=>JSON.parse(l)).find(e=>e.request.staging.boot.level===75);
const req=restoreRequest(rec.request);
for(const k of process.argv[3].split(',').map(Number)) L.withSwitches({reask:process.argv[2]==='on'},()=>{
 const session=createManualSession({levelSource:L.levelSource,staging:structuredClone(req.staging),name:'js-runtime',scratchPersistence:req.scratchPersistence===true,capabilities:req.capabilities??null});
 const run=session.run, view={get staging(){return session.staging;},get perTick(){return session.perTick;},run,capabilities:session.capabilities};
 const answers=[],re=[];
 const service=L.R.settledService(q0=>{const q={...q0,solverGoal:req.solverGoal,name:req.name};const t=Date.now();const a=L.R.budgetedAnswer(q,L.levelSource);answers.push({at:q0.perTick.length,row:L.rowOfAnswer(a.result,q,Date.now()-t)});return a;});
 const solver=L.J.createRuntimeSolver({getSession:()=>view,getLevelSource:()=>L.levelSource,solveService:service,placementOf:g=>g.at,reArrive:w=>{re.push(w);return true;}});
 solver.enabled=true; for(let i=0;i<7+k;i++)session.step(new Set());
 const liveOk=k===0?L.J.runDigest(run)===rec.request.live.digest:null; let o;
 const goal={kind:'location',level:75,name:'placeholder',at:{x:0,y:0}};
 for(let i=0;i<400;i++){o=solver.keysFor(run,goal,{});if(o?.held)session.step(o.held);if(o?.solving&&!re.length)continue;if(!o?.held||solver.planning)break;}
 console.log(JSON.stringify({k,arm:process.argv[2],liveOk,planning:!!solver.planning,re:re.length,o:o&&{declined:String(o.declined??'').slice(0,160),failed:String(o.failed??'').slice(0,200)},asks:answers.map(a=>[a.at,a.row.budget,a.row.ok,a.row.work,a.row.deadline,a.row.roomRefusal,a.row.ticks,a.row.hits]),reask:solver.stats.idleReasks}));
});
