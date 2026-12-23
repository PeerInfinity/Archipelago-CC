#!/usr/bin/env node
/**
 * @own-argv  dash-search: on the MODEL, every keying of a grid (approach, first press, second press, press period) over L3's
 * one water tile WITHOUT the Swim, ghost rock broken, in the new room and in the old one, both ways; prints per arm how many
 * keyings cross, the earliest, and how far the best failure got. The game plays the picks (`l3-west-witness.mjs`).
 *   node dash-search.mjs [--only=<arm id>,…]
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging } = await M('tapeRunner.js');
const { arrivalStaging } = await M('fidelityArrival.js');
const { sourceOf, deliveredMap } = await M('fidelityLevelTiles.js');
const { SEEDLING_SET_PATCHES, L3_WEST_SHIFT, patchedMapDocument } = await M('seedlingSetPatches.js');
const MAP = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const SRC = { new: sourceOf(deliveredMap(MAP)), old: sourceOf(patchedMapDocument(MAP, SEEDLING_SET_PATCHES.filter((p) => !L3_WEST_SHIFT.includes(p)))) };
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const GHOST = ['hasSword', 'hasGhostSword', 'hasSpear'];
/** `x`: the boot tile's px; `far`: the player's centre is past the water (or has left the room). `start`: ticks held before the search begins. */
const ARMS = [
    { id: 'new-west', room: 'new', x: 48, dir: 'left', far: (r) => r.level !== 3 || r.state.x < 32 },
    { id: 'old-west', room: 'old', x: 32, dir: 'left', far: (r) => r.level !== 3 },
    { id: 'new-east', room: 'new', x: 16, dir: 'right', far: (r) => r.level === 3 && r.state.x >= 48 },
    { id: 'old-east-from-exit', room: 'old', x: 0, dir: 'right', far: (r) => r.level === 3 && r.state.x >= 32 },
    { id: 'old-landing', room: 'old', x: 16, dir: 'right', far: (r) => r.level === 3 && r.state.x >= 32 },
].filter((a) => !only || only.includes(a.id));
const wet = (r) => r.state.x;
for (const arm of ARMS) {
    for (const [weapon, items] of [['none', []], ['sword', ['hasSword']], ['ghost', GHOST]]) {
        let n = 0, ok = 0, dbl = 0, dblEg = null, best = null, first = null, reach = null;
        const waits = weapon === 'none' ? [[99, 99, 99]] : [];
        if (weapon !== 'none') for (let a = 0; a <= 24; a += 1) for (let g = 1; g <= 14; g += 1) for (const p of [0, 3, 4, 5, 6, 7, 8]) waits.push([a, g, p]);
        for (const [a, g, p] of waits) {
            const run = createRunForStaging(arrivalStaging({ level: 3, x: arm.x, y: 64 }, { items, cleared: [1] }), SRC[arm.room]);
            const press = new Set([a, a + g]);
            if (p) for (let t = a + g + p; t < 70; t += p) press.add(t);
            n += 1; let crossed = null, far = null;
            for (let t = 0; t < 70; t += 1) {
                const keys = new Set([arm.dir]);
                if (press.has(t)) keys.add('primary');
                run.advance(keys);
                if ((run.playerDeaths ?? []).length || run.state?.dying) break;
                const x = wet(run); far = far === null ? x : (arm.dir === 'left' ? Math.min(far, x) : Math.max(far, x));
                if (arm.far(run)) { crossed = t + 1; break; }
            }
            if (crossed !== null) { ok += 1; if (g > 1 && (first === null || crossed < first.t)) first = { t: crossed, a, g, p }; if (p === 0) { dbl += 1; dblEg ??= { t: crossed, a, g }; } }
            else if (reach === null || (arm.dir === 'left' ? far < reach.x : far > reach.x)) reach = { x: far, a, g, p };
        }
        console.log(JSON.stringify({ arm: arm.id, weapon, keyings: n, cross: ok, first, doublePressOnly: dbl, doublePressEg: dblEg, bestFailure: reach }));
    }
}
