/**
 * Region Graph ActionNodes cards vs their boxes (an-cards-fit): a before / after set and the measures behind it.
 *
 * Per server (the base's files on one, the tip's on the other), desktop 1600 × 1000, the panel at its defaults:
 *   <tag>-toy.png          the ActionNodes regions toy alone, as the automatic layout left it
 *   <tag>-toy-record.png   the same after a node was performed, the loop reset, and its record box opened (no re-layout)
 *   <tag>-toy-record-relayout.png   then the panel's Re-layout (the next run reads the grown card)
 *   <tag>-mixed.png        the mixed Seedling + toy world (no cards: a Seedling game) — must not change
 *   <tag>-vibecoding.png   `?mode=vibecoding` (vibeCodingSim's overlay provider; its tab is "Dependency Graph") — must not change
 * and, as JSON per shot: for each ActionNodes box (Cytoscape's compound bounding box, labels excluded), the cards whose
 * rect leaves it; card × card overlaps; and a digest of every node's position + drawn size and every card's rect (the
 * byte-identity check for the worlds that must not move).
 *
 * Usage:
 *   node scripts/dev/shot-region-graph-an-cards-fit.mjs --before=<port> --after=<port> --out=<dir> \
 *     --toy=./modules/actionNodes/fixtures/regions-toy.rules.json [--mixed=./presets/<mixed>.rules.json]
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
const OUT = arg('out', 'an-cards-fit-shots');
const TOY = arg('toy', './modules/actionNodes/fixtures/regions-toy.rules.json');
const MIXED = arg('mixed', null);
const SERVERS = [['before', arg('before', null)], ['after', arg('after', null)]].filter(([, p]) => p);
if (SERVERS.length === 0) { console.error('need --before and/or --after'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'shot-region-graph-an-cards-fit.mjs', kind: 'browser' });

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
const fit = (page, pad = 40) => page.evaluate(([cyFn, p]) => { new Function(`return (${cyFn})()`)().fit(undefined, p); }, [CY.toString(), pad]);

async function open(browser, port, query, tabTitle = 'Region Graph') {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://localhost:${port}/frontend/?${query}&layout=desktop`, { waitUntil: 'domcontentloaded' });
    await until(page, rulesLoaded);
    await page.waitForSelector('.lm_tab', { timeout: 90000 });
    const tab = page.locator('.lm_tab', { hasText: tabTitle }).first();
    await tab.click();
    await tab.evaluate((t) => t.closest('.lm_stack')?.querySelector('.lm_maximise')?.click());
    await until(page, (cyFn) => !!new Function(`return (${cyFn})()`)()?.nodes('.region').length, CY.toString());
    await settle(page);
    await page.waitForTimeout(1500);
    return { context, page, errors };
}

/** Cards vs boxes, card × card overlaps, and the geometry the digest covers (model coordinates). */
const measure = (page) => page.evaluate((cyFn) => {
    // eslint-disable-next-line no-new-func
    const cy = new Function(`return (${cyFn})()`)();
    const container = document.querySelector('.region-graph-panel-container .region-graph-overlay-container');
    const TOL = 0.5;
    const cards = [...(container?.children ?? [])].filter((el) => el.offsetWidth > 0 && el.offsetHeight > 0).map((el) => {
        const x1 = parseFloat(el.style.left); const y1 = parseFloat(el.style.top);
        const node = cy.getElementById(el.dataset.nodeId);
        return { id: el.dataset.nodeId, x1, y1, x2: x1 + el.offsetWidth, y2: y1 + el.offsetHeight, parent: node.parent().id() ?? null,
            visible: node.length > 0 && node.visible() };
    }).filter((c) => c.visible);
    const r = (v) => Math.round(v * 10) / 10;
    const boxes = cy.nodes('.region-group').filter((n) => n.data('alwaysBoxed') === true && n.isParent()).map((b) => {
        const bb = b.boundingBox({ includeLabels: false });
        const mine = cards.filter((c) => c.parent === b.id());
        const out = mine.filter((c) => c.x1 < bb.x1 - TOL || c.y1 < bb.y1 - TOL || c.x2 > bb.x2 + TOL || c.y2 > bb.y2 + TOL).map((c) => c.id);
        return { box: b.data('label'), cards: mine.length, cardsOutside: out.length, outside: out, rect: [r(bb.x1), r(bb.y1), r(bb.x2), r(bb.y2)] };
    });
    const overlaps = [];
    for (let i = 0; i < cards.length; i += 1) for (let j = i + 1; j < cards.length; j += 1) {
        const a = cards[i]; const b = cards[j];
        if (a.x1 < b.x2 - TOL && b.x1 < a.x2 - TOL && a.y1 < b.y2 - TOL && b.y1 < a.y2 - TOL) overlaps.push(`${a.id} × ${b.id}`);
    }
    const geometry = JSON.stringify({
        nodes: cy.nodes().map((n) => [n.id(), r(n.position('x')), r(n.position('y')), r(n.outerWidth()), r(n.outerHeight())]).sort(),
        cards: cards.map((c) => [c.id, r(c.x1), r(c.y1), r(c.x2), r(c.y2)]).sort(),
    });
    return {
        preset: document.querySelector('.region-graph-panel-container #layoutPreset')?.value ?? null,
        cards: cards.length, boxes, cardsOutsideTotal: boxes.reduce((s, b) => s + b.cardsOutside, 0),
        cardOverlaps: overlaps.length, overlaps, geometry,
    };
}, CY.toString());
const digested = (m) => { const { geometry, ...rest } = m; return { ...rest, digest: createHash('sha256').update(geometry).digest('hex').slice(0, 16) }; };

