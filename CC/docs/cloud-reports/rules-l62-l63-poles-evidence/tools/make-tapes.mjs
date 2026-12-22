#!/usr/bin/env node
// Author the tapes: a waypoint walker (`botDriverV1.chooseHeld`) on the JS model turns each case's steps into keys.
// Hand-authored (no solver). The model only CHOOSES the keys; every finding is read from the game (`play.mjs`).
import { writeFileSync } from 'node:fs';
import { POLES, BAGS, cases } from './cases.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(`${R}frontend/modules/seedlingDemo/${p}`);
const { parseTape, PIN_NAMES } = await M('tapeFormat.js');
const { stagingFromTape, createRunForStaging } = await M('tapeRunner.js');
const { atlasLevelSource } = await M('levelSource.js');
const { buildTape, chooseHeld, hasArrived } = await M('botDriverV1.js');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const DEATH_TICKS = 90;
let bad = 0;
for (const c of Object.values(cases())) {
    if (only && !only.includes(c.name)) continue;
    const P = POLES[c.pole];
    const bag = BAGS[c.bag];
    const level = c.bootLevel ?? P.level;
    const [bx, by] = c.boot ?? P.boot;
    const head = { tape_version: 8, game: 'seedling', name: `poles-${c.name}`, description: `rules-l62-l63-poles ${c.name}`, boot: { level, x: bx * 16, y: by * 16 },
        noclip: false, noDamage: false, noHazards: [], grants: bag.items.length ? [{ level, items: bag.items }] : [], persistence: [],
        equips: bag.slot === null ? [] : [{ t: 0, slot: bag.slot }], pins: [...PIN_NAMES], save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 1, split: false }, seam: {} };
    const staging = (boot) => stagingFromTape(parseTape({ ...head, boot, tick_count: 1, inputs: [] }));
    let run = createRunForStaging(staging(head.boot), atlasLevelSource(), { scratchPersistence: true });
    const keys = [];
    const marks = {};
    const press = (...k) => { keys.push(new Set(k)); run.advance(new Set(k)); };
    try {
        for (const s of c.steps) {
            if (s.mark) marks[s.mark] = keys.length;
            else if (s.wait) for (let i = 0; i < s.wait; i += 1) press();
            else if (s.strike) { press(s.strike); for (let i = 0; i < 4; i += 1) press(); press('primary'); } else if (s.go) {
                const target = { x: s.go[0] * 16 + 8, y: s.go[1] * 16 + 8 };
                for (let i = 0; !hasArrived(run.state, target, 1.0); i += 1) {
                    if (i > 500) throw new Error(`stuck going to ${s.go} at ${run.level}:${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}`);
                    press(...chooseHeld(run.state, target, 1.0));
                }
            } else if (s.door) {
                const from = run.level;
                for (let i = 0; run.level === from; i += 1) { if (i > 90) throw new Error(`no door ${s.door} from ${from}:${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}`); press(s.door); }
            } else if (s.pit) {
                // the death itself is the game's: 20 ticks of holding into the pit, then idle while it falls and restarts
                for (let i = 0; i < DEATH_TICKS; i += 1) keys.push(new Set(i < 24 ? [s.pit] : []));
                run = createRunForStaging(staging({ level: P.level, x: bx * 16, y: by * 16 }), atlasLevelSource(), { scratchPersistence: true });
            }
        }
        const tape = { ...head, tick_count: keys.length, inputs: buildTape(keys, head.boot, head.name, { noclip: false, noDamage: false, noHazards: [], grants: [] }).inputs };
        parseTape(tape);
        writeFileSync(new URL(`../tapes/${c.name}.json`, import.meta.url), `${JSON.stringify({ case: { name: c.name, pole: c.pole, bag: c.bag, marks }, tape })}\n`);
        console.log('OK', c.name, keys.length, JSON.stringify(marks), 'modelHits', run.playerHits.length);
    } catch (e) { bad += 1; console.log('BAD', c.name, 'tick', keys.length, String(e.message).slice(0, 300)); }
}
process.exit(bad ? 1 : 0);
