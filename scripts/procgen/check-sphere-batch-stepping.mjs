/**
 * In-app smoke test for SPHERE-MAJOR (batch < all) stepping in the Procgen
 * Pipeline panel (Phase 2.8). With spheresPerBatch = 1 the "Run next step"
 * button must loop the middle four phases per sphere — 2a → 2b → 2c → 3 →
 * (back to) 2a … → 4 — and the batch-progress tag must count spheres built.
 *
 *   Phase A — manual stepping loops back: Run 1 Plan, then Run next step
 *     repeatedly. Assert the button label revisits "Run 2a Allocate" after a
 *     "Run 3 Build regions" (not jumping straight to 4), and that the
 *     batch-progress tag advances ("k/N spheres built"), finishing with the
 *     oracle success message.
 *   Phase B — "Run all" finishes a batch<all world with the oracle clean.
 *
 * ⛓ NO FIXED SLEEPS (slice box-gate-staleness-fix, 2026-12-11). Every wait is a
 * bounded poll on the state the next action needs (a label, an enabled button,
 * the panel's message once it is no longer "Working…"), and a timeout FAILS BY
 * NAME with the last value it read. The old fixed 400–500 ms sleeps raced the
 * step labels (box-red-bisect: 0/4 unscaled at main).
 *
 * Prereq: dev server on :8000, or `--host=<origin>`. Run: node scripts/procgen/check-sphere-batch-stepping.mjs
 * @ci-box V3b adopted this script's NAME, not its RUN: it drives a repo-root dev server at `localhost:8000` by default, and `--host=` points it elsewhere.
 *   ⇒ deleting this one line is how a later slice adopts it into CI.
 */
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from './boxLock.js';
import { findPanelTab, PROCGEN_PIPELINE_PANEL } from './seedlingRoomPlay.js';

/**
 * ⛓ R9 P3b, ⚖ 54 (7); ⚖ 62 at 12j — **THE BOX LOCK.** This instrument drives
 * the machine (browser), so it takes the box before it starts and refuses BY
 * NAME if another instrument holds it — replacing a hand-relayed "BOX BUSY".
 * A run UNDER a holder (`gates.mjs`, `standing-values`,
 * `rerecord-seedling-campaign`) recognises the holder's token and passes
 * through. `--wait-for-box=<sec>` queues instead of refusing.
 */

import { argvHelp } from './argvHelp.js';
import { arg } from './reference/lib.mjs';
import { checkLine, failOnCrash, totalLine } from './gateTotal.js';
import { GOAL_ITEM } from '../../frontend/modules/procgenCore/goalItem.js';

argvHelp(import.meta.url);
failOnCrash();
takeBoxLockOrExit({ name: 'check-sphere-batch-stepping.mjs', kind: 'browser' });

/**
 * ⛓ QUICK LAUNCH P8 — `--host=<origin>`, the wasm-bridge gate's pattern: the
 * default is unchanged (`http://localhost:8000`), so every existing caller
 * behaves as before, and a worktree serving its own port can run this gate
 * against ITS OWN tree (:8000 serves the primary, trap 1003).
 */
const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');

const SEED = 1;
const ITEM_POOL = { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 };
const PANEL_PARAMS = {
    seed: SEED, regionWidth: 8, regionHeight: 6, maxItemsPerRegion: 2,
    sphereCount: 4, fillerCount: 0, revisitPercent: 25, startSubstrate: 'maze',
    spheresPerBatch: 1,
};

const browser = await chromium.launch();
const page = await browser.newPage();
const logs = [];
page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));

await page.addInitScript(({ params, items }) => {
    localStorage.setItem('procgenPipeline_params', JSON.stringify({
        mode: 'sphereGrowth', params,
        scenario: { items, obstacles: {} },
        substrateQuotas: { maze: 99 }, substrateMix: {}, substrateMode: 'quotas',
    }));
}, { params: PANEL_PARAMS, items: ITEM_POOL });

/** The poll interval of every wait below — not a wait itself. */
const POLL_MS = 100;
/** A step's / a reset's settle bound; a whole-world build's. */
const STEP_TIMEOUT_MS = 30000;
const BUILD_TIMEOUT_MS = 120000;

