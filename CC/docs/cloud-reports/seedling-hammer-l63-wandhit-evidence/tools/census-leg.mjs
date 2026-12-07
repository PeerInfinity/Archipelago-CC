// L63-WANDHIT census (measure only), adapted from FEWER-HITS' census-leg.mjs: one seed-1 divergence-sweep leg solved in
// node as the page's solver producer asks its ARRIVAL (inv staging; the sphere's items/slots from the page rows, by sphere
// label; the p4h dump), ANYTIME_PASSES under the page's budget + window. `--sel=wand` selects the Wand's slot (else the
// route's default, slot 0). Switches come from the env (one process per arm). Prints one JSON row.
//   node census-leg.mjs --legs=<legs.jsonl> --spheres=<rows.jsonl> --dump=<dump.json> --id=<n> [--sel=wand|default]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const REPO = process.env.REPO || process.cwd();
const M = (p) => import(join(REPO, 'frontend/modules', p));
const arg = (n, f) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? f;
const jl = (p) => readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const legs = jl(arg('legs'));
const leg = legs.find((l) => l.id === Number(arg('id')));
const sel = arg('sel', 'default');
const bySphere = new Map(jl(arg('spheres')).map((r) => [r.sphere, r]));
// 13.7 = 12.2 + Ghost Sword Fusion; 13.7 -> 14.1 adds only a rocklock flag, so 14.1's game row stands in for it.
const row = bySphere.get(leg.sphere?.label) ?? (leg.sphere?.label === '13.7' ? bySphere.get('14.1') : null);
const dump = JSON.parse(readFileSync(arg('dump'), 'utf8'));
const { createJsRuntime } = await M('seedlingDemo/jsRuntimeCore.js');
const { arrivalSolverGoal, arrivalSolveRequest } = await M('seedlingDemo/wasmArrival.js');
const { mountedRecordsOf } = await M('seedlingDemo/wasmWalkTape.js');
const JR = await M('seedlingDemo/jsRuntimeSolver.js');
const { atlasEventGoal, atlasLocationGoal, atlasBossGoal, wiredBossOf } = await M('flashPanel/seedlingPlaybackController.js');
const { levelSourceFromAtlas } = await M('seedlingDemo/atlasSource.js');
const { ITEM_FOR_KEY } = await M('seedlingDemo/seedlingAtlasDerivation.js');
const { sealLogSlots } = await M('seedlingDemo/saveArrayRules.js');
const { withStagedFlags } = await import(join(REPO, 'scripts/procgen/seedling-divergence-bare.mjs'));
const RECS = mountedRecordsOf(dump.deliveredSet);
const SRC = levelSourceFromAtlas(RECS);
const out = { id: leg.id, key: leg.key, level: leg.level, sphere: leg.sphere?.label, sel };
if (leg.skip) { out.outcome = 'skipped'; console.log(JSON.stringify(out)); process.exit(0); }
let goal;
if (leg.goal.kind === 'exit') goal = { kind: 'exit', level: leg.level, tiles: leg.goal.tiles, name: leg.goal.name };
else {
    const ev = (dump.events ?? []).find((x) => x.location === leg.goal.name);
    if (ev) goal = atlasEventGoal(ev, ev.sideLevel, leg.goal.name);
    const e = dump.entries.find((x) => x.location === leg.goal.name);
    const boss = !e && !ev ? wiredBossOf(dump, leg.goal.name) : null;
    if (boss) goal = atlasBossGoal(boss, leg.goal.name);
    if (!goal && e) goal = atlasLocationGoal(e, leg.goal.name);
    if (!goal) { out.outcome = 'unresolved'; console.log(JSON.stringify(out)); process.exit(0); }
}
const rt = createJsRuntime();
rt.setVanilla(RECS);
rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [leg.level, leg.arrive.x, leg.arrive.y] }]);
rt.tick();
const slots = row?.slots ?? [];
const wandSlot = slots.indexOf(2);
out.slots = slots;
if (sel === 'wand' && wandSlot < 0) { out.outcome = 'no-wand-slot'; console.log(JSON.stringify(out)); process.exit(0); }
let staging = { ...rt.session.staging, inventory_slots: slots,
    seam: { ...(rt.session.staging.seam ?? {}), items: { ...(rt.session.staging.seam?.items ?? {}), ...(row?.items ?? {}) } } };
