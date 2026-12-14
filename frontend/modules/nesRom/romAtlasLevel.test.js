/**
 * nes-maze-rom S7, ⚖ the maintainer 2026-12-14 181d7db6 Q2: the `atlas_art` refusal is lifted for the plain look. A
 * committed Seedling level whose only refused feature was its atlas provenance (seedling_playthrough_maze level_1, a
 * one-room level) is wrapped as a ONE-ROOM rules.json in memory (itemActionWorld.testkit.js; nothing committed), and
 * must pack, build, boot and draw every cell in the plain look (colour + letter, as a procgen room), decoded
 * independently from the ROM file's bytes (romScreen.testkit.js). ⛔ No preset-derived value is pinned.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildRomImage } from './romImage.js';
import { featureSet } from './features.js';
import { scanHeader } from './apHeader.js';
import { unpackWorld } from './packWorld.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { planLeg } from '../../../scripts/nesrom/sphereWalk.mjs';
import { bootVanilla, decodeRomArt, romScreen } from './romScreen.testkit.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const PLAYTHROUGH = JSON.parse(readFileSync(`${REPO}frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json`, 'utf8'));
const LEVEL = 'level_1';

describe('a Seedling level in the plain look (S7, Q2: atlas_art lifted)', () => {
    it(`${LEVEL}: its sidecar carries atlas keys only beyond a plain maze, packs as one room, and every cell draws`, () => {
        const sidecar = PLAYTHROUGH.preset_sidecars['1'][LEVEL];
        const payload = sidecar.playable_payload;
        expect(Object.keys(payload).some((k) => k.startsWith('atlas') || k === 'origin' || k === 'tile_size')).toBe(true);
        const rules = oneRoomRules(payload, { isPayload: true, game: 'Seedling level_1 one room', room: LEVEL });
        // the atlas keys are inert: the room needs nothing a procgen room does not
        expect(featureSet(rules.preset_sidecars['1'])).not.toContain('atlas_art');
        const built = buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
        const bytes = built.bytes;
        const { offset, header: H } = scanHeader(bytes.subarray(16));
        const t = unpackWorld(bytes.subarray(rel.layout.image.data_slot_file_offset, 16 + offset));
        const art = decodeRomArt(bytes, rel.layout);
        const { mb, box } = bootVanilla(bytes, H, rel.layout);
        const DBG = parseInt(rel.layout.debug_mirror.offset, 16), INV = parseInt(rel.layout.debug_mirror.fields.inventory, 16);
        const counts = () => Uint8Array.from({ length: t.itemCount + 1 }, (_, id) => (id ? mb(DBG - parseInt(rel.layout.mailbox.offset, 16) + INV + id) : 0));
        const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: counts() }) });
        const { room, cells } = scr.roomCells();
        expect([room.width, room.height]).toEqual([payload.width, payload.height]);
        const bad = cells.map((c) => ({ c, m: scr.mismatches(...scr.cellTile(c), c.bg, c.sprites) })).filter((x) => x.m.bad)
            .map((x) => `(${x.c.cx},${x.c.cy}) ${x.c.why}: ${x.m.bad} px`);
        expect(bad).toEqual([]);
        // the plain look: no art-sourced look (Seedling art and CHR banking come later)
        const report = built.packed.art.report;
        expect(report.length).toBeGreaterThan(0);
        expect(report.filter((l) => l.source === 'art')).toEqual([]);
    });

    it(`${LEVEL}: it plays to its goal on the ROM, vanilla (no host), 0 divergences vs the model and step`, () => {
        const rules = oneRoomRules(PLAYTHROUGH.preset_sidecars['1'][LEVEL].playable_payload, { isPayload: true, game: 'Seedling level_1 one room', room: LEVEL });
        const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
        const rig = createRig(world, { vanilla: true });
        rig.boot();
        const locations = Object.values(rules.regions['1']).flatMap((r) => r.locations.map((l) => l.name));
        // greedily: walk to any location reachable with what is held, until none is left (the one-room wrapper has no
        // sphere log; the goal is a location like the others)
        for (let progress = true; progress && rig.model.goal !== 1;) {
            progress = false;
            for (const name of locations) {
                if (rig.js.checked.has(name)) continue;
                const at = { room: rig.js.room, x: rig.js.state.player_pos.x, y: rig.js.state.player_pos.y };
                const leg = planLeg(rig.rooms, at, name, rig.held());
                if (!leg) continue;
                for (const input of leg.inputs) rig.press(input);
                progress = true;
                break;
            }
        }
        const res = rig.result();
        expect(res.divergences).toEqual([]);
        expect(res.goal).toBe(1);
        expect(res.checks).toBeGreaterThan(0);
    });
});
