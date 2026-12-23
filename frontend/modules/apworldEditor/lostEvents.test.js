/**
 * apworldEditor/lostEvents — the warnings for a replaced room that took an event with it (LOST-EVENT-WARNING-1), or that
 * was also the room of other regions (LOST-ROOM-WARNING-1).
 *
 * ⛓ What a replacement SHOULD lose is worked out here from the raw JSON of rooms and rules (`roomGives`, `asksFor`,
 * `expectedRoomless`),
 * never through the module under test or the registry's readers. Every population is derived from the committed files.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { createEditSession } from '../procgenCore/editCore.js';
import { SERVED_LIBRARY_DIR, SERVED_LIBRARY_INDEX } from '../procgenPipeline/regionLibraryLoader.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { autoCollectsEvent } from '../stateManager/core/eventKinds.js';
import { StateManager } from '../stateManager/stateManager.js';
import { derivedRoomCopyOf } from '../mazeRoom/mazeDerivedCopy.js';
import { deserializeMazeWorld, detectStepEvents, isFloor } from '../mazeRoom/mazeRoomEngine.js';
import ApworldEditorUI from './apworldEditorUI.js';
import {
    LOST_EVENTS_LISTED, LOST_EVENT_RULES_LISTED, describeLostEvents, describeLostRoom, lostEvents, lostRooms,
} from './lostEvents.js';
import { applyRulesDocOp } from './rulesDocOps.js';
import { rulesEditAdapter } from './rulesEditAdapter.js';
import { SIDECAR_ISSUE_KINDS, sidecarIssues } from './sidecarIssues.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const MAZE = readJson(join(ROOT, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json'));
const P = '1';
const ROOMS = MAZE.preset_sidecars[P];
const SERVED = join(ROOT, 'frontend', SERVED_LIBRARY_DIR);
const READY_MADE = readJson(join(SERVED, SERVED_LIBRARY_INDEX)).libraries
    .filter((row) => row.substrates.includes('maze'))
    .map((row) => readJson(join(SERVED, row.file)))
    .flatMap((pack) => pack.entries.filter((e) => e.substrate === 'maze').map((entry) => ({ pack, entry })));

/** A Generate with a ready-made room: the room, and the rules it brings to its region. */
const generateWith = ({ pack, entry }, region, doc = MAZE) => applyRulesDocOp(doc, {
    op: 'regenerate-region-sidecar', player: P, region, substrate: 'maze',
    source: { kind: 'library', library_id: pack.library_id, entry_id: entry.entry_id, entry },
});
/** The same room, put in as a room alone: every rule of the world stays. */
const replaceWith = (made, region, doc = MAZE) => {
    const res = generateWith(made, region, doc);
    return res.ok ? applyRulesDocOp(doc, { op: 'set-region-sidecar', player: P, region, entry: res.doc.preset_sidecars[P][region] }) : res;
};

/* ── the expectation, from the raw JSON ────────────────────────────────── */

const EVENTS = Object.values(MAZE.regions[P]).flatMap((r) => r.locations ?? [])
    .filter((l) => l.event_kind && !autoCollectsEvent(l)).map((l) => l.name);

/** Every event name a room's JSON makes: its pick-ups, what its placed obstacles fire, what its placed buttons latch. */
function roomGives(entry) {
    const room = entry?.playable_payload;
    if (!room) return [];
    const made = JSON.stringify([
        (room.items ?? []).map((i) => i.locationName),
        (room.obstacles ?? []).map((o) => [room.obstacleLib?.[o.id]?.event, room.obstacleLib?.[o.id]?.events]),
        (room.buttons ?? []).map((b) => room.buttonLib?.[b.id]?.latch),
    ]);
    return EVENTS.filter((name) => made.includes(JSON.stringify(name)));
}
const slotGives = (doc) => new Set(Object.values(doc.preset_sidecars[P]).flatMap(roomGives));

