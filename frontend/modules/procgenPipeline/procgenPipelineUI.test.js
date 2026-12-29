import { describe, it, expect, vi } from 'vitest';

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Side-effect: register the substrates the refusal check resolves through. ⛔
// Without them `getAdapter` refuses by ID and the answer below would read
// "no substrate registered" for every document — a true sentence about the
// TEST's imports, not about the document.
import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

import {
    groupLibraryByFeature, ProcgenPipelineUI, HANDOFF_REALISED_SLOT, HANDOFF_TOPDOWN_COST, CONTENT_FIELD_CLASS,
} from './procgenPipelineUI.js';
import { selectableContentPacks } from './worldContent.js';
import { sphereRebuildRefusal } from './procgenPipelineEngine.js';
import { panelDefaultParams, buildRunFromState } from './presetRun.js';
import { CONCEPTS, itemRowsOf, markConceptRow } from '../procgenCore/concepts.js';
import { MAZE_CONCEPT_REALISATIONS } from '../mazeRoom/mazeConcepts.js';
import { TEXT_ADVENTURE_CONCEPT_REALISATIONS }
    from '../textAdventureSubstrateWrapper/textAdventureConceptRealisations.js';
import { DOCUMENT_KEY_EDITORS } from '../apworldEditor/documentKeys.js';
import { MAZE_ARRIVAL_ROW_CLASS, MAZE_BIOME_ROW_CLASS, mazeBiomeRows } from '../mazeRoom/mazeProcgenParams.js';

/**
 * ⛓ APWORLD EDITOR HUB H3 — three suites LEFT this file with the code they
 * covered: `reconstructResultFromSidecars`' rows are now
 * `compositeMapDocument.test.js`, and `resolveExitTilePositions` /
 * `fitTextToWidth`'s are `procgenCore/compositeMapRenderer.test.js`. What is
 * left here is what still lives in the panel module.
 */

// Fixture entries — minimal shape (just id, def.feature, kind) since
// the grouper only reads `def.feature` from each entry.
const ENTRIES = [
    { id: 'key_red',    def: { feature: 'colored_doors_and_keys' }, kind: 'item' },
    { id: 'door_red',   def: { feature: 'colored_doors_and_keys' }, kind: 'obstacle' },
    { id: 'logic_gate', def: { feature: 'logic_gate' },             kind: 'obstacle' },
    { id: 'mystery',    def: { feature: 'feature_no_one_supports' }, kind: 'item' },
];

const MAZE = {
    id: 'maze',
    supportedFeatures: ['logic_gate', 'colored_doors_and_keys'],
};
const TEXT_ADVENTURE = {
    id: 'text_adventure',
    supportedFeatures: ['logic_gate'],
};

describe('T0b — groupLibraryByFeature groups a CONCEPT row under the entries that realise it', () => {
    const REALISING_MAZE = { ...MAZE, conceptRealisations: MAZE_CONCEPT_REALISATIONS };
    const REALISING_TA = { ...TEXT_ADVENTURE, conceptRealisations: TEXT_ADVENTURE_CONCEPT_REALISATIONS };
    const BARE = { id: 'bounce', supportedFeatures: ['logic_gate'] };
    const plain = itemRowsOf(CONCEPTS.sword)[0];
    const row = (def) => [{ id: def.id, def, kind: 'item' }];
    it('BEFORE the marker: the table row (feature concept_items, which no entry lists) is unsupported', () => {
        const groups = groupLibraryByFeature(row(plain), [REALISING_MAZE, REALISING_TA]);
        expect(groups.unsupported.map((e) => e.id)).toEqual(['Progressive Sword']);
    });
    it('marked: common when every selected entry realises it; "<realisers> only" when some do', () => {
        const marked = markConceptRow(plain, 'sword');
        expect(groupLibraryByFeature(row(marked), [REALISING_MAZE, REALISING_TA]).common.map((e) => e.id))
            .toEqual(['Progressive Sword']);
        const some = groupLibraryByFeature(row(marked), [REALISING_MAZE, BARE]);
        expect(some.substrateSpecific).toEqual([{ label: 'maze only', entries: row(marked) }]);
        expect(groupLibraryByFeature(row(marked), [BARE]).unsupported.map((e) => e.id)).toEqual(['Progressive Sword']);
    });
    it('an UNMARKED row of the same name (a library\'s own) is grouped by its feature alone', () => {
        const seedlingsOwn = { ...plain, feature: 'seedling_items' };
        expect(groupLibraryByFeature(row(seedlingsOwn), [REALISING_MAZE]).unsupported).toHaveLength(1);
    });
});

describe('groupLibraryByFeature', () => {
    it('with zero substrates selected, every entry falls into unsupported', () => {
        const groups = groupLibraryByFeature(ENTRIES, []);
        expect(groups.common).toEqual([]);
        expect(groups.substrateSpecific).toEqual([]);
        expect(groups.unsupported.map((e) => e.id)).toEqual([
            'key_red', 'door_red', 'logic_gate', 'mystery',
        ]);
    });

    it('with only maze selected, maze-supported entries are common; others unsupported', () => {
        const groups = groupLibraryByFeature(ENTRIES, [MAZE]);
        expect(groups.common.map((e) => e.id)).toEqual(['key_red', 'door_red', 'logic_gate']);
        expect(groups.substrateSpecific).toEqual([]);
        expect(groups.unsupported.map((e) => e.id)).toEqual(['mystery']);
    });

    it('with only text-adventure selected, only logic_gate is common', () => {
        const groups = groupLibraryByFeature(ENTRIES, [TEXT_ADVENTURE]);
        expect(groups.common.map((e) => e.id)).toEqual(['logic_gate']);
        expect(groups.substrateSpecific).toEqual([]);
        expect(groups.unsupported.map((e) => e.id))
            .toEqual(['key_red', 'door_red', 'mystery']);
    });

    it('with both substrates selected, logic_gate is common; colored doors/keys are maze-only', () => {
        const groups = groupLibraryByFeature(ENTRIES, [MAZE, TEXT_ADVENTURE]);
        expect(groups.common.map((e) => e.id)).toEqual(['logic_gate']);
        expect(groups.substrateSpecific).toHaveLength(1);
        const [mazeOnly] = groups.substrateSpecific;
        expect(mazeOnly.label).toBe('maze only');
        expect(mazeOnly.entries.map((e) => e.id)).toEqual(['key_red', 'door_red']);
        expect(groups.unsupported.map((e) => e.id)).toEqual(['mystery']);
    });

    it('groups multiple entries that share the same supporter set under one label', () => {
        // Hypothetical third feature supported by maze only — exercises
        // the "merge into one labelled group" path.
        const entries = [
            ...ENTRIES,
            { id: 'extra_door', def: { feature: 'colored_doors_and_keys' }, kind: 'obstacle' },
        ];
        const groups = groupLibraryByFeature(entries, [MAZE, TEXT_ADVENTURE]);
        const [mazeOnly] = groups.substrateSpecific;
        expect(mazeOnly.label).toBe('maze only');
        expect(mazeOnly.entries.map((e) => e.id))
            .toEqual(['key_red', 'door_red', 'extra_door']);
    });

    it('produces deterministic, alphabetised supporter labels', () => {
        // Three substrates: A and C support feature X; only B
        // supports feature Y. Labels should be "A, C only" and
        // "B only", sorted alphabetically.
        const subs = [
            { id: 'a', supportedFeatures: ['x'] },
            { id: 'b', supportedFeatures: ['y'] },
            { id: 'c', supportedFeatures: ['x'] },
        ];
        const entries = [
            { id: 'x_thing', def: { feature: 'x' }, kind: 'item' },
            { id: 'y_thing', def: { feature: 'y' }, kind: 'item' },
        ];
        const groups = groupLibraryByFeature(entries, subs);
        const labels = groups.substrateSpecific.map((s) => s.label);
        expect(labels).toEqual(['a, c only', 'b only']);
    });

    it('treats a missing or non-array supportedFeatures as "supports nothing"', () => {
        const broken = { id: 'broken' /* no supportedFeatures */ };
        const groups = groupLibraryByFeature(ENTRIES, [broken]);
        // Nothing is common (broken supports nothing), nothing is
        // substrate-specific (no other selection to compare against),
        // everything is unsupported.
        expect(groups.common).toEqual([]);
        expect(groups.substrateSpecific).toEqual([]);
        expect(groups.unsupported.map((e) => e.id))
            .toEqual(['key_red', 'door_red', 'logic_gate', 'mystery']);
    });
});