/**
 * Poll `fn` until it returns a truthy value; return it. On timeout, THROW by
 * name with the last value read (failOnCrash turns it into `FAIL: fatal: …`).
 */
async function poll(desc, fn, timeoutMs = STEP_TIMEOUT_MS) {
    const start = Date.now();
    let last;
    for (;;) {
        last = await fn();
        if (last) return last;
        if (Date.now() - start > timeoutMs) {
            throw new Error(`timeout (${timeoutMs} ms) waiting for: ${desc} — last read: ${JSON.stringify(last)}`);
        }
        await page.waitForTimeout(POLL_MS);
    }
}

await page.goto(`${HOST}/frontend/`);

const tab = await poll('the Procgen Pipeline tab', () => findPanelTab(page, PROCGEN_PIPELINE_PANEL), 60000);
await tab.evaluate((t) => { t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); t.click(); });
await poll('the procgen pipeline panel', async () => (await page.locator('.procgen-pipeline-panel').count()) > 0);

async function panelText() {
    return page.evaluate(() => document.querySelector('.procgen-pipeline-panel')?.textContent ?? '');
}
// The "Run next step" button is the non-primary button whose label starts "Run ".
async function nextStepLabel() {
    return page.evaluate(() => {
        const b = [...document.querySelectorAll('.procgen-pipeline-actions button')]
            .find((el) => /^Run (1|2|3|4)/.test(el.textContent.trim())
                || el.textContent.trim() === 'Pipeline complete');
        return b ? b.textContent.trim() : null;
    });
}
async function clickNext() {
    const ok = await page.evaluate(() => {
        const b = [...document.querySelectorAll('.procgen-pipeline-actions button')]
            .find((el) => (/^Run (1|2|3|4)/.test(el.textContent.trim())) && !el.disabled);
        if (!b) return false;
        b.click();
        return true;
    });
    if (!ok) throw new Error('Run-next-step button not found/enabled');
}
async function clickBtn(text) {
    const ok = await page.evaluate((t) => {
        const b = [...document.querySelectorAll('.procgen-pipeline-panel button')]
            .find((el) => el.textContent.trim() === t && !el.disabled);
        if (!b) return false;
        b.click();
        return true;
    }, text);
    if (!ok) throw new Error(`button not found/enabled: "${text}"`);
}
async function message() {
    return page.evaluate(() =>
        document.querySelector('.procgen-pipeline-message')?.textContent ?? '');
}
/** The primary button's label: "Run all" / "Run all (finish)" / "Working…" while a run is in flight. */
async function primaryLabel() {
    return page.evaluate(() =>
        document.querySelector('.procgen-pipeline-actions .procgen-pipeline-btn-primary')?.textContent.trim() ?? null);
}
/** No run in flight (the primary button is not "Working…"). */
async function idle() {
    const p = await primaryLabel();
    return p !== null && p !== 'Working…';
}
/**
 * Click the next-step button and wait until the step SETTLED: no run in flight
 * and the label moved off `before` (or the panel reports an ERROR, which the
 * caller's label check then names).
 */
async function stepAndSettle(before) {
    await clickNext();
    await poll(`the step after "${before}" to settle`, async () => {
        if (!(await idle())) return null;
        const now = await nextStepLabel();
        return now !== before || /ERROR/.test(await message()) ? true : null;
    });
    return nextStepLabel();
}
/** Click a run button (Run all / Run all (finish) / Append) and wait for its verdict message. */
async function runAndSettle(text, desc) {
    await clickBtn(text);
    return poll(`${desc}: a verdict message after "${text}"`, async () => {
        if (!(await idle())) return null;
        return (await message()) || null;
    }, BUILD_TIMEOUT_MS);
}
/** Reset, then wait for the empty pipeline ("Run all" enabled, "Run 1 Plan" offered). */
async function resetAndSettle() {
    await clickBtn('Reset');
    await poll('the reset pipeline ("Run all" + "Run 1 Plan")', async () =>
        (await primaryLabel()) === 'Run all' && (await nextStepLabel()) === 'Run 1 Plan' ? true : null);
}

// The pipeline is ready to step: "Run 1 Plan" offered (the saved params loaded).
await poll('the "Run 1 Plan" button', async () => (await nextStepLabel()) === 'Run 1 Plan' && (await idle()), 60000);

