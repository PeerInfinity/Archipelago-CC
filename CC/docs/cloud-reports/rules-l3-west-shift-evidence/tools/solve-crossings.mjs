#!/usr/bin/env node
/**
 * The crossings of L3's west exit the leg list no longer holds, SOLVED (the solver's own `reach-exit`) in the old room and the
 * new one: with the items the old legs held (`full`), with the rule's items alone (`rule`) and with none (`none`).
 *   node solve-crossings.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
const A = await M('fidelityL3West.js');
const LT = await M('fidelityLevelTiles.js');
const { PIN_NAMES, parseTape } = await M('tapeFormat.js');
const { runTape } = await M('tapeRunner.js');
const MAP = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const SRC = { old: LT.sourceOf(A.withOldWest(MAP)), new: LT.sourceOf(LT.deliveredMap(MAP)) };
const DOORS = { L2: { x: 64, y: 0 }, L4: { x: 128, y: 48 }, L111: { x: 0, y: 64 } };
const boot = (x, y) => ({ level: 3, x, y });
const ALL = ['hasSword', 'hasDarkSword', 'hasShield', 'hasDarkShield', 'hasTorch', 'hasFire', 'canSwim', 'hasFeather', 'hasSpear', 'hasWand', 'hasDarkSuit', 'hasGhostSword'];
const ITEMS = { full: ALL, rule: [...A.GHOST, 'canSwim'], none: [] };
const WAYS = [['L2', 'L111', () => boot(64, 16)], ['L4', 'L111', () => boot(112, 48)],
    ['L111', 'L2', (room) => boot(room === 'old' ? 16 : 0, 64)], ['L111', 'L4', (room) => boot(room === 'old' ? 16 : 0, 64)]];
for (const [from, to, at] of WAYS) {
    for (const [name, items] of Object.entries(ITEMS)) {
        for (const room of ['old', 'new']) {
            let row;
            const t0 = Date.now();
            try {
                const tape = parseTape({ ...A.l3WestTape({ id: `${from}-${to}`, boot: at(room), items, solver: DOORS[to] }, SRC[room]), pins: [...PIN_NAMES] });
                const m = runTape(tape, { levelSource: SRC[room] });
                const out = m.transitions[0];
                row = `solved: left L3 at t${out?.t} for L${out?.to ?? out?.to_level}, ${m.playerHits.length} hits, ${m.playerDeaths.length} drownings, rocks ${m.rocksBroken.map((r) => `${r.id}@t${r.hitTick}`).join(' ') || '-'}`;
            } catch (e) { row = `not solved: ${String(e.message).split('\n')[0].slice(0, 260)}`; }
            console.log(`${from} -> ${to} | ${name} | ${room} | ${row} | ${((Date.now() - t0) / 1000).toFixed(1)} s`);
        }
    }
}
