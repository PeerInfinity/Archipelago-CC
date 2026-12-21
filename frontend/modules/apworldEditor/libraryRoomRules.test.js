/**
 * apworldEditor/roomRules — **A LIBRARY ROOM BRINGS ITS OWN RULES** (library-room-rules1; ⚖ the maintainer 2026-12-20,
 * fe3c76fb-6f54-4449-a09c-3c240f2c03ff), asked of the edits themselves on committed worlds.
 *
 * What a room needs is worked out here by another road than the edit's: for the maze the room save's own derivation, for
 * a level whose file states its needs that file, at the portal the placed copy really uses.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { applyEditOp } from '../mazeRoom/mazeRoomEditor.js';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { serializeMazeWorld } from '../mazeRoom/mazeSerializer.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { compileAccessRule } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { regenerationProvenance } from './regionGenerationFlow.js';
import { regenerateRegionEntry } from './regionRegenerate.js';
import { deriveRegionRules } from './regionRoundTrip.js';
import { roomRulesClause, sameRule } from './roomRules.js';
import { applyRulesDocOp } from './rulesDocOps.js';
import { rulesEditAdapter } from './rulesEditAdapter.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, 'frontend', rel), 'utf8'));
const FOUR = readJson('presets/multiworld/AP_05594871498841892311/AP_05594871498841892311_rules.json');
const CLOUDBERRY = readJson('presets/cloudberry_sphere_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json');
const packOf = (substrate) => readJson(`region-libraries/demo-${substrate}-pack.json`);
const bytes = (o) => JSON.stringify(o);
const LOCK = 'The World\'s Own Key';
const has = (item) => ({ rule: 'Has', args: { item_name: item } });
const OPEN = { rule: 'True_' };

/** `doc` with a lock of the world's own on every exit and check of the region: what no room can know of. */
function locked(doc, p, region) {
    const out = structuredClone(doc);
    for (const e of [...out.regions[p][region].exits, ...out.regions[p][region].locations]) e.access_rule = has(LOCK);
    return out;
}
const sourceOf = (pack, entry) => ({ kind: 'library', library_id: pack.library_id, entry_id: entry.entry_id, entry });
const placeOp = (p, region, pack, entry) => ({
    op: 'regenerate-region-sidecar', player: p, region, substrate: entry.substrate, source: sourceOf(pack, entry) });
/** The edit the page records: what the worker built, with its rules. */
function landOp(doc, op) {
    const res = regenerateRegionEntry({ doc, ...op });
    expect(res.ok, res.threw).toBe(true);
    return { op: 'set-region-sidecar', player: op.player, region: op.region, entry: res.entry, rules: res.rules,
        provenance: regenerationProvenance(op, res) };
}
const rulesOf = (region) => Object.fromEntries([...region.exits, ...region.locations].map((e) => [e.name, e.access_rule]));
const regionsOfSubstrate = (doc, substrate) => Object.entries(doc.preset_sidecars).flatMap(([p, slot]) => Object.entries(slot)
    .filter(([, e]) => e.substrate === substrate).map(([region]) => ({ p, region })));

