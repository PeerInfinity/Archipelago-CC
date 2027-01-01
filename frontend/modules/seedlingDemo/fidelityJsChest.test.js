/**
 * fidelity JSCHEST — THE JS RUNTIME'S AP CHESTS OPEN ONLY FROM BELOW (⚖ the maintainer 2026-12-31, "Yes, A.").
 *
 * The game opens a chest for a player on the one-pixel line under its bottom edge while no other Solid overlaps it
 * (`Chest.as:62-63` = `APChest.as:75`); the JS page took an `<apitem kind="chest">` on touch, from any side. The set is
 * the production load of the shipped playthrough world (`jsRuntimeVanillaDelivery.test.js`'s arrangement), and the
 * chests are its own.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { chestStanceBand } from './chest.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { planLevelSetChunks } from './levelSetValidator.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { HITBOX } from './playerPhysicsV1.js';
import { loadSeedlingRandomizer } from '../flashPanel/seedlingRandomizerWiring.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const GAME = readJson('frontend/modules/flashPanel/games/seedling.json');
const MAP_DOC = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
const PT = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
const LOCATIONS = new Map(Object.values(PT.regions).flatMap((regions) => Object.entries(regions))
    .flatMap(([region, r]) => (r.locations ?? []).map((l) => [l.name, { ...l, region, parent_region_name: region }])));
const LOADED = await loadSeedlingRandomizer({
    flashPanel: PT.flash_panel['1'], manifest: null, transport: 'js', rawRules: PT, locations: LOCATIONS,
    playerId: Object.keys(PT.regions)[0], gameConfig: GAME, baseUrl: pathToFileURL(join(ROOT, 'frontend/')).href,
    fetchJson: async (u) => JSON.parse(readFileSync(fileURLToPath(u), 'utf8')),
    importModule: (u) => import(/* @vite-ignore */ u),
});

function delivered() {
    const rt = createJsRuntime();
    rt.game.configure(JSON.stringify({ classes: GAME.classes, state_properties: GAME.state_properties }));
    rt.setVanilla(MAP_DOC);
    expect(planLevelSetChunks(LOADED.set).chunks.map((c) => rt.game.botLoadLevels(JSON.stringify(c))).at(-1)).toBe('ok');
    return rt;
}
/** Boots with the player AT (x, y): the `Game` constructor's arguments are half a tile less (`new Player(x + 8, y + 8)`). */
function startAt(level, px, py) {
    const [x, y] = [px - 8, py - 8];
    const rt = delivered();
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
    rt.tick();
    return rt;
}
const CHESTS = (() => {
    const rt = delivered();
    return [...rt.mounted.apItems].flatMap(([level, items]) => items.filter((a) => a.chest).map((a) => ({ level, ...a })));
})();
const taken = (rt, c) => rt.events.some((e) => e.type === 'check' && e.level === c.level && e.tag === c.tag);
const overlaps = (a, b) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;

describe('the delivered chests on the JS runtime', () => {
    it('are exactly the original map\'s chests, each a Solid of its room and none a touch item', () => {
        const vanilla = MAP_DOC.levels.flatMap((l) => l.entities.filter((e) => e.type === 'chest')
            .map((e) => `${l.level}:${e.x},${e.y}`)).sort();
        expect(vanilla.length).toBeGreaterThan(0);
        expect(CHESTS.map((c) => `${c.level}:${c.x},${c.y}`).sort()).toEqual(vanilla);
    });

    it.each(CHESTS.map((c) => [`L${c.level} @${c.x},${c.y}`, c]))('%s: closed from the other three sides, whatever free side is pushed', (_n, c) => {
        const sides = [['right', -6, 8], ['left', 22, 8], ['down', 8, -6]]
            .map(([key, dx, dy]) => ({ key, x: c.x + dx, y: c.y + dy }));
        let pushed = 0;
        for (const s of sides) {
            const rt = startAt(c.level, s.x, s.y);
            if (rt.halted || rt.run.level !== c.level) continue;
            const box = playerBoxAt(s.x, s.y);
            const world = rt.run.world;
            if ([...world.solids, ...world.objectSolids].some((o) => overlaps(o.rect, box))) continue;
            pushed += 1;
            for (let t = 0; t < 20 && !rt.halted && rt.run.level === c.level; t += 1) {
                rt.tick(new Set([s.key]));
                // the line under the chest is the one place that opens it: a body that drifted there proves nothing here
                if (playerBoxAt(rt.run.state.x, rt.run.state.y).bottom > c.y + 16) break;
                expect(taken(rt, c), `${s.key} at tick ${t}`).toBe(false);
            }
            expect(rt.view().apItems.filter((a) => a.tag === c.tag)).toEqual([]);
        }
        c.pushed = pushed;
    });
    it('the three sides were really pushed at most of the chests', () => {
        expect(CHESTS.filter((c) => c.pushed > 0).length).toBeGreaterThan(CHESTS.length / 2);
    });

    it('a chest opens from the line under it, reports its check once, and is gone on the next entry', () => {
        const opened = [];
        const shut = [];
        for (const c of CHESTS) {
            const [y] = chestStanceBand(c.x, c.y, HITBOX);
            const rt = startAt(c.level, c.x + 8, y);
            for (let t = 0; t < 5 && !rt.halted; t += 1) rt.tick(new Set());
            if (!taken(rt, c)) { shut.push(c.level); continue; }
            expect(rt.events.filter((e) => e.type === 'check' && e.level === c.level && e.tag === c.tag)).toHaveLength(1);
            rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [c.level, c.x, y - 8] }]);
            for (let t = 0; t < 5 && !rt.halted; t += 1) rt.tick(new Set());
            expect(rt.events.filter((e) => e.type === 'check' && e.level === c.level && e.tag === c.tag)).toHaveLength(1);
            opened.push(`L${c.level}`);
        }
        // L38's stands under a Cover until its button is pressed: another Solid overlaps it, so the line alone is not enough.
        expect(shut).toEqual([38]);
        expect(opened.length).toBe(CHESTS.length - 1);
    });
});
