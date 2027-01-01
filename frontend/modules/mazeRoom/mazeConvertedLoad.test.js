/**
 * MAZE CONVERTED LOAD (step 1 of the maze link overlay): the maze lab's LOAD takes a Seedling-converted room
 * (a `rules.json` preset sidecar, or its `playable_payload`) with its arrow traps, entry gates, block sinks,
 * block kinds and pulls intact, and save → load → save is a fixed point for EVERY room of the preset.
 *
 * Driven over the committed `seedling_playthrough_maze` preset (real sidecar data, no fixture). The counts are
 * the census's, measured: 266 sidecars (264 before no-hit), 116 carry a room, the rest are regions of a shared level world; 33 token
 * groups / 76 members / 13 dangling (a presser no maze responder names).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { labPayload, levelOfPayload, loadPayload } from './mazeLab.js';
import { ENGINE_ENTITY_FIELDS, cloneWorld, deserializeMazeLevel, serializeMazeLevel, worldsEqual } from './procgenMaze.js';
import { mazeWorldDigest, refuseReplayPreconditions } from './mazeQueueExecutor.js';
import { tickHazards } from '../shared/procgen/contentModules/hazardRuntime.js';
import { armedTrapAt, deserializeMazeWorld, posKey, serializeMazeEntities } from './mazeRoomEngine.js';
import { applyEditOp } from './mazeRoomEditor.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const RULES = JSON.parse(readFileSync(join(ROOT, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json'), 'utf8'));
const SIDECARS = Object.entries(RULES.preset_sidecars['1']);
const ROOMS = SIDECARS.filter(([, s]) => s.playable_payload !== undefined);
const SHARED = SIDECARS.filter(([, s]) => s.playable_payload === undefined);
const room = (prefix) => ROOMS.find(([k]) => k.startsWith(prefix))[1];

const saveOf = (state) => JSON.stringify(labPayload(state));

/**
 * The token groups of a world, read from the token fields ONLY (`buttonLib.holds`, `obstacleLib.activates`, a
 * one-token `clear_set`, `trapLib.active`, `pulsers.token`). Test-local: the overlay's own reader is step 3.
 */
function tokenGroups(world) {
    const g = new Map();
    const at = (t) => { if (!g.has(t)) g.set(t, { pressers: 0, responders: 0 }); return g.get(t); };
    const tokens = new Set();
    for (const id of world.buttons?.values() ?? []) if (world.buttonLib?.[id]?.holds) tokens.add(world.buttonLib[id].holds);
    for (const id of world.obstacles.values()) if (world.obstacleLib[id]?.activates) tokens.add(world.obstacleLib[id].activates);
    for (const t of world.traps ?? []) if (world.trapLib?.[t.id]?.active) tokens.add(world.trapLib[t.id].active);
    for (const p of world.pulsers ?? []) tokens.add(p.token);
    for (const id of world.buttons?.values() ?? []) { const h = world.buttonLib?.[id]?.holds; if (h) at(h).pressers += 1; }
    for (const id of world.obstacles.values()) {
        const e = world.obstacleLib[id];
        if (e?.activates) at(e.activates).pressers += 1;
        for (const set of e?.clear_set ?? []) if (set.length === 1 && tokens.has(set[0])) at(set[0]).responders += 1;
    }
    for (const t of world.traps ?? []) { const a = world.trapLib?.[t.id]?.active; if (a) at(a).responders += 1; }
    for (const p of world.pulsers ?? []) at(p.token).responders += 1;
    return g;
}
const census = (worlds) => {
    let groups = 0; let members = 0; let dangling = 0;
    for (const w of worlds) {
        for (const x of tokenGroups(w).values()) {
            groups += 1; members += x.pressers + x.responders;
            if (x.pressers && !x.responders) dangling += 1;
        }
    }
    return { groups, members, dangling };
};

