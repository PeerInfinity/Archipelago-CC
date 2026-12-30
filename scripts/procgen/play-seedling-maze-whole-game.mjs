#!/usr/bin/env node
/**
 * play-seedling-maze-whole-game — the Playback Bot plays the whole Seedling MAZE world from the start on the real page, as a
 * measure: how many places it reached and where it stopped (slice playthrough-results1).
 *
 * Instant on, sphere order, Loop mode and discovery off, the maze's own picture: the setting of the 48-of-48 run of
 * 2026-12-26 (about 160 s with loading). Headless, under the box lock, on a fresh page. The world is handed to the page, so
 * it can lie anywhere: nothing is written into the presets.
 *
 * WHICH WORLD (the mode is read off the world, never told):
 *   maze         the committed `seedling_playthrough_maze` (no `--rules=`)
 *   maze-items   the same, with the items of a shuffled seed: `--items-from=<rules.json>`, a generated Seedling Playthrough
 *                seed. The two worlds have the same places and the same rules, so what that seed can finish, this can.
 *   maze-er      another layout: `--rules=<rules.json>`, made by `make-seedling-er-preset.mjs --check --atlas-out=<a.json>` and
 *                `make-seedling-playthrough-maze.mjs --source=<a.json> --out=<rules.json>`
 *   maze-items-er  both: `--rules=<rules.json>`, made by `build-both-shuffled-maze.mjs` from a seed that
 *                `sweep-seedling-apworld-shuffle.mjs --out=` generated
 *
 * Prints a line per place reached and `N/48, …` at the end. Exit 0 always when the game was played: this is a measure, not a
 * gate. 1: the page could not play it. 2: a wrong argument or world.
 *
 * Prereqs: a dev server at the repo root (`--host=`, default http://localhost:8000).
 *
 * Run: node scripts/procgen/play-seedling-maze-whole-game.mjs [--host=http://localhost:8000] [--rules=<rules.json>]
 *      [--items-from=<rules.json>] [--seed=<n>] [--budget-s=900] [--stall-s=120] [--result-dir=<dir>] [--result-note=<text>]
 *   --seed=        only written into the result file: the seed `--items-from=` or the layout was made with (default 1)
 *   --stall-s=     the run ends when region, places and the bot's words stay the same this long
 *   --result-dir=  write ONE JSON file about the run (`playthroughResult.js`; `~/` is read). Unset = no file
 *   --result-note= put in front of the file's `how`, e.g. "cloud session"
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

import { generateSphereLog } from '../../frontend/modules/shared/procgen/forwardSimulator.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { playthroughResult, resultDirOf, runSeconds, stoppedText, writePlaythroughResult } from './playthroughResult.js';
import { arg } from './reference/lib.mjs';
import { ruleDifferences } from './sweep-seedling-apworld-shuffle.mjs';

argvHelp(import.meta.url);

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const MAZE_RULES = join(REPO, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');

const locationsOf = (rules) => Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []);
/** The places of a world (its events left out): name → the location row. */
export const placesByName = (rules) => new Map(locationsOf(rules).filter((l) => l.id !== null && l.id !== undefined).map((l) => [l.name, l]));
const waysOf = (rules) => Object.entries(rules.regions['1'])
    .flatMap(([from, r]) => (r.exits ?? []).map((e) => `${from} → ${e.connected_region}`)).sort();

/**
 * The maze world `maze` with every place holding what it holds in `from`. Refused when the places are not the same ones, when
 * the pools differ, or when a rule of a way or a place differs (the shuffle was filled against `from`'s rules): compared by
 * what they allow, because a generated seed spells some of them another way. The sphere log is the
 * bot's list, so it is walked anew.
 */
export function mazeWithItemsOf(maze, from) {
    const world = structuredClone(maze);
    const [here, there] = [placesByName(world), placesByName(from)];
    const off = [...here.keys()].filter((n) => !there.has(n)).concat([...there.keys()].filter((n) => !here.has(n)));
    if (off.length) throw new Error(`--items-from: not the same places (${off.slice(0, 3).join(', ')}${off.length > 3 ? ', …' : ''})`);
    const pool = (m) => [...m.values()].map((l) => l.item?.name).sort().join('\n');
    if (pool(here) !== pool(there)) throw new Error('--items-from: not the same items in the pool');
    const rules = ruleDifferences(from, maze).problems;
    if (rules.length) throw new Error(`--items-from: not the same rules (${rules[0]})`);
    for (const [name, row] of here) {
        row.item = structuredClone(there.get(name).item);
    }
    world.sphere_log = generateSphereLog(world, { playerId: 1 });
    return world;
}

