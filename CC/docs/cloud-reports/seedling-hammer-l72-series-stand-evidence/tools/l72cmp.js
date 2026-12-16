const fs=require('fs');const L=f=>new Map(fs.readFileSync(f,'utf8').trim().split('\n').map(JSON.parse).map(r=>[`${r.clk}/${r.game}/${r.idle}`,r]));
const a=L(process.argv[2]),b=L(process.argv[3]);const hit=r=>r.ok&&(r.hits.hits||r.hits.deaths);const lost=[],newHit=[],gained=[];
for(const[k,x]of a){const y=b.get(k);if(!y){console.log('missing',k);continue}if(x.ok&&!y.ok)lost.push(k);if(!x.ok&&y.ok)gained.push(k);if(hit(y)&&!hit(x))newHit.push(k)}
console.log(JSON.stringify({n:a.size,lost,newHit,gained:gained.length}));
