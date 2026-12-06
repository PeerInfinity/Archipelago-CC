#!/usr/bin/env node
// rules-k-followup-witness Q1: KILL-FIRST lines for Sword x1 (or any press arm) on a Rule-K row. Generic (no level literal):
// the row geometry, arrivals and lane are armline.mjs's; the chasers are the model's (`createRunForStaging`, the production
// chaser port); the model lands a sword press on a chaser natively (`chaserPressHits`).
//
// The sword (source: vendor/seedling `Player.as:899-952`): the slash is tested every tick while it plays; it hits a body in
// the slash rect (16 ahead x 32 wide) whose box is within `slashingSprite.width` (16) of the player's point, with a clear
// line; damage 1 (`swordDamage`), knockback force 5. A LavaRunner has `hitsMax 2` (`LavaRunner.as:41`), so it dies on the
// 2nd landed hit, and a hit lands only when its `hitsTimer <= 0` (`Enemy.as:146`, `hitsTimerMax 30`): every landed hit
// makes it harmless for 30 ticks (`Enemy.hitPlayer` gates on `hitsTimer <= 0`, `Enemy.as:211-221`).
//
// A line = phase DUEL (from the boot, or after walking k lane cells): every tick, the nearest live body B:
//   - STRIKE when B is in the slash window (along -4..A px on the facing axis, |perp| <= P) and B.hitsTimer <= H, the
//     press cooldown spent: [dir, primary] (dir = B's dominant axis; the key turns `direction` in the same tick);
//   - else, B harmless (hitsTimer > 0) and closer than BK px: BACK OFF (step away from B on its dominant axis, onto a cell
//     the holder may enter) — so that when its i-frames end it is approaching, not sitting on the player;
//   - else ALIGN (option): step on the minor axis toward B so it comes in on an axis; else stand.
//   The duel ends when every chaser that came within R px is dead, or after CAP ticks; then phase WALK: the lane from the
//   player's tile to the destination, the same strike rule active.
// Verdict MODEL-CLEAN = the destination reached with 0 contacts (a player hit, a drown tick).
//
//   node tools/swordduel.mjs --level=74 --pair=r2c11-r8c18 --hold=sword1 [--suit=1] [--pullstop=1] --out=<dir> [--write=clean|all]
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rowGeometry, walkable, bfs, HOLD } from './armline.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { tileTypesOf } = await import(join(R, 'scripts/procgen/seedlingHolderParking.js'));
const LAVA = 17; const CRUMBLE = 31;   // a crumble tile (Igneous-to-Lava) decays under a standing player: walk it, never stand on it
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const T = 16;
const UNIT = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
const OPP = { right: 'left', left: 'right', up: 'down', down: 'up' };
const DIRN = { 0: 'right', 1: 'up', 2: 'left', 3: 'down' };

