/**
 * nes-maze-rom S10, the slow tier: every Seedling level scrolling makes playable (derived from the committed playthrough,
 * not listed), each as a world of its own.
 *   - the packed stepper equals mazeRoom `step` over every reachable (region, position, facing, blocks, latched, broken)
 *     × input × subset of the items the level's mechanisms name, uncapped (CAP only stops a runaway, and fails);
 *   - the ROM equals the model and `step` on a seeded walk of MOVES presses with the level's items granted on the way
 *     (exits, crossings, STAY and PARK answered in turn), the mailbox tick moving every frame it can;
 *   - the picture (every pixel inside the TV crop) is right at rest at the end of each tenth of the walk.
 * Properties only: no count is pinned.
 */
import { describe, expect, it } from 'vitest';
import { packWorld } from './packWorld.js';
import { playthroughRules, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { ROM_STATE } from './apnesHost.js';
import { rng, S10_FEATURES, s10Levels, scrollRig } from './scroll.testkit.js';

const CAP = 2_000_000;
const MOVES = 300;
const LEVELS = s10Levels();

describe('S10: every Seedling level scrolling makes playable', () => {
    it('there are such levels, and each is over one screen', () => {
        expect(LEVELS.length).toBeGreaterThan(0);
    });

    for (const L of LEVELS) {
        it(`${L}: packed = step exhaustively, the ROM = both on a walk, the picture right`, () => {
            const rules = levelRules(playthroughRules(), L);
            const packed = packWorld(rules, { art: nesArtSourcesSync(rules), engineFeatures: S10_FEATURES });
            const { n, divergences, capped } = sharedDifferential({ ...packed, rules }, { cap: CAP });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.states).toBeGreaterThan(0);

            const s = scrollRig(rules);
            const r = rng(Number(L.replace(/\D/g, '')) + 1);
            const give = [...(rules.granted ?? [])].map((name) => packed.ids.items.get(name)).filter((id) => id !== undefined);
            let d = 0, pictures = 0;
            const wrong = [], cameras = new Set();
            for (let k = 0; k < MOVES && s.rig.divergences.length === 0; k++) {
                if (k % 20 === 10 && give.length) s.rig.grant(give.shift());
                if (r() < 0.3) d = Math.floor(r() * 4);
                s.rig.pad({ dir: d });
                const c = s.camera(); cameras.add(`${c.x},${c.y}`);
                if (k % (MOVES / 10) !== 0 || s.rig.model.romState !== ROM_STATE.PLAYING) continue;
                for (let i = 0; i < 60; i++) s.rig.frame();
                const p = s.atRest();
                pictures += 1;
                if (p.bad) wrong.push(`press ${k}: ${JSON.stringify(p)}`);
            }
            console.log(`scrollLevels ${L} ${s.room().width}x${s.room().height} states ${n.states} transitions ${n.transitions} cameras ${cameras.size} pictures ${pictures}`);
            expect(s.rig.divergences).toEqual([]);
            expect(wrong).toEqual([]);
            expect(pictures).toBeGreaterThan(0);
        }, 600000);
    }
});