describe('maze converted load: which object is the level', () => {
    it('the preset sidecars split into rooms and regions of a shared level world, as measured', () => {
        // 264/116/148 at fe98f37f22; train 102's no-hit (rules-7) split L22/L25 at their new gates: +2 sidecars, both
        // room-less regions of their level's shared world (measured on main 7e99af41cc).
        // ⛓ rules-lavatrap-neck: 266/116/150 -> 274/116/158 — rule T splits L77 (level_77 -> r2c0 + r12c6 + r15c6) and L78 (+ r1c10, r3c1, r3c9, r4c4, r5c6, r6c9):
        //   +8 sidecars, all room-less regions of their level's shared world.
        // ⛓ rules-k-pursuit-resume: 274/116/158 -> 306/116/190 — rule K + (b) (a lavarunner that outruns the player gates its leash cut at its kill-lock arm) splits L72 (+9 sub-regions), L74 (+4), L75 (+9) and re-cuts L73 (+3), L78 (+4), L80 (+3), L99 (+3): +32 sidecars, all room-less regions of their
        //   level's shared world.
        // ⛓ rules-k-exempt-fix: +8 room-less regions of a shared level world (the doorway members K's step off an exempt cell
        //   splits off: L72 r16c0/r2c10, L73 r1c6/r2c3/r2c5, L74 r8c1, L75 r2c5, L77 r18c6).
        // ⛓ tile-pixel-pull-disc (re-merged onto 89af6d7559, k-exempt): the pixel pull disc absorbs L78 r1c10 (12 -> 11 L78 sub-regions): 314/116/198 -> 313/116/197.
        // ⛓ rules-ap-chest-solid: the AP chest is a one-sided Solid — L11 and L38 split in two, L25 gains its chest sub-region, L63 loses its chest one-tile sub-region ([306, 116, 190] -> [307, 116, 191])
        // ⛓ rules-remerge-chest (the chest re-merged onto main e2403ea6b4): 313/116/197 -> 314/116/198, the same chest delta (+1) on main's counts.
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): 314/116/198 -> 313/116/197 (L61 +2, L71 +1, L75 -4: -1 room-less region).
        // ⛓ tile-t-every-trap (rule T gates every live disc, ⚖ the maintainer 2026-12-05): -1 (L80 -2: r8c4 and r13c3 dissolve into the gated discs; L108 +1: r11c8 splits off r14c8).
        // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; measured at the tip): 312/116/196 -> 319/116/203 — +7 sidecars, all room-less regions of a shared level world: L40 + r30c10, r31c8, r35c20, r48c46, r51c46; L54 + r20c6; L98's one room `level_98` -> level_98__r2c4 (the room) + level_98__r3c3.
        // ⛓ tile-dead-prune (59 dead sub-regions pruned: empty, and they add no path; STRICTER, reach-equal; 8 dead members kept because the maze would project differently without them):
        //   every pruned one was a room-less region, 319/116/203 -> 260/116/144.
        // ⛓ tile-base-walls (the LavaChain and BombPusher BASES are walls): 260/116/144 -> 262/116/146 — L40 + r8c10, r8c12 (the pusher plugs the corridor), both room-less.
        // ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): 262/116/146 -> 254/116/138, every room stays.
        // ⛓ rules-l16-stairs-moved (⚖ the maintainer 2026-12-22): 254/116/138 -> 253/116/137, L16's r3c7 (room-less) is gone.
        // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): 253/116/137 -> 254/116/138, L3's west exit is its own region (r4c0, room-less).
        // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): 254/116/138 -> 255/116/139, L89's Feather lies in a region of its own (r6c10, room-less).
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): 255/116/139 -> 254/115/139, L94's strip r3c4 (a room of its own) is pruned.
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): 254/115/139 -> 255/115/140, L8 is two parts of one world (the way back past its sand trap).
        expect([SIDECARS.length, ROOMS.length, SHARED.length]).toEqual([258, 115, 143]); // ⛓ rules-l88-drill: 255/115/140 -> 258/115/143, one part more in L28, L88 and L91
    });
    it('a sidecar envelope and its bare playable_payload load the same level', () => {
        const s = room('level_16');
        expect(saveOf(loadPayload(s))).toBe(saveOf(loadPayload(s.playable_payload)));
    });
    it('a bare playable_payload is the level although its `level` is a number (the Seedling level)', () => {
        const p = room('level_16').playable_payload;
        expect(p.level).toBe(16);
        expect(levelOfPayload(p)).toBe(p);
    });
    it('a lab payload still loads its `level` object', () => {
        const s = loadPayload(room('level_16'));
        const saved = labPayload(s);
        expect(levelOfPayload(saved)).toBe(saved.level);
    });
    it('a non-maze sidecar is refused by name', () => {
        expect(() => loadPayload({ substrate: 'seedling', playable_payload: {} })).toThrow(/"seedling" sidecar/);
    });
    it('every room-less sidecar is refused by name, pointing at its shared level world', () => {
        for (const [, s] of SHARED) {
            expect(() => loadPayload(s)).toThrow(new RegExp(`shared level world "${s.shared_world}"`));
        }
    });
});

