/**
 * ⛓⛓ lab-maze-export-worker — the maze set's export, worked out in ONE warm worker (`mazeExportDerivations.js`,
 * `mazeExportWorker.js`; ⚖ the maintainer da13fd05 Q1, 49d38b7b the five lines + (b′), 5ba9428d the progress line,
 * f452a2bf the failure line).
 *
 * The worker here is a FAKE that runs the worker module's own `exportAnswerOf` (the function the real worker's
 * `onmessage` calls), answering on a later task, so the page side meets the asynchrony it meets in a browser. The real
 * module worker is driven by the in-app row (category "Lab sets: maze").
 *
 * Rows (Phase 0 § 7): R1 the worker's answer is the synchronous export's, byte for byte; R2 the key holds BOTH halves
 * of the record; R3 a worker that answers for another record is never served; R4 the code version, its three halves
 * and a forced hash collision; R5 the rule targets read the same pending or done; R7 a warm worker gives a fresh one's
 * answer; plus in-place mutation, Cancel, failure, and progress (output-only, counts only, throttled, never after the
 * result). The heavy rows (the sampled sweep, the L16 copy under fast/slow replies) are in the `.slow` twin.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterAll, describe, expect, it, vi } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { reportOver, ruleTargetsOver } from '../procgenCore/setEditorCore.js';
import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { fnv1a32 } from '../procgenCore/contentIdentity.js';
import {
    MAZE_EXPORT_DERIVATION_VERSION, deriveExportAtlasOf, emptyMazeOverlay, rulesJsonOf,
} from './mazeAtlasDerivation.js';
import { HAND_RULE_ENGINE_MD5, HAND_RULE_VERIFIER_VERSION } from './mazeHandRule.js';
import { HAND_RULE_FIXTURES, oneRoomLibrary } from './mazeHandRule.fixtures.js';
import {
    EXPORT_CANCELLED_TEXT, EXPORT_CANCEL_LABEL, EXPORT_CODE_VERSION, EXPORT_PENDING_TEXT, EXPORT_PENDING_WHY,
    MazeExportPendingError, canonicalBytesOf, createExportDerivations, exportFailedText, exportKeyOf,
    exportProgressText, fromWire, handRuleVerdictsOfResult, toWire,
} from './mazeExportDerivations.js';
import { exportAnswerOf, progressThrottle } from './mazeExportWorker.js';
import { mazeSetBindings } from './mazeSetLab.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'maze-export-derivations-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

const DEMO = JSON.parse(readFileSync(join(HERE, '../../region-libraries/demo-maze-pack.json'), 'utf8'));
const recordOf = (library, overlay = emptyMazeOverlay()) => ({ library: structuredClone(library), overlay: structuredClone(overlay) });
const fixtureRecord = (name) => recordOf(oneRoomLibrary(name, structuredClone(HAND_RULE_FIXTURES[name].payload)));
const demoRecord = () => recordOf(DEMO);
const sessionOf = (record) => ({ record: () => record, ops: () => [] });
const flush = () => new Promise((r) => setTimeout(r, 0));
const bytes = (v) => JSON.stringify(v);
const RULES_SCHEMA = loadRulesSchema();
const ATLAS_SCHEMA = loadAtlasSchema();
const bindWith = (exportDerivations = null) => mazeSetBindings({ rulesSchema: RULES_SCHEMA, exportDerivations });
/** `reportOver` as the mount calls it (`setEditorView.runReport`). */
const reportVia = (bind, record) => reportOver({
    session: sessionOf(record), deps: {}, adapterFns: bind.adapterFns, document: bind.document,
    ruleKeys: bind.ruleKeys, compileRegionAtlas, validateRegionAtlas, atlasSchema: ATLAS_SCHEMA,
});

/**
 * A fake module worker: each posted run is answered on a LATER task by `answer` (default: the worker module's own
 * `exportAnswerOf`, with the module's own throttle when `progress` is on). `terminate()` drops every answer not yet sent.
 */
