/**
 * The pure parts of `probe-seedling-l80-armed-start.mjs` (slice tile-l80-armed-start): its tapes boot where the header says
 * (each armed tape's start centre out of (5,6)'s 32 px range, the unarmed control's in it), and its reader finds the grab.
 */
import { describe, it, expect } from 'vitest';
import { l80Tapes, readRun, expectL80, L80_TRAPS } from './probe-seedling-l80-armed-start.mjs';

const T = 16;
const dToTrap = (b) => Math.trunc(Math.hypot(b.x + T / 2 - (5 * T + T / 2), b.y + T / 2 - (6 * T + T / 2)));

describe('probe-seedling-l80-armed-start: pure tape builders and reader', () => {
    it('boots the armed tapes outside (5,6)\'s range and the unarmed control inside it', () => {
        const t = l80Tapes();
        expect(Object.keys(t)).toEqual(['east', 'north', 'control-armed', 'control-unarmed']);
        expect(L80_TRAPS[0]).toEqual([5, 6]);
        expect(dToTrap(t.east.boot)).toBe(35);
        expect(dToTrap(t.north.boot)).toBe(35);
        expect(dToTrap(t['control-armed'].boot)).toBeGreaterThan(32);
        expect(dToTrap(t['control-unarmed'].boot)).toBeLessThanOrEqual(32);
        for (const tape of Object.values(t)) {
            expect(tape.boot.level).toBe(80);
            expect(tape.grants).toEqual([{ level: 80, items: ['darksuit'] }]);
            expect(tape.noDamage).toBe(true);
        }
    });

    it('reads the grab as the first non-walk step and the release as the first tick on a trap tile', () => {
        const walk = [0, 1, 2, 3].map((i) => ({ t: i, level: 80, x: 72 + 0.8 * i, y: 136 }));
        const reel = [{ t: 4, level: 80, x: 80, y: 120 }, { t: 5, level: 80, x: 88, y: 110 }, { t: 6, level: 80, x: 88, y: 110 }];
        const r = readRun([...walk, ...reel], null, 40);
        expect(r.grabAt).toBe(4);
        expect(r.releasedOn).toEqual([5, 6]);
        expect(r.releasedAt).toBe(5);
        expect(expectL80('east', r)).toBe(true);
        const still = readRun(walk, null, 40);
        expect(still.grabAt).toBe(null);
        expect(expectL80('control-unarmed', still)).toBe(true);
    });
});
