/**
 * ⛓ SEEDLING FIDELITY TURRETFREEZE — a turret's touch on a tick that a pickup or a dialogue freezes the room
 * (`CONTACT_FIDELITY.turretSuitRetaliation`; ⚖ the maintainer 2026-12-25: "Yes, repair it now").
 *
 * GAME ROWS: `fixtures/turretfreeze-witness/` (p4g, two fresh pages per shape, `probe-seedling-suitrecord.mjs`).
 * Before the repair the texted-pickup, the dialogue and both JS-page rows threw `runFrozenTick`'s refusal.
 * MUTANTS THIS FILE KILLS: the touch billed on a frozen tick; a text-less start read as frozen (its hit a tick late);
 * the held touch dropped on a texted pickup's finishing tick; the talk key's release not read (the closing tick late).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { SUIT_PAGE, compareSuit, readRecording, replaySuit } from './fidelitySuitRecord.js';
import { FREEZE_SHAPES, FREEZE_WITNESS_DIR, recordShape, stagedSet, stagedSource } from './fidelityTurretFreeze.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { planLevelSetChunks } from './levelSetValidator.js';
import { loadAtlas } from './levelSource.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { createLevelRun } from './levelRun.js';
import { gameVisibleTape, heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { rectsOverlap } from './levelWorld.js';
import { playerBoxAt } from './playerPhysicsV2.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { vanilla: VANILLA } = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const KEY = 'turretSuitRetaliation';
const RECORDED = ['pickup-texted', 'dialogue', 'pickup-textless'];
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', FREEZE_WITNESS_DIR, `${name}.json`), 'utf8'));
const replay = (name, on) => { const s = recordShape(name); return replaySuit(s, stagedSource(VANILLA, s), on); };
const touches = (r) => r.playerHits.filter((h) => h.source === 'enemy').map((h) => h.t);

/** A shape's run under the shipped keys, one row per tick: was it frozen, did a ceremony start, where the player is. */
function trace(name) {
    const shape = recordShape(name);
    const tape = shape.tape();
    const run = createRunForStaging(stagingFromTape(tape), stagedSource(VANILLA, shape));
    const rows = [];
    for (let t = 0; t < tape.tick_count; t += 1) {
        const before = { x: run.state.x, y: run.state.y };
        const a = run.advance(heldKeysAt(tape, t));
        rows.push({ t: t + 1, frozen: a.frozen === true, before });
    }
    return { rows, starts: run.ceremonyStarts.map((s) => s.t + 1), collected: run.collected.map((c) => c.t),
        hits: run.ledger('playerHits') };
}

describe('TURRETFREEZE — the game', () => {
    it.each(RECORDED.map((n) => [n]))('%s: the recording is this shape on this staged set, whole, and its runs agree', (name) => {
        const s = recordShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runsAgree]).toEqual([SUIT_PAGE, expectedId('vanilla', rec.set_id, rec.stream, (set) => stagedSet(set, s)), true]);
        expect(rec.runs).toBeGreaterThan(1);
        expect(rec.stage).toEqual(s.stage);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
    });
    it.each(RECORDED.map((n) => [n]))('%s: the key ON is the game at every tick — the place, the damage, the turret\'s body', (name) => {
        const s = recordShape(name);
        const rec = recording(name);
        const m = replay(name, true);
        expect(m.error).toBe(null);
        const { compared, ...diff } = compareSuit(s, rec, m.rows);
        expect(compared).toBe(s.tape().tick_count);
        expect(diff).toEqual({ player: [], hits: [], body: [] });
        // the reader takes hits from the counter's steps between samples, so one on the first tick is read off the counter itself
        const [first] = rec.samples;
        expect(touches(m)).toEqual([...(first.hits > 0 ? [first.t] : []), ...readRecording(s, rec).playerHits]);
    });
    it('a texted pickup\'s finishing tick is two game frames: no damage on the close, the hit on the release', () => {
        const { collected: [end] } = trace('pickup-texted');
        const two = recording('pickup-texted').samples.filter((r) => r.first);
        expect(two.map((r) => [r.t, r.first.hits, r.hits])).toEqual([[end, 0, 1]]);
    });
});

