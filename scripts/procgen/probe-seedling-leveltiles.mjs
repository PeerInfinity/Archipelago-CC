#!/usr/bin/env node
/**
 * Seedling LEVELTILES, ON THE GAME (seedling fidelity LEVELTILES). ⚖ the maintainer 2026-12-20: the delivered set
 * re-tiles L3 (`seedlingSetPatches.L3_EXIT_TILES`) and L37 (`L37_STAIRS_TILES`) so the arrival that lands ON its exit
 * — L3 from L11 on `teleporter@96,128`, L37 from L97 on `stairsdown@576,144` — can step off it and leave.
 *
 * Every tape on a FRESH page. Two kinds of page:
 *   app      `seedling_playthrough` loaded by `?rules=` (the build the preset names): the app's OWN delivery
 *            (`levelSetExporter.vanillaRecordSet` → the AP rewrite → `planLevelSetChunks` → `botLoadLevels`). The set
 *            it delivered is READ BACK (`seedlingPlaybackSurface().wasm.deliveredSet`), its rooms 3 and 37 checked to
 *            hold the table's tiles, and the game's `botLevelSet().mounted` checked to be that set; then the tape
 *            plays through the page's own game (`botLoadTape`/`botStart`/`botDrain`).
 *   control  the bare game page, mounted with the vanilla delivery WITHOUT L37's four rows (`botLoadLevels`): today's
 *            L37, for the dash's control only.
 * A tape whose tick 0 is not at its boot is REFUSED (the row says so). The MODEL replays each tape on the very records
 * the game ran (`mountedRecordsOf` of the read-back set, or of the control's set): `MATCH`, or the first differing tick.
 *
 * Tapes (`frontend/modules/seedlingDemo/fidelityLevelTiles.js`, shared with the node rows):
 *   L3-exit        the solver's `reach-exit` from the L11 landing, no items (right off the exit, then left onto it)
 *   L37-stairs     the solver's `reach-exit` from the L97 landing, no items (up onto the new floor, then down)
 *   L37-suit-*     the Dark Suit (granted as the AP item), from the stairs: west, east, south — each ends on ground,
 *                  no death
 *   L37-dash       the Sword dash (`Progressive Sword` granted) from L37's north ground toward the stairs: does NOT
 *                  reach them (app); `--control`
 *                  adds the same tape on today's L37 (the backlog question: does the game cross?)
 *
 * Prints `PASS:`/`FAIL:` rows, `ROW {json}`, and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. `--out=<dir>` writes one
 * witness file per tape.
 * Prereqs: a dev server at the repo root (`--host=`, default http://localhost:8000); the wasm build, or SKIP. Takes the
 * box lock. Headless LOGIC-ONLY.
 *
 * Run: node scripts/procgen/probe-seedling-leveltiles.mjs [--host=http://localhost:8000] [--out=<dir>]
 *      [--only=L3-exit,L37-stairs,…] [--control] [--wait-for-box=<sec>]
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';
import { FLASH_PANEL, clickPanelTab, createRoomPlay, slotBlockOf } from './seedlingRoomPlay.js';
import { isBootFault, startWasmGame, withBootRetry, bootRetriesLine } from './seedlingProbeBoot.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
export const RULES_PATH = './presets/seedling_playthrough/AP_1/AP_1_rules.json';

/** The cells the table re-tiles, `[level, x, y, tx]` (x/y in tiles): the read-back must hold each. */
export const RETILED = Object.freeze([
    [3, 7, 8, 96], [3, 7, 7, 48],
    [37, 36, 8, 288], [37, 36, 7, 272], [37, 35, 8, 272], [37, 37, 8, 272],
]);

/** The first tick at which two `[t, level, x, y]` streams differ (null = MATCH). Exported for the unit rows. */
export function firstDivergence(game, model) {
    const n = Math.max(game.length, model.length);
    for (let i = 0; i < n; i += 1) {
        if (JSON.stringify(game[i] ?? null) !== JSON.stringify(model[i] ?? null)) {
            return { t: i, game: game[i] ?? null, model: model[i] ?? null };
        }
    }
    return null;
}

/** In-level position jumps (> 4 px on either axis in one tick: a respawn, never a walk). Exported for the unit rows. */
export function streamJumps(ticks) {
    return ticks.slice(1).flatMap((o, i) => {
        const p = ticks[i];
        return o[1] === p[1] && (Math.abs(o[2] - p[2]) > 4 || Math.abs(o[3] - p[3]) > 4) ? [{ t: o[0], from: p, to: o }] : [];
    });
}

