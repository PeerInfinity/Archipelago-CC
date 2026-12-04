/**
 * ⛓⛓ CONTENT SETS R1 — **THE TEXT ADVENTURE READS ITS WORDS FROM ITS CONTENT SET.**
 *
 * The default pack (`frontend/packs/text-adventure/`, the entry's `defaultContentPack`) holds every string the
 * generation writes; a later pack in the world's stack that presents a mechanic wins; one that lacks a slot the
 * role needs falls through; a theme's `place` concept names a room. Pinned here with a FIXTURE second pack held in
 * memory (⛔ no second pack is committed under `frontend/packs/` — that is slice R3): the default pack is read from
 * disk, the fixture from memory.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import { substrateRegistryEntry } from './textAdventureSubstrateWrapperLibrary.js';
import {
    TEXT_ADVENTURE_ROOM_REFUSALS, extractTextAdventureRules, generateTextAdventureRoom, placeTextAdventureRules,
    deserializeTextAdventureRoom, gateItemText, presentedProse, roomExtrasOf, roomPlace, roomThings,
    serializeTextAdventureRoom,
} from './textAdventureRoom.js';
import {
    GATE_PROSE_SLOTS, ITEM_PROSE_SLOTS, TEXT_ADVENTURE_CONCEPT_REALISATIONS, TEXT_ADVENTURE_CONTENT_ROLES,
} from './textAdventureConceptRealisations.js';
import { arrivalLine } from './templating.js';
import { CONCEPTS } from '../procgenCore/concepts.js';
import { assertContentRoles, contentRolesOf, resolveRole } from '../procgenCore/contentRoles.js';
import { hash32, hashIndex } from '../procgenCore/hashIndex.js';
import { importClosure } from '../../../scripts/procgen/seedlingDerivedRuleTable.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { createRng } from '../shared/rng.js';
import { CONCEPT_TRIAL_STATE } from '../procgenPipeline/presetDefs.js';
import { prepareRunFromState, runPresetHeadless } from '../procgenPipeline/presetRun.js';
import {
    RECORDED_CONTENT_KEY, defaultContentSetOf, effectiveContentStack, loadContentSet,
} from '../procgenPipeline/worldContent.js';
import { withFixtureProvenance } from '../contentPacks/testing/fixtureProvenance.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DEFAULT = substrateRegistryEntry.defaultContentPack;
const DEFAULT_SET = defaultContentSetOf([DEFAULT]);

// ── the fixture theme, in memory ─────────────────────────────────────────
const THEME = 'theme';
const MEM = 'mem:/packs/';
const FILES = {
    [`${THEME}/pack.json`]: {
        schema_version: 1, id: THEME, title: 'A fixture theme', licence: 'CC0',
        layers: { concepts: 'concepts/manifest.json', text: 'text/manifest.json' },
    },
    [`${THEME}/concepts/manifest.json`]: {
        schema_version: 1,
        concepts: {
            // presents the guardian with every gate slot: it wins over the default pack
            [`${THEME}:character/the-gate`]: {
                kind: 'character', name: 'The Gate',
                text: { blocked: `${THEME}:gate/blocked`, passedWith: `${THEME}:gate/passedWith` }, presents: 'guardian',
            },
            // presents water but LACKS a slot the gate role needs: not a candidate, so the default pack's speaks
            [`${THEME}:object/half-water`]: {
                kind: 'object', name: 'Half Water', text: { blocked: `${THEME}:water/blocked` }, presents: 'water',
            },
            // presents swim with a key its stack does not hold: refused at resolution, the default pack's speaks
            [`${THEME}:object/swim`]: {
                kind: 'object', name: 'Swim', text: { checkMessage: `${THEME}:swim/missing` }, presents: 'swim',
            },
            // a place: the room's name and description
            [`${THEME}:place/the-lobby`]: {
                kind: 'place', name: 'The Lobby', description: 'A waiting room for {regionName}. Nobody waits long.',
            },
            // a place-kind concept that presents a mechanic is that mechanic's look, never a room (and, with no
            // `checkMessage` slot, not the sword's words either: the default pack's speak for the sword)
            [`${THEME}:place/the-armoury`]: {
                kind: 'place', name: 'The Armoury', presents: 'sword',
            },
            // ⛓ S1 — things: a character, an object, a piece of information, and a character whose line does not resolve
            [`${THEME}:character/clerk`]: {
                kind: 'character', name: 'The Clerk', description: 'A clerk with a ledger.',
                text: { says: `${THEME}:clerk/says` },
            },
            [`${THEME}:object/ledger`]: { kind: 'object', name: 'A Ledger' },
            [`${THEME}:info/rule`]: { kind: 'info', name: 'A rule', text: { body: `${THEME}:rule/body` } },
            [`${THEME}:character/mute`]: { kind: 'character', name: 'Mute', text: { says: `${THEME}:mute/missing` } },
        },
    },
    [`${THEME}/text/manifest.json`]: {
        schema_version: 1,
        strings: {
            [`${THEME}:gate/blocked`]: 'The Gate to {destinationRegion} knows its rule, and you do not meet it.',
            [`${THEME}:gate/passedWith`]: 'The Gate checks for {item} & steps aside for {destinationRegion}.',
            [`${THEME}:water/blocked`]: 'Half a message.',
            [`${THEME}:clerk/says`]: 'You are in {roomName} ({regionId}) & I keep {unknown}.',
            [`${THEME}:rule/body`]: 'Every room in {regionId} has a rule.',
        },
    },
};
/** The fixture from memory; anything else (the default pack) from the committed packs on disk. */
function themeIo() {
    const read = [];
    const disk = nodePackIo();
    return {
        read,
        base: MEM,
        readJson: withFixtureProvenance(async (url) => {
            read.push(url);
            const rel = url.slice(MEM.length);
            if (rel in FILES) return structuredClone(FILES[rel]);
            if (rel.startsWith(`${THEME}/`)) throw new Error(`no file ${url}`);
            return disk.readJson(new URL(rel, disk.base).href);
        }),
    };
}
const themeSet = () => loadContentSet([DEFAULT, THEME], themeIo());
const strings = (rel) => FILES[`${THEME}/text/manifest.json`].strings[rel];
/** An rng whose every draw throws — and whose state may be read. */
const noDrawRng = (state = 7) => ({
    getState: () => state,
    next: () => { throw new Error('drew'); },
    choice: () => { throw new Error('drew'); },
});

