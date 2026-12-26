/**
 * ⛓ SEEDLING FIDELITY BURNLEAVE (`CONTACT_FIDELITY.treeLeftMidBurn`) — a tree left while it burns is whole again on
 * return, its flag unwritten; a door ON the burn's last update writes the entered room's slot; a death there its own.
 *
 * GAME ROWS: `fixtures/burnleave-witness/` (p4h, two fresh pages per shape, `probe-seedling-rock-leave.mjs --topic=burn
 * --record`).
 * MUTANTS THIS FILE KILLS: the settle asked after the build; the write on the last update kept in the room left, or sent
 * astray for a death; the ledger row of a cut burn kept; either key doing the other's work.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { BURNLEAVE_TAPES, BURNLEAVE_WITNESS_DIR, burnLeaveModel, burnLeaveTape } from './fidelityBurnLeave.js';
import { ROCKLEAVE_TAPES, firstStreamDiff, rockLeaveModel, rockLeaveTape } from './fidelityRockLeave.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource } from './levelSource.js';
import { solidsSkinView } from './seedlingSolidsSkin.js';
import { soundCueView, stepSoundCues } from './seedlingSoundCues.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { runTape } from './tapeRunner.js';

const KEY = 'treeLeftMidBurn';
const ENV = 'SEEDLING_TREE_LEFT_MID_BURN';
const NAMES = Object.keys(BURNLEAVE_TAPES);
const KNOWN = NAMES.filter((n) => BURNLEAVE_TAPES[n].known);
const SOURCE = atlasLevelSource();
const game = (name) => JSON.parse(readFileSync(join(BURNLEAVE_WITNESS_DIR, `${name}.json`), 'utf8'));
const model = (name, on, more = {}) => withContactFidelity({ [KEY]: on, ...more },
    () => burnLeaveModel(burnLeaveTape(name), BURNLEAVE_TAPES[name]));
/** A live run over a shape's own keys, up to its first room change (or `ticks`), `each(run)` after every tick. */
const walk = (name, ticks = Infinity, each = () => {}) => {
    const { boot, runs } = BURNLEAVE_TAPES[name];
    const run = createLevelRun({ levelSource: SOURCE, boot, noclip: false, noDamage: true,
        grants: [{ level: boot.level, items: ['fire'] }] });
    const keys = runs.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k)));
    let t = 0;
    for (; t < keys.length && t < ticks; t += 1) {
        run.advance(keys[t]);
        each(run, t);
        if (ticks === Infinity && run.level !== boot.level) break;
    }
    return { run, rest: keys.slice(t + 1) };
};
const keysOf = (rows) => rows.map((c) => `${c.level}:${c.tag}`).sort();

