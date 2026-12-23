/**
 * ⛓⛓ seedling-checkpoint-core (S1 of the Seedling checkpoints plan; ⚖ the maintainer 2026-12-04: "Recorded first", "JS now,
 * wasm later") — THE ARRIVAL CHECKPOINT: `exportCheckpoint()` at a room arrival, `restoreCheckpoint(cp)` into a FRESH
 * runtime, and the restored boot stages exactly what the recorded arrival staged (the staging every solve in that room
 * is asked from), digest included.
 *
 * The arrival is modelled as the app makes it: the player CROSSES a door by keys (the run moves to level 1 in its own
 * session), then the region glue's arrival re-boot lands (`new Game(level, x, y)` at the world's ctor —
 * `solveAheadPredict.js`, "THE JS PAGE UNDER A HOST THAT RE-BOOTS EVERY ARRIVAL"). That boot is the arrival.
 *
 * ── THE MUTATION LIST (run during development, each red by name here; never committed) ──
 *   m1 `restoreCheckpoint` skips `gameplayRng.state = cp.rngState` → 2 red: "a crossing's arrival…" (the restored
 *      digest differs: page B's stream is one boot further on) and "NEGATIVE: the stream one step off…" (no `rng.seed`)
 *   m2 `restoreCheckpoint` keeps the replaced run (no `session = null`) → 1 red: "a restore over a PLAYED page…"
 *      (`staging.persistence.length`: page B's rock clear banked into the restored ledgers)
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { createJsRuntime, JS_CHECKPOINT_KIND, JS_CHECKPOINT_VERSION, JS_SAVE_VERSION, stagingDigest } from './jsRuntimeCore.js';
import { step } from './rng.js';
import { requestDiff } from './solveAheadCore.js';
import { assembleGeneratedSeedlingSet } from './seedlingGeneratedSet.js';
import { planLevelSetChunks } from './levelSetValidator.js';
import { cellOf, routeWalker, tileRoute } from './jsRuntimeTestWalk.js';
import { WALK_STATES } from './jsRuntimeWalker.js';
import { atlasEventGoal, runtimeEventsOf } from '../flashPanel/seedlingPlaybackController.js';
import { matchVerdict } from '../flashPanel/seedlingCheckpointRecorder.js';
import { solveRequestIdentity } from '../flashPanel/seedlingCheckpointResume.js';
import { canonicalDigestText, digestOfText } from './levelRun.js';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const GAME_CONFIG = readJson('../flashPanel/games/seedling.json');
const FULL_CONFIG = { classes: GAME_CONFIG.classes, state_properties: GAME_CONFIG.state_properties, path_reads: GAME_CONFIG.path_reads };
const GEN = readJson('../../presets/seedling_generated_room/AP_1/AP_1_rules.json');
const MAP = readJson('../flashPanel/atlases/seedling-map.json');
const PT = readJson('../../presets/seedling_playthrough/AP_1/AP_1_rules.json');
// the L0 rock, as `jsRuntimeSave.test.js` walks it (the shipped playthrough's event record)
const ROCK = runtimeEventsOf(PT).events.find((e) => e.eventId === 'flag:L0:4');
const ROCK_ROOM = PT.preset_sidecars['1'][ROCK.side].playable_payload;
const ROCK_GOAL = atlasEventGoal(ROCK, ROCK_ROOM.level);
// another L0 rock, still standing once the first is broken; written here, because the rules have no event for it (slice
// rules-l0-rock-west) and the page plays the raw map, where it stands at (288,176)
const NEXT_GOAL = atlasEventGoal({ ...ROCK, eventId: 'flag:L0:1', location: 'L0 flag 1: breakablerock@288,176 cleared', tag: 1,
    obstacle: { ...ROCK.obstacle, tag: 1, x: 288, y: 176 } }, 0);
const ROCK_SPAWN = ROCK_ROOM.exits.find((x) => x.entrance_spawn).entrance_spawn;
const START = [0, 80, 128];   // `Main.as:51`

const AP_CELL = { tx: 4, ty: 1 };          // region_0_0's apitem (jsRuntimeCore.test.js)
const DOOR_ABOVE_START = { tx: 8, ty: 1 }; // the teleporter to region_0_1

const teleport = ([level, x, y]) => ({ invocation: 'new_instance', className: 'Game', args: [level, x, y] });
const flag = (property, value = true) => ({ class: 'Main', property, value });
const keyCall = (i) => ({ invocation: 'method_call', path: [{ class: 'Main' }], method: 'hasKeySet', args: [i, true] });
/** What a store would hand back (JSON). */
const reloaded = (v) => JSON.parse(JSON.stringify(v));
const idle = (rt, n) => { for (let i = 0; i < n; i += 1) rt.tick(); };