/** Everything in the slot whose rule holds the name, however deep: the rule's own text is searched. */
function asksFor(doc, name) {
    const holds = (rule) => !!rule && JSON.stringify(rule).includes(JSON.stringify(name));
    const regions = Object.values(doc.regions[P]);
    return [
        ...regions.flatMap((r) => (r.exits ?? []).filter((e) => holds(e.access_rule)).map((e) => `exit ${e.name}`)),
        ...regions.flatMap((r) => (r.locations ?? []).filter((l) => holds(l.access_rule) || holds(l.item_rule))
            .map((l) => `location ${l.name}`)),
        ...(holds(doc.game_info?.[P]?.completion_condition) ? ['goal'] : []),
    ].sort();
}
const MAZE_GIVES = slotGives(MAZE);
function expectedLoss(after) {
    const now = slotGives(after);
    return Object.fromEntries([...MAZE_GIVES].filter((n) => !now.has(n)).sort()
        .map((n) => [n, asksFor(after, n)]).filter(([, asks]) => asks.length > 0));
}
const found = (lost) => Object.fromEntries(lost
    .map((l) => [l.event, l.rules.map((r) => (r.kind === 'goal' ? 'goal' : `${r.kind} ${r.name}`)).sort()])
    .sort(([a], [b]) => (a < b ? -1 : 1)));

const EVENT_ROOMS = Object.keys(ROOMS).filter((r) => roomGives(ROOMS[r]).length > 0);

describe('a ready-made room over every room that gives an event', () => {
    const placed = [];
    for (const region of EVENT_ROOMS) {
        for (const made of READY_MADE) {
            const res = replaceWith(made, region);
            if (res.ok) placed.push({ region, made, after: res.doc, lost: lostEvents(MAZE, res.doc, P) });
        }
    }

    it('says exactly what the raw rooms and rules say was lost', () => {
        expect(placed.length).toBeGreaterThan(0);
        for (const { region, made, after, lost } of placed) {
            expect(found(lost), `${region} <- ${made.entry.entry_id}`).toEqual(expectedLoss(after));
            for (const l of lost) expect(l.regions).toEqual([region]);
        }
        // both answers occur, and every ready-made room loses something somewhere
        expect(placed.some((x) => x.lost.length === 0)).toBe(true);
        expect(new Set(placed.filter((x) => x.lost.length > 0).map((x) => x.made.entry.entry_id)))
            .toEqual(new Set(READY_MADE.map((m) => m.entry.entry_id)));
    });

    // ⛓ rules-near-side-fixes: L101's pole event is asked by no rule now (its two stairs are free), so L112's rock lock,
    //   one event asked from another region (L113, by two exits), stands where L101 stood.
    it('warns at L19 and at L112 for every ready-made room', () => {
        for (const region of ['level_19__r1c1', 'level_112__r0c7']) {
            const here = placed.filter((x) => x.region === region);
            expect(here.map((x) => x.made.entry.entry_id)).toEqual(READY_MADE.map((m) => m.entry.entry_id));
            expect(new Set(here.map((x) => describeLostEvents(x.lost))).size).toBe(1);
            expect(here[0].lost).toHaveLength(1);
        }
    });

    it('says nothing over a room that gives no event', () => {
        const plain = Object.keys(ROOMS).filter((r) => ROOMS[r].playable_payload && !EVENT_ROOMS.includes(r));
        const tried = plain.map((r) => replaceWith(READY_MADE[0], r)).filter((res) => res.ok);
        expect(tried.length).toBeGreaterThan(0);
        for (const res of tried) expect(lostEvents(MAZE, res.doc, P)).toEqual([]);
    });
});

describe('a room\'s own copy, placed over that room', () => {
    it('is refused at L19: it would lose its one-sided lock', () => {
        const region = 'level_19__r1c1';
        const { entry } = derivedRoomCopyOf(ROOMS[region].playable_payload, { regionId: region });
        const res = replaceWith({ pack: { library_id: 'own-copy' }, entry }, region);
        expect(res.ok).toBe(false);
        expect(res.error).toBe(`"${entry.name ?? entry.entry_id}" can't be used here: it would lose its one-sided locks.`);
    });

    it('gives its events no more: L19 without the closed sides warns, though the copy keeps a private name for its lock', () => {
        const region = 'level_19__r1c1';
        const { entry } = derivedRoomCopyOf(ROOMS[region].playable_payload, { regionId: region });
        delete entry.payload.entry_gates;
        const res = replaceWith({ pack: { library_id: 'own-copy' }, entry }, region);
        expect(res.ok, res.error).toBe(true);
        const [event] = roomGives(ROOMS[region]);
        const privateNames = Object.values(res.doc.preset_sidecars[P][region].playable_payload.obstacleLib)
            .flatMap((def) => def.events ?? []).filter((v) => v.local).map((v) => v.name);
        expect(privateNames, 'premise: the copy holds a private name').not.toEqual([]);
        expect(privateNames).not.toContain(event);
        expect(found(lostEvents(MAZE, res.doc, P))).toEqual({ [event]: asksFor(res.doc, event) });
    });
});