describe('the declaration', () => {
    it('declares a committed default pack and roles that hold the contract', () => {
        const committed = JSON.parse(readFileSync(join(ROOT, 'frontend/packs/packs.json'), 'utf8')).packs.map((p) => p.id);
        expect(committed).toContain(DEFAULT);
        expect(substrateRegistryEntry.contentRoles).toBe(TEXT_ADVENTURE_CONTENT_ROLES);
        expect(() => assertContentRoles(substrateRegistryEntry, CONCEPTS)).not.toThrow();
    });
    it('a role\'s text needs are its slot table\'s keys: a role and the placer cannot disagree', () => {
        expect(contentRolesOf(substrateRegistryEntry).gate.needs.text).toEqual(Object.keys(GATE_PROSE_SLOTS));
        expect(contentRolesOf(substrateRegistryEntry).item.needs.text).toEqual(Object.keys(ITEM_PROSE_SLOTS));
    });
    it('the default pack presents every concept the entry realises, each with its role\'s slots, all resolving', () => {
        const presentsRole = Object.entries(TEXT_ADVENTURE_CONTENT_ROLES).filter(([, r]) => r.accepts.presents);
        for (const cid of Object.keys(substrateRegistryEntry.conceptRealisations)) {
            const roles = presentsRole.filter(([, r]) => r.accepts.presents.includes(cid));
            expect(roles.length, cid).toBe(1);
            const prose = presentedProse(DEFAULT_SET, roles[0][0], cid);
            expect(Object.keys(prose ?? {}), cid).toEqual(roles[0][1].needs.text);
        }
    });
    it('the default pack offers no place: alone, it names no room', () => {
        expect(roomPlace(DEFAULT_SET, 'region_1_1', createRng(1))).toBeNull();
    });
});

