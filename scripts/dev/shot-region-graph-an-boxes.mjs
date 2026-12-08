/**
 * Region Graph Direction-aware layout, ActionNodes boxes as blocks (an-boxes-tight): a before / after pair and the
 * measures behind it.
 *
 * The MIXED world (the live seedling_playthrough preset + the ActionNodes regions toy, the toy's Menu dropped: as
 * `regionGraph/anBoxBlocks.test.js` builds it from the frozen preset) is written by the caller to a rules file the page
 * loads through `?rules=` (see Usage). Desktop 1600 × 1000, merged view, graph look, the Direction-aware layout at the
 * panel's defaults (the settings schema's: exits all, grouping soft), through the panel's own run. Per server:
 *   <tag>-merged.png        the whole graph
 *   <tag>-merged-zoom.png   fitted on the three ActionNodes boxes
 * and, as JSON: report.overlaps / anBoxOverlaps / anIntruders, and the DRAWN boxes' overlaps (Cytoscape's compound
 * bounding boxes, labels excluded: an ActionNodes box × any other box). `--toy=<rules>` also loads the toy alone on each
 * server (an-boxes-followups: <tag>-toy-alone-automatic.png) and prints the Layout Preset the automatic choice left, the
 * panel's Direction-aware status line, and the drawn box overlaps.
 *
 * Usage (two servers: the base's layout files on one, the tip's on the other):
 *   node scripts/dev/shot-region-graph-an-boxes.mjs --rules=./presets/<mixed>.rules.json \
 *     --before=8162 --after=8161 --out=<dir> [--toy=./modules/actionNodes/fixtures/regions-toy.rules.json]
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from '../procgen/boxLock.js';

const arg = (name, dflt) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : dflt;
};
const RULES = arg('rules', null);
const OUT = arg('out', 'an-boxes-shots');
const TOY = arg('toy', null);
const SERVERS = [['before', arg('before', null)], ['after', arg('after', null)]].filter(([, p]) => p);
if (!RULES || SERVERS.length === 0) { console.error('need --rules and --before and/or --after'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'shot-region-graph-an-boxes.mjs', kind: 'browser' });

const VIEW_KEY = 'moduleSettings.regionGraph.subRegionView';
const LOOK_KEY = 'moduleSettings.regionGraph.nodeLook';
const CY = () => document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null;

const until = async (page, fn, a = null, { timeout = 90000, every = 200 } = {}) => {
    const t0 = Date.now();
    for (;;) {
        if (await page.evaluate(fn, a)) return true;
        if (Date.now() - t0 > timeout) throw new Error(`timed out: ${fn.toString().slice(0, 120)}`);
        await page.waitForTimeout(every);
    }
};
const rulesLoaded = async () => {
    const { stateManagerProxySingleton: sm } = await import('/frontend/modules/stateManager/index.js');
    return (sm.getStaticData?.()?.regions?.size ?? 0) > 0 && !!sm.getLatestStateSnapshot?.();
};
const cyHas = (page, fn, a = null) => until(page, ([cyFn, fnSrc, x]) => {
    // eslint-disable-next-line no-new-func
    const cy = new Function(`return (${cyFn})()`)();
    // eslint-disable-next-line no-new-func
    return !!cy && new Function('cy', 'a', `return (${fnSrc})(cy, a)`)(cy, x);
}, [CY.toString(), fn.toString(), a]);
const setSetting = (page, k, v) => page.evaluate(async ([key, value]) => {
    const { default: sm } = await import('/frontend/app/core/settingsManager.js');
    await sm.updateSetting(key, value);
}, [k, v]);
const settle = (page) => page.evaluate(async (cyFn) => {
    // eslint-disable-next-line no-new-func
    const cy = new Function(`return (${cyFn})()`)();
    const { layoutRunOf } = await import('/frontend/modules/regionGraph/layoutRun.js');
    await layoutRunOf(cy)?.whenSettled?.();
}, CY.toString());
const graphClip = (page) => page.evaluate(() => {
    const r = document.querySelector('.region-graph-panel-container').getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
});

/** The panel's RegionGraphUI, kept from the map layer (map look on once), then the graph look back. */
async function grabUi(page) {
    await setSetting(page, LOOK_KEY, 'map');
    await until(page, () => !!document.querySelector('.region-graph-panel-container .rg-map-look-canvas')?.mapLook, null, { timeout: 30000 });
    await page.evaluate(() => { window.__rgUi = document.querySelector('.region-graph-panel-container .rg-map-look-canvas').mapLook.ui; });
    await setSetting(page, LOOK_KEY, 'graph');
    await settle(page);
}