describe('a Generate with a ready-made room, which brings its own rules', () => {
    it('warns only for what the rules of other regions still ask for', () => {
        const answers = { warned: 0, quieter: 0 };
        for (const region of EVENT_ROOMS) {
            const res = generateWith(READY_MADE[0], region);
            if (!res.ok) continue;
            const lost = lostEvents(MAZE, res.doc, P);
            expect(found(lost), region).toEqual(expectedLoss(res.doc));
            if (lost.length > 0) answers.warned += 1;
            else if (lostEvents(MAZE, replaceWith(READY_MADE[0], region).doc, P).length > 0) answers.quieter += 1;
        }
        expect(answers.warned).toBeGreaterThan(0);
        expect(answers.quieter).toBeGreaterThan(0);
    });

    it('L19: silent, for the one rule that asked went with the old room; L112: another region still asks', () => {
        for (const [region, line] of [['level_19__r1c1', false], ['level_112__r0c7', true]]) {
            for (const made of READY_MADE) {
                const res = generateWith(made, region);
                expect(res.ok, res.error).toBe(true);
                const [event] = roomGives(ROOMS[region]);
                expect(slotGives(res.doc).has(event), 'premise: the event is gone').toBe(false);
                expect(asksFor(MAZE, event), 'premise: a rule asked for it').not.toEqual([]);
                expect(lostEvents(MAZE, res.doc, P).some((l) => l.event === event), `${region} <- ${made.entry.entry_id}`).toBe(line);
            }
        }
    });
});

describe('what keeps it quiet', () => {
    const CARRIER = 'level_19__r1c1';
    const AFTER = replaceWith(READY_MADE[0], CARRIER).doc;
    const [LOST] = lostEvents(MAZE, AFTER, P);
    const but = (change) => { const doc = structuredClone(AFTER); change(doc); return lostEvents(MAZE, doc, P); };

    it('premise: L19 loses one event that rules ask for', () => {
        expect(LOST.event).toBe(roomGives(ROOMS[CARRIER])[0]);
    });

    it('a room that gives the event again', () => {
        expect(but((d) => { d.preset_sidecars[P][CARRIER] = { ...structuredClone(ROOMS[CARRIER]), biome: 'another' }; }))
            .toEqual([]);
    });

    it('another region whose room gives it', () => {
        const other = EVENT_ROOMS.find((r) => r !== CARRIER);
        expect(but((d) => {
            d.preset_sidecars[P][other].playable_payload.items.push({ x: 1, y: 1, id: 'event', locationName: LOST.event });
        })).toEqual([]);
    });

    it('no rule asks for it any more', () => {
        expect(but((d) => {
            for (const r of Object.values(d.regions[P])) {
                for (const e of r.exits ?? []) if (JSON.stringify(e.access_rule ?? null).includes(LOST.event)) e.access_rule = null;
            }
        })).toEqual([]);
    });

    it('the player starts with it', () => {
        expect(but((d) => { d.starting_items = { ...d.starting_items, [P]: [LOST.event] }; })).toEqual([]);
    });

    it('nobody can tell: the event\'s own region now has a room that lists no names', () => {
        const home = Object.keys(MAZE.regions[P]).find((r) => MAZE.regions[P][r].locations?.some((l) => l.name === LOST.event));
        expect(but((d) => { d.preset_sidecars[P][home] = { substrate: 'flash_seedling', playable_payload: { level: 19 } }; }))
            .toEqual([]);
        expect(but((d) => { delete d.preset_sidecars[P][home]; })).toEqual([]);
    });

    it('a deleted region is no replaced room; another slot\'s rooms are not read', () => {
        expect(but((d) => { delete d.regions[P][CARRIER]; delete d.preset_sidecars[P][CARRIER]; })).toEqual([]);
        expect(lostEvents(MAZE, AFTER, '2')).toEqual([]);
    });

    it('but a lost event whose location went with the room still warns', () => {
        expect(but((d) => {
            for (const r of Object.values(d.regions[P])) r.locations = (r.locations ?? []).filter((l) => l.name !== LOST.event);
        })).toEqual([LOST]);
    });

    it('a name deep inside a rule counts as asked for', () => {
        const nested = { rule: 'Or', children: [{ rule: 'And', children: [{ rule: 'Has', args: { item_name: LOST.event } }] }] };
        const [l] = but((d) => {
            for (const r of Object.values(d.regions[P])) {
                for (const e of r.exits ?? []) if (JSON.stringify(e.access_rule ?? null).includes(LOST.event)) e.access_rule = null;
            }
            d.regions[P][CARRIER].exits[0].access_rule = nested;
        });
        expect(l.rules).toEqual([{ kind: 'exit', name: MAZE.regions[P][CARRIER].exits[0].name }]);
    });
});

