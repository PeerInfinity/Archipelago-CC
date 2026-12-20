/**
 * The line that says another pack filled in (⚖ the maintainer 2026-12-19): its words, its numbers, when the panel shows
 * it, and that it stays out of the world.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    describe, it, expect, beforeAll, vi, afterEach,
} from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { buildRunFromState } from './presetRun.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import {
    SPHERE_EDIT_BINDING, appendSphere, deserializeEnvelope, newEnvelope, runStep, runToStep, serializeEnvelope, sphereNodeKey,
} from './sphereSteps.js';
import { fillInSentence, packCountChanges, sphereFillInLine } from './libraryFillIn.js';

const packOf = (f) => parseRegionLibrary(readFileSync(
    fileURLToPath(new URL(`../../region-libraries/demo-${f}-pack.json`, import.meta.url)), 'utf8')).library;
const PACKS = [packOf('maze'), packOf('bounce')];
const ID = PACKS.map((p) => `library:${p.library_id}`);
const ITEMS = {
    key_red: 1, key_blue: 1, 'Right arrow': 1, 'Left arrow': 1, Springs: 1, Jetpacks: 1, 'Blue platforms': 1, 'Brown platforms': 1, victory: 1,
};
/** A finished world of both packs, as the panel keeps it. */
const grown = async (seed) => {
    const { run } = buildRunFromState({
        mode: 'sphereGrowth',
        params: { seed, regionWidth: 8, regionHeight: 8, sphereCount: 4 },
        scenario: { items: ITEMS, obstacles: {} },
        substrateQuotas: {},
        substrateMix: {},
        substrateMode: 'quotas',
    }, { resolvedLibraries: PACKS.map((library) => ({ library, count: 3, source: 'adhoc' })) });
    return runToStep(newEnvelope(run.config), 'compile');
};
/** A copy through the saved form. The panel doesn't save `librarySources` (functions): the next build makes them again. */
const copyOf = (env) => deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope({ ...env, librarySources: null }))));
const filled = (env) => env.nodes.filter((n) => n.filledBy);
const regionOf = (env, n) => env.grow.grid.getRegion(n.cell);

const SUBSTRATE = { [ID[0]]: 'maze', [ID[1]]: 'bounce' };
/** Every place of a pack: the room that stands there is of the pack the record names. */
function recordIsTrue(env) {
    const places = env.nodes.filter((n) => ID.includes(n.substrate));
    expect(places.length).toBeGreaterThan(0);
    for (const n of places) expect(regionOf(env, n).substrate).toBe(SUBSTRATE[n.filledBy ?? n.substrate]);
}

let withFill;
let without;
beforeAll(async () => {
    for (let seed = 1; seed <= 40 && !(withFill && without); seed++) {
        const env = await grown(seed);
        if (filled(env).length > 0) withFill ??= env; else without ??= env;
    }
});

describe('the words', () => {
    it.each([
        ['nothing changed', [], null],
        ['the approved text, word for word', [['Demo Maze Pack', 3, 2], ['Demo Bounce Pack', 1, 2]],
            "Some rooms didn't fit, so other packs filled in: Demo Maze Pack 3 rooms instead of the planned 2, Demo Bounce Pack 1 instead of 2."],
        ['one room in the pack named first, none in the other', [['A', 1, 2], ['B', 0, 1], ['C', 3, 1]],
            "Some rooms didn't fit, so other packs filled in: A 1 room instead of the planned 2, B 0 instead of 1, C 3 instead of 1."],
        ['none in the pack named first', [['A', 0, 2], ['B', 4, 2]],
            "Some rooms didn't fit, so other packs filled in: A 0 rooms instead of the planned 2, B 4 instead of 2."],
    ])('%s', (_, changes, text) => {
        expect(fillInSentence(changes.map(([name, used, planned]) => ({ name, used, planned })))).toBe(text);
    });
});

describe('the numbers', () => {
    const packs = [{ id: 'library:b', name: 'B' }, { id: 'library:a', name: 'A' }];
    const node = (substrate, filledBy) => ({ substrate, ...(filledBy ? { filledBy } : {}) });

    it('count against the plan, in the order the packs were ticked; generated rooms and untouched packs stay out', () => {
        const nodes = [node('maze'), node('library:a', 'library:b'), node('library:a'), node('library:b'), node('library:c')];
        expect(packCountChanges(nodes, [...packs, { id: 'library:c', name: 'C' }]))
            .toEqual([{ name: 'B', used: 2, planned: 1 }, { name: 'A', used: 1, planned: 2 }]);
    });
    it('two fill-ins that cancel out change nothing', () => {
        expect(packCountChanges([node('library:a', 'library:b'), node('library:b', 'library:a')], packs)).toEqual([]);
    });
});

