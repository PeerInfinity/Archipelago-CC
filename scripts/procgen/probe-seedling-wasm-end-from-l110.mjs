#!/usr/bin/env node
/**
 * MEASURE ONLY, never merged: probe-seedling-walk-order.mjs started at Level 113 (behind the Owl) on wasm. Every location but the Seed and the
 * events of Levels 113 and up is checked through the app's own paths, the app moves the player to level_113, and the bot plays on.
 *
 * Seedling WALK ORDER (slice `bot-route-chooser`, ⚖ the user 2026-10-20: *"the playback bot restarts the second
 * dungeon twice because the sphere order says to collect some seals elsewhere first"*) — the Playback Bot plays
 * `seedling_playthrough` from the new game under a walk order (`playbackBot/walkOrder.js`) on the real page, and this
 * records what it did through Dungeon2: the locations it checked, in order, and the Restarts it took. Headless
 * logic-only, under the box lock; every session on a FRESH page. Report-and-check, not a survey: the game's own
 * solver walks every leg, so a leg the game cannot walk shows up as a stall or a named stop.
 *
 *   W / J  (wasm / JS — the same rows):
 *     1. the new game at the start; the derived sphere log loaded, the bot's walk order set (`--order=`);
 *     2. the bot plays until `--until=` is checked (default: L20's Shield, the end of Dungeon2), or it stops, or
 *        `--budget-s` runs out;
 *     3. the rows: the check order and the bot's route stats (`getRouteStats`); with `--expect=` (a comma list of
 *        location names), the check order must begin with it, and `--max-restarts=` bounds the Restarts.
 *
 * The offline answer it checks (`measure-bot-route-orders.mjs`, `reachable-cheapest` and `sphere-cheapest`): L86's
 * chest, L17's chest, a Restart to L10's Sword, L11, L36, L19's Boss Key 0 and Shieldspire, L20's Shield — ONE Restart
 * (in order: two).
 *
 * The `result` row carries the walk-order choices' wall time (`getChoiceTimings`: choices, totalMs, maxMs, and the
 * hypothetical states `+pocket-item` built).
 *
 * Prints `PASS:`/`FAIL:` rows, `ROW <tag> {json}` measurement rows, and `ALL CHECKS PASSED` /
 * `N CHECK(S) FAILED` (exit 1).
 *
 * Prereqs: a dev server at the repo root (`--host=`, default http://localhost:8000); the wasm build (the
 * `flashPanel/wasm` submodule), or W SKIPs.
 *
 * Run: node scripts/procgen/probe-seedling-walk-order.mjs [--host=http://localhost:8000] [--only=J,W]
 *      [--order=reachable-cheapest|sphere-cheapest|sphere-in-order|sphere-cheapest+sweep+grab|
 *       reachable-cheapest+pocket-item|reachable-cheapest+pocket-item+grab|reachable-cheapest+lookahead]
 *      [--until=<location>] [--budget-s=1800]
 *      [--expect=<loc>,<loc>,…] [--max-restarts=<n>] [--preset=<id>] [--trace] [--stall-s=<n>] [--stall-any]
 *      [--speed=<n>] [--result-dir=<dir>] [--result-note=<text>]
 *
 * `--preset=<id>` (ER E6; default `seedling_playthrough`, and without it nothing moves): WHICH WORLD is played — a
 * directory under `frontend/presets/` whose `AP_1/AP_1_rules.json` is loaded by `?rules=`. The sphere log is derived
 * from that file as before, so `--preset=seedling_er --until="Level 115 - The Seed"` plays the entrance-randomized
 * world from the new game. The offline answers quoted above are the playthrough's.
 * `--trace` adds a `ROW <tag> at {region, status, log}` row each time the bot's region or status changes (off: no
 * row moves). `--stall-s=<n>` ends a session whose bot has sat in an `error:` status, nothing moving, for n seconds
 * (off: the session waits for the bound, a stop or the budget, as before).
 * `--stall-any` (off): with it `--stall-s` counts every status, not only `error:`. A bot whose solver keeps refusing says
 * "walking to …" for good (seedling_er, L40's chest, 2026-12-28), which would wait out a whole game's budget.
 * `--speed=<n>` (default 1): the JS runtime's game speed (`flashPanel.seedlingJsSpeed`, 0.25 to 16), a session override set
 * before the page mounts; it needs `--only=J`. The rows then carry `speedReached`, the page's own rate over its last second.
 * `--result-dir=<dir>` (off: no file) writes ONE JSON file per session into <dir> (`playthroughResult.js`; `~/` is read),
 * so it needs `--until=` to be the world's goal; `--result-note=<text>` goes in front of the file's `how`.
 */
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { FLASH_PANEL, clickPanelTab, createRoomPlay, slotBlockOf } from './seedlingRoomPlay.js';
import { playthroughResult, resultDirOf, runSeconds, speedOf, stoppedText, writePlaythroughResult } from './playthroughResult.js';
import { SPEED_SETTING_KEY } from '../../frontend/modules/flashPanel/seedlingGameSpeedSettings.js';
import { execFileSync } from 'node:child_process';
import { bootRetriesLine, isBootFault, startWasmGame, withBootRetry } from './seedlingProbeBoot.js';