/** The generated set delivered and started (the host's delivery + start teleport). */
function generatedPage() {
    const assembled = assembleGeneratedSeedlingSet(GEN, { selfPlayer: 1 });
    const rt = createJsRuntime();
    rt.game.configure(FULL_CONFIG);
    rt.tick();
    for (const c of planLevelSetChunks(assembled.set).chunks) rt.game.botLoadLevels(JSON.stringify(c));
    const { x, y, level } = assembled.set.start;
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, teleport([level, x, y])]);
    rt.tick();
    return rt;
}

/** A fresh page on the vanilla map, at `at` (the host's start teleport). */
function vanillaPage(at = START, options = {}) {
    const rt = createJsRuntime(options);
    rt.game.configure(FULL_CONFIG);
    rt.setVanilla(MAP);
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, teleport(at)]);
    rt.tick();
    return rt;
}

/** Walk by keys to a cell of the current room; stops early on a crossing or death. */
function walkTo(rt, to, { allow = [], maxTicks = 3000 } = {}) {
    const route = tileRoute(rt.mounted.records.get(rt.run.level), cellOf(rt.run.state.x, rt.run.state.y), to, { allow });
    expect(route, `a route to (${to.tx},${to.ty})`).not.toBeNull();
    const w = routeWalker(route);
    for (let t = 0; t < maxTicks && !w.done; t += 1) {
        const out = rt.tick(w.next(rt.run.state.x, rt.run.state.y));
        if (out.crossing || out.death || out.halted) return out;
    }
    return { done: w.done };
}

/**
 * Page A: play (deliveries, the apitem, the clock), CROSS the door to level 1, and let the host's arrival re-boot
 * land. Returns the page and what the arrival staged.
 */
function playToArrival({ collect = true } = {}) {
    const a = generatedPage();
    a.queueItems([flag('hasSword'), keyCall(2)]);
    a.tick();
    if (collect) {
        walkTo(a, AP_CELL);
        a.tick();
    }
    idle(a, 200);
    walkTo(a, { tx: 8, ty: 3 });
    const out = walkTo(a, DOOR_ABOVE_START, { allow: [DOOR_ABOVE_START] });
    expect(out.crossing).toMatchObject({ from: 0, to: 1 });
    idle(a, 3);   // the glue's re-boot lands a few ticks after the game's own crossing
    const ctor = { level: a.run.level, ...a.run.worldCtor };
    const streamBefore = a.bootSnapshot().rngState;   // the page's stream the arrival boot will DECLARE
    a.queueItems([teleport([ctor.level, ctor.x, ctor.y])]);
    a.tick();
    expect(a.events.filter((e) => e.type === 'boot').at(-1)).toMatchObject({ level: 1, x: ctor.x, y: ctor.y });
    return { a, ctor, streamBefore, staging: structuredClone(a.session.staging) };
}