function fakeWorkers({ answer = null, progress = false, hold = false } = {}) {
    const made = [];
    class FakeWorker {
        constructor(url, opts) {
            this.url = String(url);
            this.opts = opts;
            this.dead = false;
            this.posted = [];
            this.pending = [];
            made.push(this);
        }
        postMessage(m) {
            this.posted.push(m);
            const send = () => {
                if (this.dead) return;
                const out = [];
                const onProgress = progress
                    ? progressThrottle((p) => out.push({ id: m.id, progress: p }), { everyMs: 0 })
                    : null;
                let reply;
                try {
                    reply = answer ? answer(m, this) : { id: m.id, ...exportAnswerOf(m.record, { onProgress }) };
                } catch (e) {
                    reply = { id: m.id, error: `${e.name}: ${e.message}` };
                }
                for (const o of [...out, reply]) {
                    if (this.dead) return;
                    this.onmessage?.({ data: structuredClone(o) });
                }
            };
            if (hold) this.pending.push(send);
            else setTimeout(send, 0);
        }
        release() {
            const p = this.pending.splice(0);
            for (const send of p) send();
        }
        terminate() { this.dead = true; }
    }
    return { FakeWorker, made };
}

function derivationsWith(opts = {}, workerOpts = {}) {
    const { FakeWorker, made } = fakeWorkers(workerOpts);
    const settled = [];
    const progress = [];
    const runs = createExportDerivations({
        workerUrl: 'mazeExportWorker.js', WorkerCtor: FakeWorker,
        onSettled: (e) => settled.push(e), onProgress: (e) => progress.push(e), ...opts,
    });
    return { runs, made, settled, progress };
}

/** The finished rules through the derivations: request, let the worker answer, read. */
async function rulesVia(runs, record) {
    runs.request(record);
    for (let i = 0; i < 50 && runs.statusOf(record) === 'running'; i++) await flush();
    return runs.rulesJsonOf(sessionOf(record), {}, { compileRegionAtlas });
}

/* ══════════════════════ R1: THE WORKER'S ANSWER IS THE EXPORT'S ══════════════════════ */

describe('⛓⛓ R1: the worker answers with the export\'s own function, byte for byte', () => {
    const records = () => [
        ...Object.keys(HAND_RULE_FIXTURES).map((n) => [n, fixtureRecord(n)]),
        ['demo maze pack', demoRecord()],
    ];

    it('fromWire(exportAnswerOf(record)) equals deriveExportAtlasOf(record), for every hand-rule fixture and the demo pack', () => {
        for (const [name, record] of records()) {
            const sync = deriveExportAtlasOf(record, {}, {});
            const wire = structuredClone(exportAnswerOf(record).wire); // ⛓ as it crosses postMessage
            const back = fromWire(wire);
            expect(bytes(back), name).toBe(bytes(sync));
            expect(back.derivation.refused?.message ?? null, name).toBe(sync.derivation.refused?.message ?? null);
            if (sync.derivation.refused) expect(back.derivation.refused.constructor, name).toBe(sync.derivation.refused.constructor);
        }
    });

    it('rules.json through the derivations is byte-equal to the synchronous rulesJsonOf (or refuses with its sentence)', async () => {
        for (const [name, record] of records()) {
            const { runs } = derivationsWith();
            let want;
            let wantErr = null;
            try { want = rulesJsonOf(sessionOf(record), {}, { compileRegionAtlas }); } catch (e) { wantErr = e.message; }
            let got;
            let gotErr = null;
            try { got = await rulesVia(runs, record); } catch (e) { gotErr = e.message; }
            expect(gotErr, name).toBe(wantErr);
            if (!wantErr) expect(bytes(got), name).toBe(bytes(want));
            expect(runs.readout().runs, name).toBe(1);
        }
    });

    it('⛔ the worker module imports the export\'s own function — no second copy of the derivation', () => {
        const src = readFileSync(join(HERE, 'mazeExportWorker.js'), 'utf8');
        const imports = [...src.matchAll(/^import \{([^}]+)\} from '([^']+)';$/gm)].map((m) => [m[2], m[1].trim()]);
        expect(imports).toEqual([
            ['./mazeAtlasDerivation.js', 'deriveExportAtlasOf'],
            ['./mazeExportDerivations.js', 'exportKeyOf, toWire'],
        ]);
        expect(src).not.toMatch(/function deriveExportAtlas|engineRulesOf|checkHandRuleRoom/);
    });

    it('the hand badges read the same result the report reads', async () => {
        const record = fixtureRecord('trap_shield_looser');
        const { runs } = derivationsWith();
        await rulesVia(runs, record);
        expect(handRuleVerdictsOfResult(runs.peek(record)).handRules)
            .toEqual(deriveExportAtlasOf(record, {}, {}).derivation.handRules);
    });
});

