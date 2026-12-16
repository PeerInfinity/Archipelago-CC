// rules-no-wand-kills: the seedling_er production run at seeds 1..N (default 40) on the CURRENT tree (the variant from
// SEEDLING_WAND_KILL_VARIANT), each rules file swept from an EMPTY inventory (vanilla items: a location's own item is
// collected when its rule holds) to The Seed. Prints one line per seed and writes JSON to argv[2] if given.
// node er40.mjs [out.json] [N]   (`stats.unbeatable` is never set, so it is not read.)
import fs from 'node:fs';
const REPO = new URL('../../../../../', import.meta.url).pathname;
const { loadPipelineSubstrates } = await import(`${REPO}scripts/procgen/registerPipelineSubstrates.js`);
await loadPipelineSubstrates();
const { prepareRunFromState, runPresetHeadless } = await import(`${REPO}frontend/modules/procgenPipeline/presetRun.js`);
const { nodePackIo } = await import(`${REPO}frontend/modules/contentPacks/nodePackIo.js`);
const { seedlingErState } = await import(`${REPO}scripts/procgen/make-seedling-er-preset.mjs`);
const N = Number(process.argv[3] ?? 40);
const ev = (n, inv) => {
    if (!n) return true;
    switch (n.rule) {
        case 'True_': return true;
        case 'False_': return false;
        case 'Has': return (inv[n.args.item_name] ?? 0) >= (n.args.count ?? 1);
        case 'And': return n.children.every((c) => ev(c, inv));
        case 'Or': return n.children.some((c) => ev(c, inv));
        default: throw new Error(n.rule);
    }
};
function sweep(rj) {
    const regs = rj.regions['1']; const inv = {}; const seen = new Set(rj.start_regions['1'].default); const got = new Set();
    for (let changed = true; changed;) {
        changed = false;
        const st = [...seen];
        while (st.length) for (const e of regs[st.pop()].exits ?? []) if (!seen.has(e.connected_region) && ev(e.access_rule, inv)) { seen.add(e.connected_region); st.push(e.connected_region); changed = true; }
        for (const r of seen) for (const l of regs[r].locations ?? []) if (!got.has(l.name) && ev(l.access_rule, inv)) {
            got.add(l.name); changed = true; if (l.item?.name) inv[l.item.name] = (inv[l.item.name] ?? 0) + 1;
        }
    }
    const total = Object.values(regs).reduce((s, r) => s + (r.locations ?? []).length, 0);
    return { theSeed: (inv['The Seed'] ?? 0) > 0, locations: got.size, total, regions: seen.size };
}
const out = [];
for (let s = 1; s <= N; s += 1) {
    const st = seedlingErState(); const state = { ...st, params: { ...st.params, seed: s } };
    try {
        const { rulesJson, stats } = await runPresetHeadless(await prepareRunFromState(state, { io: nodePackIo() }));
        const sw = sweep(rulesJson);
        const row = { seed: s, generated: true, draws: stats.attempts.draws, moved: stats.moved, ...sw,
            placements: JSON.stringify(rulesJson.entrance_randomization['1'].placements.map((p) => [p.exit, p.target ?? p.beside ?? p.lands_beside])) };
        out.push(row); console.log(`seed ${s}: generated, draws ${row.draws}, The Seed ${sw.theSeed ? 'YES' : 'NO'}, ${sw.locations}/${sw.total} locations`);
    } catch (e) { out.push({ seed: s, generated: false, error: String(e.message).slice(0, 300) }); console.log(`seed ${s}: REFUSED ${String(e.message).slice(0, 200)}`); }
}
console.log(`SUMMARY: ${out.filter((r) => r.generated).length}/${N} generated; The Seed collected on ${out.filter((r) => r.theSeed).length}; max draws ${Math.max(...out.filter((r) => r.generated).map((r) => r.draws))}`);
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
