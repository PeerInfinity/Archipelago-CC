/**
 * ⛓ SEEDLING FIDELITY PLAINWEAPONS — the ordinary Fire and Wand (`fidelityPlainWeapons.js`; `plainFirePush`, `plainWeaponFreeze`,
 * `plainWeaponRoomEnd`, all ON by default): p4h, the delivered vanilla set, two fresh pages per shape, `probe-seedling-podtrap.mjs
 * --table=plainweapons --record`; the model against every recording with the keys ON, which key each one needs, the forecasts
 * against the run, and the copies of the run.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import {
    PLAINWEAPONS_NAMED as NAMED, PLAINWEAPONS_ON as ON, PLAINWEAPONS_PAGE, PLAINWEAPONS_SHAPES, PLAINWEAPONS_WITNESS_DIR,
    comparePlainWeapons, comparedUntil, plainWeaponsModelRow, plainWeaponsShape, walkPlainWeapons,
} from './fidelityPlainWeapons.js';
import { FIRE_WINDOW, FIRE_DISPATCHES_BY_TYPE } from './fireVerb.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { WAND_WINDOW, wandShotSpawn } from './wandVerb.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', PLAINWEAPONS_WITNESS_DIR, `${name}.json`), 'utf8'));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const SRC = SETS.vanillaSource;
const KEYS = Object.keys(ON);
/** The arm before the keys, each named: the default is ON. */
const OFF = Object.freeze({ plainFirePush: false, plainWeaponFreeze: false, plainWeaponRoomEnd: false });
const NAMES = PLAINWEAPONS_SHAPES.map((s) => s.name);
const PER_TICK = FIRE_DISPATCHES_BY_TYPE.Enemy;
/** The tick of the one press of Fire or Wand (the first X, or C where the shape fires with it). */
const pressOf = (rec, key = 'primary') => rec.tape.inputs.find((i) => i.key === key).from;
const fireHitsOf = (run, as3) => run.presses.filter((p) => p.weapon === 'fire').flatMap((p) => p.hits).filter((h) => h.as3 === as3);
/** The parts of the run's digest but `globals`, which holds the keys themselves and so tells any two arms apart. */
const stateOf = (run) => { const { globals, ...parts } = run.stateDigest({ parts: true }).parts; expect(globals).toBeDefined(); return parts; };
/** `get(run)` after every tick, by tick. */
const track = (rec, keys, get, to) => {
    const out = new Map();
    walkPlainWeapons(rec, SRC, keys, (run) => out.set(run.ticksCompleted, get(run)), to);
    return out;
};

describe('PLAINWEAPONS — the keys', () => {
    it('stand side by side, in order, ON, with their env names in the solver\'s table', () => {
        const first = CONTACT_FIDELITY_KEYS.indexOf(KEYS[0]);
        expect(CONTACT_FIDELITY_KEYS.slice(first, first + KEYS.length)).toEqual(KEYS);
        expect(Object.keys(OFF)).toEqual(KEYS);
        for (const key of KEYS) expect(CONTACT_FIDELITY_DEFAULTS[key]).toBe(true);
        for (const env of ['SEEDLING_PLAIN_FIRE_PUSH', 'SEEDLING_PLAIN_WEAPON_FREEZE', 'SEEDLING_PLAIN_WEAPON_ROOM_END']) {
            expect(SOLVER_ENV_NAMES).toContain(env);
        }
    });
});

describe('PLAINWEAPONS — the recordings', () => {
    it.each(NAMES)('%s: this shape\'s tape on this level set, every tick sampled, two runs that agree', (name) => {
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(plainWeaponsShape(name).tape()));
        expect([rec.shape, rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([name, PLAINWEAPONS_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: rec.tape.tick_count }, (_, i) => i + 1));
    });
});

describe('PLAINWEAPONS — ON is the game on every compared tick', () => {
    it.each(NAMES)('%s: player, slots, swings, shots, enemies and bosses', (name) => {
        const rec = recording(name);
        const c = comparePlainWeapons(rec, SRC, ON);
        expect(c.error).toBeNull();
        expect(c.compared).toBe(Math.min(rec.tape.tick_count, comparedUntil(name)));
        expect(Object.keys(c.differ)).toEqual(NAMED[name] ? [NAMED[name]] : []);
    });
    it('what is named there differs on the same ticks with the keys OFF', () => {
        for (const [name, field] of Object.entries(NAMED)) {
            const [on, off] = [ON, OFF].map((keys) => comparePlainWeapons(recording(name), SRC, keys).differ[field]);
            expect(on).toEqual(off);
        }
    });
});

