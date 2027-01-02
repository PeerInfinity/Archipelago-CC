/**
 * ⛓ SEEDLING FIDELITY TOTEMRESTART (`CONTACT_FIDELITY.totemWakeRestart`) — a death in L43 after the Totem Boss has woken
 * restarts the player in his arena, at the point his wake writes (`Enemies/BossTotem.as:198`, `:296`).
 *
 * GAME ROWS: `fixtures/totemrestart-witness/` (p4h, two fresh pages per shape, `probe-seedling-totem-restart.mjs
 * --record`), on the rooms the model replays here; the shapes are `fidelityTotemRestart.js`.
 * MUTANTS RUN: without the write inside the Wand's rock span, `awake` is red; without the write on a live tick, `trap-awake`
 * and `return` are; with the parts' gate always open, `trap-no-part` is. Writing on every update of a woken boss changes
 * nothing here: no other write to the pair happens in his room.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BOSS_TOTEM } from './bossTotem.js';
import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS } from './contactFidelity.js';
import { TOTEM_RESTART_KEY as KEY, TOTEM_RESTART_PAGE, TOTEM_RESTART_SHAPES, replayTotemRestart, stageTotemRestart,
    totemRestartRooms, totemRestartTape } from './fidelityTotemRestart.js';
import { recordedL25Ids } from './fidelityL25ApItem.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const ENV = 'SEEDLING_TOTEM_WAKE_RESTART';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const expectedId = recordedL25Ids(ROOT);
const NAMES = Object.keys(TOTEM_RESTART_SHAPES);
/** The shapes whose player dies after a wake, and those whose boss never wakes. */
const WOKEN = ['awake', 'trap-awake', 'return'];
const ASLEEP = ['asleep', 'trap-no-part'];
const PAIR = [BOSS_TOTEM.playerPosSet.x, BOSS_TOTEM.playerPosSet.y];
const STAND = { x: PAIR[0] + 8, y: PAIR[1] + 8 };

const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures/totemrestart-witness', `${name}.json`), 'utf8'));
/**
 * The game's rows in the model's shape: `[t, level, x, y, hits, pairX, pairY]` from the first tick on. The model spends a
 * tick's frozen span inside the tick, so a pair the game wrote later under the same tick (`within`) is that tick's.
 */
const gameRows = (rec) => {
    const at = new Map(rec.stream.map((r) => [r[0], r]));
    const late = new Map(rec.within.map(([t, ...p]) => [t, p]));
    return rec.samples.map(([t, hits, ...p]) => [...at.get(t), hits, ...(late.get(t) ?? p)]);
};
const rooms = new Map();
const roomsOf = (name) => {
    if (!rooms.has(name)) rooms.set(name, totemRestartRooms(name, ROOT));
    return rooms.get(name);
};
const replays = new Map();
const model = (name, on) => {
    const k = `${name}:${on}`;
    if (!replays.has(k)) replays.set(k, replayTotemRestart(name, roomsOf(name).source, on));
    return replays.get(k);
};
/** The first tick `pick` of the game's row and of the model's differ, or null. */
const firstDiff = (name, on, pick) => gameRows(recording(name))
    .find((g) => JSON.stringify(pick(g)) !== JSON.stringify(pick(model(name, on).rows[g[0]])))?.[0] ?? null;
const whole = (r) => r;
const player = (r) => r.slice(0, 5);
const pair = (r) => r.slice(5);

