/**
 * fidelity ARROWLAG (`CONTACT_FIDELITY.arrowTrapBlockLag`, ON): an arrow trap reads its button one tick back for a pushed
 * block as well as for the player. Three rooms of the original game (p4h, two plays each, the plays agree) against both arms.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { pressedGroups } from './activators.js';
import { createArrowTrap, stepArrowTrap } from './arrowTrap.js';
import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS } from './contactFidelity.js';
import { ARROWLAG_KEY, compareRecording, walkRecording } from './fidelityArrowLag.js';
import { atlasLevelSource } from './levelSource.js';
import { buildLevelWorld } from './levelWorld.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'arrowlag-witness');
const recording = (name) => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));
/** The ticks on which the game's button changed, with what it changed to. */
const presses = (rec) => rec.rows.filter((r, i) => i > 0 && r.level === rec.rows[i - 1].level
    && r.buttons[0] !== rec.rows[i - 1].buttons[0]).map((r) => [r.t, r.buttons[0]]);
const until = (rec, t) => ({ ...rec, rows: rec.rows.filter((r) => r.t <= t) });

describe('ARROWLAG — the key', () => {
    it('stands before `fireWandUse`, ON (⚖ the maintainer 2026-12-29), and its env name is in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS[CONTACT_FIDELITY_KEYS.indexOf('fireWandUse') - 1]).toBe(ARROWLAG_KEY);
        expect(CONTACT_FIDELITY_DEFAULTS[ARROWLAG_KEY]).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_ARROW_TRAP_BLOCK_LAG');
    });
});

describe('ARROWLAG — the game\'s recordings', () => {
    it('L8: the block\'s press. OFF fires on the tick of the press, the game and ON on the one after', () => {
        const rec = recording('l8-block-on-off');
        const [[on, down], [, up]] = presses(rec);
        expect([down, up]).toEqual([true, false]);
        expect(compareRecording(rec, false).differ.arrows[0]).toBe(on);
        const r = compareRecording(rec, true);
        expect(r.volleys[0]).toBe(on + 1);
        expect(r.differ).toEqual({ player: [], blocks: [], arrows: [], bobs: [] });
        expect(r.compared).toBe(rec.tape.tick_count);
    });
    it('L67: a trap that shoots by default, so the block\'s RELEASE stops nothing and starts it again: a tick early OFF', () => {
        const rec = recording('l67-block-on-off');
        const [[on], [off, up]] = presses(rec);
        expect(up).toBe(false);
        expect(compareRecording(rec, false).differ.arrows[0]).toBe(off);
        const r = compareRecording(rec, true);
        expect(r.differ.arrows).toEqual([]);
        expect(r.differ.player).toEqual([]);
        // silent while the block is on it, and the first volley after the release is the tick after it
        expect(r.volleys.filter((t) => t > on && t <= off)).toEqual([]);
        expect(r.volleys.find((t) => t > off)).toBe(off + 1);
    });
    it('L4: the arrows and the Bob they shove, up to the tick the BOB stands on the button (not modelled, named)', () => {
        const rec = recording('l4-west');
        const bobOn = presses(rec).filter(([, down]) => down).at(-1)[0];
        const at = rec.rows.find((r) => r.t === bobOn);
        const bob = at.mobiles.find((m) => m.cls === 'Bob');
        const player = at.mobiles.find((m) => m.cls === 'Player');
        // the Button is 8x6 at (24, 72); the Bob's 16 px body reaches it, the player's has left it
        expect(Math.abs(bob.x - 24)).toBeLessThan(12);
        expect(player.y).toBeLessThan(60);
        const [off, on] = [false, true].map((k) => compareRecording(until(rec, bobOn), k).differ);
        expect(off.arrows[0]).toBe(presses(rec)[0][0]);
        expect(off.bobs.length).toBeGreaterThan(0);
        expect([on.player, on.arrows, on.bobs]).toEqual([[], [], []]);
        // the Bob himself is the game's to the end
        expect(compareRecording(rec, true).differ.bobs).toEqual([]);
    });
});

describe('ARROWLAG — both arms, worked out apart from the run', () => {
    /**
     * The ticks on which the trap fires when its button reads the player two ticks back and the blocks `lag` ticks back:
     * lag 0 is the rule from before the key, lag 1 the game's. Only the places come from the walk.
     */
    const volleysAt = (rec, on, lag) => {
        const level = rec.tape.boot.level;
        const world = buildLevelWorld(atlasLevelSource()(level));
        const traps = world.arrowTraps.map((a) => createArrowTrap({ id: a.id, tag: a.tag, x: a.ex, y: a.ey, t: a.t, shootDefault: a.shootDefault }));
        const { x, y } = rec.tape.boot;
        const seen = [{ player: null, blocks: [] }];
        const fired = [];
        const run = walkRecording(rec, on, (r) => {
            if (r.level !== level) return;
            seen.push({ player: { ...r.state }, blocks: [...r.entities('pushables').values()].filter((b) => !b.removed).map((b) => ({ id: b.id, rect: { ...b.rect } })) });
            const t = r.ticksCompleted;
            const player = seen[t - 2]?.player ?? (t === 2 ? { x, y } : null);
            const pressed = player ? pressedGroups(world, playerBoxAt(player.x, player.y), seen[t - lag].blocks) : new Set();
            for (const trap of traps) if (stepArrowTrap(trap, pressed.has(trap.t)).fired) fired.push(t);
        });
        return { fired, volleys: run.arrowVolleys.filter((v) => v.level === level).map((v) => v.t) };
    };
    it.each(['l8-block-on-off', 'l67-block-on-off'])('%s: OFF fires as before the key (a block without a lag), ON one tick back', (name) => {
        const rec = recording(name);
        const [off, on] = [volleysAt(rec, false, 0), volleysAt(rec, true, 1)];
        expect(off.volleys.length).toBeGreaterThan(0);
        expect(off.volleys).toEqual(off.fired);
        expect(on.volleys).toEqual(on.fired);
        expect(on.volleys).not.toEqual(off.volleys);
    });
});

