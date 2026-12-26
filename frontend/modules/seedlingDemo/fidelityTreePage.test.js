/**
 * ⛓ SEEDLING FIDELITY TREEPAGE — THE JS PAGE REPORTS A ROCK'S OR A TREE'S FLAG WHEN THE GAME WRITES IT, at the end of the
 * break or the burn, and never one the model takes back (`jsRuntimeCore.unwrittenClears`). Rocks at the defaults
 * (`rockLeftMidBreak`, ON); trees with `treeLeftMidBurn` ON. That key OFF, its default, the model keeps the tree gone from
 * the hit and the page reports it at the hit, as before.
 *
 * GAME ROWS: `fixtures/burnleave-witness/`, `fixtures/rockleave-witness/` (p4h). The page's model is pinned to p4g (`jsRuntimeCore`'s boot).
 * MUTANTS THIS FILE KILLS: the hold dropped from the reports, or from what a boot and a save carry; the flag written one
 * update early or late; the report before a run is replaced dropped; the hold applied with the key OFF; the latch unfiltered.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { withContactFidelity } from './contactFidelity.js';
import { BURNLEAVE_TAPES, BURNLEAVE_WITNESS_DIR, burnLeaveTape } from './fidelityBurnLeave.js';
import { ROCKLEAVE_TAPES, ROCKLEAVE_WITNESS_DIR, rockLeaveTape } from './fidelityRockLeave.js';
import { createJsRuntime, liveClears, runBankableClears, unwrittenClears } from './jsRuntimeCore.js';
import { WALK_STATES } from './jsRuntimeWalker.js';
import { foldedBootLedgers } from './solveAheadPredict.js';
import { gameVisibleTape, parseTape } from './tapeFormat.js';
import { atlasEventGoal, runtimeEventsOf } from '../flashPanel/seedlingPlaybackController.js';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const MAP = readJson('../flashPanel/atlases/seedling-map.json');
const PT = readJson('../../presets/seedling_playthrough/AP_1/AP_1_rules.json');
const START = [0, 80, 128]; // `Main.as:51`: where a Restart puts the player
const L24 = [24, 64, 96];
const TREE = 'burnabletree@32,128';
const FLAG = '24:0';

const withTree = (on, body) => withContactFidelity({ treeLeftMidBurn: on }, body);
const keysOf = (rows) => rows.map((c) => `${c.level}:${c.tag}`);
const teleport = (args) => ({ invocation: 'new_instance', className: 'Game', args });
const reports = (rt) => rt.events.filter((e) => e.type === 'check' && e.clear).map((e) => `${e.level}:${e.tag}`);
const cleared = (rt) => keysOf(JSON.parse(rt.game.botStatus()).persistence_cleared);
const saved = (rt) => rt.exportSave().carried.map((c) => c.join(':'));
const treeStands = (rt) => rt.run.world.burnableTrees.some((t) => t.id === TREE) && !rt.run.burnedTrees.has(TREE);

function page(at = L24, items = ['hasFire']) {
    const rt = createJsRuntime();
    rt.setVanilla(MAP);
    rt.game.configure({ state_properties: [{ class: 'Game', property: 'pendingCheck' }] });
    rt.queueItems([...items.map((p) => ({ class: 'Main', property: p, value: true })), teleport(at)]);
    rt.tick();
    return rt;
}
const press = (rt, keys, n = 1) => { for (let i = 0; i < n; i += 1) rt.tick(new Set(keys)); };
const go = (rt, args) => { rt.queueItems([teleport(args)]); rt.tick(); };
/** Down to the tree and the fire: the page as the burn starts. */
function alight() {
    const rt = page();
    press(rt, ['down'], 16);
    press(rt, ['primary']);
    for (let i = 0; i < 10 && rt.run.treeBurns.length === 0; i += 1) rt.tick();
    expect(rt.run.treeBurns.map((b) => b.id)).toEqual([TREE]);
    return rt;
}
/** A tape played on the page: the cleared list, one row per change. */
function clearedStream(tape) {
    const rt = createJsRuntime();
    rt.setVanilla(MAP);
    expect(rt.game.botLoadTape(JSON.stringify(gameVisibleTape(parseTape(JSON.stringify(tape)))))).toBe('ok');
    expect(rt.game.botStart()).toBe('ok');
    const seen = [{ t: 0, cleared: cleared(rt) }];
    for (let t = 1; t <= tape.tick_count; t += 1) {
        rt.tick(new Set());
        const now = cleared(rt);
        if (JSON.stringify(now) !== JSON.stringify(seen.at(-1).cleared)) seen.push({ t, cleared: now });
    }
    return seen;
}
const nothingHeard = (rt) => {
    expect(reports(rt)).toEqual([]);
    expect(cleared(rt)).toEqual([]);
    expect(saved(rt)).toEqual([]);
};