// ── Phase A: manual stepping loops back per sphere ──────────────────
// Start with 1 Plan.
let lbl = await stepAndSettle('Run 1 Plan');
if (lbl !== 'Run 2a Allocate') throw new Error(`after Plan, expected Allocate, got ${lbl}`);

const labelSeq = [];
let sawLoopBack = false;
let prev = lbl;
// Step until the pipeline reports complete (cap iterations as a backstop).
for (let i = 0; i < 40; i++) {
    lbl = await stepAndSettle(lbl);
    labelSeq.push(lbl);
    // A loop-back is a "Run 2a Allocate" appearing AFTER a "Run 3 Build regions".
    if (prev === 'Run 3 Build regions' && lbl === 'Run 2a Allocate') sawLoopBack = true;
    prev = lbl;
    if (lbl === 'Pipeline complete') break;
}
if (!sawLoopBack) {
    throw new Error(`never looped 3 → 2a (batch<all). Label sequence: ${labelSeq.join(' | ')}`);
}
const txtA = await panelText();
if (!/spheres built/.test(txtA)) {
    throw new Error('batch-progress tag ("spheres built") never rendered');
}
const msgA = await message();
if (!msgA.includes('Sphere plan realised')) {
    throw new Error(`stepped batch<all did not realise the plan: ${msgA}`);
}
console.log('PASS: PHASE A OK: stepping loops 3 → 2a per sphere; tag counts; oracle holds');
console.log('  label sequence:', labelSeq.join(' | '));

// ── Phase B: "Run all" finishes a batch<all world ───────────────────
await resetAndSettle();
const msgB = await runAndSettle('Run all', 'Phase B');
if (!msgB.includes('Sphere plan realised')) {
    throw new Error(`"Run all" did not realise the batch<all plan: ${msgB}`);
}
console.log('PASS: PHASE B OK: "Run all" finishes the batch<all pipeline —', msgB);

// ── Phase C: edit the plan, then re-run in batch<all (no double-wire) ─
// Move a Sphere-1 item down (▼) → _onSpherePlanEdited invalidates from 1.
// Re-running must regenerate the whole sphere-major pipeline cleanly (a stale
// batch cursor would otherwise re-wire already-present waves).
//
// ⛓ THE SPHERE-1 GROUP, FOUND BY ITS RENDERED STRUCTURE (box-red-bisect): the
// panel carries no `[data-sphere]`, so the old `|| document` fallback clicked
// the first enabled ▼ in the WHOLE page — a Substrate Registry column's since
// fccfc5b8fc. Now: the plan editor's subheader, its group, its ▼; absent → FAIL.
// ⛔ UI-TEXT DEPENDENCY: the subheader text `Sphere 1` / `Sphere 1 (last)` and the
// ▼'s title "Move down one sphere" are procgenPipelineUI.js `_renderPlanEditor` /
// `_renderPlanItemRow`'s wording — a wording change there lands here.
const SPHERE1_HEADER_RE = /^Sphere 1( \(last\))?$/;
const movedC = await page.evaluate((reSrc) => {
    const re = new RegExp(reSrc);
    const header = [...document.querySelectorAll('.procgen-pipeline-panel .procgen-pipeline-scenario-subheader')]
        .find((h) => re.test(h.textContent.trim()));
    if (!header) return { ok: false, why: `no plan-editor subheader matching ${re} in .procgen-pipeline-panel` };
    const group = header.parentElement;
    const btn = [...group.querySelectorAll('button')]
        .find((b) => b.textContent === '▼' && b.title === 'Move down one sphere' && !b.disabled);
    if (!btn) return { ok: false, why: 'the Sphere-1 group has no enabled ▼ "Move down one sphere"' };
    const item = btn.parentElement?.firstElementChild?.textContent?.trim() ?? '?';
    btn.click();
    return { ok: true, item };
}, SPHERE1_HEADER_RE.source);
if (!movedC.ok) throw new Error(`Phase C: the Sphere-1 plan item to move was not found — ${movedC.why}`);
// The edit invalidates from 1: the primary button offers "Run all (finish)".
await poll('the plan edit to invalidate ("Run all (finish)")', async () =>
    (await primaryLabel()) === 'Run all (finish)' ? true : null);
