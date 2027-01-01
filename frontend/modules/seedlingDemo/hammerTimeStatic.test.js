/**
 * SEEDLING HAMMER-PHASE TIME-STATIC: the TIME rung doesn't search for a way to an aim that a body which never moves
 * covers completely (`staticBodyCovering`). Two halves: the answer it skips really is a no, in every room; and the played
 * game's Level 36 request, which spent nearly its whole solve in that search, is solved without it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { forbiddenByDanger, staticBodyCovering } from './dangerMap.js';
import { replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource } from './levelSource.js';
import { planDash } from './mover.js';
import { playerBoxAt } from './playerPhysicsV2.js';

const levels = indexLevels(JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8')));
const source = levelSourceFromAtlas(levels);
const REQUEST = JSON.parse(readFileSync(new URL('./fixtures/hammer-time-static/l36-request.json', import.meta.url), 'utf8'));
const requestOf = () => {
    const r = structuredClone(REQUEST);
    return { ...r, perTick: r.perTick.map((k) => new Set(k)), levelSource: atlasLevelSource() };
};
/** Spots of the disc the mover accepts an arrival in, its rim included. */
const disc = (aim, radius) => [0, 0.5, 1].flatMap((f) => Array.from({ length: 8 }, (_, i) => (
    { x: aim.x + radius * f * Math.cos((i * Math.PI) / 4), y: aim.y + radius * f * Math.sin((i * Math.PI) / 4) })));

describe('staticBodyCovering', () => {
    it('whatever it names is forbidden at every spot of the disc and every tick asked, in every level', () => {
        const wrong = []; const named = new Set(); let partly = 0;
        for (const [level, rec] of levels) {
            let run;
            try {
                run = createLevelRun({ levelSource: source, boot: { level, x: 24, y: 24 }, noclip: false, noDamage: false, roles: ['blocking', 'combat'] });
                staticBodyCovering(run, playerBoxAt, { x: 0, y: 0 }, 1);
            } catch { continue; } // a room this boot can't open asks nothing
            const forbidden = forbiddenByDanger(run, playerBoxAt);
            for (const e of rec.entities ?? []) {
                const [x, y] = [Number(e.attrs?.x ?? e.x), Number(e.attrs?.y ?? e.y)];
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                // from the body's middle outwards, past its edge
                for (let d = 0; d <= 24; d += 3) {
                    const aim = { x: x + 8 + d, y: y + 8 };
                    const id = staticBodyCovering(run, playerBoxAt, aim, 1);
                    if (id === null) { partly += 1; continue; }
                    named.add(id.split('@')[0]);
                    for (const at of disc(aim, 1)) for (const h of [1, 40, 400]) {
                        if (!forbidden(run.ticksCompleted + h, at.x, at.y)) wrong.push({ level, id, at, h });
                    }
                }
            }
        }
        expect(wrong.slice(0, 5)).toEqual([]);
        // not an empty comparison: several kinds of body were named, and the spots beside them were not
        expect(named.has('sandtrap')).toBe(true);
        expect(named.size).toBeGreaterThan(1);
        expect(partly).toBeGreaterThan(0);
    }, 60_000);

    it('Level 36: the chest\'s stance is covered by the trap, and the mover finds no way there', () => {
        const run = createLevelRun({ levelSource: source, boot: { level: 36, x: 48, y: 96 }, noclip: false, noDamage: false, roles: ['blocking', 'combat'] });
        const aim = { x: 72, y: 66 };
        expect(staticBodyCovering(run, playerBoxAt, aim, 1)).toBe('sandtrap@64,64');
        const dash = planDash({
            start: { x: run.state.x, y: run.state.y, vx: 0, vy: 0, tick: run.ticksCompleted },
            endRegion: (s) => Math.hypot(s.x - aim.x, s.y - aim.y) <= 1,
            forbiddenAt: forbiddenByDanger(run, playerBoxAt), timelineName: 'L36', heuristicTarget: aim, dwell: 4,
            limits: { maxExpansions: 400 },
        });
        expect(dash).toMatchObject({ ok: false, reason: 'expansion budget exhausted' });
    });
});

describe('the played game\'s Level 36 chest', () => {
    it('is solved without a search to its bound, and without a hit', () => {
        const r = requestOf();
        const a = solveAnytime(r);
        expect(a.ok).toBe(true);
        // one such search to its 40,000 expansions is 159 units of work by itself, and each pass ran one
        for (const p of a.passes) expect(p.work).toBeLessThan(159);
        const run = replayTape({ ...r, perTick: [...r.perTick, ...a.plan.solution.map((k) => new Set(k))] });
        expect(run.playerHits).toEqual([]);
    }, 60_000);
});
