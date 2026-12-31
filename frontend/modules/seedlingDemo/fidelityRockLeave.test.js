/**
 * ⛓ SEEDLING FIDELITY ROCKLEAVE (`CONTACT_FIDELITY.rockLeftMidBreak`) — a rock whose break a crossing cuts is whole
 * again on re-entry, its flag unwritten; a crossing ON `endAnim`'s update writes the destination's slot.
 *
 * GAME ROWS: `fixtures/rockleave-witness/` (p4h, two fresh pages per shape, `probe-seedling-rock-leave.mjs --record`).
 * MUTANTS THIS FILE KILLS: the settle asked after the build; `astray` never taken (the source room's slot kept); the
 * teleporter clause given to a death; the finished rock's shared flag dropped with the cut one's.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { ROCKLEAVE_TAPES, ROCKLEAVE_WITNESS_DIR, checksOf, deliveredRooms, firstStreamDiff, rockLeaveModel,
    rockLeaveTape } from './fidelityRockLeave.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { planLevelSetChunks } from './levelSetValidator.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource } from './levelSource.js';
import { runTape } from './tapeRunner.js';
import { parseTape } from './tapeFormat.js';

const KEY = 'rockLeftMidBreak';
/** ON, as the game plays it (⚖ the maintainer 2026-12-23). */
const SHIPPED = true;
const ENV = 'SEEDLING_ROCK_LEFT_MID_BREAK';
const NAMES = Object.keys(ROCKLEAVE_TAPES);
const game = (name) => JSON.parse(readFileSync(join(ROCKLEAVE_WITNESS_DIR, `${name}.json`), 'utf8'));
const model = (name, on) => withContactFidelity({ [KEY]: on }, 
    () => rockLeaveModel(rockLeaveTape(name), ROCKLEAVE_TAPES[name]));
const SOURCE = atlasLevelSource();
const start = (boot, source = SOURCE) => createLevelRun({ levelSource: source, boot, noclip: false, noDamage: true,
    grants: [{ level: boot.level, items: ['sword'] }] });
const hold = (run, keys, n) => { for (let i = 0; i < n; i += 1) run.advance(new Set(keys)); };
/** L16's swing from above the rock and the crossing `wait` ticks later (`fidelityRockLeave.leaveL16`). */
const leaveL16 = (run, wait) => {
    hold(run, ['down'], 20); hold(run, ['primary'], 1); hold(run, [], wait); hold(run, ['right', 'down'], 3);
    expect(run.level).toBe(17);
};
const keysOf = (rows) => rows.map((c) => `${c.level}:${c.tag}`).sort();

