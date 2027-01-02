/**
 * ⛓ SEEDLING FIDELITY DRILLSIGHT — `CONTACT_FIDELITY.drillSightLineGame` against the game (the key ships ON, ⚖ the maintainer 2026-12-27; each row
 * names its arm): on a room's first update a drill sees and hops through tile walls, and no door of the game puts the
 * player where that shows.
 *
 * GAME ROWS: `fixtures/drillsight-witness/<shape>.json` (p4g, two fresh pages per shape,
 * `probe-seedling-podtrap.mjs --table=drillsight --record`); the shapes are `fidelityDrillSight.js`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS } from './contactFidelity.js';
import { DRILL, drillRect } from './drill.js';
import {
    DRILLSIGHT_KEY, DRILLSIGHT_PAGE, DRILLSIGHT_SHAPES, DRILLSIGHT_WITNESS_DIR, compareDrillSight, drillSightShape, drillsIn,
    replayDrillSight,
} from './fidelityDrillSight.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { buildLevelWorld } from './levelWorld.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const SRC = SETS.vanillaSource;
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', DRILLSIGHT_WITNESS_DIR, `${name}.json`), 'utf8'));
const against = (name, on) => {
    const rec = recording(name);
    const model = replayDrillSight(drillSightShape(name), SRC, { [DRILLSIGHT_KEY]: on });
    return { rec, model, diff: compareDrillSight(rec, model.rows) };
};
const SAME = { player: [], hits: [], drills: [] };
const names = DRILLSIGHT_SHAPES.map((s) => s.name);
const placed = names.filter((n) => n.startsWith('placed-'));
const played = names.filter((n) => !n.startsWith('placed-'));
const rooms = SETS.vanilla.rooms.map((r) => ({ level: r.id, entities: SRC(r.id).entities }));
const drillRooms = rooms.filter((r) => r.entities.some((e) => e.type === 'drill'));
/** Every door of the game that leads into a room with a drill, and where it puts the player. */
const arrivals = rooms.flatMap((r) => r.entities.filter((e) => drillRooms.some((d) => String(d.level) === String(e.attrs?.to)))
    .map((e) => ({ from: r.level, level: Number(e.attrs.to), x: Number(e.attrs.playerx), y: Number(e.attrs.playery) })));

describe('DRILLSIGHT — the key and the recordings', () => {
    it('the key ships ON', () => expect(CONTACT_FIDELITY_DEFAULTS[DRILLSIGHT_KEY]).toBe(true));
    it.each(names.map((n) => [n]))('%s: this shape\'s tape on the vanilla set, a sample for every tick, and its runs agree', (name) => {
        const s = drillSightShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([DRILLSIGHT_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
    });
});

describe('DRILLSIGHT — through the doors', () => {
    it('every arrival into a room with a drill is recorded, and starts out of the drill\'s range', () => {
        const boots = DRILLSIGHT_SHAPES.filter((s) => s.name.startsWith('door-')).map((s) => JSON.stringify(s.boot)).sort();
        expect(arrivals.map(({ level, x, y }) => JSON.stringify({ level, x, y })).sort()).toEqual(boots);
        for (const a of arrivals) {
            for (const d of SRC(a.level).entities.filter((e) => e.type === 'drill')) {
                expect(Math.hypot(a.x - d.x, a.y - d.y)).toBeGreaterThan(DRILL.runRange);
            }
        }
    });
    it.each(played.map((n) => [n]))('%s: the model is the game at every tick on either arm', (name) => {
        for (const on of [false, true]) {
            const { rec, model, diff } = against(name, on);
            expect(model.error).toBe(null);
            expect(diff).toEqual({ compared: rec.tape.tick_count, ...SAME });
        }
    });
});

describe('DRILLSIGHT — placed beside a drill, with a wall between', () => {
    it.each(placed.map((n) => [n]))('%s: ON is the game at every tick; OFF the drill has not hopped on the first', (name) => {
        const on = against(name, true);
        expect(on.model.error).toBe(null);
        expect(on.diff).toEqual({ compared: on.rec.tape.tick_count, ...SAME });
        expect(against(name, false).diff.drills[0]).toBe(1);
    });
    it.each([['placed-l91-east'], ['placed-l91-north']])('%s: the drill lands inside the wall, and never leaves it', (name) => {
        const rec = recording(name);
        const [first] = drillsIn(rec.samples[0]);
        const r = drillRect(first);
        const walls = buildLevelWorld(SRC(rec.tape.boot.level), {}).solidBoxesForMover({}).filter((b) => String(b.tag).startsWith('tile:'));
        expect(walls.some((b) => r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y)).toBe(true);
        expect(rec.samples.every((s) => drillsIn(s)[0].x === first.x && drillsIn(s)[0].y === first.y)).toBe(true);
    });
});
