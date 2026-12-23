#!/usr/bin/env node
/**
 * L0's east rock, and L16's stairs again, ON THE GAME (slice rules-l0-rock-west). A copy of the base slice's
 * `l16-stairs-witness.mjs` that plays either family: `--family=l0` (`fidelityL0Rock.js`) or `--family=l16`
 * (`fidelityL16Stairs.js`), every arm on a FRESH page.
 *   app      the `?rules=` page: the app's OWN delivery, read back. Arms with no staged clears run here.
 *   control  the bare game page mounted with a set of ours: the control rooms, and every arm that stages a clear.
 * `botStatus()` is polled in the page while the tape runs: the ticks where the game's own hit counter rose, and the ticks where
 * a saved flag was written. The model replays each tape on the very records the game ran.
 *
 * Run (dev server on 8000): node <this file> --family=l0|l16 --out=<dir> [--only=<id>,…] [--runs=2]
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..', '..', '..');
const P = (p) => import(join(REPO, 'scripts/procgen', p));
const { HEADLESS_LOGIC_ONLY_ARGS } = await P('headlessChromium.js');
const { assertLogicOnlyChannel } = await P('seedlingChannel.js');
const { takeBoxLockOrExit } = await P('boxLock.js');
const { arg } = await P('reference/lib.mjs');
const { FLASH_PANEL, clickPanelTab, createRoomPlay, slotBlockOf } = await P('seedlingRoomPlay.js');
const { isBootFault, startWasmGame, withBootRetry } = await P('seedlingProbeBoot.js');
const RULES_PATH = arg('rules', './presets/seedling_playthrough/AP_1/AP_1_rules.json');
const HOST = arg('host', 'http://localhost:8000');
const OUT = arg('out', '');
const ONLY = arg('only', '');
const RUNS = Number(arg('runs', '2'));
const FAMILY = arg('family', 'l0');
const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
const { PIN_NAMES, parseTape, gameVisibleTape } = await M('tapeFormat.js');
const { vanillaRecordSet } = await M('levelSetExporter.js');
const { mountedRecordsOf } = await M('wasmWalkTape.js');
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { planLevelSetChunks } = await M('levelSetValidator.js');
const { runTape } = await M('tapeRunner.js');
const A = await M(FAMILY === 'l0' ? 'fidelityL0Rock.js' : 'fidelityL16Stairs.js');
const ARMS = FAMILY === 'l0' ? A.L0_ROCK_ARMS : A.L16_STAIRS_ARMS;
const tapeOf = FAMILY === 'l0' ? A.l0RockTape : A.l16StairsTape;
const CONTROL = FAMILY === 'l0' ? 'old-rock' : 'no-walls';
const GRANTS = { hasSword: 'Progressive Sword', hasSpear: 'Ghost Spear', hasFire: 'Fire' };
const LT = await M('fidelityLevelTiles.js');
const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
const EMBED = readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json');
const WASM_PAGE = slotBlockOf(readJson(`frontend/${RULES_PATH.slice(2)}`), 'flash_panel').wasm;
if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', WASM_PAGE))) throw new Error(`no wasm build ${WASM_PAGE}`);
const SETS = { delivered: vanillaRecordSet(EMBED, MAP).set, [CONTROL]: vanillaRecordSet(EMBED, MAP, { patches: A.controlPatches() }).set };
const SRC = { delivered: LT.sourceOf(LT.deliveredMap(MAP)), [CONTROL]: LT.sourceOf(FAMILY === 'l0' ? A.withOldRock(MAP) : A.withoutLaneWalls(MAP)) };
console.log(`PAGE ${WASM_PAGE} · delivered ${SETS.delivered.set_id} · ${CONTROL} ${SETS[CONTROL].set_id}`);
takeBoxLockOrExit({ name: 'room-witness.mjs', kind: 'browser' });
const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    /**
     * The app page: `?rules=`, the wasm booted, the AP load done; `{page, rp, logs, delivered, mounted}`. ⛓ The app
     * holds the game's item flags to the AP inventory (measured: a tape's `seam.items.hasDarkSuit` reads false at the
     * end on this page), so an arm's item is GRANTED the player's way (`stateManagerProxy.addItemToInventory`) and
     * waited into the game's own readout before the tape loads.
     */
    async function openApp(grant) {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        const logs = [];
        page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        const rp = createRoomPlay({ page, wasmPage: WASM_PAGE, logs, name: 'roomwitness' });
        try {
            await page.goto(`${HOST}/frontend/?rules=${RULES_PATH}`, { waitUntil: 'domcontentloaded' });
            await rp.waitFor('rules loaded', () => page.evaluate(() => window.stateManagerProxy?.getStaticData?.()?.regions?.size > 0));
            await rp.installWatchers();
            await rp.waitFor('the flashPanel tab activated', () => clickPanelTab(page, FLASH_PANEL));
            await rp.waitFor('wasm iframe mounted', async () => page.frames().some((fr) => fr.url().includes(WASM_PAGE)));
            await startWasmGame(() => rp.gameFrame(), { logs });
            await assertLogicOnlyChannel(rp.gameFrame());
            await rp.waitForApLoad(180000);
            await rp.waitFor('the delivered set', () => page.evaluate(async () => {
                const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
                return !!p?.seedlingPlaybackSurface?.()?.wasm?.deliveredSet;
            }), 120000);
        } catch (e) {
            await page.close();
            throw e;
        }
        if (grant) {
            await page.evaluate(async (name) => {
                const { default: proxy } = await import('./modules/stateManager/stateManagerProxySingleton.js');
                await proxy.addItemToInventory(name);
            }, grant.item);
            await rp.waitFor(`${grant.item} in the game (${grant.flag})`, async () => {
                const st = JSON.parse(String(await rp.gameFrame().evaluate(() => window.__swfBridge.game.botStatus())));
                return st?.items?.[grant.flag] === true;
            }, 60000);
        }
        const delivered = JSON.parse(await page.evaluate(async () => {
            const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
            return JSON.stringify(p.seedlingPlaybackSurface().wasm.deliveredSet);
        }));
        const mounted = await rp.readLevelSet();
        return { page, rp, logs, delivered, mounted };
    }

    /** The control page: the bare game, mounted with `set`. */
    async function openControl(set) {
        const page = await browser.newPage();
        const logs = [];
        page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${WASM_PAGE}`, { waitUntil: 'domcontentloaded' });
        await startWasmGame(() => page, { logs });
        await assertLogicOnlyChannel(page);
        const answers = [];
        for (const c of planLevelSetChunks(set).chunks) {
            // eslint-disable-next-line no-await-in-loop
            answers.push(await page.evaluate((s) => String(window.__swfBridge.game.botLoadLevels(s)), JSON.stringify(c)));
        }
        if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
        const mounted = JSON.parse(await page.evaluate(() => String(window.__swfBridge.game.botLevelSet())));
        return { page, logs, delivered: set, mounted };
    }

    /** Play `tape` through the page's game (`inFrame` evaluates in the frame that holds it); `{status, ticks}`. */
    async function play(page, inFrame, tape) {
        const call = (name, a) => inFrame((args) => {
            const [n, x] = args;
            const g = window.__swfBridge && window.__swfBridge.game;
            if (!g || typeof g[n] !== 'function') return null;
            return String(x === undefined ? g[n]() : g[n](x));
        }, [name, a]);
        if (await call('botLoadTape', JSON.stringify(gameVisibleTape(tape))) !== 'ok') throw new Error('botLoadTape');
        if (await call('botStart') !== 'ok') throw new Error('botStart');
        const t0 = Date.now();
        for (;;) {
            // eslint-disable-next-line no-await-in-loop
            const st = JSON.parse((await call('botStatus')) ?? 'null');
            if (st?.error) throw new Error(`botStatus: ${st.error}`);
            if (st?.finished) {
                const drained = JSON.parse((await call('botDrain')) ?? 'null');
                return { status: st, ticks: (drained?.ticks ?? []).map((o) => [o.t, o.level, o.x, o.y]) };
            }
            if (Date.now() - t0 > 10 * 60 * 1000) throw new Error('timeout waiting for the tape to finish');
            // eslint-disable-next-line no-await-in-loop
            await page.waitForTimeout(250);
        }
    }


/** Sample the game's player hits and Bobs inside the page, every 2 ms, by tick. */
const watch = (inFrame) => inFrame(() => {
    const g = window.__swfBridge.game;
    window.__l16 = {};
    window.__l16t = setInterval(() => {
        const st = JSON.parse(String(g.botStatus()));
        const t = st.tick ?? st.t ?? null;
        if (t === null || window.__l16[t]) return;
        const pl = st.player ?? {};
        const mob = JSON.parse(String(g.botMobiles()));
        window.__l16[t] = { level: st.level ?? null, hits: pl.hits ?? st.hits ?? null, timer: pl.hits_timer ?? null, cleared: st.persistence_cleared ?? null,
            bobs: (mob.mobiles ?? mob.bodies ?? mob ?? []).filter?.((m) => /Bob$/.test(m.type ?? m.class ?? m.cls ?? '')).map((m) => [m.x, m.y]) ?? null };
    }, 2);
}, null);
let failed = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failed += 1; };
if (OUT) mkdirSync(OUT, { recursive: true });
for (const arm of ARMS.filter((a) => !ONLY || ONLY.split(',').includes(a.id))) {
    const tape = parseTape({ ...tapeOf(arm, SRC[arm.room]), pins: [...PIN_NAMES] });
    const page0 = arm.room === 'delivered' && tape.persistence.length === 0 ? 'app' : 'control';
    const runs = [];
    for (let k = 1; k <= RUNS; k += 1) {
        await withBootRetry(arm.id, async () => {
            const grant = page0 === 'app' && arm.items.length ? { item: GRANTS[arm.items[0]], flag: arm.items[0] } : null;
            const o = page0 === 'app' ? await openApp(grant) : await openControl(SETS[arm.room]);
            const inFrame = page0 === 'app' ? (fn, a) => o.rp.gameFrame().evaluate(fn, a) : (fn, a) => o.page.evaluate(fn, a);
            try {
                await watch(inFrame);
                const g = await play(o.page, inFrame, tape);
                const polled = await inFrame(() => { clearInterval(window.__l16t); return window.__l16; }, null);
                const src = levelSourceFromAtlas(mountedRecordsOf(o.delivered));
                const model = runTape(tape, { levelSource: src });
                const mt = model.ticks.map((x) => [x.t, x.level, x.x, x.y]);
                const at = g.ticks.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(mt[i]));
                const div = at < 0 && mt.length === g.ticks.length ? null : { t: at < 0 ? g.ticks.length : at, game: g.ticks[at] ?? null, model: mt[at] ?? null };
                const crossings = g.ticks.slice(1).flatMap((x, i) => (x[1] === g.ticks[i][1] ? [] : [{ t: x[0], from: g.ticks[i][1], to: x[1], at: [x[2], x[3]] }]));
                const hitRises = [];
                let last = 0;
                const flags = [];
                for (const [t, v] of Object.entries(polled).sort((p, q) => p[0] - q[0])) { if (v.hits > last) hitRises.push(Number(t)); last = v.hits ?? last;
                    const key = JSON.stringify(v.cleared); if (v.cleared && key !== flags.at(-1)?.[1]) flags.push([Number(t), key, v.level]); }
                runs.push({ run: k, set_id: o.delivered.set_id, mounted: o.mounted?.mounted ?? null, crossings, sampled: Object.keys(polled).length, hitRises, flags: flags.map(([t, k, lv]) => ({ t, level: lv, cleared: JSON.parse(k) })), canSwim: g.status.items?.canSwim ?? null,
                    rocksBroken: model.rocksBroken.map((b) => ({ id: b.id, hitTick: b.hitTick, goneAt: b.goneAt })),
                    hitsAtEnd: g.status.player?.hits ?? g.status.hits ?? null, model: { match: div === null, firstDivergence: div, hits: model.playerHits.map((h) => [h.t, h.source, h.id]), deaths: model.playerDeaths.length },
                    bobs: Object.fromEntries(Object.entries(polled).map(([t, v]) => [t, v.bobs])), ticks: g.ticks, status: g.status });
                const want = JSON.stringify(arm.crossings);
                const w = `${arm.id} #${k} (${page0})`;
                check(`${w}: the game mounted ${o.delivered.set_id}`, o.mounted?.mounted === o.delivered.set_id);
                check(`${w}: crossings ${want}`, JSON.stringify(crossings.map((c) => [c.from, c.to])) === want, JSON.stringify(crossings));
                check(`${w}: ${arm.hit ? 'hit' : 'no hit'}`, (hitRises.length > 0) === (arm.hit ?? false), `rises ${hitRises.slice(0, 5)} · ${Object.keys(polled).length}/${g.ticks.length} ticks sampled`);
                check(`${w}: the model gives the game's stream${arm.heldTo ? ' up to the first hit' : ''}`, div === null || (arm.heldTo === 'first-hit' && div.t > model.playerHits[0].t), JSON.stringify(div));
            } catch (e) {
                if (isBootFault(e)) throw e;
                check(`${arm.id} #${k}: the tape played`, false, String(e.message).split('\n')[0]);
            } finally { await o.page.close(); }
        });
    }
    if (OUT && runs.length) {
        const same = runs.every((r) => JSON.stringify(r.ticks) === JSON.stringify(runs[0].ticks));
        check(`${arm.id}: ${runs.length} runs, one stream`, same);
        const slim = runs.map(({ ticks, status, bobs, ...r }) => r);
        writeFileSync(join(OUT, `${arm.id}.json`), `${JSON.stringify({ id: arm.id, page: page0, build: WASM_PAGE.split('/')[0], room: arm.room,
            items: arm.items, runs: slim, tape: gameVisibleTape(tape), ticks: runs[0].ticks, bobs: runs[0].bobs })}\n`);
    }
}
await browser.close();
console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