describe('fidelity TREEPAGE — a tree left mid-burn is neither reported nor carried, and stands on return', () => {
    it('on foot, through the stairs and back', () => withTree(true, () => {
        const rt = page();
        const { runs } = BURNLEAVE_TAPES['l24-early'];
        const levels = new Set();
        for (const [k, n] of runs.slice(0, 11)) {
            for (let i = 0; i < n; i += 1) { press(rt, k); levels.add(rt.run.level); nothingHeard(rt); }
        }
        expect([...levels]).toEqual([24, 23]);
        expect(rt.run.level).toBe(24);
        expect(treeStands(rt)).toBe(true);
    }));

    for (const [name, to] of [['a Restart (the start room)', START], ['a host teleport into the next room', [23, 64, 64]],
        ['a host teleport into the same room', L24]]) {
        it(`by ${name}`, () => withTree(true, () => {
            const rt = alight();
            press(rt, [], 10);
            go(rt, to);
            nothingHeard(rt);
            go(rt, L24);
            press(rt, [], 60);
            nothingHeard(rt);
            expect(treeStands(rt)).toBe(true);
        }));
    }

    it('a checkpoint and a save taken mid-burn hold nothing of it; resumed on a fresh page the tree stands', () => withTree(true, () => {
        const rt = alight();
        press(rt, [], 10);
        const cp = rt.exportCheckpoint();
        const save = rt.exportSave();
        expect(cp.carried).toEqual([]);
        expect(save.carried).toEqual([]);
        for (const resume of [(b) => b.restoreCheckpoint(cp), (b) => b.restoreSave(save)]) {
            const b = page(START, []);
            expect(resume(b).ok).toBe(true);
            go(b, L24);
            press(b, [], 60);
            nothingHeard(b);
            expect(treeStands(b)).toBe(true);
        }
    }));

    it('a solve ahead folded from a run mid-burn sees the tree standing; from a finished one, gone', () => withTree(true, () => {
        const rt = alight();
        const flags = () => [...foldedBootLedgers(rt.bootSnapshot(), rt.run).carried.keys()];
        expect(flags()).toEqual([]);
        press(rt, [], 60);
        expect(flags()).toEqual([FLAG]);
    }));
});

describe('fidelity TREEPAGE — a burn finished is reported once, when the game writes it', () => {
    it('with the player there: at the burn\'s last update, one report', () => withTree(true, () => {
        const rt = alight();
        const { goneAt } = rt.run.treeBurns[0];
        while (rt.run.ticksCompleted <= goneAt) { nothingHeard(rt); rt.tick(); }
        expect(rt.run.ticksCompleted).toBe(goneAt + 1);
        expect([reports(rt), cleared(rt), saved(rt)]).toEqual([[FLAG], [FLAG], [FLAG]]);
        go(rt, START);
        go(rt, L24);
        press(rt, [], 60);
        expect([reports(rt), cleared(rt)]).toEqual([[FLAG], [FLAG]]);
        expect(treeStands(rt)).toBe(false);
    }));

    it('a run replaced right after that update still reported it; one replaced an update sooner never does', () => withTree(true, () => {
        for (const [more, heard] of [[1, [FLAG]], [0, []]]) {
            const rt = alight();
            press(rt, [], rt.run.treeBurns[0].goneAt - rt.run.ticksCompleted + more);
            go(rt, START);
            expect([reports(rt), cleared(rt)]).toEqual([heard, heard]);
        }
    }));

    it('a death on that update, and the run replaced on the next frame: the flag is carried AND reported', () => withTree(true, () => {
        const { boot, runs } = BURNLEAVE_TAPES['death-same-update'];
        const rt = page([boot.level, boot.x, boot.y]);
        const keys = runs.flatMap(([k, n]) => Array.from({ length: n }, () => k));
        while (rt.deaths.length === 0) press(rt, keys.shift());
        expect(reports(rt)).toEqual([]);
        go(rt, START);
        expect([reports(rt), cleared(rt)]).toEqual([['44:0'], ['44:0']]);
    }));

    for (const name of Object.keys(BURNLEAVE_TAPES).filter((n) => !BURNLEAVE_TAPES[n].untagged)) {
        it(`${name}: the page's cleared list is the game's at every tick`, () => withTree(true, () => {
            const w = JSON.parse(readFileSync(join(BURNLEAVE_WITNESS_DIR, `${name}.json`), 'utf8'));
            expect(clearedStream(burnLeaveTape(name))).toEqual(w.flags.map(({ t, cleared: c }) => ({ t, cleared: c })));
        }));
    }
});

