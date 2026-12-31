/**
 * ⛓ SEEDLING FIDELITY WANDCHASERHIT (wave 74) — a WandShot that stops on a bridged chaser lands
 * `Enemy.hit(3, Point(shot x, y), damage, "Wand")` (`CONTACT_FIDELITY.wandShotChaserHit`, OFF).
 *
 * The witnesses are GAME tapes on fresh p4h pages (`fixtures/wandchaserhit-witness/`, two pages each):
 *   - rules-15's L74 r2c2 → L75 lines (the §2 pass: one shot puts the Bulb into its 30-tick harmless window, the
 *     player walks past it, 0 hits) and its no-Wand control (Bulb contact, 2 hits);
 *   - (c) a second shot that meets the LavaRunner inside its `hitsTimer`: spent, nothing changes;
 *   - (e) two plain shots kill the Bulb (hitsMax 1): its empty `startDeath` adds no Explosion; drop, die, removal.
 * A game sample MATCHES when a model tick within one of its label (bodies: the label plus one; the game's body rows
 * lead its player row by one tick, measured OFF before any hit) carries the same `hits` and `hitsTimer` and lies within
 * 0.15 px; the player row within 0.02 px at the label.
 * The new `wandChaserHits` getter is declared in `scripts/procgen/seedling-solver-surface.json` (regenerated, `--check` green).
 * OFF: every line that meets a chaser throws the shipped words. The census: the classes whose wand kill stays refused.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { bridgedChaserTags } from './chasers.js';
import { wandChaserKillStaging } from './levelRun.js';
import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const KEY = 'wandShotChaserHit';
const DIR = join(HERE, 'fixtures', 'wandchaserhit-witness');
const W = Object.fromEntries(readdirSync(DIR).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8'))).map((w) => [w.name, w]));
const SOURCE = l25Sets(ROOT).deliveredSource;
/** The base's last four keys, all OFF (wave 69's tip, plus wave 67's trap key). */
const LAST_FOUR = { wandShotTrapBodies: true, freezeFramesStepResponders: true, pulserDeadFrameUpdate: true,
    blockPressesFallRockButtonSameFrame: true };
const SHIPPED = 'and it is not a BossTotem. `Enemy.hit(3, p, 0.5, "Wand")` would land';
const LR = 'lavarunner@24,56';
const BULB = 'bulb@48,112';

/** Replay a witness tape on the model; rows per completed tick. */
function replay(w, over = {}) {
    return withContactFidelity(over, () => {
        const tape = parseTape(JSON.stringify(w.tape));
        const keys = Array.from({ length: tape.tick_count }, () => new Set());
        for (const i of tape.inputs) for (let t = i.from; t < i.to; t += 1) keys[t].add(i.key);
        const run = createRunForStaging(stagingFromTape(tape), SOURCE);
        if (tape.equips?.length) run.equipNow(tape.equips[0].slot);
        const rows = [];
        let error = null;
        for (let t = 0; t < keys.length; t += 1) {
            try { run.advance(keys[t]); } catch (e) { error = e.message; break; }
            const cs = run.entities('chasers') ?? [];
            const body = (id) => { const c = cs.find((x) => x.id === id); return c && { x: c.x, y: c.y, h: c.hits, ht: c.hitsTimer }; };
            rows.push({ t: t + 1, level: run.level, x: run.state.x, y: run.state.y, b: body(BULB), l: body(LR) });
        }
        return { run, rows, error, tickCount: keys.length };
    });
}

/** The game samples no model tick matches (see the header), per page; the last label's body row is past the tape. */
function unmatched(w, r) {
    const byT = new Map(r.rows.map((m) => [m.t, m]));
    const near = (g, m) => m && g[3] === m.h && g[4] === m.ht && Math.hypot(g[1] - m.x, g[2] - m.y) <= 0.15;
    return w.games.map((g) => {
        const miss = [];
        let n = 0;
        for (const [t, level, x, y, bodies] of g.samples) {
            const m0 = byT.get(t);
            if (!m0 || level !== 74 || m0.level !== 74 || t >= r.tickCount) continue;
            n += 1;
            if (Math.hypot(x - m0.x, y - m0.y) > 0.02) miss.push(`t${t} player`);
            const win = [t, t + 1, t + 2].map((u) => byT.get(u)).filter((m) => m && m.level === 74);
            const gb = bodies.find((b) => b[0] === 'Bulb');
            if (gb && !win.some((m) => near(gb, m.b))) miss.push(`t${t} Bulb`);
            const gl = bodies.find((b) => b[0] === 'LavaRunner' && win.some((m) => m.l && Math.hypot(b[1] - m.l.x, b[2] - m.l.y) < 30));
            if (gl && !win.some((m) => near(gl, m.l))) miss.push(`t${t} LavaRunner`);
        }
        return { rep: g.rep, samples: n, miss };
    });
}

