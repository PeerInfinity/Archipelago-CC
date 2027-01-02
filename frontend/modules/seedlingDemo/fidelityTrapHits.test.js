/**
 * ⛓ SEEDLING FIDELITY TRAPHITS — weapons against a lava trap (`fidelityTrapHits.js`): p4g, the delivered vanilla set, two fresh
 * pages per shape, `probe-seedling-podtrap.mjs --table=traphits --record`; and the model against them with
 * `CONTACT_FIDELITY.lavaTrapTongue` ON (the trap's hits, hit timer, latch and "die" frame included) and OFF, the copies of
 * the run, what a dying and a gone trap still do, and that no solver list has the trap.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { KILL_ARM_POLICY, STATIC_ARROW_DEATH, STATIC_SWORD_DEATH, killArmModelled } from './enemyDamage.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { LAVATONGUE_KEY as KEY, compareLavaTongue, lavaTongueRun, replayLavaTongue } from './fidelityLavaTongue.js';
import { tapeShape } from './fidelityPodTrap.js';
import {
    TRAPHITS_CROSSINGS, TRAPHITS_PAGE, TRAPHITS_SHAPES, TRAPHITS_WITNESS_DIR, trapDamageNow, trapDamageRecorded, trapHitsShape,
} from './fidelityTrapHits.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', TRAPHITS_WITNESS_DIR, `${name}.json`), 'utf8'));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const SRC = SETS.vanillaSource;
const NAMES = TRAPHITS_SHAPES.map((s) => [s.name]);
const under = (on, fn) => withContactFidelity({ [KEY]: on }, fn);
const walk = (run, tape, to, each = () => {}) => {
    for (let t = run.ticksCompleted; t < to; t += 1) {
        run.advance(heldKeysAt(tape, t));
        each(run);
    }
    return run;
};
/** The tick of the kill in a recording, and the first tick without the trap. */
const ends = (rec, trap) => ({ kill: rec.samples.find((r) => trapDamageRecorded(r, trap)?.die === 0).t,
    gone: rec.samples.find((r) => trapDamageRecorded(r, trap) === null).t });

describe('TRAPHITS — the recordings', () => {
    it.each(NAMES)('%s: this shape\'s tape on this level set, every tick sampled, two runs that agree, and the trap dies', (name) => {
        const s = trapHitsShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([TRAPHITS_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: rec.tape.tick_count }, (_, i) => i + 1));
        const { kill, gone } = ends(rec, s.trap);
        expect(gone).toBeGreaterThan(kill);
    });
});

describe('TRAPHITS — both arms against the game', () => {
    it.each(NAMES)('%s: ON is the game on every tick, the player and the trap\'s damage', (name) => {
        const s = trapHitsShape(name);
        const rec = recording(name);
        const on = replayLavaTongue(s, SRC, true);
        expect(on.error).toBeNull();
        expect(compareLavaTongue(rec, on.rows)).toEqual({ compared: rec.tape.tick_count, player: [], hits: [], timer: [], held: [] });
        const seen = [];
        under(true, () => walk(lavaTongueRun(s, SRC), s.tape(), rec.tape.tick_count, (run) => seen.push(trapDamageNow(run, s.trap))));
        expect(seen).toEqual(rec.samples.map((r) => trapDamageRecorded(r, s.trap)));
    });
    it.each(NAMES)('%s: OFF no weapon but the wand writes a trap\'s damage', (name) => {
        const s = trapHitsShape(name);
        under(false, () => {
            const run = walk(lavaTongueRun(s, SRC), s.tape(), s.tape().tick_count);
            expect(run.lavaTrapDamage).toEqual([]);
            expect(run.chaserPressHits.filter((h) => h.tag === 'lavatrap')).toEqual([]);
        });
    });
    it.each(TRAPHITS_CROSSINGS.map((c) => [c.name, c]))('%s: ON the player and the traps in the room are the game\'s to the end', (name, c) => {
        const rec = recording(name);
        const trapsAt = (t) => rec.traps.filter((r) => r[0] <= t).at(-1)[2];
        const rows = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y, traps: trapsAt(t) }]));
        const seen = new Map();
        under(true, () => {
            const run = createRunForStaging(stagingFromTape({ ...rec.tape, persistence: [...rec.tape.persistence, ...c.clear] }), SRC,
                { capabilities: P4G_CAPABILITIES });
            walk(run, rec.tape, rec.tape.tick_count, () => {
                if (!rows.has(run.ticksCompleted)) return;
                const dead = new Set(run.lavaTrapDamage.filter((d) => d.removed).map((d) => d.id));
                const traps = (run.world.combat?.enemies ?? []).filter((e) => e.as3 === 'LavaTrap' && !dead.has(`${e.tag}@${e.x},${e.y}`))
                    .map((e) => `${e.cx},${e.cy}`).sort();
                seen.set(run.ticksCompleted, { level: run.level, x: run.state.x, y: run.state.y, traps });
            });
            expect(run.tongueEvents).toEqual([]);
        });
        expect([...seen]).toEqual([...rows]);
    });
});

