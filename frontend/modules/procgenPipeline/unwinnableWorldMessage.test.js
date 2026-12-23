/**
 * The panel says when the goal of a generated sphere world can't be reached (⚖ the maintainer
 * 2026-12-17: "Message only"). The world is still offered. A world that missed its plan but
 * can be won keeps the technical line. Driven through the panel's own methods.
 */
import {
    describe, it, expect, beforeAll,
} from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import { buildRunFromState } from './presetRun.js';
import {
    newEnvelope, runToStep, serializeEnvelope, growConfigFrom, appendSphere,
} from './sphereSteps.js';
import { computeItemSpheres, unwinnableWorldSentence, UNWINNABLE_WORLD_SENTENCE } from './spherePlanner.js';

const TEXT = "This world can't be won: the goal can't be reached. Try another seed, or change a room.";
const KEYS = ['key_red', 'key_blue', 'key_green'];

/** A grown maze world, stopped after its regions, with one item put behind a key (what a key door in front of it compiles to). */
async function edited(seed, key) {
    const { run } = buildRunFromState({
        mode: 'sphereGrowth',
        params: { seed, startSubstrate: 'maze', sphereCount: 3, fillerCount: 1 },
        scenario: { items: { key_red: 1, key_blue: 1, key_green: 1, victory: 1 }, obstacles: {} },
        substrateQuotas: { maze: 99 },
        substrateMix: {},
        substrateMode: 'quotas',
    });
    const env = await runToStep(newEnvelope(run.config), 'regions');
    if (key) {
        const node = env.nodes.find((n) => n.items.length > 0);
        const loc = env.grow.grid.getRegion(node.cell).extracted_rules.locations[0];
        loc.access_rule = { rule: 'Has', args: { item_name: key } };
    }
    return env;
}
/** The panel over `env`: its own methods, with nothing drawn and nothing loaded. */
function panel(env) {
    const ctx = Object.create(ProcgenPipelineUI.prototype);
    Object.assign(ctx, { mode: 'sphereGrowth', regionLibraries: [], params: {}, scenario: {}, substrateQuotas: {}, message: '', warning: '', result: null });
    Object.assign(ctx, {
        render() {}, _updateProgressEl() {}, _onGenerationProgress() {}, _saveToLocalStorage() {}, async _loadWorldContent() {},
    });
    ctx._stepState = Object.assign(env, {
        cfg: { regionWidth: 8, regionHeight: 6 }, prep: { note: '' }, seconds: 0, growConfig: growConfigFrom(env.config, env.plan),
    });
    return ctx;
}
function feedback(ctx, compile) {
    const saved = globalThis.document;
    const el = () => ({
        style: {}, children: [], textContent: '', appendChild(c) { this.children.push(c); return c; },
    });
    globalThis.document = { createElement: el };
    try { return ctx._renderCompileFeedback(compile).children.map((c) => c.textContent); } finally { globalThis.document = saved; }
}
const collectsVictory = (doc) => computeItemSpheres(doc).some((s) => s.items.includes('Victory'));

const found = {};
beforeAll(async () => {
    for (let seed = 1; seed <= 40 && !(found.unwinnable && found.missed); seed++) {
        for (const key of KEYS) {
            const env = await runToStep(await edited(seed, key), 'compile');
            const { rulesJson, oracleErrors } = env.compile;
            if (!collectsVictory(rulesJson)) found.unwinnable ??= { seed, key };
            else if (oracleErrors.length > 0) found.missed ??= { seed, key };
        }
    }
});

describe('the sentence', () => {
    it('is the approved text, word for word', () => { expect(UNWINNABLE_WORLD_SENTENCE).toBe(TEXT); });

    it('says nothing when the world names no goal, starts with it, or has a rule the items cannot decide', async () => {
        const { compile: { rulesJson } } = await runToStep(await edited(found.unwinnable.seed, found.unwinnable.key), 'compile');
        expect(unwinnableWorldSentence(rulesJson)).toBe(TEXT);
        const noGoal = structuredClone(rulesJson);
        delete noGoal.game_info['1'].completion_condition;
        expect(unwinnableWorldSentence(noGoal)).toBeNull();
        expect(unwinnableWorldSentence({ ...rulesJson, starting_items: { 1: ['Victory'] } })).toBeNull();
        const unknown = structuredClone(rulesJson);
        Object.values(unknown.regions['1'])[0].exits[0].access_rule = { rule: 'NoSuchRule' };
        expect(unwinnableWorldSentence(unknown)).toBeNull();
        expect(unwinnableWorldSentence(null)).toBeNull();
    });
});

