/**
 * Region Graph "dots where no art" screenshots and measurements (region-graph-dots-no-art).
 *
 * Every scenario is a FRESH browser context on the world loaded by URL, at the schema defaults (merged + map look):
 *   · before = origin/main's frontend, served on `--before-port` (a copy of this tree's frontend with every file this
 *     branch changed put back to the base's): every node of the map look is a cell, art or not;
 *   · after  = this branch: cells only where the Region Map has art, the graph's own node elsewhere.
 * Desktop 1600 × 1000: alttp (no art), seedling_playthrough (all art: unchanged), omsi_substrate_test (mixed: two maze
 * levels with art, one omsi level without), the Controls with the hint (alttp after). Phone 390 × 844: alttp after.
 *
 * Per shot: drawn node count, map cells painted, overlapping drawn boxes (pairs), the map look's art coverage and model
 * builds, the hint, and a digest of the settled node positions (so "unchanged" is a measurement, not a look).
 *
 * Usage (one world per invocation; see the note at the end):
 *   for g in alttp seedling_playthrough omsi_substrate_test; do node scripts/dev/shot-region-graph-dots-no-art.mjs \
 *     --port=8152 --before-port=8162 --games=$g --phone=0 --name=$g --out=CC/docs/region-graph/dots-no-art-shots; done
 *   node scripts/dev/shot-region-graph-dots-no-art.mjs --port=8152 --games= --name=phone --out=CC/docs/region-graph/dots-no-art-shots
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from '../procgen/boxLock.js';

const arg = (name, dflt) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : dflt;
};
const PORT = arg('port', process.env.TEST_PORT || '8000');
const OUT = arg('out', 'CC/docs/region-graph/dots-no-art-shots');
const HOST = `http://localhost:${PORT}`;
const BEFORE_HOST = `http://localhost:${arg('before-port', PORT)}`;
fs.mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'shot-region-graph-dots-no-art.mjs', kind: 'browser' });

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
const summary = async (page) => {
    const s = await page.evaluate((cyFn) => {
        // eslint-disable-next-line no-new-func
        const cy = new Function(`return (${cyFn})()`)();
        const root = document.querySelector('.region-graph-panel-container');
        const canvas = root.querySelector('.rg-map-look-canvas');
        const ui = root.regionGraphUI ?? canvas?.mapLook?.ui ?? null;
        const dbg = ui?.mapLook?.getDebugState?.() ?? null;
        const hint = root.querySelector('#nodeLookHint');
        const laid = cy.nodes().filter((n) => !n.hasClass('player') && !n.hasClass('location-node'));
        let overlaps = 0;
        const a = laid.toArray();
        for (let i = 0; i < a.length; i += 1) for (let j = i + 1; j < a.length; j += 1) {
            const p = a[i].boundingBox({ includeLabels: false }); const q = a[j].boundingBox({ includeLabels: false });
            if (p.x1 < q.x2 && q.x1 < p.x2 && p.y1 < q.y2 && q.y1 < p.y2) overlaps += 1;
        }
        const positions = laid.map((n) => [n.id(), Math.round(n.position('x')), Math.round(n.position('y'))]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
        return {
            nodes: laid.length, merged: cy.nodes('.region-group-merged').length, view: ui?.subRegionView ?? null, look: ui?.nodeLook ?? null,
            select: root.querySelector('#nodeLook')?.value ?? null, mapCanvas: !!canvas, cellsPainted: Number(canvas?.dataset.cells ?? 0),
            mapNodes: dbg?.nodes ?? null, artCoverage: dbg?.artCoverage ?? null, artCells: dbg?.artCells ?? null, modelBuilds: dbg?.modelBuilds ?? null,
            hint: hint && hint.style.display !== 'none' ? hint.textContent : null, layoutPreset: ui?.currentLayoutPreset ?? null,
            drawnBoxOverlaps: overlaps, positions,
        };
    }, CY.toString());
    s.positionsDigest = createHash('sha256').update(JSON.stringify(s.positions)).digest('hex').slice(0, 16);
    delete s.positions;
    return s;
};

/**
 * A fresh BROWSER and context on `game` (`before`: on the base's server) → { close, page, errors }. One browser per
 * scenario: with one browser shared across contexts, the sixth context's layout never reported settled (measured twice;
 * the same world settled in 1.5 s in a fresh browser, at the base and at the tip alike).
 */