describe('TRAPHITS — a dying and a gone trap', () => {
    const s = trapHitsShape('spear-pull');
    const { kill, gone } = ends(recording('spear-pull'), s.trap);
    const disc = (run) => run.world.proximityHazards.filter((h) => h.tag === 'lavatrap'
        && h.x === s.trap.x - 8 && h.y === s.trap.y - 8).length;
    it('while it dies it is no live trap, neither holds nor launches; its disc stays until the body has left', () => under(true, () => {
        const run = walk(lavaTongueRun(s, SRC), s.tape(), kill);
        const traps = () => run.entities('lavaTraps').filter((t) => t.x === s.trap.x && t.y === s.trap.y).length;
        expect(disc(run)).toBe(1);
        const at = run.ticksCompleted;
        walk(run, s.tape(), s.tape().tick_count, () => {
            expect(traps()).toBe(0);
            if (run.ticksCompleted <= gone) expect(disc(run)).toBe(1);
            else expect(disc(run)).toBe(0);
        });
        expect(run.tongueEvents.filter((e) => e.t > at).map((e) => e.kind)).toEqual(['trap-died']);
    }));
    const killed = trapHitsShape('sword-dash');
    const after = (runs) => tapeShape('after', null, { time: 1000, boot: killed.boot, items: killed.items, runs: [...killed.runs, ...runs] },
        'traphits').tape();
    it.each([['a death', [[['up'], 60]], 'playerDeaths'], ['another visit', [[['down'], 60], [[], 20], [['up'], 60]], null]])(
        'after %s the trap is back, unhurt, with its disc', (_, more, ledger) => under(true, () => {
            const tape = after(more);
            const run = walk(createRunForStaging(stagingFromTape(tape), SRC, { capabilities: P4G_CAPABILITIES }), tape, killed.tape().tick_count);
            const mine = () => run.world.proximityHazards.filter((h) => h.tag === 'lavatrap').length;
            const without = [run.entities('lavaTraps').length, mine()];
            walk(run, tape, tape.tick_count);
            expect(run.level).toBe(killed.boot.level);
            if (ledger) expect(run.ledger(ledger).length).toBeGreaterThan(0);
            expect([run.entities('lavaTraps').length, mine()]).toEqual(without.map((n) => n + 1));
            expect(run.lavaTrapDamage).toEqual([]);
        }));
});

describe('TRAPHITS — the copies of the run', () => {
    const s = trapHitsShape('spear-pull');
    const tape = s.tape();
    const { kill, gone } = ends(recording('spear-pull'), s.trap);
    it('a preview from the kill, from the tick after it and from the empty room walks on as the run does', () => under(true, () => {
        for (const from of [kill, kill + 1, gone]) {
            const run = walk(lavaTongueRun(s, SRC), tape, from);
            const step = run.previewStepper();
            const seen = [];
            let st = { ...run.state };
            for (let t = from; t < from + 12; t += 1) {
                st = step(st, heldKeysAt(tape, t));
                seen.push([st.x, st.y, st.vx, st.vy]);
            }
            const played = [];
            walk(run, tape, from + 12, () => played.push([run.state.x, run.state.y, run.state.vx, run.state.vy]));
            expect(seen).toEqual(played);
        }
    }));
    it('a run played again from the start has the same damage and digest on every tick', () => under(true, () => {
        const [a, b] = [lavaTongueRun(s, SRC), lavaTongueRun(s, SRC)];
        for (let t = 0; t < tape.tick_count; t += 1) {
            a.advance(heldKeysAt(tape, t));
            b.advance(heldKeysAt(tape, t));
            expect(b.lavaTrapDamage).toEqual(a.lavaTrapDamage);
            if (t % 10 === 0 || t === kill) expect(b.stateDigest()).toBe(a.stateDigest());
        }
    }));
    it('ON the digest has a hit trap\'s damage in its tongue part; OFF there is no such part', () => {
        const swing = (key, at) => tapeShape('swing', null, { time: 1000, boot: { level: 80, x: 32, y: 272 }, items: ['spear', 'darksuit'],
            runs: [[[], 4], [['up'], 9], [[], 5], [key ? ['primary'] : [], 1], [[], at]] }, 'traphits').tape();
        const partsOf = (tape_) => walk(createRunForStaging(stagingFromTape(tape_), SRC, { capabilities: P4G_CAPABILITIES }), tape_, tape_.tick_count)
            .stateDigest({ parts: true });
        const text = (p) => JSON.stringify(p);
        under(true, () => expect(text(partsOf(swing(true, 40)))).not.toBe(text(partsOf(swing(false, 40)))));
        under(false, () => expect(text(partsOf(swing(true, 40)))).not.toContain('"tongue"'));
        const tongue = (p) => (p.parts ?? p).tongue;
        under(true, () => expect(tongue(partsOf(swing(true, 40)))).not.toBe(tongue(partsOf(swing(false, 40)))));
    });
});

describe('TRAPHITS — no solver list has the trap', () => {
    it('the kill tables do not have the class and the static bodies do not show it, with the key ON', () => under(true, () => {
        for (const table of [STATIC_SWORD_DEATH, STATIC_ARROW_DEATH]) expect(Object.keys(table)).not.toContain('LavaTrap');
        expect(KILL_ARM_POLICY.LavaTrap.policy).toBe('refused');
        expect(killArmModelled('LavaTrap')).toBe(false);
        const s = trapHitsShape('sword');
        const run = walk(lavaTongueRun(s, SRC), s.tape(), s.tape().tick_count);
        expect(run.lavaTrapDamage.length).toBeGreaterThan(0);
        expect(run.entities('staticBodies')).toEqual([]);
    }));
});
