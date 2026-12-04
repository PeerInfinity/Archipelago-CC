#!/usr/bin/env node
// rules-wand-lavarunner-witness: MODEL search (WAND_CHASER_HIT=1 hook, see wand-hit-hooks.mjs) over L74 r2c2 -> L75 lines
// for Wand-only holdings (no Shield ×1, no suit): the earlier slice's moving-lure skeleton for the Bulb (pull at P on the
// corridor's east edge, release, retreat to a cell T of r2c2, wait, walk the BFS exit) with an AUTO-WAND interrupt on the
// LavaRunner: whenever it is lined up on an axis (|perp| <= PERP), between DMIN and DMAX px ahead, its i-frames are at or
// below HT, and no shot is in flight, the skeleton pauses: primary, stand 4 ticks, face it 2 ticks (the shot leaves at +7
// facing it, `Player.as:994-1001,1056-1059`). Model-clean lines are written as tapes and then played on the GAME.
//
//   WAND_CHASER_HIT=1 node --import ./tools/wand-hit-register.mjs tools/lure.mjs --out=<dir> [--hold=wand-noshield]
//        [--boot=64,64] [--max=N] [--fam=a|k|all] [--write=clean|all]
//
// A contact = a new player hit (any source, lava included), a non-zero drown timer, or a wand KILL of a chaser within 7 px
// of the player (the kill's Explosion, radius int(12*0.65) = 7, `Explosion.as:40,56-60`; not modelled by the hook).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
if (process.env.WAND_CHASER_HIT !== '1') throw new Error('run under WAND_CHASER_HIT=1 with --import ./tools/wand-hit-register.mjs');
const { createRunForStaging } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const { stagingFor } = await import('./wl.mjs');
const SOURCE = l25Sets(R).deliveredSource;