describe('⛓ S1 gateItemText — the item a gate\'s rule asks for', () => {
    it('each need\'s AP item id, joined with " and "; no item ⇒ null', () => {
        const R = TEXT_ADVENTURE_CONCEPT_REALISATIONS;
        expect(gateItemText(R.guardian.placements.gate)).toBe(CONCEPTS.sword.item.id);
        expect(gateItemText(R.water.placements.gate)).toBe(CONCEPTS.swim.item.id);
        expect(gateItemText({ needs: ['sword', 'swim'] })).toBe(`${CONCEPTS.sword.item.id} and ${CONCEPTS.swim.item.id}`);
        expect(gateItemText({ needs: [] })).toBeNull();
        expect(gateItemText(null)).toBeNull();
    });
});

describe('⛓ S1 roomThings — one holder and one piece of information per room, by hash', () => {
    const CON = FILES[`${THEME}/concepts/manifest.json`].concepts;
    it('the default pack alone offers none: no read, no draw, no thing', () => {
        const rng = { getState: () => { throw new Error('read'); }, next: () => { throw new Error('drew'); } };
        expect(roomThings(DEFAULT_SET, 'Keep', rng)).toEqual([]);
        expect(roomThings(null, 'Keep', rng)).toEqual([]);
    });
    // ⛓ TAPICK-1: this row asserted the character branch only when 'Keep' happened to pick the clerk; under
    // `hash32 % n` it picked the ledger, so the branch never ran (and its `&amp;` expectation was wrong: only the
    // filled VARS are escaped, the template is authored markup). Each branch now runs on a region found by the pick.
    it('the holder carries the information; text baked with {regionId}/{roomName} (escaped), other placeholders kept — each holder branch', async () => {
        const set = await themeSet();
        // presenters (the Gate, the swim, the armoury) never hold; the mute character's line does not resolve
        const holders = [`${THEME}:character/clerk`, `${THEME}:object/ledger`];
        const regionPicking = (concept) => Array.from({ length: 64 }, (_, i) => `region_${i}`)
            .find((r) => roomThings(set, r, noDrawRng())[0].concept === concept);
        for (const concept of holders) {
            const region = regionPicking(concept);
            expect(region, `some region picks ${concept}`).toBeDefined();
            const [t, ...rest] = roomThings(set, region, noDrawRng(), { roomName: 'The Lobby' });
            expect(rest).toEqual([]);
            expect(t.id).toBe('thing_0');
            expect(t.concept).toBe(concept);
            expect(t.kind).toBe(CON[t.concept].kind);
            expect(t.name).toBe(CON[t.concept].name);
            expect(t.info).toEqual({
                concept: `${THEME}:info/rule`, name: CON[`${THEME}:info/rule`].name,
                body: strings(`${THEME}:rule/body`).replace('{regionId}', region),
            });
            if (t.kind === 'character') {
                expect(t.says).toBe(`You are in The Lobby (${region}) & I keep {unknown}.`);
                expect(t.description).toBe(CON[t.concept].description);
            } else {
                expect(t).not.toHaveProperty('says');
            }
        }
    });
    it('the filled vars are HTML-escaped; the template\'s own text (authored markup) is kept as written', async () => {
        const set = await themeSet();
        const region = Array.from({ length: 64 }, (_, i) => `r<${i}>`)
            .find((r) => roomThings(set, r, noDrawRng())[0].kind === 'character');
        expect(region).toBeDefined();
        const [t] = roomThings(set, region, noDrawRng(), { roomName: 'A & <B>' });
        const id = region.replace('<', '&lt;').replace('>', '&gt;');
        expect(t.says).toBe(`You are in A &amp; &lt;B&gt; (${id}) & I keep {unknown}.`);
        expect(t.info.body).toBe(`Every room in ${id} has a rule.`);
    });
    it('every holder candidate is reached by some region; the pick is a function of state and region id', async () => {
        const set = await themeSet();
        const seen = new Set();
        for (let i = 0; i < 64; i++) seen.add(roomThings(set, `region_${i}`, noDrawRng())[0].concept);
        expect([...seen].sort()).toEqual([`${THEME}:character/clerk`, `${THEME}:object/ledger`].sort());
        expect(roomThings(set, 'Keep', noDrawRng(3))).toEqual(roomThings(set, 'Keep', noDrawRng(3)));
    });
    it('information with no holder is a thing of kind info', async () => {
        const set = await themeSet();
        const onlyInfo = { ...set, concepts: { ...set.concepts, keys: () => set.concepts.keys().filter((k) => !/character|object/.test(k) || set.concepts.get(k).presents) } };
        const [t] = roomThings(onlyInfo, 'Keep', noDrawRng());
        expect(t).toEqual({
            id: 'thing_0', kind: 'info', concept: `${THEME}:info/rule`, name: CON[`${THEME}:info/rule`].name,
            info: { concept: `${THEME}:info/rule`, name: CON[`${THEME}:info/rule`].name, body: 'Every room in Keep has a rule.' },
        });
    });
    it('the room core writes them; serialize → deserialize → serialize carries them unchanged; none ⇒ no key', async () => {
        const set = await themeSet();
        const build = (params) => {
            const { world } = generateTextAdventureRoom({ region_id: 'Keep', exits: [{ exit_id: 'Gate', side: 'N' }], params, rng: noDrawRng() });
            return serializeTextAdventureRoom(world, extractTextAdventureRules(world, { regionId: 'Keep' }));
        };
        const payload = build({ contentSet: set });
        expect(payload.things).toEqual(roomThings(set, 'Keep', noDrawRng(), { roomName: payload.prose.name }));
        const again = deserializeTextAdventureRoom(payload);
        expect(serializeTextAdventureRoom(again, extractTextAdventureRules(again, { regionId: 'Keep' }))).toEqual(payload);
        expect(build({ contentSet: DEFAULT_SET })).not.toHaveProperty('things');
    });
});

