/**
 * nes-maze-rom S22 (⚖ the maintainer 2026-12-23): the levels the new room limit makes playable, in the packed model: two locks on
 * one cell, the only form of it the ROM plays, and seeded walks. The exhaustive legs over whole levels are in
 * sharedWorldLevels.slow.test.js. The levels are derived from the committed playthrough, not listed.
 */
import { describe, expect, it } from 'vitest';
import { sidedOpeners } from '../mazeRoom/mazeRoomEngine.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { worldFeatures } from './features.js';
import { DATA_BANK_BYTES, roomRecordAt } from './dataFormat.js';
import { KIND_GATE } from './packWorld.js';
import { stepPacked } from './packedStepper.js';
import { buildRomImage } from './romImage.js';
import { scrollRig } from './scroll.testkit.js';
import { loopWalks, packS9, playthroughRules, S20_FEATURES, s22Levels, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';

const rel = loadEngineRelease(), LEVELS = s22Levels();
const payloadOf = (rules) => rules.preset_sidecars['1'][rules.carrier].playable_payload;
const stackOf = (rules) => Object.values(payloadOf(rules).obstacleLib).find((e) => (e.events ?? []).length > 1);
const STACKED = LEVELS.filter((L) => stackOf(levelRules(playthroughRules(), L)));

describe('the big levels', () => {
    it('there are some, a cell with stacked locks among them, and each packs', () => {
        expect(LEVELS.length).toBeGreaterThan(0);
        expect(STACKED.length).toBeGreaterThan(0);
        for (const L of LEVELS) expect(() => packS9(levelRules(playthroughRules(), L), S20_FEATURES), L).not.toThrow();
    });

    it('seeded walks of the engine loop, crossings answered ARRIVE and STAY, hosted and alone', () => {
        for (const L of LEVELS) {
            const rules = levelRules(playthroughRules(), L), p = packS9(rules, S20_FEATURES);
            loopWalks(rules, p, { walks: 6, inputs: 300, vanilla: false, give: rules.granted });
            loopWalks(rules, p, { walks: 3, inputs: 300, vanilla: true, give: rules.granted });
        }
    }, 120_000);
});

describe('a gate run over wall cells', () => {
    it('opens none of them: with everything held each refuses from every side, in the model and on the ROM', () => {
        let covered = 0, pressed = 0;
        for (const L of LEVELS) {
            const rules = levelRules(playthroughRules(), L);
            const s = scrollRig(rules, { rig: { exits: 'vanilla-arrive' } }), { t } = s;
            for (const name of rules.granted) s.rig.grant(s.world.built.packed.ids.items.get(name));
            const m = s.rig.model, room = t.rooms[m.room - 1], W = room.width;
            const walls = new Set([...room.overlay.cell].filter((c, i) => room.overlay.kind[i] === KIND_GATE && room.walls[c]));
            covered += walls.size;
            const at = (x, y) => ({ room: m.room, x, y, turn: 0, facing: m.facing, broken: m.broken, blocks: m.blocks, latched: m.latched, armed: m.armed });
            for (const c of walls) [[0, 1], [-1, 0], [0, -1], [1, 0]].forEach(([dx, dy], d) => { // where the move N, E, S, W into it starts
                const x = c % W + dx, y = Math.floor(c / W) + dy;
                if (x < 0 || y < 0 || x >= W || y >= room.height || room.walls[y * W + x]) return;
                expect(stepPacked(t, at(x, y), d, m.counts), `${L} ${x},${y} ${d}`).toBeNull();
            });
            // on the ROM: walked there from the start
            const seen = new Set([`${m.x},${m.y}`]), queue = [[at(m.x, m.y), []]];
            let way = null;
            for (let q = 0; q < queue.length && !way; q++) for (let d = 0; d < 4 && !way; d++) {
                const [st, path] = queue[q], [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][d];
                if (walls.has((st.y + dy) * W + st.x + dx)) { way = [...path, d]; break; }
                const r = stepPacked(t, st, d, m.counts);
                if (!r || r.exit || seen.has(`${r.x},${r.y}`)) continue;
                seen.add(`${r.x},${r.y}`);
                queue.push([{ ...r, room: r.cross || st.room, turn: 0 }, [...path, d]]);
            }
            if (!way) continue;
            const last = way.pop();
            for (const d of way) s.rig.press(d);
            const [x, y] = [s.mb(0x25), s.mb(0x26)];
            s.rig.press(last);
            expect([s.mb(0x25), s.mb(0x26)], L).toEqual([x, y]);
            expect(s.rig.divergences).toEqual([]);
            pressed += 1;
        }
        expect(covered).toBeGreaterThan(0);
        console.log('wall cells under a gate run', covered, 'levels walked to one on the ROM', pressed);
        expect(pressed).toBeGreaterThan(0);
    }, 60_000);
});

describe('the whole world', () => {
    it('it builds: every bank starts with the same shared tables, and every room lies in one bank behind them', () => {
        const rules = playthroughRules();
        expect(worldFeatures(rules.preset_sidecars['1']).filter((f) => !rel.layout.features.includes(f.feature))).toEqual([]);
        const { bytes, sizes } = buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) }).packed;
        const count = Math.ceil(bytes.length / DATA_BANK_BYTES), used = new Set();
        expect(count).toBe(sizes.banks);
        for (let k = 1; k < count; k++) expect(Buffer.compare(bytes.subarray(k * DATA_BANK_BYTES, k * DATA_BANK_BYTES + sizes.common), bytes.subarray(0, sizes.common)), `bank ${k}`).toBe(0);
        for (let id = 1; id <= (bytes[6] | (bytes[7] << 8)); id++) {
            const r = roomRecordAt(bytes, id);
            used.add(r.bank);
            expect(r.at - r.bank).toBeGreaterThanOrEqual(sizes.common);
            for (const o of [4, 6, 12, 14, 16, 18, 20, 22, 24, 26]) if (r.table(r.at + o)) expect(r.table(r.at + o), `room ${id} table ${o}`).toBeGreaterThan(r.at);
        }
        expect(used.size).toBe(count);
        expect(Math.max(...sizes.bank_bytes)).toBeLessThanOrEqual(DATA_BANK_BYTES);
    }, 60_000);
});

