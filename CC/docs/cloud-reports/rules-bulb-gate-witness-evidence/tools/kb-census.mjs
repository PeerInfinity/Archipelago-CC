// prints the K-b′ census over every level (runs the producer's atlas build in-process)
const W = process.argv[2];
const P = await import(`${W}/scripts/procgen/make-seedling-playthrough-rules.mjs`);
const KG = await import(`${W}/scripts/procgen/seedlingChaserPursuitGuard.js`);
P.buildPlaythroughAtlas();
const seen = new Set();
for (const r of KG.bottleneckCensus) {
    const k = `${r.level} ${r.body}`; if (seen.has(k)) continue; seen.add(k);
    if (!r.spawnCut) { continue; }
    console.log(JSON.stringify({ level: r.level, body: r.body, spawn: r.spawn, resting: r.resting, lures: r.lures, deathTile: r.deathTile,
        charge: r.charge ? JSON.stringify(r.charge) : r.arm, gates: r.gates.map((g) => `${g.q % 100}:${g.dir}${g.free ? ' FREE' : ' GATED'}(side ${g.side})`) }));
}
const all = [...new Set(KG.bottleneckCensus.map((r) => `${r.level} ${r.body} cut=${r.spawnCut}`))];
console.log('bodies examined', all.length, 'spawn on a cut vertex', all.filter((s) => s.endsWith('true')).length);
console.log(all.filter((s) => /bulb/.test(s)).join('\n'));