describe('every committed preset, with no room replaced', () => {
    const files = execFileSync('git', ['-C', ROOT, 'ls-files', '--', 'frontend/presets'], { encoding: 'utf8' })
        .split('\n').filter((f) => f.endsWith('_rules.json'));
    const docs = files.map((f) => [f, readJson(join(ROOT, f))])
        .filter(([, doc]) => Object.values(doc.preset_sidecars ?? {}).some((slot) => Object.keys(slot ?? {}).length > 0));

    it('says nothing, and no maze room is said to lack an event it gives', () => {
        expect(docs.length).toBeGreaterThan(0);
        let mazeEvents = 0;
        for (const [file, doc] of docs) {
            for (const [p, slot] of Object.entries(doc.preset_sidecars)) {
                expect(lostEvents(doc, structuredClone(doc), p), `${file} ${p}`).toEqual([]);
                const events = new Set(Object.values(doc.regions[p]).flatMap((r) => r.locations ?? [])
                    .filter((l) => l.event_kind === 'game_state').map((l) => l.name));
                const wrong = sidecarIssues(doc, p).filter((i) => i.kind === SIDECAR_ISSUE_KINDS.LOCATION_NOT_CARRIED
                    && slot[i.region]?.substrate === 'maze' && [...events].some((n) => i.message.includes(n)));
                expect(wrong, `${file} ${p}`).toEqual([]);
                if (Object.values(slot).some((e) => e.substrate === 'maze')) mazeEvents += events.size;
            }
        }
        expect(mazeEvents).toBeGreaterThan(0);
    });

    it('no region is said to have lost its room, untouched or after an edit that replaces none', () => {
        let borrowers = 0;
        for (const [file, doc] of docs) {
            for (const [p, slot] of Object.entries(doc.preset_sidecars)) {
                borrowers += Object.values(slot).filter((e) => e.shared_world && !e.playable_payload).length;
                expect(lostRooms(doc, structuredClone(doc), p), `${file} ${p}`).toEqual([]);
                const edited = structuredClone(doc);
                for (const e of Object.values(edited.preset_sidecars[p])) { e.biome = 'another'; e.substrate = 'another'; }
                expect(lostRooms(doc, edited, p), `${file} ${p}, edited`).toEqual([]);
            }
        }
        expect(borrowers, 'premise: some preset has regions that share a room').toBeGreaterThan(0);
    });
});

/* ── a room several regions share ──────────────────────────────────────── */

/** The regions whose entry has no room and names `key`, from the raw JSON. */
const borrowersOf = (doc, key) => Object.keys(doc.preset_sidecars[P]).filter((r) => {
    const e = doc.preset_sidecars[P][r];
    return e.shared_world === key && !('playable_payload' in e);
});
const worldKeyOf = (entry) => entry?.playable_payload?.shared_world?.key;
const CARRIERS = Object.keys(ROOMS).filter((r) => borrowersOf(MAZE, worldKeyOf(ROOMS[r])).length > 0);
/** What replacing `carrier`'s room with one that names no shared world must report. */
const expectedRoomless = (carrier) => [{ room: carrier, regions: borrowersOf(MAZE, worldKeyOf(ROOMS[carrier])) }];
const opOn = (region, op, doc = MAZE) => applyRulesDocOp(doc, { player: P, region, ...op });