argvHelp(import.meta.url);

/** The world played when `--preset=` names none. */
export const DEFAULT_PRESET = 'seedling_playthrough';
/** A preset's rules file (served path relative to `frontend/`); a preset is a directory name, never a path. */
export function rulesPathOf(preset) {
    if (typeof preset !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(preset)) {
        throw new Error(`--preset=${preset} — a preset is a directory name under frontend/presets/`);
    }
    return `./presets/${preset}/AP_1/AP_1_rules.json`;
}
/** The default preset, by its rules file. */
export const RULES_PATH = rulesPathOf(DEFAULT_PRESET);
/** The JS runtime's page (`flashPanelUI.JS_RUNTIME_PAGE`'s file name). */
const JS_PAGE = 'jsRuntime.html';

/** The playthrough mode of a session: which world, on which runtime (`J` / `W`). null: the board has no such mode. */
export const playthroughModeOf = (preset, session) => ({
    'seedling_playthrough J': 'js', 'seedling_playthrough W': 'wasm', 'seedling_er J': 'js-er' }[`${preset} ${session}`] ?? null);
/** A rules document's places (no events) and the one that holds its goal. */
export function placesOf(rules) {
    const goal = rules.game_info?.['1']?.completion_condition?.item ?? null;
    const places = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []).filter((l) => l.id !== null && l.id !== undefined);
    return { names: places.map((l) => l.name), goal: places.find((l) => goal !== null && l.item?.name === goal)?.name ?? null };
}
/** One session's result file. `end`: the bot's state at the end, with `timedOut` when the budget ended it. */
export function resultOfSession(end, { preset, session, rules, order, note = null, seed = 1, speed = 1, seconds, commit, at = new Date() }) {
    const { names, goal } = placesOf(rules);
    const reached = names.filter((n) => end.checked.includes(n)).length;
    const how = [note, 'whole game by the bot',
        preset === 'seedling_er' ? 'original items, stairs shuffled' : 'original items', `walk order ${order}`, 'probe-seedling-walk-order'].filter(Boolean).join(', ');
    return playthroughResult({ mode: playthroughModeOf(preset, session), at, reached, total: names.length,
        finished: reached === names.length || end.checked.includes(goal),
        stopped: stoppedText({ status: end.status, region: end.region, limit: end.timedOut ? 'time' : end.stalled && !/^error/.test(end.status) ? 'stall' : null }),
        error: end.status, seconds, speed, how, seed, commit });
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HERE = dirname(fileURLToPath(import.meta.url));
    const REPO = join(HERE, '..', '..');
    /**
     * @own-argv `arg(name, null)` answers null; lib's arg answers the string "null"
     */
    const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))
        ?.slice(name.length + 3) ?? fallback);
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const SESSIONS = arg('only', 'W').split(',').filter(Boolean);
    const BUDGET_MS = Number(arg('budget-s', '2400')) * 1000;
    const ORDER = arg('order', 'sphere-in-order');
    const UNTIL = arg('until', 'Level 115 - The Seed');
    const EXPECT = arg('expect', '') ? arg('expect', '').split(',') : null;
    const MAX_RESTARTS = arg('max-restarts', null) === null ? null : Number(arg('max-restarts', null));
    const TRACE = true;
    const STALL_MS = Number(arg('stall-s', '300')) * 1000;
    const STALL_ANY = true;
    if (STALL_ANY && STALL_MS === null) { console.error('ERROR: --stall-any needs --stall-s=<n>'); process.exit(2); }
    let SPEED;
    try { SPEED = speedOf(arg('speed', null), { js: SESSIONS.every((s) => s === 'J') }); } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(2); }
    const PRESET_ID = arg('preset', DEFAULT_PRESET);
    let RULES;
    try { RULES = rulesPathOf(PRESET_ID); } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(2); }
    if (!existsSync(join(REPO, 'frontend', RULES))) {
        console.error(`ERROR: --preset=${PRESET_ID}: no ${join('frontend', RULES)}`);
        process.exit(2);
    }
    const PRESET = JSON.parse(readFileSync(join(REPO, 'frontend', RULES), 'utf8'));
    const RESULT_DIR = resultDirOf(arg('result-dir', ''));
    const RESULT_NOTE = arg('result-note', '') || null;
    if (RESULT_DIR) {
        const { goal } = placesOf(PRESET);
        const none = SESSIONS.filter((S) => !playthroughModeOf(PRESET_ID, S));
        if (UNTIL !== goal || none.length) {
            console.error(UNTIL !== goal ? `ERROR: --result-dir is for a whole game: --until must be its goal, "${goal}"`
                : `ERROR: --result-dir: there is no playthrough mode for ${PRESET_ID} in session ${none.join(',')}`);
            process.exit(2);
        }
    }
    takeBoxLockOrExit({ name: 'probe-seedling-walk-order.mjs', kind: 'browser' });
    const COMMIT = RESULT_DIR ? execFileSync('git', ['-C', REPO, 'rev-parse', '--short=10', 'HEAD'], { encoding: 'utf8' }).trim() : null;
    const START = PRESET.regions['1'].Menu.exits[0].connected_region;
    const WASM_PAGE = slotBlockOf(PRESET, 'flash_panel')?.wasm ?? '';
    const haveWasm = !!WASM_PAGE && existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', WASM_PAGE));
    if (PRESET_ID !== DEFAULT_PRESET) console.log(`INFO: preset ${PRESET_ID} (${RULES})`);
    console.log(`INFO: walk order ${ORDER}; until "${UNTIL}"; start ${START}; budget ${BUDGET_MS / 1000} s${SPEED === 1 ? '' : `; game speed ${SPEED}`}`);
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    let failed = 0;
    for (const S of SESSIONS) {
        if (S === 'W' && !haveWasm) { console.log(`SKIP: W — seedling wasm artifact not staged (${JSON.stringify(WASM_PAGE)})`); continue; }
        console.log(`INFO: ── session ${S} (a fresh page) ──`);
        // eslint-disable-next-line no-await-in-loop
        failed += await withBootRetry(S, () => runSession(S));
    }
    await browser.close();
    console.log(bootRetriesLine());
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);

    async function runSession(S) {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        const logs = [];
        page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        const framePage = S === 'J' ? JS_PAGE : WASM_PAGE;
        const rp = createRoomPlay({ page, wasmPage: framePage, logs, name: `wo-${S}` });
        const { check, waitFor } = rp;
        const out = (tag, o) => console.log(`ROW ${S} ${tag} ${JSON.stringify(o)}`);
        // `--speed=` only: the JS page's rate meter (its last second), so a slower machine is seen in the rows
        const reachedSpeed = async () => (SPEED === 1 ? {} : { speedReached: await rp.gameFrame()?.evaluate(() => window.__seedlingJsClock?.achievedSpeed ?? null).catch(() => null) ?? null });
        const botState = () => page.evaluate(async () => {
            const { getActivePanel } = await import('./modules/playbackBot/index.js');
            const bot = getActivePanel()?.getBot?.();
            const checked = window.stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations ?? [];
            return { status: bot?.getStatus?.() ?? '', region: bot?.getCurrentRegion?.() ?? null,
                active: bot?.isActive?.() ?? null, stats: bot?.getRouteStats?.() ?? null, order: bot?.getWalkOrder?.() ?? null,
                timings: bot?.getChoiceTimings?.() ?? null,
                checks: [...(window.__checks ?? [])], checked: [...checked], log: (bot?.getLog?.() ?? []).slice(-8) };
        });

        try {
            await page.goto(`${HOST}/frontend/?rules=${RULES}`, { waitUntil: 'domcontentloaded' });
            await rp.waitFor('rules loaded', () => page.evaluate(() => window.stateManagerProxy?.getStaticData?.()?.regions?.size > 0));
            await rp.installWatchers();
            if (S === 'J') {
                await page.evaluate(async ({ key, speed }) => {
                    const sm = (await import('./app/core/settingsManager.js')).default;
                    await sm.updateSetting('moduleSettings.flashPanel.runtime', 'js', { persist: false });
                    if (speed !== 1) await sm.updateSetting(key, speed, { persist: false });
                }, { key: SPEED_SETTING_KEY, speed: SPEED });
                await rp.waitFor('the flashPanel tab activated', () => clickPanelTab(page, FLASH_PANEL));
                await rp.waitFor('JS runtime iframe mounted', async () => page.frames().some((fr) => fr.url().includes(JS_PAGE)), 60000);
            } else {
                await rp.waitFor('the flashPanel tab activated', () => clickPanelTab(page, FLASH_PANEL));
                await rp.waitFor('wasm iframe mounted', async () => page.frames().some((fr) => fr.url().includes(WASM_PAGE)));
                await startWasmGame(() => rp.gameFrame(), { logs });
                await assertLogicOnlyChannel(rp.gameFrame());
            }
            await rp.waitForApLoad(180000);
            await rp.waitFor('checks watched', () => page.evaluate(async () => {
                window.__checks = window.__checks ?? [];
                const { getActivePanelInstance, getDispatcher } = await import('./modules/flashPanel/index.js');
                const ds = [getActivePanelInstance()?.adapter?.dispatcher, getDispatcher()].filter(Boolean);
                if (ds.length === 0) return false;
                for (const d of ds) {
                    if (d.__wo) continue;
                    const orig = d.publish.bind(d);
                    d.publish = (n, p, o) => {
                        if (n === 'user:locationCheck' && !window.__checks.includes(p?.locationName)) window.__checks.push(p?.locationName ?? null);
                        return orig(n, p, o);
                    };
                    d.__wo = true;
                }
                return true;
            }), 20000);
            await page.waitForTimeout(1500);

            // 0. THE HEAD START.
            const head = await page.evaluate(async ({ rulesPath }) => {
                const rules = await (await fetch(rulesPath)).json();
                const levelOf = (region) => Number(/^level_(\d+)/.exec(region)?.[1] ?? -1);
                const all = Object.entries(rules.regions['1']).flatMap(([region, v]) => (v.locations ?? []).map((l) => ({ name: l.name, region, event: l.id === null || l.id === undefined })));
                const left = all.filter((l) => l.name === 'Level 115 - The Seed' || (l.event && levelOf(l.region) >= 113)).map((l) => l.name);
                const want = all.filter((l) => !left.includes(l.name));
                const F = await import('./modules/flashPanel/index.js');
                const sm = (await import('./modules/stateManager/index.js')).stateManagerProxySingleton;
                const glue = F.getSeedlingRegionGlue(), d = glue.getDispatcher(), panel = F.getActivePanelInstance();
                const have = () => new Set(sm.getLatestStateSnapshot()?.checkedLocations ?? []);
                const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
                let passes = 0;
                for (; passes < 80; passes += 1) {
                    const before = have(), missing = want.filter((l) => !before.has(l.name));
                    if (!missing.length) break;
                    for (const l of missing) {
                        if (l.event) { try { await glue.collectEvent?.(l.name); } catch { /* counted below */ } }
                        else d.publish('user:locationCheck', { locationName: l.name, originator: 'FlashPanel', originalDOMEvent: false, reportedByGame: true }, { initialTarget: 'bottom' });
                    }
                    await sm.pingWorker('l110-head-start', 10000).catch(() => null);
                    for (let i = 0; i < 60 && want.filter((l) => !have().has(l.name)).length === missing.length; i += 1) await sleep(100);
                    if (want.filter((l) => !have().has(l.name)).length === missing.length) break;
                }
                const queued = () => (panel.adapter?.invokeQueue ?? []).filter((i) => i?.invocation).length;
                for (let i = 0; i < 600 && queued() > 0; i += 1) await sleep(100);
                await sleep(3000);
                const TO = Object.keys(rules.regions['1']).find((r) => /^level_113(__|$)/.test(r));
                const door = Object.entries(rules.regions['1']).filter(([r]) => /^level_112(__|$)/.test(r)).flatMap(([, v]) => v.exits ?? []).find((e) => e.connected_region === TO)?.name ?? null;
                d.publish('user:regionMove', { sourceRegion: glue.binding.region, targetRegion: TO, exitName: door, source: 'tests-tools-teleport' }, { initialTarget: 'bottom' });
                for (let i = 0; i < 300 && !(glue.binding.region === TO && !glue.binding.pendingArrival); i += 1) await sleep(100);
                await sleep(3000);
                return { want: want.length, missing: want.filter((l) => !have().has(l.name)).map((l) => l.name), left, passes, queued: queued(), region: glue.binding.region, pending: !!glue.binding.pendingArrival, to: TO, door, exits: rules.regions['1'][TO].exits.map((e) => e.name) };
            }, { rulesPath: RULES });
            out('head start', head);
            check(`${S}: 47 places and the earlier events checked, the player in level_113`, head.missing.length === 0 && head.region === head.to && !head.pending, JSON.stringify(head));

            // 0b. THE CAPTURE: what each solve was asked from (the staging, goal, settings) and the keys it answered.
            await page.evaluate(async () => {
                const { getSeedlingWasmSolveServices } = await import('./modules/flashPanel/index.js');
                const wrapped = new WeakSet();
                let n = 0;
                const wrap = () => {
                    for (const svc of getSeedlingWasmSolveServices()) {
                        if (wrapped.has(svc)) continue;
                        wrapped.add(svc);
                        if (svc.stats?.solves) console.log(`[CAP] MISSED ${svc.stats.solves}`);
                        const start = svc.start.bind(svc);
                        svc.start = (request, opts) => {
                            const i = n; n += 1;
                            const { staging, solverGoal, name, capabilities, equips, scratchPersistence, perTick } = request ?? {};
                            console.log(`[CAP] ASK ${i} ${JSON.stringify({ name, solverGoal, staging, capabilities, equips, scratchPersistence, perTick: perTick?.length ?? null })}`);
                            const h = start(request, opts);
                            const t = setInterval(() => {
                                if (!h.settled) return;
                                clearInterval(t);
                                const r = h.result;
                                console.log(`[CAP] ANSWER ${i} ${JSON.stringify({ ok: r?.ok ?? null, message: r?.ok ? null : String(r?.message ?? '').slice(0, 300), ticks: r?.plan?.solution?.length ?? null, solution: (r?.plan?.solution ?? []).map((k) => [...k].join('+')) })}`);
                            }, 50);
                            return h;
                        };
                    }
                };
                wrap();
                setInterval(wrap, 25);
            });

            // 0c. THE OWL AND HIS PODS, polled about every third tick while a room has pods.
            await rp.gameFrame().evaluate(() => {
                const rows = []; window.__owlRows = rows; let last = '';
                setInterval(() => {
                    try {
                        const t = window.__swfBridge?.game?.botMobiles?.();
                        if (!t || t === last || rows.length > 6000) return;
                        last = t;
                        const d = JSON.parse(t);
                        if (d.pods?.length) rows.push(t);
                    } catch (e) { if (!window.__owlErr) window.__owlErr = String(e); }
                }, 90);
            });

            // 1. THE BOT, the derived sphere log, the walk order; play from the new game.
            const booted = await page.evaluate(async ({ rulesPath, start, order }) => {
                const rules = await (await fetch(rulesPath)).json();
                const { generateSphereLog } = await import('./modules/shared/procgen/forwardSimulator.js');
                const text = generateSphereLog(rules).map((e) => JSON.stringify(e)).join('\n');
                const { getSphereStateSingleton } = await import('./modules/sphereState/singleton.js');
                await getSphereStateSingleton().loadSphereLog('probe-seedling-walk-order:derived', text);
                const bus = (await import('./app/core/eventBus.js')).default;
                bus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
                const { getActivePanel } = await import('./modules/playbackBot/index.js');
                for (let i = 0; i < 50 && !getActivePanel()?.getBot?.(); i++) {
                    // eslint-disable-next-line no-await-in-loop
                    await new Promise((r) => { setTimeout(r, 100); });
                }
                const bot = getActivePanel()?.getBot?.();
                if (!bot) return { ok: false, why: 'no playback bot panel' };
                bot.setTargetSource('sphere');
                bot.setWalkOrder(order);
                bot.onRegionMove({ targetRegion: start });
                bot.refresh();
                await bot.play();
                return { ok: true, order: bot.getWalkOrder(), head: bot.getCurrentHead?.() ?? null, status: bot.getStatus?.() ?? '' };
            }, { rulesPath: RULES, start: 'level_113', order: ORDER });
            out('boot', booted);
            check(`${S}: the Playback Bot plays under walk order ${ORDER}`, booted.ok && booted.order === ORDER, JSON.stringify(booted));

            // 2. PLAY until the bound is checked, the bot stops, or the budget runs out.
            const t0 = Date.now();
            let last = null;
            let movedAt = Date.now();
            const done = await waitFor(`"${UNTIL}" checked`, async () => {
                const b = await botState();
                if (!last || b.checks.length !== last.checks.length) out('progress', { ms: Date.now() - t0, checks: b.checks, stats: b.stats, ...await reachedSpeed() });
                // ⛓ ER E6 (`--trace`): where the bot stands and what it says, each time either moves — a long walk's
                //   stall is then attributable to a room and a status without waiting out the budget.
                if (TRACE && (!last || b.region !== last.region || b.status !== last.status)) {
                    out('at', { ms: Date.now() - t0, region: b.region, status: b.status, checked: b.checks.length, log: b.log.slice(-2) });
                }
                if (!last || b.region !== last.region || b.status !== last.status || b.checks.length !== last.checks.length) movedAt = Date.now();
                last = b;
                if (b.checked.includes(UNTIL)) return b;
                // ⛓ ER E6 (`--stall-s=`): an `error:` status the bot sits in (still active, nothing moving) ends the
                //   session by name instead of waiting out the budget.
                if (STALL_MS !== null && (STALL_ANY || /^error/.test(b.status)) && Date.now() - movedAt > STALL_MS) return { ...b, stopped: true, stalled: true };
                if (!b.active && /^(error|blocked|finished)/.test(b.status)) return { ...b, stopped: true };
                return null;
            }, BUDGET_MS).catch(() => null);
            const end = done ?? { ...await botState(), timedOut: true };
            const ms = Date.now() - t0;
            out('result', { ms, reached: end.checked.includes(UNTIL), status: end.status, region: end.region,
                ...(end.stalled ? { stalled: true } : {}), ...await reachedSpeed(),
                stats: end.stats, timings: end.timings, checks: end.checks, log: end.log });
            if (RESULT_DIR) {
                console.log(`INFO: result file: ${writePlaythroughResult(RESULT_DIR, resultOfSession(end, {
                    preset: PRESET_ID, session: S, rules: PRESET, order: ORDER, note: RESULT_NOTE, speed: SPEED, seconds: runSeconds({ playedAt: t0, endedAt: t0 + ms, movedAt, stalled: end.stalled }), commit: COMMIT }))}`);
            }
            check(`${S}: "${UNTIL}" checked within ${BUDGET_MS / 1000} s`, end.checked.includes(UNTIL), JSON.stringify({ status: end.status, log: end.log }));
            if (EXPECT) {
                const head = end.checks.slice(0, EXPECT.length);
                check(`${S}: the check order begins ${EXPECT.join(' → ')}`, JSON.stringify(head) === JSON.stringify(EXPECT), JSON.stringify(head));
            }
            if (MAX_RESTARTS !== null) {
                check(`${S}: at most ${MAX_RESTARTS} Restart(s) through "${UNTIL}"`, (end.stats?.restarts ?? Infinity) <= MAX_RESTARTS,
                    JSON.stringify(end.stats));
            }
            await page.evaluate(async () => {
                const { getActivePanel } = await import('./modules/playbackBot/index.js');
                getActivePanel()?.getBot?.()?.stop?.();
            });
            const owl = await rp.gameFrame()?.evaluate(() => ({ rows: window.__owlRows ?? [], err: window.__owlErr ?? null })).catch((e) => ({ rows: [], err: String(e) }));
            console.log(`OWL ROWS ${owl?.rows.length} err ${owl?.err}\n${(owl?.rows ?? []).map((r) => `[OWL] ${r}`).join('\n')}`);
            console.log(`CAPTURE:\n${logs.filter((l) => l.includes('[CAP]')).join('\n')}`);
            console.log(`GAME LINES:\n${logs.filter((l) => /wasm playback|region atlas|left the plan|died|death/i.test(l)).slice(-60).map((l) => l.slice(0, 260)).join('\n')}`);
            const errors = logs.filter((l) => l.startsWith('[pageerror]'));
            console.log(`INFO: ${errors.length} page error(s)${errors.length ? `: ${errors.slice(0, 3).map((l) => l.slice(0, 200)).join(' | ')}` : ''}`);
        } catch (e) {
            if (isBootFault(e)) { await page.close(); throw e; }
            check(`${S}: fatal: ${e.message}`, false, e.stack?.split('\n').slice(0, 4).join(' / '));
            console.log(`PAGE LOGS (last 30):\n${logs.slice(-30).join('\n')}`);
        }
        await page.close();
        return rp.failures();
    }
}