describe('⛓ S1 roomExtrasOf — every room\'s place and things, from the whole document', () => {
    it('text-adventure rooms with a name, description or things; every other region absent; clones', () => {
        const things = [{ id: 'thing_0', kind: 'object', concept: 'p:object/x', name: 'X' }];
        const sidecars = {
            a: { substrate: 'text_adventure', playable_payload: { prose: { name: 'The A', description: 'Desc.', exits: {}, locations: {} }, things } },
            b: { substrate: 'text_adventure', playable_payload: { prose: { exits: { e: { moveMessage: 'm' } }, locations: {} } } },
            c: { substrate: 'maze', playable_payload: { prose: { name: 'not a room' } } },
            d: { substrate: 'text_adventure', playable_payload: { things } },
        };
        const out = roomExtrasOf(sidecars);
        expect(out).toEqual({ a: { name: 'The A', description: 'Desc.', things }, d: { things } });
        expect(out.a.things).not.toBe(things);
        expect(roomExtrasOf(null)).toEqual({});
    });
});

describe('presentedProse — which pack speaks', () => {
    it('a later pack that presents the mechanic with every slot wins', async () => {
        const set = await themeSet();
        expect(presentedProse(set, 'gate', 'guardian')).toEqual({
            blocked: strings(`${THEME}:gate/blocked`), passedWith: strings(`${THEME}:gate/passedWith`),
        });
    });
    it('a later pack that lacks a slot the role needs is not a candidate: the default pack\'s speaks', async () => {
        const set = await themeSet();
        expect(presentedProse(set, 'gate', 'water')).toEqual(presentedProse(DEFAULT_SET, 'gate', 'water'));
    });
    it('a slot whose key the stack does not hold falls through too', async () => {
        const set = await themeSet();
        expect(presentedProse(set, 'item', 'swim')).toEqual(presentedProse(DEFAULT_SET, 'item', 'swim'));
    });
    it('the stack ORDER decides, not the key order: reversed, the default pack speaks for the guardian', async () => {
        const reversed = await loadContentSet([THEME, DEFAULT], themeIo());
        expect(presentedProse(reversed, 'gate', 'guardian')).toEqual(presentedProse(DEFAULT_SET, 'gate', 'guardian'));
    });
    it('a set no pack of which presents the mechanic answers null', async () => {
        const themeOnly = await loadContentSet([THEME], themeIo());
        expect(presentedProse(themeOnly, 'item', 'sword')).toBeNull();
    });
});