describe('fidelity TOTEMRESTART — the key', () => {
    it('is the last key but the later slices\', ships ON, and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(process.env[ENV] !== '0');
        expect(CONTACT_FIDELITY_KEYS.slice(CONTACT_FIDELITY_KEYS.indexOf(KEY) + 1)).toEqual(['blockStopsOnSandTrap', 'podHoldsPlayer', 'blockStopsOnOtherEnemies', 'treeLeftMidBurn', 'lockFlagsEarned', 'rockFallPlayerHitTimer', 'pickupSpanDrillIceTurret', 'pickupTextClock', 'lavaTrapTongue', 'pickupTextlessHitTimer', 'freezeIceTimer', 'freezeSwordWindow', 'arrowTrapBlockLag', 'fireWandUse', 'plainFirePush', 'plainWeaponFreeze', 'plainWeaponRoomEnd', 'pickupTouchRelease']);
        expect(SOLVER_ENV_NAMES).toContain(ENV);
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe('fidelity TOTEMRESTART — the recordings', () => {
    it.each(NAMES)('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const rec = recording(name);
        const tape = totemRestartTape(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([TOTEM_RESTART_PAGE, expectedId(TOTEM_RESTART_SHAPES[name].set, rec.set_id, rec.stream, (set) => stageTotemRestart(name, set)), 2, true]);
        expect(rec.samples.map(([t]) => t)).toEqual(Array.from({ length: tape.tick_count }, (_, i) => i + 1));
    });
    it('every shape is a woken one or an asleep one', () => {
        expect([...WOKEN, ...ASLEEP].sort()).toEqual([...NAMES].sort());
    });
});

describe('fidelity TOTEMRESTART — the game against both arms', () => {
    it.each(NAMES)('%s, ON: the game at every tick, its restart point included', (name) => {
        expect(firstDiff(name, true, whole)).toBe(null);
        expect(model(name, true).deaths.length).toBeGreaterThan(0);
    });
    it.each(ASLEEP)('%s, OFF: the same run; a sleeping boss writes nothing, and the death restarts at the entry', (name) => {
        const [on, off] = [model(name, true), model(name, false)];
        expect(off).toEqual(on);
        expect(on.wakes).toEqual([]);
        const { x, y } = TOTEM_RESTART_SHAPES[name].boot;
        expect(on.deaths.map((d) => d.respawn)).toEqual(on.deaths.map(() => ({ x: x + 8, y: y + 8 })));
    });
    it.each(WOKEN)('%s, OFF: the restart point is wrong from the wake, and the player from the death', (name) => {
        const on = model(name, true);
        expect(firstDiff(name, false, pair)).toBe(on.wakes[0]);
        expect(firstDiff(name, false, player)).toBe(on.deaths[0].t);
        expect(model(name, false).deaths[0]).toMatchObject({ t: on.deaths[0].t, source: on.deaths[0].source });
        expect(on.deaths.map((d) => d.respawn)).toEqual(on.deaths.map(() => STAND));
    });
    it('awake alone wakes him inside a frozen span: the game writes the pair under that tick, the others at a tick', () => {
        const { wakes } = model('awake', true);
        expect(recording('awake').within).toEqual([[wakes[0], ...PAIR]]);
        for (const name of NAMES.filter((n) => n !== 'awake')) expect([name, recording(name).within]).toEqual([name, []]);
    });
    it('awake: the boss of the rebuilt room wakes again, and the second death restarts at the same place', () => {
        const { deaths, wakes } = model('awake', true);
        expect(deaths.length).toBeGreaterThan(1);
        expect(deaths.slice(0, wakes.length - 1).map((d, i) => wakes[i + 1] > d.t)).not.toContain(false);
    });
    it('trap-awake and trap-no-part press the same keys in the same room: only the wake moves the restart', () => {
        const [a, b] = ['trap-awake', 'trap-no-part'].map(totemRestartTape);
        expect([a.inputs, a.boot]).toEqual([b.inputs, b.boot]);
        expect(model('trap-awake', true).deaths[0].t).toBe(model('trap-no-part', true).deaths[0].t);
    });
    it('return: the door out writes the next room\'s own pair, the door back the entry\'s, and the new wake his', () => {
        const rows = gameRows(recording('return'));
        const { transitions: [out, back], wakes } = model('return', true);
        const at = (t) => pair(rows.find((r) => r[0] === t));
        const { x, y } = TOTEM_RESTART_SHAPES.return.boot;
        expect(at(out[0] - 1)).toEqual(PAIR);
        expect(at(out[0])).not.toEqual(PAIR);
        expect(at(back[0])).toEqual([x, y]);
        expect(at(wakes[1])).toEqual(PAIR);
    });
});