describe('fidelity TREEPAGE — the event goal and the latch', () => {
    it('the tree\'s rules event is walked to DONE, on the flag, on both arms', () => {
        const event = runtimeEventsOf(PT).events.find((e) => e.level === 24 && e.tag === 0);
        const room = PT.preset_sidecars['1'][event.side].playable_payload;
        // the arrival by the stairs; the other one, under the tree, stands inside it and is declined on both arms
        const tree = MAP.levels.find((l) => l.level === 24 || l.id === 24).entities.find((e) => e.type === 'burnabletree');
        const spawn = room.exits.map((x) => x.entrance_spawn).find((s) => s && Math.abs(s.x - tree.x) > 32);
        for (const on of [true, false]) {
            withTree(on, () => {
                const rt = page([room.level, spawn.x, spawn.y]);
                rt.playback.setSolverWalk(true);
                expect(rt.playback.walkTo(atlasEventGoal(event, room.level))).toEqual({ ok: true });
                rt.playback.play();
                for (let t = 0; t < 4000 && ![WALK_STATES.DONE, WALK_STATES.FAILED].includes(rt.playback.state); t += 1) rt.tick();
                expect(rt.playback.state).toBe(WALK_STATES.DONE);
                expect(reports(rt)).toEqual([FLAG]);
                expect(rt.playback.solverStats).toMatchObject({ solves: 1, declines: 0, refutations: 0 });
                if (on) expect(rt.run.burnedTrees.has(TREE)).toBe(true);
            });
        }
    }, 120000);

    it('`botJsLatch` lists the flag only once it is written', () => withTree(true, () => {
        const rt = alight();
        const latch = () => keysOf(JSON.parse(rt.game.botJsLatch()).cleared);
        expect(latch()).toEqual([]);
        press(rt, [], 60);
        expect(latch()).toEqual([FLAG]);
    }));
});

describe('fidelity TREEPAGE — OFF, the default', () => {
    it('nothing is held back: the flag is reported, listed and saved at the hit, as the model keeps the tree gone', () => withTree(false, () => {
        const rt = alight();
        expect(unwrittenClears(rt.run).size).toBe(0);
        expect([reports(rt), cleared(rt), saved(rt)]).toEqual([[FLAG], [FLAG], [FLAG]]);
        expect([keysOf(liveClears(rt.run)), keysOf(runBankableClears(rt.run))]).toEqual([[FLAG], [FLAG]]);
        expect(keysOf(JSON.parse(rt.game.botJsLatch()).cleared)).toEqual([FLAG]);
    }));

    it('a rock follows its own key: `rockLeftMidBreak` OFF, its flag is reported at the hit', () => {
        for (const on of [true, false]) {
            withContactFidelity({ rockLeftMidBreak: on }, () => {
                const rt = page([16, 104, 48], ['hasSword']);
                press(rt, ['down'], 20);
                press(rt, ['primary']);
                rt.tick();
                expect(rt.run.ticksCompleted).toBeLessThanOrEqual(rt.run.rocksBroken[0].goneAt);
                expect(reports(rt)).toEqual(on ? [] : ['16:3']);
            });
        }
    });
});

