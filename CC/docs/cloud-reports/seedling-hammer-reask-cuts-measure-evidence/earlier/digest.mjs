import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import * as L from './lib.mjs';
const {restoreRequest}=await import(`${L.T}/scripts/procgen/seedlingSolveRequestCodec.js`);
let ok=0,bad=[],err=[];const n={};
for(const l of gunzipSync(fs.readFileSync(process.argv[2])).toString().split('\n')){const e=JSON.parse(l);const q=restoreRequest(e.request);
 try{const r=L.J.replayTape({staging:q.staging,perTick:(q.perTick??[]).map(s=>new Set(s)),levelSource:L.levelSource,scratchPersistence:q.scratchPersistence===true,equips:q.equips instanceof Map?q.equips:new Map(q.equips??[]),capabilities:q.capabilities??null});
 const t=`L${q.staging.boot.level}`; if(L.J.runDigest(r)===e.request.live?.digest)ok++;else bad.push([e.id,t,q.perTick.length,e.games[0]]);}catch(x){err.push([e.id,String(x).slice(0,120)]);}}
console.log({ok,bad:bad.length,err:err.length});console.log(JSON.stringify(bad.slice(0,30)),JSON.stringify(err.slice(0,5)));