describe('fidelity ROCKLEAVE — the key', () => {
    it('stands before `totemWakeRestart`, its default is the shipped one, and its env name is in the solver\'s table (sorted, unique)', () => {
        const env = globalThis.process?.env?.[ENV];
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(env === undefined ? SHIPPED : env === '1');
        expect(CONTACT_FIDELITY_KEYS.slice(CONTACT_FIDELITY_KEYS.indexOf(KEY) + 1)).toEqual(['totemWakeRestart', 'blockStopsOnSandTrap', 'podHoldsPlayer', 'blockStopsOnOtherEnemies', 'treeLeftMidBurn', 'lockFlagsEarned', 'rockFallPlayerHitTimer', 'pickupSpanDrillIceTurret', 'pickupTextClock', 'lavaTrapTongue', 'pickupTextlessHitTimer', 'freezeIceTimer', 'freezeSwordWindow', 'arrowTrapBlockLag', 'fireWandUse', 'plainFirePush', 'plainWeaponFreeze', 'plainWeaponRoomEnd', 'pickupTouchRelease']);
        expect(SOLVER_ENV_NAMES).toContain(ENV);
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe('fidelity ROCKLEAVE — the game witnesses replay on the model', () => {
    for (const name of NAMES) {
        it(`${name}: ON, every observation and the flags at the end are the game's`, () => {
            const w = game(name);
            expect(w.runs).toBeGreaterThan(1);
            expect(w.tape ?? null).toEqual(ROCKLEAVE_TAPES[name].fixture ? null : JSON.parse(JSON.stringify(rockLeaveTape(name))));
            const on = model(name, true);
            expect(firstStreamDiff(w.stream, on.stream)).toBe(null);
            expect(on.cleared).toEqual(w.cleared);
        });
    }

    it('OFF is wrong on every cut break and on no finished one', () => {
        const wrong = NAMES.filter((name) => {
            const w = game(name);
            const off = model(name, false);
            return firstStreamDiff(w.stream, off.stream) !== null || JSON.stringify(off.cleared) !== JSON.stringify(w.cleared);
        });
        expect(wrong).toEqual(NAMES.filter((n) => !/first-after|late/.test(n)));
    });

    it('the game says when: a cut break writes nothing at its crossing, one on the last update writes the room entered', () => {
        const at = (name) => {
            const w = game(name);
            return w.flags.filter((f) => f.t <= w.crossing).at(-1).cleared;
        };
        expect(at('l16-early')).toEqual([]);
        expect(at('l16-last-before')).toEqual([]);
        expect(at('l16-same-update')).toEqual(['17:3']);
        expect(at('l16-first-after')).toEqual(['16:3']);
        expect(at('l92-last-before')).toEqual([]);
        expect(at('l92-same-update')).toEqual(['86:29']);
        expect(at('l92-first-after')).toEqual(['91:29']);
        expect(game('l16-same-update').crossing).toBe(game('l16-last-before').crossing + 1);
        expect(game('l16-first-after').crossing).toBe(game('l16-same-update').crossing + 1);
    });
});

describe('fidelity ROCKLEAVE — the readers', () => {
    const id = 'breakablerock@96,64';

    it('ON: a cut break leaves `rocksBroken` and the ledger; broken again and finished, both hold it once', () => {
        const cut = model('l16-last-before', true);
        withContactFidelity({ [KEY]: true }, () => {
            expect(cut.rocks.map((r) => r.id)).toEqual([id]);
            expect(cut.rocks[0].hitTick).toBeGreaterThan(cut.transitions[1].t);
            const run = start({ level: 16, x: 104, y: 48 });
            leaveL16(run, 0);
            expect(run.rocksBroken).toEqual([]);
            expect(run.earnedClears).toEqual([]);
        });
    });

    it('the write on the last update: nothing in the entered room reads it, so it is reported and not built', () => {
        withContactFidelity({ [KEY]: true }, () => {
            const run = start({ level: 16, x: 104, y: 48 });
            leaveL16(run, 5);
            expect(run.earnedClears.map((c) => [c.level, c.tag, c.by])).toEqual([[17, 3, 'breakablerock (L16 -> L17)']]);
            expect(run.unreadRoomWrites.map((u) => [u.level, u.tag, u.by, u.from])).toEqual([[17, 3, id, 16]]);
            // a later solve that declares the game's table boots the room (the same provenance), and still
            // refuses a clear no writer explains
            const staged = (tag) => createLevelRun({ levelSource: SOURCE, boot: { level: 17, x: 48, y: 48 }, noclip: false,
                noDamage: true, persistence: [{ level: 17, tag }] });
            expect(staged(3).level).toBe(17);
            expect(() => staged(9)).toThrow(/no entity in this level reads/);
        });
    });

    it('…and where an entity of the entered room carries the tag, the room is built without it, and the row stays', () => {
        const withRock = (n) => {
            const rec = SOURCE(n);
            return n !== 17 ? rec : { ...rec, entities: [...rec.entities,
                { ...SOURCE(16).entities.find((e) => e.type === 'breakablerock' && Number(e.attrs.tag) === 3), x: 96, y: 48 }] };
        };
        withContactFidelity({ [KEY]: true }, () => {
            const has = (run) => run.world.solids.some((s) => s.rockId === 'breakablerock@96,48');
            const cut = start({ level: 16, x: 104, y: 48 }, withRock);
            leaveL16(cut, 4);
            expect(has(cut)).toBe(true);
            const astray = start({ level: 16, x: 104, y: 48 }, withRock);
            leaveL16(astray, 5);
            expect(has(astray)).toBe(false);
            expect(keysOf(astray.earnedClears)).toEqual(['17:3']);
        });
    });

    it('a crossing on the last update into a room whose slot is a check: the game counts it and builds no item', () => {
        // L74's light pole writes its own slot in the same frame, so the page's one report slot never shows the check:
        // the host's reconcile sends it at the next live clear. L3 into L11: the walk goes through the chest's place.
        const l73 = game('l73-same-update');
        expect(l73.cleared).toEqual(['74:0']);
        expect(checksOf(l73.reports, l73.flags)).toEqual([]);
        const next = game('l73-next-clear');
        expect(next.cleared).toEqual(['73:0', '74:0']);
        expect(checksOf(next.reports, next.flags).map((c) => [c.playerLevel, c.location, c.at]))
            .toEqual([[73, 'Level 074 - Darkshield', 'reconcile']]);
        const [l3, late] = ['l3-same-update', 'l3-late'].map(game);
        expect(l3.cleared).toEqual(['11:0']);
        expect(checksOf(l3.reports, l3.flags).map((c) => [c.t, c.location, c.at])).toEqual([[l3.crossing, 'Level 011 - Chest', 'live']]);
        expect(late.cleared).toEqual(['3:0']);
        expect(l3.stream.at(-1)[3]).toBeGreaterThan(late.stream.at(-1)[3]);
    });

    it('the JS page, ON: that check goes out once, at the crossing; OFF: the item is there and nothing is sent', () => {
        const APP = JSON.parse(readFileSync(new URL('../flashPanel/games/seedling.json', import.meta.url), 'utf8'));
        const play = (name, on) => withContactFidelity({ [KEY]: on }, () => {
            const reports = [];
            let t = 0;
            const rt = createJsRuntime({ onStateChanged: (p, v) => { if (p === 'pendingCheck') reports.push([t, null, v]); } });
            rt.game.configure({ classes: APP.classes, state_properties: APP.state_properties, path_reads: APP.path_reads });
            rt.tick();
            for (const c of planLevelSetChunks(deliveredRooms().set).chunks) rt.game.botLoadLevels(JSON.stringify(c));
            const { boot, runs } = ROCKLEAVE_TAPES[name];
            rt.queueItems([{ class: 'game', property: 'menu', value: false }, { class: 'Main', property: 'hasSword', value: true },
                { invocation: 'new_instance', className: 'Game', args: [boot.level, boot.x, boot.y] }]);
            rt.tick();
            for (const [keys, n] of runs) for (let i = 0; i < n; i += 1) { t += 1; rt.tick(new Set(keys)); }
            return checksOf(reports).map((c) => [c.t, c.location]);
        });
        const at = (name) => game(name).crossing;
        expect(play('l73-same-update', true)).toEqual([[at('l73-same-update'), 'Level 074 - Darkshield']]);
        expect(play('l73-same-update', false)).toEqual([]);
        expect(play('l3-same-update', true)).toEqual([[at('l3-same-update'), 'Level 011 - Chest']]);
        // OFF the item stands, and the walk down takes it
        const [taken, ...more] = play('l3-same-update', false);
        expect(more).toEqual([]);
        expect(taken[0]).toBeGreaterThan(at('l3-same-update') + 10);
    });

    it('two rocks on one flag (tag -1): the finished one keeps the row when the other is cut', () => {
        // L92 with one more untagged rock east of the first: each swing reaches one of them
        const twin = (n) => {
            const rec = SOURCE(n);
            const rock = rec.entities.find((e) => e.type === 'breakablerock');
            return n !== 92 ? rec : { ...rec, entities: [...rec.entities, { ...rock, x: 288, y: 112 }] };
        };
        withContactFidelity({ [KEY]: true }, () => {
            const run = start({ level: 92, x: 268, y: 132 }, twin);
            hold(run, [], 2); hold(run, ['right'], 1); hold(run, ['primary'], 1); hold(run, [], 30);
            expect(run.rocksBroken.map((r) => r.id)).toEqual(['breakablerock@288,112']);
            const ledger = JSON.stringify(run.earnedClears);
            hold(run, ['left'], 1); hold(run, ['primary'], 1); hold(run, [], 1);
            expect(run.rocksBroken).toHaveLength(2);
            for (let i = 0; i < 9 && run.level === 92; i += 1) hold(run, ['down', 'right'], 1);
            expect(run.level).toBe(87);
            expect(run.rocksBroken.map((r) => r.id)).toEqual(['breakablerock@288,112']);
            expect(JSON.stringify(run.earnedClears)).toBe(ledger);
        });
    });
});

describe('fidelity ROCKLEAVE — OFF is what shipped before', () => {
    it('a break no crossing cuts: ON and OFF are one run', () => {
        const tape = parseTape(JSON.stringify(rockLeaveTape('l16-late')));
        const out = [true, false].map((on) => JSON.stringify(withContactFidelity({ [KEY]: on },
            () => runTape(tape, { levelSource: SOURCE }))));
        expect(out[0]).toBe(out[1]);
    });

    it('the three committed tapes ON moves: one death cuts two breaks; the ledgers lose them, the stream does not move', () => {
        const cutFlags = ['40:22', '40:24'];
        expect(game('l40-death').cleared.filter((c) => cutFlags.includes(c))).toEqual([]);
        for (const f of ['bomb-witness/bombpusher-l42-part0-damage', 'bomb-witness/rebootshake-l42-part0-damage',
            'shake-witness/shakeexact-l42-bombs-reboot']) {
            const { tape } = JSON.parse(readFileSync(join(ROCKLEAVE_WITNESS_DIR, '..', `${f}.json`), 'utf8'));
            const [on, off] = [true, false].map((v) => withContactFidelity({ [KEY]: v },
                () => runTape(parseTape(JSON.stringify(tape)), { levelSource: SOURCE })));
            expect(off.rocksBroken.map((r) => `${r.level}:${r.tag}`), f).toEqual(cutFlags);
            expect(on.rocksBroken, f).toEqual([]);
            expect(keysOf(off.earnedClears).filter((c) => !keysOf(on.earnedClears).includes(c)), f).toEqual(cutFlags);
            const rest = ({ rocksBroken, earnedClears, ...o }) => JSON.stringify(o);
            expect(rest(on), f).toBe(rest(off));
        }
    });

    it('every shape has its recording', () => {
        for (const n of NAMES) expect(existsSync(join(ROCKLEAVE_WITNESS_DIR, `${n}.json`)), n).toBe(true);
    });
});