/** The mode a world is, against the committed maze world. */
export function mazeModeOf(world, committed) {
    const base = placesByName(committed);
    const items = [...placesByName(world)].some(([n, l]) => l.item?.name !== base.get(n)?.item?.name);
    const ways = JSON.stringify(waysOf(world)) !== JSON.stringify(waysOf(committed));
    return items && ways ? 'maze-items-er' : items ? 'maze-items' : ways ? 'maze-er' : 'maze';
}

const HOW = Object.freeze({ maze: 'original items', 'maze-items': 'items shuffled, original entrances', 'maze-er': 'original items, stairs shuffled', 'maze-items-er': 'items and staircases shuffled' });

/** The run's result. `end`: `{checked, status, region, head, limit}`. */
export function mazeResult(end, { mode, places, seed, seconds, note = null, commit, at = new Date() }) {
    const reached = places.filter((n) => end.checked.includes(n)).length;
    return playthroughResult({ mode, at, reached, total: places.length, finished: reached === places.length,
        stopped: stoppedText(end), error: end.status, seconds, seed, commit,
        how: [note, 'whole game by the bot', HOW[mode], 'Instant on, Loop mode off', 'play-seedling-maze-whole-game'].filter(Boolean).join(', ') });
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const refuse = (why) => { console.error(`ERROR: ${why}`); process.exit(2); };
    const number = (name, fallback) => {
        const v = Number(arg(name, fallback));
        return Number.isInteger(v) && v > 0 ? v : refuse(`--${name} takes a whole number above 0, got ${arg(name, fallback)}`);
    };
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const [seed, budgetMs, stallMs] = [number('seed', '1'), number('budget-s', '900') * 1000, number('stall-s', '120') * 1000];
    const resultDir = resultDirOf(arg('result-dir', ''));
    const note = arg('result-note', '') || null;
    const read = (file) => JSON.parse(readFileSync(resolve(file), 'utf8'));
    let world;
    let mode;
    try {
        const committed = read(MAZE_RULES);
        world = arg('rules', '') ? read(arg('rules', '')) : committed;
        if (arg('items-from', '')) world = mazeWithItemsOf(world, read(arg('items-from', '')));
        mode = mazeModeOf(world, committed);
    } catch (e) { refuse(e.message); }
    const places = [...placesByName(world).keys()];
    const commit = execFileSync('git', ['-C', REPO, 'rev-parse', '--short=10', 'HEAD'], { encoding: 'utf8' }).trim();
    takeBoxLockOrExit({ name: 'play-seedling-maze-whole-game.mjs', kind: 'browser' });
    const t0 = Date.now();
    const say = (line) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}] ${line}`);
    console.log(`INFO: mode ${mode}, ${places.length} places, budget ${budgetMs / 1000} s, stall ${stallMs / 1000} s`);
    const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
    let code = 0;
    try {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        page.on('pageerror', (e) => say(`page error: ${e.message.slice(0, 200)}`));
        await page.goto(`${HOST}/frontend/`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.stateManagerProxy && window.eventBus, null, { timeout: 60000 });
        await page.waitForTimeout(6000); // the app's own first world settles before another is loaded
        const playedAt = await page.evaluate(startBot, { world, places });
        let last = null;
        let movedAt = Date.now();
        let end = null;
        while (!end) {
            // eslint-disable-next-line no-await-in-loop
            const now = await page.evaluate(readBot);
            now.checked = now.checked.filter((n) => places.includes(n));
            for (const n of now.checked) if (!last?.checked.includes(n)) say(`${now.checked.length}/${places.length} ${n}`);
            if (!last || now.region !== last.region || now.status !== last.status || now.checked.length !== last.checked.length) movedAt = Date.now();
            last = now;
            // Any other word that stays ("no sphere log" is still there from before Play at the first look) is the stall's to end.
            if (now.checked.length === places.length || /^(error|finished|blocked)/.test(now.status)) end = now;
            else if (Date.now() - t0 > budgetMs) end = { ...now, limit: 'time' };
            else if (Date.now() - movedAt > stallMs) end = { ...now, limit: 'stall' };
            // eslint-disable-next-line no-await-in-loop
            else await page.waitForTimeout(250);
        }
        const result = mazeResult(end, { mode, places, seed, seconds: runSeconds({ playedAt, endedAt: Date.now(), movedAt, stalled: end.limit === 'stall' }), note, commit });
        say(`${result.reached}/${result.total}, ${result.finished ? 'finished' : `stopped: ${result.stopped}`} — the bot says: ${end.status}`);
        if (resultDir) say(`result file: ${writePlaythroughResult(resultDir, result)}`);
    } catch (e) {
        say(`ERROR: the page could not play it: ${e.message.slice(0, 500)}`);
        code = 1;
    } finally {
        await browser.close();
    }
    process.exit(code);
}

/** IN THE PAGE: load the world, set the run's settings, start the bot. → when Play was pressed (ms). */
async function startBot({ world, places }) {
    const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const until = async (what, ok, ms) => {
        for (const e = Date.now() + ms; Date.now() < e; await nap(50)) if (ok()) return;
        throw new Error(`${what} within ${ms / 1000} s`);
    };
    const load = (path) => import(/* @vite-ignore */ `/frontend/${path}`);
    const eventBus = (await load('app/core/eventBus.js')).default;
    const settings = (await load('app/core/settingsManager.js')).default;
    const proxy = (await load('modules/stateManager/stateManagerProxySingleton.js')).default;
    const { getGameStateSingleton } = await load('modules/gameState/singleton.js');
    const { getActivePanel } = await load('modules/playbackBot/index.js');
    const { getPanelInstance } = await load('modules/mazeRoom/index.js');
    const publish = (event, data) => eventBus.publish(event, data, 'tests');
    const show = async (panelId) => { publish('ui:activatePanel', { panelId }); await nap(500); };
    const game = getGameStateSingleton();
    await settings.updateSetting('moduleSettings.mazeRoom.view', 'js', { persist: false });
    await settings.updateSetting('moduleSettings.discovery.enableDiscoveryMode', false, { persist: false });
    await show('mazeRoomPanel');
    // ⛓ The name is what makes the app read the world's OWN sphere log (`sphereState/index.js`, the in-memory sources): a
    // preset path would fetch the committed file's, and any other name leaves the bot without a list ("no sphere log").
    publish('files:jsonLoaded', { jsonData: world, selectedPlayerId: '1', sourceName: 'procgenPipeline' });
    await nap(5000); // Loop mode may still switch itself on
    await proxy.pingWorker('loaded', 10000);
    const first = Object.values(world.regions['1']).flatMap((r) => r.locations ?? [])[0].name;
    await until('the world was not loaded', () => [...proxy.getStaticData().regions.values()].some((r) => r.locations.some((l) => l.name === first)), 15000);
    if (game.isLoopModeActive) {
        publish('loops:setLoopMode', { action: 'disable', activatePanel: false });
        await until('Loop mode did not switch off', () => !game.isLoopModeActive, 15000);
    }
    await show('playbackBotPanel');
    await until('no Playback Bot', () => getActivePanel()?.getBot?.(), 10000);
    await show('mazeRoomPanel');
    await until('no maze room', () => getPanelInstance()?.currentRegionId, 15000);
    const bot = getActivePanel().getBot();
    bot.setTargetSource('sphere');
    await until('the bot did not get the world\'s list of places', () => {
        if (!bot._queue?.length) bot._queue = null; // one built before the log was there stays empty
        bot._ensureQueueBuilt();
        const listed = new Set(bot._queue.map((q) => q.locationName));
        return places.every((n) => listed.has(n));
    }, 15000);
    bot.setInstant(true);
    const playedAt = Date.now();
    await bot.play();
    return playedAt;
}

/** IN THE PAGE: where the run stands. */
async function readBot() {
    const { getActivePanel } = await import('/frontend/modules/playbackBot/index.js');
    const { getGameStateSingleton } = await import('/frontend/modules/gameState/singleton.js');
    const bot = getActivePanel()?.getBot?.();
    return { status: bot?.getStatus?.() ?? '', region: getGameStateSingleton().getCurrentRegion(), head: bot?.getCurrentHead?.()?.locationName ?? null,
        checked: [...(window.stateManagerProxy.getLatestStateSnapshot()?.checkedLocations ?? [])] };
}