/** The recordings the model gets wrong, or refuses, without one key while the other two are ON. */
const NEEDS = {
    plainFirePush: ['fire-bob-54', 'fire-bob-68', 'fire-bob-82', 'fire-bob-pit', 'fire-bob-water', 'fire-bob-timer', 'fire-bob-timer-on',
        'fire-bobsoldier', 'fire-jellyfish', 'fire-jellyfish-wall', 'fire-lavarunner', 'fire-bulb', 'fire-flyer', 'fire-flyer-fall',
        'fire-wallflyer-flight', 'fire-wallflyer-late', 'fire-l73-plan', 'fire-menu-bob', 'fire-bobboss-last', 'fire-lightboss', 'fire-finalboss'],
    plainWeaponFreeze: ['wand-text-8', 'fire-text-8', 'fire-text-7', 'fire-text-4', 'fire-text-1', 'wand-notext-7', 'wand-notext-4',
        'wand-notext-1', 'wand-sign', 'fire-sign', 'wand-chest', 'fire-menu-tree-before', 'fire-menu-tree-on', 'fire-menu-bob', 'wand-menu-lock'],
    plainWeaponRoomEnd: ['wand-door', 'fire-door', 'wand-death', 'fire-death'],
};
describe('PLAINWEAPONS — each key alone OFF', () => {
    it.each(KEYS)('%s: exactly these recordings are missed or refused', (key) => {
        const missed = NAMES.filter((name) => {
            const c = comparePlainWeapons(recording(name), SRC, { ...ON, [key]: false });
            return c.error !== null || Object.keys(c.differ).some((k) => k !== NAMED[name]);
        });
        expect(missed).toEqual(NAMES.filter((n) => NEEDS[key].includes(n)));
    });
});

describe('PLAINWEAPONS — OFF, each key by name, is the model without them', () => {
    const NEEDED = new Set(Object.values(NEEDS).flat());
    /** Every tick's state and, since the digest leaves them out, the bodies and shots; and the refusal that ended the run, if one did. */
    const digests = (rec, keys, to) => {
        const rows = [];
        try { walkPlainWeapons(rec, SRC, keys, (run) => rows.push({ ...stateOf(run), row: plainWeaponsModelRow(run), chasers: run.entities('chasers'), flyers: run.entities('wallFlyerBodies'), shots: run.wandShotsLive }), to); } catch (e) { rows.push(`refused: ${e.message}`); }
        return rows;
    };
    /** A freeze falls inside the window, but the recording's own rows come out the same without the key: only the window's clock differs. */
    const UNSEEN = ['wand-text-7', 'wand-text-4', 'wand-text-1', 'fire-notext-7', 'fire-notext-4', 'fire-notext-1'];
    it('byte for byte the ON arm on every tick of a recording in which no key acts, and before the first press of every other', () => {
        const whole = [];
        for (const name of NAMES) {
            const rec = recording(name);
            const press = Math.min(...rec.tape.inputs.filter((i) => i.key === 'primary' || i.key === 'secondary').map((i) => i.from));
            const [on, off] = [ON, OFF].map((keys) => digests(rec, keys, Math.min(rec.tape.tick_count, comparedUntil(name))));
            expect(off.slice(0, press), name).toEqual(on.slice(0, press));
            if (JSON.stringify(on) === JSON.stringify(off)) whole.push(name);
        }
        expect(whole).toEqual(NAMES.filter((n) => !NEEDED.has(n) && !UNSEEN.includes(n)));
        expect(whole.length).toBeGreaterThan(0);
    });
    it('and it still misses or refuses what each key repairs', () => {
        const missed = NAMES.filter((name) => {
            const c = comparePlainWeapons(recording(name), SRC, OFF);
            return c.error !== null || Object.keys(c.differ).some((k) => k !== NAMED[name]);
        });
        expect(missed).toEqual(NAMES.filter((n) => NEEDED.has(n)));
    });
});

