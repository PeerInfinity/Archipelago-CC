// every captured solve request in a file's text: {sel (its path), request, fp (dedupe key: the request minus
// budgetWork/passes/source/upgradeWindowWork)}. The starting code the brief gave, unchanged in logic.
import {createHash} from 'node:crypto';
export function enumerate(t) {
  const docs=[]; try { docs.push(['',JSON.parse(t)]); } catch { t.trim().split('\n').forEach((l,n)=>{ try { docs.push(['L'+n,JSON.parse(l)]); } catch {} }); }
  const out=[]; const walk=(o,p,d)=>{ if (!o||typeof o!=='object'||d>7) return;
    if (o.solverGoal&&o.staging&&o.perTick) { const {budgetWork,passes,source,upgradeWindowWork,...r}=o; out.push({sel:p,request:o,fp:createHash('sha1').update(JSON.stringify(r)).digest('hex').slice(0,12)}); return; }
    if (Array.isArray(o)&&o.length>400) return;
    for (const [k,v] of Object.entries(o)) { if (k==='source'||k==='checkpointSet'||k==='records') continue; walk(v,p+'/'+k,d+1); } };
  for (const [p,o] of docs) walk(o,p,0); return out; }
