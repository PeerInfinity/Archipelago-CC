// node cmp.js a.jsonl b.jsonl : per-phase lost/gained/hit changes (scan rows keyed by d)
const fs=require('fs');const L=f=>new Map(fs.readFileSync(f,'utf8').trim().split('\n').map(JSON.parse).map(r=>[r.d,r]));
const a=L(process.argv[2]),b=L(process.argv[3]);let lost=[],gained=[],hitA=0,hitB=0,newHit=[],same=0,diffAns=0,sa=0,sb=0,wa=0,wb=0;
for(const[d,x]of a){const y=b.get(d);if(!y)continue;const ha=x.ok&&(x.hits||x.deaths),hb=y.ok&&(y.hits||y.deaths);
 if(x.ok)sa++;if(y.ok)sb++;wa+=x.work;wb+=y.work;if(ha)hitA++;if(hb)hitB++;if(hb&&!ha)newHit.push(d);
 if(x.ok&&!y.ok)lost.push(d);if(!x.ok&&y.ok)gained.push(d);if(x.ok&&y.ok){if(x.answer===y.answer)same++;else diffAns++;}}
console.log(JSON.stringify({n:a.size,solvedA:sa,solvedB:sb,hitA,hitB,lost,gained,newHit,bothSolvedSameAnswer:same,bothSolvedDiffAnswer:diffAns,workA:wa,workB:wb}));
