/**
 * SEEDLING HAMMER-PHASE SECOND-TRY part 2 — `ARMED_BUTTON_ROUTE`: a block route may cross the arrow traps' button when there
 * is no other way, and the finished segment is hitless or refused.
 *
 * The room is L4 going west (a Bob, a block, two arrow traps on the one button the way leads over) and copies of it with a
 * trap whose lane covers that button, or with an enemy standing on a second button. Every solved plan is replayed on a fresh run, and its hits and its end are read there.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { armedButtonsOf, enemyOnArmedButton, enemyPressThatMatters, PRESS_TO_ARROW_TICKS } from './armedButtonPress.js';
import { budgetedAnswer, totemRig } from './declineIdleReaskRig.js';
import { compareRecording } from './fidelityArrowLag.js';
import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { ANYTIME_PASSES, liveOf, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { ARMED_BUTTON_ROUTE, ARMED_BUTTON_ROUTE_DEFAULT, deriveBlockRoute, solveSegment, withArmedButtonRoute, withStrategyDisable } from './solverBot.js';
import { stagedRun } from './shoveWeighParity.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { chaserBoxAt, playerBoxAt, rectsOverlap } from './solverView.js';

const atlas = atlasLevelSource();
const NO_ITEMS = Object.fromEntries(['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasShield', 'hasDarkShield', 'hasFire',
    'hasWand', 'hasFireWand', 'canSwim', 'hasFeather', 'hasSpear', 'hasDarkSuit', 'hasTorch'].map((k) => [k, false]));
const staging = (boot, items = {}) => ({ boot: { level: 4, ...boot }, noclip: false, noDamage: false, noHazards: [],
    grants: [], persistence: [], despawn: [], equips: [], pins: ['dead_frames', 'sound'],
    save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 0, split: false, cosmetic: 0, fp: 1 },
    seam: { items: { ...NO_ITEMS, ...items, hitsMax: 3 }, time: 4800, primary: 0 }, inventory_slots: [] });
const FROM_L5 = { x: 64, y: 32 };
const FROM_L3 = { x: 16, y: 16 };
const WEST = { x: 0, y: 16 };
const EAST = { x: 64, y: 16 };
/** Level 4 with `edit` applied to a copy of its record; every other level as it is. */
const roomWith = (edit) => (n) => {
    if (n !== 4) return atlas(n);
    const r = structuredClone(atlas(n));
    edit(r);
    return r;
};

/** One ask, `idle` ticks after the arrival; a solved plan replayed on a fresh run. */
function solve(on, boot, exit, { source = atlas, items, idle = 0 } = {}) {
    return withArmedButtonRoute(on, () => {
        Object.assign(ARMED_BUTTON_ROUTE.counts, { asked: 0, used: 0 });
        const st = staging(boot, items);
        const pre = Array.from({ length: idle }, () => new Set());
        const live = liveOf(replayTape({ staging: structuredClone(st), perTick: pre, levelSource: source,
            scratchPersistence: true, equips: new Map(), capabilities: null }));
        const r = solveAnytime({ staging: st, perTick: pre, live, solverGoal: { kind: 'reach-exit', exit }, name: 'l4',
            scratchPersistence: true, equips: null, budgetWork: 640, levelSource: source }, { passes: ANYTIME_PASSES });
        const counts = { ...ARMED_BUTTON_ROUTE.counts };
        if (!r.ok) return { ok: false, message: String(r.message), counts };
        const run = createRunForStaging(st, source);
        for (const h of [...pre, ...r.plan.solution]) run.advance(new Set(h));
        return { ok: true, keys: r.plan.solution, counts, level: run.level, hits: run.playerHits.length };
    });
}

