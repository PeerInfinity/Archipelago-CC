/**
 * lab-hand-rule-landing (⚖ the maintainer 2026-12-22, 70d9b1cb "A: repair both") — **THE HAND-RULE CHECK STARTS WHERE THE
 * FINISHED WORLD PUTS THE PLAYER, AND A SAVED FULL CHECK COUNTS ONLY FOR THE LINKS IT WAS MADE WITH.**
 *
 * Two ways the check said "verified" of a looser rule: (1) it started on the landing tile a copy of a Seedling room still
 * carries (`arrivalTile`), while the finished file lands the player on the linked exit's own tile; (2) a saved result was
 * keyed on the room alone, so it was still trusted after a link let the player in from another side.
 *
 * Every set is made with the lab's own operations. The MUTANTS are real source mutations (a mutated copy in a temp dir).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { mazeSpawn } from './mazeArrival.js';
import * as EXPORT from './mazeAtlasDerivation.js';
import { hazardReachCells } from './mazeHazardRule.js';
import * as CHECK from './mazeHandRule.js';
import './mazeRoomLibrary.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'hand-rule-landing-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

let copies = 0;
/** A copy of `file` with `edits` made (each target must occur once), its imports pointed at the real files or `redirect`. */
async function mutantOf(file, edits, redirect = {}) {
    let src = readFileSync(join(HERE, file), 'utf8');
    for (const [from, to] of edits) {
        expect(src.split(from).length - 1, `mutant of ${file}: "${from.slice(0, 60)}" must occur once`).toBe(1);
        src = src.replace(from, () => to);
    }
    src = src.replace(/from '(\.\.?\/[^']+)'/g, (m, spec) => `from '${redirect[spec] ?? pathToFileURL(join(HERE, spec)).href}'`);
    const out = join(TMP, `${file.replace(/\.js$/, '')}.${++copies}.mjs`);
    writeFileSync(out, src);
    return { url: pathToFileURL(out).href, mod: await import(pathToFileURL(out).href) };
}
/** The export over a mutated check. */
const overCheck = async (edits) => {
    const check = await mutantOf('mazeHandRule.js', edits);
    return { check: check.mod, exp: (await mutantOf('mazeAtlasDerivation.js', [], { './mazeHandRule.js': check.url })).mod };
};
/** ⛔ The export before this slice: the check starts on the landing tile the source exit names. */
const fromLandingTile = async () => (await mutantOf('mazeAtlasDerivation.js', [['handRuleStartsOf(world, origins)', `handRuleStartsOf(world, origins.map((o) => {
    const link = overlay.links.find((l) => l.to[0] === index && l.to[1] === o.exitId);
    const tile = link && entries[link.from[0]].payload.exits.find((e) => e.exit_id === link.from[1]).arrivalTile;
    return tile ? { ...tile, exitId: o.exitId } : o;
}))`]])).mod;

const row = (s) => [...s].map((c) => (c === '#' ? 1 : 0));
const twoKeys = { rule: 'Has', args: { item_name: 'Key', count: 2 } };
/** A corridor; its exit "out" may name a landing tile, as a copy of a Seedling room's does. */
const corridor = (arrivalTile = null) => ({ width: 3, height: 3, tiles: row('###...###'), entrance: { x: 0, y: 1 },
    exits: [{ exit_id: 'out', x: 2, y: 1, side: 'E', ...(arrivalTile ? { arrivalTile } : {}) }], obstacles: [], items: [], obstacleLib: {} });
/**
 * `A . g . . . B`: `g` asks 2 Keys of a player going `dir`, and nothing the other way. The button makes the room priced, so the
 * counted lock needs its hand rule: `rule`.
 */
