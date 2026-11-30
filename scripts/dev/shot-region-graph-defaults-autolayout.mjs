/**
 * Region Graph defaults + automatic layout screenshots and timing (region-graph-defaults-autolayout).
 *
 * Every scenario is a FRESH browser context (its own settings storage, its own page session: the "user picked a
 * layout" flag starts clear), the world loaded by URL, the Region Graph tab shown only after any setup:
 *   · before = origin/main's fresh load, served by origin/main's own frontend on `--before-port` (a copy of this tree's
 *     frontend with every file this branch changed put back to origin/main's: the old defaults, no automatic run). It
 *     cannot be imitated on this branch: the panel builds at boot, before a page script could write a setting;
 *   · after  = the new defaults, nothing written: merged + map look + all doors + soft, and (on a world with door
 *     directions) the Direction-aware layout run by itself.
 * Desktop 1600 × 1000: seedling_playthrough before / after, alttp before / after, the Controls (after, seedling) with
 * Use grid positions and the "Ran automatically" status line. Phone 390 × 844 (isMobile, DPR 3): seedling after.
 *
 * Timing (desktop, seedling_playthrough, `--samples` contexts each): the page load → the panel's FIRST SETTLED layout
 * (`layoutRun.js` `layoutRunOf(cy).settled >= 1`, nothing running), before vs after; and the automatic run's own
 * `ui.lastAutoLayout` (`decideMs`, the layout's `totalMs`).
 *
 * Usage: node scripts/dev/shot-region-graph-defaults-autolayout.mjs --port=8148 --before-port=8158 --out=CC/docs/region-graph/defaults-autolayout-shots [--samples=3]
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from '../procgen/boxLock.js';

const arg = (name, dflt) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : dflt;
};
const PORT = arg('port', process.env.TEST_PORT || '8000');
const OUT = arg('out', 'CC/docs/region-graph/defaults-autolayout-shots');
const SAMPLES = Number(arg('samples', '3'));
const HOST = `http://localhost:${PORT}`;
const BEFORE_HOST = `http://localhost:${arg('before-port', PORT)}`;
fs.mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'shot-region-graph-defaults-autolayout.mjs', kind: 'browser' });

const CY = () => document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null;

const until = async (page, fn, arg0 = null, { timeout = 120000, every = 100 } = {}) => {
    const t0 = Date.now();
    for (;;) {
        if (await page.evaluate(fn, arg0)) return true;
        if (Date.now() - t0 > timeout) throw new Error(`timed out: ${fn.toString().slice(0, 120)}`);
        await page.waitForTimeout(every);
    }
};
const rulesLoaded = async () => {
    const { stateManagerProxySingleton: sm } = await import('/frontend/modules/stateManager/index.js');
    return (sm.getStaticData?.()?.regions?.size ?? 0) > 0 && !!sm.getLatestStateSnapshot?.();
};
const firstSettled = async (cyFn) => {
    // eslint-disable-next-line no-new-func
    const cy = new Function(`return (${cyFn})()`)();
    if (!cy) return false;
    const { layoutRunOf } = await import('/frontend/modules/regionGraph/layoutRun.js');
    const r = layoutRunOf(cy);
    return !!r && r.settled >= 1 && !r.running;
};
const graphClip = (page) => page.evaluate(() => {
    const r = document.querySelector('.region-graph-panel-container').getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
});
const bakesLanded = async (page) => {
    await until(page, async () => {
        const m = await import('/frontend/modules/flashPanel/seedlingCompositeMap.js');
        return (m.seedlingCompositeMapStats?.().pending ?? 0) === 0;
    }, null, { timeout: 180000, every: 100 });
    await page.waitForTimeout(300);
};
const summary = (page) => page.evaluate((cyFn) => {
    // eslint-disable-next-line no-new-func
    const cy = new Function(`return (${cyFn})()`)();
    const ui = document.querySelector('.region-graph-panel-container .rg-map-look-canvas')?.mapLook?.ui ?? null;
    const status = document.querySelector('.region-graph-panel-container #directionLayoutStatus')?.textContent ?? '';
    const sel = document.querySelector('.region-graph-panel-container #layoutPreset');
    const laid = cy.nodes().filter((n) => !n.hasClass('player') && !n.hasClass('location-node'));
    let overlaps = 0;
    const a = laid.toArray();
    for (let i = 0; i < a.length; i += 1) for (let j = i + 1; j < a.length; j += 1) {
        const p = a[i].boundingBox({ includeLabels: false }); const q = a[j].boundingBox({ includeLabels: false });
        if (p.x1 < q.x2 && q.x1 < p.x2 && p.y1 < q.y2 && q.y1 < p.y2) overlaps += 1;
    }
    return {
        nodes: laid.length, merged: cy.nodes('.region-group-merged').length, mapLook: !!ui, layoutPreset: sel?.value ?? null,
        status, auto: ui?.lastAutoLayout ? { choice: ui.lastAutoLayout.choice, supported: ui.lastAutoLayout.supported,
            decideMs: ui.lastAutoLayout.decideMs, totalMs: ui.lastAutoLayout.totalMs, withDirection: ui.lastAutoLayout.withDirection } : null,
        meanAngleError: ui?.lastDirectionLayout?.meanAngleError ?? null, drawnBoxOverlaps: overlaps,
    };
}, CY.toString());

/** A fresh context on `game` (`before`: on origin/main's server) → { context, page, tabToSettledMs, errors }. */
async function open(browser, game, { before = false, phone = false } = {}) {
    const context = await browser.newContext(phone
        ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
        : { viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const tLoad = Date.now();
    await page.goto(`${before ? BEFORE_HOST : HOST}/frontend/?game=${game}&seed=1${phone ? '' : '&layout=desktop'}`, { waitUntil: 'domcontentloaded' });
    await until(page, rulesLoaded);
    let t0;
    if (phone) {
        await page.waitForSelector('.mobile-tab', { timeout: 90000 });
        const tabSel = '.mobile-tab[data-component-type="regionGraphPanel"]';
        for (let k = 0; k < 4 && !(await page.$(tabSel)); k += 1) await page.tap('.mobile-nav-left');
        t0 = Date.now();
        await page.tap(tabSel);
    } else {
        await page.waitForSelector('.lm_tab', { timeout: 90000 });
        const tab = page.locator('.lm_tab', { hasText: 'Region Graph' }).first();
        t0 = Date.now();
        await tab.click();
        await tab.evaluate((t) => t.closest('.lm_stack')?.querySelector('.lm_maximise')?.click());
    }
    await until(page, firstSettled, CY.toString(), { every: 20 });
    const tabToSettledMs = Date.now() - t0;
    // The panel builds at boot (hidden), so the honest span is the page load → its first settled layout.
    const loadToSettledMs = Date.now() - tLoad;
    return { context, page, tabToSettledMs, loadToSettledMs, errors };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const out = { timing: {}, shots: {}, errors: {} };
const browser = await chromium.launch();
try {
    // Timing first (no screenshots, no bake waits inside the measured span).
    for (const mode of ['before', 'after']) {
        const ms = [];
        for (let i = 0; i < SAMPLES; i += 1) {
            const s = await open(browser, 'seedling_playthrough', { before: mode === 'before' });
            ms.push(s.loadToSettledMs);
            if (mode === 'after' && i === 0) out.timing.afterAuto = (await summary(s.page)).auto;
            await s.context.close();
        }
        out.timing[mode] = { samples: ms, median: median(ms) };
    }
    out.timing.deltaMedianMs = out.timing.after.median - out.timing.before.median;

    for (const game of ['seedling_playthrough', 'alttp']) {
        for (const mode of ['before', 'after']) {
            const s = await open(browser, game, { before: mode === 'before' });
            if (mode === 'after') await bakesLanded(s.page);
            await s.page.waitForTimeout(600);
            out.shots[`${game}-${mode}`] = { ...(await summary(s.page)), tabToSettledMs: s.tabToSettledMs };
            await s.page.screenshot({ path: join(OUT, `${game}-${mode}.png`), clip: await graphClip(s.page) });
            if (game === 'seedling_playthrough' && mode === 'after') {
                await s.page.evaluate(() => {
                    const panel = document.querySelector('.region-graph-panel-container');
                    if (panel.querySelector('#controlsContent')?.style.display === 'none') panel.querySelector('#controlsHeader')?.click();
                    const d = panel.querySelector('details.rg-direction-layout');
                    if (d) d.open = true;
                    panel.querySelector('#useGridPositions')?.scrollIntoView({ block: 'start' });
                });
                await s.page.waitForTimeout(500);
                const clip = await s.page.evaluate(() => {
                    const r = document.querySelector('.region-graph-panel-container #controlsContent').closest('div[style*="position: absolute"]').getBoundingClientRect();
                    return { x: r.x, y: r.y, width: r.width, height: r.height };
                });
                await s.page.screenshot({ path: join(OUT, 'controls.png'), clip });
                out.shots.controls = await s.page.evaluate(() => ({
                    useGridPositions: document.querySelector('#useGridPositions')?.checked ?? null,
                    hint: document.querySelector('#useGridPositionsHint')?.textContent ?? null,
                    subRegionView: document.querySelector('#subRegionView')?.value, nodeLook: document.querySelector('#nodeLook')?.value,
                    directionExits: document.querySelector('#directionExits')?.value, floorGrouping: document.querySelector('#floorGrouping')?.value,
                    status: document.querySelector('#directionLayoutStatus')?.textContent,
                }));
            }
            out.errors[`${game}-${mode}`] = s.errors;
            await s.context.close();
        }
    }
    {
        const s = await open(browser, 'seedling_playthrough', { phone: true });
        await bakesLanded(s.page);
        await s.page.waitForTimeout(600);
        out.shots.phone = { ...(await summary(s.page)), tabToSettledMs: s.tabToSettledMs,
            horizontalScroll: await s.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth) };
        await s.page.screenshot({ path: join(OUT, 'phone-390-after.png') });
        out.errors.phone = s.errors;
        await s.context.close();
    }
} finally {
    await browser.close();
}
fs.writeFileSync(join(OUT, 'measurements.json'), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