/** The retiled cells a record list holds wrong: `[]` when every one is there. */
export function retiledMisses(recordOf) {
    const out = [];
    for (const [level, x, y, tx] of RETILED) {
        const r = recordOf(level);
        const tiles = Object.values(r?.layers ?? {}).filter((l) => l.name === 'tiles').flatMap((l) => l.tiles);
        const hit = tiles.filter((t) => t[0] === x && t[1] === y);
        if (hit.length !== 1 || hit[0][2] !== tx) out.push({ level, x, y, want: tx, have: hit.map((t) => t[2]) });
    }
    return out;
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const OUT = arg('out', '');
    const ONLY = arg('only', '');
    const CONTROL = flag('control');
    const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
    const { PIN_NAMES, parseTape, gameVisibleTape } = await M('tapeFormat.js');
    const { vanillaRecordSet } = await M('levelSetExporter.js');
    const { mountedRecordsOf } = await M('wasmWalkTape.js');
    const { levelSourceFromAtlas } = await M('atlasSource.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { runTape } = await M('tapeRunner.js');
    const { SEEDLING_SET_PATCHES, L37_STAIRS_TILES } = await M('seedlingSetPatches.js');
    const LT = await M('fidelityLevelTiles.js');
    const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
    const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
    const EMBED = readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json');
    const PRESET = readJson(`frontend/${RULES_PATH.slice(2)}`);
    const WASM_PAGE = slotBlockOf(PRESET, 'flash_panel')?.wasm ?? '';
    const BUILD = WASM_PAGE.split('/')[0];
    if (!WASM_PAGE || !existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', WASM_PAGE))) {
        console.log(`SKIP: no wasm artifact ${JSON.stringify(WASM_PAGE)}`);
        process.exit(0);
    }

    // The tapes: the solver arms on the DELIVERED rooms (the table, as the app delivers it), then the fixed ones.
    const DEL = LT.sourceOf(LT.deliveredMap(MAP));
    const TAPES = [
        ...LT.LEVELTILES_DOORS.map((d) => ({ id: d.door, page: 'app', door: d, tape: LT.levelTilesSolverArm(d, DEL).tape })),
        ...Object.keys(LT.SUIT_ARMS).map((side) => ({ id: `L37-suit-${side}`, page: 'app', side, tape: LT.suitArmTape(side),
            grant: { item: 'Dark Suit', flag: 'hasDarkSuit' } })),
        { id: 'L37-dash', page: 'app', tape: LT.dashTape(), grant: { item: 'Progressive Sword', flag: 'hasSword' } },
        ...(CONTROL ? [{ id: 'L37-dash-control', page: 'control', tape: LT.dashTape() }] : []),
    ].filter((x) => !ONLY || ONLY.split(',').includes(x.id));
    const CONTROL_SET = vanillaRecordSet(EMBED, MAP, {
        patches: SEEDLING_SET_PATCHES.filter((p) => !L37_STAIRS_TILES.includes(p)) }).set;
    console.log(`PAGE: ${WASM_PAGE} · ${TAPES.length} tape(s) · control set ${CONTROL_SET.set_id}`);

    takeBoxLockOrExit({ name: 'probe-seedling-leveltiles.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };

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
        const rp = createRoomPlay({ page, wasmPage: WASM_PAGE, logs, name: 'leveltiles' });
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

    const rows = [];
    const transitionsOf = (ticks) => ticks.slice(1).flatMap((o, i) => (o[1] === ticks[i][1] ? []
        : [{ t: o[0], from: ticks[i][1], to: o[1], at: [o[2], o[3]] }]));
    try {
        for (const T of TAPES) {
            const tape = parseTape({ ...T.tape, pins: [...PIN_NAMES] });
            // eslint-disable-next-line no-await-in-loop
            await withBootRetry(T.id, async () => {
                const opened = T.page === 'app' ? await openApp(T.grant) : await openControl(CONTROL_SET);
                const { page, delivered, mounted } = opened;
                const inFrame = T.page === 'app' ? (fn, a) => opened.rp.gameFrame().evaluate(fn, a) : (fn, a) => page.evaluate(fn, a);
                try {
                    const records = mountedRecordsOf(delivered);
                    const misses = retiledMisses((n) => records.get(n));
                    if (T.page === 'app') {
                        check(`${T.id}: the app's delivered set (${delivered.set_id}) carries the six re-tiled cells`, misses.length === 0,
                            JSON.stringify(misses));
                        check(`${T.id}: the game mounted that set`, mounted?.mounted === delivered.set_id,
                            `${mounted?.mounted} vs ${delivered.set_id}`);
                    } else {
                        check(`${T.id}: the control set keeps today's L37 (L3 re-tiled, L37 not)`,
                            JSON.stringify(misses.map((m) => m.level)) === '[37,37,37,37]' && mounted?.mounted === delivered.set_id,
                            JSON.stringify({ misses, mounted: mounted?.mounted }));
                    }
                    const g = await play(page, inFrame, tape);
                    const boot = tape.boot;
                    const t0 = g.ticks[0];
                    const model = runTape(tape, { levelSource: levelSourceFromAtlas(records) });
                    const mTicks = model.ticks.map((o) => [o.t, o.level, o.x, o.y]);
                    const bootOk = !!t0 && t0[0] === 0 && t0[1] === boot.level && t0[2] === mTicks[0][2] && t0[3] === mTicks[0][3];
                    const div = firstDivergence(g.ticks, mTicks);
                    const tr = transitionsOf(g.ticks);
                    // ⛓ `botStatus` names no death (`dead_frames` counts the frames the tape clock skipped: fades,
                    // crossings). A death respawns the player, a JUMP in the stream within one level; the model, which
                    // must match the stream tick for tick, names its own deaths.
                    const jumps = streamJumps(g.ticks);
                    const noDeath = jumps.length === 0 && model.playerDeaths.length === 0;
                    const row = { id: T.id, page: T.page, build: BUILD, set_id: delivered.set_id, mounted: mounted?.mounted ?? null,
                        boot, tick0: t0 ?? null, bootOk, observations: g.ticks.length, transitions: tr, jumps,
                        dead_frames: g.status.dead_frames ?? null, hits: g.status.hits ?? null, items: g.status.items ?? null,
                        final: g.ticks.at(-1) ?? null, model: { match: div === null, firstDivergence: div,
                            transitions: model.transitions, deaths: model.playerDeaths, final: mTicks.at(-1) },
                        tape: gameVisibleTape(tape), ticks: g.ticks };
                    rows.push(row);
                    console.log(`ROW ${JSON.stringify({ ...row, tape: undefined, ticks: undefined })}`);
                    if (T.grant) {
                        check(`${T.id}: the game held ${T.grant.flag} to the tape's end (granted as AP ${T.grant.item})`,
                            g.status.items?.[T.grant.flag] === true, JSON.stringify(g.status.items));
                    }
                    check(`${T.id}: tick 0 is the boot (${boot.level} @ ${mTicks[0][2]},${mTicks[0][3]})`, bootOk, JSON.stringify(t0));
                    if (!bootOk) return;
                    check(`${T.id}: the game ran the tape to its end`, g.ticks.length === tape.tick_count + 1, `${g.ticks.length} obs`);
                    if (T.door) {
                        check(`${T.id}: the game crosses to L${T.door.to} from the arrival, no death`,
                            tr.length === 1 && tr[0].from === T.door.boot.level && tr[0].to === T.door.to && noDeath, JSON.stringify(tr));
                    } else if (T.side) {
                        const last = g.ticks.at(-1);
                        const r37 = records.get(37);
                        const tile = Object.values(r37.layers).find((l) => l.name === 'tiles').tiles
                            .find((t) => t[0] === Math.floor(last[2] / 16) && t[1] === Math.floor(last[3] / 16));
                        check(`${T.id}: with the Dark Suit the player ends on ground (not lava), still in L37, no death`,
                            last[1] === 37 && tile && tile[2] !== 304 && tr.length === 0 && noDeath,
                            JSON.stringify({ last, tile, tr }));
                    } else if (T.page === 'app') {
                        check(`${T.id}: the Sword dash from the north ground does NOT reach the stairs (no L97)`,
                            !tr.some((x) => x.to === 97), JSON.stringify(tr));
                    } else {
                        console.log(`INFO: ${T.id}: today's L37 — the game ${tr.some((x) => x.to === 97) ? 'CROSSES' : 'does NOT cross'} to L97 (${JSON.stringify(tr)})`);
                    }
                    if (T.page === 'control') {
                        // today's L37 is the BACKLOG question (does the game cross?); past L37 the dash chains through
                        // L97 → L96 → L82 arrivals this slice does not touch, so the model is held to the game through
                        // the crossing out of L37 and any later divergence is a row, not a verdict.
                        const out = tr.find((x) => x.from === 37);
                        const upTo = out ? out.t : g.ticks.length - 1;
                        const early = firstDivergence(g.ticks.slice(0, upTo + 1), mTicks.slice(0, upTo + 1));
                        check(`${T.id}: the model replays the game's stream through t${upTo} (${early === null ? 'MATCH' : `first divergence t${early.t}`})`,
                            early === null, JSON.stringify(early));
                        console.log(`INFO: ${T.id}: whole stream ${div === null ? 'MATCH' : `first divergence t${div.t} ${JSON.stringify(div)}`}`);
                    } else {
                        check(`${T.id}: the model replays the game's stream (${div === null ? 'MATCH' : `first divergence t${div.t}`})`, div === null,
                            JSON.stringify(div));
                    }
                } catch (e) {
                    if (isBootFault(e)) throw e;
                    console.log(`PAGE LOGS (last 15):\n${opened.logs.slice(-15).join('\n')}`);
                    check(`${T.id}: the tape played`, false, String(e.message).split('\n')[0]);
                } finally {
                    await page.close();
                }
            });
        }
    } finally {
        await browser.close();
    }
    console.log(bootRetriesLine());
    if (OUT) {
        mkdirSync(OUT, { recursive: true });
        for (const r of rows) writeFileSync(join(OUT, `${r.id}.json`), `${JSON.stringify(r, null, 1)}\n`);
        console.log(`wrote ${rows.length} witness file(s) to ${OUT}`);
    }
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}