/* ══════════════════════ THE PENDING FORM, THE REPORT ══════════════════════ */

describe('⛓⛓ a miss is pending, then the result: REPORT keeps its synchronous contract', () => {
    it('the first REPORT says "working out" (warn, its own why); after the worker answers, REPORT is the sync one', async () => {
        const record = fixtureRecord('trap_false_verified');
        const { runs, settled } = derivationsWith();
        const bind = bindWith(runs);
        const sync = bindWith();
        const first = reportVia(bind, record);
        expect(first.rows.at(-1)).toEqual({ severity: 'warn', kind: 'compile', text: EXPORT_PENDING_TEXT });
        expect(first.download.rules).toEqual({ allowed: false, why: EXPORT_PENDING_WHY });
        expect(runs.running()).toBe(true);
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(settled).toEqual([{ key: runs.keyOf(record), status: 'done' }]);
        const second = reportVia(bind, record);
        expect(bytes(second)).toBe(bytes(reportVia(sync, record)));
        expect(runs.readout()).toMatchObject({ runs: 1, failures: 0, staleKeys: 0 });
        expect(runs.readout().hits).toBeGreaterThanOrEqual(1);
    });

    it('MazeExportPendingError carries its why as an OWN property (js-40 N1)', () => {
        const e = new MazeExportPendingError('pending');
        expect(Object.hasOwn(e, 'reportWhy')).toBe(true);
        expect([e.message, e.reportWhy]).toEqual([EXPORT_PENDING_TEXT, EXPORT_PENDING_WHY]);
        const c = new MazeExportPendingError('cancelled');
        expect([c.message, c.reportWhy]).toEqual([EXPORT_CANCELLED_TEXT, EXPORT_CANCELLED_TEXT]);
    });

    it('⛓ R5: the rule targets read the same while pending and when done', async () => {
        const record = demoRecord();
        const { runs } = derivationsWith();
        const bind = bindWith(runs);
        const pending = ruleTargetsOver(record, 0, {}, bind.adapterFns);
        expect(runs.statusOf(record)).toBe('running');
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(runs.statusOf(record)).toBe('done');
        expect(bytes(ruleTargetsOver(record, 0, {}, bind.adapterFns))).toBe(bytes(pending));
    });
});

/* ══════════════════════ THE TEXTS (uuid beside each) ══════════════════════ */

describe('⛓ the texts, exactly as the maintainer approved them', () => {
    it('49d38b7b: the five lines (line 5 licensed, not used)', () => {
        expect(EXPORT_PENDING_TEXT).toBe("Working out the export's rules in the background. This report updates by itself when they are ready."); // 49d38b7b (1)
        expect(EXPORT_PENDING_WHY).toBe("The export's rules are still being worked out. Wait for the report to update, or press Cancel."); // 49d38b7b (2)
        expect(EXPORT_CANCEL_LABEL).toBe('Cancel'); // 49d38b7b (3)
        expect(EXPORT_CANCELLED_TEXT).toBe("Stopped: the export's rules were not worked out, so there is no rules.json yet. Press REPORT to start again."); // 49d38b7b (4)
    });
    it('f452a2bf Q-B: the failure line', () => {
        expect(exportFailedText('TypeError: x is undefined')).toBe('The background check failed: TypeError: x is undefined. Press REPORT to try again.');
        expect(exportFailedText('out of memory.')).toBe('The background check failed: out of memory. Press REPORT to try again.');
    });
    it('5ba9428d: the progress line, its three steps', () => {
        expect(exportProgressText({ r: 2, R: 5, room: 'r1', step: 'start', s: 1, S: 3 }, 4.7)).toBe('Room 2 of 5 (r1): finding its rules from start 1 of 3. 4 s so far.');
        expect(exportProgressText({ r: 2, R: 5, room: 'r1', step: 'hazards' }, 12)).toBe('Room 2 of 5 (r1): checking hazards. 12 s so far.');
        expect(exportProgressText({ r: 5, R: 5, room: 'x', step: 'hand', i: 7, I: 768 }, 0.2)).toBe('Room 5 of 5 (x): checking hand rules, 7 of 768. 0 s so far.');
        expect(exportProgressText(null, 3)).toBe('');
    });
});

