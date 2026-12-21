import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { dangerAt, forbiddenByDanger } from './dangerMap.js';
import { createLevelRun } from './levelRun.js';
import { createLightsFight, lightsFightView } from './lightBoss.js';
import { playerBoxAt } from './playerPhysicsV2.js';

/**
 * `forbiddenByDanger` reads the run's enemy lists once for a whole search. This compares it, ask by ask, with the plain
 * `dangerAt`, which reads them every time: the same answer, and the same error where one throws. Every level of the
 * game, from every entrance to it, at three moments of the visit, over a grid of cells and several horizons.
 */
const levels = indexLevels(JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8')));
const source = levelSourceFromAtlas(levels);
const HORIZONS = [0, 1, 7, 31, 90];
const FAMILIES = ['chasers', 'spinnerBodies', 'wallFlyerBodies', 'turrets', 'darkTraps', 'drillBodies'];

const answer = (fn) => { try { return fn(); } catch (e) { return `threw ${e.message}`; } };
const snapshot = (run) => JSON.stringify(FAMILIES.map((f) => answer(() => run.entities(f))), (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));

const GRID = 60; // cells asked about, per entrance, moment and horizon

/** level → where the game puts the player who comes in through each door, portal or fall that leads there. */
const entrances = new Map();
for (const rec of levels.values()) for (const { attrs } of rec.entities ?? []) {
    const [to, x, y] = [attrs?.to, attrs?.playerx, attrs?.playery].map(Number);
    if (![to, x, y].every(Number.isFinite) || !levels.has(to)) continue;
    if (!entrances.has(to)) entrances.set(to, new Map());
    entrances.get(to).set(`${x},${y}`, { x, y });
}

/** Every ask of one standing run, both ways. `seen` counts the kinds of danger met, so an empty comparison shows. */
function compareAsks(run, where, seen) {
    const before = snapshot(run);
    const forbidden = forbiddenByDanger(run, playerBoxAt);
    const { width, height } = run.world;
    const step = Math.max(6, Math.sqrt(width * height * 256 / GRID));
    // the grid, and the cell each live chaser stands in (the grid can miss a body)
    const cells = (answer(() => run.entities('chasers')) || []).filter?.((b) => Number.isFinite(b.x)).map((b) => [b.x, b.y]) ?? [];
    for (let y = 8; y < height * 16; y += step) for (let x = 8; x < width * 16; x += step) cells.push([x, y]);
    const wrong = [];
    for (const h of HORIZONS) for (const [x, y] of cells) {
        const tick = run.ticksCompleted + h;
        const plain = answer(() => dangerAt(run, tick, playerBoxAt(x, y)));
        const want = typeof plain === 'string' ? plain : plain.danger;
        const got = answer(() => forbidden(tick, x, y));
        seen.asks += 1;
        if (got !== want) wrong.push({ where, h, x, y, want, got });
        if (typeof plain === 'string') seen.threw += 1;
        else for (const s of plain.sources) seen[s.kind] = (seen[s.kind] ?? 0) + 1;
    }
    expect(snapshot(run), `${where}: an ask wrote to the run's rows`).toBe(before);
    return wrong;
}

describe('forbiddenByDanger over a run that stands still', () => {
    const seen = { asks: 0, threw: 0 };
    it('answers every ask as the plain dangerAt does, in every level, from every entrance', () => {
        const wrong = []; const skipped = []; let rooms = 0;
        for (const [level, spots] of entrances) for (const at of spots.values()) {
            const where = `level ${level} from (${at.x},${at.y})`;
            let run;
            try {
                run = createLevelRun({ levelSource: source, boot: { level, ...at }, noclip: false, noDamage: false, roles: ['blocking', 'trigger', 'pickup', 'proximity-hazard', 'combat'] });
            } catch (e) { skipped.push(`${where}: ${e.message.slice(0, 120)}`); continue; }
            rooms += 1;
            for (const stand of [0, 20, 70]) {
                try { while (run.ticksCompleted < stand && run.level === level) run.advance(new Set()); } catch (e) { skipped.push(`${where} at ${stand}: ${e.message.slice(0, 120)}`); break; }
                if (run.level !== level) break;
                wrong.push(...compareAsks(run, `${where} at ${stand}`, seen));
            }
        }
        expect(wrong.slice(0, 5)).toEqual([]);
        // not an empty comparison: most entrances stand still long enough, and every kind of danger a boot meets was met
        expect(rooms).toBeGreaterThan(entrances.size);
        expect(skipped.length).toBeLessThan(rooms / 5);
        expect(Object.keys(seen)).toEqual(expect.arrayContaining(['enemy', 'arrow', 'spinner', 'bomb', 'crusher', 'hazard', 'spit', 'chaser']));
    }, 120000);

    const boot = (level) => createLevelRun({ levelSource: source, boot: { level, ...([...(entrances.get(level)?.values() ?? [])][0] ?? { x: 80, y: 120 }) }, noclip: false, noDamage: false, roles: ['blocking', 'combat'] });
    const having = (run, families) => Object.create(run, { entities: { value: (f) => (Object.hasOwn(families, f) ? families[f]() : run.entities(f)) } });

    it('the L69 lights fight: its shots are stepped to each asked tick', () => {
        const fight = createLightsFight({ x: 72, y: 72, flierNum: 6, tag: 0 });
        Object.assign(fight, { introUp: false, madeFliers: true, intro: { talking: false, talked: true, d: null, removedPending: false }, time: 1000,
            shots: [{ id: 'shot#0', removed: false, removedBy: null, x: 40, y: 40, vx: 1, vy: 0 }] });
        const run = having(boot(69), { lightsFight: () => [lightsFightView(fight)] });
        const forbidden = forbiddenByDanger(run, playerBoxAt);
        const got = []; const want = [];
        for (let h = 0; h < 40; h += 1) for (let x = 30; x < 100; x += 5) {
            got.push(forbidden(run.ticksCompleted + h, x, 40));
            want.push(dangerAt(run, run.ticksCompleted + h, playerBoxAt(x, 40)).danger);
        }
        expect(got).toEqual(want);
        expect(new Set(got).size).toBe(2);
    });

    it('a read that throws, throws at every ask, as the plain one does', () => {
        const run = having(boot(22), { spinnerBodies: () => { throw new Error('no such reading'); } });
        const forbidden = forbiddenByDanger(run, playerBoxAt);
        expect(() => dangerAt(run, 5, playerBoxAt(40, 40))).toThrow('no such reading');
        for (let i = 0; i < 3; i += 1) expect(() => forbidden(5, 40, 40)).toThrow('no such reading');
    });

    it('reads a list once while the run stands, and again after a step', () => {
        const base = boot(22); let reads = 0;
        const run = having(base, { wallFlyerBodies: () => { reads += 1; return base.entities('wallFlyerBodies'); } });
        const forbidden = forbiddenByDanger(run, playerBoxAt);
        for (let i = 0; i < 50; i += 1) forbidden(run.ticksCompleted + 3, 40 + i, 40);
        expect(reads).toBe(1);
        base.advance(new Set());
        forbidden(run.ticksCompleted + 3, 40, 40);
        expect(reads).toBe(2);
    });
});