/** Each demo room, and the same room with a red door on a floor tile next to its first way out: one that needs something. */
function mazeRooms() {
    const pack = packOf('maze');
    return pack.entries.flatMap((entry) => {
        const at = entry.payload.exits[0];
        const doored = [[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([dx, dy]) => {
            const world = deserializeMazeWorld(entry.payload);
            if (!applyEditOp(world, { op: 'setObstacle', id: 'door_red', x: at.x + dx, y: at.y + dy }).ok) return [];
            const { obstacles, obstacleLib } = serializeMazeWorld(world);
            return [{ pack, entry: { ...entry, entry_id: `${entry.entry_id}_door`, payload: { ...entry.payload, obstacles, obstacleLib } } }];
        });
        return [{ pack, entry }, ...doored];
    });
}

describe('a maze room', () => {
    it('gives the rules a save of that room would give, at every exit and check, and none of the old ones', async () => {
        let compared = 0;
        const asks = new Set();
        for (const { p, region } of regionsOfSubstrate(FOUR, 'maze')) {
            const doc = locked(FOUR, p, region);
            for (const { pack, entry } of mazeRooms()) {
                const res = applyRulesDocOp(doc, placeOp(p, region, pack, entry));
                if (!res.ok) continue;
                // eslint-disable-next-line no-await-in-loop
                const save = await deriveRegionRules(res.doc, p, region);
                expect(save.ok, save.why).toBe(true);
                const after = res.doc.regions[p][region];
                expect(bytes(after)).not.toContain(LOCK);
                for (const [list, derived] of [[after.exits, save.exits], [after.locations, save.locations]]) {
                    for (const e of list) {
                        expect(sameRule(derived.get(e.name), e.access_rule), `${region} <- ${entry.entry_id}: ${e.name}`).toBe(true);
                        asks.add(bytes(e.access_rule));
                        compared += 1;
                    }
                }
            }
        }
        expect(compared).toBeGreaterThan(20);
        expect([...asks].some((r) => r !== bytes(OPEN)), 'premise: some room needs something').toBe(true);
        expect(asks).toContain(bytes(OPEN));
    });
});

describe('a level whose file says what it needs', () => {
    const lib = (entry) => ({ ...DEFAULT_OBSTACLES, ...entry.carried_rules.obstacleDefs });

    it('bounce: each exit asks what the file says of the portal it uses, each check what its place asks', () => {
        const pack = packOf('bounce');
        const asks = new Set();
        let moved = 0;
        for (const { p, region } of regionsOfSubstrate(FOUR, 'bounce')) {
            const doc = locked(FOUR, p, region);
            for (const entry of pack.entries) {
                const res = applyRulesDocOp(doc, placeOp(p, region, pack, entry));
                if (!res.ok) continue;
                const { playable_payload: payload } = res.doc.preset_sidecars[p][region];
                const captured = Object.fromEntries(Object.entries(entry.payload.sidePortals).map(([side, id]) => [id, side]));
                const after = res.doc.regions[p][region];
                for (const x of payload.exits) {
                    const was = captured[payload.params.sidePortals[x.side]];
                    if (was !== x.side) moved += 1;
                    const e = after.exits.find((y) => y.name === x.exit_id || y.name === `${region}__${x.exit_id}`);
                    expect(e.access_rule).toEqual(compileAccessRule(entry.carried_rules.exitPaths[was], lib(entry)));
                    asks.add(bytes(e.access_rule));
                }
                after.locations.forEach((l, k) => expect(l.access_rule)
                    .toEqual(compileAccessRule(entry.carried_rules.locations[k].paths, lib(entry))));
            }
        }
        expect(asks.size, 'premise: the exits do not all ask the same').toBeGreaterThan(1);
        expect(moved, 'premise: some portal stands on another side than in the file').toBeGreaterThan(0);
    });

    it('cloudberry: the way back is free, every other exit asks what the end of the level asks', () => {
        const pack = packOf('cloudberry');
        const seen = { back: 0, on: 0 };
        for (const { p, region } of regionsOfSubstrate(CLOUDBERRY, 'cloudberry')) {
            const doc = locked(CLOUDBERRY, p, region);
            for (const entry of pack.entries) {
                const res = applyRulesDocOp(doc, placeOp(p, region, pack, entry));
                if (!res.ok) continue;
                const { playable_payload: payload } = res.doc.preset_sidecars[p][region];
                for (const x of payload.exits) {
                    const back = x.side === payload.params.backExitSide;
                    const e = res.doc.regions[p][region].exits.find((y) => y.name === x.exit_id || y.name === `${region}__${x.exit_id}`);
                    expect(e.access_rule).toEqual(back ? OPEN
                        : compileAccessRule(Object.values(entry.carried_rules.exitPaths)[0], lib(entry)));
                    if (!back) expect(e.access_rule, 'premise: the end door asks for something').not.toEqual(OPEN);
                    seen[back ? 'back' : 'on'] += 1;
                }
            }
        }
        expect(seen.back).toBeGreaterThan(0);
        expect(seen.on).toBeGreaterThan(0);
    });

    it.each([
        ['bounce', FOUR, 'exit', (c) => { delete c.exitPaths; }],
        ['bounce', FOUR, 'check', (c) => { for (const l of c.locations) delete l.paths; }],
    ])('%s, a file that leaves a need unsaid (%#) is refused, and nothing changes', (substrate, doc, what, cut) => {
        const pack = packOf(substrate);
        const { p, region } = regionsOfSubstrate(doc, substrate).find((r) => doc.regions[r.p][r.region].locations.length > 0);
        const entry = structuredClone(pack.entries.find((e) => applyRulesDocOp(doc, placeOp(p, region, pack, e)).ok));
        cut(entry.carried_rules);
        const before = bytes(doc);
        const res = applyRulesDocOp(doc, placeOp(p, region, pack, entry));
        expect(res.ok).toBe(false);
        expect(res.error).toBe(`apworld: library entry "${entry.name}" does not say what every ${what} needs, so region "${region}" `
            + 'can\'t take its rules from it. Pick another entry, or Generate.');
        expect(bytes(doc)).toBe(before);
    });
});

describe('one edit', () => {
    // a region with more than one rule to change, a check's among them
    const { p, region } = regionsOfSubstrate(FOUR, 'maze')
        .find((r) => FOUR.regions[r.p][r.region].exits.length > 1 && FOUR.regions[r.p][r.region].locations.length > 0);
    const DOC = locked(FOUR, p, region);
    const [{ pack, entry }] = mazeRooms();
    const op = placeOp(p, region, pack, entry);

    it('one Undo takes back the room and its rules, Redo brings both, and the record replays to the same world', () => {
        const session = createEditSession(rulesEditAdapter, DOC);
        const landed = session.apply(landOp(DOC, op));
        expect(landed.ok, landed.description).toBe(true);
        const after = bytes(session.record());
        expect(session.ops()).toHaveLength(1);
        session.undo();
        expect(bytes(session.record())).toBe(bytes(DOC));
        session.redo();
        expect(bytes(session.record())).toBe(after);
        const again = session.ops().reduce((doc, one) => applyRulesDocOp(doc, one).doc, DOC);
        expect(bytes(again)).toBe(after);
        // and the edit that builds the room itself writes the same
        expect(bytes(applyRulesDocOp(DOC, op).doc)).toBe(after);
    });

    it('moves the room and the rules of its region, and nothing else', () => {
        const after = applyRulesDocOp(DOC, landOp(DOC, op)).doc;
        const back = structuredClone(after);
        back.preset_sidecars[p][region] = DOC.preset_sidecars[p][region];
        for (const e of [...back.regions[p][region].exits, ...back.regions[p][region].locations]) e.access_rule = has(LOCK);
        expect(bytes(back)).toBe(bytes(DOC));
    });

    it('says every rule that changed, by name and uncut; a second Generate with the same room changes none', () => {
        const { exits, locations } = DOC.regions[p][region];
        const names = [...exits.map((e) => `exit "${e.name}"`), ...locations.map((l) => `check "${l.name}"`)];
        const n = names.length;
        const clause = `${n} access rules now come from the room (${names.join(', ')}); location names unchanged`;
        const landing = landOp(DOC, op);
        const page = applyRulesDocOp(DOC, landing);
        expect(page.description).toContain(` — ${clause} — regenerated as \`maze\``);
        expect(page.description).not.toContain('NOT re-derived');
        const pure = applyRulesDocOp(DOC, op);
        expect(pure.description).toContain(` — ${clause}`);
        expect(applyRulesDocOp(page.doc, op).description)
            .toContain(' — the room gives the same access rules; location names unchanged');
    });

    it('the words for one rule, and for more than any other list on the page names', () => {
        const some = (n) => Array.from({ length: n }, (_, i) => ({ kind: i < 3 ? 'exit' : 'check', name: `n${i}` }));
        expect(roomRulesClause(some(1))).toBe('1 access rule now comes from the room (exit "n0"); location names unchanged');
        const long = roomRulesClause(some(70));
        for (const { kind, name } of some(70)) expect(long).toContain(`${kind} "${name}"`);
    });

    it('a rule that asks for the same keeps the world\'s own spelling', () => {
        const after = applyRulesDocOp(DOC, op).doc;
        const spelled = structuredClone(after);
        for (const e of spelled.regions[p][region].exits) if (sameRule(e.access_rule, OPEN)) e.access_rule = { rule: 'And', children: [] };
        expect(rulesOf(applyRulesDocOp(spelled, op).doc.regions[p][region])).toEqual(rulesOf(spelled.regions[p][region]));
    });

    it('rules that do not name the region\'s exits and checks once each are refused, and nothing changes', () => {
        const good = landOp(DOC, op);
        const [exit] = DOC.regions[p][region].exits;
        const refused = (change) => {
            const bad = structuredClone(good);
            change(bad.rules);
            const res = applyRulesDocOp(DOC, bad);
            expect(res.ok).toBe(false);
            return res.error;
        };
        expect(refused((r) => { delete r.exits[exit.name]; })).toContain(`no rule for exit "${exit.name}"`);
        expect(refused((r) => { r.locations.Nowhere = OPEN; })).toContain('a rule for location "Nowhere", which the region does not have');
        expect(refused((r) => { r.exits[exit.name] = null; })).toContain(`exit "${exit.name}" has no Rule Builder rule`);
        expect(refused((r) => { delete r.locations; })).toContain('`rules` is {exits');
    });

    it('a Generate without a library room still leaves every rule alone', () => {
        const res = applyRulesDocOp(DOC, { op: 'regenerate-region-sidecar', player: p, region, substrate: 'maze', seed: 1 });
        expect(res.ok, res.error).toBe(true);
        expect(bytes(res.doc.regions)).toBe(bytes(DOC.regions));
        expect(res.description).toContain('access rules and location names unchanged');
    });
});