describe('the switch', () => {
    it('ships ON, is named in the worker env channel, and `withArmedButtonRoute` restores it', () => {
        const before = ARMED_BUTTON_ROUTE.enabled;
        expect(ARMED_BUTTON_ROUTE_DEFAULT).toBe(true);
        expect(before).toBe(globalThis.process?.env?.SEEDLING_ARMED_BUTTON_ROUTE !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_ARMED_BUTTON_ROUTE');
        withArmedButtonRoute(!before, () => expect(ARMED_BUTTON_ROUTE.enabled).toBe(!before));
        expect(() => withArmedButtonRoute(!before, () => { throw new Error('x'); })).toThrow('x');
        expect(ARMED_BUTTON_ROUTE.enabled).toBe(before);
    });
});

describe('the ordinary question stays closed', () => {
    it('Level 15: its route walks across its button; with an arrow trap in that button\'s group there is no such route, ON or OFF', () => {
        const steps = (source) => {
            const { run } = stagedRun(source, 15, 48, 64);
            const button = run.world.pressers[0];
            const onto = { tx: Math.floor(button.x / 16), ty: Math.floor(button.y / 16) };
            return { armed: armedButtonsOf(run.world).length, button,
                steps: deriveBlockRoute(run, run.world.pushables[0], { kind: 'press', onto }, new Set(), []).steps ?? null };
        };
        const plain = steps(atlas);
        expect(plain.armed).toBe(0);
        expect(plain.steps.length).toBe(5);
        const trap = atlas(4).entities.find((e) => e.type === 'arrowtrap');
        const armed = (n) => {
            if (n !== 15) return atlas(n);
            const r = structuredClone(atlas(n));
            r.entities.push({ ...structuredClone(trap), x: 0, y: 0, attrs: { ...trap.attrs, tset: String(plain.button.t) } });
            return r;
        };
        for (const on of [true, false]) {
            const a = withArmedButtonRoute(on, () => steps(armed));
            expect(a.armed).toBe(1);
            expect(a.steps).toBe(null);
        }
    });
});

describe('Level 4 going west: the only way leads over the arrow traps\' button', () => {
    it('OFF: refused on the block; ON: crossed unhit, with one route over the button', () => {
        const off = solve(false, FROM_L5, WEST);
        expect(off.ok).toBe(false);
        expect(off.message).toMatch(/Strategy 'shove' failed/);
        expect(off.counts).toEqual({ asked: 0, used: 0 });
        expect(solve(true, FROM_L5, WEST)).toMatchObject({ ok: true, level: 3, hits: 0, counts: { asked: 1, used: 1 } });
    }, 60_000);
    it('a first ask that is refused is no dead end: the page stands still, asks again by itself, and crosses unhit', () => withArmedButtonRoute(true, () => {
        const st = staging(FROM_L5);
        const waits = [];
        const rig = totemRig({ ask: { staging: st, equips: new Map(), capabilities: null, perTick: [], planTicks: 0 }, levelSource: atlas,
            idle: 9, goal: { kind: 'exit', level: 4, tiles: [[0, 1]], name: 'the west door' }, reArrive: false,
            answer: (q) => { const a = budgetedAnswer(q, atlas); waits.push([q.perTick.length, a.result.ok]); return a; } });
        for (let i = 0; i < 700 && rig.run.level === 4; i += 1) if (!rig.tick()?.held) break;
        expect(waits[0]).toEqual([9, false]);
        expect(waits.at(-1)[1]).toBe(true);
        expect(rig.run.level).toBe(3);
        expect([rig.run.playerHits.length, rig.run.playerDeaths.length]).toEqual([0, 0]);
    }), 60_000);
    it('with the Sword too', () => {
        expect(solve(true, FROM_L5, WEST, { items: { hasSword: true } })).toMatchObject({ ok: true, level: 3, hits: 0 });
    }, 60_000);
    it('with `shove` switched off for the solve the question is not asked: the refusal is the one OFF gives, word for word', () => {
        for (const [from, exit] of [[FROM_L5, WEST], [FROM_L3, EAST]]) {
            const [on, off] = [true, false].map((k) => withStrategyDisable(['shove'], () => solve(k, from, exit)));
            expect(on.message).toMatch(/Strategy 'shove' is SELECTED but not registered/);
            expect(on).toMatchObject({ ok: false, message: off.message, counts: { asked: 0, used: 0 } });
        }
    }, 60_000);
    it('a way that is found today is not asked again: going east the keys are the same', () => {
        const on = solve(true, FROM_L3, EAST);
        expect(on).toMatchObject({ ok: true, level: 5, hits: 0, counts: { asked: 0, used: 0 } });
        expect(on.keys).toEqual(solve(false, FROM_L3, EAST).keys);
    }, 60_000);
    it('a trap whose lane covers the button: the route is found, the walk meets the arrows, and it is refused', () => {
        const source = roomWith((r) => { r.entities.push({ type: 'arrowtrap', x: 16, y: 32, attrs: { tset: '0', shoot: '0' } }); });
        const r = solve(true, FROM_L5, WEST, { source });
        expect(r.counts.used).toBeGreaterThan(0);
        expect(r.ok).toBe(false);
        expect(r.message).toMatch(/arrow:arrowtrap@16,32/);
    }, 60_000);
    it('a hit on such a segment refuses it by name, whatever the walk let through', () => {
        const hit = { t: 200, level: 4, source: 'arrow', id: 'arrowtrap@48,16' };
        const go = (hits) => {
            const run = createRunForStaging(staging(FROM_L5), atlas);
            const ledger = run.ledger.bind(run);
            // the injected hit appears once the room is left, so nothing before the segment's end reads it
            run.ledger = (name) => (name === 'playerHits' && run.level === 3 ? [...ledger(name), ...hits] : ledger(name));
            return solveSegment({ run, goals: [{ kind: 'reach-exit', exit: WEST }], name: 'l4', boot: { level: 4, ...FROM_L5 },
                forkRun: () => createRunForStaging(staging(FROM_L5), atlas) });
        };
        withArmedButtonRoute(true, () => {
            expect(go([]).perTick.length).toBeGreaterThan(0);
            expect(() => go([hit])).toThrow(/ARMED BUTTON .* arrow:arrowtrap@48,16/);
        });
    }, 60_000);
});

describe('the original game played such a plan (`fixtures/armed-button-witness/`: the Sword, asked 17 ticks after the arrival)', () => {
    it('no hit, and the player, every arrow and the Bob are the model\'s at every tick; the block differs on one, named', () => {
        const rec = JSON.parse(readFileSync(new URL('./fixtures/armed-button-witness/l4-west-sword.json', import.meta.url), 'utf8'));
        const hasBlock = (r) => r.mobiles.some((m) => m.cls === 'PushableBlock');
        const r = compareRecording(rec, true);
        expect(r.compared).toBe(rec.tape.tick_count);
        // the block pressed the button and slid off it again, and it is not the player who did
        const pressed = rec.rows.filter((q) => q.level === 4 && q.buttons[0].active);
        expect(pressed.length).toBeGreaterThan(0);
        expect(rec.rows.find((q) => q.t === pressed[0].t).mobiles.find((m) => m.cls === 'Player').x).toBeGreaterThan(pressed[0].buttons[0].x + 8);
        // EXPECTED, an older fault: a block that sinks is listed one tick longer by the model. By then it is off the button.
        const gone = rec.rows.find((q) => q.level === 4 && !hasBlock(q));
        expect(gone.buttons[0].active).toBe(false);
        expect(r.differ).toEqual({ player: [], blocks: [gone.t], arrows: [], bobs: [] });
        expect([r.hits, Math.max(...rec.rows.map((q) => q.hits)), rec.rows.at(-1).level]).toEqual([0, 0, 3]);
    });
});

describe('an enemy on the arrow traps\' button (`armedButtonPress`): the game hears it, the run does not', () => {
    const N = PRESS_TO_ARROW_TICKS;
    const on = { enemy: 'bob@64,64', button: 'button@16,64' };
    /** A play of `ticks` ticks whose player leaves the room on tick `left`; an enemy on the button at the end of tick `at`. */
    const play = (ticks, left, at) => Array.from({ length: ticks + 1 }, (_, i) => ({ visit: i < left ? 'the room' : 'the next', press: i === at ? on : null }));
    /** Level 4 with one more button, of trap group `tset`, and an enemy on it, both inside the wall: on no walk's way. */
    const enemyOnAButton = (tset) => roomWith((r) => {
        r.entities.push({ type: 'button', x: 96, y: 0, attrs: { tset } }, { type: 'sandtrap', x: 96, y: 0, attrs: { tag: '-1' } });
    });
    const STANDS = /ARMED BUTTON — an enemy \(sandtrap@96,0\) stood on button@96,0, .* at run tick \d+/;

    it('the limit: the player gone when the first arrow is in the room is kept; still there is refused', () => {
        expect(enemyPressThatMatters(play(60, 50, 50 - N), 0)).toBe(null);
        expect(enemyPressThatMatters(play(60, 50, 50 - N - 1), 0)).toMatchObject({ press: on });
    });
    it('a segment that ends in the room leaves the player there', () => {
        expect(enemyPressThatMatters(play(60, 99, 60), 0)).toMatchObject({ press: on });
    });
    it('a press before the handover counts in the stay the segment starts in, and not in a room left before it', () => {
        expect(enemyPressThatMatters(play(60, 50, 10), 20)).toMatchObject({ press: on });
        expect(enemyPressThatMatters(play(60, 15, 10), 20)).toBe(null);
    });
    it('the arrows the recorded Bob loosed: in the room that many ticks after he stood on the button', () => {
        const { rows } = JSON.parse(readFileSync(new URL('./fixtures/arrowlag-witness/l4-west.json', import.meta.url), 'utf8'));
        const [button] = armedButtonsOf(createRunForStaging(staging(FROM_L5), atlas).world);
        const has = (r, cls, box) => r.mobiles.some((m) => m.cls === cls && rectsOverlap(box(m), button.rect));
        const presses = (r) => has(r, 'Bob', (m) => chaserBoxAt('bob', m.x, m.y))
            || has(r, 'Player', (m) => playerBoxAt(m.x, m.y)) || has(r, 'PushableBlock', (m) => ({ x: m.x, y: m.y, right: m.x + 16, bottom: m.y + 16 }));
        const inRoom = rows.filter((r) => r.level === 4);
        const first = inRoom.findIndex((r, i) => i > 0 && !presses(inRoom[i - 1]) && has(r, 'Bob', (m) => chaserBoxAt('bob', m.x, m.y)));
        expect(first).toBeGreaterThan(0);
        const top = Math.min(...inRoom.flatMap((r) => r.mobiles.filter((m) => m.cls === 'Arrow').map((m) => m.y)));
        const fresh = (r) => r.mobiles.some((m) => m.cls === 'Arrow' && m.y === top);
        expect(inRoom.slice(first).findIndex(fresh)).toBe(N);
    });
    it('an enemy that stood on a button of the traps\' group refuses the route by name; on another group\'s button it does not', () => {
        const pressed = solve(true, FROM_L5, WEST, { source: enemyOnAButton('0') });
        expect(pressed.counts.used).toBeGreaterThan(0);
        expect(pressed).toMatchObject({ ok: false });
        expect(pressed.message).toMatch(STANDS);
        expect(solve(true, FROM_L5, WEST, { source: enemyOnAButton('1') })).toMatchObject({ ok: true, level: 3, hits: 0, counts: { used: 1 } });
    }, 60_000);
    it('a way that needs no such route is not looked at: east with the same enemy, the keys of the switch OFF', () => {
        const source = enemyOnAButton('0');
        const east = solve(true, FROM_L3, EAST, { source });
        expect(east).toMatchObject({ ok: true, counts: { asked: 0 } });
        expect(east.keys).toEqual(solve(false, FROM_L3, EAST, { source }).keys);
    }, 60_000);
    it('a dying Bob still presses; a removed one does not, and is not read at his old place', () => {
        const run = createRunForStaging(staging(FROM_L5), roomWith((r) => { r.entities.push({ type: 'button', x: 64, y: 64, attrs: { tset: '0' } }); }));
        const bob = run.entities('chasers')[0];
        const look = (chasers) => enemyOnArmedButton(Object.create(run, { entities: { value: (f) => (f === 'chasers' ? chasers : run.entities(f)) } }));
        expect(look([{ ...bob, dying: true, destroy: true }])).toEqual({ enemy: bob.id, button: 'button@64,64' });
        expect(look([])).toBe(null);
    });
    it('after such a refusal the page asks again by itself', () => withArmedButtonRoute(true, () => {
        const said = [];
        const rig = totemRig({ ask: { staging: staging(FROM_L5), equips: new Map(), capabilities: null, perTick: [], planTicks: 0 }, levelSource: atlas,
            idle: 1, goal: { kind: 'exit', level: 4, tiles: [[0, 1]], name: 'the west door' }, reArrive: false,
            answer: (q, n) => { const a = budgetedAnswer(q, n === 0 ? enemyOnAButton('0') : atlas); said.push(a.result); return a; } });
        for (let i = 0; i < 700 && rig.run.level === 4; i += 1) if (!rig.tick()?.held) break;
        expect(said[0].message).toMatch(STANDS);
        expect(said.length).toBeGreaterThan(1);
        expect([rig.run.level, rig.run.playerHits.length, rig.run.playerDeaths.length]).toEqual([3, 0, 0]);
    }), 60_000);
    it('a caller without a `forkRun` cannot be checked, so it is not asked: the refusal is the one OFF gives, word for word', () => {
        const [on, off] = [true, false].map((k) => withArmedButtonRoute(k, () => {
            ARMED_BUTTON_ROUTE.counts.asked = 0;
            const run = createRunForStaging(staging(FROM_L5), atlas);
            try {
                solveSegment({ run, goals: [{ kind: 'reach-exit', exit: WEST }], name: 'l4', boot: { level: 4, ...FROM_L5 } });
            } catch (e) {
                return [e.message, run.ticksCompleted, ARMED_BUTTON_ROUTE.counts.asked];
            }
            return null;
        }));
        expect(on[0]).toMatch(/Strategy 'shove' failed/);
        expect(on).toEqual(off);
        expect(on[2]).toBe(0);
    }, 60_000);
});
