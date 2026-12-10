#!/usr/bin/env node
// rules-k-wand-rows-witness: MODEL search for ONE Rule-K row (a sub-region pair on a guarded level), generic over levels
// (no level literal): the producer's own atlas gives the row's source / destination component tiles and its crossing;
// lines walk a BFS lane (cell centres) over the cells a holder can enter (open + gated cells whose conditions the
// holdings meet), from a boot tile of the source component, to the first destination tile. Under WAND_CHASER_HIT=1 (the
// wand-on-chaser hook, `wand-hit-hooks.mjs`) an AUTO-WAND interrupts the walk whenever a live chaser (any tag) is lined up
// on an axis (|perp| <= PERP) between DMIN and DMAX px ahead with its i-frames <= HT: primary, stand 4, face it 2
// (the shot leaves at +7, `Player.as:994-1001,1056-1059`). Model-clean lines are written as tapes + a meta goal for
// `wl.mjs --play`, which judges them on the GAME.
//
//   WAND_CHASER_HIT=1 node --import ./tools/wand-hit-register.mjs tools/rowline.mjs --level=78 --pair=r8c10-r8c8 \
//        --hold=wandonly|wand-fire|naked --out=<dir> [--max=N] [--write=clean|all] [--wand=0|1]
//
// A contact = a new player hit (any source, lava included), a non-zero drown timer, or a wand KILL of a chaser within 7 px
// (the kill's Explosion, `Explosion.as:40,56-60`; not modelled by the hook). Verdict MODEL-CLEAN = the player's centre in a
// destination tile (or, for a door destination, the level changed) with 0 contacts.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { analyzeRegion } = await import(join(R, 'frontend/modules/procgenPipeline/regionAtlasAnalyzer.js'));
const { tileTypesOf } = await import(join(R, 'scripts/procgen/seedlingHolderParking.js'));
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
export const HOLD = { wandonly: { hasWand: true }, 'wand-fire': { hasWand: true, hasFire: true }, naked: {}, 'naked-suit': { hasDarkSuit: true }, 'fire-only': { hasFire: true } };
const LAVA = 17; const CRUMBLE = 31;

export function rowGeometry(levelNo, pair, entryOf = null) {
    const doc = (globalThis.__atlas ??= P.buildPlaythroughAtlas());
    const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === levelNo);
    const region = doc.regions.find((r) => new RegExp(`^level_${levelNo}(\\D|$)`).test(r.region_id));
    const grid = P.playthroughGridFor(level);
    const a = analyzeRegion(region, grid, P.playthroughAnalyzerOptionsFor(level));
    const [from, to] = pair.split('-');
    const comp = (id) => a.components.find((c) => c.id === id)?.tiles ?? [];
    const cr = a.crossings.find((c) => (c.from === from && c.to === to) || (c.from === to && c.to === from));
    const exit = region.subgraph.internal_exits.find((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from));
    const guards = P.playthroughChaserGuards.get(levelNo)?.guards ?? [];
    const tt = tileTypesOf(level, grid.width);
    const doors = (region.exits ?? []).map((x) => x.entrance_tile).filter(Boolean);
    // ENTRY POINTS of the source sub-region (where a player can be when the row starts): its door landings (`in_*`
    // exits), its item-location tiles, and its tiles 4-adjacent to ANOTHER crossing's tiles (arrival from a neighbour).
    const eFrom = entryOf ?? from;
    const srcKeys = new Set(comp(eFrom).map(([x, y]) => `${x},${y}`));
    const entries = [];
    for (const x of region.exits ?? []) if (/^in_/.test(x.exit_id) && x.sub_region === eFrom) entries.push({ why: `landing ${x.exit_id}`, c: x.entrance_tile.join(',') });
    for (const l of region.locations ?? []) if (l.sub_region === eFrom) entries.push({ why: `location ${l.name}`, c: l.tile.join(',') });
    for (const o of a.crossings) {
        if (o === cr || !(o.from === eFrom || o.to === eFrom)) continue;
        const other = o.from === eFrom ? o.to : o.from;
        for (const [x, y] of o.tiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const k = `${x + dx},${y + dy}`; if (srcKeys.has(k) && !o.tiles.some(([u, v]) => `${u},${v}` === k)) entries.push({ why: `from ${other}`, c: k });
        }
    }
    return { level, grid, tt, via: entryOf ? comp(entryOf) : null, src: comp(from), dst: comp(to), crossing: cr?.tiles ?? [], rule: exit?.access_rule ?? null, guards, doors, entries };
}