const hitsOf = (r) => r.run.wandChaserHits.map((h) => `t${h.t} ${h.id} ${h.landed ? (h.killed ? 'KILL' : 'hit') : 'refused'} h${h.hits} ht${h.hitsTimer}`);

describe('fidelity WANDCHASERHIT — the key', () => {
    it('is followed only by the WANDSWINGDRILL, WANDKILL and WANDKILLBLAST keys, ON by default (the wand-shot group), with its env name in the worker table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_KEYS.slice(CONTACT_FIDELITY_KEYS.indexOf(KEY) + 1)).toEqual(['itemPressHeldBySlash', 'drillSightLineGame', 'wandShotKill', 'wandKillBlastBodies', 'wandShotChaserKill', 'crusherJamAware', 'placedGrenadeLeavesCount', 'fallHoldsHitTimer', 'rockLeftMidBreak', 'totemWakeRestart', 'blockStopsOnSandTrap', 'podHoldsPlayer', 'blockStopsOnOtherEnemies', 'treeLeftMidBurn', 'lockFlagsEarned', 'rockFallPlayerHitTimer', 'pickupSpanDrillIceTurret', 'pickupTextClock', 'lavaTrapTongue', 'pickupTextlessHitTimer', 'freezeIceTimer', 'freezeSwordWindow', 'arrowTrapBlockLag', 'fireWandUse', 'plainFirePush', 'plainWeaponFreeze', 'plainWeaponRoomEnd', 'pickupTouchRelease']); // ⛓ wave 70 (WANDSWINGDRILL), wave 71 (WANDKILL), wave 73 (WANDKILLBLAST), wave 76 (CRUSHERJAM)
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_WAND_SHOT_CHASER_HIT');
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe('fidelity WANDCHASERHIT — the game witnesses (p4h, two fresh pages each)', () => {
    const meeting = Object.keys(W).filter((n) => n !== 'l74-control-naked').sort();

    it.each(meeting)('%s — OFF throws the shipped words at the first chaser it meets', (name) => {
        const r = replay(W[name], { [KEY]: false });
        expect(r.error).toContain(SHIPPED);
        expect(r.run.wandChaserHits).toEqual([]);
    }, 60000);

    it.each(meeting)('%s — ON every game sample on both pages is matched, and the hits are the game\'s', (name) => {
        const w = W[name];
        const r = replay(w, { [KEY]: true });
        expect(r.error).toBeNull();
        for (const u of unmatched(w, r)) {
            expect(u.samples).toBeGreaterThan(15);
            expect(u.miss, `page ${u.rep}`).toEqual([]);
        }
        expect(w.games.map((g) => g.maxHits)).toEqual([0, 0]);
        expect(r.run.playerHits.length).toBe(0);
    }, 60000);

    it('the control (no Wand) is unchanged ON: Bulb contact, two hits, the game\'s rows', () => {
        const w = W['l74-control-naked'];
        const off = replay(w, { [KEY]: false });
        const on = replay(w, { [KEY]: true });
        expect(JSON.stringify(on.rows)).toBe(JSON.stringify(off.rows));
        expect(on.run.playerHits.length).toBe(2);
        for (const u of unmatched(w, on)) expect(u.miss).toEqual([]);
    }, 60000);

    it('(a)(b) the §2 pass, Wand alone: the LavaRunner at t10 and the Bulb at t75, each h0.5 with the 30-tick window and a shove from the SHOT\'s point', () => {
        const r = replay(W['l74-wandonly-x66'], { [KEY]: true });
        expect(hitsOf(r)).toEqual([`t10 ${LR} hit h0.5 ht30`, `t75 ${BULB} hit h0.5 ht30`]);
        const [lr, bulb] = r.run.wandChaserHits;
        // atan2 from the shot's stopped point (west of the LavaRunner, below it; north-east of the Bulb)
        expect(lr.knockback.dx).toBeCloseTo(-2.3574, 3);
        expect(lr.knockback.dy).toBeCloseTo(-1.8555, 3);
        expect(bulb.knockback.dx).toBeCloseTo(-1.7170, 3);
        expect(bulb.knockback.dy).toBeCloseTo(-2.4600, 3);
        // the harmless window: the Bulb's hitsTimer runs 30 → 0 (t105), and the player passes it with no contact
        const bulbRows = r.rows.filter((m) => m.b && m.t > 75 && m.t <= 106).map((m) => m.b.ht);
        expect(bulbRows[0]).toBe(29);
        expect(r.rows.find((m) => m.b && m.t > 75 && m.b.ht === 0).t).toBe(105);
        expect(r.rows.at(-1).level).toBe(75);
    }, 60000);

    it('(c) a shot inside the LavaRunner\'s hitsTimer is spent and changes nothing (`Enemy.hit`\'s gate; `checkEntity` plays "die" outside it)', () => {
        const got = ['lr-iframes-k9', 'lr-iframes-k14', 'lr-iframes-k20'].map((n) => {
            const r = replay(W[n], { [KEY]: true });
            const second = r.run.wandChaserHits[1];
            // ⚠ `wandShotHits` spreads the event over `{t, id}`, so its `t` reads 'Wand' (the base's ledger): by order.
            const event = r.run.wandShotHits.filter((e) => e.arm === 'enemy')[1];
            return { n, row: hitsOf(r)[1], refusedAt: second.refusedAt.slice(0, 9), knockback: second.knockback,
                spent: event.spentWithoutDamage, landed: event.landed };
        });
        expect(got).toEqual([
            { n: 'lr-iframes-k9', row: `t19 ${LR} refused h0.5 ht21`, refusedAt: 'i-frames ', knockback: null, spent: true, landed: false },
            { n: 'lr-iframes-k14', row: `t22 ${LR} refused h0.5 ht18`, refusedAt: 'i-frames ', knockback: null, spent: true, landed: false },
            { n: 'lr-iframes-k20', row: `t28 ${LR} refused h0.5 ht12`, refusedAt: 'i-frames ', knockback: null, spent: true, landed: false },
        ]);
    }, 60000);

    it('(e) two plain shots kill the Bulb: its empty `startDeath` adds no Explosion; drop, die and removal on the game\'s ticks', () => {
        const w = W['bulb-kill-left18-right'];
        const r = replay(w, { [KEY]: true });
        expect(hitsOf(r).slice(1)).toEqual([`t75 ${BULB} hit h0.5 ht30`, `t110 ${BULB} KILL h1 ht30`]);
        expect(r.run.chaserKills.map((k) => `${k.t} ${k.id} ${k.by}`)).toEqual([`111 ${BULB} wand`]);
        // the game: the first label each phase shows, and the first label the Bulb is gone (page 1)
        const phase = (g) => {
            const out = {};
            for (const [t, , , , bodies] of g.samples) {
                const b = bodies.find((x) => x[0] === 'Bulb');
                const k = b ? b[5] : 'gone';
                if ((k === 'drop' || k === 'die' || k === 'gone') && !(k in out)) out[k] = t;
            }
            return out;
        };
        expect(phase(w.games[0])).toEqual({ drop: 111, die: 137, gone: 164 });
        expect(w.games.flatMap((g) => g.samples.filter((s) => s[4].some((b) => b[0] === 'Explosion')))).toEqual([]);
        // the model: the drop-death staging's own phases (`bulbPhase`), and the removal
        const run2 = replay(w, { [KEY]: true });
        expect(run2.rows.find((m) => m.t > 110 && !m.b).t).toBe(164);
    }, 60000);

    it('ON beside the base\'s last four OFF keys: every §2 line still reaches L75 hitless, matched on every sample', () => {
        for (const n of meeting.filter((x) => x.startsWith('l74-'))) {
            const r = replay(W[n], { ...LAST_FOUR, [KEY]: true });
            expect(r.error, n).toBeNull();
            expect(r.rows.at(-1).level, n).toBe(75);
            expect(r.run.playerHits.length, n).toBe(0);
            for (const u of unmatched(W[n], r)) expect(u.miss, `${n} page ${u.rep}`).toEqual([]);
        }
    }, 120000);

    it('ON under `noDamage`: no chaser is stepped, so no shot stops on one — ON equals OFF', () => {
        const w = { ...W['l74-wandonly-x66'], tape: { ...W['l74-wandonly-x66'].tape, noDamage: true } };
        const off = replay(w, { [KEY]: false });
        const on = replay(w, { [KEY]: true });
        expect(on.error).toBe(off.error);
        expect(JSON.stringify(on.rows)).toBe(JSON.stringify(off.rows));
        expect(on.run.wandChaserHits).toEqual([]);
    }, 60000);
});

describe('fidelity WANDCHASERHIT — the census', () => {
    it('the bridged classes, and the wand kills still refused by name (every class but the Bulb: its Explosion)', () => {
        const tags = bridgedChaserTags();
        expect(tags).toEqual(['bob', 'bobsoldier', 'bulb', 'flyer', 'jellyfish', 'lavarunner', 'puncher']);
        const staged = tags.filter((t) => wandChaserKillStaging(t) === 'drop');
        const refused = tags.filter((t) => wandChaserKillStaging(t) !== 'drop');
        expect(staged).toEqual(['bulb']);
        expect(refused).toEqual(['bob', 'bobsoldier', 'flyer', 'jellyfish', 'lavarunner', 'puncher']);
        for (const t of refused) expect(wandChaserKillStaging(t)).toContain('`dieEffects("Wand")`, which adds an `Explosion(');
    });
});
