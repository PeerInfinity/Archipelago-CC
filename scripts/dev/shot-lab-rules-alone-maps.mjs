/**
 * SC2 (lab-seedling-map-self-contained) — ONE lab rules.json, loaded ALONE (no bundle, empty atlas cache): the Region
 * Map and the Region Graph's map look (nodeLook = map, subRegionView = merged), as screenshots + counts.
 *
 *   node scripts/dev/shot-lab-rules-alone-maps.mjs --port=8131 --out=CC/docs/region-map/lab-rules-alone-shots --tag=after
 *
 * Writes `<tag>-region-map.png`, `<tag>-region-graph-map-look.png` and `<tag>.json` (cells, sized, the atlas cache size,
 * `atlasFallbackWhy` when the build has it). The rules are the in-app rows' own (`buildWatchSet`: the vanilla 116 +
 * the vanilla overlay, compiled by the lab). "before" = the same script against a build without SC2's fallback.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { takeBoxLockOrExit } from '../procgen/boxLock.js';

const arg = (name, dflt = null) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt;
const PORT = arg('port', process.env.TEST_PORT ?? '8000');
const OUT = arg('out');
const TAG = arg('tag', 'after');
if (!OUT) { console.error('--out=<dir> is required'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
takeBoxLockOrExit({ name: 'shot-lab-rules-alone-maps.mjs', kind: 'browser' });

const until = async (page, fn, a = null, { timeout = 90000, every = 200 } = {}) => {
    const t0 = Date.now();
    for (;;) {
        if (await page.evaluate(fn, a)) return true;
        if (Date.now() - t0 > timeout) throw new Error(`timed out: ${fn.toString().slice(0, 120)}`);
        await page.waitForTimeout(every);
    }
};
const bakesLanded = (page) => until(page, async () => {
    const m = await import('/frontend/modules/flashPanel/seedlingCompositeMap.js');
    return (m.seedlingCompositeMapStats?.().pending ?? 0) === 0;
}, null, { timeout: 180000, every: 200 });

const browser = await chromium.launch();
const out = { tag: TAG };
try {
    const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
    page.on('pageerror', (e) => console.log('pageerror', String(e)));
    await page.goto(`http://localhost:${PORT}/frontend/?game=adventure&seed=1&layout=desktop`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lm_tab', { timeout: 90000 });
    await until(page, async () => !!(await import('/frontend/modules/stateManager/index.js')).getLastRawJsonData()?.rawJsonData);

    // ── ONE file: the lab's rules.json, through the Presets panel's file door ──
    out.load = await page.evaluate(async () => {
        const lab = await import('/frontend/modules/tests/testCases/labApworldDoorTests.js');
        const { stringifyRulesJson } = await import('/frontend/modules/shared/rulesJsonBuilder.js');
        const sm = await import('/frontend/modules/stateManager/index.js');
        const ac = await import('/frontend/modules/procgenCore/atlasCache.js');
        const eb = (await import('/frontend/app/core/eventBus.js')).default;
        ac.atlasCache.clear();
        const built = await lab.buildWatchSet();
        eb.publish('ui:activatePanel', { panelId: 'presetsPanel' }, 'tests');
        let presets = null;
        for (let i = 0; i < 150 && !presets; i++) {
            presets = document.getElementById('presets-panel')?.__panel ?? null;
            if (!presets) await new Promise((r) => setTimeout(r, 100));
        }
        const text = stringifyRulesJson(built.rules, { indent: 2 });
        const rc = window.confirm; window.confirm = () => true;
        try { await presets.loadDocumentFile(new File([text], 'rules.json', { type: 'application/json' })); } finally { window.confirm = rc; }
        const id = built.rules.region_atlas['1'].atlas_id;
        for (let i = 0; i < 200 && sm.getLastRawJsonData()?.rawJsonData?.region_atlas?.['1']?.atlas_id !== id; i++) await new Promise((r) => setTimeout(r, 100));
        return { atlasId: id, bytes: text.length, carriesAtlas: !!built.rules.region_atlas['1'].atlas_document };
    });
    await until(page, async () => {
        const { stateManagerProxySingleton: sm } = await import('/frontend/modules/stateManager/index.js');
        return (sm.getStaticData?.()?.regions?.size ?? 0) > 0;
    });

    // ── the Region Graph, merged, map look ──
    const tab = page.locator('.lm_tab', { hasText: 'Region Graph' }).first();
    await tab.click();
    await tab.evaluate((t) => t.closest('.lm_stack')?.querySelector('.lm_maximise')?.click());
    await page.evaluate(async () => {
        const { default: s } = await import('/frontend/app/core/settingsManager.js');
        await s.updateSetting('moduleSettings.regionGraph.subRegionView', 'merged');
        await s.updateSetting('moduleSettings.regionGraph.nodeLook', 'map');
    });
    await until(page, () => Number(document.querySelector('.rg-map-look-canvas')?.dataset.cells ?? 0) > 0);
    await bakesLanded(page);
    await page.waitForTimeout(2500);
    out.regionGraph = await page.evaluate(() => {
        const l = document.querySelector('.region-graph-panel-container .rg-map-look-canvas')?.mapLook;
        const cells = l?.model ? [...l.model.cells.values()] : [];
        return { cells: cells.length, sized: cells.filter((c) => c.extent).length, modelBuilds: l?.modelBuilds ?? null };
    });
    const clip = await page.evaluate(() => document.querySelector('.region-graph-panel-container').getBoundingClientRect().toJSON());
    await page.screenshot({ path: join(OUT, `${TAG}-region-graph-map-look.png`), clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height } });
    await tab.evaluate((t) => t.closest('.lm_stack')?.querySelector('.lm_maximise')?.click());

    // ── the Region Map, lifted full-viewport ──
    out.regionMap = await page.evaluate(async () => {
        const sm = await import('/frontend/modules/stateManager/index.js');
        const ac = await import('/frontend/modules/procgenCore/atlasCache.js');
        const pm = (await import('/frontend/app/core/panelManager.js')).default;
        const rm = await import('/frontend/modules/regionMap/index.js');
        if (!rm.getPanelInstances().length) await pm.createPanelForComponent('regionMapPanel', 'Region Map', 2);
        const p = rm.getPanelInstances()[0];
        const host = document.createElement('div');
        Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '99999', background: '#000' });
        document.body.appendChild(host); host.appendChild(p.root);
        const raw = () => sm.getLastRawJsonData()?.rawJsonData;
        for (let i = 0; i < 200 && !(p.source?.rules === raw() && p.getDebugState()?.lastPaint?.cells > 0); i++) await new Promise((r) => setTimeout(r, 100));
        window.dispatchEvent(new Event('resize'));
        const cells = [...p.model.cells.values()];
        return { cells: cells.length, sized: cells.filter((c) => c.extent).length, atlasCache: ac.atlasCache.size,
            why: typeof ac.atlasFallbackWhy === 'function' ? ac.atlasFallbackWhy(raw(), '1') : '(no atlasFallbackWhy in this build)' };
    });
    await bakesLanded(page);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(OUT, `${TAG}-region-map.png`) });
} finally {
    await browser.close();
}
writeFileSync(join(OUT, `${TAG}.json`), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out));
