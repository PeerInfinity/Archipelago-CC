/**
 * ⛓ SEEDLING FIDELITY WANDLOCKS (`CONTACT_FIDELITY.lockFlagsEarned`) — a lock a group opens has its flag in the run's
 * `earnedClears`, as the game's table keeps it (the measured facts stand at the key).
 *
 * The game witness is ROCKLEAVE's recording of the L40 death (p4h, two agreeing runs): the button, the three wandlocks,
 * then a death that rebuilds the room and the way into L42. Both arms are pinned by name in every row.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { ROCKLEAVE_WITNESS_DIR, firstStreamDiff, rockLeaveTape } from './fidelityRockLeave.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { atlasLevelSource } from './levelSource.js';
import { ROLES, buildLevelWorld } from './levelWorld.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createTapeStepper, runTape } from './tapeRunner.js';

const KEY = 'lockFlagsEarned';
const ENV = 'SEEDLING_LOCK_FLAGS_EARNED';
const HERE = dirname(fileURLToPath(import.meta.url));
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const source = atlasLevelSource();
const key = (c) => `${c.level}:${c.tag}`;
const LOCKS = ['40:4', '40:5', '40:6'];
const BUTTON = '40:7';

/** The L40 tape on the model: the stream, and per observation index the flags `earnedClears` / `bankedClears` hold. */
const l40 = (on) => withContactFidelity({ [KEY]: on, responderStepAfterReaders: false }, () => {
    const earned = [];
    const banked = [];
    let run = null;
    const st = createTapeStepper(parseTape(JSON.stringify(rockLeaveTape('l40-death'))), { levelSource: source,
        onTick: (t, s, h, rn) => {
            run = rn;
            earned[t] = rn.earnedClears.map(key);
            banked[t] = rn.bankedClears.map(key);
        } });
    const stream = [];
    for (let r = st.next(); !r.done; r = st.next()) {
        const o = r.value.observation;
        stream.push([o.t, o.level, o.x, o.y]);
    }
    return { run, stream, earned, banked, rows: run.earnedClears };
});
const committed = (name, on) => withContactFidelity({ [KEY]: on },
    () => runTape(json(join(HERE, 'fixtures', 'tapes', `${name}.json`)), { levelSource: source }));