describe('the placer\'s refusals', () => {
    const SWORD = { rule: 'Has', args: { item_name: CONCEPTS.sword.item.id } };
    const room = () => generateTextAdventureRoom({ region_id: 'Keep', exits: [{ exit_id: 'Gate', side: 'N' }] }).world;
    it('a selected concept with no content set is refused by name', () => {
        expect(() => placeTextAdventureRules(room(), { exit_rules: { Gate: SWORD }, params: { concepts: ['guardian'] } }))
            .toThrow(TEXT_ADVENTURE_ROOM_REFUSALS.noContentSet('Keep', 'guardian'));
    });
    it('a selected concept no pack in the set presents is refused by name', async () => {
        const themeOnly = await loadContentSet([THEME], themeIo());
        expect(() => placeTextAdventureRules(room(), {
            exit_rules: {}, item_placements: [{ item_id: CONCEPTS.sword.item.id, location_id: 'Rack' }],
            params: { concepts: ['sword'], contentSet: themeOnly },
        })).toThrow(TEXT_ADVENTURE_ROOM_REFUSALS.noPresenter('Keep', 'sword', 'item', [THEME]));
    });
    it('no offered concept needs no set: a room with no concept is built without one', () => {
        const world = room();
        placeTextAdventureRules(world, { exit_rules: { Gate: SWORD } });
        expect(world.prose).toBeUndefined();
    });
});

describe('roomPlace — the selection rule', () => {
    it('no place offered ⇒ null, and the rng is neither read nor drawn', () => {
        const rng = { getState: () => { throw new Error('read'); }, next: () => { throw new Error('drew'); } };
        expect(roomPlace(DEFAULT_SET, 'Keep', rng)).toBeNull();
        expect(roomPlace(null, 'Keep', rng)).toBeNull();
    });
    it('a theme\'s place is picked without a draw; one presenting a mechanic is not a room', async () => {
        const set = await themeSet();
        const lobby = FILES[`${THEME}/concepts/manifest.json`].concepts[`${THEME}:place/the-lobby`];
        expect(roomPlace(set, 'Keep', noDrawRng())).toEqual({ name: lobby.name, description: lobby.description });
    });
    it('is a function of the rng\'s state and the region id', async () => {
        const set = await themeSet();
        expect(roomPlace(set, 'Keep', noDrawRng(3))).toEqual(roomPlace(set, 'Keep', noDrawRng(3)));
        expect(roomPlace(set, 'Keep', {})).toEqual(roomPlace(set, 'Keep', noDrawRng(0)));
    });
    it('the room core writes the place into its payload prose, and nothing without one', async () => {
        const set = await themeSet();
        const build = (params) => {
            const { world } = generateTextAdventureRoom({ region_id: 'Keep', exits: [{ exit_id: 'Gate', side: 'N' }], params, rng: noDrawRng() });
            return serializeTextAdventureRoom(world, extractTextAdventureRules(world, { regionId: 'Keep' }));
        };
        const named = build({ contentSet: set });
        expect(named.prose).toEqual({ ...roomPlace(set, 'Keep', noDrawRng()), exits: {}, locations: {} });
        expect(build({ contentSet: DEFAULT_SET })).not.toHaveProperty('prose');
        expect(build({})).not.toHaveProperty('prose');
    });
});

