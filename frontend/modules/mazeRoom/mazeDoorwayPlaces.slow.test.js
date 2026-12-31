/**
 * Every place of the Seedling playthrough maze where one step enters a part of a level and lands on its exit (⚖ the maintainer
 * 2026-12-27, 5bb89df1): a queue on Bot goes on through it, in both views, for the same mana. The places come from the walks, not from a
 * list: the shortest ways to every check, and of those each way out of a level that goes over another part of it.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { closeRigs, keepRowsInsideLevels, paid } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { doorInto, regions } from './playthroughMaze.testkit.js';

keepRowsInsideLevels();

afterEach(() => closeRigs());

const levelOf = (region) => region.split('__')[0];
const start = regions.Menu.exits[0].connected_region;
/** Each region's row before it on the shortest way from the start. */
const before = new Map([[start, null]]);
for (const from of before.keys()) {
    for (const { connected_region: to, name } of regions[from].exits) if (to !== 'Menu' && !before.has(to)) before.set(to, [from, to, name]);
}
const wayTo = (region) => { const rows = []; for (let r = region; before.get(r); r = before.get(r)[0]) rows.unshift(before.get(r)); return rows; };

/** The queues to try: from the door into a level, over its parts, out of it. One for each part and way out. */
const queues = new Map();
for (const region of before.keys()) {
    if (!regions[region].locations.some((l) => l.id != null)) continue;
    const rows = wayTo(region);
    rows.forEach(([from, to], i) => {
        if (i === 0 || levelOf(from) === levelOf(to) || levelOf(rows[i - 1][0]) !== levelOf(from)) return;
        let first = i - 1;
        while (first > 0 && levelOf(rows[first - 1][0]) === levelOf(from)) first -= 1;
        if (doorInto(rows[first][0])) queues.set(`${rows[i - 1][0]} > ${from} > ${to}`, rows.slice(first, i + 1));
    });
}

async function play(view, rows) {
    const r = await botInMaze({ view, start: rows[0][0], goals: [], held: allItems(), loop: true });
    r.move(doorInto(rows[0][0]));
    await r.run(1500);
    let left = 0;
    const gate = r.p._gateAfterMove;
    r.p._gateAfterMove = function () { const ask = gate.call(this); return ask && ((...a) => { left += 1; return ask(...a); }); };
    r.queue(rows, 'bot', { mana: 1e7 });
    await r.until(() => r.ls.getProcessingState() !== 'running', 60000);
    const out = { state: r.ls.getProcessingState(), at: r.gs.getCurrentRegion(), pays: paid({ way: r.log }).sort(), left, errors: r.errors };
    r.close();
    return out;
}

describe('the doorways of the Seedling maze', () => {
    it('a queue goes on through each of them, in both views, for the same mana', async () => {
        const places = [];
        for (const [name, rows] of queues) {
            const js = await play('js', rows);
            expect([name, js.state, js.at]).toEqual([name, 'completed', rows.at(-1)[1]]);
            if (!js.left) continue;
            places.push(name);
            expect([name, await play('nes', rows)]).toEqual([name, js]);
        }
        expect(places.length).toBeGreaterThan(0);
        expect(places.length).toBeLessThan(queues.size); // most ways out of a level are no doorways
    }, 240000);
});
