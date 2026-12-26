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
import { atlasLevelSource } from './levelSource.js';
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
    it('no shipped flag is both a group\'s lock and a kill lock\'s (`tset` -1), so the two writers never meet', () => {
        const map = json(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'));
        const sets = { group: new Set(), kill: new Set() };
        const visit = (o, level) => {
            if (Array.isArray(o)) o.forEach((v) => visit(v, level));
            else if (o && typeof o === 'object') {
                if (['lock', 'wandlock', 'grasslock'].includes(o.type) && o.attrs) {
                    sets[Number(o.attrs.tset) < 0 ? 'kill' : 'group'].add(`${level}:${o.attrs.tag}`);
                }
                Object.values(o).forEach((v) => visit(v, level));
            }
        };
        map.levels.forEach((l, i) => visit(l, i));
        expect(Math.min(sets.group.size, sets.kill.size)).toBeGreaterThan(0);
        expect([...sets.group].filter((f) => sets.kill.has(f))).toEqual([]);
    });
});