describe('after Compile (Generate, Run next step, Previous sphere)', () => {
    it('a world that can\'t be won: the plain message, and the world is still offered', async () => {
        const ctx = panel(await edited(found.unwinnable.seed, found.unwinnable.key));
        await ctx._stepCompile();
        expect(ctx.message).toBe(TEXT);
        expect(ctx.result.rulesJson).toBe(ctx._stepState.compile.rulesJson);
        const lines = feedback(ctx, ctx._stepState.compile);
        expect(lines[0]).toBe(TEXT);
        expect(lines[1]).toBe(`✗ oracle mismatch: ${ctx._stepState.compile.oracleErrors[0]}`);
    });

    it('a world that missed its plan but can be won: the technical line, no plain message', async () => {
        const ctx = panel(await edited(found.missed.seed, found.missed.key));
        await ctx._stepCompile();
        expect(ctx.message).toBe(`SPHERE ORACLE MISMATCH: ${ctx._stepState.compile.oracleErrors[0]}`);
        expect(feedback(ctx, ctx._stepState.compile)).not.toContain(TEXT);
    });

    it('a world that realised its plan: neither', async () => {
        const ctx = panel(await edited(1, null));
        await ctx._stepCompile();
        expect(ctx.message).toMatch(/^Sphere plan realised/);
        expect(feedback(ctx, ctx._stepState.compile)[0]).toBe('✓ oracle: plan realised exactly');
    });
});

describe('after Append sphere', () => {
    // Append works out the rules of the room it attaches to afresh, and with them goes a rule planted there by hand. So
    // the worlds are sorted by what Append made of them, not by what they were before.
    const appended = async ({ seed, key }) => (await appendSphere(
        await runToStep(await edited(seed, key), 'compile'), { items: ['key_yellow'] })).compile;
    const after = {};
    beforeAll(async () => {
        for (let seed = 1; seed <= 40 && !(after.unwinnable && after.missed && after.realised); seed++) {
            for (const key of KEYS) {
                const { rulesJson, oracleErrors } = await appended({ seed, key });
                const kind = !collectsVictory(rulesJson) ? 'unwinnable' : oracleErrors.length > 0 ? 'missed' : 'realised';
                after[kind] ??= { seed, key, oracleErrors };
            }
        }
    });

    it.each([
        ['unwinnable', () => TEXT],
        ['missed', (errors) => `SPHERE ORACLE MISMATCH: ${errors[0]}`],
        ['realised', () => expect.stringMatching(/^Appended sphere: /)],
    ])('a world that is %s after the append: the line says so, and the world is offered', async (kind, line) => {
        const { seed, key, oracleErrors } = after[kind];
        const ctx = panel(await runToStep(await edited(seed, key), 'compile'));
        ctx._appendItemsDraft = 'key_yellow';
        await ctx._appendSphere();
        expect(ctx.message).toEqual(line(oracleErrors));
        expect(ctx.result.rulesJson).toBe(ctx._stepState.compile.rulesJson);
    });
});

describe('loading a finished world', () => {
    const load = (json) => {
        const ctx = panel({ config: { regionSize: {} }, plan: null });
        ctx._applyImportedEnvelope(JSON.parse(JSON.stringify(json)));
        return ctx;
    };
    it.each(['unwinnable', 'missed'])('%s: saved steps and rules.json', async (kind) => {
        const env = await runToStep(await edited(found[kind].seed, found[kind].key), 'compile');
        const want = kind === 'unwinnable' ? TEXT : '';
        expect(load(serializeEnvelope(env)).warning).toBe(want);
        expect(load(env.compile.rulesJson).warning).toBe(want);
    });
});
