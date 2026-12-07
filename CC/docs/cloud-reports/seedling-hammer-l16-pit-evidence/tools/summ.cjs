const L=require("fs").readFileSync(process.argv[2],"utf8").trim().split("\n").map(JSON.parse);
for(const r of L){ if(r.kind!=='tile'){console.log(JSON.stringify(r).slice(0,300));continue;}
 if(!r.plan){console.log(r.tile,'REFUSED',r.ms,r.refused);continue;}
 const p=r.plan;
 console.log(`tile ${r.tile} plan ${p.ticks-60}t edge@${p.edge?.t} arrive@${p.arrival?.t} L17(${p.arrival?.x},${p.arrival?.yStart}) land@${p.landing?.t} hits=[${p.hits.map(h=>h.t+'@L'+h.level+':'+h.id)}] died=${p.died}`);
 console.log('   bobs@landing', p.bobAtLanding?.map(b=>`${b.id}:(${b.x},${b.y}) d${b.d}`).join(' '));
 console.log('   after', Object.entries(r.after).map(([k,v])=>`${k}:${v.hits.join('/')||'clear'}`).join(' '));
 const ph=r.phase.map(x=>`D${x.D}:${x.arrivalX===null?'noarr':(x.arrivalX+','+x.yStart)}${x.hits.length?'H'+x.hits.map(h=>h.split(':')[0]).join('/'):'clear'}`);
 console.log('   phase', ph.join(' '));
}