// L74 geometry (the earlier slice's, from Dungeon7/3.oel): walkable Igneous cells near the passage; CHOKE = cut vertices.
const OPEN = ['2,2', '3,2', '1,3', '2,3', '3,3', '4,3', '1,4', '2,4', '3,4', '4,4', '5,4', '3,5', '4,5', '4,6', '4,7', '3,7', '2,7', '1,7', '1,8', '1,9'];
const CHOKE = new Set(['4,5', '4,6', '4,7', '3,7', '2,7', '1,7', '1,8']);
const LURE_CELLS = OPEN.filter((c) => !CHOKE.has(c) && c !== '1,9');
const C = (c) => c.split(',').map((v) => +v * 16 + 8);
function bfs(from, to, blocked = new Set()) {
    const ok = new Set(OPEN.filter((c) => !blocked.has(c)));
    const prev = new Map([[from, null]]); const q = [from];
    while (q.length) {
        const c = q.shift(); if (c === to) break;
        const [x, y] = c.split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${x + dx},${y + dy}`; if (ok.has(n) && !prev.has(n)) { prev.set(n, c); q.push(n); } }
    }
    if (!prev.has(to)) return null;
    const p = []; for (let c = to; c; c = prev.get(c)) p.unshift(c);
    return p;
}

export function author(L) {
    const staging = stagingFor(L);
    const slots = inventorySlotsFor(staging.seam.items);
    const equips = [{ t: 0, slot: slots.indexOf(INVENTORY_ITEM_IDS.wand) }];
    globalThis.__wandChaserHits = [];
    const run = createRunForStaging(staging, SOURCE);
    run.equipNow(equips[0].slot);
    const keys = []; const trail = [];
    let contacts = 0; let firstContact = null; let lastHits = 0; let shooting = 0; let face = null; let shots = 0; let lastKillSeen = 0; let lastPress = -99;
    const W = L.wand ?? {};
    const chasers = () => (run.entities('chasers') ?? []);
    // the watched LavaRunner: L.lrId's, or (default) the live one nearest the player
    const lr = () => { const ls = chasers().filter((c) => c.tag === 'lavarunner' && (!L.lrId || c.id?.includes(L.lrId)) && !c.destroy && !c.dying && (c.hits ?? 0) < 2);
        return ls.sort((a, b) => Math.hypot(a.x - run.state.x, a.y - run.state.y) - Math.hypot(b.x - run.state.x, b.y - run.state.y))[0]; };
    const bulb = () => chasers().find((b) => b.tag === 'bulb' && !b.destroy && !b.dying);
    const startLevel = run.level;
    const shotWanted = () => {
        if (!W.on || shooting || keys.length - lastPress < 9) return null;
        const c = lr(); if (!c) return null;
        if ((c.hitsTimer ?? 0) > (W.ht ?? 9)) return null;
        const dx = c.x - run.state.x; const dy = c.y - run.state.y;
        const [along, perp, dir] = Math.abs(dx) >= Math.abs(dy) ? [Math.abs(dx), Math.abs(dy), dx > 0 ? 'right' : 'left'] : [Math.abs(dy), Math.abs(dx), dy > 0 ? 'down' : 'up'];
        if (perp > (W.perp ?? 5) || along < (W.dmin ?? 18) || along > (W.dmax ?? 60)) return null;
        return dir;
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
        const c = lr(); const b = bulb();
        trail.push(`${keys.length - 1} L${run.level} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${c ? `LR(${c.x.toFixed(1)},${c.y.toFixed(1)} h${c.hits} ht${c.hitsTimer})` : 'LR-'} ${b ? `B(${b.x.toFixed(1)},${b.y.toFixed(1)} h${b.hits})` : 'B-'} ${k.join('+')}${newHit ? ' HIT:' + run.playerHits.at(-1).source : ''}${drown ? ' DROWN' : ''}${boom ? ' BOOM' : ''}`);
    };
    // every skeleton tick goes through here: an auto-wand shot pre-empts it (7 ticks)
    const tick = (k) => {
        const d = shotWanted();
        if (d) {
            shots++; shooting = 1;
            raw(['primary']); for (let i = 0; i < 4; i++) raw([]); raw([d]); raw([d]);
            shooting = 0;
            if (run.level !== startLevel) return;
        }
        raw(k);
    };
    const drive = ([tx, ty], tol = 0.75, max = 400) => {
        for (let i = 0; i < max; i++) {
            if (run.level !== startLevel) return true;
            const dx = tx - run.state.x; const dy = ty - run.state.y;
            if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return true;
            const k = [];
            if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left');
            if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
            tick(k);
        }
        return false;
    };
    const cond = (c) => {
        const b = bulb(); let m;
        if (c === 'level75') return run.level === 75;
        let mm; if ((mm = /^at:([\d.]+),([\d.]+)$/.exec(c))) return Math.hypot(run.state.x - +mm[1], run.state.y - +mm[2]) <= 3;
        if (!b) return c.startsWith('bulb');
        if ((m = /^bulbNear:(\d+)$/.exec(c))) return Math.hypot(b.x - run.state.x, b.y - run.state.y) <= +m[1];
        if ((m = /^bulb([XY])([<>])(-?[\d.]+)$/.exec(c))) { const v = m[1] === 'X' ? b.x : b.y; return m[2] === '<' ? v < +m[3] : v > +m[3]; }
        throw new Error(`cond ${c}`);
    };
    let ok = true;
    for (const s of L.steps) {
        if (run.level !== startLevel || contacts) break;
        if (s.path) { for (const p of s.path) { ok = drive(p, s.tol, s.max) && ok; if (contacts) break; } }
        else if (s.until) { let i = 0; for (; i < (s.max ?? 600) && !cond(s.until) && !contacts && run.level === startLevel; i++) tick(s.keys ?? []); if (!cond(s.until)) ok = false; }
        // {flee: n, dirs: 4|8, avoidChoke}: each tick step in the direction (4 or 8 way) that keeps the player inside OPEN
        // (its 4 corners' cells, 3 px ahead) and maximises the distance to the live LR (+ the Bulb, weight `bulbW`).
        else if (s.flee) {
            const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].slice(0, s.dirs ?? 8);
            const okCells = new Set((L.open ?? OPEN).filter((c) => !(s.avoidChoke && CHOKE.has(c))));
            const inOpen = (x, y) => [[-3, -3], [3, -3], [-3, 3], [3, 3]].every(([a, b]) => okCells.has(`${Math.floor((x + a) / 16)},${Math.floor((y + b) / 16)}`));
            for (let i = 0; i < s.flee && !contacts && run.level === startLevel; i++) {
                const c = lr(); if (!c && s.untilDead) break;
                const b = bulb();
                let best = null; let bestV = -1e9;
                for (const [dx, dy] of D8) {
                    const nx = run.state.x + dx * 3; const ny = run.state.y + dy * 3;
                    if (!inOpen(nx, ny)) continue;
                    let v = c ? Math.hypot(c.x - nx, c.y - ny) : 0;
                    if (b) v += (s.bulbW ?? 1) * Math.min(40, Math.hypot(b.x - nx, b.y - ny));
                    if (v > bestV) { bestV = v; best = [dx, dy]; }
                }
                const k = [];
                if (best) { if (best[0]) k.push(best[0] > 0 ? 'right' : 'left'); if (best[1]) k.push(best[1] > 0 ? 'down' : 'up'); }
                tick(k);
            }
        }
        // {shootBulb: {dmin, dmax, perp, max}}: stand until the Bulb is lined up (|perp| <= perp) between dmin and dmax px
        // on an axis and its i-frames are 0, then primary, stand 4, face it 2 (the shot leaves at +7).
        else if (s.shootBulb) {
            const q = s.shootBulb; let fired = false;
            for (let i = 0; i < (q.max ?? 200) && !contacts && !fired; i++) {
                const b = bulb();
                if (b && (b.hitsTimer ?? 0) <= 0 && keys.length - lastPress >= 9) {
                    const dx = b.x - run.state.x; const dy = b.y - run.state.y;
                    const [along, perp, dir] = Math.abs(dx) >= Math.abs(dy) ? [Math.abs(dx), Math.abs(dy), dx > 0 ? 'right' : 'left'] : [Math.abs(dy), Math.abs(dx), dy > 0 ? 'down' : 'up'];
                    if (perp <= (q.perp ?? 5) && along >= (q.dmin ?? 18) && along <= (q.dmax ?? 40)) { raw(['primary']); for (let j = 0; j < 4; j++) raw([]); raw([dir]); raw([dir]); fired = true; break; }
                }
                tick(q.keys ?? []);
            }
            if (!fired) ok = false;
        }
        else if (s.wait) { for (let i = 0; i < s.wait && !contacts; i++) tick([]); }
        else if (s.keys) { for (let i = 0; i < (s.n ?? 1) && !contacts; i++) tick(s.keys); }
        else throw new Error(`step ${JSON.stringify(s)}`);
    }
    for (let i = 0; i < (L.tail ?? 0); i++) raw([]);
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    const c = lr();
    return { tape, trail, row: { line: L.name, ticks: keys.length, verdict: L.goalAt ? (contacts === 0 && Math.hypot(run.state.x - L.goalAt[0], run.state.y - L.goalAt[1]) <= 6 && run.level === startLevel ? 'MODEL-CLEAN' : 'MODEL-NO') : L.killOnly ? (contacts === 0 && globalThis.__wandChaserHits.some((h) => h.killed) ? 'MODEL-KILL-CLEAN' : 'MODEL-NO') : run.level === 75 && contacts === 0 ? 'MODEL-CLEAN' : (contacts ? 'MODEL-NO (contact)' : 'MODEL-NO (not at L75)'),
        end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) }, contacts, firstContact, shots,
        wandHits: globalThis.__wandChaserHits.map((h) => `t${h.t}:${h.landed ? (h.killed ? 'KILL' : 'hit') : 'spent'}@${h.hits}`).join(' '),
        lrEnd: c ? { x: +c.x.toFixed(1), y: +c.y.toFixed(1), hits: c.hits } : 'dead', stepsOk: ok } };
}

export { bfs, OPEN };
if (process.argv[1] && process.argv[1].endsWith('lure.mjs')) {
    const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
    const hold = arg('hold') ?? 'wand-noshield';
    const bootXY = (arg('boot') ?? '64,64').split(',').map(Number);
    const fams = (arg('fam') ?? 'all').split(',');
    const lines = {};
    const WANDS = [];
    for (const ht of [6, 9, 12]) for (const dmin of [10, 18]) for (const dmax of [40, 64]) for (const perp of [4, 7]) WANDS.push({ on: true, ht, dmin, dmax, perp, tag: `w${ht}.${dmin}.${dmax}.${perp}` });
    // the opening: shot 1 west at once (the LR is due west of the boot), standing until it leaves
    const OPEN_SHOT = [{ keys: ['left'], n: 1 }, { keys: ['primary'], n: 1 }, { wait: 7 }];
    const PULLS = [];
    for (const py of [88, 96, 100, 104]) for (const rel of ['bulbX>69', 'bulbX>70.5', 'bulbY<116', 'bulbY<112'])
        PULLS.push({ tag: `p${py}${rel.replace(/[^0-9XY<>.]/g, '')}`, steps: [{ path: [[72, 88], [77, 88], [77, py]] }, { until: rel, max: 250 }] });
    const exitSteps = (fromCell) => { const p = bfs(fromCell, '1,9'); return p && [{ path: p.slice(1).map(C) }, { until: 'level75', keys: ['down'], max: 200 }]; };
    if (fams.includes('a') || fams.includes('all')) {
        for (const w of WANDS) for (const P of PULLS) for (const T of LURE_CELLS) for (const Wt of [0, 40]) for (const near of [0, 30]) {
            if (Wt && near) continue;
            const back = bfs('4,6', T); const ex = exitSteps(T); if (!back || !ex) continue;
            const wait = near ? [{ until: `bulbNear:${near}`, max: 300 }] : (Wt ? [{ wait: Wt }] : []);
            lines[`a.${hold}.${w.tag}.${P.tag}.T${T.replace(',', '')}.W${Wt}.n${near}`] = { hold, boot: { level: 74, x: bootXY[0], y: bootXY[1] }, wand: w,
                steps: [...OPEN_SHOT, ...P.steps, { path: back.slice(1).map(C) }, ...wait, ...ex] };
        }
    }
    if (fams.includes('k') || fams.includes('all')) {
        // (k) KILL FIRST: stand/kite inside r2c2 on a loop of cells until the LR is dead (auto-wand), then the lure (a)
        // with the best simple pull, then the exit. Kite loops: back-and-forth between two cells.
        const KITES = [['4,4', '4,3'], ['4,4', '5,4'], ['3,3', '4,4'], ['2,2', '4,4'], ['1,3', '4,3'], ['2,3', '4,4'], ['3,2', '4,4'], ['4,3', '1,4']];
        for (const w of WANDS) for (const [a, b] of KITES) for (const P of PULLS.filter((p, i) => i % 4 === 1)) for (const T of ['2,2', '1,3', '3,3', '2,4']) {
            const kite = []; for (let r = 0; r < 4; r++) kite.push({ path: [C(a), C(b)] });
            const back = bfs('4,6', T); const ex = exitSteps(T); if (!back || !ex) continue;
            lines[`k.${hold}.${w.tag}.K${a.replace(',', '')}-${b.replace(',', '')}.${P.tag}.T${T.replace(',', '')}`] = { hold, boot: { level: 74, x: bootXY[0], y: bootXY[1] }, wand: w,
                steps: [...OPEN_SHOT, ...kite, ...P.steps, { path: back.slice(1).map(C) }, { wait: 40 }, ...ex] };
        }
    }
    if (fams.includes('f')) {
        // (f) KILL SEARCH: flee greedily inside r2c2 (4 or 8 way, choke cells allowed or not, Bulb weight) with the auto-wand,
        // until the LR is dead or 400 ticks; success = LR dead with 0 contacts (the exit is not asked here).
        for (const w of WANDS) for (const dirs of [4, 8]) for (const avoidChoke of [false, true]) for (const bulbW of [0, 0.5, 1]) for (const open of [true, false]) {
            lines[`f.${hold}.${w.tag}.d${dirs}.c${+avoidChoke}.b${bulbW}.o${+open}`] = { hold, boot: { level: 74, x: bootXY[0], y: bootXY[1] }, wand: w, killOnly: true,
                steps: [...(open ? OPEN_SHOT : []), { flee: 400, dirs, avoidChoke, bulbW, untilDead: true }] };
        }
    }
    if (fams.includes('p')) {
        // (p) PASS THE BULB IN ITS I-FRAMES: opening shot on the LR, walk down column 4 to y0, shoot the Bulb when lined up,
        // then walk past it (column 4 down, row 7 west, (1,8), the door) while its hitsTimer runs; the LR is left to the
        // wall corner of (3,6) (the pocket).
        for (const open of [true, false]) for (const w of [{ on: false, tag: 'w0' }, ...WANDS.filter((x, i) => i % 6 === 0)]) for (const y0 of [80, 88, 96, 100, 104]) for (const dmin of [10, 14, 18, 22]) for (const dmax of [26, 34, 44]) for (const hug of [66, 72, 78]) {
            lines[`p.${hold}.${open ? '' : 'noopen.'}${w.tag}.y${y0}.b${dmin}-${dmax}.x${hug}`] = { hold, boot: { level: 74, x: bootXY[0], y: bootXY[1] }, wand: w,
                steps: [...(open ? OPEN_SHOT : []), { path: [[72, y0]] }, { shootBulb: { dmin, dmax, perp: 5, max: 150 } }, { path: [[hug, 122], [24, 122], [24, 140]] }, { until: 'level75', keys: ['down'], max: 200 }] };
        }
    }
    if (fams.includes('i')) {
        // (i) L74 INBOUND, the no-suit crumble chain r8c18 -> r2c11 -> r1c7 -> r2c2 (the step-195 boot's own landing,
        // (288,128) + 8), to the Darkshield tile (3,2): wait W at the landing, then walk the waypoints (pixel centres, with a
        // per-line lateral offset `off` on the long runs), auto-wand on the nearest live LavaRunner (or off).
        const VIA = [
            [[296, 120], [232, 120], [232, 88], [216, 56], [168, 56], [152, 40], [88, 40], [72, 56], [56, 40]],
            [[296, 120], [232, 120], [216, 88], [216, 56], [168, 56], [152, 40], [88, 40], [72, 56], [56, 40]],
            [[296, 120], [232, 120], [232, 104], [200, 88], [200, 56], [152, 56], [136, 40], [88, 40], [72, 56], [56, 40]],
            [[296, 120], [232, 120], [232, 72], [216, 56], [184, 56], [152, 40], [120, 24], [88, 40], [72, 56], [56, 40]],
        ];
        for (const w of [{ on: false, tag: 'w0' }, ...WANDS]) for (const [vi, via] of VIA.entries()) for (const W of [0, 20, 60, 120]) {
            lines[`i.${hold}.${w.tag}.v${vi}.W${W}`] = { hold, boot: { level: 74, x: 288, y: 128 }, wand: w, goalAt: [56, 40],
                steps: [{ wait: W }, { path: via }] };
        }
    }
    if (fams.includes('r')) {
        // (r) THE ROUTE'S ROW INTO r2c2: a staged boot on r1c7's crumble chain (tile (8,1)), walk the crumbles west into
        // r2c2, touch the Darkshield (48,32) on (3,2), then the (p) exit: down column 4, wand the Bulb, pass it in its
        // i-frames, row 7 west, the L75 door. Auto-wand on the r2c2 LavaRunner on or off; a wait at the boot.
        const IN = [[[136, 24], [120, 40], [88, 40], [72, 56], [56, 40], [52, 36]], [[136, 24], [120, 40], [88, 56], [72, 56], [56, 40], [52, 36]], [[136, 24], [104, 40], [88, 40], [72, 52], [56, 44], [52, 38]]];
        for (const w of [{ on: false, tag: 'w0' }, ...WANDS.filter((x, i) => i % 3 === 0)]) for (const [ii, via] of IN.entries()) for (const W of [1, 30]) for (const y0 of [96, 100, 104]) for (const hug of [66, 72]) {
            lines[`r.${hold}.${w.tag}.i${ii}.W${W}.y${y0}.x${hug}`] = { hold, boot: { level: 74, x: 128, y: 16 }, wand: w,
                steps: [{ wait: W }, { path: via }, { path: [[72, 56], [72, 72], [72, y0]] }, { shootBulb: { dmin: 10, dmax: 34, perp: 5, max: 150 } }, { path: [[hug, 122], [24, 122], [24, 140]] }, { until: 'level75', keys: ['down'], max: 200 }] };
        }
    }
    let n = 0; const tally = { tried: 0, clean: 0 }; const fc = {};
    for (const [name, L] of Object.entries(lines)) {
        if (arg('max') && n >= +arg('max')) break; n++;
        try {
            const { tape, row } = author({ name, ...L });
            tally.tried++;
            if (/CLEAN/.test(row.verdict)) tally.clean++;
            const k = row.firstContact ? `${row.firstContact.src}` : row.verdict; fc[k] = (fc[k] ?? 0) + 1;
            if (out && (/CLEAN/.test(row.verdict) || arg('write') === 'all')) writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(tape));
            console.log('SRCH', JSON.stringify(row));
        } catch (e) { tally.tried++; console.log('SRCH', JSON.stringify({ line: name, error: String(e.message).slice(0, 300) })); fc.error = (fc.error ?? 0) + 1; }
    }
    console.log('TALLY', JSON.stringify({ ...tally, byOutcome: fc }));
}