describe('PLAINWEAPONS — the push', () => {
    it('a Bob is pushed on every hit tick in reach, once per dispatch, without damage and without a hit timer', () => {
        const rec = recording('fire-bob-82');
        const hits = fireHitsOf(walkPlainWeapons(rec, SRC, ON), 'Enemy');
        expect(hits.length).toBeGreaterThan(1); // the push carries him out of reach before the last hit tick
        for (const h of hits) expect(h).toMatchObject({ pushed: true, dispatches: PER_TICK });
        for (const s of rec.samples) for (const b of s.bodies.filter((q) => q.cls === 'Bob')) expect([b.hits, b.timer]).toEqual([0, 0]);
    });
    it('a running hit timer refuses the push, tick by tick', () => {
        const hits = fireHitsOf(walkPlainWeapons(recording('fire-bob-timer-on'), SRC, ON), 'Enemy').map((h) => h.pushed);
        expect(hits[0]).toBe(false);
        expect(hits.at(-1)).toBe(true);
        expect(hits).toEqual([...hits].sort());
    });
    it('a push given before a menu is kept: the Bob is behind the menu where the game has him, farther off than without the Fire', () => {
        const rec = recording('fire-menu-bob');
        const menu = rec.menus[0].at;
        const far = (keys) => {
            const seen = track(rec, keys, (run) => run.entities('chasers').map((c) => ({ id: c.id, v: Math.hypot(c.vx, c.vy) })), menu + 1);
            return Math.max(...seen.get(menu + 1).map((c) => c.v));
        };
        const inside = rec.samples.find((s) => s.t === menu + 1).bodies.filter((b) => b.cls === 'Bob').map((b) => Math.hypot(b.vx, b.vy));
        expect(far(ON)).toBeCloseTo(Math.max(...inside), 6);
        expect(far({ ...ON, plainFirePush: false })).toBeLessThan(Math.max(...inside));
        const hitTicks = walkPlainWeapons(rec, SRC, ON).presses.filter((p) => p.weapon === 'fire');
        expect(hitTicks.length).toBeGreaterThan(0);
        expect(hitTicks.length).toBeLessThan(FIRE_WINDOW.hitTicks.length); // the hit ticks inside the menu are lost, and don't come later
    });
});

describe('PLAINWEAPONS — the bosses', () => {
    it('the last BobBoss gets a sword per dispatch, is not pushed and not hurt; an earlier form gets nothing', () => {
        const rec = recording('fire-bobboss-last');
        const press = pressOf(rec, 'secondary');
        const boss = track(rec, ON, (run) => run.entities('bobBoss').get('boss'));
        const hits = fireHitsOf(walkPlainWeapons(rec, SRC, ON), 'BobBoss');
        expect(hits.length).toBeGreaterThan(1);
        const [before, after] = [boss.get(press), boss.get(press + FIRE_WINDOW.endTick + 1)];
        expect(after.swords - before.swords).toBe(hits.length * PER_TICK);
        expect([after.hits, after.hitsTimer]).toEqual([before.hits, before.hitsTimer]);
        const first = track(recording('fire-bobboss-first'), ON, (run) => run.entities('bobBoss').get('boss')?.swords ?? null);
        expect(new Set([...first.values()].filter((n) => n !== null)).size).toBe(1);
        expect(fireHitsOf(walkPlainWeapons(recording('fire-bobboss-first'), SRC, ON), 'BobBoss').length).toBeGreaterThan(0);
    });
    it('and those swords are what hits the player: the game without the press has no hit on that tick', () => {
        const hitTicks = (name) => { const s = recording(name).samples; return s.filter((q, i) => i > 0 && q.hits > s[i - 1].hits).map((q) => q.t); };
        const [fire, none] = [hitTicks('fire-bobboss-last'), hitTicks('bobboss-last-nofire')];
        const press = pressOf(recording('fire-bobboss-last'), 'secondary');
        expect(fire[0]).toBeGreaterThan(press + FIRE_WINDOW.hitTicks[0]);
        expect(fire[0]).toBeLessThan(press + FIRE_WINDOW.hitTicks[0] + FIRE_WINDOW.endTick);
        expect(none).not.toContain(fire[0]);
        expect(none[0]).toBeGreaterThan(fire[0]);
    });
    it('a LightBoss flier and the Owl are thrown back without damage; the Owl\'s old refusal stands with the key OFF', () => {
        for (const [name, as3] of [['fire-lightboss', 'LightBoss'], ['fire-finalboss', 'FinalBoss']]) {
            const run = walkPlainWeapons(recording(name), SRC, ON);
            expect(fireHitsOf(run, as3).length).toBeGreaterThan(0);
            for (const b of recording(name).samples.at(-1).bodies.filter((q) => q.cls === as3)) expect([b.hits, b.timer]).toEqual([0, 0]);
        }
        const off = comparePlainWeapons(recording('fire-finalboss'), SRC, { ...ON, plainFirePush: false });
        expect(off.error.message).toContain('finalboss@66,98, whose `genericHit` arm under `t == "Fire"` this rung REFUSES');
    });
});