/* ══════════════════════ R2–R4: THE KEY ══════════════════════ */

describe('⛓⛓ the key (design-16 E2, js-40 E4)', () => {
    it('R2: two records that differ ONLY in the overlay have different keys and different results', async () => {
        const a = demoRecord();
        const b = demoRecord();
        b.overlay = { ...b.overlay, start: 1 };
        expect(exportKeyOf(a)).not.toBe(exportKeyOf(b));
        const { runs } = derivationsWith();
        const ra = await rulesVia(runs, a);
        const rb = await rulesVia(runs, b);
        expect(bytes(rb)).toBe(bytes(rulesJsonOf(sessionOf(b), {}, { compileRegionAtlas })));
        expect(bytes(ra)).not.toBe(bytes(rb));
    });

    it('⛔ R2 MUTANT "the overlay left out of the key": a served result for the other overlay — caught by the bytes check', async () => {
        const src = readFileSync(join(HERE, 'mazeExportDerivations.js'), 'utf8');
        const from = 'return stableStringify({ library: record?.library ?? null, overlay: record?.overlay ?? null });';
        expect(src.split(from).length - 1).toBe(1);
        const mutant = src.replace(from, 'return stableStringify({ library: record?.library ?? null });')
            .replace(/from '(\.\.?\/[^']+)'/g, (m, spec) => `from '${pathToFileURL(join(HERE, spec)).href}'`);
        const file = join(TMP, 'mazeExportDerivations.no-overlay.mjs');
        writeFileSync(file, mutant);
        const mod = await import(pathToFileURL(file).href);
        const a = demoRecord();
        const b = demoRecord();
        b.overlay = { ...b.overlay, start: 1 };
        const { FakeWorker } = fakeWorkers({ answer: (m) => ({ id: m.id, key: mod.exportKeyOf(m.record), wire: toWire(deriveExportAtlasOf(m.record, {}, {})) }) });
        const runs = mod.createExportDerivations({ workerUrl: 'x', WorkerCtor: FakeWorker });
        runs.request(a);
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        // the mutant serves a's result for b: THIS is what the R2 row above turns red on
        const served = runs.rulesJsonOf(sessionOf(b), {}, { compileRegionAtlas });
        expect(bytes(served)).not.toBe(bytes(rulesJsonOf(sessionOf(b), {}, { compileRegionAtlas })));
    });

    it('R3: a worker that answers for ANOTHER record is never served (its key is refused, counted, failed)', async () => {
        const first = demoRecord();
        const { runs, settled } = derivationsWith({}, { answer: (m) => ({ id: m.id, ...exportAnswerOf(first) }) });
        const edited = demoRecord();
        edited.overlay = { ...edited.overlay, start: 1 };
        runs.request(edited);
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(runs.peek(edited)).toBeNull();
        expect(runs.statusOf(edited)).toBe('failed');
        expect(runs.readout()).toMatchObject({ staleKeys: 1, failures: 1 });
        expect(settled.at(-1).status).toBe('failed');
    });

    it('R4: the code version names the derivation version, the verifier version and the engine md5', () => {
        expect(EXPORT_CODE_VERSION).toBe(`d${MAZE_EXPORT_DERIVATION_VERSION}.h${HAND_RULE_VERIFIER_VERSION}.${HAND_RULE_ENGINE_MD5}`);
        const record = demoRecord();
        expect(exportKeyOf(record)).toBe(`${EXPORT_CODE_VERSION}:${fnv1a32(canonicalBytesOf(record))}`);
        for (const other of [`d1.h${HAND_RULE_VERIFIER_VERSION}.${HAND_RULE_ENGINE_MD5}`, // ⛓ before F4: a result stored then is derived again
            `d${MAZE_EXPORT_DERIVATION_VERSION + 1}.h${HAND_RULE_VERIFIER_VERSION}.${HAND_RULE_ENGINE_MD5}`,
            `d${MAZE_EXPORT_DERIVATION_VERSION}.h${HAND_RULE_VERIFIER_VERSION + 1}.${HAND_RULE_ENGINE_MD5}`,
            `d${MAZE_EXPORT_DERIVATION_VERSION}.h${HAND_RULE_VERIFIER_VERSION}.0000`]) {
            expect(exportKeyOf(record, { codeVersion: other })).not.toBe(exportKeyOf(record));
        }
    });

    it('⛔ R4 MUTANT "a version bump on one side": a page of other code refuses the worker\'s answer', async () => {
        const record = demoRecord();
        const { runs } = derivationsWith({ codeVersion: 'd999.h1.x' });
        runs.request(record);
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(runs.peek(record)).toBeNull();
        expect(runs.readout().staleKeys).toBe(1);
    });

    it('⛔ R4 FORCED COLLISION: two records with one key — the second is never served the first\'s result', async () => {
        const hashOf = () => 'same';
        const answer = (m) => ({ id: m.id, key: exportKeyOf(m.record, { hashOf }), wire: toWire(deriveExportAtlasOf(m.record, {}, {})) });
        const { runs } = derivationsWith({ hashOf }, { answer });
        const a = demoRecord();
        const b = demoRecord();
        b.overlay = { ...b.overlay, start: 1 };
        expect(runs.keyOf(a)).toBe(runs.keyOf(b));
        await rulesVia(runs, a);
        expect(runs.peek(b)).toBeNull(); // ⛓ the full-bytes check
        expect(runs.statusOf(b)).not.toBe('done');
        const rb = await rulesVia(runs, b);
        expect(bytes(rb)).toBe(bytes(rulesJsonOf(sessionOf(b), {}, { compileRegionAtlas })));
    });

    it('⛔ a record MUTATED IN PLACE is a miss (no memo by object; js-40)', async () => {
        const record = demoRecord();
        const { runs } = derivationsWith();
        await rulesVia(runs, record);
        expect(runs.statusOf(record)).toBe('done');
        record.overlay.start = 1;
        expect(runs.peek(record)).toBeNull();
        expect(runs.statusOf(record)).toBe('none');
    });

    it('the cache keeps the last 4 records used, and stores nothing anywhere else', async () => {
        const { runs } = derivationsWith();
        const recs = [0, 1, 2, 3, 4].map((k) => {
            const r = demoRecord();
            r.library.name = `pack ${k}`;
            return r;
        });
        for (const r of recs) await rulesVia(runs, r);
        expect(runs.readout().cached).toBe(4);
        expect(runs.peek(recs[0])).toBeNull();
        expect(runs.peek(recs[4])).not.toBeNull();
        const src = readFileSync(join(HERE, 'mazeExportDerivations.js'), 'utf8');
        expect(src).not.toMatch(/localStorage|sessionStorage|indexedDB/);
    });
});