const locked = ({ gate = 2, dir = 'E', entrance = 4, rule = { rule: 'True_' } } = {}) => ({
    width: 7, height: 3, tiles: row('#######.......#######'), entrance: { x: entrance, y: 1 },
    exits: [{ exit_id: 'A', x: 0, y: 1, side: 'W' }, { exit_id: 'B', x: 6, y: 1, side: 'E' }], obstacles: [], items: [],
    obstacleLib: { gate_k: { id: 'gate_k', name: 'gate_k', color: '#888888', clear_set_type: 'rule', clear_rule: twoKeys } },
    buttons: [{ x: 5, y: 1, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw' } }, entry_gates: [{ x: gate, y: 1, dir, gate: 'gate_k' }],
    hand_rules: [{ id: 'gate_rule', at: { x: gate, y: 1 }, opens_from: null, covers: [{ lib: 'obstacleLib', id: 'gate_k' }], rule }],
});

const DEMO = JSON.parse(readFileSync(join(HERE, '../../region-libraries/demo-maze-pack.json'), 'utf8'));
/** A set session holding `payloads`, linked by `links`, all through the lab's operations. */
function setWith(payloads, links = []) {
    const set = createSetSession(createMazeSetAdapter({ rulesSchema: loadRulesSchema() }), setRecord(structuredClone(DEMO)));
    const go = (op) => {
        const r = set.apply(op);
        expect(r.ok, r.description).toBe(true);
        return set.record();
    };
    for (const payload of payloads) go({ op: 'add-room', payload });
    for (let i = DEMO.entries.length; i-- > 0;) go({ op: 'remove-room', room: i });
    for (const link of links) go({ op: 'connect', one_way: false, ...link });
    return { go, record: () => set.record() };
}
const TO_A = { from: [0, 'out'], to: [1, 'A'] };
const answer = (record, exp = EXPORT, options = {}) => {
    const { derivation, atlas } = exp.deriveExportAtlasOf(record, {}, options);
    expect(derivation.refused).toBeNull();
    const [{ verdict, reason, source }] = derivation.handRules;
    return { said: `${verdict}${reason ? ` ${reason}` : ''}`, source, atlas, result: derivation.handResults[atlas.regions[1].region_id] };
};
const said = (record, exp) => { const a = answer(record, exp); return `${a.said}, ${a.source}`; };
/** The lab's Full check of room 1: checked with saved results ignored, and saved in the room. */
const fullCheck = ({ go, record }, exp = EXPORT, check = CHECK) => {
    const { result } = answer(record(), exp, { ignoreStamps: true });
    go({ op: 'replace-room', room: 1, payload: check.stampHandRules(record().library.entries[1].payload, result) });
    return result;
};
const finished = (record, exp = EXPORT) => exp.rulesJsonOf({ record: () => record }, {}, { compileRegionAtlas }).rules;

const SETS = Object.freeze({
    'a wrong "verified": the named tile is behind the lock': { tile: { x: 3, y: 1 }, room: locked(), now: 'looser reach', before: 'verified' },
    'a wrong "looser": the named tile is in front of the lock': { tile: { x: 5, y: 1 }, room: locked({ gate: 3, dir: 'W', entrance: 1 }), now: 'verified', before: 'looser reach' },
    'the named tile is a wall': { tile: { x: 3, y: 0 }, room: locked({ rule: twoKeys }), now: 'verified', before: 'unverified arrival' },
});

describe('⛓⛓ the check starts on the linked exit\'s tile, whatever landing tile its neighbour names', () => {
    it.each(Object.entries(SETS))('%s', async (_, { tile, room, now, before }) => {
        const { record } = setWith([corridor(tile), room], [TO_A]);
        expect(answer(record()).said).toBe(now);
        // the same set without the landing tile: the same answer, so the tile says nothing any more
        expect(answer(setWith([corridor(), room], [TO_A]).record()).said).toBe(now);
        // ⛔ MUTANT
        expect(answer(record(), await fromLandingTile()).said).toBe(before);
    });
    it('the engine\'s own search: without keys, the room entered at A does not reach B, the exit its rule calls open', () => {
        const world = deserializeMazeWorld(locked());
        expect(hazardReachCells(world, { x: 0, y: 1 }, new Map(), []).cells.has('6,1')).toBe(false);
        expect(hazardReachCells(world, { x: 0, y: 1 }, new Map([['Key', 2]]), []).cells.has('6,1')).toBe(true);
    });
    it('⛓ the finished file\'s own landings are the check\'s starts (the player\'s warehouse, `arrivedFromFor`, `mazeSpawn`)', async () => {
        const checkedFrom = (record, exp) => answer(record, exp).result.starts;
        const landingsIn = (record) => {
            const rooms = buildWarehouse(finished(record), '1', substrateRegistry);
            const into = answer(record).atlas.regions[1].region_id;
            const out = new Set();
            for (const [sourceRegion, { world }] of rooms.regions) {
                for (const { exitName, targetRegion } of world.exits.values()) {
                    if (targetRegion !== into) continue;
                    const to = rooms.get(into).world;
                    const { x, y } = mazeSpawn(to, arrivedFromFor(rooms, { sourceRegion, targetRegion, exitName }), into).spawnAt ?? to.entrance;
                    out.add(`${x},${y}`);
                }
            }
            return [...out].sort();
        };
        const old = await fromLandingTile();
        for (const { tile, room } of Object.values(SETS)) {
            for (const links of [[TO_A], [TO_A, { from: [2, 'out'], to: [1, 'B'] }], [{ ...TO_A, one_way: true }]]) {
                const record = setWith([corridor(tile), room, corridor()], links).record();
                const landed = landingsIn(record);
                expect(landed).toEqual(links.map((l) => (l.to[1] === 'A' ? '0,1' : '6,1')).sort());
                expect(checkedFrom(record)).toEqual([`${room.entrance.x},1`, ...landed].sort());
                expect(checkedFrom(record, old)).not.toEqual([`${room.entrance.x},1`, ...landed].sort()); // ⛔ MUTANT
            }
        }
    });
    it('the exported rules are byte-equal to those from before: only what is said of the hand rule moves', async () => {
        const old = await fromLandingTile();
        for (const { tile, room, now, before } of Object.values(SETS)) {
            const record = setWith([corridor(tile), room], [TO_A]).record();
            const [a, b] = [finished(record), finished(record, old)];
            const verdictOf = (rules) => { const [h] = rules.provenance['1'].hand_rules; return `${h.verdict}${h.reason ? ` ${h.reason}` : ''}`; };
            expect([verdictOf(a), verdictOf(b)]).toEqual([now, before]);
            for (const rules of [a, b]) delete rules.provenance;
            expect(JSON.stringify(a)).toBe(JSON.stringify(b));
        }
    });
});

describe('⛓⛓ a saved Full check counts for the starts it was checked from', () => {
    const rooms = () => [corridor(), locked(), corridor()];
    /** Every step of the table, with one export and check. */
    const table = (exp = EXPORT, check = CHECK) => {
        const set = setWith(rooms());
        const out = {};
        const say = (step) => { out[step] = said(set.record(), exp); };
        expect(fullCheck(set, exp, check).starts).toEqual(['4,1']);
        say('unlinked');
        set.go({ op: 'connect', one_way: false, ...TO_A });
        say('linked at A');
        set.go({ op: 'disconnect', room: 1, exit_id: 'A' });
        say('the link taken away');
        set.go({ op: 'connect', one_way: false, ...TO_A });
        fullCheck(set, exp, check);
        say('linked, Full check again');
        set.go({ op: 'connect', from: [1, 'B'], to: [2, 'out'], one_way: true });
        say('a one-way link out of B');
        set.go({ op: 'disconnect', room: 1, exit_id: 'B' });
        set.go({ op: 'connect', from: [1, 'B'], to: [2, 'out'], one_way: false });
        say('a two-way link at B instead');
        return out;
    };
    const TABLE = Object.freeze({
        unlinked: 'verified, stamp',
        'linked at A': 'looser reach, export',
        'the link taken away': 'verified, stamp',
        'linked, Full check again': 'looser reach, stamp',
        'a one-way link out of B': 'looser reach, stamp',
        'a two-way link at B instead': 'looser reach, export',
    });
    it('link, unlink, check again: one row per step', () => {
        expect(table()).toEqual(TABLE);
    });
    it('⛔ MUTANT: trusted by the room alone, the saved "verified" survives the link', async () => {
        const { check, exp } = await overCheck([['stableStringify(s.starts ?? null) === now', 'true']]);
        expect(table(exp, check)).toEqual({ ...TABLE, 'linked at A': 'verified, stamp', 'a two-way link at B instead': 'looser reach, stamp' });
    });
    it('⛔ MUTANT: a result saved without its starts is never trusted, so nothing is good again', async () => {
        const { mod } = await mutantOf('mazeAtlasDerivation.js', [['keptResultOf({ ...result, starts: startsNow })', 'keptResultOf({ ...result, starts: [] })']]);
        const set = setWith(rooms());
        fullCheck(set, mod);
        expect(said(set.record(), mod)).toBe('verified, export');
    });
    it('⛔ MUTANT: a one-way link OUT counted as a way in makes the saved result stale', async () => {
        const { mod } = await mutantOf('mazeAtlasDerivation.js', [['const ends = link.one_way === true ? [link.to] : [link.from, link.to];', 'const ends = [link.from, link.to];']]);
        expect(table(mod)['a one-way link out of B']).toBe('looser reach, export');
    });
    it('the order the links were made in does not matter', async () => {
        const [a, b] = [TO_A, { from: [1, 'B'], to: [2, 'out'] }];
        const saved = (exp, check) => {
            const set = setWith(rooms(), [a, b]);
            fullCheck(set, exp, check);
            const other = setWith(rooms(), [b, a]);
            other.go({ op: 'replace-room', room: 1, payload: set.record().library.entries[1].payload });
            return said(other.record(), exp);
        };
        expect(saved(EXPORT, CHECK)).toBe('looser reach, stamp');
        const { check, exp } = await overCheck([['cellKey(s.x, s.y)).sort()', 'cellKey(s.x, s.y))']]); // ⛔ MUTANT
        expect(saved(exp, check)).toBe('looser reach, export');
    });
    it('⛓ no migration: a result of the version before, or one without its starts, is checked again', async () => {
        const holding = (change) => {
            const set = setWith(rooms());
            fullCheck(set);
            const payload = structuredClone(set.record().library.entries[1].payload);
            change(payload.hand_rules[0].checked);
            set.go({ op: 'replace-room', room: 1, payload });
            return set.record();
        };
        const older = holding((c) => { c.key = c.key.replace(/^v\d+:/, `v${CHECK.HAND_RULE_VERIFIER_VERSION - 1}:`); });
        const bare = holding((c) => { delete c.starts; });
        expect([said(holding(() => {})), said(older), said(bare)]).toEqual(['verified, stamp', 'verified, export', 'verified, export']);
        const anyKey = await overCheck([['isPlainObject(s) && s.key === key && ', 'isPlainObject(s) && ']]); // ⛔ MUTANT
        expect(said(older, anyKey.exp)).toBe('verified, stamp');
        const noStarts = await overCheck([['s.starts ?? null', 's.starts ?? startsNow']]); // ⛔ MUTANT
        expect(said(bare, noStarts.exp)).toBe('verified, stamp');
    });
});