describe('replacing a room that other regions share', () => {
    const PLACED = CARRIERS.map((carrier) => ({ carrier, res: replaceWith(READY_MADE[0], carrier) })).filter((x) => x.res.ok);
    const { carrier: CARRIER, res: { doc: AFTER } } = PLACED[0];
    const [BORROWER] = expectedRoomless(CARRIER)[0].regions;
    const but = (change) => { const doc = structuredClone(AFTER); change(doc); return lostRooms(MAZE, doc, P); };

    it('names every region left without one: a ready-made room over every shared room', () => {
        for (const { carrier, res } of PLACED) {
            expect(worldKeyOf(res.doc.preset_sidecars[P][carrier]), `premise: ${carrier}`).toBeUndefined();
            expect(lostRooms(MAZE, res.doc, P), carrier).toEqual(expectedRoomless(carrier));
        }
    });

    it('so do Generate, a zone, a hand edit that drops the shared world, and a whole-key edit', () => {
        const handEdit = structuredClone(ROOMS[CARRIER]);
        delete handEdit.playable_payload.shared_world;
        const zone = { locations: [], payload: { jtaZone: 0 }, itemClasses: {}, fillerItems: [] };
        const routes = {
            generate: opOn(CARRIER, { op: 'regenerate-region-sidecar', substrate: 'maze', seed: 1 }),
            zone: opOn(CARRIER, { op: 'replace-region-content', source: { kind: 'zone', substrate: 'jta', zoneIdx: 0, zone } }),
            handEdit: opOn(CARRIER, { op: 'set-region-sidecar', entry: handEdit }),
            wholeKey: opOn(CARRIER, { op: 'set-key', key: 'preset_sidecars', value: AFTER.preset_sidecars }),
        };
        for (const [route, res] of Object.entries(routes)) {
            expect(res.ok, `${route}: ${res.error}`).toBe(true);
            expect(lostRooms(MAZE, res.doc, P), route).toEqual(expectedRoomless(CARRIER));
        }
    });

    it('a region that gets its own room in the same edit is not named', () => {
        const rest = expectedRoomless(CARRIER)[0].regions.filter((r) => r !== BORROWER);
        expect(but((d) => { d.preset_sidecars[P][BORROWER] = structuredClone(AFTER.preset_sidecars[P][CARRIER]); }))
            .toEqual(rest.length > 0 ? [{ room: CARRIER, regions: rest }] : []);
    });

    it('nor one that moves to another level\'s room, nor a deleted one', () => {
        const other = CARRIERS.find((r) => r !== CARRIER);
        const moved = but((d) => { d.preset_sidecars[P][BORROWER] = { substrate: 'maze', shared_world: worldKeyOf(ROOMS[other]) }; });
        expect(moved.flatMap((l) => l.regions)).not.toContain(BORROWER);
        const deleted = but((d) => { delete d.regions[P][BORROWER]; delete d.preset_sidecars[P][BORROWER]; });
        expect(deleted.flatMap((l) => l.regions)).not.toContain(BORROWER);
    });

    it('quiet: the old room stands in another region now, or its own region was deleted', () => {
        expect(but((d) => { d.preset_sidecars[P][BORROWER] = structuredClone(ROOMS[CARRIER]); })).toEqual([]);
        expect(but((d) => { delete d.regions[P][CARRIER]; delete d.preset_sidecars[P][CARRIER]; })).toEqual([]);
    });

    it('quiet: a room that already had no borrower left, replaced again', () => {
        const again = replaceWith(READY_MADE[1], CARRIER, AFTER);
        expect(again.ok, again.error).toBe(true);
        expect(JSON.stringify(again.doc)).not.toBe(JSON.stringify(AFTER));
        expect(lostRooms(AFTER, again.doc, P)).toEqual([]);
    });

    it('quiet: undo; a relabel; a room edit that keeps the shared world; a rename; another slot', () => {
        expect(lostRooms(AFTER, MAZE, P)).toEqual([]);
        const quiet = {
            relabel: opOn(CARRIER, { op: 'set-region-sidecar', entry: { ...ROOMS[CARRIER], substrate: 'bounce' } }),
            relabelBorrower: opOn(BORROWER, { op: 'set-region-sidecar', entry: { ...ROOMS[BORROWER], substrate: 'bounce' } }),
            edit: opOn(CARRIER, { op: 'set-region-sidecar',
                entry: { ...ROOMS[CARRIER], playable_payload: { ...ROOMS[CARRIER].playable_payload, obstacles: [] } } }),
            rename: opOn(CARRIER, { op: 'rename-region', from: CARRIER, to: 'another name' }),
        };
        for (const [what, res] of Object.entries(quiet)) {
            expect(res.ok, `${what}: ${res.error}`).toBe(true);
            expect(JSON.stringify(res.doc), what).not.toBe(JSON.stringify(MAZE));
            expect(lostRooms(MAZE, res.doc, P), what).toEqual([]);
        }
        expect(lostRooms(MAZE, AFTER, '2')).toEqual([]);
    });

    it('quiet: a room nobody shares, and a borrower that gets a room of its own', () => {
        const shared = (r) => CARRIERS.includes(r);
        const plain = Object.keys(ROOMS).filter((r) => ROOMS[r].playable_payload && !shared(r));
        const borrowers = CARRIERS.flatMap((c) => expectedRoomless(c)[0].regions);
        for (const list of [plain, borrowers]) {
            const tried = list.slice(0, 20).map((r) => replaceWith(READY_MADE[0], r)).filter((res) => res.ok);
            expect(tried.length).toBeGreaterThan(0);
            for (const res of tried) expect(lostRooms(MAZE, res.doc, P)).toEqual([]);
        }
    });

    it('several rooms replaced in one edit: one row for each', () => {
        const [a, b] = PLACED;
        const both = structuredClone(a.res.doc);
        both.preset_sidecars[P][b.carrier] = b.res.doc.preset_sidecars[P][b.carrier];
        expect(lostRooms(MAZE, both, P)).toEqual([...expectedRoomless(a.carrier), ...expectedRoomless(b.carrier)]);
    });
});