async function open(game, { before = false, phone = false } = {}) {
    const browser = await chromium.launch();
    const context = await browser.newContext(phone
        ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
        : { viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${before ? BEFORE_HOST : HOST}/frontend/?game=${game}&seed=1${phone ? '' : '&layout=desktop'}`, { waitUntil: 'domcontentloaded' });
    await until(page, rulesLoaded);
    if (phone) {
        await page.waitForSelector('.mobile-tab', { timeout: 90000 });
        const tabSel = '.mobile-tab[data-component-type="regionGraphPanel"]';
        for (let k = 0; k < 4 && !(await page.$(tabSel)); k += 1) await page.tap('.mobile-nav-left');
        await page.tap(tabSel);
    } else {
        await page.waitForSelector('.lm_tab', { timeout: 90000 });
        const tab = page.locator('.lm_tab', { hasText: 'Region Graph' }).first();
        await tab.click();
        await tab.evaluate((t) => t.closest('.lm_stack')?.querySelector('.lm_maximise')?.click());
    }
    try {
        await until(page, firstSettled, CY.toString(), { every: 20 });
    } catch (e) {
        const state = await page.evaluate(async (cyFn) => {
            // eslint-disable-next-line no-new-func
            const cy = new Function(`return (${cyFn})()`)();
            const root = document.querySelector('.region-graph-panel-container');
            const ui = root?.regionGraphUI ?? root?.querySelector('.rg-map-look-canvas')?.mapLook?.ui ?? null;
            let run = null;
            try { run = cy ? (await import('/frontend/modules/regionGraph/layoutRun.js')).layoutRunOf(cy) : null; } catch { /* none */ }
            return { root: !!root, cy: !!cy, nodes: cy?.nodes().length ?? null, run, auto: ui?.lastAutoLayout ?? null,
                running: ui?.isLayoutRunning ?? null, visible: ui?.isPanelVisible?.() ?? null, rootW: root?.clientWidth ?? null,
                tabs: [...document.querySelectorAll('.lm_tab')].map((t) => t.textContent.trim()).slice(0, 12) };
        }, CY.toString());
        console.error(`[${game}${before ? ' before' : ''}] not settled:`, JSON.stringify(state), errors.slice(0, 5));
        throw e;
    }
    return { close: () => browser.close(), page, errors };
}

const out = { shots: {}, errors: {} };
{
    for (const game of arg('games', 'alttp,seedling_playthrough,omsi_substrate_test').split(',').filter(Boolean)) {
        for (const mode of ['before', 'after']) {
            const s = await open(game, { before: mode === 'before' });
            // `--discover=1`: every region discovered first (same on both sides), so a level past the frontier shows.
            if (arg('discover', '0') === '1') {
                await s.page.evaluate(async () => {
                    const { stateManagerProxySingleton: sm } = await import('/frontend/modules/stateManager/index.js');
                    const discovery = (await import('/frontend/modules/discovery/singleton.js')).default;
                    for (const name of sm.getStaticData().regions.keys()) discovery.discoverRegion(name);
                });
                await s.page.waitForTimeout(1500);
                await until(s.page, firstSettled, CY.toString(), { every: 20 });
            }
            await bakesLanded(s.page);
            await s.page.waitForTimeout(800);
            out.shots[`${game}-${mode}`] = await summary(s.page);
            await s.page.screenshot({ path: join(OUT, `${game}-${mode}.png`), clip: await graphClip(s.page) });
            if (game === 'alttp' && mode === 'after') {
                await s.page.evaluate(() => {
                    const panel = document.querySelector('.region-graph-panel-container');
                    if (panel.querySelector('#controlsContent')?.style.display === 'none') panel.querySelector('#controlsHeader')?.click();
                    panel.querySelector('#nodeLook')?.scrollIntoView({ block: 'center' });
                });
                await s.page.waitForTimeout(500);
                const clip = await s.page.evaluate(() => {
                    const r = document.querySelector('.region-graph-panel-container #controlsContent').closest('div[style*="position: absolute"]').getBoundingClientRect();
                    return { x: r.x, y: r.y, width: r.width, height: r.height };
                });
                await s.page.screenshot({ path: join(OUT, 'controls-alttp-after.png'), clip });
            }
            out.errors[`${game}-${mode}`] = s.errors;
            await s.close();
        }
    }
    if (arg('phone', '1') === '1') {
        const s = await open('alttp', { phone: true });
        await s.page.waitForTimeout(800);
        out.shots['phone-390-alttp-after'] = { ...(await summary(s.page)),
            horizontalScroll: await s.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth) };
        await s.page.screenshot({ path: join(OUT, 'phone-390-alttp-after.png') });
        out.errors.phone = s.errors;
        await s.close();
    }
}
// One file per invocation (`--name=`): run one world per invocation. Run in one sequence, the scenario after the
// seedling_playthrough pair stalled before its first settled layout (twice, base and tip alike), though each world on its
// own settles in about 1.5 s.
fs.writeFileSync(join(OUT, `measurements-${arg('name', 'all')}.json`), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