describe('maze converted load: traps and the other engine fields survive', () => {
    it('the token census survives a lab load: 33 groups / 76 members / 13 dangling, as in the raw sidecars', () => {
        const raw = census(ROOMS.map(([, s]) => deserializeMazeWorld(s.playable_payload)));
        const lab = census(ROOMS.map(([, s]) => loadPayload(s).record));
        expect(raw).toEqual({ groups: 33, members: 76, dangling: 13 });
        expect(lab).toEqual(raw);
    });
    it('11 traps in 5 rooms (L4, L5, L8, L16, L67) are present after a lab load', () => {
        const withTraps = ROOMS.filter(([, s]) => s.playable_payload.traps)
            .map(([k, s]) => [k.split('__')[0], loadPayload(s).record.traps.length]);
        expect(withTraps).toEqual([['level_4', 2], ['level_5', 4], ['level_8', 1], ['level_16', 3], ['level_67', 1]]);
    });
    it('the lab reader and the engine reader agree on every engine entity field, for every room', () => {
        const differ = ROOMS.filter(([, s]) => JSON.stringify(serializeMazeEntities(loadPayload(s).record))
            !== JSON.stringify(serializeMazeEntities(deserializeMazeWorld(s.playable_payload)))).map(([k]) => k);
        expect(differ).toEqual([]);
    });
    it('a loaded trap room arms the same lane cells as the engine reads them (trapLanes adopted)', () => {
        for (const prefix of ['level_4', 'level_16']) {
            const p = room(prefix).playable_payload;
            const lab = loadPayload(room(prefix)).record;
            const eng = deserializeMazeWorld(p);
            const cells = p.traps.flatMap((t) => t.lane);
            expect(cells.length).toBeGreaterThan(0);
            for (const c of cells) {
                expect(lab.trapLanes.has(posKey(c.x, c.y))).toBe(true);
                expect(JSON.stringify(armedTrapAt(lab, new Set(), c.x, c.y)))
                    .toBe(JSON.stringify(armedTrapAt(eng, new Set(), c.x, c.y)));
            }
        }
    });
    it('an edit keeps the traps (cloneWorld carries them)', () => {
        const w = cloneWorld(loadPayload(room('level_16')).record);
        const r = applyEditOp(w, { op: 'setTile', x: 0, y: 0, tile: 1 });
        expect(r).toBeTruthy();
        expect(w.traps.length).toBe(3);
        expect(serializeMazeLevel(w).traps.length).toBe(3);
    });
});

describe('maze converted load: save → load → save is a fixed point', () => {
    it('for EVERY room of the preset (116)', () => {
        const moved = ROOMS.filter(([, s]) => {
            const save1 = saveOf(loadPayload(s));
            return saveOf(loadPayload(JSON.parse(save1))) !== save1;
        }).map(([k]) => k);
        expect(moved).toEqual([]);
    });
    it('a saved trap room carries the traps (the save is not silently stripped)', () => {
        const saved = labPayload(loadPayload(room('level_67')));
        expect(saved.level.traps.length).toBe(1);
        expect(Object.keys(saved.level.trapLib)).toEqual(Object.keys(room('level_67').playable_payload.trapLib));
    });
});

describe('maze converted load: obstacleLib rides through opaquely', () => {
    const base = () => JSON.parse(JSON.stringify(room('level_16').playable_payload));
    it('a rock entry with an unknown shape and a per-cell id survives save → load on the lab path', () => {
        const p = base();
        for (const f of ENGINE_ENTITY_FIELDS) delete p[f];
        delete p.trapLib;
        p.obstacleLib.rock_3_4 = { id: 'rock_3_4', kind: 'rock', at: '3,4', clear_set: [], struck_by: ['sword'],
            struck_from_future: { sword: ['3,5,N'] }, anything: [1, { nested: true }] };
        const once = serializeMazeLevel(deserializeMazeLevel(p));
        expect(once.obstacleLib.rock_3_4).toEqual(p.obstacleLib.rock_3_4);
        expect(serializeMazeLevel(deserializeMazeLevel(once))).toEqual(once);
    });
    it('the same entry survives on the engine path (a room with traps)', () => {
        const p = base();
        p.obstacleLib.rock_3_4 = { id: 'rock_3_4', kind: 'rock', at: '3,4', clear_set: [], struck_by: ['sword'],
            anything: [1, { nested: true }] };
        const once = serializeMazeLevel(deserializeMazeLevel(p));
        expect(once.traps.length).toBe(3);
        expect(once.obstacleLib.rock_3_4).toEqual(p.obstacleLib.rock_3_4);
        expect(serializeMazeLevel(deserializeMazeLevel(once))).toEqual(once);
    });
    it('every obstacleLib entry of every room is written back verbatim', () => {
        const differ = [];
        for (const [k, s] of ROOMS) {
            const out = serializeMazeLevel(loadPayload(s).record).obstacleLib ?? {};
            for (const [id, e] of Object.entries(s.playable_payload.obstacleLib ?? {})) {
                if (JSON.stringify(out[id]) !== JSON.stringify(e)) differ.push(`${k}/${id}`);
            }
        }
        expect(differ).toEqual([]);
    });
});