async function shot(page, path) {
    await fit(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path, clip: await graphClip(page) });
}

/** Perform one node, reset the loop, open its record box (AN-TIME-3), with no layout run. */
const openRecord = (page) => page.evaluate(async () => {
    const { getActionNodesRuntime } = await import('/frontend/modules/actionNodes/actionNodesRuntime.js');
    const rt = getActionNodesRuntime();
    let done = null;
    for (const n of rt.model?.nodes ?? []) {
        const res = rt.actNow(n.id);
        if (res?.ok && res.completed !== false) { done = n.id; break; }
    }
    rt.onLoopReset('reset');
    return done;
});

const out = { toy: TOY, mixed: MIXED, servers: {} };
const browser = await chromium.launch({ args: ['--disable-gpu'] });
try {
    for (const [tag, port] of SERVERS) {
        const s = { port };
        out.servers[tag] = s;
        {
            const { context, page, errors } = await open(browser, port, `rules=${encodeURIComponent(TOY)}`);
            s.toy = digested(await measure(page));
            await shot(page, join(OUT, `${tag}-toy.png`));
            const performed = await openRecord(page);
            await page.waitForTimeout(800);
            const tag0 = page.locator('.region-graph-overlay-container .an-card__completed-before').first();
            const hasTag = await tag0.count();
            if (hasTag) { await tag0.click(); await page.waitForTimeout(1000); }
            s.toyRecord = { performed, recordOpened: hasTag > 0, ...digested(await measure(page)) };
            await shot(page, join(OUT, `${tag}-toy-record.png`));
            // …then the panel's Re-layout: the next run reads the grown card.
            await page.evaluate(() => document.querySelector('.region-graph-panel-container #relayout')?.click());
            await page.waitForTimeout(300);
            await settle(page);
            await page.waitForTimeout(1000);
            s.toyRecordRelayout = digested(await measure(page));
            await shot(page, join(OUT, `${tag}-toy-record-relayout.png`));
            s.toy.errors = errors;
            await context.close();
        }
        if (MIXED) {
            const { context, page, errors } = await open(browser, port, `rules=${encodeURIComponent(MIXED)}`);
            s.mixed = { ...digested(await measure(page)), errors };
            await shot(page, join(OUT, `${tag}-mixed.png`));
            await context.close();
        }
        {
            const { context, page, errors } = await open(browser, port, 'mode=vibecoding', 'Dependency Graph');
            s.vibecoding = { ...digested(await measure(page)), errors };
            await shot(page, join(OUT, `${tag}-vibecoding.png`));
            await context.close();
        }
    }
} finally {
    await browser.close();
    console.log(JSON.stringify(out, null, 2));
}
