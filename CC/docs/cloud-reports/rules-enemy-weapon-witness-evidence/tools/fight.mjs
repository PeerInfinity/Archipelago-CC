#!/usr/bin/env node
// rules-l72-weapon-witness: fight.mjs = armline.mjs's lane + a GENERIC FIGHT POLICY (no level literal).
//
// armline's auto-arm swung only when a chaser was already lined up and adjacent. This policy fights like a player.
// Every number comes from the model's class data or the arm's reach table; nothing names a level, tile or body.
//   - THREAT = the nearest live chaser whose distance is within its class's chase leash (`ENEMY_CLASSES[tag].aggro.range`,
//     `Bob.as:21` runRange 80) plus a margin `E`.
//   - ENGAGE: face the threat on the major axis. If it is in the arm's reach (REACH, armline's table: sword rect 16 ahead
//     × 32 wide, `Player.as:899-951`; spear 32 × 5 ahead, `Player.as:954-991`; wand shot 3 tiles, `WandShot.as:23,66`)
//     and the arm's cadence allows, press the action. For the shield, step INTO the threat: `Player.shieldBump`
//     (`Player.as:1691-1709`) only bumps while the player moves.
//   - ALIGN: if the threat is off-axis, take one step on the minor axis toward its line. Only cells the holding may
//     enter are used (`walkable`, the grid's own gates; lava is gated on the suit).
//   - RETREAT (R=1): while the threat closes inside `retreatD` and is not yet in reach, step AWAY on the major axis,
//     onto a cell the holding may enter. Otherwise stand.
//   - CONTINUE: once the threat is dead, dying, or beyond its leash + E, walk the lane on. A threat whose i-frames
//     (`hitsTimer` > 0: `Enemy.hitPlayer` needs hitsTimer <= 0, `Enemy.as:213`) exceed `IT` ticks is ignored while the
//     route goes on (P=1, "pass while it reels").
//   - The fight is capped at `cap` ticks per line.
//
//   node --import ./tools/wand-hit-register.mjs tools/fight.mjs --level=72 --pair=r0c11-r6c17 --hold=sword1 --out=<dir>
//        [--suit=1] [--boots=x,y;...] [--write=clean|all] [--only=a,b] [--trace=name]
//
// MODEL verdict as armline: MODEL-CLEAN = in a destination tile with 0 contacts. The GAME judges (wl.mjs --play).
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rowGeometry, walkable, bfs, HOLD } from './armline.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const { ENEMY_CLASSES } = await M('combat.js');
const { WAND_WINDOW } = await M('wandVerb.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const ARM_OF = { wandonly: 'wand', sword1: 'sword', ghostspear: 'spear', shield2: 'shield' };
// reach (centre to centre, px): along = the axis the player faces, perp = the other. Cadence = the ticks between presses
// (armline's values: the slash/stab/wand animation lengths it measured).
const REACH = { sword: { dmin: 0, dmax: 22, perp: 14, cad: 14 }, spear: { dmin: 0, dmax: 38, perp: 8, cad: 12 },
    wand: { dmin: 8, dmax: 60, perp: 7, cad: 9 }, shield: { dmin: 0, dmax: 18, perp: 7, cad: 0 } };
const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const FACING = { right: 0, up: 1, left: 2, down: 3 };
const OPP = { left: 'right', right: 'left', up: 'down', down: 'up' };

export function author(L, geoOk) {
    const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[L.hold]); if (L.suit) items.hasDarkSuit = true;
    // rules-enemy-weapon-witness: Swim (canSwim) only where the row's rule asks it (--swim=1); the step-195 boot holds it
    items.canSwim = !!L.swim;
    const arm = ARM_OF[L.hold] ?? null;
    const staging = { ...BASE, boot: L.boot, seam: { ...BASE.seam, items } };
    const slots = inventorySlotsFor(items);
    const equipId = arm === 'wand' ? INVENTORY_ITEM_IDS.wand : arm === 'sword' ? INVENTORY_ITEM_IDS.sword : arm === 'spear' ? INVENTORY_ITEM_IDS.spear : null;
    const equips = equipId !== null ? [{ t: 0, slot: slots.indexOf(equipId) }] : [];
    globalThis.__wandChaserHits = [];
    const run = createRunForStaging(staging, SOURCE);
    if (equips.length) run.equipNow(equips[0].slot);
    const keys = []; const trail = []; const kills = []; const presses = []; const wandKills = []; globalThis.__wandKills = [];
    let turnN = 0; let wpAt = 0; let contacts = 0; let firstContact = null; let lastHits = 0; let lastPress = -99; let fightTicks = 0;
    const startLevel = run.level; const dstSet = new Set(L.dst);
    const F = L.fight; const RE = arm ? { ...REACH[arm], ...(F.dmax ? { dmax: F.dmax } : {}) } : null;
    const cell = (x, y) => `${Math.floor(x / 16)},${Math.floor(y / 16)}`;
    const live = () => (run.entities('chasers') ?? []).filter((c) => !c.destroy && !c.dying);
    const seenDead = new Set();
    const inDst = () => run.level === startLevel && dstSet.has(cell(run.state.x, run.state.y));
    // rules-enemy-weapon-witness: with a GATE body (--gate=<id>), a line is done only in the destination AND with that body dead,
    // or alive but beyond its class leash (it no longer chases)
    const gateOk = () => { if (!L.gate) return true; const g = (run.entities('chasers') ?? []).find((c) => c.id === L.gate);
        if (!g || g.destroy || g.dying) return true; return Math.hypot(g.x - run.state.x, g.y - run.state.y) > (ENEMY_CLASSES[g.tag]?.aggro?.range ?? 80); };
    const done = () => (inDst() && gateOk()) || (L.exitOk && run.level !== startLevel);
    const raw = (k) => {
        if (k.includes('primary')) { lastPress = keys.length; presses.push(keys.length); }
        keys.push(new Set(k)); run.advance(new Set(k));
        const drown = run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning);
        let newHit = run.playerHits.length > lastHits; lastHits = run.playerHits.length;
        // rules-enemy-weapon-witness: a wand kill's Explosion (WAND_KILL_EXPLOSION hook) hits the player inside int(0.65 r)
        for (const k of (globalThis.__wandKills ?? []).splice(0)) {
            const tag = String(k.id).split('@')[0]; const hb = ENEMY_CLASSES[tag]?.hitbox ?? { w: 12, h: 12 };
            const rad = Math.trunc(Math.max(hb.w, hb.h) * 0.65); const dd = Math.hypot(k.x - run.state.x, k.y - run.state.y);
            wandKills.push({ t: keys.length - 1, id: k.id, dist: +dd.toFixed(1), rad });
            if (dd <= rad && !firstContact) { contacts++; firstContact = { t: keys.length - 1, src: `explosion:${k.id}`, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
        }
        if (newHit || drown) { contacts++; if (!firstContact) firstContact = { t: keys.length - 1, src: newHit ? `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}` : 'drown', at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
        for (const c of run.entities('chasers') ?? []) if ((c.destroy || c.dying) && !seenDead.has(c.id)) { seenDead.add(c.id); kills.push({ t: keys.length - 1, id: c.id }); }
        if (L.trace) trail.push(`${keys.length - 1} L${run.level} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${live().filter((c) => Math.hypot(c.x - run.state.x, c.y - run.state.y) < 120).map((c) => `${c.tag}(${c.x.toFixed(0)},${c.y.toFixed(0)} h${c.hits ?? 0} ht${c.hitsTimer ?? 0})`).join(' ')} ${k.join('+')}${newHit ? ' HIT:' + run.playerHits.at(-1).source : ''}${drown ? ' DROWN' : ''}`);
    };
    // can the holder put its centre one step (`s` px) in direction d? (the cell it would stand in must be enterable)
    // the player's box after the step must lie in enterable cells (`Player.as:295,432` setHitbox(4,5,2,2): x-2..x+2, y-2..y+3),
    // so a retreat never brushes a door tile or lava
    const canStep = (d, s = 5) => { const [ux, uy] = DIRS[d]; const x = run.state.x + ux * s; const y = run.state.y + uy * s;
        return [[-2, -2], [2, -2], [-2, 3], [2, 3]].every(([ox, oy]) => geoOk.has(cell(x + ox, y + oy))); };
    const leash = (c) => (ENEMY_CLASSES[c.tag]?.aggro?.range ?? 80);
    const threat = () => {
        let best = null;
        for (const c of live()) {
            // rules-enemy-weapon-witness: with a gate body, fight that body only (others are the route's business: an
            // IceTrap the arm cannot hurt would otherwise hold the fight forever)
            if (L.gate && c.id !== L.gate) continue;
            const d = Math.hypot(c.x - run.state.x, c.y - run.state.y);
            if (d > leash(c) + F.E) continue;
            if (F.P && (c.hitsTimer ?? 0) > F.IT) continue;   // reeling: no contact damage while its i-frames run
            if (!best || d < best.d) best = { c, d };
        }
        return best;
    };
    // one fight tick; returns true when it consumed the tick
    const fightTick = () => {
        if (!arm || fightTicks >= F.cap) return false;
        const t = threat(); if (!t) return false;
        const { c } = t; fightTicks++;
        // the wand's shot leaves `WAND_WINDOW.fireTick` ticks after the press: aim at where the body will be then
        // (its current velocity carried forward); the melee arms aim at where it is
        const lead = arm === 'wand' ? (WAND_WINDOW.fireTick ?? 7) : 0;
        const dx = c.x + (c.vx ?? 0) * lead - run.state.x; const dy = c.y + (c.vy ?? 0) * lead - run.state.y;
        const horiz = Math.abs(dx) >= Math.abs(dy);
        const dir = horiz ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        const along = horiz ? Math.abs(dx) : Math.abs(dy); const perp = horiz ? Math.abs(dy) : Math.abs(dx);
        const minor = horiz ? (dy > 0 ? 'down' : 'up') : (dx > 0 ? 'right' : 'left');
        const inReach = perp <= RE.perp && along >= RE.dmin && along <= RE.dmax;
        const ready = keys.length - lastPress >= RE.cad;
        if (arm === 'shield') {
            if (inReach || along <= F.retreatD) { raw(canStep(dir) ? [dir] : []); return true; }
        } else if (arm === 'wand' && F.T) {
            // rules-enemy-weapon-witness: TIMER-AWARE wand (T=1). The shot leaves `lead` ticks after the press, so press only
            // when the body's i-frames (`hitsTimer`, Enemy.as:24,141-181) end by then; between landings keep the body beyond
            // `retreatD` (its punch / contact needs it close, and a reeling body is harmless: Enemy.as:211-221, Puncher.as
            // attackPlayer returns while hitsTimer > 0), then face it again.
            const ht = c.hitsTimer ?? 0;
            if (inReach && ready && ht <= lead) {
                if (run.state.direction !== FACING[dir] && turnN < 2) { if (!canStep(dir, 1.5)) { raw([]); return true; } turnN++; raw([dir]); return true; }
                turnN = 0; raw(['primary']); for (let i = 0; i < 4; i++) raw([]); raw([dir]); raw([dir]);
                return true;
            }
            if (along < F.retreatD && canStep(OPP[dir])) { raw([OPP[dir]]); return true; }
            if (perp > RE.perp && perp > 2 && canStep(minor)) { raw([minor]); return true; }
            // re-face while waiting (one step toward costs ground: only when it is still far)
            if (run.state.direction !== FACING[dir] && along > F.retreatD + 8 && canStep(dir, 1.5)) { raw([dir]); return true; }
            raw([]); return true;
        } else if (inReach && ready) {
            // FACE FIRST: the slash / stab / shot takes the facing the player has when the press is read
            // (`Player.as:789,795` slashDirection = direction); a turn costs one tick of walking toward it
            if (run.state.direction !== FACING[dir] && turnN < 2) { if (!canStep(dir, 1.5)) { raw([]); return true; } turnN++; raw([dir]); return true; }
            turnN = 0;
            if (arm === 'wand') { raw(['primary']); for (let i = 0; i < 4; i++) raw([]); raw([dir]); raw([dir]); }
            else raw(['primary']);
            return true;
        }
        if (perp > RE.perp && perp > 2 && canStep(minor)) { raw([minor]); return true; }
        if (F.R && along < F.retreatD && !inReach && canStep(OPP[dir])) { raw([OPP[dir]]); return true; }
        if (arm === 'wand' && along < RE.dmin && canStep(OPP[dir])) { raw([OPP[dir]]); return true; }
        raw([]); return true;
    };
    const drive = ([tx, ty], tol = 0.75, max = 400) => {
        for (let i = 0; i < max; i++) {
            if (done() || contacts) return true;
            if (fightTick()) continue;
            const dx = tx - run.state.x; const dy = ty - run.state.y;
            if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return true;
            const k = [];
            if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left');
            if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
            raw(k);
        }
        return false;
    };
    let stuck = false;
    for (const s of L.steps) {
        if (done() || contacts) break;
        if (s.wait) for (let i = 0; i < s.wait && !contacts && !done(); i++) { if (!fightTick()) raw([]); }
        else if (s.path) for (let i = 0; i < s.path.length; i++) {
            wpAt = i;
            // timing repair: stand (fighting if needed) before heading for waypoint i
            for (let w = 0; w < (L.pre?.[i] ?? 0) && !contacts && !done(); w++) { if (!fightTick()) raw([]); }
            if (!drive(s.path[i], s.tol)) { stuck = true; break; } if (contacts || done()) break;
        }
    }
    if (!contacts && done()) for (let i = 0; i < 4 && run.level === startLevel; i++) raw([]);
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    const ok = contacts === 0 && (L.exitOk ? (run.level !== startLevel || inDst()) : inDst()) && gateOk();
    const gb = L.gate ? (run.entities('chasers') ?? []).find((c) => c.id === L.gate) : null;
    return { tape, trail, row: { line: L.name, ticks: keys.length, verdict: ok ? 'MODEL-CLEAN' : contacts ? 'MODEL-NO (contact)' : stuck ? 'MODEL-NO (stuck)' : 'MODEL-NO (not at dst)',
        gate: L.gate ? { id: L.gate, dead: !gb || !!gb.destroy || !!gb.dying, at: gb ? [+gb.x.toFixed(1), +gb.y.toFixed(1)] : null } : null,
        end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) }, contacts, firstContact, wpAt, pre: L.pre ?? null, presses: presses.length, fightTicks, kills, wandKills,
        pressHits: (run.chaserPressHits ?? []).filter?.((h) => h.landed).map((h) => `t${h.t}:${String(h.id).split('@')[0]}:${h.killed ? 'KILL' : 'hit'}@${h.hits}`).join(' ') } };
}

if (process.argv[1]?.endsWith('fight.mjs')) {
    const levelNo = +arg('level'); const pair = arg('pair'); const hold = arg('hold');
    const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
    const geo = rowGeometry(levelNo, pair);
    const suit = arg('suit') === '1';
    const arm0 = ARM_OF[hold] ?? null;
    const flags = { ...HOLD[hold] }; if (suit) flags.hasDarkSuit = true; if (arg('swim') === '1') flags.canSwim = true;
    // the lane: cells THIS holding may enter (its own gates; no K-cut waiver: the fight is what crosses the K cells, so the
    // ARM-gated cells are entered with any arm, as armline did)
    const ok = walkable(geo, { ...flags, hasWand: true, hasSword: true, hasSpear: true, hasShield: true, hasDarkShield: true });
    // never step on a transition primitive's tile (armline AVOID_LINKS, always on here): touching it leaves the level
    for (const e of geo.level.entities ?? []) if (/^(teleporter|stairsup|stairsdown)$/.test(e.type)) ok.delete(`${Math.floor(e.x / 16)},${Math.floor(e.y / 16)}`);
    // rules-enemy-weapon-witness: --avoid=x,y;x,y drops lane cells (route choice: e.g. pass a SpinningAxe on the side its arm
    // turns AWAY from, so the line trails the arm instead of meeting it)
    for (const c of (arg('avoid') ?? '').split(';').filter(Boolean)) ok.delete(c);
    // rules-enemy-weapon-witness: a SpinningAxe's pivot is `type = "Solid"` with an 8x8 box and a 12x12 hit rect at the tile
    // centre (SpinningAxe.as:42-58): the lane never stands on it (the grid calls the tile open)
    for (const e of geo.level.entities ?? []) if (/^spinningaxe$/.test(e.type)) ok.delete(`${Math.floor(e.x / 16)},${Math.floor(e.y / 16)}`);
    const key = ([x, y]) => `${x},${y}`;
    // rules-enemy-weapon-witness: --dsttiles=x,y;x,y overrides the destination (a tile set inside the destination component)
    const dst = arg('dsttiles') ? arg('dsttiles').split(';') : geo.dst.map(key);
    if (arg('dsttiles')) for (const c of dst) if (!geo.dst.some((t) => key(t) === c)) throw new Error(`--dsttiles ${c} is not in the destination component`);
    let exitOk = geo.dst.length > 0 && geo.dst.length <= 3 && geo.doors.some(([x, y]) => dst.includes(`${x},${y}`));
    // rules-enemy-weapon-witness: --exittile=x,y = the destination sub-region's own `out_*` exit tile (a teleporter or door
    // of that sub-region, `region.exits[].sub_region`): the line's goal is to leave through it (the level changes)
    if (arg('exittile')) {
        const reg = globalThis.__atlas.regions.find((r) => new RegExp(`^level_${levelNo}(\\D|$)`).test(r.region_id));
        const ex = (reg.exits ?? []).find((x) => /^out_/.test(x.exit_id) && x.entrance_tile?.join(',') === arg('exittile'));
        if (!ex || ex.sub_region !== pair.split('-')[1]) throw new Error(`--exittile ${arg('exittile')} is not an out_ exit of ${pair.split('-')[1]}`);
        dst.splice(0, dst.length, arg('exittile')); ok.add(arg('exittile')); exitOk = true;
    }
    const boots = (arg('boots') ?? geo.src.map(key).filter((c) => ok.has(c))[0]).split(';');
    const C = (c) => c.split(',').map((v) => +v * 16 + 8);
    const lines = {};
    for (const b of boots) {
        const path = bfs(ok, b, dst);
        if (!path) { console.log('NOPATH', b); continue; }
        console.log('LANE', b, path.join(' > '));
        const [bx, by] = b.split(',').map(Number);
        const ptsOf = (off) => path.slice(1).map((c, i, arr) => { const [x, y] = C(c); const prevC = i > 0 ? arr[i - 1] : path[0]; const horiz = prevC.split(',')[1] === c.split(',')[1]; return horiz ? [x, y + off] : [x + off, y]; });
        const bp = arg('bootpx')?.split(',').map(Number);
        const base = { hold, suit, swim: arg('swim') === '1', gate: arg('gate'), boot: { level: levelNo, x: bp ? bp[0] : bx * 16, y: bp ? bp[1] : by * 16 }, dst, exitOk };
        const offs = (arg('offs') ?? '0').split(',').map(Number);
        for (const E of [0, 24]) for (const R of [0, 1]) for (const P of [0, 1]) for (const W of [0, 40]) for (const off of offs) for (const retreatD of [24, 40]) for (const dm of [0, 8]) {
            if (!R && retreatD !== 24) continue;
            const dmax = dm && arm0 ? REACH[arm0].dmax + dm : 0;
            if (dm && (!arm0 || arm0 === 'shield')) continue;
            lines[`L${levelNo}.${pair}.${hold}${suit ? '+suit' : ''}.f.B${bx}-${by}.E${E}.R${R}${R ? '.' + retreatD : ''}.P${P}.W${W}.o${off}${dmax ? '.d' + dmax : ''}`] = { ...base,
                fight: { E, R, P, IT: 10, retreatD, cap: 900, dmax }, steps: [{ wait: W }, { path: ptsOf(off), tol: 0.75 }, ...(base.gate ? [{ wait: 300 }] : [])] };
        }
    }
    // rules-enemy-weapon-witness: TIMER-AWARE wand lines (--timer=1): T=1, retreatD in {14, 20, 28, 40}, E in {0, 24}
    if (arg('timer') === '1' && arm0 === 'wand') for (const b of boots) {
        const path = bfs(ok, b, dst); if (!path) continue;
        const [bx, by] = b.split(',').map(Number);
        const pts = path.slice(1).map((c) => C(c));
        const base = { hold, suit, swim: arg('swim') === '1', gate: arg('gate'), boot: { level: levelNo, x: bx * 16, y: by * 16 }, dst, exitOk };
        for (const retreatD of [14, 20, 28, 40]) for (const E of [0, 24]) for (const W of [0, 40]) for (const dm of [0, 8, -12]) {
            lines[`L${levelNo}.${pair}.${hold}${suit ? '+suit' : ''}.t.B${bx}-${by}.E${E}.D${retreatD}.W${W}${dm ? '.d' + (REACH.wand.dmax + dm) : ''}`] = { ...base,
                fight: { E, R: 1, P: 0, T: 1, IT: 10, retreatD, cap: 1500, dmax: dm ? REACH.wand.dmax + dm : 0 },
                steps: [{ wait: W }, { path: pts, tol: 0.75 }, ...(base.gate ? [{ wait: 400 }] : [])] };
        }
    }
    // (k) STAND-AND-FIGHT (--stand=1): walk the lane to its k-th cell, fight there up to S ticks (the policy above, standing
    // when no threat), then walk on
    if (arg('stand') === '1') for (const b of boots) {
        const path = bfs(ok, b, dst); if (!path) continue;
        const [bx, by] = b.split(',').map(Number);
        const pts = path.slice(1).map((c) => C(c));
        const base = { hold, suit, swim: arg('swim') === '1', gate: arg('gate'), boot: { level: levelNo, x: bx * 16, y: by * 16 }, dst, exitOk };
        for (let k = 0; k < Math.min(path.length - 1, Number(arg('kmax') ?? 10)); k++) for (const S of [120, 240]) for (const R of [0, 1]) for (const E of [0, 24]) {
            lines[`L${levelNo}.${pair}.${hold}${suit ? '+suit' : ''}.k.B${bx}-${by}.k${k}.S${S}.E${E}.R${R}`] = { ...base,
                fight: { E, R, P: 0, IT: 10, retreatD: 32, cap: 1200 }, steps: [{ path: pts.slice(0, k), tol: 0.75 }, { wait: S }, { path: pts.slice(k), tol: 0.75 }, ...(base.gate ? [{ wait: 300 }] : [])] };
        }
    }
    console.log('GEO', JSON.stringify({ level: levelNo, pair, dst, exitOk, crossing: geo.crossing.map(key), boots, lines: Object.keys(lines).length }));
    if (arg('only')) { const keep = arg('only').split(','); for (const k of Object.keys(lines)) if (!keep.some((n) => n === k || n.startsWith(k + '.p'))) delete lines[k]; }
    const tally = { tried: 0, clean: 0 }; const fc = {};
    // TIMING REPAIR (generic: a player who got hit at lane waypoint i tries again, standing w ticks before heading for
    // waypoint i or i-1): up to REPAIR_DEPTH rounds, each keeping the variant whose first contact came latest
    const WAITS = process.env.REPAIR_WAITS ? process.env.REPAIR_WAITS.split(',').map(Number) : [15, 30, 45, 60, 80, 100, 120];   // rules-enemy-weapon-witness: REPAIR_WAITS overrides
    const depth = Number(process.env.REPAIR_DEPTH ?? 3);
    const runOne = (name, L) => author({ name, ...L, trace: arg('trace') === name || arg('trace') === 'all' }, ok);
    const emit = (name, L, res) => {
        const { tape, row, trail } = res;
        tally.tried++; if (/CLEAN/.test(row.verdict)) tally.clean++;
        const k = row.firstContact ? row.firstContact.src.split(':')[0] : row.verdict; fc[k] = (fc[k] ?? 0) + 1;
        if (out && (/CLEAN/.test(row.verdict) || arg('write') === 'all')) {
            writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(tape));
            writeFileSync(join(out, `${name}.meta.json`), JSON.stringify({ level: levelNo, pair, hold, suit, swim: !!L.swim, gate: L.gate ?? null, watch: arg('watch') ?? null, dst: L.dst.map((c) => c.split(',').map(Number)), exitOk: L.exitOk, model: row }));
        }
        console.log('SRCH', JSON.stringify({ ...row, line: name }));
        if (trail.length) console.log(trail.join('\n'));
    };
    for (const [name, L] of Object.entries(lines)) {
        try {
            let res = runOne(name, L); emit(name, L, res);
            let cur = { name, L, res };
            for (let d = 0; d < depth && cur.res.row.contacts && !/CLEAN/.test(cur.res.row.verdict); d++) {
                let best = null;
                const i0 = cur.res.row.wpAt;
                for (const j of Array.from({ length: 1 + Number(process.env.REPAIR_BACK ?? 1) }, (_, b) => i0 - b).filter((j) => j >= 0)) for (const w of WAITS) {
                    const pre = { ...(cur.L.pre ?? {}) }; pre[j] = (pre[j] ?? 0) + w;
                    const L2 = { ...cur.L, pre }; const n2 = `${cur.name}.p${j}-${w}`;
                    const r2 = runOne(n2, L2);
                    const t2 = /CLEAN/.test(r2.row.verdict) ? 1e9 : (r2.row.firstContact?.t ?? 0) - (r2.row.pre ? Object.values(r2.row.pre).reduce((a, b) => a + b, 0) : 0) + r2.row.wpAt * 1000;
                    if (!best || t2 > best.t2) best = { name: n2, L: L2, res: r2, t2 };
                    if (t2 === 1e9) break;
                }
                if (!best) break;
                emit(best.name, best.L, best.res);
                if (/CLEAN/.test(best.res.row.verdict)) break;
                if (best.res.row.wpAt < i0) break;   // no progress
                cur = best;
            }
        } catch (e) { tally.tried++; console.log('SRCH', JSON.stringify({ line: name, error: String(e.stack).slice(0, 400) })); fc.error = (fc.error ?? 0) + 1; }
    }
    console.log('TALLY', JSON.stringify({ level: levelNo, pair, hold, suit, ...tally, byOutcome: fc }));
}