describe('ARROWLAG — the forecast', () => {
    /** The arrows a volley has just put at the trap's mouth (further down they may die on a body, which a forecast leaves out). */
    const atMouth = (arrows) => arrows.filter((a) => a.y < 20).map((a) => [a.x, a.y]).sort((a, b) => a[0] - b[0]);
    it('its first tick fires as the run\'s next one does, on every tick of the L8 walk, the press and the release too', () => {
        const rec = recording('l8-block-on-off');
        let ahead = null;
        let fired = 0;
        const wrong = [];
        walkRecording(rec, true, (run) => {
            const now = atMouth(run.arrowsInFlight);
            if (now.length > 0) fired += 1;
            if (ahead && JSON.stringify(ahead) !== JSON.stringify(now)) wrong.push(run.ticksCompleted);
            ahead = atMouth(run.arrowForecast().step(run.state));
        });
        expect(fired).toBeGreaterThan(0);
        expect(wrong).toEqual([]);
    });
    it('starts from the solids the Button read, not from where a crusher went after it (a made-up room: no room has both)', () => {
        // L8 with its lower block taken out, a crusher there instead and the button in its way south, towards the player
        const rec = recording('l8-block-on-off');
        const level = atlasLevelSource()(8);
        const entities = level.entities.filter((e) => !['pushableblock', 'sandtrap', 'button'].includes(e.type));
        entities.push({ type: 'crusher', x: 112, y: 96, attrs: { tset: '-1' } }, { type: 'button', x: 128, y: 128, attrs: { tset: '0' } });
        const tape = { ...rec.tape, boot: { level: 8, x: 128, y: 160 }, tick_count: 20, inputs: [] };
        const fired = [];
        const ahead = [];
        walkRecording({ ...rec, tape }, true, (run) => {
            if (atMouth(run.arrowsInFlight).length > 0) fired.push(run.ticksCompleted);
            if (atMouth(run.arrowForecast().step(run.state)).length > 0) ahead.push(run.ticksCompleted + 1);
        }, (n) => (n === 8 ? { ...level, entities } : atlasLevelSource()(n)));
        expect(fired.length).toBeGreaterThan(0);
        expect(ahead).toEqual(fired);
    });
    it('named: a block still sliding is not carried along, so a forecast asked before the press shows no volley', () => {
        const rec = recording('l8-block-on-off');
        const on = presses(rec)[0][0];
        let ahead = null;
        walkRecording(rec, true, (run) => {
            if (run.ticksCompleted !== on - 5) return;
            const f = run.arrowForecast();
            ahead = Array.from({ length: 12 }, () => f.step(run.state).length);
        });
        expect(ahead).toEqual(Array(12).fill(0));
    });
});

describe('ARROWLAG — a new room', () => {
    it('reads no solid of the room before: the block on L8\'s button does not press one at the same place next door', () => {
        const rec = recording('l8-block-on-off');
        const on = presses(rec)[0][0];
        // L8's stairs stand beside the resting block and lead into L5, whose own button stands where L8's does (made up: no two real rooms do that)
        const source = atlasLevelSource();
        const [l8, l5] = [8, 5].map((n) => source(n));
        const door = { ...l8, entities: l8.entities.map((e) => (e.type === 'stairsup' ? { ...e, x: 80, y: 64, attrs: { ...e.attrs, to: '5', playerx: '80', playery: '32' } } : e)) };
        const next = { ...l5, entities: l5.entities.map((e) => (e.type === 'button' ? { ...e, x: 64, y: 48 } : e)) };
        const tape = { ...rec.tape, tick_count: on + 50,
            inputs: [{ key: 'left', from: 0, to: on + 25 }, { key: 'down', from: on + 25, to: on + 45 }] };
        let onButton = false;
        let arrived = null;
        const run = walkRecording({ ...rec, tape }, true, (r) => {
            if (r.level === 8) onButton = r.entities('pushables').get('pushableblock@112,48').rect.x === 64; // at rest on it to the end
            else arrived ??= r.ticksCompleted;
        }, (n) => ({ 8: door, 5: next }[n] ?? source(n)));
        expect([onButton, run.level]).toEqual([true, 5]);
        expect(run.entities('pushables').size).toBe(0);
        expect(run.arrowVolleys.some((v) => v.level === 8)).toBe(true);
        expect(run.arrowVolleys.filter((v) => v.t > arrived)).toEqual([]);
    });
});

describe('ARROWLAG — the digest', () => {
    it('up to the press, is the same ON and OFF but for the switch table: what a trap remembers is in no part of it', () => {
        const rec = recording('l8-block-on-off');
        const digests = (on) => {
            const out = [];
            walkRecording(rec, on, (run) => {
                const { globals, ...rest } = run.stateDigest({ parts: true }).parts;
                out.push([JSON.stringify(rest), globals]);
            });
            return out;
        };
        const before = presses(rec)[0][0] - 1;
        const [off, on] = [digests(false).slice(0, before), digests(true).slice(0, before)];
        expect(off.map((d) => d[0])).toEqual(on.map((d) => d[0]));
        expect(off[0][1]).not.toBe(on[0][1]);
    });
});