describe('TURRETFREEZE — the frozen ticks bill nothing', () => {
    it('a texted pickup met on the touch\'s own tick: no hit while it holds the room, one on its finishing tick', () => {
        const { rows, starts, collected, hits } = trace('pickup-texted');
        const [T] = starts;
        const [end] = collected;
        expect(rows[T - 1].frozen).toBe(true);
        expect(hits.filter((h) => h.source === 'enemy').map((h) => h.t)).toEqual([end]);
        expect(rows.slice(T - 1, end - 1).every((r) => r.frozen)).toBe(true);
    });
    it('a dialogue: the touch before it, none on its frozen ticks, one on the tick it closes', () => {
        const { rows, hits } = trace('dialogue');
        const frozen = rows.filter((r) => r.frozen).map((r) => r.t);
        expect(hits.map((h) => h.t)).toEqual([1, frozen.at(-1) + 1]);
        // the player's own i-frames were over long before the dialogue was
        expect(frozen.at(-1) - frozen[0]).toBeGreaterThan(20);
    });
    it('a text-less pickup: exactly one hit, on its tick, from the box the turret still overlaps at the release', () => {
        const { rows, starts, collected, hits } = trace('pickup-textless');
        const [T] = starts;
        expect(collected).toEqual([T]);
        expect(hits.filter((h) => h.source === 'enemy').map((h) => h.t)).toEqual([T]);
        // the tick stands for F..F+150: the player's step is the release frame's, so the box asked is the one it began with
        const { before } = rows[T - 1];
        const turret = { x: 128, y: 192, right: 144, bottom: 208 };
        expect(rectsOverlap(turret, playerBoxAt(before.x, before.y))).toBe(true);
        const game = recording('pickup-textless').stream.find(([t]) => t === T - 1);
        expect([game[2], game[3]]).toEqual([before.x, before.y]);
    });
});