const condOk = (c, flags) => (c.flag ? !!flags[c.flag] : c.any ? c.any.some((x) => condOk(x, flags)) : c.all ? c.all.every((x) => condOk(x, flags)) : false);
export function walkable(geo, flags) {
    const { grid, tt } = geo; const ok = new Set();
    for (let i = 0; i < grid.cells.length; i++) {
        const c = grid.cells[i]; const ty = tt.get(i);
        // lethality is the grid's own (a lava cell a holder cannot enter is gated on hasDarkSuit); the tile type is not re-read
        // a crumble tile (31, Igneous-to-Lava) is floor until it decays under the player: walkable (the walk is judged)
        // an axe-arc cell (`directional`) is entered (its timing is the walk's problem: the game judges it)
        if (c.kind === 'open' || c.kind === 'directional' || (c.kind === 'gated' && c.conditions.every((x) => condOk(x, flags)))) ok.add(`${i % grid.width},${Math.floor(i / grid.width)}`);
    }
    return ok;
}
export function bfs(ok, from, goals) {
    const G = new Set(goals); const prev = new Map([[from, null]]); const q = [from]; let hit = null;
    while (q.length) {
        const c = q.shift(); if (G.has(c)) { hit = c; break; }
        const [x, y] = c.split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${x + dx},${y + dy}`; if (ok.has(n) && !prev.has(n)) { prev.set(n, c); q.push(n); } }
    }
    if (!hit) return null;
    const p = []; for (let c = hit; c; c = prev.get(c)) p.unshift(c);
    return p;
}

export function author(L) {
    const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[L.hold]);
    const staging = { ...BASE, boot: L.boot, seam: { ...BASE.seam, items } };
    const slots = inventorySlotsFor(items);
    const equips = items.hasWand ? [{ t: 0, slot: slots.indexOf(INVENTORY_ITEM_IDS.wand) }] : [];
    globalThis.__wandChaserHits = [];
    const run = createRunForStaging(staging, SOURCE);
    if (equips.length) run.equipNow(equips[0].slot);
    const keys = []; const trail = [];
    let contacts = 0; let firstContact = null; let lastHits = 0; let shots = 0; let lastKillSeen = 0; let lastPress = -99; let shooting = 0;
    const W = L.wand ?? {};
    const startLevel = run.level;
    const dstSet = new Set(L.dst);
    const live = () => (run.entities('chasers') ?? []).filter((c) => !c.destroy && !c.dying);
    const inDst = () => run.level === startLevel && dstSet.has(`${Math.floor(run.state.x / 16)},${Math.floor(run.state.y / 16)}`);
    const done = () => inDst() || (L.exitOk && run.level !== startLevel);
    let moving = [];
    const shotWanted = (standing = false) => {
        if (!W.on || !items.hasWand || shooting || keys.length - lastPress < 9) return null;
        let best = null;
        for (const c of live()) {
            if ((c.hitsTimer ?? 0) > (W.ht ?? 9)) continue;
            if (W.only && c.tag !== W.only) continue;
            const dx = c.x - run.state.x; const dy = c.y - run.state.y;
            const [along, perp, dir] = Math.abs(dx) >= Math.abs(dy) ? [Math.abs(dx), Math.abs(dy), dx > 0 ? 'right' : 'left'] : [Math.abs(dy), Math.abs(dx), dy > 0 ? 'down' : 'up'];
            if (perp > (W.perp ?? 5) || along < (W.dmin ?? 14) || along > (W.dmax ?? 48)) continue;
            if (W.ahead && !standing && !moving.includes(dir)) continue;   // ahead-only: never turn back to shoot while walking
            if (!best || along < best.along) best = { along, dir };
        }
        return best?.dir ?? null;
    };
    const raw = (k) => {
        if (k.includes('primary')) lastPress = keys.length;
        keys.push(new Set(k)); run.advance(new Set(k));
        const drown = run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning);
        const newHit = run.playerHits.length > lastHits; lastHits = run.playerHits.length;
        let boom = false;
        const kills = globalThis.__wandChaserHits.filter((h) => h.killed);
        if (kills.length > lastKillSeen) { for (const h of kills.slice(lastKillSeen)) if (Math.hypot(h.at[0] - run.state.x, h.at[1] - run.state.y) <= 7) boom = true; lastKillSeen = kills.length; }
        if (newHit || drown || boom) { contacts++; if (!firstContact) firstContact = { t: keys.length - 1, src: newHit ? `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}` : (boom ? 'explosion' : 'drown'), at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
        if (L.trace) trail.push(`${keys.length - 1} L${run.level} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${live().filter((c) => Math.hypot(c.x - run.state.x, c.y - run.state.y) < 110).map((c) => `${c.tag}(${c.x.toFixed(0)},${c.y.toFixed(0)} h${c.hits ?? 0} ht${c.hitsTimer ?? 0})`).join(' ')} ${k.join('+')}${newHit ? ' HIT:' + run.playerHits.at(-1).source : ''}${drown ? ' DROWN' : ''}${boom ? ' BOOM' : ''}`);
    };
    const tick = (k, standing = false) => {
        moving = k;
        const d = shotWanted(standing);
        if (d) { shots++; shooting = 1; raw(['primary']); for (let i = 0; i < 4; i++) raw([]); raw([d]); raw([d]); shooting = 0; if (done() || contacts) return; }
        raw(k);
    };
    const drive = ([tx, ty], tol = 0.75, max = 300) => {
        for (let i = 0; i < max; i++) {
            if (done() || contacts) return true;
            const dx = tx - run.state.x; const dy = ty - run.state.y;
            if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return true;
            const k = [];
            if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left');
            if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
            tick(k);
        }
        return false;
    };
    let stuck = false;
    for (const s of L.steps) {
        if (done() || contacts) break;
        if (s.wait) for (let i = 0; i < s.wait && !contacts && !done(); i++) tick([]);
        else if (s.path) { for (const p of s.path) { if (!drive(p, s.tol)) { stuck = true; break; } if (contacts || done()) break; } }
        // {stand: n}: stand still up to n ticks, the auto-wand firing at anything lined up (any direction); with untilHit,
        // stop as soon as a shot has landed on a chaser
        else if (s.stand) { const h0 = globalThis.__wandChaserHits.filter((h) => h.landed).length; for (let i = 0; i < s.stand && !contacts && !done(); i++) { tick([], true); if (s.untilHit && globalThis.__wandChaserHits.filter((h) => h.landed).length > h0) break; } }
        else if (s.keys) for (let i = 0; i < (s.n ?? 1) && !contacts && !done(); i++) tick(s.keys);
    }
    if (!contacts && done()) for (let i = 0; i < (L.tail ?? 4) && run.level === startLevel; i++) raw([]);
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    const ok = contacts === 0 && (L.exitOk ? (run.level !== startLevel || inDst()) : inDst());
    return { tape, trail, row: { line: L.name, ticks: keys.length, verdict: ok ? 'MODEL-CLEAN' : contacts ? 'MODEL-NO (contact)' : stuck ? 'MODEL-NO (stuck)' : 'MODEL-NO (not at dst)',
        end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) }, contacts, firstContact, shots,
        wandHits: globalThis.__wandChaserHits.map((h) => `t${h.t}:${h.id.split('@')[0]}:${h.landed ? (h.killed ? 'KILL' : 'hit') : 'spent'}@${h.hits}`).join(' ') } };
}

if (process.argv[1]?.endsWith('rowline.mjs')) {
    const levelNo = +arg('level'); const pair = arg('pair'); const hold = arg('hold') ?? 'wandonly';
    const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
    // --via=<sub-region>: THROUGH lines: boot at the via sub-region's entry points, walk into the row's source, then on to
    // its destination without stopping (the way a holder who can only reach the source from `via` arrives)
    const via = arg('via');
    const geo = rowGeometry(levelNo, pair, via);
    const flags = { ...HOLD[hold] };
    // the lane may enter K's own cut cells (that is the crossing under test), whatever the holdings
    const ok = walkable(geo, { ...flags, hasWand: true });
    const key = ([x, y]) => `${x},${y}`;
    const dst = geo.dst.map(key);
    const exitOk = geo.dst.length > 0 && geo.dst.length <= 3 && geo.doors.some(([x, y]) => dst.includes(`${x},${y}`));
    const gx = geo.guards.map((g) => g.body.split('@')[1].split(',').map(Number));
    const crossingCells = geo.crossing.map(key);
    // boots: source tiles a holder can stand on, ranked three ways (nearest the crossing, farthest from every guard, middle)
    const srcOk = (via ? geo.via : geo.src).map(key).filter((c) => ok.has(c));
    const dCross = (c) => { const [x, y] = c.split(',').map(Number); return Math.min(...geo.crossing.map(([u, v]) => Math.abs(u - x) + Math.abs(v - y)), 99); };
    const dGuard = (c) => { const [x, y] = c.split(',').map(Number); return Math.min(...gx.map(([u, v]) => Math.hypot(x * 16 - u, y * 16 - v))); };
    // one boot per distinct entry (why), the entry's tile if a holder can stand on it, else its nearest standable src tile
    const byWhy = new Map(); for (const e of geo.entries) { const k = e.why.replace(/^(from \S+).*/, '$1'); if (!byWhy.has(k)) byWhy.set(k, e); }
    const stand = (c) => (ok.has(c) && srcOk.includes(c) ? c : [...srcOk].sort((p, q) => { const [x, y] = c.split(',').map(Number); const d = (z) => { const [u, v] = z.split(',').map(Number); return Math.abs(u - x) + Math.abs(v - y); }; return d(p) - d(q); })[0]);
    for (const k of [...byWhy.keys()]) if (k === `from ${pair.split('-')[1]}`) byWhy.delete(k);   // arriving from the row's own destination is not a start
    let bootsAll = [...new Set([...byWhy.values()].map((e) => stand(e.c)))].filter(Boolean);
    if (!bootsAll.length) { bootsAll = srcOk.slice(0, 3); console.log('ENTRIES none: boots on the source tiles themselves', JSON.stringify(bootsAll)); }
    console.log('ENTRIES', JSON.stringify([...byWhy.entries()].map(([k, e]) => `${k}@${e.c}->${stand(e.c)}`)));
    const boots = arg('boots') ? arg('boots').split(';') : bootsAll;
    const WANDS = arg('wand') === '0' || !flags.hasWand ? [{ on: false, tag: 'w0' }] : [{ on: false, tag: 'w0' }];
    if (arg('wand') !== '0' && flags.hasWand) for (const ht of [0, 12]) for (const dmin of [10, 20]) for (const dmax of [36, 60]) for (const perp of [4, 8]) WANDS.push({ on: true, ht, dmin, dmax, perp, tag: `w${ht}.${dmin}.${dmax}.${perp}` });
    const C = (c) => c.split(',').map((v) => +v * 16 + 8);
    const lines = {};
    const fam = (arg('fam') ?? 'g,s').split(',');
    for (const b of boots) {
        let path = bfs(ok, b, dst);
        if (via) { const p1 = bfs(ok, b, geo.src.map(key)); const p2 = p1 && bfs(ok, p1.at(-1), dst); path = p1 && p2 ? [...p1, ...p2.slice(1)] : null; }
        if (!path) { console.log('NOPATH', b); continue; }
        const [bx, by] = b.split(',').map(Number);
        const ptsOf = (off) => { const pts = path.slice(1).map((c, i, arr) => { const [x, y] = C(c); const prevC = i > 0 ? arr[i - 1] : path[0]; const horiz = prevC.split(',')[1] === c.split(',')[1]; return horiz ? [x, y + off] : [x + off, y]; }); return pts; };
        const tailSteps = exitOk ? [{ keys: [lastDir(path)], n: 60 }] : [];
        const base = { hold, boot: { level: levelNo, x: bx * 16, y: by * 16 }, dst, exitOk };
        // (g) GO: wait W at the boot, walk the lane; the wand (if any) fires ahead only (or any direction: 'any')
        if (fam.includes('g')) for (const w of WANDS) for (const ahead of (w.on ? [true, false] : [true])) for (const W of (process.env.WAITS ? process.env.WAITS.split(",").map(Number) : [0, 30, 90])) for (const off of [0, -4, 4]) for (const tol of [0.75, 3]) {
            lines[`L${levelNo}.${pair}${via ? '.via-' + via : ''}.${hold}.g.B${bx}-${by}.${w.tag}${ahead ? 'A' : ''}.W${W}.o${off}.t${tol}`] = { ...base, wand: { ...w, ahead },
                steps: [{ wait: W }, { path: ptsOf(off), tol }, ...tailSteps] };
        }
        // (s) STAND-AND-SHOOT: walk the lane to its k-th cell, stand there up to S ticks firing at whatever lines up
        // (until one shot lands, or not), then walk on with the wand ahead-only; the k sweep covers every lane cell
        if (fam.includes('s') && flags.hasWand) for (let k = 0; k < path.length - 1; k++) for (const w of WANDS.filter((x) => x.on && x.ht === 0)) for (const S of [20, 60, 150]) for (const untilHit of [true, false]) {
            const pts = ptsOf(0);
            lines[`L${levelNo}.${pair}${via ? '.via-' + via : ''}.${hold}.s.B${bx}-${by}.k${k}.${w.tag}.S${S}${untilHit ? 'h' : ''}`] = { ...base, wand: { ...w, ahead: true },
                steps: [{ path: pts.slice(0, k), tol: 0.75 }, { stand: S, untilHit }, { path: pts.slice(k), tol: 0.75 }, ...tailSteps] };
        }
    }
    function lastDir(p) { const [a, b] = [p.at(-2) ?? p.at(-1), p.at(-1)].map((c) => c.split(',').map(Number)); return b[0] > a[0] ? 'right' : b[0] < a[0] ? 'left' : b[1] > a[1] ? 'down' : 'up'; }
    console.log('GEO', JSON.stringify({ level: levelNo, pair, rule: geo.rule && JSON.stringify(geo.rule).length, src: geo.src.length, dst, exitOk, crossing: crossingCells, boots, lines: Object.keys(lines).length }));
    if (arg('only')) { const keep = new Set(arg('only').split(',')); for (const k of Object.keys(lines)) if (!keep.has(k)) delete lines[k]; }
    let n = 0; const tally = { tried: 0, clean: 0 }; const fc = {};
    for (const [name, L] of Object.entries(lines)) {
        if (arg('max') && n >= +arg('max')) break; n++;
        try {
            const { tape, row } = author({ name, ...L });
            tally.tried++;
            if (/CLEAN/.test(row.verdict)) tally.clean++;
            const k = row.firstContact ? `${row.firstContact.src.split(':')[0]}` : row.verdict; fc[k] = (fc[k] ?? 0) + 1;
            if (out && (/CLEAN/.test(row.verdict) || arg('write') === 'all')) {
                writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(tape));
                writeFileSync(join(out, `${name}.meta.json`), JSON.stringify({ level: levelNo, pair, hold, dst: L.dst.map((c) => c.split(',').map(Number)), exitOk: L.exitOk, model: row }));
            }
            console.log('SRCH', JSON.stringify(row));
        } catch (e) { tally.tried++; console.log('SRCH', JSON.stringify({ line: name, error: String(e.message).slice(0, 300) })); fc.error = (fc.error ?? 0) + 1; }
    }
    console.log('TALLY', JSON.stringify({ level: levelNo, pair, hold, ...tally, byOutcome: fc }));
}