/**
 * ⛓⛓⛓ APWORLD EDITOR HUB slice H5 — **WHAT THE PIPELINE SAYS IT CAN DO WITH A
 * HANDED-OVER WORKING COPY.** `procgenPipeline:loadRules` adopts a document
 * that may never have been applied, and `_handoffAnswer` is the sentence a
 * person reads next. Three answers, and each is DERIVED: the sphere half from
 * `sphereRebuildRefusal` (the engine's own precondition, sharing the strings
 * `rebuildEnvelopeFromRulesJson` throws), the top-down half from the document's
 * own region count.
 *
 * ⛔ The rows drive REAL COMMITTED PRESETS, because the claim is about what the
 * corpus contains. Measured at this tree: `procgen_topdown/AP_1` is the
 * appendable one (`driver: top-down-sphere`, tree + plan present, maze
 * substrates); `procgen_maze/AP_1` is `grid-growth` with no sphere tree at all,
 * so the door's own named fixture answers TOP-DOWN, not "append".
 */
const preset = (rel) => JSON.parse(readFileSync(
    fileURLToPath(new URL(`../../presets/${rel}`, import.meta.url)), 'utf8'));

const answerFor = (doc, label = 'hand-off (the APWorld editor)', carried = null) =>
    ProcgenPipelineUI.prototype._handoffAnswer.call({ topDownSourceLabel: label }, doc, carried);

/**
 * ⛓⛓ **THE ADOPTION ITSELF, ON THE REAL PROTOTYPE.** `Object.create` gives the
 * real methods (`_applyGridDimsFromSource`, `_handoffAnswer`) over a bare
 * object; only `render` is stubbed, because the claim is about STATE, not
 * paint. ⛔ A row that stubbed the helpers too would be asserting the row's own
 * arithmetic.
 */
function adopt(doc, source = 'the APWorld editor', carried = null) {
    const ctx = Object.create(ProcgenPipelineUI.prototype);
    ctx.useLoadedRules = true;
    ctx.mode = 'sphereGrowth';
    ctx.params = { gridWidth: 1, gridHeight: 1 };
    ctx.renders = 0;
    ctx.render = () => { ctx.renders += 1; };
    ctx._adoptHandoffRules(doc, source, carried);
    return ctx;
}

describe('_adoptHandoffRules — a WORKING COPY is not applied state', () => {
    it('⛓⛓⛓ turns "Use currently-loaded rules.json" OFF, so the next app-wide '
        + 'load cannot silently replace the handed-over document', () => {
        const ctx = adopt(preset('procgen_maze/AP_1/AP_1_rules.json'));
        expect(ctx.useLoadedRules).toBe(false);
    });

    it('⛓ adopts the document by IDENTITY as the top-down source and NAMES the '
        + 'door in the label', () => {
        const doc = preset('procgen_maze/AP_1/AP_1_rules.json');
        const ctx = adopt(doc, 'the APWorld editor');
        expect(ctx.topDownSource).toBe(doc);
        expect(ctx.topDownSourceLabel).toBe('hand-off (the APWorld editor)');
        expect(ctx.renders).toBe(1);
    });

    it('⛓ a hand-off with no named door still says it is a hand-off', () => {
        expect(adopt(preset('procgen_maze/AP_1/AP_1_rules.json'), null).topDownSourceLabel)
            .toBe('hand-off');
    });

    it('⛓ switches to the mode whose source picker SHOWS the adopted document', () => {
        expect(adopt(preset('procgen_maze/AP_1/AP_1_rules.json')).mode).toBe('topDown');
    });
});

describe('_handoffAnswer — the three things a handed-over document can be', () => {
    it('⛓⛓ a SPHERE-GROWN document offers APPEND A SPHERE', () => {
        const doc = preset('procgen_topdown/AP_1/AP_1_rules.json');
        // The premise, measured rather than assumed.
        expect(sphereRebuildRefusal(doc)).toBeNull();
        const said = answerFor(doc);
        expect(said).toContain('APPEND A SPHERE');
        expect(said).toContain('hand-off (the APWorld editor)');
        expect(said).toContain(`${Object.keys(doc.regions['1']).length} source regions`);
    });

    it('⛓⛓ a document that is NOT sphere-grown offers TOP-DOWN, and QUOTES the '
        + 'engine on why it cannot be appended to', () => {
        const doc = preset('procgen_maze/AP_1/AP_1_rules.json');
        const refusal = sphereRebuildRefusal(doc);
        expect(refusal).toBeTruthy();
        const said = answerFor(doc);
        expect(said).toContain('TOP-DOWN FROM THIS');
        // ⛔ The engine's sentence, not a summary of it: "zone world" is ONE of
        //   four reasons and this document's is a different one.
        expect(said).toContain(refusal);
        expect(said).not.toContain('APPEND A SPHERE');
    });

    it('⛓ a document with NO regions for the slot says NOTHING can be built, by '
        + 'name — never silence', () => {
        const said = answerFor({ regions: { 2: { Menu: {} } } });
        expect(said).toContain('NOTHING can be built');
        expect(said).toContain('player 1');
        expect(said).toContain(sphereRebuildRefusal({ regions: { 2: { Menu: {} } } }));
    });

    it('⛔ and an UNREGISTERED substrate is not reported as one that can\'t be read back', () => {
        const doc = structuredClone(preset('concept_maze/AP_1/AP_1_rules.json'));
        doc.procgen_metadata['1'].sphere_tree.nodes[0].substrate = 'not_imported';
        // The refusal must be `getAdapter`'s own sentence, which names the id and
        // the missing import — not the "can't be read back" one, which would send a reader
        // looking for a geometry problem that does not exist.
        const refusal = sphereRebuildRefusal(doc);
        expect(refusal).toContain("no substrate registered for id 'not_imported'");
        expect(refusal).not.toContain('read back');
        expect(answerFor(doc)).toContain('TOP-DOWN FROM THIS');
    });
});

/**
 * ⛓⛓⛓ PRESET SIDECARS M1 — **THE ANSWER NAMES THE SLOT IT CAME FROM, AND
 * SPEAKS ABOUT THE SLOT THE ROUTES BUILD.** The hub's door publishes the slot
 * it had selected (`player`); both of this panel's routes build
 * `HANDOFF_REALISED_SLOT` whatever it is. So a hand-off from another slot is
 * NAMED first, with its own region count, and everything after it is about
 * the built slot — an answer that counted slot 3's regions would describe a
 * world the buttons do not build.
 *
 * ⛓ Every count is read off the fixture here, never typed; the slot that
 * differs is PICKED off the document (the first slot whose region count is
 * not the built slot's), so the row can tell the two counts apart.
 */