async function open(browser, port, rules) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://localhost:${port}/frontend/?rules=${encodeURIComponent(rules)}&layout=desktop`, { waitUntil: 'domcontentloaded' });
    await until(page, rulesLoaded);
    await page.waitForSelector('.lm_tab', { timeout: 90000 });
    const tab = page.locator('.lm_tab', { hasText: 'Region Graph' }).first();
    await tab.click();
    await tab.evaluate((t) => t.closest('.lm_stack')?.querySelector('.lm_maximise')?.click());
    await cyHas(page, (cy) => cy.nodes('.region').length > 0);
    await settle(page);
    return { context, page, errors };
}

/** The drawn always-boxed boxes (Cytoscape compound bounding boxes) and their overlaps with every other box. */
const drawnBoxes = (page) => page.evaluate((cyFn) => {
    // eslint-disable-next-line no-new-func
    const cy = new Function(`return (${cyFn})()`)();
    const boxes = cy.nodes('.region-group').filter((n) => !n.hasClass('region-group-merged') && n.isParent()).map((b) => ({
        label: b.data('label'), always: b.data('alwaysBoxed') === true, bb: b.boundingBox({ includeLabels: false }),
    }));
    const hit = (A, B) => A.x1 < B.x2 && B.x1 < A.x2 && A.y1 < B.y2 && B.y1 < A.y2;
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
        if ((boxes[i].always || boxes[j].always) && hit(boxes[i].bb, boxes[j].bb)) overlaps.push(`${boxes[i].label} × ${boxes[j].label}`);
    }
    const anyIn = [];
    for (const b of boxes.filter((x) => x.always)) {
        cy.nodes().filter((n) => !n.isParent() && n.parent().data('label') !== b.label && !n.hasClass('player') && !n.hasClass('location-node')).forEach((n) => {
            if (hit(n.boundingBox({ includeLabels: false }), b.bb)) anyIn.push(`${n.id()} in ${b.label}`);
        });
    }
    return { always: boxes.filter((b) => b.always).map((b) => b.label).sort(), overlaps, intruders: anyIn };
}, CY.toString());

const out = { rules: RULES, servers: {}, toy: null };
const browser = await chromium.launch();
try {
    for (const [tag, port] of SERVERS) {
        const { context, page, errors } = await open(browser, port, RULES);
        await setSetting(page, LOOK_KEY, 'graph');
        await setSetting(page, VIEW_KEY, 'merged');
        await cyHas(page, (cy) => cy.nodes('.region-group-merged').length > 0);
        await settle(page);
        await grabUi(page);
        const report = await page.evaluate(async () => {
            const ui = window.__rgUi;
            const r = ui.layoutControlsManager.runDirectionLayout({ animate: false });
            await new Promise((res) => setTimeout(res, 300));
            return { preset: ui.currentLayoutPreset, overlaps: r.overlaps, anBoxOverlaps: r.anBoxOverlaps ?? null, anIntruders: r.anIntruders ?? null,
                grouping: r.grouping, settings: r.settings, nodes: r.nodes, anBlocks: r.stats?.anBlocks ?? null, totalMs: r.totalMs };
        });
        const drawn = await drawnBoxes(page);
        await page.evaluate((cyFn) => { new Function(`return (${cyFn})()`)().fit(undefined, 30); }, CY.toString());
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(OUT, `${tag}-merged.png`), clip: await graphClip(page) });
        await page.evaluate((cyFn) => {
            // eslint-disable-next-line no-new-func
            const cy = new Function(`return (${cyFn})()`)();
            const boxes = cy.nodes('.region-group').filter((n) => n.data('alwaysBoxed') === true);
            cy.fit(boxes.union(boxes.children()).union(boxes.neighborhood()), 60);
        }, CY.toString());
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(OUT, `${tag}-merged-zoom.png`), clip: await graphClip(page) });
        out.servers[tag] = { port, run: report, drawn, errors };
        await context.close();
    }
    if (TOY) {
        // ⛓ an-boxes-followups: the toy alone on EACH server, at the panel's defaults, as the automatic choice left it.
        out.toy = { rules: TOY };
        for (const [tag, port] of SERVERS) {
            const { context, page, errors } = await open(browser, port, TOY);
            await settle(page);
            await page.waitForTimeout(1500);
            const drawn = await drawnBoxes(page);
            const panel = await page.evaluate(() => ({
                preset: document.querySelector('.region-graph-panel-container #layoutPreset')?.value ?? null,
                status: document.querySelector('.region-graph-panel-container #directionLayoutStatus')?.textContent ?? null,
            }));
            await page.evaluate((cyFn) => { new Function(`return (${cyFn})()`)().fit(undefined, 40); }, CY.toString());
            await page.waitForTimeout(400);
            await page.screenshot({ path: join(OUT, `${tag}-toy-alone-automatic.png`), clip: await graphClip(page) });
            out.toy[tag] = { port, panel, drawn, errors };
            await context.close();
        }
    }
} finally {
    await browser.close();
    console.log(JSON.stringify(out, null, 2));
}