const msgC = await runAndSettle('Run all (finish)', 'Phase C');
if (!msgC.includes('Sphere plan realised')) {
    throw new Error(`batch<all re-run after a plan edit failed: ${msgC}`);
}
console.log(`PASS: PHASE C OK: plan edit (moved ${movedC.item} out of Sphere 1) + re-run regenerates the batch<all world —`, msgC);

// ── Phase D: layout + "◀ Previous sphere" ───────────────────────────
// Re-run to completion, then check (1) the Run buttons live in a dedicated row
// below the step indicators, and (2) "◀ Previous sphere" drops the last sphere
// and a subsequent "Run all" rebuilds it.
await resetAndSettle();
const msgD0 = await runAndSettle('Run all', 'Phase D');
if (!msgD0.includes('Sphere plan realised')) throw new Error(`Phase D's "Run all" did not realise the plan: ${msgD0}`);

const layout = await page.evaluate(() => {
    const actions = document.querySelector('.procgen-pipeline-actions');
    const row = actions?.querySelector('.procgen-pipeline-btn-row');
    if (!row) return { ok: false, why: 'no .procgen-pipeline-btn-row' };
    const labels = [...row.querySelectorAll('button')].map((b) => b.textContent.trim());
    const indicator = actions.firstElementChild; // step-indicator chips row
    const rowIsAfterIndicator = indicator && indicator !== row
        && (indicator.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
        ok: !!rowIsAfterIndicator,
        hasRunAll: labels.some((l) => l.startsWith('Run all')),
        hasPrev: labels.some((l) => l.includes('Previous sphere')),
        labels,
    };
});
if (!layout.ok || !layout.hasRunAll || !layout.hasPrev) {
    throw new Error(`button-row layout wrong: ${JSON.stringify(layout)}`);
}
console.log('PASS: PHASE D1 OK: Run buttons are a row after the indicators —', layout.labels.join(' | '));

// Read the built-spheres count from the batch tag, step back, confirm exactly
// one sphere dropped.
//
// ⛓ js-tool-fixes-d2-summary — D2 USED TO BE SKIPPED. A complete pipeline's tag
// reads "all N spheres built" (procgenPipelineUI.js's batch tag), not "k/N", so
// the old "k/N"-only regex read null and the assertion never ran (every run
// printed `(null → 3)`). Now BOTH spellings are read, the expected counts come
// from the run's own tag, and an absent tag or an empty batch fails by name.
// ⛔ UI-TEXT DEPENDENCY: `all N spheres built` / `k/N spheres built` is
// procgenPipelineUI.js's wording; the message's `dropped sphere K` is
// `_stepBackSphere`'s.
const readBatchTag = () => page.evaluate(() => {
    const t = document.querySelector('.procgen-pipeline-panel')?.textContent ?? '';
    const all = t.match(/all (\d+) spheres built/);
    if (all) return { built: Number(all[1]), total: Number(all[1]), spelling: 'all' };
    const some = t.match(/(\d+)\/(\d+) spheres built/);
    return some ? { built: Number(some[1]), total: Number(some[2]), spelling: 'k/N' } : null;
});
const tagBefore = await readBatchTag();
if (!tagBefore) throw new Error('Phase D2: no batch-progress tag ("spheres built") on the completed pipeline');
if (!(tagBefore.total >= 1)) throw new Error(`Phase D2: an empty batch — the tag counts ${tagBefore.total} spheres`);
if (tagBefore.built !== tagBefore.total) {
    throw new Error(`Phase D2: the pipeline "Run all" completed reads ${tagBefore.built}/${tagBefore.total} `
        + 'spheres built, not all of them');
}
const builtBefore = tagBefore.built;
await clickBtn('◀ Previous sphere');
const msgD = await poll('the "Previous sphere" drop message', async () => {
    const m = await message();
    return /dropped sphere/i.test(m) ? m : null;
});
if (!new RegExp(`dropped sphere ${builtBefore}\\b`, 'i').test(msgD)) {
    throw new Error(`"Previous sphere" did not name sphere ${builtBefore} as dropped: ${msgD}`);
}
const tagAfter = await readBatchTag();
if (!tagAfter) throw new Error('Phase D2: the batch-progress tag vanished after "Previous sphere"');
if (tagAfter.total !== tagBefore.total) {
    throw new Error(`Phase D2: "Previous sphere" moved the sphere total: ${tagBefore.total} → ${tagAfter.total}`);
}
const builtAfter = tagAfter.built;
if (builtAfter !== builtBefore - 1) {
    throw new Error(`Phase D2: "Previous sphere" should drop exactly one sphere: ${builtBefore} → ${builtAfter} `
        + `(of ${tagAfter.total})`);
}
console.log(`PASS: PHASE D2 OK: Previous sphere dropped one (${builtBefore} → ${builtAfter} of ${tagAfter.total}) — ${msgD}`);