describe('maze converted load: a payload without engine fields takes no new path', () => {
    it('ENGINE_ENTITY_FIELDS are exactly the serializeMazeEntities fields the lab reader does not read itself, and the moving hazards', () => {
        expect([...ENGINE_ENTITY_FIELDS]).toEqual(['block_lib', 'traps', 'entry_gates', 'block_sinks', 'pulls', 'pulsers', 'hazards']);
    });
    it('the preset room fields the new path adopts (counts of rooms carrying each)', () => {
        const count = (f) => ROOMS.filter(([, s]) => s.playable_payload[f] !== undefined).length;
        // entry_gates 39 at fe98f37f22 → 41: train 102's no-hit (rules-7) gave L22/L25 their new entry gates.
        // ⛓ rules-axe-arc-build: 41 → 43, the SpinningAxe spin-direction gates give L61 and L71 entry gates (their door pockets).
        //   ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): 48 -> 50 on main's count.
        expect(Object.fromEntries(ENGINE_ENTITY_FIELDS.map((f) => [f, count(f)])))
            // ⛓ rules-ap-chest-solid: + 7 rooms whose AP chest is a one-sided entry gate (41 -> 48)
            // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; measured at the tip): entry_gates 50 -> 51, level_98__r2c4 (L98's room, now a level world's) carries the K-b′ entry gate.
            // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): entry_gates 51 -> 52, L94 is one level world now and carries its cliffs' and water's.
            .toEqual({ block_lib: 3, traps: 5, entry_gates: 52, block_sinks: 8, pulls: 4, pulsers: 0, hazards: 0 });
    });
});

/**
 * ⛓⛓ LAB BIOME — a pipeline sidecar's `biome` is the REGION biome (`{id: 'classic'}`), not a lab PALETTE name, and
 * `loadPayload` used to hand it to `paletteFor`, refusing every such room (*"biome {"id":"classic"} is not one of
 * [maze-v1]"*, first seen on `meta_trial` `region_2_3`). The census is over EVERY committed preset's maze sidecars
 * that carry a room and a biome, read off the disk (no count pinned: a new preset widens it, it must not break it).
 */
describe('lab biome: a sidecar\'s region biome is not the palette', () => {
    const presets = join(ROOT, 'frontend/presets');
    const dirs = (d) => readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    const BIOMED = [];
    for (const g of dirs(presets)) {
        for (const f of dirs(join(presets, g))) {
            for (const r of readdirSync(join(presets, g, f)).filter((n) => n.endsWith('_rules.json'))) {
                const rules = JSON.parse(readFileSync(join(presets, g, f, r), 'utf8'));
                for (const [player, regions] of Object.entries(rules.preset_sidecars ?? {})) {
                    for (const [region, s] of Object.entries(regions)) {
                        if (s?.substrate === 'maze' && s.playable_payload !== undefined && s.biome !== undefined) {
                            BIOMED.push([`${g}/${f}/${r}#${player}/${region}`, s]);
                        }
                    }
                }
            }
        }
    }

    it('meta_trial region_2_3 (the reported room) records a region biome object and LOADS at the default palette', () => {
        const [, s] = BIOMED.find(([k]) => k.startsWith('meta_trial/') && k.endsWith('/region_2_3'));
        expect(s.biome).toEqual({ id: 'classic' });
        const state = loadPayload(s);
        expect(state.biome).toBe('maze-v1');
        expect(state.regionBiome).toEqual({ id: 'classic' });
        expect(state.palette).toBeTruthy();
        expect(state.record.width).toBe(s.playable_payload.width);
    });

    it('EVERY committed maze sidecar that records a biome loads (none refused, palette maze-v1)', () => {
        expect(BIOMED.length).toBeGreaterThan(1);
        const refused = [];
        for (const [k, s] of BIOMED) {
            try {
                if (loadPayload(s).biome !== 'maze-v1') refused.push(`${k}: palette`);
            } catch (e) {
                refused.push(`${k}: ${e.message.slice(0, 80)}`);
            }
        }
        expect(refused).toEqual([]);
    });

    it('a sidecar-loaded room saves as a lab payload whose biome IS the palette, and that save loads back', () => {
        const [, s] = BIOMED[0];
        const saved = labPayload(loadPayload(s));
        expect(saved.biome).toBe('maze-v1');
        expect(saveOf(loadPayload(JSON.parse(JSON.stringify(saved))))).toBe(JSON.stringify(saved));
    });

    it('⛔ a LAB payload (no envelope) still refuses an unknown palette name BY NAME — nothing is coerced', () => {
        const [, s] = BIOMED[0];
        expect(() => loadPayload({ level: s.playable_payload, biome: 'pre-sword' })).toThrow(/is not one of \[maze-v1\]/);
        expect(() => loadPayload({ level: s.playable_payload, biome: { id: 'classic' } })).toThrow(/is not one of/);
    });

    it('a sidecar WITHOUT a biome carries no regionBiome key (other states unchanged)', () => {
        const [, s] = ROOMS[0];
        expect(s.biome).toBeUndefined();
        expect('regionBiome' in loadPayload(s)).toBe(false);
    });
});