/* ══════════════════════ R7: A WARM WORKER IS A FRESH ONE ══════════════════════ */

describe('⛓⛓ R7: a warm worker answers as a fresh one (no state carried between runs)', () => {
    it('A → B → A in one module instance equals A in a freshly imported one', async () => {
        const A = fixtureRecord('trap_shield_looser');
        const B = demoRecord();
        const a1 = bytes(exportAnswerOf(A));
        exportAnswerOf(B);
        const a2 = bytes(exportAnswerOf(A));
        vi.resetModules(); // ⛓ a fresh module graph: every module-level cache of the derivation starts empty
        const fresh = await import('./mazeExportWorker.js');
        expect(a2).toBe(a1);
        expect(bytes(fresh.exportAnswerOf(A))).toBe(a1);
    });

    it('one warm worker serves successive records (one spawn), and a newer record terminates an older run', async () => {
        const { runs, made, settled } = derivationsWith({}, { hold: true });
        const a = demoRecord();
        const b = demoRecord();
        b.overlay = { ...b.overlay, start: 1 };
        runs.request(a);
        expect(made).toHaveLength(1);
        expect(made[0].opts).toEqual({ type: 'module' });
        runs.request(b); // ⛓ a's run is dropped with its worker
        expect(made[0].dead).toBe(true);
        expect(settled).toEqual([{ key: runs.keyOf(a), status: 'cancelled' }]);
        made[1].release();
        expect(runs.statusOf(b)).toBe('done');
        expect(runs.statusOf(a)).not.toBe('done');
        const c = demoRecord();
        c.library.name = 'pack c';
        runs.request(c); // ⛓ the warm worker (made[1]) takes it: no new spawn
        expect(made).toHaveLength(2);
        made[1].release();
        expect(runs.statusOf(c)).toBe('done');
    });
});