describe('two locks on one cell', () => {
    const rules = levelRules(playthroughRules(), STACKED[0]), stack = stackOf(rules);
    const [side, cell] = [stack.events.find((e) => e.probe), stack.events.find((e) => !e.probe)];
    const names = (rule, out = new Set()) => { if (rule?.args?.item_name) out.add(rule.args.item_name); for (const c of rule?.children ?? []) names(c, out); return out; };
    const sideItem = [...names(side.rule)][0], cellItem = [...names(cell.rule)].find((n) => cell.rule.children.every((c) => names(c).has(n)));

    it('every state × input equals the maze\'s step, in all 16 cases of the two items and the two events', () => {
        const packed = { ...packS9(rules, S20_FEATURES), rules }, four = [sideItem, cellItem, side.name, cell.name];
        expect(new Set(four).size).toBe(4);
        const crossed = [];
        for (let m = 0; m < 16; m++) {
            const only = (held, maxes) => { const h = new Map(held); return maxes.every(([n, max]) => (four.includes(n) ? !!h.get(n) === !!((m >> four.indexOf(n)) & 1) && (h.get(n) ?? 0) <= 1 : h.get(n) === max)); };
            const { n, divergences, capped } = sharedDifferential(packed, { cap: 100_000, only });
            expect(divergences.slice(0, 3), `case ${m}`).toEqual([]);
            expect(capped).toBe(false);
            expect(n.subsets, `case ${m}`).toBeGreaterThan(0);
            crossed.push(n.states);
        }
        // the cell is walked onto with both items or both events, and in no other case: one more state than its neighbour case
        const none = crossed[0], both = crossed[0b1100];
        expect(both).toBeGreaterThan(none);
    }, 120_000);

    it('the key-side lock has a gate of its own rule; the cell reports the other one', () => {
        const p = packS9(rules, S20_FEATURES), world = p.input.rooms.get(rules.carrier);
        const o = sidedOpeners(world).find((x) => x.event === side.name);
        expect(o.rule).toEqual(side.rule);
        expect(p.manifest.gates.some((g) => JSON.stringify(g.rule) === JSON.stringify(side.rule))).toBe(true);
    });

    it('any other stack, and a rule of its own on a lone event, is refused by name', () => {
        const refused = (mutate) => {
            const r = structuredClone(rules), p = payloadOf(r), e = stackOf(r);
            mutate(p, e, p.obstacles.find((x) => x.id === e.id));
            return [...new Set(worldFeatures(r.preset_sidecars['1']).map((f) => f.feature))].filter((f) => !S20_FEATURES.includes(f)).sort();
        };
        const STACK = ['obstacle:event_rule', 'obstacle:events_stacked'];
        const probe = (e) => e.events.find((v) => v.probe), other = (e) => e.events.find((v) => !v.probe);
        expect(refused(() => {})).toEqual([]);
        expect(refused((p, e) => { e.events.push({ name: 'third' }); })).toEqual(STACK);
        expect(refused((p, e) => { delete probe(e).probe; })).toEqual(STACK);
        expect(refused((p, e) => { other(e).probe = 'N'; })).toEqual(STACK);
        expect(refused((p, e) => { delete probe(e).rule; })).toEqual(STACK);
        // the cell can be walked onto without the key-side lock's rule or event
        expect(refused((p, e) => { e.clear_rule = other(e).rule; })).toEqual(STACK);
        expect(refused((p, e) => { e.clear_rule = { rule: 'Or', children: [e.clear_rule, other(e).rule] }; })).toEqual(STACK);
        // the far side does not ask for its event
        expect(refused((p, e, o) => { p.entry_gates = p.entry_gates.filter((g) => !(g.x === o.x && g.y === o.y)); })).toEqual(STACK);
        // another way in: a wall beside it gone
        expect(refused((p, e, o) => { p.tiles[o.y * p.width + o.x + 1] = 0; })).toEqual(STACK);
        // one event alone with a rule
        expect(refused((p, e) => { e.events = [other(e)]; })).toEqual(['obstacle:event_rule']);
    });
});