describe('in a grown world', () => {
    it('the record names the pack the room really came from', () => {
        for (const env of [withFill, without]) recordIsTrue(env);
        expect(sphereFillInLine(withFill)).toBe(fillInSentence(packCountChanges(withFill.nodes, ID.map((id, i) => ({ id, name: PACKS[i].name })))));
        expect(sphereFillInLine(withFill)).toMatch(/^Some rooms didn't fit/);
        expect(sphereFillInLine(without)).toBeNull();
    });

    it('it is not in the finished world', () => {
        expect(JSON.stringify(withFill.compile.rulesJson)).not.toContain('filledBy');
    });

    it('saved steps keep it; saved steps from before have none, and load without an error', () => {
        const saved = JSON.parse(JSON.stringify(serializeEnvelope(withFill)));
        expect(sphereFillInLine(deserializeEnvelope(saved))).toBe(sphereFillInLine(withFill));
        for (const n of saved.nodes) delete n.filledBy;
        expect(sphereFillInLine(deserializeEnvelope(saved))).toBeNull();
    });

    it('building the regions again writes the record again, also for a place that is no longer a pack\'s', async () => {
        const env = copyOf(withFill);
        const [n] = filled(env);
        n.substrate = 'maze';
        Object.assign(env, { grow: null, placed: null, librarySources: null, compile: null, batchStart: 0, prevCount: 0, completed: 3 });
        await runStep('regions', env);
        expect(n.filledBy).toBeUndefined();
        expect(regionOf(env, n).substrate).toBe('maze');
    });

    it('a re-roll of a pack room is refused, as before: room and record stay', () => {
        const [n] = filled(withFill);
        const before = [regionOf(withFill, n), n.filledBy];
        expect(() => SPHERE_EDIT_BINDING.reRoll(withFill, { op: 're-roll', region_id: sphereNodeKey(n), n: 1 })).toThrow();
        expect([regionOf(withFill, n), n.filledBy]).toEqual(before);
    });

    it('after Append the whole world is counted', async () => {
        const env = copyOf(withFill);
        await appendSphere(env, { items: ['key_green'] });
        recordIsTrue(env);
        const line = fillInSentence(packCountChanges(env.nodes, ID.map((id, i) => ({ id, name: PACKS[i].name }))));
        expect(sphereFillInLine(env)).toBe(line);
    });
});

describe('in the panel', () => {
    afterEach(() => vi.unstubAllGlobals());
    /** The buttons' section as the panel draws it: every line below the buttons, in order. */
    function lines(env, over = {}) {
        const el = () => ({
            style: {}, dataset: {}, children: [], textContent: '', className: '', classList: { add() {}, toggle() {} }, addEventListener() {}, setAttribute() {},
            appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); },
        });
        vi.stubGlobal('document', { createElement: el, createTextNode: (t) => ({ textContent: t, children: [] }) });
        const ctx = Object.create(ProcgenPipelineUI.prototype);
        Object.assign(ctx, {
            mode: 'sphereGrowth', params: {}, message: '', warning: '', result: null, isGenerating: false, _stepState: env, ...over,
        });
        const section = ctx._renderActions();
        const all = (e) => [e, ...(e.children ?? []).flatMap(all)];
        return all(section).filter((e) => /procgen-pipeline-(message|warning|fill-in)/.test(e.className ?? '')).map((e) => e.textContent);
    }

    it('stands below the message and the warning, and takes the place of neither', () => {
        const line = sphereFillInLine(withFill);
        expect(lines(withFill, { message: "This world can't be won", warning: 'quota' })).toEqual(["This world can't be won", 'quota', line]);
        expect(lines(without, { message: 'done' })).toEqual(['done']);
    });
    it('is shown only for a finished world', () => {
        expect(lines(withFill, { message: 'busy', isGenerating: true })).toEqual(['busy']);
        expect(lines({ ...withFill, completed: 4, compile: null }, { message: 'ERROR: No room' })).toEqual(['ERROR: No room']);
        expect(lines({ ...withFill, completed: 1 }, { message: 'ERROR: append' })).toEqual(['ERROR: append']);
        expect(lines(withFill, { mode: 'shuffledSpiral' })).toEqual([]);
    });
});
