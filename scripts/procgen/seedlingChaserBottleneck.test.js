/**
 * tile-k-bprime-lure — K-b′, the pin term with the MOVING lure (`seedlingChaserPursuitGuard.js` § K-b′): unit rows on a
 * synthetic room (the real Bob class, its speed measured off the port), the lures stubbed. The delivered set is gated by the
 * regenerated presets and the certifier, not here.
 *
 * Room (7×5): a left room (cols 0-1), a one-tall corridor (row 2, cols 2-4) with a Bob spawned on (3,2), a right room
 * (cols 5-6). Every corridor cell is a cut vertex of the open graph.
 */
import { describe, expect, it } from 'vitest';

import {
    cutVertices, lureTargets, lureHugOffsets, halfWakeOf, lureVariants, sidesOf, openPath, stampBottlenecks, bodySpeedOn,
    LURE_HOLDINGS, killArmOf, bottleneckInScope,
} from './seedlingChaserPursuitGuard.js';
import { KILL_ARM_CONDITION } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';

const W = 7, H = 5;
const at = (x, y) => y * W + x;
const roomCells = () => {
    const cells = [];
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
        const room = x <= 1 || x >= 5;
        cells.push({ kind: room || y === 2 ? 'open' : 'wall' });
    }
    return cells;
};
const grid = () => ({ width: W, height: H, cells: roomCells() });
const BOB = { tag: 'bob', x: 3 * 16 + 4, y: 2 * 16 + 4 };
const centreOf = () => [3 * 16 + 8, 2 * 16 + 8];
const pinned = () => ({ outcome: 'pin', at: [3, 2] });
const open = () => new Set(grid().cells.map((c, i) => (c.kind === 'open' ? i : -1)).filter((i) => i >= 0));

/** A moving lure decided by (the last path cell, the holding): `free(t, flags, v)` → clean. */
const lureBy = (free) => ({ path, flags, delay, hug }) => ({ clean: free(path[path.length - 1], flags, { delay, hug }) });
const stamp = (free, opts = {}, room = {}) => stampBottlenecks(
    { grid: grid(), bodies: [BOB], centreOf, standLure: pinned, movingLure: lureBy(free), clocksOf: () => [0], ...room },
    grid(), new Set(), opts,
);
const eastward = ([x]) => x >= 4;

describe('K-b′ geometry', () => {
    it('the corridor cells are the cut vertices', () => {
        const ap = cutVertices(open(), W, H);
        expect([...ap].sort((a, b) => a - b)).toEqual([at(1, 2), at(2, 2), at(3, 2), at(4, 2), at(5, 2)]);
    });
    it('targets: the chain past q and the first non-cut cell that ends it', () => {
        const o = open(); const ap = cutVertices(o, W, H); const q = at(3, 2);
        const sides = sidesOf(q, o, W, H);
        const left = sides.get(at(2, 2));
        expect(lureTargets(q, left, { open: o, ap, sides, width: W, height: H, reach: 80 }).map((i) => [i % W, Math.floor(i / W)]))
            .toEqual([[5, 1], [4, 2], [5, 2], [6, 2], [5, 3]]);   // (5,2) joins the room: a cut vertex, so the chain runs one more
        // the leash bounds the chain: with reach 8 px only the cell beside q is a target
        expect(lureTargets(q, left, { open: o, ap, sides, width: W, height: H, reach: 8 })).toEqual([at(4, 2)]);
    });
    it('the path from the side cell runs through q', () => {
        expect(openPath(open(), at(2, 2), at(5, 2), W, H)).toEqual([at(2, 2), at(3, 2), at(4, 2), at(5, 2)]);
    });
    it('hug offsets come from the player hitbox (Player.as:295: Rectangle(2, 2, 4, 5))', () => {
        expect(lureHugOffsets()).toEqual({ x: [-6, 6], y: [-6, 5] });
    });
    it('half wake = runRange / 2 over the measured pursuit speed (Bob.as:21 runRange 80)', () => {
        expect(halfWakeOf('bob')).toBe(Math.ceil(40 / bodySpeedOn('bob', null)));
        expect(lureVariants('bob')).toHaveLength(6);
    });
});