describe('the words', () => {
    const over = (region) => describeLostEvents(lostEvents(MAZE, replaceWith(READY_MADE[0], region).doc, P));

    // ⚖ the maintainer 2026-12-16 (c486f3d3-7625-49cc-818b-982b3ade4ffd), "Use this": both texts below, at most three
    // names, then a count.
    const left = (...regions) => describeLostRoom({ room: 'r', regions });
    it('one region without a room', () => {
        expect(left('level_3__r8c6'))
            .toBe('⚠ The old room was also the room of region "level_3__r8c6", which has no room now.');
    });

    it('several regions without a room', () => {
        expect(left('level_19__r1c5', 'level_19__r3c3', 'level_19__r5c5')).toBe('⚠ The old room was also the room of 3 '
            + 'other regions, which have no room now: "level_19__r1c5", "level_19__r3c3", "level_19__r5c5".');
        expect(left('a', 'b')).toBe('⚠ The old room was also the room of 2 other regions, which have no room now: "a", "b".');
    });

    it('more than three: three names, then how many more', () => {
        expect(left('a', 'b', 'c', 'd')).toBe('⚠ The old room was also the room of 4 other regions, which have no room now: '
            + '"a", "b", "c", and 1 more.');
        expect(left('a', 'b', 'c', 'd', 'e')).toMatch(/of 5 other regions, .*: "a", "b", "c", and 2 more\.$/);
    });

    // ⚖ the maintainer 2026-12-16T20:59:39Z (14503ae4-fbc1-460f-8a2b-9755d26cc179): "This text, the version for several
    // events, and this place. The replacement still goes through."
    it('one event, one rule', () => {
        expect(over('level_19__r1c1')).toBe('⚠ The old room gave the event "L19 flag 1: bosslock@48,32 cleared", and '
            + 'nothing gives it now. A rule still asks for it: exit "level_19__r1c1 -> level_19__r3c3". '
            + 'That way may stay shut in play.');
    });

    it('several events', () => {
        // ⛓ rules-l0-rock-west: L0's two rocks were this example until the east one lost its event; L30's two locks now.
        expect(over('level_30__r0c4')).toBe('⚠ The old room gave 2 events that nothing gives now, and rules still ask for '
            + 'them. "L30 flag 0: bosslock@64,32 cleared": exit "level_30__r0c4 -> level_30__r2c10". "L30 flag 2: '
            + 'bosslock@224,208 cleared": exit "level_30__r8c13 -> level_30__r2c10". Those ways may stay shut in play.');
    });

    // ⚖ the maintainer 2026-12-16T21:05:48Z (f0db5ddb-20ef-45f7-acc9-5d88c5d7a2d3): this form too, with the same limits
    // and endings as the two above.
    it('one event, several rules', () => {
        // ⛓ rules-near-side-fixes: L101's pole was this example until its two stairs went free; L112's rock lock now.
        expect(over('level_112__r0c7')).toBe('⚠ The old room gave the event "L112 flag 1: rocklock@112,16 cleared", and '
            + 'nothing gives it now. 2 rules still ask for it: exit "level_113 -> level_112__r0c7", exit '
            + '"level_113 -> level_112__r0c7 #2". Those ways may stay shut in play.');
    });

    // ⚖ the maintainer 2026-12-16T21:50:34Z (c486f3d3-7625-49cc-818b-982b3ade4ffd): the three variants below — "And 1
    // more.", "That may stay out of reach in play.", and "That way" when several events wait on one exit.
    const exits = (n, tag = '') => Array.from({ length: n }, (_, i) => ({ kind: 'exit', name: `${tag}${i}` }));
    it('a long list is cut, and says how many more there are', () => {
        const rules = describeLostEvents([{ event: 'E', regions: ['r'], rules: exits(LOST_EVENT_RULES_LISTED + 5) }]);
        expect(rules).toContain(`${LOST_EVENT_RULES_LISTED + 5} rules still ask for it: exit "0", exit "1", exit "2", and 5 more. Those ways`);
        const events = describeLostEvents(Array.from({ length: LOST_EVENTS_LISTED + 1 }, (_, i) => (
            { event: `E${i}`, regions: ['r'], rules: exits(1, i) })));
        expect(events).toContain(`gave ${LOST_EVENTS_LISTED + 1} events`);
        expect(events).toMatch(/"E2": exit "20"\. And 1 more\. Those ways may stay shut in play\.$/);
    });

    it('a location or the goal in the list', () => {
        const one = (rules) => describeLostEvents([{ event: 'E', regions: ['r'], rules }]);
        expect(one([{ kind: 'location', name: 'Chest' }, { kind: 'goal' }]))
            .toMatch(/ask for it: location "Chest", the goal\. Those may stay out of reach in play\.$/);
        expect(one([{ kind: 'goal' }])).toMatch(/asks for it: the goal\. That may stay out of reach in play\.$/);
    });

    it('several events that wait on one exit', () => {
        const rules = [{ kind: 'exit', name: 'Gate' }];
        expect(describeLostEvents([{ event: 'E', regions: ['r'], rules }, { event: 'F', regions: ['r'], rules }]))
            .toMatch(/"E": exit "Gate"\. "F": exit "Gate"\. That way may stay shut in play\.$/);
    });

    it('nothing lost, nothing said', () => expect(describeLostEvents([])).toBeNull());
});

