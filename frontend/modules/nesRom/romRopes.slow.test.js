/**
 * nes-maze-rom S20, the slow tier: the Seedling levels with a rope, a light pole or a door another place's event opens, on
 * the ROM: every strike play can make from every stance, and the misses beside it, and the step onto each door, with and
 * without the event; ROM = model = maze, and the whole picture after each strike.
 */
import { describe, expect, it } from 'vitest';
import { pathBeside, strikeLegs, strikeRig } from './ropeLegs.testkit.js';
import { playthroughRules, s20Levels } from './sharedWorld.harness.testkit.js';
import { levelRegions, levelRules } from './sharedWorld.testkit.js';

describe('the Seedling levels: every strike and the misses beside it, with and without the event', () => {
    for (const L of s20Levels()) {
        it(L, () => {
            const committed = playthroughRules(), rules = levelRules(committed, L);
            const lib = Object.values(rules.preset_sidecars['1']).find((c) => c.playable_payload?.obstacleLib && Object.values(c.playable_payload.obstacleLib).some((e) => e.activates || e.opened_by)).playable_payload;
            const strikes = lib.obstacles.filter((o) => lib.obstacleLib[o.id].activates);
            const names = [...new Set(Object.values(lib.obstacleLib).flatMap((e) => (e.activates || e.opened_by ? [e.event, e.opened_by] : [])).filter(Boolean))];
            const tally = { strikes: 0, misses: 0, doors: 0 }, played = new Set();
            // from the level's entrance, then from every region's: a strike play makes from more than one is played once
            const at = (n) => lib.shared_world?.entrances?.[n];
            const starts = [null, ...levelRegions(committed, L).names.filter(at).map((n) => ({ ...at(n), start: n }))];
            for (const arrival of starts) for (const event of [false, true]) {
                const s = strikeRig(arrival ? levelRules(committed, L, { arrival }) : rules);
                s.strikeCells = [...new Set(strikes.map((o) => lib.obstacleLib[o.id].at))].map((at) => { const [x, y] = at.split(',').map(Number); return y * lib.width + x; });
                for (const n of rules.granted) if (!names.includes(n)) s.give(n);
                if (event) for (const n of names) if (s.ids.has(n)) s.give(n);
                s.settle(4);
                s.expectLook(`${L} at the start`);
                const start = s.rig.snapshot();
                for (const [path, input, hit, id] of strikeLegs(s)) {
                    if (played.has(`${event} ${id}`)) continue;
                    played.add(`${event} ${id}`);
                    s.rig.restore(start);
                    s.settle(2);
                    s.go(...path);
                    const before = [...s.rig.model.broken];
                    s.go(input);
                    expect(s.rig.divergences, `${L} ${path} ${input}`).toEqual([]);
                    expect(String([...s.rig.model.broken]) !== String(before), `${L} ${path} ${input}`).toBe(hit.length > 0);
                    if (hit.length) { s.expectLook(`${L} after the strike`); tally.strikes += 1; } else tally.misses += 1;
                }
                // a door an event opens: a step onto it, from beside it
                for (const o of lib.obstacles.filter((c) => lib.obstacleLib[c.id].opened_by && !lib.obstacleLib[c.id].struck_by)) {
                    s.rig.restore(start);
                    const path = pathBeside(s, o);
                    if (!path) continue;
                    s.go(...path.slice(0, -1));
                    s.expectLook(`${L} beside the door`);
                    expect(s.go(path.at(-1))[0] !== null, `${L} the door, event ${event}`).toBe(event);
                    expect(s.rig.divergences).toEqual([]);
                    tally.doors += 1;
                }
            }
            expect(tally.strikes + tally.doors).toBeGreaterThan(0);
            if (strikes.length) expect(tally.strikes).toBeGreaterThan(0);
            console.log(L, JSON.stringify(tally));
        }, 600_000);
    }
});