/* ══════════════════════ CANCEL, FAILURE ══════════════════════ */

describe('⛓⛓ Cancel and failure', () => {
    it('Cancel terminates the worker, caches nothing, says "Stopped" once, and the next REPORT starts again', () => {
        const record = demoRecord();
        const { runs, made, settled } = derivationsWith({}, { hold: true });
        const bind = bindWith(runs);
        expect(reportVia(bind, record).rows.at(-1).text).toBe(EXPORT_PENDING_TEXT);
        expect(runs.cancel()).toBe(true);
        expect(runs.cancel()).toBe(false);
        expect(made[0].dead).toBe(true);
        made[0].release(); // a late answer is dropped with the worker
        expect(runs.peek(record)).toBeNull();
        expect(settled).toEqual([{ key: runs.keyOf(record), status: 'cancelled' }]);
        const stopped = reportVia(bind, record);
        expect(stopped.rows.at(-1)).toEqual({ severity: 'warn', kind: 'compile', text: EXPORT_CANCELLED_TEXT });
        expect(stopped.download.rules.why).toBe(EXPORT_CANCELLED_TEXT);
        expect(runs.running()).toBe(false);
        const again = reportVia(bind, record);
        expect(again.rows.at(-1).text).toBe(EXPORT_PENDING_TEXT);
        expect(runs.running()).toBe(true);
        expect(runs.readout()).toMatchObject({ cancels: 1, runs: 2 });
    });

    it('a worker failure is reported once in the maintainer\'s line; the next REPORT tries again', async () => {
        const record = demoRecord();
        let fail = true;
        const { runs } = derivationsWith({}, {
            answer: (m) => (fail ? { id: m.id, error: 'RangeError: too deep' } : { id: m.id, ...exportAnswerOf(m.record) }),
        });
        const bind = bindWith(runs);
        reportVia(bind, record);
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(runs.failureOf(record)).toBe('The background check failed: RangeError: too deep. Press REPORT to try again.');
        const failed = reportVia(bind, record);
        expect(failed.rows.at(-1)).toEqual({ severity: 'warn', kind: 'compile', text: 'The background check failed: RangeError: too deep. Press REPORT to try again.' });
        fail = false;
        const retry = reportVia(bind, record);
        expect(retry.rows.at(-1).text).toBe(EXPORT_PENDING_TEXT);
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(runs.statusOf(record)).toBe('done');
    });
});

/* ══════════════════════ PROGRESS (js-40 P1–P5, design-16) ══════════════════════ */