describe('K-b′ charge', () => {
    const arm = killArmOf('bob').arm;
    it('a side no holding frees costs the arm', () => {
        const { cells } = stamp(() => false);
        expect(cells.cells[at(3, 2)].kind).toBe('directional');
        expect(cells.cells[at(3, 2)].enter).toEqual({ E: [arm], W: [arm] });
    });
    it('a side Shield×1 frees costs Or(arm, Shield×1)', () => {
        const { cells, bottlenecks } = stamp((t, flags) => eastward([t[0]]) && !!flags.hasShield);
        expect(cells.cells[at(3, 2)].enter.E).toEqual([{ any: [...KILL_ARM_CONDITION.any, { flag: 'hasShield' }] }]);
        expect(cells.cells[at(3, 2)].enter.W).toEqual([arm]);
        expect(bottlenecks[0].gates.find((g) => g.dir === 'E').verdict).toBe('GATED unless Shield×1');
    });
    it('a side the empty holding frees is not charged', () => {
        const { cells } = stamp((t) => eastward([t[0]]));
        expect(cells.cells[at(3, 2)].enter).toEqual({ W: [arm] });
    });
    it('a side is free only when EVERY target is: one unreachable target keeps the charge', () => {
        const { cells } = stamp((t) => eastward([t[0]]) && !(t[0] === 5 && t[1] === 3));
        expect(cells.cells[at(3, 2)].enter.E).toEqual([arm]);
    });
    it('a side a standing lure frees (P2 FREE) is never walked or charged', () => {
        const { cells } = stamp(() => false, {}, { standLure: (b, [x]) => (x >= 5 ? { outcome: 'pin', at: [6, 2] } : pinned()) });
        expect(cells.cells[at(3, 2)].enter).toEqual({ E: [arm] });
    });
    it('a body K keeps a cut for is left to K', () => {
        const out = stampBottlenecks({ grid: grid(), bodies: [BOB], centreOf, standLure: pinned, movingLure: lureBy(() => false), clocksOf: () => [0] },
            grid(), new Set(['bob@52,36']));
        expect(out.cells.cells[at(3, 2)].kind).toBe('open');
    });
    it('every clock phase must have a clean variant', () => {
        const free = (t, flags, v) => eastward([t[0]]);
        const one = stampBottlenecks({ grid: grid(), bodies: [BOB], centreOf, standLure: pinned, clocksOf: () => [0, 1],
            movingLure: ({ path, time }) => ({ clean: free(path.at(-1)) && time === 0 }) }, grid(), new Set());
        expect(one.cells.cells[at(3, 2)].enter.E).toEqual([arm]);
    });
});

describe('(t8) the order of ways and arrivals does not matter', () => {
    // Clean only on the delayed, centre-line variant: a lane that read the first variant (or the first target) only would
    // move this verdict.
    const free = (t, flags, v) => eastward([t[0]]) && v.delay > 0 && v.hug === null;
    const base = stamp(free);
    it('reordered variants, targets, bodies and holdings: 0 verdicts move', () => {
        const mutated = stamp(free, {
            variantsOf: (tag) => lureVariants(tag).reverse(),
            targetsOf: (...a) => lureTargets(...a).reverse(),
            holdings: [...LURE_HOLDINGS.slice(0, 1), ...LURE_HOLDINGS.slice(1).reverse()],
        }, { bodies: [BOB].reverse() });
        expect(mutated.cells).toEqual(base.cells);
        expect(base.cells.cells[at(3, 2)].enter).toEqual({ W: [killArmOf('bob').arm] });
    });
    it('the mutant that reads the first variant only DOES move it (the row bites)', () => {
        const first = stamp(free, { variantsOf: (tag) => [lureVariants(tag)[0]] });
        expect(first.cells).not.toEqual(base.cells);
    });
});

describe('scope: a drop-death class is out of K-b′ (⚖ design-13 2026-12-07, the L74 ruling)', () => {
    const BULB = { tag: 'bulb', x: BOB.x, y: BOB.y };
    const run = (opts) => stampBottlenecks({ grid: grid(), bodies: [BULB], centreOf, standLure: pinned, movingLure: lureBy(() => false),
        clocksOf: () => [0] }, grid(), new Set(), opts);
    it('the Bulb (CHASERS.bulb.dropDeath, Bulb.as:35-86) is not charged; the Bob is', () => {
        expect(bottleneckInScope('bulb')).toBe(false);
        expect(bottleneckInScope('bob')).toBe(true);
        expect(run().cells.cells[at(3, 2)]).toEqual({ kind: 'open' });
        expect(run().bottlenecks[0].scope).toMatch(/dropDeath/);
    });
    it('the mutant with the scope dropped charges it (the row bites)', () => {
        expect(run({ inScope: () => true }).cells.cells[at(3, 2)].kind).toBe('directional');
    });
});

describe('a settled side is not walked again (byte-identical speed-up)', () => {
    // A walk is counted per (target, holding). Settled = the empty holding frees the side (FREE whatever Shield×1 does), or a
    // target already failed the holding (the side is not free for it). The verdicts are the same as walking everything.
    const counted = (free) => { const seen = []; const lure = lureBy(free); return { seen, lure: (a) => { seen.push(`${a.path.at(-1)}|${Object.keys(a.flags).join('+') || 'none'}`); return lure(a); } }; };
    const run = (free) => { const c = counted(free); const r = stamp(free, {}, { movingLure: c.lure }); return { ...r, walked: new Set(c.seen) }; };
    it('the empty holding frees the side: Shield×1 is not walked on it, and the verdict is FREE', () => {
        const r = run(() => true);
        expect([...r.walked].some((k) => k.endsWith('|hasShield'))).toBe(false);
        expect(r.bottlenecks[0].gates.every((g) => g.verdict === 'FREE (moving lure)')).toBe(true);
    });
    it('a target fails the holding: the remaining targets are not walked for it, and the charge is the same', () => {
        const r = run(() => false);
        const none = [...r.walked].filter((k) => k.endsWith('|none'));
        expect(none.length).toBe(2);   // one first target per side, then settled
        expect(r.cells.cells[at(3, 2)].enter).toEqual(stamp(() => false).cells.cells[at(3, 2)].enter);
    });
});