export function author(L) {
    const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[L.hold]); if (L.suit) items.hasDarkSuit = true;
    const staging = { ...BASE, boot: L.boot, seam: { ...BASE.seam, items } };
    const slots = inventorySlotsFor(items);
    const id = L.hold === 'ghostspear' ? INVENTORY_ITEM_IDS.spear : INVENTORY_ITEM_IDS.sword;
    const equips = [{ t: 0, slot: slots.indexOf(id) }];
    const run = createRunForStaging(staging, SOURCE);
    run.equipNow(equips[0].slot);
    const ok = new Set(L.okCells); const firm = new Set(L.firmCells ?? L.okCells);
    const keys = []; const trail = [];
    let contacts = 0; let firstContact = null; let lastHits = 0; let lastPress = -99; let presses = 0;
    const startLevel = run.level; const dstSet = new Set(L.dst);
    const live = () => (run.entities('chasers') ?? []).filter((c) => !c.destroy && !c.dying);
    const inDst = () => (run.level === startLevel && dstSet.has(`${Math.floor(run.state.x / T)},${Math.floor(run.state.y / T)}`)) || (L.exitOk && run.level !== startLevel);
    const raw = (k) => {
        if (k.includes('primary')) { lastPress = keys.length; presses++; }
        keys.push(new Set(k)); run.advance(new Set(k));
        const drown = run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning);
        const newHit = run.playerHits.length > lastHits; lastHits = run.playerHits.length;
        if (newHit || drown) { contacts++; if (!firstContact) firstContact = { t: keys.length - 1, src: newHit ? `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}` : 'drown', at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
        if (L.trace) trail.push(`${keys.length - 1} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) d${run.state.direction} ${live().filter((c) => Math.hypot(c.x - run.state.x, c.y - run.state.y) < 100).map((c) => `${c.tag}(${c.x.toFixed(0)},${c.y.toFixed(0)} h${c.hits ?? 0} ht${c.hitsTimer ?? 0})`).join(' ')} ${k.join('+')}${newHit ? ' HIT' : ''}`);
    };
    // a back-off / align step only onto FIRM cells (no crumble), the player's box (+/-6) included
    const cellOk = (d, n = 8) => { const [ux, uy] = UNIT[d]; const x = run.state.x + ux * n; const y = run.state.y + uy * n;
        return [[0, 0], [-6, -6], [6, -6], [-6, 6], [6, 6]].every(([ox, oy]) => firm.has(`${Math.floor((x + ox) / T)},${Math.floor((y + oy) / T)}`)); };
    const nearest = () => live().map((c) => ({ c, d: Math.hypot(c.x - run.state.x, c.y - run.state.y) })).sort((a, b) => a.d - b.d)[0] ?? null;
    const geom = (c) => { const dx = c.x - run.state.x; const dy = c.y - run.state.y; return Math.abs(dx) >= Math.abs(dy) ? { along: Math.abs(dx), perp: Math.abs(dy), dir: dx > 0 ? 'right' : 'left', minor: Math.abs(dy) > 2 ? (dy > 0 ? 'down' : 'up') : null } : { along: Math.abs(dy), perp: Math.abs(dx), dir: dy > 0 ? 'down' : 'up', minor: Math.abs(dx) > 2 ? (dx > 0 ? 'right' : 'left') : null }; };
    const D = L.duel;
    // one tick of the duel rule; returns true when it consumed the tick
    const fight = (walking) => {
        const n = nearest(); if (!n || n.d > D.R) return false;
        const g = geom(n.c); const ht = n.c.hitsTimer ?? 0;
        if (g.along >= -4 && g.along <= D.A && g.perp <= D.P && ht <= D.H && keys.length - lastPress >= D.cd) {
            raw(DIRN[run.state.direction] === g.dir ? ['primary'] : [g.dir, 'primary']); return true;
        }
        if (ht > 0 && n.d < D.BK) {
            // BACK OFF: the step (4 axes + 4 diagonals) that ends farthest from B, the box on walkable cells (firm preferred)
            const cands = [['up'], ['down'], ['left'], ['right'], ['up', 'left'], ['up', 'right'], ['down', 'left'], ['down', 'right']];
            const boxOn = (set, x, y) => [[0, 0], [-6, -6], [6, -6], [-6, 6], [6, 6]].every(([ox, oy]) => set.has(`${Math.floor((x + ox) / T)},${Math.floor((y + oy) / T)}`));
            let best = null;
            for (const k of cands) {
                const x = run.state.x + k.reduce((a, d) => a + UNIT[d][0], 0) * 4; const y = run.state.y + k.reduce((a, d) => a + UNIT[d][1], 0) * 4;
                if (!boxOn(ok, x, y)) continue;
                const score = Math.hypot(n.c.x - x, n.c.y - y) + (boxOn(firm, x, y) ? 2 : 0);
                if (!best || score > best.score) best = { k, score };
            }
            if (best && best.score > n.d + 1) { raw(best.k); return true; }
        }
        if (walking) return false;
        if (D.al && g.minor && ht <= 0 && cellOk(g.minor)) { raw([g.minor]); return true; }
        raw([]); return true;
    };
    const engaged = new Set();
    let stuck = null;
    // phase 0: wait / walk to the duel cell
    for (let i = 0; i < (L.wait ?? 0) && !contacts; i++) raw([]);
    const drive = ([tx, ty], tol = 0.75) => {
        for (let i = 0; i < 300; i++) {
            if (contacts || inDst()) return true;
            const dx = tx - run.state.x; const dy = ty - run.state.y;
            if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return true;
            if (fight(true)) continue;
            const k = []; if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left'); if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
            raw(k);
        }
        return false;
    };
    const C = (c) => c.split(',').map((v) => +v * T + T / 2);
    for (const c of L.pre ?? []) { if (!drive(C(c))) { stuck = `pre ${c}`; break; } if (contacts) break; }
    // phase DUEL
    let duelTicks = 0;
    if (!stuck) for (; duelTicks < D.CAP && !contacts && !inDst(); duelTicks++) {
        for (const x of live()) if (Math.hypot(x.x - run.state.x, x.y - run.state.y) <= D.R) engaged.add(x.id);
        if (engaged.size && [...engaged].every((id) => !live().some((x) => x.id === id))) break;   // every engaged body dead
        if (!fight(false)) raw([]);
    }
    // phase WALK
    if (!stuck && !contacts && !inDst()) {
        const at = `${Math.floor(run.state.x / T)},${Math.floor(run.state.y / T)}`;
        const path = bfs(ok, at, L.dst);
        if (!path) stuck = 'no lane';
        else for (const c of path.slice(1)) { if (!drive(C(c))) { stuck = `walk ${c}`; break; } if (contacts || inDst()) break; }
        if (!contacts && !inDst() && L.exitOk) for (let i = 0; i < 60 && !contacts && !inDst(); i++) raw([L.exitDir]);
    }
    if (!contacts && inDst()) for (let i = 0; i < 4 && run.level === startLevel; i++) raw([]);
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    const clean = contacts === 0 && inDst();
    const kills = (run.chaserPressHits ?? []).filter((h) => h.landed);
    return { tape, trail, row: { line: L.name, ticks: keys.length, verdict: clean ? 'MODEL-CLEAN' : contacts ? 'MODEL-NO (contact)' : stuck ? `MODEL-NO (stuck ${stuck})` : 'MODEL-NO (not at dst)',
        end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) }, contacts, firstContact, presses, duelTicks,
        pressHits: kills.map((h) => `t${h.t}:${String(h.id)}:${h.killed ? 'KILL' : 'hit'}`).join(' ') } };
}