describe('fidelity TREEPAGE — rocks, at the defaults', () => {
    const ROCK = 'breakablerock@80,112';
    const rockStands = (rt) => rt.run.world.solids.some((r) => r.rockId === ROCK) && !rt.run.brokenRocks.has(ROCK);
    /** L0, north of its rules-event rock, one update after the hit. */
    const struck = () => {
        const rt = page(START, ['hasSword']);
        press(rt, ['up'], 4);
        press(rt, ['primary']);
        for (let i = 0; i < 10 && rt.run.rocksBroken.length === 0; i += 1) rt.tick();
        expect(rt.run.rocksBroken.map((r) => r.id)).toEqual([ROCK]);
        return rt;
    };

    it('an uncut break is reported once, on its last update', () => {
        const rt = struck();
        const { goneAt } = rt.run.rocksBroken[0];
        while (rt.run.ticksCompleted <= goneAt) { nothingHeard(rt); rt.tick(); }
        expect(rt.run.ticksCompleted).toBe(goneAt + 1);
        press(rt, [], 30);
        expect([reports(rt), cleared(rt), saved(rt)]).toEqual([['0:4'], ['0:4'], ['0:4']]);
    });

    it('a host teleport mid-break counts nothing, and the rock stands on return', () => {
        const rt = struck();
        go(rt, [1, 64, 96]);
        go(rt, START);
        press(rt, [], 30);
        nothingHeard(rt);
        expect(rockStands(rt)).toBe(true);
    });

    for (const name of Object.keys(ROCKLEAVE_TAPES).filter((n) => !ROCKLEAVE_TAPES[n].delivered && !ROCKLEAVE_TAPES[n].fixture)) {
        it(`${name}: the page's cleared list is the game's at every tick`, () => {
            const w = JSON.parse(readFileSync(join(ROCKLEAVE_WITNESS_DIR, `${name}.json`), 'utf8'));
            expect(clearedStream(rockLeaveTape(name))).toEqual(w.flags.map(({ t, cleared: c }) => ({ t, cleared: c })));
        });
    }

    it('a run replaced mid-play still says only a rock\'s or a tree\'s late flag at the boot: any other clear stays as it was', () => {
        const { boot, runs } = BURNLEAVE_TAPES['death-same-update'];
        const heard = (on) => withTree(on, () => {
            const rt = page([boot.level, boot.x, boot.y]);
            const keys = runs.flatMap(([k, n]) => Array.from({ length: n }, () => k));
            while (rt.deaths.length === 0) press(rt, keys.shift());
            // a clear of no booked kind, on the tick of the death: unheard today, and left so
            const run = rt.run;
            const ledger = run.ledger;
            Object.defineProperty(run, 'ledger', { value: (k) => (k === 'appliedTimedClears' ? [{ level: 5, tag: 0 }] : ledger.call(run, k)) });
            go(rt, START);
            return [reports(rt), cleared(rt)];
        });
        expect(heard(true)).toEqual([['44:0'], ['5:0', '44:0']]);
        expect(heard(false)).toEqual([['44:0'], ['5:0', '44:0']]);
    });

    it('cut, then broken again on the way back: reported once, at the end of the second break', () => {
        const rt = createJsRuntime();
        rt.setVanilla(MAP);
        const tape = rockLeaveTape('l16-early');
        expect(rt.game.botLoadTape(JSON.stringify(gameVisibleTape(parseTape(JSON.stringify(tape)))))).toBe('ok');
        expect(rt.game.botStart()).toBe('ok');
        let breaks = 0;
        let last = null;
        for (let t = 0; t < tape.tick_count; t += 1) {
            rt.tick(new Set());
            const row = rt.run.rocksBroken[0] ?? null;
            if (row && row.hitTick !== last?.hitTick) { breaks += 1; last = row; }
            expect(reports(rt)).toEqual(breaks > 1 && rt.run.ticksCompleted > last.goneAt ? ['16:3'] : []);
        }
        expect(breaks).toBe(2);
        expect(reports(rt)).toEqual(['16:3']);
    });

    it('two rocks of one flag, one finished and one cut, either first: reported once, at the finished one', () => {
        const far = (rt) => { // the rock away from the door, broken to its end
            go(rt, [92, 176, 64]);
            press(rt, ['up'], 4);
            press(rt, ['primary']);
            rt.tick();
            expect(rt.run.rocksBroken.map((r) => r.id)).toEqual(['breakablerock@176,48']);
            press(rt, [], 20);
        };
        const cut = (rt) => { // the one by the door, left mid-break
            const { boot, runs } = ROCKLEAVE_TAPES['l92-early'];
            go(rt, [boot.level, boot.x, boot.y]);
            for (const [k, n] of runs) press(rt, k, n);
            expect([rt.run.level, rt.run.rocksBroken]).toEqual([87, []]);
        };
        const rt = page(START, ['hasSword']);
        cut(rt);
        nothingHeard(rt);
        far(rt);
        expect([reports(rt), cleared(rt)]).toEqual([['91:29'], ['91:29']]);
        const other = page(START, ['hasSword']);
        far(other);
        expect(reports(other)).toEqual(['91:29']);
        cut(other);
        expect([reports(other), cleared(other), saved(other)]).toEqual([['91:29'], ['91:29'], ['91:29']]);
        const both = (ticksCompleted) => unwrittenClears({ ticksCompleted, ledger: () => [],
            rocksBroken: [{ level: 92, tag: -1, goneAt: 10 }, { level: 92, tag: -1, goneAt: 20 }] });
        expect([both(10), both(11)].map((w) => [...w])).toEqual([['91:29'], []]);
    });

    it('breaks cut by a death are never listed, as in the game', () => {
        // (its locks' and button's flags come an update or two early in the model, `responderStepAfterReaders`: not asked here)
        const listed = new Set(clearedStream(rockLeaveTape('l40-death')).flatMap((o) => o.cleared));
        for (const k of ['40:22', '40:24']) expect(listed.has(k), k).toBe(false);
    });

    describe('the bot', () => {
        const event = runtimeEventsOf(PT).events.find((e) => e.level === 0 && e.tag === 4);
        const room = PT.preset_sidecars['1'][event.side].playable_payload;
        const settle = (rt, each = () => {}) => {
            for (let t = 0; t < 4000 && ![WALK_STATES.DONE, WALK_STATES.FAILED].includes(rt.playback.state); t += 1) { rt.tick(); each(rt); }
        };
        const walking = (goal, at = START) => {
            const rt = page(at, ['hasSword']);
            rt.playback.setSolverWalk(true);
            expect(rt.playback.walkTo(goal)).toEqual({ ok: true });
            rt.playback.play();
            return rt;
        };
        const goal = () => atlasEventGoal(event, room.level);

        it('the rock\'s event goal ends with the report, not at the hit; then straight out through the door behind it', () => {
            const rt = walking(goal());
            settle(rt, () => { if (rt.playback.state === WALK_STATES.DONE) expect(reports(rt)).toEqual(['0:4']); });
            expect(rt.playback.state).toBe(WALK_STATES.DONE);
            expect(rt.playback.solverStats).toMatchObject({ solves: 1, declines: 0, refutations: 0 });
            expect(rt.run.brokenRocks.has(ROCK)).toBe(true);
            expect(rt.playback.walkTo({ kind: 'exit', level: 0, name: 'the door behind the rock', tile: [5, 6] })).toEqual({ ok: true });
            settle(rt);
            expect([rt.playback.state, rt.run.level, reports(rt)]).toEqual([WALK_STATES.DONE, 1, ['0:4']]);
        }, 120000);

        it('one plan through the rock and out of the door: the flag is reported once', () => {
            const rt = walking({ kind: 'exit', level: 0, name: 'the door behind the rock', tile: [5, 6] });
            settle(rt);
            expect([rt.playback.state, rt.run.level, reports(rt), cleared(rt)]).toEqual([WALK_STATES.DONE, 1, ['0:4'], ['0:4']]);
        }, 120000);

        for (const [how, drive] of [['one step at a time', (rt) => { rt.playback.stop(); rt.playback.step(); }], ['at Instant speed', (rt) => rt.playback.instant()]]) {
            it(`${how}: the event goal ends once, with the report`, () => {
                const rt = page(START, ['hasSword']);
                rt.playback.setSolverWalk(true);
                expect(rt.playback.walkTo(goal())).toEqual({ ok: true });
                for (let t = 0; t < 4000 && rt.playback.state !== WALK_STATES.DONE; t += 1) {
                    expect(rt.playback.state).not.toBe(WALK_STATES.FAILED);
                    drive(rt);
                    rt.tick();
                }
                expect([rt.playback.state, reports(rt), rt.run.brokenRocks.has(ROCK)]).toEqual([WALK_STATES.DONE, ['0:4'], true]);
                expect(rt.playback.solverStats).toMatchObject({ solves: 1, declines: 0, refutations: 0 });
            }, 120000);
        }

        it('Stop during the break: the break runs on and is reported once; asked again, the goal is done', () => {
            const rt = walking(goal());
            settle(rt, () => { if (rt.run.rocksBroken.length > 0 && rt.playback.state === WALK_STATES.WALKING) rt.playback.stop(); });
            for (let t = 0; t < 40; t += 1) rt.tick();
            expect(reports(rt)).toEqual(['0:4']);
            expect(rt.playback.walkTo(goal())).toEqual({ ok: true });
            rt.playback.play();
            settle(rt);
            expect([rt.playback.state, reports(rt)]).toEqual([WALK_STATES.DONE, ['0:4']]);
        }, 120000);
    });
});