describe('TURRETFREEZE — both arms', () => {
    it.each(RECORDED.map((n) => [n]))('%s, no suit: `0` hits on the same ticks from the same places', (name) => {
        const [off, on] = [replay(name, false), replay(name, true)];
        expect(off.error).toBe(null);
        expect(on.playerHits).toEqual(off.playerHits);
        expect(on.rows).toEqual(off.rows);
    });
    it.each(RECORDED.map((n) => [n]))('%s, the suit: `0` refuses the contact by name; ON the turret takes one hit for each it gives', (name) => {
        const [off, on] = [replay(`${name}-suit`, false), replay(`${name}-suit`, true)];
        expect(off.error.message).toMatch(/hasDarkSuit` retaliates INTO the attacker/);
        expect(on.error).toBe(null);
        const own = on.playerHits.filter((h) => h.source === 'enemy');
        expect(own.map((h) => h.t)).toEqual(touches(replay(name, true)));
        expect(own.map((h) => h.retaliation.hits)).toEqual(own.map((_, i) => i + 1));
    });
});

describe('TURRETFREEZE — the JS page', () => {
    it.each(FREEZE_SHAPES.map((s) => [s.name]))('%s: the tape finishes, nothing halts', (name) => {
        const shape = recordShape(name);
        const notes = [];
        const rt = createJsRuntime({ log: (m) => notes.push(m) });
        rt.tick();
        for (const c of planLevelSetChunks(stagedSet(VANILLA, shape)).chunks) rt.game.botLoadLevels(JSON.stringify(c));
        const tape = shape.tape();
        expect(rt.game.botLoadTape(JSON.stringify(gameVisibleTape(tape)))).toBe('ok');
        expect(rt.game.botStart()).toBe('ok');
        const status = () => JSON.parse(rt.game.botStatus());
        for (let t = 0; t <= tape.tick_count && !status().finished; t += 1) rt.tick();
        expect([status().finished, status().error || null]).toEqual([true, null]);
        expect(notes.filter((m) => /HALTED/.test(m))).toEqual([]);
    });
});

describe('TURRETFREEZE — a button-dropped rock', () => {
    /** L29's button and rock, with one turret staged where the walk's first touch falls on the rock's own tick. */
    const walk = (on, { rock }) => withContactFidelity({ [KEY]: on }, () => {
        const atlas = structuredClone(loadAtlas());
        const room = atlas.levels.find((l) => l.level === 29);
        room.entities = room.entities.filter((e) => e.type !== 'turret' && (rock || e.type !== 'fallrock'))
            .concat({ type: 'turret', x: 112, y: 132 });
        const run = createLevelRun({ levelSource: levelSourceFromAtlas(atlas), boot: { level: 29, x: 112, y: 112 },
            pins: ['sound', 'dead_frames'], roles: ['blocking', 'trigger', 'pickup', 'proximity-hazard', 'combat'] });
        const frozen = [];
        for (let k = 0; k < 20; k += 1) if (run.advance(new Set(k > 0 ? ['down'] : [])).frozen) frozen.push(k + 1);
        return { frozen, falls: run.rockFalls.map((r) => r.t), hits: run.ledger('playerHits').map((h) => h.t) };
    });
    it('its frozen tick returns above the turrets\' slot, so the touch due on it halts nothing and lands on the next', () => {
        const [[due]] = [walk(true, { rock: false }).hits];
        for (const on of [false, true]) {
            const r = walk(on, { rock: true });
            expect(r.frozen).toEqual([due]);
            expect(r.falls).toEqual([due]);
            // the game's turret may land it on the rock's release frame, inside `due` (`freezeEdgeFrames`' subject)
            expect(r.hits).toEqual([due + 1]);
        }
    });
});

describe('TURRETFREEZE — the rooms', () => {
    it('no room of the level atlas holds a turret with a texted NPC, a Watcher or another freeze\'s raiser', () => {
        const rooms = loadAtlas().levels.filter((l) => l.entities.some((e) => e.type === 'turret'));
        expect(rooms.length).toBeGreaterThan(0);
        const raisers = /char$|^sign$|^watcher$|^witch$|^yeti$|^hermit$|^sensei$|^oracle|^statue|^karlore$|^rekcahdam$|^totem$|^moonrock$|^seed$|^wand$|boss$|^finaldoor$|^lightbosscontroller$|^fallrocklarge$/;
        for (const l of rooms) expect([l.level, l.entities.filter((e) => raisers.test(e.type)).map((e) => e.type)]).toEqual([l.level, []]);
    });
    it('a room edited to hold both a Watcher and a placed talker: the talker closes, the Watcher still talks, nothing halts', () => {
        const atlas = structuredClone(loadAtlas());
        const at = (level) => atlas.levels.find((l) => l.level === level);
        const watcher = at(114).entities.find((e) => e.type === 'watcher');
        const talker = at(88).entities.find((e) => e.type === 'introchar');
        at(114).entities.push({ ...talker, x: watcher.x, y: watcher.y + 16 }, { type: 'turret', x: watcher.x, y: watcher.y + 32 });
        const play = (on) => withContactFidelity({ [KEY]: on }, () => {
            // hearts enough to outlive the walk: a death re-boots the room, whose Watcher's clear names the talker's tag
            const run = createLevelRun({ grants: [{ level: 114, items: Array(9).fill('health') }],
                levelSource: levelSourceFromAtlas(atlas), boot: { level: 114, x: watcher.x, y: watcher.y + 24 },
                pins: ['sound', 'dead_frames'], roles: ['blocking', 'trigger', 'pickup', 'proximity-hazard', 'combat'] });
            for (let k = 0; k < 95; k += 1) run.advance(new Set(k % 2 === 1 ? ['primary'] : []));
            return { talked: run.talkerTalks.map((r) => r.t), watched: run.watcherTalks.map((r) => r.t),
                hits: run.ledger('playerHits').map((h) => [h.t, h.source]) };
        });
        const on = play(true);
        expect(on.talked[0]).toBeLessThan(on.watched[0]);
        expect(on.hits.filter(([, source]) => source === 'enemy').map(([t]) => t)).toEqual([1, on.watched[0]]);
        expect(on).toEqual(play(false));
    });
});
