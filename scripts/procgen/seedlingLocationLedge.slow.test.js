/**
 * ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29) — over the whole game, the producer finds one ledge: Level 89's Feather
 * (`playthroughLocationLedges`). Slow: it analyses every level. The rule itself: seedlingLocationLedge.test.js.
 */
import { expect, it } from 'vitest';
import { PLAYTHROUGH_MAP, playthroughLocationLedges } from './make-seedling-playthrough-rules.mjs';

it('Level 89\'s Feather is the only location on a ledge', () => {
    const found = PLAYTHROUGH_MAP.levels.flatMap((l) => playthroughLocationLedges(l));
    expect(found.map((l) => [l.location, l.tiles, l.from])).toEqual([['Level 089 - Feather', [[10, 6]], 'r1c10']]);
}, 300_000);