describe('⛓⛓ seedling-checkpoint-core — the arrival checkpoint', () => {
    it('a crossing\'s arrival, restored into a FRESH runtime, stages the recorded arrival staging (deep-equal, same digest)', () => {
        const { a, ctor, streamBefore, staging } = playToArrival();
        // the run plays on BEFORE the first export: the record (its digest is computed lazily, on this first ask) is
        // still the arrival's — the staging the boot handed the session is not written by play
        idle(a, 150);
        const cp = a.exportCheckpoint();
        expect(cp).toMatchObject({ kind: JS_CHECKPOINT_KIND, version: JS_CHECKPOINT_VERSION, ctor, at: ctor,
            set: a.mounted.set.set_id, collected: [[0, 0]], keys: [2], flags: { hasSword: true } });
        // ⛓ THE CAPTURE POINT: rngState is the stream BEFORE the arrival boot's `next()` — the seed that boot declared —
        // and the page's stream after the boot is exactly one step on.
        expect(cp.rngState).toBe(streamBefore);
        expect(cp.rngState).toBe(staging.rng.seed);
        expect(a.bootSnapshot().rngState).toBe(step(cp.rngState));
        // the clock the arrival boot was handed (the run it replaced: it had played, so it counts)
        expect(cp.time).toBe(staging.seam.time);
        expect(cp.time).toBeGreaterThan(200);
        expect(cp.digest).toBe(stagingDigest(staging));
        expect(a.arrivalStagingDigest()).toBe(cp.digest);
        // the record is the ARRIVAL's, however long the run plays on
        idle(a, 150);
        expect(a.exportCheckpoint()).toEqual(cp);

        // ── a fresh page, handed the stored checkpoint. Its stream is at ANOTHER position (one more boot than A's
        // history: a second start teleport), so a restore that left the stream alone would declare another seed ──
        const b = generatedPage();
        const s = b.mounted.set.start;
        b.queueItems([teleport([s.level, s.x, s.y])]);
        b.tick();
        idle(b, 40);
        expect(b.bootSnapshot().rngState).not.toBe(cp.rngState);
        expect(b.restoreCheckpoint(reloaded(cp))).toEqual({ ok: true, digest: cp.digest });
        expect(b.restorePending).toBe(false);
        expect(b.events.filter((e) => e.type === 'boot').at(-1)).toMatchObject({ ...ctor, why: 'a checkpoint was restored' });
        expect(requestDiff({ staging }, { staging: b.session.staging })).toEqual([]);
        expect(b.session.staging).toEqual(staging);
        expect(b.arrivalStagingDigest()).toBe(cp.digest);
        expect(b.run.damage.hits).toBe(0);
        // and the restored page is the recorded one from here: its stream, and its next checkpoint
        expect(b.bootSnapshot().rngState).toBe(step(cp.rngState));
        const { digest: _d, ...again } = b.exportCheckpoint();
        const { digest: _e, ...recorded } = cp;
        expect(again).toEqual(recorded);
    }, 120_000);

    it('⛓ seedling-checkpoint-order-compare — clears the GAME made out of sorted order: the resumed page matches, staging and first request', () => {
        // a solve service that only records what it is asked (the recorder's tap), and never answers
        const asked = [];
        const recording = { start: (request) => { asked.push(structuredClone(request)); return { poll: () => null, cancel() {} }; } };
        const askNext = (rt) => {
            asked.length = 0;
            rt.playback.setSolverWalk(true);
            expect(rt.playback.walkTo(NEXT_GOAL)).toEqual({ ok: true });
            rt.playback.play();
            for (let t = 0; t < 600 && !asked.length; t += 1) rt.tick();
            expect(asked.length, 'the first solve request').toBeGreaterThan(0);
            return asked[0];
        };
        const requestDigest = (r) => digestOfText(canonicalDigestText(solveRequestIdentity(r)));
        const at = [ROCK_ROOM.level, ROCK_SPAWN.x, ROCK_SPAWN.y];

        // the page already carries a level-12 clear; the run then breaks the L0 rock, so the game's own list ends in 0:4
        const a = vanillaPage(at);
        a.queueItems([flag('hasFire')]);
        a.tick();
        expect(a.restoreSave({ ...a.exportSave(), carried: [[12, 3]] })).toEqual({ ok: true });
        idle(a, 3);
        a.playback.setSolverWalk(true);
        expect(a.playback.walkTo(ROCK_GOAL)).toEqual({ ok: true });
        a.playback.play();
        for (let t = 0; t < 4000 && ![WALK_STATES.DONE, WALK_STATES.FAILED].includes(a.playback.state); t += 1) a.tick();
        a.playback.stop();
        a.queueItems([teleport(at)]);
        a.tick();
        const played = [{ level: 12, tag: 3 }, { level: 0, tag: 4 }];
        expect(a.session.staging.persistence, 'the game lists them as it cleared them').toEqual(played);
        const cp = a.exportCheckpoint();
        expect(cp.carried, 'the checkpoint lists them sorted').toEqual([[0, 4], [12, 3]]);
        expect(a.session.staging.persistence, 'hashing reorders nothing the run uses').toEqual(played);

        // the first request from that arrival, on a page whose arrival staged the same two clears in the PLAYED order
        const arriveWith = (carried) => {
            const rt = vanillaPage(at, { solveService: recording });
            rt.queueItems([flag('hasFire')]);
            rt.tick();
            expect(rt.restoreCheckpoint(reloaded({ ...cp, carried }))).toMatchObject({ ok: true });
            return rt;
        };
        const live = arriveWith([[12, 3], [0, 4]]);
        expect(live.session.staging).toEqual(a.session.staging);
        const recorded = askNext(live);
        expect(recorded.staging.persistence).toEqual(played);

        const b = arriveWith(cp.carried);
        expect(b.session.staging.persistence, 'the restore lists them sorted').toEqual([...played].reverse());
        expect(b.arrivalStagingDigest()).toBe(cp.digest);
        const seen = askNext(b);
        expect(seen.staging.persistence).toEqual([...played].reverse());
        expect(matchVerdict(requestDigest(recorded), requestDigest(seen))).toBe(true);

        // a clear the recorded game did not have is still a difference, in both
        const c = arriveWith([...cp.carried, [12, 4]]);
        expect(c.arrivalStagingDigest()).not.toBe(cp.digest);
        expect(matchVerdict(requestDigest(recorded), requestDigest(askNext(c)))).toBe(false);
    }, 120_000);

    it('a restore over a PLAYED page drops its run: a clear it made in play is not banked into the restored ledgers', () => {
        // the checkpoint: a vanilla page's arrival in level 12 (a host teleport is a non-tape boot like the glue's)
        const a = vanillaPage();
        idle(a, 100);
        a.queueItems([teleport([12, 200, 100])]);
        a.tick();
        const staging = structuredClone(a.session.staging);
        const cp = a.exportCheckpoint();
        expect(cp.carried).toEqual([]);
        // page B breaks the L0 rock in play (a bankable clear the checkpoint lacks), then is handed the checkpoint
        const b = vanillaPage([ROCK_ROOM.level, ROCK_SPAWN.x, ROCK_SPAWN.y]);
        b.queueItems([flag('hasFire')]);
        b.tick();
        b.playback.setSolverWalk(true);
        expect(b.playback.walkTo(ROCK_GOAL)).toEqual({ ok: true });
        b.playback.play();
        for (let t = 0; t < 4000 && ![WALK_STATES.DONE, WALK_STATES.FAILED].includes(b.playback.state); t += 1) b.tick();
        expect(JSON.parse(b.game.botStatus()).persistence_cleared).toContainEqual({ level: 0, tag: 4 });
        b.playback.stop();
        // (Fire is a HOST delivery: it stays, RE2's `reseatHostDeliveries` — the next row)
        expect(b.restoreCheckpoint(reloaded(cp)).ok).toBe(true);
        expect(requestDiff({ staging }, { staging: b.session.staging })).toEqual(['staging.seam.items.hasFire']);
        expect(b.session.staging.persistence).toEqual([]);
    }, 120_000);

    it('what the HOST delivered stays through a restore (RE2\'s `reseatHostDeliveries`, the restoreSave path), by name', () => {
        // the host is the AP inventory's owner; S2's resume pushes the checkpoint's AP state, so the two agree there
        const { a, staging } = playToArrival();
        const cp = a.exportCheckpoint();
        const c = generatedPage();
        c.queueItems([flag('hasFire'), keyCall(5)]);
        c.tick();
        expect(c.restoreCheckpoint(reloaded(cp)).ok).toBe(true);
        expect(requestDiff({ staging }, { staging: c.session.staging })).toEqual(['staging.save.keys.length', 'staging.seam.items.hasFire']);
    }, 120_000);

    it('NEGATIVE: the stream one step off → the staging differs at `rng.seed` alone, and so does the digest', () => {
        const { a, staging } = playToArrival();
        const cp = a.exportCheckpoint();
        const b = generatedPage();
        expect(b.restoreCheckpoint(reloaded({ ...cp, rngState: step(cp.rngState) })).ok).toBe(true);
        expect(requestDiff({ staging }, { staging: b.session.staging })).toEqual(['staging.rng.seed']);
        expect(b.arrivalStagingDigest()).not.toBe(cp.digest);
    }, 120_000);

    it('NEGATIVE: a set, version or kind mismatch is refused by name, and changes nothing', () => {
        const { a } = playToArrival();
        const cp = reloaded(a.exportCheckpoint());
        // another set mounted (the vanilla map: no set)
        const v = createJsRuntime();
        v.game.configure(FULL_CONFIG);
        v.setVanilla(MAP);
        const vBoots = v.events.filter((e) => e.type === 'boot').length;
        const vSeed = v.bootSnapshot().rngState;
        const setR = v.restoreCheckpoint(cp);
        expect(setR).toEqual({ ok: false, reason: `the checkpoint is for level set ${cp.set}, and no set is mounted` });
        expect(v.events.filter((e) => e.type === 'boot').length).toBe(vBoots);
        expect(v.bootSnapshot().rngState).toBe(vSeed);
        // the version, and a RE2 save handed in as a checkpoint
        const b = generatedPage();
        const before = b.session.staging;
        expect(b.restoreCheckpoint({ ...cp, version: JS_CHECKPOINT_VERSION + 1 })).toEqual({ ok: false,
            reason: `the checkpoint is version ${JS_CHECKPOINT_VERSION + 1}, this runtime reads ${JS_CHECKPOINT_VERSION}` });
        const save = b.exportSave();
        expect(save.version).toBe(JS_SAVE_VERSION);
        expect(b.restoreCheckpoint(reloaded(save)).reason).toMatch(/^the checkpoint's kind is undefined/);
        expect(b.restoreCheckpoint({ ...cp, rngState: 0 }).reason).toMatch(/^rngState must be a stream state/);
        expect(b.session.staging).toBe(before);
        expect(b.restorePending).toBe(false);
    }, 120_000);

    it('no arrival, no checkpoint: before any boot, and after a mount, it is null, said by name', () => {
        const rt = createJsRuntime();
        rt.game.configure(FULL_CONFIG);
        expect(rt.exportCheckpoint()).toBe(null);
        expect(rt.arrivalStagingDigest()).toBe(null);
        expect(rt.events.at(-1)).toMatchObject({ type: 'checkpoint', refused: expect.stringMatching(/^no non-tape boot/) });
    });
});
