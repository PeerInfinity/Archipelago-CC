/**
 * nes-maze-rom S4: the maze-only concept world `concept_maze` AP_1 as a ROM, with ZERO engine commits (the S3d
 * engine release as it stands). The world (procgenPipeline `CONCEPT_MAZE_STATE`, ⚖ the maintainer 2026-12-10 Q8: a
 * committed preset) has both concept gates in the maze, guardian (the sword's rule) and water (the swim's), and two
 * coloured keys behind plain rule gates. Built on demand in memory (ROMs are never committed, ⚖ 852cb36e).
 *
 *   every leg of romWalks.test.js on it: the sphere walk to goal = 1, bounded random walks with grants, the
 *     vanilla walk, STAY/PARK, the EXIT_PENDING save state; and the first inventories of the lattice
 *     (romDifferential.test.js's leg): 0 divergences vs the engine model and mazeRoom `step`;
 *   the pixels: walked in VANILLA (no host) to each concept gate's room while the gate is closed, every pixel of
 *     the room equals the ROM's own bytes decoded independently (romScreen.testkit.js), and the gate cell's dominant
 *     colour is its CONTENT-SET row's colour (the maze's default content set, `presentedLook`), quantised, and held in
 *     the ROM's palette bytes for that look's sub-palette; likewise each concept item's sprite.
 * ⛔ No preset-derived value is pinned (the gates are found by their concept, the colours read from the content set).
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    buildWorld, runDifferential, runRandomWalks, runSaveStateLeg, runSphereWalk, runStayParkWalk, runVanillaWalk,
} from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { scanHeader } from './apHeader.js';
import { MB } from './apnesHost.js';
import { buildArt } from './chr.js';
import { KIND_GATE, KIND_LOCATION } from './dataFormat.js';
import { buildManifest } from './manifest.js';
import { gateOpen } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { readMazeRules } from './worldInput.js';
import { bootVanilla, decodeRomArt, dominant, pathToRoom, rgb, romScreen } from './romScreen.testkit.js';
import { CONCEPTS } from '../procgenCore/concepts.js';
import { MAZE_DEFAULT_CONTENT_PACK, presentedLook } from '../mazeRoom/mazeContent.js';
import { defaultContentSetOf } from '../procgenPipeline/worldContent.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const P = 'concept_maze/AP_1';
const rel = loadEngineRelease();
const RULES = readPresetRules(join(REPO, 'frontend/presets', P));
const WORLD = buildWorld({ engine: rel.engine, layout: rel.layout, rules: RULES });
const clean = (r) => { expect(r.error).toBeUndefined(); expect(r.divergences).toEqual([]); };

describe(`${P}: every leg on the ROM, 0 divergences vs the engine model and step`, () => {
    it('the sphere walk: goal = 1, every check echoed through the ring', () => {
        const r = runSphereWalk({ world: WORLD });
        clean(r);
        expect(r.goal).toBe(1);
        expect(r.checks).toBeGreaterThanOrEqual(r.locations);
        expect(r.grants).toBe(r.checks);
        expect(r.refused).toBe(0);
        expect(r.gate_passes).toBeGreaterThan(0);
    });

    it('8 random walks × 80 inputs with random grants, exits answered with the vanilla ARRIVE', () => {
        const r = runRandomWalks({ world: WORLD, walks: 8, moves: 80, seed: 3, grantRate: 0.08 });
        expect(r.runs.flatMap((x) => x.divergences)).toEqual([]);
        expect(r.total.step_refusal_agree).toBe(r.total.moves);
        for (const f of ['accepted', 'refused', 'grants', 'unknown_grants', 'gate_refusals']) expect(r.total[f], f).toBeGreaterThan(0);
    });

    it('vanilla (no host): a scripted walk reaches goal = 1; each check granted its own item once', () => {
        const r = runVanillaWalk({ world: WORLD });
        clean(r);
        expect(r.vanilla).toBe(true);
        expect(r.goal).toBe(1);
        expect(r.vanilla_grants).toBe(r.checks);
    });

    it('STAY puts the player back, PARK parks until ARRIVE', () => {
        const r = runStayParkWalk({ world: WORLD, moves: 300 });
        clean(r);
        expect(r.stays).toBeGreaterThan(0);
        expect(r.parks).toBeGreaterThan(0);
    });

    it('an input during EXIT_PENDING is ignored; a save-state reload resends the kept answer and refills the ring', () => {
        let kept = null;
        for (let seed = 1; seed <= 4 && !kept; seed++) {
            const r = runSaveStateLeg({ world: WORLD, seed });
            clean(r);
            expect(r.ignored).toBe(1);
            expect(r.refilled).toBeGreaterThan(0);
            expect(r.resent, `seed ${seed}`).toBe(r.answer_kept ? 1 : 0);
            if (r.answer_kept) kept = r;
        }
        expect(kept).not.toBeNull();
    });

    it('the lattice leg: the first inventories of the gate-item lattice, both gate modes', () => {
        const r = runDifferential({ engine: rel.engine, layout: rel.layout, rules: RULES, moves: 250, maxInventories: 4, gateModes: [0, 1] });
        expect(r.runs.length).toBe(2 * r.inventories);
        expect(r.inventories).toBeGreaterThan(1);
        for (const run of r.runs) clean(run);
        expect(r.total.gate_refusals).toBeGreaterThan(0);
    });
});

describe(`${P} on screen: each concept gate shows its content-set colour, from the ROM's own bytes`, () => {
    const ROM = WORLD.rom;
    const input = readMazeRules(RULES, '1');
    const art = buildArt(input, buildManifest(input), nesArtSourcesSync(RULES));
    const set = defaultContentSetOf([MAZE_DEFAULT_CONTENT_PACK]);
    const sidecars = RULES.preset_sidecars['1'];
    const defs = Object.assign({}, ...Object.values(sidecars).map((s) => s.playable_payload.obstacleLib ?? {}));
    const conceptGates = Object.values(defs).filter((d) => typeof d.concept === 'string');
    const { offset, header: H } = scanHeader(ROM.subarray(16));
    const t = unpackWorld(ROM.subarray(rel.layout.image.data_slot_file_offset, 16 + offset));
    const rom = decodeRomArt(ROM, rel.layout);
    const lookOf = (what) => art.looks.find((l) => l.what === what);
    const itemConcepts = ['sword', 'swim'].map((cid) => ({ cid, id: CONCEPTS[cid].item.id, colour: presentedLook(set, 'item', cid)?.color }));

    it('the world paints both gate concepts, each a look of its own, in two distinct NES colours', () => {
        expect(conceptGates.map((d) => d.concept).sort()).toEqual(['guardian', 'water']);
        const nes = conceptGates.map((d) => art.flat.get(presentedLook(set, 'gate', d.concept).color));
        expect(new Set(nes).size).toBe(2);
        for (const d of conceptGates) expect(lookOf(`gate ${d.id}`)?.layer, d.id).toBe('bg');
    });

    for (const concept of ['guardian', 'water']) {
        it(`${concept}: walked to in VANILLA while closed, every pixel = the ROM's bytes; the gate's dominant colour = the content set's`, () => {
            const def = conceptGates.find((d) => d.concept === concept);
            const look = lookOf(`gate ${def.id}`);
            const want = presentedLook(set, 'gate', concept).color;
            expect(def.color).toBe(want); // the payload carries the content set's look
            const roomHasClosed = (roomId, e) => {
                const ov = t.rooms[roomId - 1].overlay;
                for (let i = 0; i < ov.n; i++) if (ov.kind[i] === KIND_GATE && ov.arg2[i] === look.id && !gateOpen(t, ov.arg[i], e.counts, 0, null)) return true;
                return false;
            };
            const plan = pathToRoom(t, roomHasClosed);
            expect(plan, `no room with a closed ${def.id} is reachable in vanilla`).not.toBeNull();
            const { mb, box, press } = bootVanilla(ROM, H, rel.layout);
            for (const inp of plan.path) press(inp);
            expect(mb(MB.region_id) | (mb(MB.region_id + 1) << 8)).toBe(plan.e.room);
            const DBG = parseInt(rel.layout.debug_mirror.offset, 16) - parseInt(rel.layout.mailbox.offset, 16);
            const INV = parseInt(rel.layout.debug_mirror.fields.inventory, 16);
            const counts = () => Uint8Array.from({ length: t.itemCount + 1 }, (_, id) => (id ? mb(DBG + INV + id) : 0));
            expect(Array.from(counts())).toEqual(Array.from(plan.e.counts.subarray(0, t.itemCount + 1)));
            const scr = romScreen({ fb: () => box.fb, mb, t, art: rom, H, gates: () => ({ counts: counts() }) });
            const { cells } = scr.roomCells();
            let bad = 0;
            for (const cell of cells) bad += scr.mismatches(...scr.cellTile(cell), cell.bg, cell.sprites).bad;
            expect(bad, `room ${plan.e.room}: pixels that differ from the ROM's bytes`).toBe(0);

            const gateCells = cells.filter((c) => c.why === 'gate' && c.gate === look.id && c.sprites.length === 0);
            expect(gateCells.length).toBeGreaterThan(0);
            const nes = art.flat.get(want);
            const L = rom.look(look.id);
            expect(rom.palettes.slice(L.sub * 4 + 1, L.sub * 4 + 4), `${def.id}: the ROM's palette bytes`).toContain(nes);
            for (const cell of gateCells) expect(dominant(scr.shown(...scr.cellTile(cell))), def.id).toBe(rgb(nes));

            // each concept item's sprite still lying in this room shows the content set's item colour
            const ov = t.rooms[plan.e.room - 1].overlay;
            let itemCells = 0;
            for (const { id, colour } of itemConcepts) {
                const il = lookOf(`item ${id}`);
                for (let i = 0; i < ov.n; i++) {
                    if (ov.kind[i] !== KIND_LOCATION || rom.locationLook(ov.arg[i]) !== il?.id) continue;
                    const cell = cells.find((c) => c.c === ov.cell[i]);
                    if (!cell.sprites.includes(il.id)) continue; // already taken
                    const ines = art.flat.get(colour);
                    const SL = rom.look(il.id);
                    expect(rom.palettes.slice(16 + SL.sub * 4 + 1, 16 + SL.sub * 4 + 4), id).toContain(ines);
                    expect(dominant(scr.shown(...scr.cellTile(cell))), id).toBe(rgb(ines));
                    itemCells += 1;
                }
            }
            // the gate's own item lies in its room in this world (measured; a world without that would read 0 here)
            expect(itemCells, 'concept item sprites checked in this room').toBeGreaterThan(0);
        });
    }
});
