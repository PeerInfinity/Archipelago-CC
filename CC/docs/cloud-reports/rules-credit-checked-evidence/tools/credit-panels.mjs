#!/usr/bin/env node
/**
 * What the Locations panel and the Region Map show for each event credit and its event, at three points:
 * at load, once both are reachable, and once the event is collected (the runtime collector's own call:
 * `checkLocation(event, true, true)`). The pairs are read off the loaded rules (`credit_of`), never typed.
 *
 * Run (dev server at the repo root): node <this file> --label=<base|after> --out=<dir> [--host=http://localhost:8000]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const at = (p) => import(pathToFileURL(join(REPO, p)).href);
const { chromium } = await at('node_modules/playwright/index.mjs');
const { takeBoxLockOrExit } = await at('scripts/procgen/boxLock.js');
const { clickPanelTab } = await at('scripts/procgen/seedlingRoomPlay.js');

const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const HOST = opt('host', 'http://localhost:8000');
const LABEL = opt('label', 'run');
const OUT = resolve(opt('out', '.'));
mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'credit-panels.mjs', kind: 'browser' });

const SM = '/frontend/modules/stateManager/stateManagerProxySingleton.js';
const inSm = (page, fn, arg) => page.evaluate(async ([src, path, a]) => {
    const m = await import(path);
    const sm = m.stateManagerProxySingleton ?? m.default;
    return (0, eval)(`(${src})`)(sm, a);
}, [fn.toString(), SM, arg]);

const report = {};
const browser = await chromium.launch();
await Promise.all(['seedling_playthrough', 'seedling_playthrough_maze'].map(async (preset) => {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${HOST}/frontend/?rules=presets/${preset}/AP_1/AP_1_rules.json`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lm_tab', { timeout: 120000 });
    let pairs = [];
    for (let i = 0; i < 120 && pairs.length === 0; i += 1) {
        await page.waitForTimeout(1000);
        pairs = await inSm(page, (sm) => {
            const locs = [...(sm.getStaticData()?.locations?.values?.() ?? [])];
            return locs.filter((l) => l.credit_of).map((l) => ({ credit: l.name, event: l.credit_of }));
        });
    }
    if (pairs.length === 0) throw new Error(`${preset}: no credit in the loaded rules`);
    const names = pairs.flatMap((p) => [p.event, p.credit]);
    await page.waitForTimeout(3000);
    const rows = [];
    await page.evaluate(async () => {
        const { getPanelOpener } = await import('/frontend/app/core/panelOpener.js');
        await getPanelOpener().ensurePanel('regionMapPanel', { focus: true });
    });

    const shoot = async (point) => {
        await page.waitForTimeout(1200);
        const state = await inSm(page, async (sm, ns) => {
            await sm.pingWorker('credit-panels', 20000);
            const s = sm.getLatestStateSnapshot();
            return {
                checkedTotal: s.checkedLocations.length,
                checked: ns.filter((n) => s.checkedLocations.includes(n)),
                items: Object.fromEntries(ns.map((n) => [n, s.inventory[n]]).filter(([, c]) => c !== undefined)),
            };
        }, names);
        await clickPanelTab(page, 'locationsPanel');
        await page.waitForTimeout(400);
        for (const pair of pairs) {
            const tag = pair.event.split(':')[0].replace(/ /g, '-');
            const cards = await page.evaluate((search) => {
                const root = document.querySelector('.locations-panel-container');
                const set = (sel, prop, v, ev) => { const el = root.querySelector(sel); el[prop] = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };
                set('#show-checked', 'checked', true, 'change');
                set('#location-search', 'value', search, 'input');
                return new Promise((res) => { setTimeout(() => res([...root.querySelectorAll('.location-card')].map((c) => ({
                    name: JSON.parse(decodeURIComponent(c.dataset.location)).name,
                    cls: c.className, bg: getComputedStyle(c).backgroundColor,
                    status: c.innerText.split('\n').filter((l) => /^Status|Checked|Available|Inaccessible|Fails|Unknown|Unreachable/i.test(l)).join(' | '),
                }))), 600); });
            }, pair.event.split(':')[0]);
            await page.locator('.locations-panel-container').first().screenshot({ path: join(OUT, `${LABEL}-${preset}-${tag}-locations-${point}.png`) });
            rows.push({ point, pair: tag, cards });
        }
        await clickPanelTab(page, 'regionMapPanel');
        await page.waitForTimeout(1500);
        for (const pair of pairs) {
            const tag = pair.event.split(':')[0].replace(/ /g, '-');
            const squares = await page.evaluate(async ([event, credit]) => {
                const m = await import('/frontend/modules/regionMap/regionMapSettings.js');
                const panels = [...m.panelInstances];
                const ui = panels[0];
                if (!ui) return 'no region map panel instance';
                const cell = [...ui.model.cells.values()].find((c) => c.tiles.some((t) => t.location === event));
                const f = ui.frames.get(cell.key);
                const t = cell.tiles.find((x) => x.location === event);
                ui.setCamera({ x: f.x + (t.x + 0.5) * f.tilePx, y: f.y + (t.y + 0.5) * f.tilePx, zoom: 40 / f.tilePx });
                await new Promise((r) => { setTimeout(r, 1200); });
                return ui._squares.filter((q) => q.location === event || q.location === credit)
                    .map((q) => ({ location: q.location, color: q.color, sx: Math.round(q.sx), sy: Math.round(q.sy) }));
            }, [pair.event, pair.credit]);
            const canvas = page.locator('.region-map-panel canvas, .region-map-canvas').first();
            if (await canvas.count()) await canvas.screenshot({ path: join(OUT, `${LABEL}-${preset}-${tag}-map-${point}.png`) });
            rows.push({ point, pair: tag, squares });
        }
        rows.push({ point, state });
    };

    await shoot('1-load');
    // Every real item and every other event: both places of each pair become reachable, neither is checked.
    await inSm(page, async (sm, ns) => {
        const st = sm.getStaticData();
        for (const [item, d] of Object.entries(st.items)) if (d.id != null && !d.event) await sm.addItemToInventory(item, st.itempoolCounts?.[item] ?? 1);
        for (const l of st.locations.values()) if (l.event_kind === 'game_state' && !ns.includes(l.name)) await sm.checkLocation(l.name, true, true);
    }, names);
    await shoot('2-reachable');
    for (const p of pairs) await inSm(page, (sm, n) => sm.checkLocation(n, true, true), p.event);
    await shoot('3-event-collected');
    report[preset] = { pairs, rows, pageErrors: errors };
    await page.close();
}));
await browser.close();
writeFileSync(join(OUT, `${LABEL}-panels.json`), `${JSON.stringify(report, null, 1)}\n`);
for (const [p, r] of Object.entries(report)) {
    console.log(`\n## ${p} (page errors: ${r.pageErrors.length})`);
    for (const row of r.rows) console.log(JSON.stringify(row));
}