const inv = leg.sphere?.inventory ?? [];
const count = (n) => inv.filter((x) => x === n).length;
staging = { ...staging, save: { ...(staging.save ?? {}),
    keys: ITEM_FOR_KEY.map((n, i) => (inv.includes(n) ? i : -1)).filter((i) => i >= 0),
    seal_parts: Array.from({ length: sealLogSlots(count('Seal')) }, (_, i) => i),
    totem_parts: Array.from({ length: count('Totem Shard') }, (_, i) => i) } };
if (leg.stagedEvents?.length) staging = withStagedFlags(staging, leg.stagedEvents);
const mapped = arrivalSolverGoal(goal, { staging, levelSource: SRC, record: RECS.get(leg.level) });
if (!mapped.goal) { out.outcome = 'no-solver-goal'; console.log(JSON.stringify(out)); process.exit(0); }
// the Wand selected: the seam's `primary` (the game's `Main.primary` at the arrival), as a run that arrives so would
if (sel === 'wand') staging = { ...staging, seam: { ...staging.seam, primary: wandSlot } };
const req = arrivalSolveRequest({ staging, solverGoal: mapped.goal, levelSource: SRC, records: RECS, scratchPersistence: true });
const t0 = Date.now();
let res;
try {
    res = JR.solveAnytime({ ...req, levelSource: SRC, budgetWork: JR.SOLVER_BUDGET_WORK,
        upgradeWindowWork: JR.SOLVER_UPGRADE_WINDOW_WORK }, { passes: JR.ANYTIME_PASSES });
} catch (e) { res = { ok: false, kind: e.name, message: String(e.message) }; }
out.ms = Date.now() - t0;
out.ok = res.ok;
if (!res.ok) { out.outcome = 'refused'; out.kind = res.kind; out.message = String(res.message).split('\n')[0].slice(0, 300); }
else {
    out.outcome = 'solved';
    out.pass = res.plan.pass;
    out.ticks = res.plan.solution.length;
    out.verbs = res.plan.verbs;
    out.modelHits = res.plan.modelHits ?? null;

    const equips = new Map([...(req.equips ?? new Map()), ...res.plan.equipsAt]);
    const rp = (perTick) => JR.replayTape({ staging: req.staging, perTick, levelSource: SRC, equips,
        scratchPersistence: req.scratchPersistence, holds: req.holds });
    try {
        const b = rp(req.perTick);
        out.primary0 = b.progress('primaryWeapon');
        const s = rp([...req.perTick, ...res.plan.solution]);
        const t0r = req.perTick.length;
        out.hits = s.ledger('playerHits').slice(b.ledger('playerHits').length).map((h) => ({ t: h.t, src: `${h.source}:${h.id}` }));
        // the weapon each `primary` press fires: the slot selected by the equips at or before its row (`useItem(Main.primary)`)
        const NAMES = ['sword', 'fire', 'wand', 'spear', 'ghostsword', 'firewand'];
        const all = [...req.perTick, ...res.plan.solution];
        let slot = staging.seam?.primary ?? 0;
        const byW = {};
        out.wandPresses = []; out.spearPresses = [];
        for (let k = 0; k < all.length; k += 1) {
            if (equips.has(k)) slot = equips.get(k);
            if (k < t0r || !all[k].has('primary')) continue;
            if (k > 0 && all[k - 1].has('primary')) continue;
            const w = NAMES[slots[slot]] ?? `slot${slot}`;
            byW[w] = (byW[w] ?? 0) + 1;
            if (w === 'wand') out.wandPresses.push(k);
            if (w === 'spear') out.spearPresses.push(k);
        }
        out.presses = byW;
        out.wandChaserHits = (s.wandChaserHits ?? []).map((h) => ({ t: h.t, id: h.id }));
        // a hit inside a spear press's wait: within the verb's bound (2 + 32 + 12 + 10) after a spear press
        out.hitsAfterSpearPress = out.hits.filter((h) => out.spearPresses.some((p) => h.t > p && h.t - p <= 56)).length;
    } catch (e) { out.replayError = String(e.message).slice(0, 200); }
}
console.log(JSON.stringify(out));