describe('PLAINWEAPONS — a freeze', () => {
    it('the shot of the contact tick starts from the place before that tick\'s step, the way the player faced', () => {
        for (const [name, direction] of [['wand-text-7', 1], ['wand-notext-7', 0]]) {
            const rec = recording(name);
            const t = pressOf(rec) + WAND_WINDOW.fireTick;
            const [, , x, y] = rec.stream[t];
            const fired = walkPlainWeapons(rec, SRC, ON, () => {}, t + 2).wandShots;
            const at = wandShotSpawn(direction, x, y);
            expect(fired.map((s) => [s.t, s.direction])).toEqual([[t, direction]]);
            expect(fired[0].x).toBeCloseTo(at.x, 6);
            expect(fired[0].y).toBeCloseTo(at.y, 6);
            if (name === 'wand-notext-7') expect(rec.stream[t + 1][2]).not.toBe(x); // he did move on that tick
        }
    });
    it('a shot that leaves later in a pickup\'s freeze flies down, and is gone when the freeze ends', () => {
        for (const name of ['wand-notext-4', 'wand-notext-1', 'wand-text-4']) {
            const run = walkPlainWeapons(recording(name), SRC, ON, () => {}, comparedUntil(name) === Infinity ? undefined : comparedUntil(name));
            expect(run.wandShots.map((s) => s.direction)).toEqual([3]);
            expect(run.wandShotsLive).toEqual([]);
        }
    });
    it('a tree is burnt by the hits before the menu, and stands when the menu takes them all', () => {
        const burns = (name) => walkPlainWeapons(recording(name), SRC, ON).treeBurns.length;
        expect([burns('fire-menu-tree-before'), burns('fire-menu-tree-on')]).toEqual([0, 1]);
    });
    it('the magical lock behind the menu opens: its tag goes on the game\'s tick, and it is no wall any more after the menu', () => {
        // The tag is recorded. That the lock's animation runs out behind the menu is `MagicalLock.as` alone: nobody walks there.
        const rec = recording('wand-menu-lock');
        const menu = rec.menus[0].at;
        const wall = track(rec, ON, (run) => {
            const { rect } = run.world.magicalLocks[0];
            return run.world.collidesSolid({ x: rect.x + 1, y: rect.y + 1, right: rect.right - 1, bottom: rect.bottom - 1 }, run.liveGeometryOpts()) !== null;
        });
        const cleared = rec.samples.find((s) => s.off !== rec.samples[0].off).t;
        expect(walkPlainWeapons(rec, SRC, ON).magicalLocksOpened.map((l) => l.hitTick + 1)).toEqual([cleared]);
        expect([wall.get(menu + 1), wall.get(menu + 2)]).toEqual([true, false]);
    });
});

describe('PLAINWEAPONS — a door and a death', () => {
    it('end both windows on the entry, and only with the key ON', () => {
        for (const name of ['wand-door', 'fire-door', 'wand-death', 'fire-death']) {
            const rec = recording(name);
            const press = pressOf(rec);
            const enter = rec.stream.findIndex((r, i) => i > press && (r[1] !== rec.stream[i - 1][1] || Math.hypot(r[2] - rec.stream[i - 1][2], r[3] - rec.stream[i - 1][3]) > 8));
            expect(enter).toBeGreaterThan(press);
            const open = (keys) => { const { wanding, firing } = track(rec, keys, (run) => run.slashInfo.openUntil, enter + 1).get(enter + 1); return Math.max(wanding, firing); };
            expect(open(ON)).toBe(-1);
            expect(open({ ...ON, plainWeaponRoomEnd: false })).toBeGreaterThan(enter);
        }
    });
});