describe('the panel', () => {
    const proto = ApworldEditorUI.prototype;
    let alerts;
    beforeEach(() => { alerts = vi.fn(); vi.stubGlobal('alert', alerts); });
    afterEach(() => vi.unstubAllGlobals());
    const panel = () => {
        const session = createEditSession(rulesEditAdapter, MAZE);
        const self = Object.assign(Object.create(proto), {
            session, playerId: P, _render() {}, _renderChrome() {}, _lostEvents: null, _opMessage: null,
        });
        Object.defineProperty(self, 'rulesDoc', { get: () => session.record() });
        return self;
    };
    const REGION = 'level_19__r1c1';
    const landed = replaceWith(READY_MADE[0], REGION).doc;
    const op = { op: 'set-region-sidecar', region: REGION, entry: landed.preset_sidecars[P][REGION] };
    const TEXT = describeLostEvents(lostEvents(MAZE, landed, P));
    const ROOM_TEXT = describeLostRoom(expectedRoomless(REGION)[0]);
    const texts = (self) => self._lostEventWarnings().map((w) => w.text);

    it('lands the replacement unchanged, and warns beside its region and in the status line', () => {
        const self = panel();
        const res = self._applyOp(op);
        expect(res).toMatchObject({ ok: true, applied: true });
        expect(alerts).not.toHaveBeenCalled();
        expect(JSON.stringify(self.rulesDoc)).toBe(JSON.stringify(landed));
        // the regions left without a room come first: the bigger loss
        expect(self._lostEventWarnings()).toEqual([
            { player: P, regions: [REGION], text: ROOM_TEXT, kind: 'rooms' },
            { player: P, regions: [REGION], text: TEXT, kind: 'events' }]);
        self._opMessage = 'the answer';
        expect(self._status('summary')).toBe(`summary · the answer · ${ROOM_TEXT} · ${TEXT}`);
    });

    it('drops the warning on undo, and on the next edit', () => {
        const self = panel();
        self._applyOp(op);
        self._undo();
        expect(JSON.stringify(self.rulesDoc)).toBe(JSON.stringify(MAZE));
        expect(self._lostEventWarnings()).toEqual([]);
        self._applyOp(op);
        expect(texts(self)).toEqual([ROOM_TEXT, TEXT]);
        self._applyOp({ op: 'set-meta', key: 'game_name', value: 'Another' });
        expect(self.rulesDoc.game_name, 'premise: the next edit landed').toBe('Another');
        expect(self._lostEventWarnings()).toEqual([]);
    });

    it('a substrate change warns when the room is replaced, not when the picker relabels it', () => {
        const others = ['bounce', 'jta', 'noiz2sa'];
        let landedOnes = 0;
        for (const substrate of others) {
            const self = panel();
            self._applyOp({ op: 'set-region-sidecar', region: REGION, entry: { ...structuredClone(ROOMS[REGION]), substrate } });
            expect(self._lostEventWarnings(), `${substrate}: the label`).toEqual([]);
            const built = applyRulesDocOp(self.rulesDoc, {
                op: 'regenerate-region-sidecar', player: P, region: REGION, substrate, seed: 1 });
            if (!built.ok) continue;
            self._applyOp({ op: 'set-region-sidecar', region: REGION, entry: built.doc.preset_sidecars[P][REGION] });
            expect(texts(self), substrate).toEqual([ROOM_TEXT, TEXT]);
            landedOnes += 1;
        }
        expect(landedOnes).toBeGreaterThan(0);
    });

    it('warns for a whole-key edit and for a save from the room editor too', () => {
        const key = panel();
        key._applyOp({ op: 'set-key', key: 'preset_sidecars', value: landed.preset_sidecars });
        expect(texts(key)).toEqual([ROOM_TEXT, TEXT]);
        const room = panel();
        const { exits, locations } = MAZE.regions[P][REGION];
        const rules = { exits: Object.fromEntries(exits.map((e) => [e.name, e.access_rule])),
            locations: Object.fromEntries((locations ?? []).map((l) => [l.name, l.access_rule])) };
        room._applyOp({ op: 'replace-region-sidecar', region: REGION, rules,
            payload: { ...structuredClone(ROOMS[REGION].playable_payload), obstacles: [], buttons: [] } });
        // the save keeps the shared world, so only the event is gone
        expect(texts(room)).toHaveLength(1);
        expect(texts(room)[0]).toContain(TEXT.slice(0, TEXT.indexOf(', and nothing')));
    });
});

