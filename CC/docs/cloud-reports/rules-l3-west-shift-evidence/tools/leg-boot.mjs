import {readFileSync} from 'fs';const R=new URL('../../../../../frontend/modules/',import.meta.url).pathname;
const A=await import(R+'seedlingDemo/fidelityL3West.js'),LT=await import(R+'seedlingDemo/fidelityLevelTiles.js'),T=await import(R+'seedlingDemo/tapeRunner.js');
const {parseTape,PIN_NAMES}=await import(R+'seedlingDemo/tapeFormat.js');
const MAP=JSON.parse(readFileSync(R+'flashPanel/atlases/seedling-map.json'));const src=LT.sourceOf(LT.deliveredMap(MAP));
for(const [n,x,items] of [['leg spawn 16,64 full',16,[...A.GHOST,'canSwim']],['real landing 0,64',0,[...A.GHOST,'canSwim']],['16,64 none',16,[]],['0,64 none',0,[]]]){try{const m=T.runTape(A.l3WestTape({id:'x',boot:{level:3,x,y:64},items,solver:{x:0,y:64}},src),{levelSource:src});console.log(n,JSON.stringify(m.transitions),JSON.stringify(m.rocksBroken.map(r=>r.hitTick)),m.playerHits.length)}catch(e){console.log(n,'refused',e.message.slice(0,250))}}