if (process.argv[1]?.endsWith('swordduel.mjs')) {
    const levelNo = +arg('level'); const pair = arg('pair'); const hold = arg('hold') ?? 'sword1'; const suit = arg('suit') === '1';
    const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
    const geo = rowGeometry(levelNo, pair);
    const flags = { ...HOLD[hold], ...(suit ? { hasDarkSuit: true } : {}) };
    const ok = walkable(geo, { ...flags, hasWand: true, hasSword: true, hasSpear: true, hasShield: true });
    const key = ([x, y]) => `${x},${y}`;
    const tt = tileTypesOf(geo.level, geo.grid.width);
    const firm = [...ok].filter((c) => { const [x, y] = c.split(',').map(Number); const t = tt.get(y * geo.grid.width + x); return t !== CRUMBLE && (suit || t !== LAVA); });
    // --pullstop=1: the destination is the first LavaTrap's always-pull tiles the lane meets (armline.mjs's leg A)
    const pullTiles = arg('pullstop') === '1' ? P.playthroughLavaTrapPulls(geo.level).filter((t) => !geo.src.some(([x, y]) => x === t.tile[0] && y === t.tile[1])).flatMap((t) => [t.tile, ...t.always]) : [];
    const dst = [...new Set([...geo.dst.map(key), ...pullTiles.map(key)])];
    const exitOk = !pullTiles.length && geo.dst.length > 0 && geo.dst.length <= 3 && geo.doors.some(([x, y]) => dst.includes(`${x},${y}`));
    const srcOk = geo.src.map(key).filter((c) => ok.has(c));
    const byWhy = new Map(); for (const e of geo.entries) { const k = e.why.replace(/^(from \S+).*/, '$1'); if (!byWhy.has(k)) byWhy.set(k, e); }
    for (const k of [...byWhy.keys()]) if (k === `from ${pair.split('-')[1]}`) byWhy.delete(k);
    const stand = (c) => (srcOk.includes(c) ? c : [...srcOk].sort((p, q) => { const [x, y] = c.split(',').map(Number); const d = (z) => { const [u, v] = z.split(',').map(Number); return Math.abs(u - x) + Math.abs(v - y); }; return d(p) - d(q); })[0]);
    const boots = arg('boots') ? arg('boots').split(';') : [...new Set([...byWhy.values()].map((e) => stand(e.c)))].filter(Boolean);
    console.log('GEO', JSON.stringify({ level: levelNo, pair, boots, dst, exitOk, src: geo.src.length }));
    const lines = {};
    const Hs = (arg('H') ?? '0,1,2,3').split(',').map(Number);
    for (const b of boots) {
        const [bx, by] = b.split(',').map(Number);
        const lane = bfs(ok, b, dst) ?? [];
        // the duel cells: the boot, and each of the first lane cells (fight there), from the source side
        // ... only cells a player can stand on (firm), plus the boot itself
        const firmSet = new Set(firm);
        const duelAt = [[], ...lane.slice(1, Math.min(lane.length, 9)).map((_, i) => lane.slice(1, i + 2)).filter((p) => firmSet.has(p.at(-1)))];
        const lastDir = (() => { const [a, c] = [lane.at(-2) ?? lane.at(-1), lane.at(-1)].map((z) => z.split(',').map(Number)); return c[0] > a[0] ? 'right' : c[0] < a[0] ? 'left' : c[1] > a[1] ? 'down' : 'up'; })();
        for (const pre of duelAt) for (const W of [0, 30, 60]) for (const A of [14, 20]) for (const Pp of [10, 16]) for (const H of Hs) for (const BK of [0, 20, 32]) for (const al of [false, true]) {
            const name = `L${levelNo}.${pair}.${hold}${suit ? '+suit' : ''}.kf.B${bx}-${by}.c${pre.length}.W${W}.A${A}.P${Pp}.H${H}.BK${BK}${al ? '.al' : ''}`;
            lines[name] = { hold, suit, boot: { level: levelNo, x: bx * T, y: by * T }, dst, exitOk, exitDir: lastDir, okCells: [...ok], firmCells: firm, wait: W, pre,
                duel: { R: 80, A, P: Pp, H, BK, al, cd: 14, CAP: 360 } };
        }
    }
    if (arg('only')) { const keep = new Set(arg('only').split(',')); for (const k of Object.keys(lines)) if (!keep.has(k)) delete lines[k]; }
    console.log('LINES', Object.keys(lines).length);
    const tally = { tried: 0, clean: 0 }; const fc = {};
    for (const [name, L] of Object.entries(lines)) {
        try {
            const { tape, row, trail } = author({ name, ...L, trace: !!arg('trace') });
            tally.tried++; if (/CLEAN/.test(row.verdict)) tally.clean++;
            const k = row.firstContact ? row.firstContact.src.split(':')[0] : row.verdict.slice(0, 24); fc[k] = (fc[k] ?? 0) + 1;
            if (out && (/CLEAN/.test(row.verdict) || arg('write') === 'all')) {
                writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(tape));
                writeFileSync(join(out, `${name}.meta.json`), JSON.stringify({ level: levelNo, pair, hold, suit, dst: L.dst.map((c) => c.split(',').map(Number)), exitOk: L.exitOk, model: row }));
            }
            console.log('SRCH', JSON.stringify(row));
            if (arg('trace')) console.log(trail.join('\n'));
        } catch (e) { tally.tried++; console.log('SRCH', JSON.stringify({ line: name, error: String(e.message).slice(0, 300) })); fc.error = (fc.error ?? 0) + 1; }
    }
    console.log('TALLY', JSON.stringify({ level: levelNo, pair, hold, ...tally, byOutcome: fc }));
}