describe('fidelity BURNLEAVE — the key', () => {
    it('stands before `lockFlagsEarned`, OFF, and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(globalThis.process?.env?.[ENV] === '1');
        expect(CONTACT_FIDELITY_KEYS.at(-2)).toBe(KEY);
        expect(SOLVER_ENV_NAMES).toContain(ENV);
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe('fidelity BURNLEAVE — the game witnesses replay on the model', () => {
    it('every shape has its recording, of this tape, on more than one page', () => {
        for (const n of NAMES) {
            expect(existsSync(join(BURNLEAVE_WITNESS_DIR, `${n}.json`)), n).toBe(true);
            expect(game(n).runs, n).toBeGreaterThan(1);
            expect(game(n).tape, n).toEqual(JSON.parse(JSON.stringify(burnLeaveTape(n))));
        }
    });

    for (const name of NAMES.filter((n) => !KNOWN.includes(n))) {
        it(`${name}: ON, every observation and the flags at the end are the game's`, () => {
            const w = game(name);
            const on = model(name, true);
            expect(firstStreamDiff(w.stream, on.stream)).toBe(null);
            expect(on.cleared).toEqual(w.cleared);
        });
    }

    it('a KNOWN difference, ON and OFF: an untagged tree is rebuilt after a finished burn, and the model keeps it gone', () => {
        expect(KNOWN).toEqual(['untagged-late']);
        const w = game('untagged-late');
        for (const on of [true, false]) {
            const m = model('untagged-late', on);
            expect(m.cleared).toEqual(w.cleared);
            const diff = firstStreamDiff(w.stream, m.stream);
            // back in the room, on the tree's cell: the game's player is stopped, the model's walks in
            expect(diff.game[1]).toBe(BURNLEAVE_TAPES['untagged-late'].boot.level);
            expect(diff.game[0]).toBeGreaterThan(w.crossing);
            expect(diff.model[3]).toBeGreaterThan(diff.game[3]);
        }
    });

    it('OFF is wrong on every cut burn and on no finished one', () => {
        const wrong = NAMES.filter((n) => !KNOWN.includes(n)).filter((name) => {
            const w = game(name);
            const off = model(name, false);
            return firstStreamDiff(w.stream, off.stream) !== null || JSON.stringify(off.cleared) !== JSON.stringify(w.cleared);
        });
        expect(wrong).toEqual(NAMES.filter((n) => !KNOWN.includes(n) && !/first-after|late|death-same-update/.test(n)));
    });

    it('the game says when: a cut burn writes nothing at its crossing, a door on the last update writes the room entered', () => {
        const at = (name) => {
            const w = game(name);
            return w.flags.filter((f) => f.t <= w.crossing).at(-1).cleared;
        };
        expect(['l24-early', 'l24-last-before', 'l44-early', 'l44-last-before', 'untagged-early'].map(at)).toEqual([[], [], [], [], []]);
        expect(at('l24-same-update')).toEqual(['23:0']);
        expect(at('l44-same-update')).toEqual(['87:0']);
        expect(at('untagged-same-update')).toEqual(['22:29']);
        expect(at('l24-first-after')).toEqual(['24:0']);
        expect(at('l44-first-after')).toEqual(['44:0']);
        expect(['death-early', 'death-last-before', 'death-same-update', 'death-first-after'].map((n) => game(n).cleared))
            .toEqual([[], [], ['44:0'], ['44:0']]);
        for (const g of ['l24', 'l44']) {
            expect(game(`${g}-same-update`).crossing).toBe(game(`${g}-last-before`).crossing + 1);
            expect(game(`${g}-first-after`).crossing).toBe(game(`${g}-same-update`).crossing + 1);
        }
    });
});

describe('fidelity BURNLEAVE — the statue of L87, on the game', () => {
    it('its slot written from the door: it is gone on that first arrival and on the next; not written: its body stops the player', () => {
        const west = (w, from, to = Infinity) => Math.min(...w.stream.filter((o) => o[1] === 87 && o[0] >= from && o[0] < to).map((o) => o[2]));
        const gone = game('statue-gone');
        expect(gone.cleared).toEqual(['87:0']);
        const back = gone.stream.find((o) => o[0] > gone.crossing && o[1] === 44)[0];
        const whole = west(game('statue-whole'), 0);
        expect(whole).toBeGreaterThan(208 + 8);
        expect(west(gone, gone.crossing, back)).toBeLessThan(208);
        expect(west(gone, back)).toBeLessThan(208);
    });
});

describe('fidelity BURNLEAVE — the two keys are apart', () => {
    it('a burn is this key\'s alone, a break `rockLeftMidBreak`\'s alone', () => {
        for (const n of ['l24-early', 'l44-same-update', 'death-early']) {
            const pick = (m) => JSON.stringify([m.stream, m.cleared, m.burns]);
            for (const on of [true, false]) {
                expect(pick(model(n, on, { rockLeftMidBreak: false })), n).toBe(pick(model(n, on, { rockLeftMidBreak: true })));
            }
            expect(pick(model(n, true)), n).not.toBe(pick(model(n, false)));
        }
        for (const n of ['l16-early', 'l16-same-update']) {
            const rock = (on, burn) => JSON.stringify(withContactFidelity({ rockLeftMidBreak: on, [KEY]: burn },
                () => rockLeaveModel(rockLeaveTape(n), ROCKLEAVE_TAPES[n])));
            for (const on of [true, false]) expect(rock(on, true), n).toBe(rock(on, false));
            expect(rock(true, true), n).not.toBe(rock(false, true));
        }
    });
});

describe('fidelity BURNLEAVE — the readers', () => {
    const tree = BURNLEAVE_TAPES['l24-early'].rock;

    it('ON: a cut burn leaves `treeBurns` and the ledger; burned again and finished, both hold it once', () => {
        const cut = model('l24-early', true);
        expect(cut.burns.map((b) => b.id)).toEqual([tree]);
        expect(cut.burns[0].t).toBeGreaterThan(cut.transitions[1].t);
        withContactFidelity({ [KEY]: true }, () => {
            const { run } = walk('l24-early');
            expect(run.level).toBe(23);
            expect(run.treeBurns).toEqual([]);
            expect(run.earnedClears).toEqual([]);
        });
    });

    it('the write on the last update: L23 reads nothing at its slot (reported, not built); L87 is built without its statue', () => {
        withContactFidelity({ [KEY]: true }, () => {
            const { run } = walk('l24-same-update');
            expect(run.earnedClears.map((c) => [c.level, c.tag, c.by])).toEqual([[23, 0, 'burnabletree (L24 -> L23)']]);
            expect(run.unreadRoomWrites.map((u) => [u.level, u.tag, u.by, u.from])).toEqual([[23, 0, tree, 24]]);
            // a later solve that declares the game's table boots the room, and still refuses a clear no writer explains
            const staged = (tag) => createLevelRun({ levelSource: SOURCE, boot: { level: 23, x: 48, y: 32 }, noclip: false,
                noDamage: true, persistence: [{ level: 23, tag }] });
            expect(staged(0).level).toBe(23);
            expect(() => staged(9)).toThrow(/no entity in this level reads/);
            const statue = (r) => r.world.solids.some((s) => s.x === 208 && s.y === 224);
            const [whole, astray] = ['l44-last-before', 'l44-same-update'].map((n) => walk(n).run);
            expect([whole.level, astray.level]).toEqual([87, 87]);
            expect([statue(whole), statue(astray)]).toEqual([true, false]);
            expect(keysOf(astray.earnedClears)).toEqual(['87:0']);
        });
    });

    it('the statue\'s response is the key\'s: OFF, a build of L87 with that flag is refused, as before', () => {
        const boot = () => createLevelRun({ levelSource: SOURCE, boot: { level: 87, x: 448, y: 272 }, noclip: false, noDamage: true,
            persistence: [{ level: 87, tag: 0 }] });
        expect(withContactFidelity({ [KEY]: true }, boot).level).toBe(87);
        expect(() => withContactFidelity({ [KEY]: false }, boot)).toThrow(/adnanchar/);
    });

    it('the page\'s sound and picture: the second fire sounds again, and the tree is drawn whole on return', () => {
        const heard = (on) => withContactFidelity({ [KEY]: on }, () => {
            let state = null;
            const at = [];
            const drawn = [];
            walk('l24-early', 1e9, (run, t) => {
                const out = stepSoundCues(state, soundCueView(run), t);
                state = out.state;
                if (out.cues.some((c) => c.set === 'Burn')) at.push(t);
                if (run.level === 24 && run.transitions.length === 2) drawn.push(solidsSkinView(run)?.trees.map((x) => x.k) ?? null);
            });
            return { at, first: drawn[0] };
        });
        const on = heard(true);
        expect(on.at).toHaveLength(2);
        expect(on.first).toEqual([null]);
        expect(heard(false).at).toHaveLength(1);
    });
});

describe('fidelity BURNLEAVE — OFF is what shipped before', () => {
    it('a burn no crossing cuts: ON and OFF are one run', () => {
        const tape = parseTape(JSON.stringify(burnLeaveTape('l24-late')));
        const out = [true, false].map((on) => JSON.stringify(withContactFidelity({ [KEY]: on },
            () => runTape(tape, { levelSource: SOURCE }))));
        expect(out[0]).toBe(out[1]);
    });
});