describe('arrivalLine — what the bridge shows on arrival', () => {
    it('enter message, else the payload description, else the generic line naming the place or the region', () => {
        const doc = { regions: { Keep: { enterMessage: 'You enter {regionName}.' } } };
        expect(arrivalLine(doc, 'Keep', { name: 'N', description: 'D' })).toBe('You enter Keep.');
        // a template is authored markup, like every message of the per-game file: only its {values} are escaped
        expect(arrivalLine(null, 'Ke<ep', { name: 'N', description: 'A room for <b>{regionName}</b>.' }))
            .toBe('A room for <b>Ke&lt;ep</b>.');
        expect(arrivalLine(null, 'Keep', { name: 'The <Lobby>' })).toBe('You are in The &lt;Lobby&gt;.');
        expect(arrivalLine(null, 'Keep')).toBe('You are in Keep.');
    });
});

// ── the whole world: the concept trial world with the fixture theme added to its stack ──
const ta = (rulesJson) => Object.entries(rulesJson.preset_sidecars['1']).filter(([, s]) => s.substrate === 'text_adventure');
/** The document minus every text-adventure payload's `prose`, every region's things and the recorded content list: what a theme may not move. */
const withoutPresentation = (rulesJson) => {
    const out = structuredClone(rulesJson);
    for (const [, s] of ta(out)) { delete s.playable_payload.prose; delete s.playable_payload.things; }
    // ⛓ content sets S2 — a maze region's thing (the fixture theme's information stands on a sign there)
    for (const s of Object.values(out.preset_sidecars['1'])) if (s.substrate === 'maze') delete s.playable_payload.things;
    for (const block of Object.values(out.procgen_metadata ?? {})) delete block[RECORDED_CONTENT_KEY];
    return out;
};

describe('⛓ the concept trial world with a fixture theme: presentation moves, logic does not', async () => {
    const committed = readFileSync(join(ROOT, 'frontend/presets/concept_trial/AP_1/AP_1_rules.json'), 'utf8');
    const ctrl = await runPresetHeadless(await prepareRunFromState(structuredClone(CONCEPT_TRIAL_STATE), { io: themeIo() }));
    const themed = { ...CONCEPT_TRIAL_STATE, params: { ...CONCEPT_TRIAL_STATE.params, content: [THEME] } };
    const world = await runPresetHeadless(await prepareRunFromState(structuredClone(themed), { io: themeIo() }));
    const set = await loadContentSet(effectiveContentStack({
        substrateIds: Object.keys(CONCEPT_TRIAL_STATE.substrateQuotas), content: [THEME],
    }), themeIo());

    it('the control (default pack only) is byte for byte the committed preset', () => {
        expect(JSON.stringify(ctrl.rulesJson, null, 2)).toBe(committed);
    });
    it('the world\'s logic is the control\'s: everything but the text-adventure prose and the record is equal', () => {
        expect(world.oracleErrors ?? []).toEqual([]);
        expect(JSON.stringify(withoutPresentation(world.rulesJson))).toBe(JSON.stringify(withoutPresentation(ctrl.rulesJson)));
        expect(world.rulesJson.procgen_metadata['1'][RECORDED_CONTENT_KEY]).toEqual([THEME]);
    });
    it('the guardian\'s words are the fixture\'s', () => {
        const guarded = ta(world.rulesJson).flatMap(([, s]) => Object.values(s.playable_payload.prose?.exits ?? {}));
        expect(guarded.length).toBeGreaterThan(0);
        const g = presentedProse(set, 'gate', 'guardian');
        // ⛓ S1: `{item}` is filled at generation with the item the realisation needs; `{destinationRegion}` is play's
        const item = gateItemText(TEXT_ADVENTURE_CONCEPT_REALISATIONS.guardian.placements.gate);
        expect(item).toBe(CONCEPTS.sword.item.id);
        for (const exit of guarded) {
            expect(exit).toEqual({ inaccessibleMessage: g.blocked, moveMessage: g.passedWith.split('{item}').join(item) });
            expect(exit.moveMessage).toContain('{destinationRegion}');
            expect(exit.moveMessage).toContain(' & ');   // the authored template is markup: not escaped
        }
        expect(g.blocked).toBe(strings(`${THEME}:gate/blocked`));
    });
    it('every text-adventure room carries the fixture\'s place; the control\'s carry none', () => {
        const lobby = FILES[`${THEME}/concepts/manifest.json`].concepts[`${THEME}:place/the-lobby`];
        for (const [rid, s] of ta(world.rulesJson)) {
            expect(s.playable_payload.prose, rid).toMatchObject({ name: lobby.name, description: lobby.description });
        }
        for (const [rid, s] of ta(ctrl.rulesJson)) {
            expect(s.playable_payload.prose?.name, rid).toBeUndefined();
            expect(s.playable_payload.prose?.description, rid).toBeUndefined();
        }
    });
    it('what the fixture does not present is the default pack\'s: the sword\'s check message, unchanged', () => {
        const said = (rj) => ta(rj).flatMap(([, s]) => Object.values(s.playable_payload.prose?.locations ?? {}));
        expect(said(world.rulesJson).length).toBeGreaterThan(0);
        expect(said(world.rulesJson)).toEqual(said(ctrl.rulesJson));
        expect(said(world.rulesJson)).toContainEqual({ checkMessage: presentedProse(DEFAULT_SET, 'item', 'sword').checkMessage });
    });
});