describe('_handoffAnswer — the carried slot (M1)', () => {
    const FOUR = 'multiworld/AP_05594871498841892311/AP_05594871498841892311_rules.json';
    const regionsIn = (doc, slot) => Object.keys(doc.regions?.[slot] ?? {}).length;
    const otherSlot = (doc) => Object.keys(doc.regions).find(
        (s) => s !== HANDOFF_REALISED_SLOT && regionsIn(doc, s) !== regionsIn(doc, HANDOFF_REALISED_SLOT));

    it('⛓⛓ a hand-off from ANOTHER slot names that slot and its count first, then '
        + 'answers about the built slot', () => {
        const doc = preset(FOUR);
        const slot = otherSlot(doc);
        // premise: the fixture has a slot whose count differs from the built slot's
        expect(slot).toBeTruthy();
        const said = answerFor(doc, undefined, slot);
        expect(said).toContain(`sent from player ${slot} (${regionsIn(doc, slot)} source regions)`);
        expect(said).toContain(`build player slot ${HANDOFF_REALISED_SLOT} only`);
        expect(said).toContain(`TOP-DOWN FROM THIS (${regionsIn(doc, HANDOFF_REALISED_SLOT)} source regions)`);
        // ⛔ never the carried slot's count as the thing top-down builds
        expect(said).not.toContain(`TOP-DOWN FROM THIS (${regionsIn(doc, slot)} source regions)`);
        // the refusal is the BUILT slot's, quoted
        expect(said).toContain(sphereRebuildRefusal(doc, { playerId: HANDOFF_REALISED_SLOT }));
    });

    it('⛓ no slot carried, or the built slot itself (string or number) ⇒ the sentence '
        + 'without the lead', () => {
        const doc = preset(FOUR);
        const plain = answerFor(doc);
        expect(plain.startsWith('Adopted hand-off (the APWorld editor): TOP-DOWN FROM THIS')).toBe(true);
        expect(answerFor(doc, undefined, HANDOFF_REALISED_SLOT)).toBe(plain);
        expect(answerFor(doc, undefined, Number(HANDOFF_REALISED_SLOT))).toBe(plain);
        expect(plain).not.toContain('sent from player');
    });

    it('⛓ a per-player export that carries ONLY its own slot says nothing can be built '
        + 'for the built slot — and still names where it came from', () => {
        const doc = preset('multiworld/AP_05594871498841892311/AP_05594871498841892311_P3_rules.json');
        const slot = String(doc.playerId);
        expect(regionsIn(doc, HANDOFF_REALISED_SLOT)).toBe(0);
        const said = answerFor(doc, undefined, slot);
        expect(said).toContain(`sent from player ${slot} (${regionsIn(doc, slot)} source regions)`);
        expect(said).toContain('NOTHING can be built');
        expect(said).toContain(`no regions for player ${HANDOFF_REALISED_SLOT}`);
    });

    it('⛓ the adoption hands the carried slot to the answer', () => {
        const doc = preset(FOUR);
        const slot = otherSlot(doc);
        const ctx = adopt(doc, 'the APWorld editor', slot);
        expect(ctx.message).toBe(answerFor(doc, undefined, slot));
        expect(ctx.message).toContain(`sent from player ${slot}`);
    });
});

/**
 * ⛓⛓ M1 — **THE TOP-DOWN ANSWER NAMES ITS COST**: `layoutTopDown` never reads a
 * sidecar, so the payloads handed over are regenerated. ⛔ The sphere answer
 * does not change (appending keeps the payloads), and the hub's door says the
 * same two things — its note is typed in `documentKeys.js` (that module
 * imports no panel), so it is held to this module's constants HERE.
 */