describe('PLAINWEAPONS — the forecasts of an open window are the run', () => {
    const chasers = (run) => run.entities('chasers').map((c) => [c.id, c.x, c.y]);
    const flyers = (run) => run.entities('wallFlyerBodies').map((c) => [c.id, c.x, c.y]);
    const player = (run) => ({ x: run.state.x, y: run.state.y, vx: run.state.vx, vy: run.state.vy });
    /** A forecast made after tick `from` and stepped to the window's end, a copy of it taken half way, beside the run's own bodies. */
    const against = (name, ask, bodies, extra, keys, offset) => {
        const rec = recording(name);
        const from = pressOf(rec) + offset;
        const to = pressOf(rec) + FIRE_WINDOW.endTick + 4;
        const run = track(rec, { ...keys, ...extra }, (r) => ({ at: player(r), bodies: bodies(r) }), to);
        return withContactFidelity({ ...keys, ...extra }, () => {
            let forecast = null;
            walkPlainWeapons(rec, SRC, { ...keys, ...extra }, (r) => { if (r.ticksCompleted === from) forecast = ask(r); }, from);
            const rows = [];
            for (let t = from; t < to; t += 1) {
                if (t === pressOf(rec) + FIRE_WINDOW.hitTicks[2]) forecast = forecast.fork();
                const got = new Map(forecast.step(run.get(t).at).map((b) => [b.id, b]));
                rows.push(...run.get(t + 1).bodies.map(([id, x, y]) => Math.hypot(got.get(id).x - x, got.get(id).y - y)));
            }
            return Math.max(...rows);
        });
    };
    const CASES = [['chasers', 'fire-bob-82', (r) => r.chaserForecast(), chasers, {}],
        ['chasers', 'fire-lavarunner', (r) => r.chaserForecast(), chasers, {}],
        ['wall flyers', 'fire-wallflyer-flight', (r) => r.corridorBodyForecast(), flyers, { corridorBodyPricing: true }]];
    it.each(CASES)('%s, %s: made on the press\'s own tick and inside the hit ticks, a copy goes on alike', (_, name, ask, bodies, extra) => {
        for (const offset of [1, FIRE_WINDOW.hitTicks[1]]) expect(against(name, ask, bodies, extra, ON, offset)).toBeLessThan(1e-9);
    });
    it('and with the key OFF neither the run nor the forecast pushes', () => {
        for (const [, name, ask, bodies, extra] of CASES) expect(against(name, ask, bodies, extra, OFF, 1)).toBeLessThan(1e-9);
    });
});

describe('PLAINWEAPONS — the copies of the run', () => {
    it('a run played again from the start has the same bodies, shots, windows and digest on every tick', () => {
        for (const name of ['fire-bob-82', 'wand-notext-4', 'fire-door', 'fire-lightboss']) {
            const [a, b] = [0, 1].map(() => [...track(recording(name), ON, (run) => JSON.stringify([run.entities('chasers'), run.wandShotsLive, run.slashInfo, run.stateDigest()])).values()]);
            expect(b).toEqual(a);
        }
    });
    it('asking for a forecast or a preview inside a window leaves the run\'s digest alone', () => {
        const rec = recording('fire-bob-82');
        const run = walkPlainWeapons(rec, SRC, ON, () => {}, pressOf(rec) + FIRE_WINDOW.hitTicks[1]);
        const before = run.stateDigest();
        withContactFidelity(ON, () => { run.previewStepper(); run.chaserForecast().step(run.state); });
        expect(run.stateDigest()).toBe(before);
    });
    it('the digest tells a window that ended with the room from one that lives on', () => {
        const rec = recording('fire-door');
        const at = (keys) => walkPlainWeapons(rec, SRC, keys, () => {}, pressOf(rec) + FIRE_WINDOW.endTick);
        expect(stateOf(at(ON))).not.toEqual(stateOf(at({ ...ON, plainWeaponRoomEnd: false })));
    });
});