// Rebuild + finish.
const msgD3 = await runAndSettle('Run all (finish)', 'Phase D3');
if (!msgD3.includes('Sphere plan realised')) {
    throw new Error(`rebuild after Previous sphere failed: ${msgD3}`);
}
console.log('PASS: PHASE D3 OK: rebuilt to completion after stepping back —', msgD3);

// ── Phase E: "Previous sphere" disabled with no sphere + Append sphere ──
// E1: after Reset (nothing built), "◀ Previous sphere" must be DISABLED.
await resetAndSettle();
const prevDisabledAtReset = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.procgen-pipeline-actions button')]
        .find((el) => el.textContent.includes('Previous sphere'));
    return b ? b.disabled : null;
});
if (prevDisabledAtReset !== true) {
    throw new Error(`"Previous sphere" should be disabled with no built sphere (got ${prevDisabledAtReset})`);
}
console.log('PASS: PHASE E1 OK: "Previous sphere" disabled when no sphere is built');

// Build a full world, then Append a sphere via the UI.
const msgE0 = await runAndSettle('Run all', 'Phase E');
if (!msgE0.includes('Sphere plan realised')) throw new Error(`Phase E's "Run all" did not realise the plan: ${msgE0}`);

const appended = await page.evaluate(() => {
    const input = document.querySelector('.procgen-pipeline-append-items');
    if (!input) return { ok: false, why: 'no append-items input (is the pipeline complete?)' };
    input.value = 'extra_gem';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const btn = [...document.querySelectorAll('.procgen-pipeline-actions button')]
        .find((el) => el.textContent.trim() === 'Append sphere' && !el.disabled);
    if (!btn) return { ok: false, why: 'no enabled "Append sphere" button' };
    btn.click();
    return { ok: true };
});
if (!appended.ok) throw new Error(`append affordance missing: ${appended.why}`);
const msgE = await poll('the append verdict message', async () => {
    if (!(await idle())) return null;
    return (await message()) || null;
}, BUILD_TIMEOUT_MS);
if (!/Appended sphere/.test(msgE)) {
    throw new Error(`UI append did not report success: ${msgE}`);
}
// The new item must land in the final sphere alongside the goal. (A goal-only
// final sphere is reverted, so depth may stay the same — the item placement,
// not the depth, is what proves the append.)
const finalSphere = msgE.match(/S(\d+)=\[([^\]]*)\][^S]*$/);
// ⛓ The goal is GOAL_ITEM ('Victory'), not the pool's `victory` key: a6139f91a8 (⚖ 2026-10-11, one goal item).
if (!/extra_gem/.test(msgE) || !finalSphere || !finalSphere[2].split(', ').includes(GOAL_ITEM)) {
    throw new Error(`append didn't place the item in the final sphere: ${msgE}`);
}
console.log(`PASS: PHASE E2 OK: UI Append sphere placed the item in the goal sphere — ${msgE}`);

const errors = logs.filter((l) => l.startsWith('[pageerror]'));
if (errors.length > 0) {
    console.log('PAGE ERRORS:\n' + errors.join('\n'));
    console.log(checkLine(false, `no page errors (${errors.length})`));
    console.log(totalLine(1));
    process.exit(1);
}
console.log(checkLine(true, 'no page errors'));
console.log('VERIFY SPHERE BATCH STEPPING: ALL OK');
console.log(totalLine(0));
await browser.close();
process.exit(0);