describe('_handoffAnswer — the cost of the top-down route (M1)', () => {
    it('⛓⛓ TOP-DOWN FROM THIS carries the cost clause', () => {
        const said = answerFor(preset('procgen_maze/AP_1/AP_1_rules.json'));
        expect(said).toContain('TOP-DOWN FROM THIS');
        expect(said).toContain(HANDOFF_TOPDOWN_COST);
    });

    it('⛔ the sphere answer carries no cost clause and no lead', () => {
        const doc = preset('procgen_topdown/AP_1/AP_1_rules.json');
        const said = answerFor(doc, undefined, HANDOFF_REALISED_SLOT);
        expect(said).toContain('APPEND A SPHERE');
        expect(said).not.toContain(HANDOFF_TOPDOWN_COST);
        expect(said).not.toContain('sent from player');
        expect(said).toBe(answerFor(doc));
    });

    it('⛓ the hub\'s Regenerate door agrees: it names the built slot and REGENERATES', () => {
        const note = DOCUMENT_KEY_EDITORS.procgen_metadata.regionDoor.note;
        expect(note).toContain(`player slot ${HANDOFF_REALISED_SLOT} only`);
        expect(note).toContain('REGENERATES');
        expect(HANDOFF_TOPDOWN_COST).toContain('REGENERATES');
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ APWORLD SUBSTRATE CHANGE R1 — the Parameters section after the split
 * ══════════════════════════════════════════════════════════════════════
 *
 * R1 moved WHO DRAWS the Parameters section's region half (the shared
 * `procgenCore/regionGenerationForm.js`) and retired the three substrate
 * hooks' private `fieldRow`/`numberField` copies. The law of that slice is
 * BYTE-INERT on the pipeline: the same controls, bound to the same bag keys,
 * clamping the same way. These rows hold it against fixtures CAPTURED at the
 * start HEAD `9ab1459239` (before the first edit), by the same fake document
 * and the same probes as below — so a row here compares today's DOM with
 * yesterday's, never with a restatement of today's code.
 *
 * ⛔ There is no jsdom in this repo. `fakeDocument` records attribute-like
 * property sets in SET ORDER (a real element's attribute list order) and
 * keeps value/checked/disabled as properties; `serialize` prints the tree as
 * an outerHTML-like string with the properties in braces.
 */
const ATTR_PROPS = { className: 'class', title: 'title', type: 'type', min: 'min', max: 'max',
    step: 'step', placeholder: 'placeholder' };
const STATE_PROPS = ['value', 'checked', 'disabled'];
function makeElement(tag) {
    const attrs = new Map();
    const props = {};
    const el = {
        tagName: tag.toUpperCase(), children: [], parent: null, listeners: {}, _text: '',
        style: {}, dataset: {}, attrs, props,
        appendChild(child) {
            if (child.parent) child.remove();
            child.parent = el; el.children.push(child); return child;
        },
        remove() {
            if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1);
            el.parent = null;
        },
        addEventListener(type, h) { (el.listeners[type] ??= []).push(h); },
        fire(type) { for (const h of el.listeners[type] ?? []) h({ target: el }); },
    };
    for (const [prop, name] of Object.entries(ATTR_PROPS)) {
        Object.defineProperty(el, prop, {
            get: () => attrs.get(name) ?? '',
            set: (v) => attrs.set(name, String(v)),
        });
    }
    for (const p of STATE_PROPS) {
        Object.defineProperty(el, p, {
            get: () => props[p] ?? (p === 'value' ? '' : false),
            set: (v) => { props[p] = p === 'value' ? String(v) : !!v; },
        });
    }
    Object.defineProperty(el, 'textContent', {
        get: () => el._text + el.children.map((c) => c.textContent).join(''),
        set: (v) => { el._text = String(v); el.children.length = 0; },
    });
    return el;
}
function withFakeDocument(fn) {
    const saved = globalThis.document;
    globalThis.document = {
        createElement: makeElement,
        createTextNode: (t) => ({ nodeType: 3, textContent: String(t), remove() {} }),
    };
    try { return fn(); } finally { globalThis.document = saved; }
}
function serialize(el) {
    if (el.nodeType === 3) return el.textContent;
    const tag = el.tagName.toLowerCase();
    const a = [...el.attrs].map(([k, v]) => ` ${k}="${v}"`).join('');
    const d = Object.entries(el.dataset).map(([k, v]) => ` data-${k}="${v}"`).join('');
    const s = Object.keys(el.style).length ? ` style="${JSON.stringify(el.style)}"` : '';
    const p = Object.keys(el.props).length
        ? `{${Object.entries(el.props).map(([k, v]) => `${k}=${v}`).join(',')}}` : '';
    return `<${tag}${a}${d}${s}${p}>${el._text}${el.children.map(serialize).join('')}</${tag}>`;
}
const descendants = (el) => (el.children ?? []).flatMap((c) => [c, ...descendants(c)]);
const controls = (el) => descendants(el).filter((c) => c.tagName === 'INPUT' || c.tagName === 'SELECT');
/** Move one control off its current value, the way a person would. */
function perturb(c) {
    if (c.type === 'checkbox') { c.checked = !c.checked; return; }
    if (c.tagName === 'SELECT') {
        const opts = c.children.filter((o) => !o.disabled).map((o) => o.value);
        c.value = opts.find((v) => v !== c.value) ?? c.value;
        return;
    }
    c.value = '7';
}
/** What each number box is typed in the behaviour probe. */
const PROBES = ['', '-3', '0', '2.7', '0.5', '99', 'abc'];

// ⛓ CAPTURED at `9ab1459239` (the R1 start HEAD) — do not edit by hand. The
// hook renders are the substrate's `renderProcgenParams` on its own
// `defaultProcgenParams` (the maze twice: hazards on, and off); the behaviour
// rows are, per control, [typed, bag keys that moved off the defaults, the
// box afterwards, onChange calls]; the key lists are every bag key a
// Parameters-section control writes, per mode, with maze + bounce (+ runner,
// until its deletion in Cloudberry P4b) active and hazards on (so the maze's sub-fields are drawn).
// ⛓ RE-RECORDED by CONTENT SETS HAZ-2 (2026-12-06; ⚖ the maintainer 2026-12-05 Q1/Q2/Q4): "hazards on" is now the
// world naming the hazards pack (`exists: ['hazards']`). The whole delta: the hazard row is the hazards-pack
// shortcut (its label, its title and the checkbox's class), the *Allow wall overlap* row is gone, its
// `hazardWallOverlapAllowed` and the old `enableHazards` keys left every key list, and the maze-on toggle row
// records `{}` (unticking DELETES `exists`, which this probe's "moved" filter cannot show; the shortcut's own rows
// in `mazeRoomLibrary.test.js` hold the write). The four section hashes moved for exactly those rows.
const HOOKS_BEFORE_R1 = Object.freeze({
    'maze-on': "<div><div class=\"procgen-pipeline-field\"><label title=\"Names the \"hazards\" pack under what exists: maze rooms get moving hazards (2/3/5-tile lines, 4/8-tile loops), each kept only where every exit and item stays reachable by waiting\">Hazards (the hazards pack)</label><input type=\"checkbox\" class=\"procgen-pipeline-hazards-pack\"{checked=true}></input></div><div class=\"procgen-pipeline-hazard-fields\"><div class=\"procgen-pipeline-field\"><label title=\"Target hazard count for each region (0 disables)\">Hazards per region</label><input type=\"number\" min=\"0\" step=\"1\"{value=3}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Stop early after this many failed placement attempts in a row\">Max consecutive fails</label><input type=\"number\" min=\"1\" step=\"1\"{value=10}></input></div></div></div>",
    'maze-off': "<div><div class=\"procgen-pipeline-field\"><label title=\"Names the \"hazards\" pack under what exists: maze rooms get moving hazards (2/3/5-tile lines, 4/8-tile loops), each kept only where every exit and item stays reachable by waiting\">Hazards (the hazards pack)</label><input type=\"checkbox\" class=\"procgen-pipeline-hazards-pack\"{checked=false}></input></div></div>",
    'bounce': "<div><div class=\"procgen-pipeline-field\"><label title=\"What falling off the level bottom does. Routing never depends on it — every non-start region has a real back portal.\">Fall behavior</label><select{value=current}><option{value=current}>Restart current region</option><option{value=previous}>Return to previous region</option><option{value=start,disabled=true}>Return to starting region (v2)</option></select></div><div class=\"procgen-pipeline-field\"><label title=\"Logic-affecting: access rules derive from the profile's physics, and the profile is stamped into every bounce payload so the world plays under the constants it was generated with. dj is provisional until probe calibration.\">Physics profile</label><select{value=dj}><option{value=dj}>Doodle Jump (measured, 20Hz)</option><option{value=experimental}>Experimental (original model)</option></select></div><div><div class=\"procgen-pipeline-field\"><label title=\"Wrap-ring width in px. 240 is DJ-authentic and fits two simultaneous branches; three need ≥318.\">Braid width</label><input type=\"number\" min=\"0\" step=\"1\"{value=240}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Per-row horizontal meander in px (clamped to ~one hop's reach). 0 = straight lanes.\">Max jitter</label><input type=\"number\" min=\"0\" step=\"1\"{value=40}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Extra plain climb rows added per region AFTER the logic-gating content (sphere-growth / gated braid only). Spread across the gate segments to make levels taller and lift the hardest exit to the summit. 0 = minimal gated chain.\">Platform rows</label><input type=\"number\" min=\"0\" step=\"1\"{value=0}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Per-eligible-platform probability (0–1) of a blue platform (moving, full-width sweep; 1-lane rows only). Capped per level so the reachability check stays fast.\">Blue chance</label><input type=\"number\" min=\"0\" step=\"0.01\" max=\"1\"{value=0.3}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Per-eligible-platform probability (0–1) of a brown platform (breaks on landing; terminal only — a pre-merge branch or the top). Capped per level.\">Brown chance</label><input type=\"number\" min=\"0\" step=\"0.01\" max=\"1\"{value=0.3}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Per-eligible-platform probability (0–1) of a spring (1-lane rows; launches higher, so the gap above grows to the spring window).\">Spring chance</label><input type=\"number\" min=\"0\" step=\"0.01\" max=\"1\"{value=0.3}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Per-eligible-platform probability (0–1) of a jetpack (1-lane rows). Launches FAR higher — under dj the gap is ~6200px, making very tall levels. Default 0.\">Jetpack chance</label><input type=\"number\" min=\"0\" step=\"0.01\" max=\"1\"{value=0}></input></div><div class=\"procgen-pipeline-field\"><label title=\"Per-extra-row probability (0–1) of a decorative 2-wide fork/merge beside the gated spine (sphere growth). Adds companion platforms BEYOND the platform-rows target; the terminal merge branch breaks at Brown chance. Default 0.\">Fork chance</label><input type=\"number\" min=\"0\" step=\"0.01\" max=\"1\"{value=0}></input></div></div></div>",
});
const BEHAVIOUR_BEFORE_R1 = Object.freeze({
    'maze-on': [
        [["", {}, "", 1]],
        [["", {"hazardCount": 0}, "", 1], ["-3", {"hazardCount": 0}, "-3", 1], ["0", {"hazardCount": 0}, "0", 1], ["2.7", {"hazardCount": 2}, "2.7", 1], ["0.5", {"hazardCount": 0}, "0.5", 1], ["99", {"hazardCount": 99}, "99", 1], ["abc", {"hazardCount": 0}, "abc", 1]],
        [["", {"hazardMaxConsecutiveFails": 1}, "", 1], ["-3", {"hazardMaxConsecutiveFails": 1}, "-3", 1], ["0", {"hazardMaxConsecutiveFails": 1}, "0", 1], ["2.7", {"hazardMaxConsecutiveFails": 2}, "2.7", 1], ["0.5", {"hazardMaxConsecutiveFails": 1}, "0.5", 1], ["99", {"hazardMaxConsecutiveFails": 99}, "99", 1], ["abc", {"hazardMaxConsecutiveFails": 1}, "abc", 1]],
    ],
    'maze-off': [
        [["", {"exists": ["hazards"]}, "", 1]],
    ],
    'bounce': [
        [["", {"bounceFallBehavior": "previous"}, "previous", 1]],
        [["", {"bouncePhysicsProfile": "experimental"}, "experimental", 1]],
        [["", {"bounceBraidWidth": 0}, "0", 1], ["-3", {}, "240", 1], ["0", {"bounceBraidWidth": 0}, "0", 1], ["2.7", {"bounceBraidWidth": 2.7}, "2.7", 1], ["0.5", {"bounceBraidWidth": 0.5}, "0.5", 1], ["99", {"bounceBraidWidth": 99}, "99", 1], ["abc", {}, "240", 1]],
        [["", {"bounceJitter": 0}, "0", 1], ["-3", {}, "40", 1], ["0", {"bounceJitter": 0}, "0", 1], ["2.7", {"bounceJitter": 2.7}, "2.7", 1], ["0.5", {"bounceJitter": 0.5}, "0.5", 1], ["99", {"bounceJitter": 99}, "99", 1], ["abc", {}, "40", 1]],
        [["", {}, "0", 1], ["-3", {}, "0", 1], ["0", {}, "0", 1], ["2.7", {"bouncePlatformRows": 2.7}, "2.7", 1], ["0.5", {"bouncePlatformRows": 0.5}, "0.5", 1], ["99", {"bouncePlatformRows": 99}, "99", 1], ["abc", {}, "0", 1]],
        [["", {"bounceBlueChance": 0}, "0", 1], ["-3", {}, "0.3", 1], ["0", {"bounceBlueChance": 0}, "0", 1], ["2.7", {"bounceBlueChance": 1}, "1", 1], ["0.5", {"bounceBlueChance": 0.5}, "0.5", 1], ["99", {"bounceBlueChance": 1}, "1", 1], ["abc", {}, "0.3", 1]],
        [["", {"bounceBrownChance": 0}, "0", 1], ["-3", {}, "0.3", 1], ["0", {"bounceBrownChance": 0}, "0", 1], ["2.7", {"bounceBrownChance": 1}, "1", 1], ["0.5", {"bounceBrownChance": 0.5}, "0.5", 1], ["99", {"bounceBrownChance": 1}, "1", 1], ["abc", {}, "0.3", 1]],
        [["", {"bounceSpringChance": 0}, "0", 1], ["-3", {}, "0.3", 1], ["0", {"bounceSpringChance": 0}, "0", 1], ["2.7", {"bounceSpringChance": 1}, "1", 1], ["0.5", {"bounceSpringChance": 0.5}, "0.5", 1], ["99", {"bounceSpringChance": 1}, "1", 1], ["abc", {}, "0.3", 1]],
        [["", {}, "0", 1], ["-3", {}, "0", 1], ["0", {}, "0", 1], ["2.7", {"bounceJetpackChance": 1}, "1", 1], ["0.5", {"bounceJetpackChance": 0.5}, "0.5", 1], ["99", {"bounceJetpackChance": 1}, "1", 1], ["abc", {}, "0", 1]],
        [["", {}, "0", 1], ["-3", {}, "0", 1], ["0", {}, "0", 1], ["2.7", {"bounceForkChance": 1}, "1", 1], ["0.5", {"bounceForkChance": 0.5}, "0.5", 1], ["99", {"bounceForkChance": 1}, "1", 1], ["abc", {}, "0", 1]],
    ],
});
const PARAMETER_KEYS_BEFORE_R1 = Object.freeze({
    gridGrowth: [
        'asymmetricExits', 'bounceBlueChance', 'bounceBraidWidth', 'bounceBrownChance', 'bounceFallBehavior',
        'bounceForkChance', 'bounceJetpackChance', 'bounceJitter', 'bouncePhysicsProfile', 'bouncePlatformRows',
        'bounceSpringChance', 'enableLoopMode', 'gridHeight', 'gridWidth', 'hazardCount',
        'hazardMaxConsecutiveFails', 'maxItemsPerRegion', 'regionHeight',
        'regionWidth', 'regionXpEffect', 'seed', 'stopOnPoolEmpty',
    ],
    sphereGrowth: [
        'bounceBlueChance', 'bounceBraidWidth', 'bounceBrownChance', 'bounceFallBehavior', 'bounceForkChance',
        'bounceJetpackChance', 'bounceJitter', 'bouncePhysicsProfile', 'bouncePlatformRows',
        'bounceSpringChance', 'enableLoopMode', 'fillerCount', 'hazardCount',
        'hazardMaxConsecutiveFails', 'maxItemsPerRegion', 'regionHeight',
        'regionWidth', 'regionXpEffect', 'revisitPercent', 'seed', 'sphereCount', 'spheresPerBatch',
    ],
    shuffledSpiral: [
        'bounceBlueChance', 'bounceBraidWidth', 'bounceBrownChance', 'bounceFallBehavior', 'bounceForkChance',
        'bounceJetpackChance', 'bounceJitter', 'bouncePhysicsProfile', 'bouncePlatformRows',
        'bounceSpringChance', 'enableLoopMode', 'hazardCount', 'hazardMaxConsecutiveFails',
        'maxItemsPerRegion', 'regionHeight', 'regionWidth', 'regionXpEffect',
        'seed',
    ],
    topDown: [
        'bounceBlueChance', 'bounceBraidWidth', 'bounceBrownChance', 'bounceFallBehavior', 'bounceForkChance',
        'bounceJetpackChance', 'bounceJitter', 'bouncePhysicsProfile', 'bouncePlatformRows',
        'bounceSpringChance', 'enableLoopMode', 'gridHeight', 'gridWidth', 'hazardCount',
        'hazardMaxConsecutiveFails', 'maxItemsPerRegion', 'regionHeight',
        'regionWidth', 'regionXpEffect', 'seed',
    ],
});

/**
 * ⛓ TUTORIAL BUGS (2026-10-10) — the maze hook's *Maze rooms play as* row
 * (`mazeArrival`) is NEW after the R1 capture: the R1 pins splice it out (the
 * `withoutConceptsRow` move), and its own rows follow them.
 */
function withoutArrivalRow(el) {
    // ⛓ CONTENT SETS GEN-1 — the *Maze biome* block is newer still, spliced out the same way; its own rows follow.
    el.children = el.children.filter((c) => !String(c.className).includes(MAZE_ARRIVAL_ROW_CLASS)
        && !String(c.className).includes(MAZE_BIOME_ROW_CLASS));
    for (const c of el.children) withoutArrivalRow(c);
    return el;
}

const HOOK_CASES = Object.freeze([
    ['maze-on', 'maze', { exists: ['hazards'] }],
    ['maze-off', 'maze', {}],
    ['bounce', 'bounce', {}],
]);

describe('R1 — the substrate hooks draw with the shared helpers exactly as their own copies did', () => {
    it.each(HOOK_CASES)('⛓ %s renders the captured fixture DOM (captured at the start HEAD)', (name, id, extra) => {
        const entry = substrateRegistry.get(id);
        const html = withFakeDocument(() => serialize(withoutArrivalRow(entry.renderProcgenParams({
            params: { ...entry.defaultProcgenParams, ...extra }, onChange: () => {},
        }))));
        expect(html).toBe(HOOKS_BEFORE_R1[name]);
    });

    it.each(HOOK_CASES)('⛓ %s clamps, writes and calls onChange as the captured fixture did', (name, id, extra) => {
        const entry = substrateRegistry.get(id);
        const bag = () => ({ ...entry.defaultProcgenParams, ...extra });
        const rows = withFakeDocument(() => {
            const n = controls(withoutArrivalRow(entry.renderProcgenParams({ params: bag(), onChange: () => {} }))).length;
            const out = [];
            for (let i = 0; i < n; i++) {
                const probes = [];
                for (const typed of PROBES) {
                    const b = bag();
                    let calls = 0;
                    const c = controls(withoutArrivalRow(entry.renderProcgenParams({ params: b, onChange: () => { calls += 1; } })))[i];
                    if (c.type !== 'number') {
                        if (typed !== '') continue;
                        perturb(c);
                    } else {
                        c.value = typed;
                    }
                    c.fire('change');
                    const moved = Object.fromEntries(Object.entries(b).filter(([k, v]) => bag()[k] !== v));
                    probes.push([typed, moved, c.value, calls]);
                }
                out.push(probes);
            }
            return out;
        });
        expect(rows).toEqual(BEHAVIOUR_BEFORE_R1[name]);
    });
});

/**
 * ⛓ CONCEPT LIBRARY T1 — the concept-list row (`_renderConceptsField`) is NEW
 * after the R1 capture, so the two R1 pins below splice it out (the same move
 * as `unwrapForms`) and hold the rest of the section to its fixture; its own
 * rows are the `concept list` suite after them.
 */
function withoutConceptsRow(el) {
    el.children = el.children.filter((c) => c.className !== 'procgen-pipeline-field procgen-pipeline-concepts');
    return el;
}

/**
 * ⛓ CONTENT SETS R3 — the *Content set* row is NEW after the R1 capture: the
 * same splice, and its own rows are the `content picker` suite.
 */
function withoutContentRow(el) {
    el.children = el.children.filter((c) => c.className !== CONTENT_FIELD_CLASS);
    return el;
}

/**
 * ⛓ DISCOVERY × LOOPS (2026-10-18) — the *Discovery mode* row is NEW after the
 * R1 capture: the same splice, and its own rows are the `Discovery mode` suite.
 */
const DISCOVERY_ROW_CLASS = 'procgen-pipeline-field procgen-pipeline-discovery-mode';
function withoutDiscoveryRow(el) {
    el.children = el.children.filter((c) => c.className !== DISCOVERY_ROW_CLASS);
    return el;
}

describe('R1 — the Parameters section binds the same bag keys it bound before the split', () => {
    it.each(Object.keys(PARAMETER_KEYS_BEFORE_R1))('⛓ %s: every control\'s key, against the captured fixture', (mode) => {
        const written = new Set();
        const bag = { ...panelDefaultParams(), exists: ['hazards'] };
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = new Proxy(bag, { set(t, k, v) { written.add(k); t[k] = v; return true; } });
        ctx._activeSubstrateDict = () => ({ maze: 1, bounce: 1 });
        ctx._saveToLocalStorage = () => {};
        ctx._handEditedGridKeys = new Set();
        withFakeDocument(() => {
            for (const c of controls(withoutDiscoveryRow(withoutArrivalRow(withoutContentRow(withoutConceptsRow(ctx._renderParams())))))) { perturb(c); c.fire('change'); }
        });
        expect([...written].sort()).toEqual(PARAMETER_KEYS_BEFORE_R1[mode]);
        // ⛓ F1: a changed grid control records its key as hand-edited (a
        // top-down save keeps only those); no other control does.
        expect([...ctx._handEditedGridKeys].sort())
            .toEqual(PARAMETER_KEYS_BEFORE_R1[mode].filter((k) => k === 'gridWidth' || k === 'gridHeight'));
    });
});

/**
 * ⛓ The WHOLE Parameters section, not only its keys: the serialised DOM per
 * mode, with each per-substrate `procgen-region-generation-form` wrapper
 * spliced out (R1 adds that one element per active substrate and nothing
 * else), hashed. CAPTURED at the start HEAD `9ab1459239` by the same fake
 * document; the wrapper's own rows are `regionGenerationForm.test.js`'s.
 * ⛓ `topDown` RE-RECORDED by PROCGEN PIPELINE PRESETS C2 (2026-09-30): its grid
 * inputs' `max` moved 10 → `TOPDOWN_GRID_INPUT_MAX` by design. With that
 * constant set back to 10 the R1 capture `666aeec3…` held — the attribute is
 * the whole delta.
 * ⛓ ALL FOUR RE-RECORDED by Cloudberry P4b (2026-11-02): the runner substrate
 * (and its form) was deleted, so the active set is maze + bounce. CONTROL: at
 * the parent tree `b9512ad4a7` (runner still registered) the same render with
 * `{ maze: 1, bounce: 1 }` active gave exactly these four hashes — the delete
 * changes nothing in the section but runner's own form. The key lists above
 * lost exactly the `runner*` keys, and the runner hook/behaviour fixtures went
 * with the hook.
 */
const PARAMETERS_SECTION_SHA256_BEFORE_R1 = Object.freeze({
    gridGrowth: 'eba7fd1fbf5e1877c53a5c29ff557aa033030c7ac4787bad7f8a83a693c2667b',
    sphereGrowth: 'ad4d542c2479aad975004084a9a828c44b806ccdba7fe275127352ad0d0dbc79',
    shuffledSpiral: '442333bd6261a18430d464c69372ab31d244759e128e75a72ef1b74549447565',
    topDown: 'b554d9ce6415a8f46f82e957b08fece1da7716a938a29b2804c8a47f912d038d',
});
/**
 * ⛓ TUTORIAL CATALOGUE C2 (2026-10-10) — each number box now carries
 * `data-param-key` (the bag key it edits; a handle for the tutorials' steps).
 * It is NEW after the R1 capture, so the pins drop it and hold the rest of
 * the section to its fixture; that it names the key is asserted below.
 */
/** maze-one-way-doors (2026-12-20) reworded one tooltip after the capture: [the captured words, today's]. */
const ASYMMETRIC_EXITS_TOOLTIP = Object.freeze(['How to reconcile one-way exits created by cross-branch stitching.',
    'How to handle a door between two rooms that only works one way. If the way back would be in a maze room, the one-way '
    + 'door is always removed.']);
function withoutParamKeys(el) {
    delete el.dataset?.paramKey;
    for (const c of el.children ?? []) withoutParamKeys(c);
    return el;
}
function unwrapForms(el) {
    el.children = el.children.flatMap((c) => (c.className === 'procgen-region-generation-form'
        ? c.children.map(unwrapForms) : [unwrapForms(c)]));
    return el;
}

describe('R1 — the Parameters section draws the DOM it drew before the split', () => {
    it.each(Object.keys(PARAMETERS_SECTION_SHA256_BEFORE_R1))('⛓ %s: the section\'s serialised DOM hash is the captured fixture', (mode) => {
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = { ...panelDefaultParams(), exists: ['hazards'] };
        ctx._activeSubstrateDict = () => ({ maze: 1, bounce: 1 });
        ctx._saveToLocalStorage = () => {};
        const html = withFakeDocument(() => serialize(withoutParamKeys(unwrapForms(withoutDiscoveryRow(withoutArrivalRow(withoutContentRow(withoutConceptsRow(ctx._renderParams()))))))));
        const [captured, today] = ASYMMETRIC_EXITS_TOOLTIP;
        expect(html.split(today).length - 1).toBe(mode === 'gridGrowth' ? 1 : 0);
        expect(createHash('sha256').update(html.replace(today, captured)).digest('hex')).toBe(PARAMETERS_SECTION_SHA256_BEFORE_R1[mode]);
    });

    it.each(Object.keys(PARAMETERS_SECTION_SHA256_BEFORE_R1))('⛓ %s: every number box names the bag key it edits (data-param-key)', (mode) => {
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = { ...panelDefaultParams(), exists: ['hazards'] };
        ctx._activeSubstrateDict = () => ({ maze: 1 });
        ctx._saveToLocalStorage = () => {};
        ctx._handEditedGridKeys = new Set();
        withFakeDocument(() => {
            const boxes = controls(ctx._renderParams()).filter((c) => c.type === 'number' && c.dataset.paramKey);
            expect(boxes.map((b) => b.dataset.paramKey)).toContain('seed');
            for (const b of boxes) {
                b.value = '3';
                b.fire('change');
                expect(ctx.params[b.dataset.paramKey]).toBe(3);
            }
        });
    });
});

describe('DISCOVERY × LOOPS — the *Discovery mode* select (`params.discoveryMode`)', () => {
    it.each(Object.keys(PARAMETERS_SECTION_SHA256_BEFORE_R1))('%s: ONE row, follow/on/off, "Same as loop mode" by default; choosing writes the bag key', (mode) => {
        expect(panelDefaultParams().discoveryMode).toBe('follow');
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = { ...panelDefaultParams() };
        ctx._activeSubstrateDict = () => ({ maze: 1 });
        let saves = 0;
        ctx._saveToLocalStorage = () => { saves += 1; };
        ctx._handEditedGridKeys = new Set();
        withFakeDocument(() => {
            const rows = ctx._renderParams().children.filter((c) => c.className === DISCOVERY_ROW_CLASS);
            expect(rows).toHaveLength(1);
            const [select] = controls(rows[0]);
            expect(select.dataset.paramKey).toBe('discoveryMode');
            expect(select.children.map((o) => o.value)).toEqual(['follow', 'on', 'off']);
            expect(select.value).toBe('follow');
            select.value = 'off';
            select.fire('change');
        });
        expect(ctx.params.discoveryMode).toBe('off');
        expect(saves).toBe(1);
    });
});

describe('TUTORIAL BUGS — *Maze rooms play as* (`mazeArrival`) on the maze hook', () => {
    it('one select, zone by default; choosing regions writes mazeArrival and calls onChange', () => {
        const entry = substrateRegistry.get('maze');
        expect(entry.defaultProcgenParams.mazeArrival).toBe('zone');
        const bag = { ...entry.defaultProcgenParams };
        let calls = 0;
        withFakeDocument(() => {
            const wrap = entry.renderProcgenParams({ params: bag, onChange: () => { calls += 1; } });
            const rows = wrap.children.filter((c) => String(c.className).includes(MAZE_ARRIVAL_ROW_CLASS));
            expect(rows).toHaveLength(1);
            const [select] = controls(rows[0]);
            expect(select.dataset.paramKey).toBe('mazeArrival');
            expect(select.children.map((o) => o.value)).toEqual(['zone', 'region']);
            expect(select.value).toBe('zone');
            select.value = 'region';
            select.fire('change');
        });
        expect(bag.mazeArrival).toBe('region');
        expect(calls).toBe(1);
    });
});

describe('CONTENT SETS GEN-1 — *Maze biome* (`mazeBiome`, `tileKinds`) on the maze hook', () => {
    const biomeBlock = (wrap) => wrap.children.find((c) => String(c.className).includes(MAZE_BIOME_ROW_CLASS));
    const buttons = (el) => (el.children ?? []).flatMap((c) => [...(c.tagName === 'BUTTON' ? [c] : []), ...buttons(c)]);

    it('one row, classic, by default, and nothing written until it is edited; picking scattered writes the id and shows its three numbers', () => {
        const entry = substrateRegistry.get('maze');
        const bag = { ...entry.defaultProcgenParams };
        let calls = 0;
        withFakeDocument(() => {
            const block = biomeBlock(entry.renderProcgenParams({ params: bag, onChange: () => { calls += 1; } }));
            let [select, ...rest] = controls(block);
            expect(rest).toEqual([]);
            expect(select.dataset.paramKey).toBe('mazeBiome');
            expect(select.value).toBe('classic');
            expect(select.children.map((o) => o.value)).toContain('scattered');
            expect('mazeBiome' in bag).toBe(false);
            select.value = 'scattered';
            select.fire('change');
            expect(bag.mazeBiome).toBe('scattered');
            const numbers = controls(block).filter((c) => c.type === 'number');
            expect(numbers.map((c) => c.dataset.paramKey)).toEqual(['tileKinds.percent', 'tileKinds.cap', 'tileKinds.min']);
            expect(numbers.map((c) => c.value)).toEqual(['5', '8', '1']);
            numbers[1].value = '99';
            numbers[1].fire('change');
            expect(bag.tileKinds).toEqual({ cap: 32 });
            [select] = controls(block);
            expect(select.value).toBe('scattered');
        });
        expect(calls).toBe(2);
    });

    it('+ biome makes a mix (each row a biome and a weight); − takes a row out; one row left is the single id', () => {
        const entry = substrateRegistry.get('maze');
        const bag = { ...entry.defaultProcgenParams };
        withFakeDocument(() => {
            const block = biomeBlock(entry.renderProcgenParams({ params: bag, onChange: () => {} }));
            buttons(block).find((b) => b.textContent === '+ biome').fire('click');
            expect(bag.mazeBiome).toEqual([{ id: 'classic', weight: 1 }, { id: mazeBiomeRows(bag)[1].id, weight: 1 }]);
            const weight = controls(block).find((c) => c.type === 'number');
            weight.value = '3';
            weight.fire('change');
            expect(bag.mazeBiome[0]).toEqual({ id: 'classic', weight: 3 });
            buttons(block).find((b) => b.textContent === '−').fire('click');
            expect(typeof bag.mazeBiome).toBe('string');
        });
    });
});

describe('CONCEPT LIBRARY T1 — the concept list (`params.concepts`) on the Parameters section', () => {
    const conceptsRow = (section) => section.children
        .filter((c) => c.className === 'procgen-pipeline-field procgen-pipeline-concepts');
    it.each(Object.keys(PARAMETERS_SECTION_SHA256_BEFORE_R1))('⛓ %s: ONE row, a box per CONCEPTS id, none ticked by default; ticking writes the ids in table order', (mode) => {
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = { ...panelDefaultParams() };
        ctx._activeSubstrateDict = () => ({ maze: 1 });
        let saves = 0;
        ctx._saveToLocalStorage = () => { saves += 1; };
        withFakeDocument(() => {
            const rows = conceptsRow(ctx._renderParams());
            expect(rows).toHaveLength(1);
            const boxes = controls(rows[0]);
            expect(boxes.map((b) => b.value)).toEqual(Object.keys(CONCEPTS));
            expect(boxes.every((b) => b.checked === false)).toBe(true);
            expect(ctx.params.concepts).toEqual([]);
            const byId = Object.fromEntries(boxes.map((b) => [b.value, b]));
            for (const id of ['water', 'sword']) { byId[id].checked = true; byId[id].fire('change'); }
            expect(ctx.params.concepts).toEqual(['sword', 'water']);
            byId.water.checked = false; byId.water.fire('change');
            expect(ctx.params.concepts).toEqual(['sword']);
            expect(saves).toBe(3);
        });
    });
});

describe('CONTENT SETS R3 — the content picker (`params.content`) on the Parameters section', () => {
    const PACKS_JSON = JSON.parse(readFileSync(new URL('../../packs/packs.json', import.meta.url), 'utf8'));
    const CHOICES = selectableContentPacks(PACKS_JSON);
    const contentRow = (section) => section.children.filter((c) => c.className === CONTENT_FIELD_CLASS);
    const ctxOf = (mode, choices) => {
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = { ...panelDefaultParams() };
        ctx._activeSubstrateDict = () => ({ maze: 1 });
        ctx._contentPackChoices = choices;
        ctx.saves = 0;
        ctx._saveToLocalStorage = () => { ctx.saves += 1; };
        return ctx;
    };

    it('the choices are the packs packs.json\'s content table names, less every declared default pack', () => {
        const named = [...new Set(Object.values(PACKS_JSON.content ?? {}).flat())];
        expect(CHOICES.length).toBeGreaterThan(0);
        expect(CHOICES.map((c) => c.id)).toEqual(named.filter((id) => !substrateRegistry.getAll()
            .some((e) => e.defaultContentPack === id)));
        for (const c of CHOICES) expect(c.title).toBe(PACKS_JSON.packs.find((p) => p.id === c.id).title);
    });

    it.each(Object.keys(PARAMETERS_SECTION_SHA256_BEFORE_R1))('⛓ %s: ONE row after the concepts row, a box per choice, none ticked; ticking writes the ids in the choices\' order', (mode) => {
        const ctx = ctxOf(mode, CHOICES);
        withFakeDocument(() => {
            const section = ctx._renderParams();
            const rows = contentRow(section);
            expect(rows).toHaveLength(1);
            const i = section.children.indexOf(rows[0]);
            expect(section.children[i - 1].className).toBe('procgen-pipeline-field procgen-pipeline-concepts');
            const boxes = controls(rows[0]).filter((b) => !b.value.endsWith(':numbers'));
            expect(boxes.map((b) => b.value)).toEqual(CHOICES.map((c) => c.id));
            expect(boxes.every((b) => b.checked === false)).toBe(true);
            for (const b of [...boxes].reverse()) { b.checked = true; b.fire('change'); }
            expect(ctx.params.content).toEqual(CHOICES.map((c) => c.id));
            boxes[0].checked = false; boxes[0].fire('change');
            expect(ctx.params.content).toEqual(CHOICES.slice(1).map((c) => c.id));
            expect(ctx.saves).toBe(boxes.length + 1);
        });
    });

    it('a pack the world names but the picker does not offer is kept, in front, through a pick', () => {
        const ctx = ctxOf('sphereGrowth', CHOICES);
        ctx.params.content = ['elsewhere'];
        withFakeDocument(() => {
            const [box] = controls(contentRow(ctx._renderParams())[0]);
            box.checked = true; box.fire('change');
        });
        expect(ctx.params.content).toEqual(['elsewhere', CHOICES[0].id]);
    });

    it('a set with numbers of its own has a second box, seen only while the set is ticked: empty at first, gone and cleared with it', () => {
        const [plain, own, other] = [{ id: 'plain', title: 'P' }, { id: 'own', title: 'O', numbersTitle: 'What they change' }, { id: 'other', title: 'Q', numbersTitle: 'X' }];
        const ctx = ctxOf('shuffledSpiral', [plain, own, other]);
        withFakeDocument(() => {
            const draw = () => contentRow(ctx._renderParams())[0];
            const groups = (row) => row.children.filter((c) => c.className === 'procgen-pipeline-content-set');
            const state = (row) => groups(row).map((g) => g.children[1]).map((l) => [l.title, l.hidden, controls(l)[0].checked]);
            const set = (row, value, on) => { const b = controls(row).find((x) => x.value === value); b.checked = on; b.fire('change'); };
            const row = draw();
            expect(state(row)).toEqual([['What they change', true, false], ['X', true, false]]);
            expect(groups(row).map((g) => controls(g).map((b) => b.value))).toEqual([['own', 'own:numbers'], ['other', 'other:numbers']]);
            set(row, 'own', true);
            expect(state(row)[0]).toEqual(['What they change', false, false]);
            expect('numbers' in ctx.params).toBe(false);
            set(row, 'own:numbers', true);
            expect(ctx.params.numbers).toEqual(['own']);
            expect(state(draw())).toEqual([['What they change', false, true], ['X', true, false]]);
            set(row, 'other', true);
            set(row, 'other:numbers', true);
            set(row, 'own', false);
            expect(ctx.params.numbers).toEqual(['other']);
            expect(state(row)[0]).toEqual(['What they change', true, false]);
            set(row, 'own', true);
            expect([state(row)[0], ctx.params.numbers]).toEqual([['What they change', false, false], ['other']]);
            set(row, 'other:numbers', false);
            expect('numbers' in ctx.params).toBe(false);
        });
    });

    it('the packs that say so are the offered ones with a numbers layer, and no other', () => {
        const layers = (id) => JSON.parse(readFileSync(new URL(`../../packs/${id}/pack.json`, import.meta.url), 'utf8')).layers;
        expect(CHOICES.some((c) => c.numbersTitle)).toBe(true);
        for (const c of CHOICES) expect([c.id, !!c.numbersTitle]).toEqual([c.id, 'numbers' in layers(c.id)]);
    });

    it('before the choices load the row draws no box (and asks for them); with none it says so', () => {
        withFakeDocument(() => {
            const asked = [];
            const pending = ctxOf('sphereGrowth', null);
            pending._ensureContentPackChoices = () => asked.push(1);
            expect(controls(contentRow(pending._renderParams())[0])).toEqual([]);
            expect(asked).toHaveLength(1);
            const none = contentRow(ctxOf('sphereGrowth', [])._renderParams())[0];
            expect(controls(none)).toEqual([]);
            expect(none.textContent).toMatch(/none available/);
        });
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ SEEDLING GENERATED G3 — the generator's knobs, from the form to the run
 * ══════════════════════════════════════════════════════════════════════
 *
 * With a generated-room quota active the Parameters section draws that entry's
 * `renderProcgenParams` (R1's shared form), and an edit there must reach the
 * core in EVERY mode. ⛔ MEASURED at G3 W0: the spiral and the grid growth
 * handed every core `regionParams: {}`, so the form drew knobs that reached
 * nothing there; G3 passes the in-mix hooks through (`presetRun.js`
 * `buildSpiralRun` / `buildGridRun`). The entry is registered HERE, after every
 * row above (whose captured fixtures name their own substrates), and read by
 * its exported id.
 */
describe('G3 — a generated-room quota: the knobs are drawn, and an edit reaches the run in every mode', () => {
    /** Where each mode's run carries the regionParams its cores receive. */
    const RUN_REGION_PARAMS = Object.freeze({
        sphereGrowth: (run) => run.config.regionParams,
        shuffledSpiral: (run) => run.config.regionParams,
        topDown: (run) => run.regionParams,
        gridGrowth: (run) => run.grow.regionParams,
    });
    const labelled = (root, text) => descendants(root).find((c) => c.tagName === 'DIV'
        && c.children[0]?.tagName === 'LABEL' && c.children[0].textContent === text)?.children[1] ?? null;

    it.each(Object.keys(RUN_REGION_PARAMS))('⛓⛓ %s: the form is drawn; Obstacle target 2 + Fill shell reach the cores\' regionParams', async (mode) => {
        const { FLASH_SEEDLING_GEN_SUBSTRATE_ID: GEN, DEFAULT_SEEDLING_GEN_PROCGEN_PARAMS } = await import(
            '../flashPanel/flashSeedlingGenLibrary.js');
        const mix = { maze: 1, [GEN]: 1 };
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.mode = mode;
        ctx.params = { ...panelDefaultParams(), ...DEFAULT_SEEDLING_GEN_PROCGEN_PARAMS };
        ctx._activeSubstrateDict = () => mix;
        ctx._saveToLocalStorage = () => {};
        const form = withFakeDocument(() => {
            const section = ctx._renderParams();
            const f = descendants(section).find((c) => c.dataset?.substrateId === GEN);
            const target = labelled(f, 'Obstacle target');
            const fill = labelled(f, 'Fill');
            target.value = '2';
            target.fire('change');
            fill.value = 'shell';
            fill.fire('change');
            return f;
        });
        expect(form.dataset.procgenParams).toBe('drawn');
        expect(descendants(form).some((c) => c.textContent === `${GEN} parameters`)).toBe(true);
        expect(ctx.params).toMatchObject({ seedlingGenObstacleTarget: 2, seedlingGenFill: 'shell' });

        const { run } = buildRunFromState({
            mode, params: ctx.params, scenario: { items: {}, obstacles: {} },
            substrateQuotas: mix, substrateMix: mix,
            substrateMode: mode === 'topDown' || mode === 'gridGrowth' ? 'mix' : 'quotas',
        }, { topDownSource: {} });
        expect(RUN_REGION_PARAMS[mode](run).seedlingGen).toMatchObject({ obstacleTarget: 2, fill: 'shell' });
    });
});

describe('local-storage V1 — a full origin is reported, never a silent success (plan §37.7.5)', () => {
    const quotaError = () => Object.assign(new Error('exceeded the quota'), { name: 'QuotaExceededError' });

    async function withFullStorage(run) {
        const { onStorageWriteFailure } = await import('../../app/core/storageQuota.js');
        const notices = [];
        const off = onStorageWriteFailure((n) => notices.push(n));
        const prev = globalThis.localStorage;
        globalThis.localStorage = {
            length: 0, key: () => null, getItem: () => null, removeItem: () => {},
            setItem: () => { throw quotaError(); },
        };
        try {
            await run(notices);
        } finally {
            off();
            if (prev === undefined) delete globalThis.localStorage;
            else globalThis.localStorage = prev;
        }
    }

    function panel() {
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        ctx.workingLibrary = { entries: [] };
        ctx.warning = '';
        ctx.message = '';
        ctx.renders = 0;
        ctx.render = () => { ctx.renders += 1; };
        return ctx;
    }

    it('a working-library save that does not fit returns false, reports the key and warns it is not saved', async () => {
        await withFullStorage((notices) => {
            const ctx = panel();
            expect(ctx._saveWorkingLibraryToLocalStorage()).toBe(false);
            expect(notices.map((n) => n.key)).toEqual(['procgenPipeline_workingLibrary']);
            expect(ctx.warning).toMatch(/NOT saved/);
        });
    });

    it('a capture on a full origin says "NOT saved" instead of claiming success', async () => {
        const sub = { id: 'lsV1Probe', captureLibraryEntry: () => ({ entry_id: 'e1' }), validateLibraryEntry: () => ({ errors: [] }) };
        const get = vi.spyOn(substrateRegistry, 'get').mockReturnValue(sub);
        try {
            await withFullStorage(() => {
                const ctx = panel();
                ctx._captureRegionToLibrary({ substrate: 'lsV1Probe' });
                expect(ctx.message).toMatch(/in this page only, NOT saved/);
                expect(ctx.warning).toMatch(/NOT saved/);
                expect(ctx.workingLibrary.entries).toHaveLength(1);
            });
        } finally {
            get.mockRestore();
        }
    });

    it('a params save that does not fit reports the key', async () => {
        await withFullStorage((notices) => {
            const ctx = panel();
            Object.assign(ctx, { params: {}, scenario: null, substrateMix: {}, substrateQuotas: {}, substrateMode: null, mode: 'x', activePresetId: null });
            ctx._serializedLibraries = () => [];
            ctx.rootElement = null;
            ctx._saveToLocalStorage({ fromPreset: true });
            expect(notices.map((n) => n.key)).toEqual(['procgenPipeline_params']);
            expect(ctx.message).toMatch(/^ERROR/);
        });
    });
});

describe('a loaded world paints the map but never replaces the panel\'s own generation (tutorial-bugs)', () => {
    it('result stays the generation; the map shows whichever came last', () => {
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        const generation = { grid: 'gen-grid', rulesJson: { seed_name: 'g' }, stats: {} };
        const loaded = { grid: 'loaded-grid', stats: {}, fromLoadedPreset: true };
        ctx.result = generation;
        expect(ctx._mapResult()).toBe(generation);
        // A world load (the rawJsonDataLoaded handler / a hand-off).
        ctx._showLoaded(loaded);
        expect(ctx.result).toBe(generation);           // the exports still have their rulesJson
        expect(ctx.result.rulesJson).toEqual({ seed_name: 'g' });
        expect(ctx._mapResult()).toBe(loaded);         // the map shows the loaded world
        // The next generation takes the map back.
        const next = { grid: 'next-grid', rulesJson: { seed_name: 'n' }, stats: {} };
        ctx.result = next;
        expect(ctx._mapResult()).toBe(next);
        // Clearing the generation does not resurrect the loaded map either.
        ctx.result = null;
        expect(ctx._mapResult()).toBe(null);
    });
});
