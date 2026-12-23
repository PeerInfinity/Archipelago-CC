// In the OLD room, a bare player from L111: hold a direction from tick `from` on. Which starts get out of the water alive?
const R=new URL('../../../../../frontend/modules/seedlingDemo/',import.meta.url).pathname;import {readFileSync} from 'fs';
const A=await import(R+'fidelityL3West.js');const T=await import(R+'tapeFormat.js');const {runTape}=await import(R+'tapeRunner.js');const LT=await import(R+'fidelityLevelTiles.js');
const MAP=JSON.parse(readFileSync(R+'../flashPanel/atlases/seedling-map.json','utf8'));const src=LT.sourceOf(A.withOldWest(MAP));
const arm=A.L3_WEST_ARMS.find(a=>a.id==='land-right-old');const base=A.l3WestTape(arm,src);

for(const dirs of [['right'],['right','up'],['right','down']]){const ok=[];
for(let from=0;from<=75;from++){
 // release `dirs` at every tick in turn, once the player's centre is past the water's edge: a release that leaves the player standing dry for 60 ticks is a way out
 const mk=(to)=>runTape(T.parseTape({...base,inputs:[{key:'right',from:0,to:7},...dirs.map(k=>({key:k,from:7+from,to}))],tick_count:to+62,pins:[...T.PIN_NAMES]}),{levelSource:src});
 const m=mk(300);const deaths=m.playerDeaths.map(d=>d.t);
 for(const t of m.ticks.filter(t=>t.level===3&&t.t>7+from&&t.x>=31).map(t=>t.t)){const n=mk(t);const late=n.playerDeaths.filter(d=>d.t>t).length;const e=n.ticks.at(-1);if(!late&&e.x>32&&e.x<48){ok.push(`${from}(deaths first ${n.playerDeaths.length})`);break;}}
}
console.log(dirs.join('+'),'gets out dry, by start tick after landing:',ok.join(' ')||'never');}