describe('an event the new room keeps as a pick-up', () => {
    it('is refused while its rule is unmet, and given on a later step', () => {
        // a region that holds its own event, whose rule is not met with nothing held
        const tried = Object.keys(ROOMS).flatMap((region) => (MAZE.regions[P][region].locations ?? [])
            .filter((l) => EVENTS.includes(l.name)).map((l) => ({ region, name: l.name })));
        expect(tried.length).toBeGreaterThan(0);
        let seen = 0;
        for (const { region, name } of tried) {
            const res = replaceWith(READY_MADE[0], region);
            if (!res.ok) continue;
            const world = deserializeMazeWorld(res.doc.preset_sidecars[P][region].playable_payload);
            const [x, y] = [...world.itemLocationNames].find(([, n]) => n === name)[0].split(',').map(Number);
            const from = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
                .find((c) => isFloor(world, c.x, c.y));
            const sm = new StateManager(evaluateRule, { debug() {}, info() {}, warn() {}, error() {}, log() {} });
            sm.loadFromJSON(structuredClone(res.doc), P);
            sm.computeReachableRegions();
            const step = () => {
                const picked = detectStepEvents(world, from, { x, y }, new Map()).filter((e) => e.type === 'pickup');
                expect(picked).toHaveLength(1);
                sm.checkLocation(name, true, false); // the panel's unforced check
                return sm.inventory[name] > 0;
            };
            if (step()) continue; // its rule asks for nothing
            for (const item of Object.values(MAZE.items[P])) if (item.name !== name) sm.addItemToInventory(item.name);
            sm.computeReachableRegions();
            expect(step(), name).toBe(true);
            if ((seen += 1) === 3) return;
        }
        expect(seen).toBeGreaterThan(0);
    });
});
