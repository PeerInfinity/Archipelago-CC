/**
 * nes-maze-rom S22, the slow tier: the levels the new room limit makes playable, each a world of its own on the ROM: seeded
 * walks from every region with and without a host, and every use that breaks something, ROM = model = maze `step`. No step and
 * no strike takes longer than a frame: the mailbox tick moves on every frame of it.
 */
import { describe, expect, it } from 'vitest';
import { MB } from './apnesHost.js';
import { IN_USE, stepPacked } from './packedStepper.js';
import { strikeRig } from './ropeLegs.testkit.js';
import { rng } from './scroll.testkit.js';
import { playthroughRules, s22Levels } from './sharedWorld.harness.testkit.js';
import { levelRegions, levelRules } from './sharedWorld.testkit.js';

const isEvent = (s, id) => s.world.built.manifest.items[id - 1].event;
const cellOf = (rules, region) => rules.preset_sidecars['1'][rules.carrier].playable_payload.shared_world?.entrances?.[region];
/** A rig that begins in `region` with the level's items but its events: from the host, or as starting items of the file. */
function start(L, region, rigOptions = {}) {
    const committed = playthroughRules(), at = cellOf(levelRules(committed, L), region);
    const rules = levelRules(committed, L, at ? { arrival: { ...at, start: region } } : {});
    if (rigOptions.vanilla) rules.starting_items = { 1: rules.granted.filter((n) => !/ flag \d+: /.test(n)) };
    const s = strikeRig(rules, rigOptions);
    if (!rigOptions.vanilla) for (const [name, id] of s.ids) if (!isEvent(s, id) && !/^Goal/.test(name)) s.rig.grant(id);
    s.settle(4);
    return s;
}
/** The frames of `play` in which the game did not finish (the tick stood still). */
function lateFrames(s, play) {
    let late = 0, last = s.mb(MB.tick);
    const frame = s.rig.frame;
    s.rig.frame = () => { frame(); const now = s.mb(MB.tick); if (now === last) late += 1; last = now; };
    try { play(); s.settle(6); } finally { s.rig.frame = frame; }
    return late;
}

describe('the big levels on the ROM', () => {
    const levels = s22Levels();
    it('there are some', () => expect(levels.length).toBeGreaterThan(0));

    for (const L of levels) for (const vanilla of [false, true]) {
        it(`${L}: a seeded walk from every region, ${vanilla ? 'no host' : 'with a host'}`, () => {
            const tally = { regions: 0, moves: 0, steps: 0, late: 0 };
            for (const region of levelRegions(playthroughRules(), L).names) {
                const s = start(L, region, { vanilla }), r = rng(tally.regions + 1);
                let d = 0;
                tally.regions += 1;
                for (let k = 0; k < 120; k++) {
                    if (r() < 0.35) d = Math.floor(r() * 4);
                    const room = s.rig.model.room, was = `${s.rig.model.x},${s.rig.model.y}`;
                    const late = lateFrames(s, () => s.go(s.room().actions.length && r() < 0.1 ? IN_USE + Math.floor(r() * s.room().actions.length) : d));
                    tally.moves += 1;
                    if (`${s.rig.model.x},${s.rig.model.y}` !== was) tally.steps += 1;
                    // a room's load takes several frames, the screen off
                    if (s.world.built.manifest.regions[room - 1].name.split('__')[0] === L && s.world.built.manifest.regions[s.rig.model.room - 1].name.split('__')[0] === L) tally.late += late;
                }
                expect(s.rig.divergences, `${region}`).toEqual([]);
                s.expectLook(`${region} at the end`);
            }
            console.log(L, vanilla ? 'no host' : 'host', JSON.stringify(tally));
            expect(tally.steps).toBeGreaterThan(0);
            expect(tally.late).toBe(0);
        }, 600_000);
    }

    for (const vanilla of [false, true]) {
        it(`every use that breaks something, from every stance play can reach, ${vanilla ? 'no host' : 'with a host'}`, () => {
            const tally = { uses: 0, many: 0 };
            for (const L of levels) {
                const v = start(L, levelRules(playthroughRules(), L).carrier, { vanilla }), legs = breakingUses(v);
                if (!legs.length) continue;
                const base = v.rig.snapshot();
                for (const [path, input, hit] of legs) {
                    v.rig.restore(base);
                    v.settle(2);
                    v.go(...path);
                    expect(lateFrames(v, () => v.go(input)), `${L} ${input} after ${path.length} presses, ${hit} broken`).toBe(0);
                    expect(v.rig.divergences).toEqual([]);
                    v.expectLook(`${L} after ${input}`);
                    tally.uses += 1;
                    if (hit > 1) tally.many += 1;
                }
            }
            console.log('strikes', vanilla ? 'no host' : 'host', JSON.stringify(tally));
            expect(tally.many).toBeGreaterThan(0); // several at once: the fullest
        }, 600_000);
    }
});

/** Every stance reached with nothing broken from which a use breaks something: `[path, input, how many]`, one path a stance. */
function breakingUses(s) {
    const { t } = s, m = s.rig.model, key = (n) => [n.room, n.x, n.y, n.facing, n.blocks, n.latched].join('|'), bits = (b) => [...b].reduce((n, v) => n + v.toString(2).replaceAll('0', '').length, 0);
    const s0 = { room: m.room, x: m.x, y: m.y, turn: 0, facing: m.facing, broken: m.broken, blocks: m.blocks, latched: m.latched, armed: m.armed };
    const seen = new Set([key(s0)]), queue = [[s0, []]], legs = new Map();
    for (let q = 0; q < queue.length; q++) {
        const [st, path] = queue[q];
        for (let i = 0; i < IN_USE + t.rooms[m.room - 1].actions.length; i++) {
            if (i === 4) continue;
            const r = stepPacked(t, st, i, m.counts);
            if (!r || r.exit) continue;
            const hit = bits(r.broken) - bits(st.broken), stance = `${st.x},${st.y},${st.facing},${i}`;
            if (hit > 0) { if (!legs.has(stance)) legs.set(stance, [path, i, hit]); continue; }
            const n = { ...r, room: r.cross || st.room, turn: 0 }, k = key(n);
            if (!seen.has(k)) { seen.add(k); queue.push([n, [...path, i]]); }
        }
    }
    return [...legs.values()];
}
