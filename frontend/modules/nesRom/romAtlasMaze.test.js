/**
 * nes-maze-rom S10: the two worlds scrolling and the absent-item rule are for (⚖ the maintainer 2026-12-15 92620a11).
 *
 * (a) `seedling_atlas_maze/AP_1`, WHOLE (every room, every entrance, every reachable cell): it has rooms over one screen, and gates naming items it does not have, which
 *     convert as never opening, as the JS maze plays them. The packed stepper equals mazeRoom `step` over every reachable
 *     state × input × subset of the items each room's mechanisms name; the ROM equals both on seeded walks from EVERY
 *     entrance, with nothing held and with everything held, and its picture is right at rest in every room.
 * (b) L57 and the overrun of engine 0.9.0: with every item of the level arriving in one host poll while the player walks,
 *     the main loop of 0.9.0 ran past a frame (30,568 cycles of 29,780; measured in S10). Read from the ROM's own clock,
 *     as romBurst.test.js does: the mailbox `tick` advances once a frame on every frame.
 * ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPresetRules, REPO_ROOT } from '../../../scripts/nesrom/engineRelease.mjs';
import { jsArrive } from '../../../scripts/nesrom/jsReference.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { packWorld, unpackWorld } from './packWorld.js';
import { CMD_ARRIVE, gateOpen } from './packedStepper.js';
import { ruleItemCounts } from './ruleBytecode.js';
import { SCREEN_CELLS } from './features.js';
import { playthroughRules, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { DIR_BUTTONS, rel, rng, S10_FEATURES, scrollRig } from './scroll.testkit.js';

describe('seedling_atlas_maze/AP_1 on the NES', () => {
    const rules = readPresetRules(join(REPO_ROOT, 'frontend/presets/seedling_atlas_maze/AP_1'));
    const packed = packWorld(rules, { art: nesArtSourcesSync(rules), engineFeatures: S10_FEATURES });
    const t = unpackWorld(packed.bytes);

    it('it needs both: rooms over one screen, and gates naming items it does not have, which never open by them', () => {
        expect(t.rooms.filter((r) => r.width > SCREEN_CELLS.width || r.height > SCREEN_CELLS.height).length).toBeGreaterThan(0);
        expect(packed.absentItems.length).toBeGreaterThan(0);
        for (const n of packed.absentItems) expect(Object.keys(rules.items['1'])).not.toContain(n);
        // a gate that asks only for absent items stays shut with every item held
        const all = new Uint8Array(t.itemCount + 1).fill(255);
        const only = packed.manifest.gates.filter((g) => {
            const names = [...ruleItemCounts(g.rule).keys()];
            return names.length > 0 && names.every((n) => packed.absentItems.includes(n));
        });
        expect(only.length).toBeGreaterThan(0);
        for (const g of only) expect(gateOpen(t, g.id, all), `gate ${g.id}`).toBe(false);
    });

    it('the packed stepper equals `step`: every reachable state × input × subset, every room', () => {
        const { n, divergences, capped } = sharedDifferential({ ...packed, rules });
        console.log('atlas_maze exhaustive', JSON.stringify(n));
        expect(capped).toBe(false);
        expect(divergences.slice(0, 5)).toEqual([]);
        // no inventory opens its gates, so its states are its floor cells: every one is reached from an entrance
        const floor = t.rooms.reduce((a, r) => a + r.walls.filter((v) => !v).length, 0);
        expect(n.states).toBeGreaterThan(0);
        expect(n.states).toBeLessThanOrEqual(floor);
        expect(n.refusals).toBeGreaterThan(0);
    }, 120000);

    for (const held of ['nothing', 'everything']) {
        it(`the ROM on walks from every entrance with ${held} held: 0 divergences, every room visited, the picture right in each`, () => {
            const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
            const s = scrollRig(rules, { world, rig: { gateMode: held === 'nothing' ? 0 : 1 } });
            if (held === 'everything') for (let id = 1; id <= t.itemCount; id++) s.rig.grant(id);
            const regionName = (id) => packed.manifest.regions.find((x) => x.id === id).name;
            const r = rng(held.length);
            const rooms = new Set(), wrong = [];
            let cameras = 0;
            for (let e = 1; e <= t.entranceCount; e++) {
                s.rig.queue.push({ cmd: CMD_ARRIVE, arg: e, js: () => jsArrive(s.rig.js, { room: regionName(t.entranceRoom[e]), x: t.entranceX[e], y: t.entranceY[e] }) });
                s.rig.sendNext();
                s.rig.settle(`ARRIVE(${e})`);
                const room = s.rig.model.room;
                let d = Math.floor(r() * 4);
                const c0 = s.camera();
                for (let k = 0; k < 60 && s.rig.model.room === room; k++) {
                    if (r() < 0.3) d = Math.floor(r() * 4);
                    // not through an exit: its answer is the JS reference's (the exits' own legs are the sphere walks')
                    const at = { x: s.rig.model.x + [0, 1, 0, -1][d], y: s.rig.model.y + [-1, 0, 1, 0][d] };
                    const rm = t.rooms[room - 1], c = at.y * rm.width + at.x;
                    if ([...Array(rm.overlay.n).keys()].some((i) => rm.overlay.cell[i] === c && rm.overlay.kind[i] === 3)) continue;
                    s.rig.pad({ dir: d });
                }
                for (let i = 0; i < 40; i++) s.rig.frame();
                const c1 = s.camera();
                if (c1.x !== c0.x || c1.y !== c0.y) cameras += 1;
                rooms.add(s.rig.model.room);
                const p = s.atRest();
                if (p.bad) wrong.push(`entrance ${e} room ${room}: ${JSON.stringify(p)}`);
            }
            expect(wrong).toEqual([]);
            expect(s.rig.divergences).toEqual([]);
            expect(rooms.size).toBe(t.rooms.length);
            expect(cameras).toBeGreaterThan(0);
        }, 60000);
    }
});

describe('L57: every item arrives in one host poll while the player walks (the 0.9.0 overrun)', () => {
    it('the main loop completes every frame, whichever step and frame the items meet', () => {
        const rules = levelRules(playthroughRules(), 'level_57');
        const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
        const items = unpackWorld(world.built.packed.bytes).itemCount;
        const stalls = [];
        let runs = 0, steps = 0;
        for (let before = 0; before < 24; before += 4) {
            for (let delay = 0; delay < 3; delay++) {
                const r = rng(before + 1);
                const rig = createRig(world, { gateMode: 0, exits: 'cycle' });
                rig.boot();
                let d = 0;
                for (let i = 0; i < before; i++) { if (r() < 0.3) d = Math.floor(r() * 4); rig.pad({ dir: d }); }
                const mb = (o) => rig.emu.readMem(rel.layout.mailbox.space, o);
                const tick = () => mb(0x08) | (mb(0x09) << 8);
                if (mb(0x05) !== rel.layout.rom_states.PLAYING) continue;
                runs += 1;
                for (let id = 1; id <= items; id++) rig.host.grant(id);
                for (let i = 0; i < delay; i++) rig.frame();
                let last = tick();
                const s0 = mb(0x0C);
                for (let f = 0; f < 16; f++) {
                    rig.emu.setButtons(f % 2 ? [] : [DIR_BUTTONS[(d + (f >> 1)) % 4]]);
                    rig.frame();
                    if (tick() - last !== 1) stalls.push(`after ${before} steps, items ${delay} frames early, frame ${f}: tick +${tick() - last}`);
                    last = tick();
                    if (mb(0x05) !== rel.layout.rom_states.PLAYING) break; // left the level: a room load blanks frames
                }
                steps += mb(0x0C) - s0;
            }
        }
        expect(runs).toBeGreaterThan(6);
        expect(steps).toBeGreaterThan(0);
        expect(stalls).toEqual([]);
    });
});