describe('fidelity WANDLOCKS — the key', () => {
    it('is the last one, OFF, and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(globalThis.process?.env?.[ENV] === '1');
        expect(CONTACT_FIDELITY_KEYS.at(-1)).toBe(KEY);
        expect(SOLVER_ENV_NAMES).toContain(ENV);
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe('fidelity WANDLOCKS — the L40 button and its three wandlocks, against the game', () => {
    const game = json(join(ROCKLEAVE_WITNESS_DIR, 'l40-death.json'));
    const gameAt = (flag) => game.flags.find((f) => f.cleared.includes(flag));
    const off = l40(false);
    const on = l40(true);
    const firstT = (rows, flag) => rows.findIndex((r) => r?.includes(flag));

    it('the game: the button\'s flag at 994, the three locks\' at 1095, and all of them kept to the end', () => {
        expect(game.runs).toBeGreaterThan(1);
        expect([BUTTON, ...LOCKS].map((f) => [gameAt(f).t, gameAt(f).exact]))
            .toEqual([[994, true], [1095, true], [1095, true], [1095, true]]);
        expect(game.flags.at(-1).t).toBe(1095);
        expect(game.cleared).toEqual(expect.arrayContaining([BUTTON, ...LOCKS]));
    });
    it('both arms walk the game\'s stream, and write the same locks on the same ticks', () => {
        expect(firstStreamDiff(game.stream, off.stream)).toBe(null);
        expect(firstStreamDiff(game.stream, on.stream)).toBe(null);
        expect(on.run.lockWrites).toEqual(off.run.lockWrites);
    });
    it('ON lists each lock from its own write, once; that write is one update before the game (not this key\'s)', () => {
        for (const f of LOCKS) {
            const rows = on.rows.filter((r) => key(r) === f);
            const write = on.run.lockWrites.find((w) => key(w.flag) === f);
            expect(rows).toEqual([{ level: 40, tag: write.flag.tag, by: write.id, t: write.t }]);
            // the button's offset is the label's, one; the lock's is one more: `responderStepAfterReaders`, OFF
            expect([gameAt(BUTTON).t - firstT(on.earned, BUTTON), gameAt(f).t - firstT(on.earned, f)]).toEqual([1, 2]);
        }
    });
    it('the death rebuilds the room and empties the bank: ON the flags stay listed as in the game, OFF no list has them', () => {
        const end = game.stream.length - 1;
        const death = on.run.playerDeaths.at(-1);
        expect(death.level).toBe(40);
        for (const f of LOCKS) {
            expect(off.banked.some((b) => b?.includes(f))).toBe(true);
            expect([off.banked[end], on.banked[end]].some((b) => b.includes(f))).toBe(false);
            expect(off.earned.some((e) => e?.includes(f))).toBe(false);
            expect(on.earned.slice(firstT(on.earned, f)).every((e) => e.includes(f))).toBe(true);
        }
        expect(on.earned[end].slice().sort()).toEqual([...off.earned[end], ...LOCKS].sort());
    });
});

describe('fidelity WANDLOCKS — which lock writes make a row', () => {
    const added = (name) => {
        const off = committed(name, false);
        const on = committed(name, true);
        const { earnedClears: a, ...restOff } = off;
        const { earnedClears: b, ...restOn } = on;
        expect(restOn).toEqual(restOff);
        expect(b.filter((r) => a.some((q) => key(q) === key(r)))).toEqual(a);
        return { rows: b.filter((r) => !a.some((q) => key(q) === key(r))).map(key), writes: on.lockWrites };
    };
    it('a lock held open to the end is listed', () => {
        const { rows, writes } = added('l71-hold-102-open');
        expect(writes.map((w) => w.value)).toEqual([false]);
        expect(rows).toEqual(writes.map((w) => key(w.flag)));
    });
    it('a lock that shut again is not: the game wrote its flag back', () => {
        const { rows, writes } = added('l71-button-lock');
        expect(writes.map((w) => w.value)).toEqual([false, true]);
        expect(rows).toEqual([]);
    });
    it('a flag staged off before the run is not the run\'s', () => {
        const { rows, writes } = added('f6-l20-reentry');
        const staged = json(join(HERE, 'fixtures', 'tapes', 'f6-l20-reentry.json')).persistence.map(key);
        expect(writes.map((w) => staged.includes(key(w.flag)))).toEqual([true]);
        expect(rows).toEqual([]);
    });
    /** The map's locks: `{level, tag, type, id}` by whether a group (`tset` 0 or more) or a kill count opens them. */
    const map = json(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'));
    const lockRows = map.levels.flatMap((l) => l.entities.filter((e) => ['lock', 'wandlock', 'grasslock'].includes(e.type))
        .map((e) => ({ level: l.level, tag: Number(e.attrs.tag), group: Number(e.attrs.tset) >= 0, type: e.type, id: `${e.type}@${e.x},${e.y}` })));
    it('no shipped flag is both a group\'s lock and a kill lock\'s (`tset` -1), and none is untagged', () => {
        const group = lockRows.filter((r) => r.group).map(key);
        const kill = lockRows.filter((r) => !r.group).map(key);
        expect(Math.min(group.length, kill.length)).toBeGreaterThan(0);
        expect(group.filter((f) => kill.includes(f))).toEqual([]);
        expect(lockRows.filter((r) => r.tag < 0)).toEqual([]);
    });
    it('every class: a group\'s lock is built standing with its flag off, a kill lock is not built', () => {
        const standing = (r) => (buildLevelWorld(map.levels[r.level], { roles: ROLES, cleared: [r.tag] }).activators ?? [])
            .some((a) => a.id === r.id);
        expect(new Set(lockRows.filter((r) => r.group).map((r) => r.type))).toEqual(new Set(['lock', 'wandlock', 'grasslock']));
        expect(lockRows.filter((r) => standing(r) !== r.group)).toEqual([]);
    });
});

describe('fidelity WANDLOCKS — the JS page: L15\'s button lock is shut at every entry, its flag off or not', () => {
    const GAME = json(join(HERE, '..', 'flashPanel', 'games', 'seedling.json'));
    const MAP = json(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'));
    const BUTTON_AT = [15, 112, 32];
    const LOCK = 'lock@128,48';
    const page = (on, body) => withContactFidelity({ [KEY]: on }, () => {
        const rt = createJsRuntime();
        rt.game.configure(JSON.stringify({ classes: GAME.classes, state_properties: GAME.state_properties }));
        rt.setVanilla(MAP);
        const hold = (keys, n, until = () => false) => {
            for (let i = 0; i < n; i += 1) {
                const out = rt.tick(new Set(keys));
                if (until(out)) return out;
            }
            return null;
        };
        const enter = (level, x, y) => {
            rt.queueItems([{ class: 'game', property: 'menu', value: false },
                { invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
            rt.tick();
        };
        const state = () => ({ level: rt.run.level, open: [...rt.run.openActivators].includes(LOCK),
            off: JSON.parse(rt.game.botStatus()).persistence_cleared.map(key).includes('15:0'),
            listed: rt.run.earnedClears.map(key).includes('15:0') });
        return body({ rt, hold, enter, state });
    });
    for (const on of [false, true]) {
        it(`${on ? 'ON' : 'OFF'}: left open, the flag is carried; the next boot and a walk out and back find it shut`, () => {
            page(on, ({ hold, enter, state }) => {
                enter(...BUTTON_AT);
                hold([], 110);
                expect(state()).toEqual({ level: 15, open: true, off: true, listed: on });
                enter(15, 48, 64);
                hold([], 120);
                expect(state()).toEqual({ level: 15, open: false, off: true, listed: false });
                expect(hold(['left'], 60, (o) => o.crossing)).not.toBe(null);
                expect(state().level).toBe(14);
                hold([], 5);
                expect(hold(['left'], 60, (o) => o.crossing)).not.toBe(null);
                expect(state()).toEqual({ level: 15, open: false, off: true, listed: false });
            });
        });
        it(`${on ? 'ON' : 'OFF'}: shut again in the same run, by a step off or on the way to a drowning, the flag leaves the list`, () => {
            page(on, ({ rt, hold, enter, state }) => {
                enter(...BUTTON_AT);
                hold([], 110);
                expect(hold(['down', 'left'], 150, (o) => o.death)).not.toBe(null);
                expect(rt.run.lockWrites.map((w) => w.value)).toEqual([false, true]);
                expect(state()).toEqual({ level: 15, open: false, off: false, listed: false });
                enter(15, 48, 64);
                expect(state()).toEqual({ level: 15, open: false, off: false, listed: false });
            });
        });
    }
});