describe('⛓⛓ progress: counts only, output-only, throttled, never after the result', () => {
    const heavyish = () => fixtureRecord('trap_shield_looser');

    it('P2: the export is byte-equal with no listener, a listener, a throwing listener, and one returning false', () => {
        for (const record of [heavyish(), demoRecord()]) {
            const plain = bytes(deriveExportAtlasOf(record, {}, {}));
            const seen = [];
            expect(bytes(deriveExportAtlasOf(record, {}, { onProgress: (e) => { seen.push(e); } }))).toBe(plain);
            expect(bytes(deriveExportAtlasOf(record, {}, { onProgress: () => { throw new Error('listener'); } }))).toBe(plain);
            expect(bytes(deriveExportAtlasOf(record, {}, { onProgress: () => false }))).toBe(plain);
        }
    });

    it('P3: the events are counts — rooms, starts, the hazard step, hand-rule inventories — and no time', () => {
        const seen = [];
        deriveExportAtlasOf(heavyish(), {}, { onProgress: (e) => seen.push(e) });
        expect(seen.length).toBeGreaterThan(0);
        for (const e of seen) {
            expect(Object.isFrozen(e)).toBe(true);
            expect(Object.keys(e).sort()).toEqual(
                e.step === 'start' ? ['R', 'S', 'r', 'room', 's', 'step'] : e.step === 'hand' ? ['I', 'R', 'i', 'r', 'room', 'step'] : ['R', 'r', 'room', 'step']);
        }
        expect([...new Set(seen.map((e) => e.step))]).toEqual(['start', 'hazards', 'hand']);
        const hand = seen.filter((e) => e.step === 'hand');
        expect(hand.map((e) => e.i)).toEqual(hand.map((_, k) => k + 1));
        const src = readFileSync(join(HERE, 'mazeAtlasDerivation.js'), 'utf8');
        expect(src).not.toMatch(/performance\.now|Date\.now|new Date\(/);
    });

    it('⛔ P2 MUTANT "a listener can stop the run": the byte-equal row above turns red', async () => {
        const src = readFileSync(join(HERE, 'mazeAtlasDerivation.js'), 'utf8');
        const from = `    try {
        listener(Object.freeze(event));
    } catch { /* the listener's failure is the listener's, never the export's */ }`;
        expect(src.split(from).length - 1).toBe(1);
        const mutant = src.replace(from, "    if (listener(Object.freeze(event)) === false) fail('stopped by its listener');")
            .replace(/from '(\.\.?\/[^']+)'/g, (m, spec) => `from '${pathToFileURL(join(HERE, spec)).href}'`);
        const file = join(TMP, 'mazeAtlasDerivation.listener-stops.mjs');
        writeFileSync(file, mutant);
        const mod = await import(pathToFileURL(file).href);
        const record = heavyish();
        expect(bytes(mod.deriveExportAtlasOf(record, {}, { onProgress: () => false })))
            .not.toBe(bytes(mod.deriveExportAtlasOf(record, {}, {})));
    });

    /**
     * ⛓ js-40 F4: over a MULTI-room set the counts close: rooms counted 1..R with r ≤ R and the last r === R, every
     * room's starts end at S, every hand check's inventories end at I. R uses its own filter, so a divergence between R's
     * filter and the loop's skip turns this red.
     */
    it('F4: the counts close over a multi-room set — the last room is R of R, starts end at S, inventories at I', () => {
        const seen = [];
        const record = demoRecord();
        // ⛓ two hand-ruled rooms added to the demo pack, so rooms that are analysed sit among rooms that are skipped
        for (const name of ['trap_shield_looser', 'trap_false_verified']) {
            const one = oneRoomLibrary(name, structuredClone(HAND_RULE_FIXTURES[name].payload)).entries[0];
            record.library.entries.push({ ...one, entry_id: `${name}_x` });
        }
        const out = deriveExportAtlasOf(record, {}, { onProgress: (e) => seen.push(e) });
        expect(out.derivation.refused ?? null).toBeNull();
        const R = seen[0]?.R;
        expect(R).toBeGreaterThanOrEqual(2);
        expect(seen.every((e) => e.R === R && e.r >= 1 && e.r <= R)).toBe(true);
        expect(seen.at(-1).r).toBe(R);
        expect([...new Set(seen.map((e) => e.r))]).toEqual(Array.from({ length: R }, (_, k) => k + 1));
        for (let r = 1; r <= R; r++) {
            const starts = seen.filter((e) => e.r === r && e.step === 'start');
            expect(starts.length, `room ${r}`).toBeGreaterThan(0);
            expect(starts.at(-1).s, `room ${r}`).toBe(starts.at(-1).S);
            const hand = seen.filter((e) => e.r === r && e.step === 'hand');
            if (hand.length > 0) expect(hand.at(-1).i, `room ${r}`).toBe(hand.at(-1).I);
        }
        // the rooms counted are exactly the rooms the export analysed (`derivation.rooms`)
        expect(R).toBe(out.derivation.rooms.length);
    });

    /** ⛓ js-40 F3: `rulesJsonOf`'s `derived` is trusted — the only non-test caller passing one is the key-checked cache. */
    it('F3: the only non-test caller that hands rulesJsonOf a `derived` is mazeExportDerivations.js', () => {
        const REPO = join(HERE, '../../..');
        const hits = [];
        const walk = (rel) => {
            for (const d of readdirSync(join(REPO, rel), { withFileTypes: true })) {
                const r = `${rel}/${d.name}`;
                if (d.isDirectory()) {
                    if (d.name === 'node_modules' || d.name.startsWith('.') || r === 'frontend/presets' || r === 'frontend/dist') continue;
                    walk(r);
                } else if (/\.(js|mjs)$/.test(d.name) && !/\.test\.js$/.test(d.name)) {
                    const src = readFileSync(join(REPO, r), 'latin1');
                    if (/(?<!function )rulesJsonOf\([^;]*derived:/s.test(src.replace(/\/\*[\s\S]*?\*\//g, ''))) hits.push(r);
                }
            }
        };
        for (const top of ['frontend', 'scripts']) walk(top);
        expect(hits).toEqual(['frontend/modules/mazeRoom/mazeExportDerivations.js']);
    });

    it('P4: the worker with no listener is the CLI\'s call, byte for byte', () => {
        const record = heavyish();
        expect(bytes(exportAnswerOf(record).wire)).toBe(bytes(toWire(deriveExportAtlasOf(record, {}, {}))));
        expect(bytes(exportAnswerOf(record, { onProgress: () => {} }).wire)).toBe(bytes(exportAnswerOf(record).wire));
    });

    it('the throttle only drops posts: one per room change always, else at most one per interval', () => {
        let t = 0;
        const out = [];
        const post = progressThrottle((e) => out.push(e), { everyMs: 250, clock: () => t });
        post({ r: 1, step: 'start' });
        t = 100; post({ r: 1, step: 'hazards' }); // dropped
        t = 120; post({ r: 2, step: 'start' }); // a new room: posted
        t = 300; post({ r: 2, step: 'hand', i: 1 }); // dropped (180 ms after)
        t = 400; post({ r: 2, step: 'hand', i: 2 });
        expect(out.map((e) => `${e.r}:${e.step}${e.i ?? ''}`)).toEqual(['1:start', '2:start', '2:hand2']);
    });

    it('the page shows the running run\'s latest counts and its seconds; none after the result, and an older run\'s posts are ignored', async () => {
        let t = 1000;
        const { runs, progress } = derivationsWith({ clock: () => t }, { progress: true });
        const record = heavyish();
        runs.request(record);
        expect(runs.progress()).toEqual({ progress: null, seconds: 0 });
        t = 3500;
        for (let i = 0; i < 50 && runs.running(); i++) await flush();
        expect(progress.length).toBeGreaterThan(0);
        expect(progress.every((p) => p.key === runs.keyOf(record))).toBe(true);
        expect(runs.progress()).toBeNull(); // ⛓ settled: no line
        // an older run's late posts never reach the page
        const { runs: r2, made, progress: p2 } = derivationsWith({}, { hold: true, progress: true });
        const a = demoRecord();
        const b = demoRecord();
        b.overlay = { ...b.overlay, start: 1 };
        r2.request(a);
        const oldWorker = made[0];
        r2.request(b);
        oldWorker.dead = false; // ⛓ even if the dropped worker still spoke, its id is not the current one
        oldWorker.release();
        expect(p2.every((p) => p.key === r2.keyOf(b))).toBe(true);
    });
});