/** ⛓ lab-moving-hazards (⚖ the maintainer 2026-12-24) — a level's moving hazards: saved, read, compared and copied. */
describe('moving hazards in a level', () => {
    const line = (...cells) => ({ shape: 'linear', length: cells.length, tiles: cells.map(([x, y]) => ({ x, y })), cycleLength: 2 * (cells.length - 1) });
    const level = (hazards) => ({
        width: 5, height: 3, tiles: [...Array(5).fill(1), ...Array(5).fill(0), ...Array(5).fill(1)], entrance: { x: 0, y: 1 },
        exits: [{ exit_id: 'e', x: 4, y: 1 }], obstacles: [], items: [], ...(hazards ? { hazards } : {}),
    });
    const H = line([1, 1], [2, 1], [3, 1]);

    /** ⛔ MUTANT: `serializeMazeLevel` writes the phase, or drops the field. */
    it('saved without their place in the round, in a fixed order of fields; a level without any has no such field', () => {
        const w = deserializeMazeLevel(level([H]));
        expect(w.hazards).toEqual([{ ...H, phase: 0 }]);
        tickHazards(w.hazards);
        expect(JSON.stringify(serializeMazeLevel(w).hazards)).toBe(JSON.stringify([H]));
        expect(serializeMazeLevel(deserializeMazeLevel(level()))).not.toHaveProperty('hazards');
        expect(serializeMazeLevel({ ...w, hazards: [] })).not.toHaveProperty('hazards');
    });
    /** ⛔ MUTANT: `serializeMazeLevel` without hazards: a recording made with other hazards is let through. */
    it('the comparison and a recording\'s fingerprint see a path, and never where the hazard is on it', () => {
        const [a, b, bare] = [level([H]), level([line([1, 1], [2, 1])]), level()].map(deserializeMazeLevel);
        const was = mazeWorldDigest(a);
        const moved = cloneWorld(a);
        tickHazards(moved.hazards);
        expect([worldsEqual(a, moved), mazeWorldDigest(moved) === was]).toEqual([true, true]);
        for (const other of [b, bare]) {
            expect([worldsEqual(a, other), mazeWorldDigest(other) === was]).toEqual([false, false]);
            expect(refuseReplayPreconditions({ worldDigest: was }, { world: other })).toBe(`this recording was made on a different level (digest ${was}, `
                + `this level is ${mazeWorldDigest(other)}) — the level moved or was edited`);
        }
        expect(refuseReplayPreconditions({ worldDigest: was }, { world: moved })).toBeNull();
    });
    /** ⛔ MUTANT: `cloneWorld` without its `hazards` line. */
    it('a copy and a loaded room have hazards of their own', () => {
        const file = level([H]);
        const w = deserializeMazeLevel(file);
        const copy = cloneWorld(w);
        tickHazards(copy.hazards);
        copy.hazards[0].tiles[0].x = 9;
        expect([w.hazards[0].phase, w.hazards[0].tiles[0].x, file.hazards[0].tiles[0].x]).toEqual([0, 1, 1]);
    });
    /** ⛔ MUTANT: `adoptEngineEntities` without `readableHazards`. */
    it('one the generator does not make is refused by name', () => {
        for (const broken of [{ ...H, length: 2 }, { ...H, cycleLength: 3 }, { ...H, shape: 'star' }]) {
            expect(() => deserializeMazeLevel(level([broken]))).toThrow(/not a maze level payload — hazard 0 is not one hazardPathGen makes/);
        }
    });
});