/**
 * ⛓ TAPICK-1 — **THE PLACE AND THE THINGS ARE PICKED BY `hashIndex`, NOT `hash32 % n`.** The keys of one room differ
 * only in their tail (`<state>:<region>`, `…:holder`, `…:info`), and FNV-1a's low bits follow the last characters'
 * low bits: at even counts the place fixed the holder's parity. Measured on the committed theme (12 places ×
 * 2 holders × 3 infos) over 2000 seeds × 25 rooms, each room at its own rng state: `% n` dealt 12 of 24 place × holder
 * pairs, `hashIndex` 24. At one fixed rng state (state 0: an rng without `getState`) grid-neighbour rooms also never
 * shared a place or a holder. The set is the first committed pack that offers ≥ 2 of each, read off `packs.json`.
 */
describe('⛓ TAPICK-1 — the place and things picks use hashIndex', async () => {
    const roles = TEXT_ADVENTURE_CONTENT_ROLES;
    const holdersOf = (set) => [...resolveRole(roles, 'character', set), ...resolveRole(roles, 'object', set)];
    const committed = JSON.parse(readFileSync(join(ROOT, 'frontend/packs/packs.json'), 'utf8')).packs.map((p) => p.id);
    let set = null;
    for (const id of committed.filter((p) => p !== DEFAULT)) {
        const s = await loadContentSet([DEFAULT, id], nodePackIo());
        if (resolveRole(roles, 'place', s).length >= 2 && holdersOf(s).length >= 2 && resolveRole(roles, 'info', s).length >= 2) { set = s; break; }
    }
    const regions = Array.from({ length: 400 }, (_, i) => `region_${Math.floor(i / 20)}_${i % 20}`);
    /** The first region whose `% n` and `hashIndex` answers differ for `<state>:<region><tail>`. */
    const differing = (n, tail, state = 7) => regions.find((r) => hash32(`${state}:${r}${tail}`) % n !== hashIndex(`${state}:${r}${tail}`, n));

    it('premise: a committed pack offers ≥ 2 places, holders and infos', () => {
        expect(set).not.toBeNull();
    });
    it('roomPlace takes candidates[hashIndex(`<state>:<region>`, n)], on a key whose `% n` answer differs; deterministic', () => {
        const places = resolveRole(roles, 'place', set);
        const r = differing(places.length, '');
        expect(r).toBeDefined();
        expect(roomPlace(set, r, noDrawRng()).name).toBe(places[hashIndex(`7:${r}`, places.length)].concept.name);
        expect(roomPlace(set, r, noDrawRng()).name).not.toBe(places[hash32(`7:${r}`) % places.length].concept.name);
        expect(roomPlace(set, r, noDrawRng())).toEqual(roomPlace(set, r, noDrawRng()));
    });
    it('roomThings takes the holder and information by hashIndex(`<state>:<region>:holder|info`, n); deterministic', () => {
        const holders = holdersOf(set);
        const infos = resolveRole(roles, 'info', set);
        const rh = differing(holders.length, ':holder');
        const ri = differing(infos.length, ':info');
        expect(rh).toBeDefined();
        expect(ri).toBeDefined();
        expect(roomThings(set, rh, noDrawRng())[0].concept).toBe(holders[hashIndex(`7:${rh}:holder`, holders.length)].key);
        expect(roomThings(set, rh, noDrawRng())[0].concept).not.toBe(holders[hash32(`7:${rh}:holder`) % holders.length].key);
        expect(roomThings(set, ri, noDrawRng())[0].info.concept).toBe(infos[hashIndex(`7:${ri}:info`, infos.length)].key);
        expect(roomThings(set, ri, noDrawRng())[0].info.concept).not.toBe(infos[hash32(`7:${ri}:info`) % infos.length].key);
        expect(roomThings(set, rh, noDrawRng(3))).toEqual(roomThings(set, rh, noDrawRng(3)));
    });
    it('joint coverage over 400 rooms: every place × holder and every holder × info pair is dealt (and at an even 2 × 2)', () => {
        const nPlace = resolveRole(roles, 'place', set).length;
        const nHolder = holdersOf(set).length;
        const nInfo = resolveRole(roles, 'info', set).length;
        const placeHolder = new Set(); const holderInfo = new Set();
        for (const r of regions) {
            const [t] = roomThings(set, r, noDrawRng());
            placeHolder.add(`${roomPlace(set, r, noDrawRng()).name}|${t.concept}`);
            holderInfo.add(`${t.concept}|${t.info.concept}`);
        }
        expect(placeHolder.size).toBe(nPlace * nHolder);
        expect(holderInfo.size).toBe(nHolder * nInfo);
        // an even info count: the first two infos only (`% 2` of both keys agreed up to a constant: 2 of 4 pairs)
        const two = new Set(resolveRole(roles, 'info', set).slice(0, 2).map((c) => c.key));
        const evenSet = { ...set, concepts: { ...set.concepts, keys: () => set.concepts.keys().filter((k) => set.concepts.get(k).kind !== 'info' || two.has(k)) } };
        const holders2 = holdersOf(evenSet).slice(0, 2).map((c) => c.key);
        const pairs = new Set();
        for (const r of regions) {
            const [t] = roomThings(evenSet, r, noDrawRng());
            if (holders2.includes(t.concept)) pairs.add(`${t.concept}|${t.info.concept}`);
        }
        expect(pairs.size).toBe(4);
    });
    it('at one rng state, grid-neighbour rooms share a place and a holder at about the chance rate (`% n` never did)', () => {
        const nPlace = resolveRole(roles, 'place', set).length;
        const nHolder = holdersOf(set).length;
        let samePlace = 0; let sameHolder = 0; let n = 0;
        for (let row = 0; row < 20; row++) {
            for (let col = 0; col < 19; col++) {
                const a = `region_${row}_${col}`; const b = `region_${row}_${col + 1}`;
                n++;
                if (roomPlace(set, a, noDrawRng()).name === roomPlace(set, b, noDrawRng()).name) samePlace++;
                if (roomThings(set, a, noDrawRng())[0].concept === roomThings(set, b, noDrawRng())[0].concept) sameHolder++;
            }
        }
        expect(Math.abs(samePlace / n - 1 / nPlace)).toBeLessThan(0.05);
        expect(Math.abs(sameHolder / n - 1 / nHolder)).toBeLessThan(0.1);
    });
    it('the room module\'s import closure holds no mazeRoom/ file (the hash helper is procgenCore\'s, not the maze\'s)', () => {
        const closure = importClosure(join(ROOT, 'frontend/modules/textAdventureSubstrateWrapper/textAdventureRoom.js'))
            .map((f) => f.replaceAll('\\', '/'));
        expect(closure).toContain('frontend/modules/procgenCore/hashIndex.js');
        expect(closure.filter((f) => f.includes('/mazeRoom/'))).toEqual([]);
    });
});
