/**
 * The pure parts of `probe-seedling-l80-armed-start.mjs` (slice tile-l80-armed-start): its tapes boot where the header says
 * (each armed tape's start centre out of (5,6)'s 32 px range, the unarmed control's in it), and its reader finds the grab
 * (calibrated on the stage-B `--dump`, run 47279075410) and holds the stage-B expectations (north: no reel, wall-blocked).
 */
import { describe, it, expect } from 'vitest';
import { l80Tapes, readRun, expectL80, L80_TRAPS, GRAB_STEP_PX, EXPECTED, DAMAGE_ON } from './probe-seedling-l80-armed-start.mjs';

const T = 16;
const dToTrap = (b) => Math.trunc(Math.hypot(b.x + T / 2 - (5 * T + T / 2), b.y + T / 2 - (6 * T + T / 2)));

describe('probe-seedling-l80-armed-start: pure tape builders and reader', () => {
    it('boots the armed tapes outside (5,6)\'s range and the unarmed control inside it', () => {
        const t = l80Tapes();
        expect(Object.keys(t)).toEqual(['east', 'north', 'control-armed', 'control-unarmed', 'east-damage', 'east-damage-arm']);
        expect(L80_TRAPS[0]).toEqual([5, 6]);
        expect(dToTrap(t.east.boot)).toBe(35);
        expect(dToTrap(t.north.boot)).toBe(35);
        expect(dToTrap(t['control-armed'].boot)).toBeGreaterThan(32);
        expect(dToTrap(t['control-unarmed'].boot)).toBeLessThanOrEqual(32);
        for (const [name, tape] of Object.entries(t)) {
            expect(tape.boot.level).toBe(80);
            expect(tape.grants).toEqual([{ level: 80, items: name === 'east-damage-arm' ? ['darksuit', 'spear'] : ['darksuit'] }]);
            expect(tape.noDamage).toBe(!DAMAGE_ON.includes(name));
        }
        // the damage-on tapes are `east` with damage on: same boot, same press
        for (const name of DAMAGE_ON) {
            expect(t[name].boot).toEqual(t.east.boot);
            expect(t[name].inputs).toEqual(t.east.inputs);
        }
    });

    it('reads the grab as the first non-walk step and the release as the first tick on a trap tile', () => {
        const walk = [0, 1, 2, 3].map((i) => ({ t: i, level: 80, x: 72 + 0.8 * i, y: 136 }));
        const reel = [{ t: 4, level: 80, x: 80, y: 120 }, { t: 5, level: 80, x: 88, y: 110 }, { t: 6, level: 80, x: 88, y: 110 }];
        const r = readRun([...walk, ...reel], null);
        expect(r.grabAt).toBe(4);
        expect(r.releasedOn).toEqual([5, 6]);
        expect(r.releasedAt).toBe(5);
        expect(expectL80('east', r)).toBe(true);
        const still = readRun(walk, null);
        expect(still.grabAt).toBe(null);
        expect(expectL80('control-unarmed', still)).toBe(true);
    });

    // `--dump` ticks of run 47279075410 (x,y per tick), verbatim
    const ticks = (s) => s.split(' ').map((p) => { const [t, level, xy] = p.split(':'); const [x, y] = xy.split(',').map(Number); return { t: Number(t), level: Number(level), x, y }; });
    const EAST = ticks('0:80:72.0,136.0 1:80:72.8,136.0 2:80:74.1,136.0 3:80:75.2,136.0 4:80:76.1,136.0 5:80:77.5,136.0 6:80:78.6,136.0 '
        + '7:80:79.5,136.0 8:80:81.0,136.0 9:80:82.2,136.0 10:80:83.2,136.0 11:80:84.7,136.0 12:80:85.9,136.0 13:80:86.9,136.0 14:80:87.5,135.9 '
        + '15:80:87.4,132.9 16:80:87.6,126.0 17:80:87.8,119.0 18:80:88.7,114.0 19:80:88.6,111.0 20:80:89.5,111.0 21:80:90.9,111.0');
    const NORTH = ticks('0:80:72.0,136.0 1:80:72.0,135.2 2:80:72.0,133.8 3:80:72.0,132.8 4:80:72.0,131.9 5:80:72.0,130.5 6:80:72.0,130.5 '
        + '7:80:72.0,130.5 42:80:72.0,130.5 43:80:72.0,130.5 44:80:72.0,130.1 45:80:72.0,130.1');

    it('on the measured east tape: the uneven walk (up to 1.5 px) is no grab; the tongue grabs at t15, in (5,8), releasing on (5,6) at t19', () => {
        expect(GRAB_STEP_PX).toBe(2.0);
        const r = readRun(EAST, { hits: 0 });
        expect(r.grabAt).toBe(15);
        expect([Math.floor(EAST[14].x / T), Math.floor(EAST[14].y / T)]).toEqual([5, 8]); // the tick before the grab
        expect(r.releasedOn).toEqual([5, 6]);
        expect(r.releasedAt).toBe(19);
        expect(expectL80('east', r)).toBe(true);
    });

    it('on the measured north tape: wall-blocked, no reel and no grab (the post-hold settle is not one); the stage-B expectation', () => {
        const r = readRun(NORTH, { hits: 0 });
        expect(r.grabAt).toBe(null);
        expect(r.releasedOn).toBe(null);
        expect(EXPECTED.north).toBe(null);
        expect(expectL80('north', r)).toBe(true);
    });

    it('damage on: the reel counts only HITLESS, with no death (a respawn at the boot point) and the final tile on the trap', () => {
        const ok = readRun(EAST, { hits: 0 });
        expect(ok.respawned).toBe(false);
        expect(ok.maxHits).toBe(null); // these ticks carry no per-tick hits
        expect(ok.finalTile).toEqual([5, 6]);
        expect(expectL80('east-damage', ok)).toBe(true);
        expect(expectL80('east-damage', readRun(EAST, { hits: 1 }))).toBe(false);
        expect(expectL80('east-damage', readRun(EAST.map((o) => (o.t === 16 ? { ...o, hits: 1 } : { ...o, hits: 0 })), { hits: 0 }))).toBe(false);
        // a death: the Game rebuilt at the boot point (status.hits reads the NEW Player, 0)
        const died = [...EAST, { t: 22, level: 80, x: 72, y: 136 }];
        expect(readRun(died, { hits: 0 }).respawned).toBe(true);
        expect(expectL80('east-damage', readRun(died, { hits: 0 }))).toBe(false);
        // the noDamage tapes keep the reel-only verdict
        expect(expectL80('east', readRun(EAST, { hits: 1 }))).toBe(true);
    });
});
