#!/usr/bin/env node
/**
 * A SHUFFLED ROOM, SERVED BY THE REPO'S OWN MultiServer AND PLAYED BY THE CLIENT (slice rules-er-layout-to-client).
 *
 * The crossings, their checks and the driving are those of `scripts/procgen/probe-seedling-wasm-er-retarget.mjs`, copied;
 * what differs: the page connects to a real server (`?autoConnect`) instead of loading `?rules=`; the rules are the ones
 * the CLIENT ended up holding, read off the page; and everything is held to what the seed itself says (`truth.py`).
 *
 *   --seed-dir=<dir>      one generated seed, unzipped (its .archipelago is served)
 *   --truth=<json>        truth.py's answer for that seed
 *   --expect=room         the client plays the room's staircases: its exits, what its logic reaches at the start, and
 *                         every crossing are the seed's own; then a walk from the start, no teleport, over two crossings
 *   --expect=original     the wrong-logic case (base code): the same reading, each difference from the seed REPORTED
 *   --expect=refused      nothing is loaded; the sentence on the console and on the panels, and no game played
 *   --preload=<path>      a rules file loaded before connecting (`?rules=`, relative to frontend/)
 *   --no-presets          the Seedling Playthrough presets are hidden from the page (no local rules at all)
 *   --runtime=js|wasm --pairs=0,3 --no-item --host=<dev server of the tree under test> --ws-port=<port> --shot=<png>
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from '../../../../../scripts/procgen/headlessChromium.js';
import { assertLogicOnlyChannel } from '../../../../../scripts/procgen/seedlingChannel.js';
import { takeBoxLockOrExit } from '../../../../../scripts/procgen/boxLock.js';
import { argvHelp, isEntryPoint } from '../../../../../scripts/procgen/argvHelp.js';
import { FLASH_PANEL, clickPanelTab, createRoomPlay, roomPath, slotBlockOf } from '../../../../../scripts/procgen/seedlingRoomPlay.js';
import { spawn } from 'node:child_process';
import { openSync, readdirSync } from 'node:fs';
import { bootRetriesLine, isBootFault, startWasmGame, withBootRetry } from '../../../../../scripts/procgen/seedlingProbeBoot.js';

argvHelp(import.meta.url);

/** The preset, by its rules file (served path relative to `frontend/`). */
export const RULES_PATH = './presets/seedling_er/AP_1/AP_1_rules.json';

/** The runtimes this witness plays on: the panel's transport, and the game page it mounts for it. */
export const RUNTIMES = Object.freeze(['wasm', 'js']);
/** The JS runtime's page (`flashPanelUI.JS_RUNTIME_PAGE`'s file name) and its canvas. */
const JS_PAGE = 'jsRuntime.html';
const JS_CANVAS = '#game';
/** The panel setting that picks the runtime (`flashPanelUI.RUNTIME_SETTING_KEY`). */
const RUNTIME_SETTING_KEY = 'moduleSettings.flashPanel.runtime';

/** `--runtime=`'s value: one of `RUNTIMES` (default the first), or null for anything else. */
export function runtimeOf(argv) {
    const given = argv.find((a) => a.startsWith('--runtime='))?.slice('--runtime='.length) ?? RUNTIMES[0];
    return RUNTIMES.includes(given) ? given : null;
}

/** `--runtime=both`: every runtime of `RUNTIMES`, in that order (the wasm session first), in one invocation. */
export const BOTH = 'both';

/** The arms an invocation plays: `[runtime]`, every runtime in `RUNTIMES`' order for `--runtime=both`, or null. */
export function armsOf(argv) {
    if (argv.some((a) => a === `--runtime=${BOTH}`)) return [...RUNTIMES];
    const one = runtimeOf(argv);
    return one ? [one] : null;
}

/** What a line of an arm carries after its keyword: `[runtime] ` when several arms share the log, else nothing. */
export const armPrefix = (arms, runtime) => (arms.length > 1 ? `[${runtime}] ` : '');

const ARROWS = [[0, -1, 'ArrowUp'], [-1, 0, 'ArrowLeft'], [1, 0, 'ArrowRight'], [0, 1, 'ArrowDown']];
const ARROW_KEY_CODES = Object.freeze({ ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 });

/**
 * The DOM `keyup` that releases a held arrow, as both runtimes read one: `{key, code, keyCode}` (the JS runtime's
 * page reads `code`, the wasm build's emscripten handlers `keyCode`). Null for a key that is no arrow.
 */
export function keyReleaseOf(key) {
    const keyCode = ARROW_KEY_CODES[key];
    return keyCode ? { key, code: key, keyCode } : null;
}

/**
 * The coupled stairs pairs of a retarget plan, in placement order, read off the preset and the plan alone
 * (`entranceRetarget.planEntranceRetarget`'s `moved` rows). Each is `{out, back}`, a leg being
 * `{row, exit, region, level, tile, partnerLanding, toRegion}`:
 *   - `row` the plan row of a stairs the shuffle moved; `exit` its sidecar departure;
 *   - the two are each other's placement target, and each lands in the AP region the other departs from, so the
 *     way back leaves from where the way out arrived;
 *   - `partnerLanding` where the PARTNER lands in this stairs' level (the retargeted `@playerx` / `@playery`).
 */
export function pickRetargetPairs(rules, moved) {
    const slot = Object.keys(rules.player_names)[0];
    const sidecars = rules.preset_sidecars?.[slot] ?? {};
    const byName = new Map(moved.map((row) => [row.exit, row]));
    const leg = (row, partner) => {
        const payload = sidecars[row.region]?.playable_payload;
        const exit = (payload?.exits ?? []).find((e) => e.exitName === row.exit);
        const tile = exit?.exit_tiles?.[0];
        if (!exit || !tile || row.targetRegion !== partner.region || partner.to.to !== row.level) return null;
        return { row, exit, region: row.region, level: row.level, tile, tileSize: payload.tile_size,
            partnerLanding: { x: partner.to.playerx, y: partner.to.playery }, toRegion: row.targetRegion };
    };
    const out = [];
    const seen = new Set();
    for (const row of moved) {
        const partner = byName.get(row.target);
        if (seen.has(row.exit) || !partner || partner.target !== row.exit) continue;
        const a = leg(row, partner);
        const b = leg(partner, row);
        if (!a || !b) continue;
        seen.add(row.exit);
        seen.add(partner.exit);
        out.push({ out: a, back: b });
    }
    return out;
}

/**
 * Where to stand to walk onto a stairs by hand, with no item: `{spots, why}`. `spots` are the free cells next
 * to its tile in the delivered room (the flood's, every solid live), the one the partner lands on first and
 * the HAZARD cells last (water, lava, a pit, by the room's own collision world: `hazard: true`); each
 * `{x, y, key}`, a `new Game` position (the cell's top-left) and the arrow from there onto the stairs. With no
 * spot, `why` says what the delivered room puts in the way: a solid ON the stairs' tile (a lock), or no free
 * cell. ⚠ A hazard cell is still TRIED: MEASURED, one stairs' only approach cell is flagged water and walks
 * (shallow), while another's four are lava and the player does not move. A leg is unwalkable by hand only when
 * no cell fired the stairs and every cell was a hazard (the logic gates such a stairs behind an item, and the
 * witness carries none).
 */
export function approachSpots(record, leg, { walkableCellsFrom, buildLevelWorld }) {
    const [tx, ty] = leg.tile;
    const size = leg.tileSize;
    let flood;
    try { flood = walkableCellsFrom(record, { tx, ty }); } catch {
        const on = (record.entities ?? []).filter((e) => Math.floor(e.x / size) === tx && Math.floor(e.y / size) === ty
            && !['teleporter', 'stairsup', 'stairsdown'].includes(e.type)).map((e) => `${e.type}@(${e.x},${e.y})`);
        return { spots: [], why: `the stairs' tile is solid in the delivered room${on.length ? ` (${on.join(', ')} stands on it)` : ''}` };
    }
    const world = buildLevelWorld(record);
    const hazards = new Set([...world.lethalTerrainTiles, ...world.pitTiles].map((t) => `${Math.floor(t.x / size)},${Math.floor(t.y / size)}`));
    const landing = { tx: Math.floor(leg.partnerLanding.x / size), ty: Math.floor(leg.partnerLanding.y / size) };
    const free = ARROWS.map(([dx, dy]) => ({ tx: tx + dx, ty: ty + dy })).filter((c) => flood.has(`${c.tx},${c.ty}`));
    const spots = free
        .map((c) => ({ x: c.tx * size, y: c.ty * size,
            key: ARROWS.find(([dx, dy]) => dx === tx - c.tx && dy === ty - c.ty)[2],
            partner: c.tx === landing.tx && c.ty === landing.ty, hazard: hazards.has(`${c.tx},${c.ty}`) }))
        .sort((a, b) => (Number(a.hazard) - Number(b.hazard)) || (Number(b.partner) - Number(a.partner)));
    return { spots, why: spots.length > 0 ? null : 'the delivered room has no free cell beside the stairs\' tile' };
}

/**
 * How far the live player may stand from its arrival cell's centre: half a tile, plus up to two tiles ALONG the
 * key the probe was still holding when the room loaded (a held arrow walks the player on until it is released;
 * MEASURED on an arrival with open floor ahead: 21 px).
 */
export function onArrivalCell(live, spawn, tile, key) {
    if (!live || !spawn) return false;
    const dx = live.x - (spawn.x + tile / 2);
    const dy = live.y - (spawn.y + tile / 2);
    const [ax, ay] = (ARROWS.find((a) => a[2] === key) ?? [0, 0]);
    const along = dx * ax + dy * ay;
    const across = Math.abs(dx * ay) + Math.abs(dy * ax);
    return across <= tile / 2 && along >= -tile / 2 && along <= 2 * tile;
}

/**
 * The leg that also picks up a placed item: over every pair leg, the placed walk-in pickup (`kind: 'pickup'`, a
 * rewritten row) of the leg's shuffled room that the flood reaches from the leg's landing in the fewest steps.
 * `{leg, entry, dist}` or null.
 */
export function pickItemLeg(legs, entries, roomOf, walkableCellsFrom) {
    let best = null;
    for (const leg of legs) {
        const { to } = leg.row;
        const record = roomOf(to.to);
        let flood;
        try {
            flood = walkableCellsFrom(record, { tx: Math.floor(to.playerx / leg.tileSize), ty: Math.floor(to.playery / leg.tileSize) });
        } catch { continue; }
        for (const entry of entries) {
            if (entry.level !== to.to || entry.kind !== 'pickup' || entry.rewrite === false) continue;
            const dist = flood.get(`${Math.floor(entry.entity.x / leg.tileSize)},${Math.floor(entry.entity.y / leg.tileSize)}`)?.dist;
            if (Number.isInteger(dist) && (!best || dist < best.dist)) best = { leg, entry, dist };
        }
    }
    return best;
}

/** `Message.as`'s titles, read off the vendored source (null when it is not checked out). */
export function messageTitles(repo) {
    const path = join(repo, 'vendor/seedling/src/Message.as');
    if (!existsSync(path)) return null;
    const m = /titles:Array = new Array\(([^)]*)\)/.exec(readFileSync(path, 'utf8'));
    return m ? [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]) : null;
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

/** The repo's own MultiServer on the seed's .archipelago, listening. */
async function serve() {
    const opt = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
    const dir = opt('seed-dir', '');
    const port = opt('ws-port', '38291');
    const file = join(dir, readdirSync(dir).find((f) => f.endsWith('.archipelago')));
    const log = `${opt('truth', '')}.${port}.server.log`;
    const fd = openSync(log, 'w');
    const child = spawn(join(root, '.venv/bin/python3'), ['MultiServer.py', '--host', 'localhost', '--disable_save', '--port', port, file],
        { cwd: root, env: { ...process.env, SKIP_REQUIREMENTS_UPDATE: '1' }, stdio: ['pipe', fd, fd] });
    for (const t0 = Date.now(); !/server listening on/.test(readFileSync(log, 'utf8'));) {
        if (child.exitCode !== null || Date.now() - t0 > 120000) { console.log(readFileSync(log, 'utf8').slice(-1500)); process.exit(2); }
        await new Promise((r) => { setTimeout(r, 250); });
    }
    console.log(`INFO: MultiServer.py serves ${file.split('/').pop()} on :${port} (pid ${child.pid})`);
    return child;
}

async function main() {
    const ARMS = armsOf(process.argv);
    if (!ARMS) {
        console.log(`unknown --runtime (one of ${[...RUNTIMES, BOTH].join(', ')})`);
        process.exit(2);
    }
    const asked = ARMS.length > 1 ? BOTH : ARMS[0];
    takeBoxLockOrExit({ name: `live-room.mjs${asked === RUNTIMES[0] ? '' : ` --runtime=${asked}`}`, kind: 'browser' });
    const server = await serve();
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    let failed = 0;
    for (const runtime of ARMS) {
        // ⛓ one arm at a time, in `RUNTIMES`' order: the wasm session (and its channel line) first
        // eslint-disable-next-line no-await-in-loop
        const armFailed = await playArm(runtime, { browser, arm: armPrefix(ARMS, runtime) });
        if (armFailed === null) {
            // the wasm build is not staged: said by the arm, and the whole invocation skips
            await browser.close();
            process.exit(0);
        }
        if (ARMS.length > 1) console.log(`INFO: ${armPrefix(ARMS, runtime)}arm done: ${armFailed} check(s) failed`);
        failed += armFailed;
    }
    await browser.close();
    process.kill(server.pid, 'SIGTERM');
    console.log(bootRetriesLine());
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}

/**
 * One arm of the witness, on fresh pages of `browser`: its failed-check count, or null when its build is not
 * staged (the SKIP line is printed here). `arm` is what each of its lines carries after the keyword.
 */
async function playArm(RUNTIME, { browser, arm }) {
    const JS = RUNTIME === 'js';
    const HERE = dirname(fileURLToPath(import.meta.url));
    const REPO = join(HERE, '..', '..', '..', '..', '..');
    const FRONTEND = join(REPO, 'frontend');
    /**
     * @own-argv `arg(name, null)` answers null; lib's arg answers the string "null"
     */
    const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))
        ?.slice(name.length + 3) ?? fallback);
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const WITH_ITEM = !process.argv.includes('--no-item') && arg('expect', 'room') === 'room';
    // the refusal needs a staged BUILD that lacks a capability: the wasm arm's
    const WITH_REFUSAL = false;
    const REFUSAL_RULES_NAME = 'er-retarget-refusal-rules.json';
    const REFUSAL_RULES = join(REPO, 'test-results', REFUSAL_RULES_NAME);
    const readJson = (rel) => JSON.parse(readFileSync(join(FRONTEND, rel), 'utf8'));
    const EXPECT = arg('expect', 'room');
    const TRUTH = JSON.parse(readFileSync(arg('truth', ''), 'utf8'));
    const WS_PORT = Number(arg('ws-port', '38291'));
    const PRELOAD = arg('preload', null);
    const URL_ = `${HOST}/frontend/?autoConnect=true&server=ws://localhost:${WS_PORT}&playerName=Player1${PRELOAD ? `&rules=${PRELOAD}` : ''}`;
    const hidePresets = async (page) => {
        if (!process.argv.includes('--no-presets')) return;
        await page.route('**/presets/preset_files.json', async (route) => {
            const res = await route.fetch();
            const json = await res.json();
            delete json.seedling_playthrough;
            await route.fulfill({ response: res, json });
        });
    };
    /** Connected and settled: what the client holds and says. */
    const settled = (page) => page.evaluate(async () => {
        const mh = (await import('./modules/client/core/messageHandler.js')).default;
        const sm = await import('./modules/stateManager/index.js');
        const pend = (await import('./modules/commonUI/rulesPendingNotice.js')).getSlotRulesPending();
        const raw = sm.getLastRawJsonData?.() ?? null;
        const snap = window.stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        if (!mh.clientSlot && mh.clientSlot !== 0 && !pend) return null;
        if (mh._serverBuild && !mh._serverBuild.waiting) return null;
        return { pend, source: raw?.source ?? null, game: raw?.rawJsonData?.world?.[raw?.selectedPlayerInfo?.playerId]?.game ?? null,
            doc: raw?.rawJsonData ?? null, reach: snap?.regionReachability ?? null };
    });
    const consoleLines = (page) => page.evaluate(() => [...document.querySelectorAll('.console-message, .main-console-history-wrapper div, .console-output div')].map((d) => d.textContent));
    const first = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: arg('shot', null) ? 2 : 1 });
    await hidePresets(first);
    const firstLogs = [];
    first.on('console', (msg) => firstLogs.push(msg.text()));
    await first.goto(URL_, { waitUntil: 'domcontentloaded' });
    let got = null;
    for (const t0 = Date.now(); Date.now() - t0 < 90000 && !(got && (got.game === 'Seedling Playthrough' || got.pend?.kind === 'refused' || got.pend?.kind === 'wait')); await first.waitForTimeout(500)) got = await settled(first).catch(() => null);
    await first.waitForTimeout(2000);
    got = await settled(first).catch(() => got);
    const said = [...new Set((await consoleLines(first).catch(() => [])).filter((l) => /rules|stairc/i.test(l) && l.length < 600))];
    console.log(`ROW client ${JSON.stringify({ source: got?.source, game: got?.game, pending: got?.pend, said })}`);
    let bad = 0;
    const row = (label, ok, detail) => { if (!ok) bad += 1; console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`); };
    if (EXPECT === 'refused') {
        const why = got?.pend?.why ?? '';
        row('the room is refused by name', got?.pend?.kind === 'refused' && /can't be played here/.test(why), why);
        await clickPanelTab(first, FLASH_PANEL).catch(() => {});
        await first.waitForTimeout(3000);
        const shown = await first.evaluate(() => [...document.querySelectorAll('.rules-pending-notice')].map((n) => ({ text: n.textContent, visible: n.getBoundingClientRect().height > 0 })));
        row('a visible panel shows the same sentence', shown.some((n) => n.visible && n.text === why), `${shown.filter((n) => n.visible).length} visible notice(s)`);
        row('the console shows it too', said.some((l) => l.includes(why)), '');
        const load = await first.evaluate(async () => { const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance(); return { result: !!p?._apLoadResult, set: p?._seedlingRealSet?.set_id ?? null }; });
        // rules preloaded by the player stay the last document loaded; nothing was loaded FOR the room, and nothing plays them
        const untouched = PRELOAD ? got?.source === PRELOAD : got?.game !== 'Seedling Playthrough';
        row('nothing was loaded for the room, and no rooms were delivered to a game', untouched && !load.result && !load.set, JSON.stringify({ lastLoaded: got?.source, ...load }));
        if (arg('shot', null)) await first.screenshot({ path: arg('shot', null) });
        await first.close();
        return bad;
    }
    if (!got?.doc || got.game !== 'Seedling Playthrough') { row('the client holds rules for the room', false, JSON.stringify(got?.pend)); await first.close(); return bad; }
    const PRESET = got.doc;
    const mineTo = Object.fromEntries(Object.values(PRESET.regions['1']).flatMap((r) => r.exits.map((e) => [e.name, e.connected_region])));
    const wrongExits = Object.keys(TRUTH.exits).filter((n) => mineTo[n] !== TRUTH.exits[n]);
    const reached = Object.entries(got.reach ?? {}).filter(([, v]) => v === true || v === 'reachable').map(([n]) => n).sort();
    const only = (a, b) => a.filter((x) => !b.includes(x));
    const [extra, missing] = [only(reached, TRUTH.start.regions), only(TRUTH.start.regions, reached)];
    const differs = { exits: wrongExits.length, movedInSeed: Object.keys(TRUTH.moved).length, reached: reached.length, reallyReached: TRUTH.start.regions.length, saysReachableButIsNot: extra, reachableButNotSaid: missing };
    console.log(`ROW logic ${JSON.stringify(differs)}`);
    const ROOM = EXPECT === 'room';
    row(ROOM ? "the client's exits all lead where the seed's do" : "WRONG LOGIC: the client's staircases lead elsewhere than the seed's", ROOM ? wrongExits.length === 0 : wrongExits.length > 0, `${wrongExits.length} of ${Object.keys(TRUTH.exits).length} exits differ`);
    row(ROOM ? 'its logic reaches exactly the regions the seed reaches with the starting items' : 'WRONG LOGIC: its logic reaches other regions than the seed does', ROOM === (extra.length + missing.length === 0), JSON.stringify({ extra, missing }));
    await first.close();
    const SLOT = Object.keys(PRESET.player_names)[0];
    const WASM_PAGE = slotBlockOf(PRESET, 'flash_panel')?.wasm ?? '';
    /** The game page this arm's iframe is: the preset's build, or the JS runtime's page. */
    const GAME_PAGE = JS ? JS_PAGE : WASM_PAGE;
    if (!JS && (!WASM_PAGE || !existsSync(join(FRONTEND, 'modules/flashPanel/wasm', WASM_PAGE)))) {
        console.log(`SKIP: seedling wasm artifact not staged (${JSON.stringify(WASM_PAGE)})`);
        return null;
    }

    // ── the world, made here the way the page makes it ──────────────────
    const { loadSeedlingRandomizer } = await import('../../../../../frontend/modules/flashPanel/seedlingRandomizerWiring.js');
    const { walkableCellsFrom } = await import('../../../../../frontend/modules/seedlingDemo/levelSetExits.js');
    const { buildLevelWorld } = await import('../../../../../frontend/modules/seedlingDemo/levelWorld.js');
    const locations = new Map();
    for (const [regionName, region] of Object.entries(PRESET.regions[SLOT])) {
        for (const loc of region.locations ?? []) locations.set(loc.name, { ...loc, region: regionName });
    }
    const WORLD = await loadSeedlingRandomizer({
        flashPanel: PRESET.flash_panel[SLOT],
        // ⛓ the transport the page will run: the JS runtime answers its capabilities itself, no manifest is its question
        transport: RUNTIME,
        manifest: JS ? null : JSON.parse(readFileSync(join(FRONTEND, 'modules/flashPanel/wasm/builds.json'), 'utf8')),
        rawRules: PRESET,
        locations,
        playerId: SLOT,
        gameConfig: readJson('modules/flashPanel/games/seedling.json'),
        baseUrl: pathToFileURL(`${FRONTEND}/`).href,
        fetchJson: async (u) => JSON.parse(readFileSync(fileURLToPath(u), 'utf8')),
        importModule: (u) => import(u),
    });
    const originalRows = () => {
        const effect = PRESET.world[SLOT].option_effects?.find((e) => e.kind === 'entrance_shuffle')
            ?? JSON.parse(readFileSync(join(REPO, 'worlds/seedling_playthrough/_worldgen_rules.json'), 'utf8')).doc.world['1'].option_effects.find((e) => e.kind === 'entrance_shuffle');
        const reverse = new Map(effect.exits.map((e) => [e.exit, e.reverse]));
        const rows = [];
        for (const [region, sidecar] of Object.entries(PRESET.preset_sidecars[SLOT])) {
            for (const d of sidecar.playable_payload?.exits ?? []) {
                if (!reverse.has(d.exitName)) continue;
                const { level } = sidecar.playable_payload;
                const record = WORLD.set.rooms.find((r) => r.id === level).source.record;
                const exits = record.entities.filter((e) => ['teleporter', 'stairsup', 'stairsdown'].includes(e.type) && (e.attrs?.to ?? '') !== '');
                const index = exits.findIndex((e) => `out_${e.type}_${e.x}_${e.y}` === d.exit_id);
                const a = exits[index].attrs;
                const to = { to: Number(a.to), playerx: Number(a.playerx), playery: Number(a.playery), sign: Number(a.sign ?? 0) };
                rows.push({ exit: d.exitName, target: reverse.get(d.exitName), region, level, door: d.exit_id, index, from: to, to, targetRegion: d.targetRegion });
            }
        }
        return rows;
    };
    const MOVED = ROOM ? (WORLD.entrances?.moved ?? []) : originalRows();
    const roomOf = (level) => WORLD.set?.rooms?.find((r) => r.id === level)?.source?.record ?? null;
    const PAIRS = pickRetargetPairs(PRESET, MOVED);
    const wanted = arg('pairs', null);
    const TAKEN = wanted === null ? PAIRS.map((_, i) => i) : wanted.split(',').map(Number);
    const walkable = (leg) => approachSpots(roomOf(leg.level), leg, { walkableCellsFrom, buildLevelWorld }).spots.some((sp) => !sp.hazard);
    const ITEM = WITH_ITEM ? pickItemLeg(PAIRS.flatMap((p) => [p.out, p.back]).filter(walkable), WORLD.entries ?? [], roomOf, walkableCellsFrom) : null;
    // ⛓ the refusal: the same world on a staged build that cannot take this delivery (it lacks a capability the
    // preset's own build declares), picked from the manifest
    const MANIFEST = WITH_REFUSAL ? readJson('modules/flashPanel/wasm/builds.json') : { builds: [] };
    const capsOf = (page) => MANIFEST.builds.find((b) => page.startsWith(`${b.name}/`))?.capabilities ?? [];
    const OTHER_BUILD = WITH_REFUSAL ? (MANIFEST.builds.find((b) => capsOf(WASM_PAGE).some((c) => !(b.capabilities ?? []).includes(c))
        && existsSync(join(FRONTEND, 'modules/flashPanel/wasm', b.name, 'game.html'))) ?? null) : null;
    const TITLES = messageTitles(REPO);

    return withBootRetry(arm ? `ER ${RUNTIME}` : 'ER', () => runSession());

    async function runSession() {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        const logs = [];
        page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        await hidePresets(page);
        const rp = createRoomPlay({ page, wasmPage: GAME_PAGE, logs, name: `er-retarget-${RUNTIME}` });
        const check = (label, ok, detail) => rp.check(`${arm}${label}`, ok, detail);
        /**
         * The keyboard into the game. The JS page's canvas is `#game` (the wasm page's `#canvas` is what the
         * shared hands click and focus), so on the JS arm the same two recipes run here against it.
         */
        const focusGame = !JS ? () => rp.focusGame() : async () => {
            await clickPanelTab(page, FLASH_PANEL);
            await page.waitForTimeout(300);
            await rp.gameFrame().click(JS_CANVAS);
            for (const k of ARROWS.map((a) => a[2])) {
                // eslint-disable-next-line no-await-in-loop
                await page.keyboard.up(k);
            }
            await page.waitForTimeout(200);
        };
        const holdUntil = !JS ? (key, until, ceilingMs) => rp.holdUntil(key, until, ceilingMs) : async (key, until, ceilingMs) => {
            await rp.gameFrame().evaluate((sel) => document.querySelector(sel)?.focus(), JS_CANVAS);
            const start = Date.now();
            await page.keyboard.down(key);
            let value = null;
            try {
                while (!value && Date.now() - start < ceilingMs) {
                    // eslint-disable-next-line no-await-in-loop
                    await page.waitForTimeout(50);
                    // eslint-disable-next-line no-await-in-loop
                    value = await until();
                }
            } finally {
                await page.keyboard.up(key);
            }
            return { value, ms: Date.now() - start };
        };
        /**
         * ⛔ THE HELD ARROW COMES UP THE INSTANT THE DOOR FIRES, INSIDE THE PAGE. `holdUntil` releases only after
         * node has polled the door report (every 50 ms, each poll a round trip), and the game steps on in the
         * shuffled room with the arrow still held: how many ticks is the poll's luck. MEASURED on the JS runtime
         * (1 CI run of 3), on a landing under three arrow traps and one tile above the destination's own
         * stairs: with the release delayed 0 or 16 ms past the report the first volley knocks the player UP and
         * it stays; delayed 32 or 48 ms (a tick or two walked up) the volley knocks it DOWN onto those stairs
         * and the game goes back; from 64 ms on it stays again. So the key is ARMED here and the report recorder
         * (`installReports`) dispatches its `keyup` into the game's frame from the `pendingExit` report itself,
         * the game's own call: no tick of the shuffled room is played with the arrow held. The keyboard's own
         * release still follows in `holdUntil`: it is then a release of a key the game no longer holds.
         */
        const holdToDoor = async (key, until, ceilingMs) => {
            await page.evaluate((release) => { window.__erRelease = release; }, keyReleaseOf(key));
            try {
                return await holdUntil(key, until, ceilingMs);
            } finally {
                await page.evaluate(() => { window.__erRelease = null; });
            }
        };
        const out = (tag, o) => console.log(`ROW ${arm}${tag} ${JSON.stringify(o)}`);
        const panelLog = () => page.evaluate(() => (document.querySelector('.flash-panel-log')?.textContent ?? ''));
        const panelLogTail = async () => (await panelLog()).split('\n').slice(-12).join(' | ');
        const glue = () => page.evaluate(async () => {
            const g = (await import('./modules/flashPanel/index.js')).getSeedlingRegionGlue();
            const b = g.binding;
            const s = g.stats;
            return { region: b.region, lastLevel: b.lastLevel, marks: g.swapState().marks,
                stats: { teleports: s.teleports, regionMoves: s.regionMoves, logicalMoves: s.logicalMoves,
                    locationChecks: s.locationChecks, eventsCollected: s.eventsCollected, warnings: s.warnings } };
        });
        const delta = (a, b) => Object.fromEntries(Object.keys(a.stats).map((k) => [k, b.stats[k] - a.stats[k]]));

        /**
         * The game's own `level` / `pendingExit` reports, each stamped when it arrives with the position the game
         * has declared so far (`playerPositionX/Y` are declared before `level`, so a level report's stamp is the
         * landing the game constructed that level with). The adapter re-installs `_stateHook` on the bridge at
         * every push tick, so the wrap is on the adapter's own field.
         *
         * A `pendingExit` report also RELEASES the arrow `holdToDoor` armed (`window.__erRelease`): a `keyup`
         * dispatched into the game's frame, at every target a runtime may listen on (the document, the window,
         * the canvas: an extra event where nobody listens is inert), before the report is passed on. The report
         * row says what was dispatched (`released`).
         */
        const installReports = () => page.evaluate(async (gamePage) => {
            const a = (await import('./modules/flashPanel/index.js')).getActivePanelInstance()?.adapter;
            if (!a || a.__erReports) return !!a;
            window.__erReports = [];
            let state = {};
            try { state = JSON.parse(a.readState()); } catch { /* the first reports fill it */ }
            const pos = { x: state.playerPositionX ?? null, y: state.playerPositionY ?? null };
            const hook = a._stateHook;
            a._stateHook = (property, value) => {
                if (property === 'playerPositionX') pos.x = Number(value);
                if (property === 'playerPositionY') pos.y = Number(value);
                let released = null;
                if (property === 'pendingExit' && window.__erRelease) {
                    const { key, code, keyCode } = window.__erRelease;
                    window.__erRelease = null;
                    const w = [...document.querySelectorAll('iframe')].find((f) => f.src.includes(gamePage))?.contentWindow;
                    const targets = w?.document ? [w.document, w, w.document.querySelector('canvas')].filter(Boolean) : [];
                    for (const t of targets) {
                        t.dispatchEvent(new w.KeyboardEvent('keyup', { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true }));
                    }
                    released = `${key} x ${targets.length} target(s)`;
                }
                if (property === 'level' || property === 'pendingExit') {
                    window.__erReports.push({ property, value, ms: Math.round(performance.now()), x: pos.x, y: pos.y,
                        ...(released ? { released } : {}) });
                }
                return hook(property, value);
            };
            a.__erReports = true;
            return true;
        }, GAME_PAGE);
        const reports = () => page.evaluate(() => window.__erReports ?? []);
        const warnings = () => logs.filter((l) => l.includes('has no marked exit to')).length;
        /** Every leg asked for: walked, or unwalkable by hand for a reason read off the delivered room. */
        const legs = { total: 0, walked: 0, unwalked: [] };
        /** The delivered set as the PAGE holds it: its id, and one exit's attributes. */
        const pageSet = (level = null, index = null) => page.evaluate(async ({ lv, ix }) => {
            const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
            const set = p?._seedlingRealSet ?? null;
            if (!set) return null;
            const exits = lv === null ? [] : (set.rooms.find((r) => r.id === lv)?.source?.record?.entities ?? [])
                .filter((e) => ['teleporter', 'stairsup', 'stairsdown'].includes(e.type) && (e.attrs?.to ?? '') !== '');
            return { set_id: set.set_id, exit: ix === null ? null : (exits[ix] ?? null) };
        }, { lv: level, ix: index });

        /** The new game's ceremony (the intro, then the Help freeze until an arrow), waited out with the engine's own reading. */
        async function ceremony() {
            const { newGameCeremony } = await import('../../../../../frontend/modules/seedlingDemo/wasmPlayback.js');
            const seen = [];
            let dismissed = 0;
            const c0 = Date.now();
            await focusGame();
            for (let quiet = 0; quiet < 2 && Date.now() - c0 < 180000;) {
                // eslint-disable-next-line no-await-in-loop
                const st = JSON.parse(await rp.gameFrame().evaluate(() => window.__swfBridge.game.botStatus()));
                // eslint-disable-next-line no-await-in-loop
                const what = newGameCeremony({ status: st, state: await rp.readGameState() });
                if (what && seen.at(-1) !== what) seen.push(what);
                quiet = what ? 0 : quiet + 1;
                if (what === 'tutorial' && dismissed === 0) {
                    dismissed += 1;
                    // eslint-disable-next-line no-await-in-loop
                    await page.keyboard.down('ArrowRight');
                    // eslint-disable-next-line no-await-in-loop
                    await page.waitForTimeout(100);
                    // eslint-disable-next-line no-await-in-loop
                    await page.keyboard.up('ArrowRight');
                }
                // eslint-disable-next-line no-await-in-loop
                await page.waitForTimeout(500);
            }
            return { seen, dismissed, ms: Date.now() - c0 };
        }

        /** Stand on `spot` of the leg's region (the Tools teleport), settled. */
        async function standAt(leg, spot) {
            const took = await page.evaluate(async ({ region, level, x, y }) => {
                const g = (await import('./modules/flashPanel/index.js')).getSeedlingRegionGlue();
                return g.teleportTool({ region, level, x, y });
            }, { region: leg.region, level: leg.level, x: spot.x, y: spot.y });
            if (took?.taken !== true) return { ok: false, why: `the Tools teleport declined: ${took?.why}` };
            const there = await rp.waitFor(`${leg.row.exit}: the player stands at (${spot.x}, ${spot.y})`, async () => {
                const g = await rp.readGameState();
                if (g.level !== leg.level || g.playerPositionX !== spot.x || g.playerPositionY !== spot.y) return null;
                const s = await glue();
                return s.region === leg.region && s.lastLevel === leg.level && s.marks.length === 0 ? s : null;
            }, 30000).catch((e) => ({ error: e.message }));
            if (there.error) return { ok: false, why: there.error };
            await page.waitForTimeout(500);
            await focusGame();
            return { ok: true };
        }

        /**
         * One crossing: stand beside the stairs, walk onto it, and read where everything ended. Returns the
         * measurements, or null when no approach cell fired the stairs.
         */
        async function cross(tag, leg) {
            const { row } = leg;
            const name = `${tag} (${row.exit})`;
            const { spots, why } = approachSpots(roomOf(leg.level), leg, { walkableCellsFrom, buildLevelWorld });
            legs.total += 1;
            if (spots.length === 0) {
                legs.unwalked.push({ leg: tag, exit: row.exit, door: row.door, why });
                console.log(`UNWALKED: ${arm}${name} — ${why}`);
                return null;
            }
            let fired = null;
            const tried = [];
            for (const spot of spots) {
                // eslint-disable-next-line no-await-in-loop
                const stood = await standAt(leg, spot);
                if (!stood.ok) { tried.push({ spot, why: stood.why }); continue; }
                // eslint-disable-next-line no-await-in-loop
                const g0 = await glue();
                // eslint-disable-next-line no-await-in-loop
                const moves0 = (await rp.glueMoves()).length;
                // eslint-disable-next-line no-await-in-loop
                const reports0 = (await reports()).length;
                const warn0 = warnings();
                // eslint-disable-next-line no-await-in-loop
                const held = await holdToDoor(spot.key, async () => ((await reports()).slice(reports0)
                    .some((r) => r.property === 'pendingExit') ? 'fired' : null), 5000);
                if (held.value === 'fired') { fired = { spot, g0, moves0, reports0, warn0, held }; break; }
                // eslint-disable-next-line no-await-in-loop
                tried.push({ spot, why: 'no door fired', live: await rp.livePlayer() });
            }
            if (!fired && spots.every((sp) => sp.hazard)) {
                const reason = `the stairs fired from none of its ${spots.length} approach cell(s), and every one is water, lava or a pit in the delivered room`;
                legs.unwalked.push({ leg: tag, exit: row.exit, door: row.door, why: reason, tried });
                console.log(`UNWALKED: ${arm}${name} — ${reason} — ${JSON.stringify(tried)}`);
                return null;
            }
            check(`${name}: walking onto the stairs fired it`, !!fired,
                fired ? JSON.stringify({ from: fired.spot, ms: fired.held.ms, skipped: tried }) : JSON.stringify(tried));
            if (!fired) return null;
            legs.walked += 1;
            const { g0, moves0, reports0, warn0 } = fired;
            const toLevel = row.to.to;
            const end = await rp.waitFor(`${name}: the game in level ${toLevel} and the binding settled`, async () => {
                const g = await rp.readGameState();
                if (g.level !== toLevel) return null;
                const s = await glue();
                return s.region !== leg.region && s.lastLevel === toLevel && s.marks.length === 0 ? { g, s } : null;
            }, 30000).catch((e) => ({ error: e.message }));
            await page.waitForTimeout(1000);
            const state = await rp.readGameState();
            const g1 = await glue();
            const arrival = await rp.arrival();
            const live = await rp.livePlayer();
            const region = await rp.currentRegion();
            const moves = (await rp.glueMoves()).slice(moves0).map((m) => ({ from: m.sourceRegion, to: m.targetRegion, exit: m.exitName }));
            const seen = (await reports()).slice(reports0);
            const levels = seen.filter((r) => r.property === 'level');
            const doors = seen.filter((r) => r.property === 'pendingExit').map((r) => rp.parsePending(r.value));
            const counted = delta(g0, g1);
            const delivered = (await pageSet(leg.level, row.index))?.exit ?? null;
            const sign = Number(delivered?.attrs?.sign ?? 0);
            const m = {
                exit: row.exit, door: row.door, from: { region: leg.region, level: leg.level, spot: fired.spot },
                vanilla: row.from, shuffled: { region: leg.toRegion, ...row.to, landingExit: leg.exit.targetExitId },
                reports: seen.map((r) => `${r.property}=${r.value}@(${r.x},${r.y})`),
                levelsLoaded: levels.map((r) => Number(r.value)),
                end: { level: state.level, checkpoint: { x: state.playerPositionX, y: state.playerPositionY }, live,
                    arrivalSpawn: arrival.spawn, bindingRegion: g1.region, gameStateRegion: region },
                moves, counted, warnings: warnings() - warn0,
                message: { deliveredSign: sign, announces: sign > 0 ? (TITLES?.[sign - 1] ?? `title ${sign}`) : null,
                    observed: 'not observable on this build' },
                heldMs: fired.held.ms, keyReleasedOnDoor: seen.find((r) => r.released)?.released ?? null, settle: end.error ?? 'settled',
            };
            out(`${tag} leg`, m);
            const tile = leg.tileSize;
            check(`${name}: the door the game fired is the stairs, and it names the shuffled level ${toLevel} (vanilla: ${row.from.to})`,
                doors.length === 1 && doors[0]?.fromLevel === leg.level && `out_${doors[0].type}_${doors[0].x}_${doors[0].y}` === row.door
                    && doors[0].to === toLevel, JSON.stringify(doors));
            check(`${name}: the game loaded exactly the shuffled level ${toLevel}, no other level in between (the flash: 0)`,
                JSON.stringify(m.levelsLoaded) === JSON.stringify([toLevel]), JSON.stringify(m.levelsLoaded));
            check(`${name}: the game constructed it at the retargeted landing (${row.to.playerx}, ${row.to.playery}), not the vanilla exit's (level ${row.from.to} at ${row.from.playerx}, ${row.from.playery})`,
                levels.length > 0 && levels[0].x === row.to.playerx && levels[0].y === row.to.playery,
                JSON.stringify(levels.map((r) => [r.x, r.y])));
            check(`${name}: exactly ONE region move, through that exit, to the shuffled region ${leg.toRegion}`,
                moves.length === 1 && moves[0].from === leg.region && moves[0].to === leg.toRegion && moves[0].exit === row.exit,
                JSON.stringify(moves));
            check(`${name}: across the crossing: region moves +1, logical hops +0, location checks +0, events collected +0, no warning`,
                counted.regionMoves === 1 && counted.logicalMoves === 0 && counted.locationChecks === 0 && counted.eventsCollected === 0
                    && counted.warnings === 0 && m.warnings === 0, JSON.stringify({ ...counted, noMarkedExit: m.warnings }));
            check(`${name}: the game ended in the shuffled level ${toLevel}`, state.level === toLevel, `level=${state.level}`);
            check(`${name}: its checkpoint is the arrival spawn of the landing exit ${leg.exit.targetExitId} (${arrival.spawn?.landing})`,
                !!arrival.spawn && arrival.spawn.exitId === leg.exit.targetExitId && arrival.spawn.matchedArrivedFrom === true
                    && state.playerPositionX === arrival.spawn.x && state.playerPositionY === arrival.spawn.y,
                JSON.stringify({ checkpoint: [state.playerPositionX, state.playerPositionY], spawn: arrival.spawn }));
            const really = TRUTH.exits[row.exit];
            check(ROOM ? `${name}: THE SEED says this staircase leads to ${really}, and the game went there`
                : `${name}: WRONG GAME: the seed says this staircase leads to ${really}, the game went to the original's ${g1.region}`,
                ROOM === (g1.region === really), g1.region);
            check(`${name}: the live player stands on that cell (or walked on from it under the held ${fired.spot.key})`,
                onArrivalCell(live, arrival.spawn, tile, fired.spot.key), JSON.stringify({ live, spawn: arrival.spawn }));
            check(`${name}: the region binding and gameState hold ${leg.toRegion}, nothing left armed`,
                g1.region === leg.toRegion && region === leg.toRegion && g1.marks.length === 0 && g1.lastLevel === toLevel,
                JSON.stringify({ binding: g1.region, gameState: region, marks: g1.marks, lastLevel: g1.lastLevel }));
            check(`${name}: the delivered exit carries the plan's destination and sign ${row.to.sign} (${m.message.announces ?? 'announces nothing'}; the vanilla exit's was ${row.from.sign})`,
                !!delivered && Number(delivered.attrs.to) === row.to.to && Number(delivered.attrs.playerx) === row.to.playerx
                    && Number(delivered.attrs.playery) === row.to.playery && sign === row.to.sign, JSON.stringify(delivered));
            return m;
        }

        /**
         * From where the new game starts, on foot, no teleport: the shortest way over the delivered rooms (safe floor
         * only) whose LAST crossing is a moved staircase at least two crossings from the start; then back through it.
         */
        async function walkFromStart() {
            const size = 16;
            const moved = new Map(MOVED.map((r) => [`${r.level}|${r.door}`, r]));
            const doorsOf = (level) => (roomOf(level)?.entities ?? []).filter((e) => ['teleporter', 'stairsup', 'stairsdown'].includes(e.type) && (e.attrs?.to ?? '') !== '')
                .map((e) => ({ id: `out_${e.type}_${e.x}_${e.y}`, tile: { tx: Math.floor(e.x / size), ty: Math.floor(e.y / size) }, to: Number(e.attrs.to), px: Number(e.attrs.playerx), py: Number(e.attrs.playery) }));
            const pathTo = (level, from, door) => {
                const record = roomOf(level);
                try {
                    return roomPath({ record, start: from, tile_size: size, exits: doorsOf(level).filter((d) => d.id !== door.id).map((d) => ({ exit_tiles: [[d.tile.tx, d.tile.ty]] })) },
                        from, door.tile, { walkableCellsFrom, buildLevelWorld });
                } catch { return null; }
            };
            const live0 = await rp.livePlayer();
            const start = { level: (await rp.readGameState()).level, at: { tx: Math.floor(live0.x / size), ty: Math.floor(live0.y / size) }, legs: [] };
            const queue = [start];
            const seen = new Set([`${start.level}|${start.at.tx},${start.at.ty}`]);
            const routes = [];
            const nearest = { first: null };
            for (let i = 0; i < queue.length && i < 400; i += 1) {
                const at = queue[i];
                for (const door of doorsOf(at.level)) {
                    const path = pathTo(at.level, at.at, door);
                    if (!path || !Number.isFinite(door.px)) continue;
                    const row = moved.get(`${at.level}|${door.id}`) ?? null;
                    const next = { level: door.to, at: { tx: Math.floor(door.px / size), ty: Math.floor(door.py / size) }, legs: [...at.legs, { from: at.level, door, row }] };
                    if (row && !nearest.first) nearest.first = next.legs.length;
                    if (row && next.legs.length >= 2 && door.to !== at.legs.at(-1)?.from) routes.push(next);
                    const k = `${next.level}|${next.at.tx},${next.at.ty}`;
                    if (!seen.has(k)) { seen.add(k); queue.push(next); }
                }
            }
            const says = (n) => n.legs.map((l) => `L${l.from} ${l.door.id}${l.row ? ' (moved)' : ''} -> L${l.door.to}`).join(', ');
            routes.sort((a, b) => a.legs.length - b.legs.length);
            const found = routes[Number(arg('walk', '0'))] ?? null;
            out('WALK routes', routes.map(says));
            check('WALK: a moved staircase two or more crossings from the start can be walked to on safe floor with no items', !!found,
                found ? says(found) : `${queue.length} places searched`);
            if (!found) return;
            const step = async (label, door, row) => {
                const level = (await rp.readGameState()).level;
                const live = await rp.livePlayer();
                const from = { tx: Math.floor(live.x / size), ty: Math.floor(live.y / size) };
                const path = pathTo(level, from, door);
                const g0 = await glue();
                const left = async () => (await rp.readGameState()).level !== level;
                await focusGame();
                // one cell at a time, back on the lane's centre line first: a held key overshoots, and a body off its lane
                // catches on the next corner (measured on wasm, 7 px off)
                const walk = path ? { ok: true, steps: 0, trace: [] } : { ok: false, why: 'no path' };
                for (let c = 1; path && c < path.length && walk.ok && !await left(); c += 1) {
                    const across = path[c].tx === path[c - 1].tx ? 'x' : 'y';
                    const lane = path[c - 1][`t${across}`] * size + size / 2;
                    for (let n = 0; n < 6; n += 1) {
                        const off = (await rp.livePlayer())[across] - lane;
                        if (Math.abs(off) <= 2) break;
                        const key = across === 'x' ? (off > 0 ? 'ArrowLeft' : 'ArrowRight') : (off > 0 ? 'ArrowUp' : 'ArrowDown');
                        await page.keyboard.press(key, { delay: 30 });
                        await page.waitForTimeout(60);
                    }
                    if (await left()) break;
                    const one = await rp.walkPath([path[c - 1], path[c]], { tile: size, stopWhen: left });
                    Object.assign(walk, { ok: one.ok, why: one.why, steps: walk.steps + one.steps });
                    walk.trace.push(...one.trace);
                }
                const s = await rp.waitFor(`WALK ${label}: the crossing settled`, async () => {
                    const g = await rp.readGameState();
                    const now = await glue();
                    return g.level === door.to && now.lastLevel === door.to && now.region !== g0.region ? now : null;
                }, 20000).catch((e) => ({ error: e.message }));
                await page.waitForTimeout(800);
                const region = await rp.currentRegion();
                const exit = (PRESET.preset_sidecars[SLOT][g0.region]?.playable_payload?.exits ?? []).find((e) => e.exit_id === door.id)?.exitName ?? null;
                out(`WALK ${label}`, { from: { level, region: g0.region, cell: from }, door: door.id, exit, moved: !!row, steps: walk.steps ?? 0, path: path?.slice(0, 4), trace: walk.trace?.slice(0, 4), why: walk.why ?? null, to: { level: (await rp.readGameState()).level, region: s.region ?? null, gameState: region } });
                check(`WALK ${label}: on foot from L${level} through ${door.id} to L${door.to}; THE SEED says ${TRUTH.exits[exit]}, the game and the logic are there`,
                    !s.error && s.region === TRUTH.exits[exit] && region === s.region, JSON.stringify({ region: s.region, gameState: region, why: s.error ?? walk.why }));
                return !s.error;
            };
            let n = 0;
            for (const l of found.legs) { n += 1; if (!await step(`crossing ${n}${l.row ? ' (moved staircase)' : ''}`, l.door, l.row)) return; }
            // back up the way we came: the partner staircases
            for (const l of [...found.legs].reverse()) {
                const lv = (await rp.readGameState()).level;
                const back = doorsOf(lv).filter((d) => d.to === l.from).find((d) => { const r = moved.get(`${lv}|${d.id}`); return l.row ? r?.target === l.row.exit : !r; });
                if (!back) { check('WALK back: a door leads back', false, `L${lv} -> L${l.from}`); return; }
                n += 1;
                if (!await step(`crossing ${n}, back${l.row ? ' (moved staircase)' : ''}`, back, l.row)) return;
            }
        }

        /** The composed leg: cross a shuffled stairs, then walk onto the placed item of the room it lands in. */
        async function itemLeg({ leg, entry, dist }) {
            const name = `ITEM (${leg.row.exit}, then "${entry.location}")`;
            out('item pick', { exit: leg.row.exit, toLevel: leg.row.to.to, location: entry.location, ledgerId: entry.ledgerId,
                entity: entry.entity, placed: { item: entry.item, player: entry.player, look: entry.look }, floodDist: dist });
            const delivered = await page.evaluate(async ({ lv, x, y }) => {
                const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
                return (p?._seedlingRealSet?.rooms.find((r) => r.id === lv)?.source?.record?.entities ?? [])
                    .find((e) => e.x === x && e.y === y && e.type === 'apitem') ?? null;
            }, { lv: entry.level, x: entry.entity.x, y: entry.entity.y });
            check(`${name}: the delivered room ${entry.level} holds the AP item at (${entry.entity.x}, ${entry.entity.y}) — the item rewrite and the exit retarget are in ONE set`,
                !!delivered, JSON.stringify(delivered));
            const crossed = await cross('ITEM', leg);
            if (!crossed) return;
            const size = leg.tileSize;
            const record = roomOf(entry.level);
            const live = await rp.livePlayer();
            const from = { tx: Math.floor(live.x / size), ty: Math.floor(live.y / size) };
            const to = { tx: Math.floor(entry.entity.x / size), ty: Math.floor(entry.entity.y / size) };
            const exits = (record.entities ?? []).filter((e) => ['teleporter', 'stairsup', 'stairsdown'].includes(e.type))
                .map((e) => ({ exit_tiles: [[Math.floor(e.x / size), Math.floor(e.y / size)]] }));
            const path = roomPath({ record, start: from, tile_size: size, exits }, from, to, { walkableCellsFrom, buildLevelWorld });
            check(`${name}: the delivered room has a walk from the arrival (${from.tx}, ${from.ty}) to the item (${to.tx}, ${to.ty})`,
                !!path, path ? `${path.length - 1} step(s)` : 'no path');
            if (!path) return;
            const g0 = await glue();
            const log0 = (await panelLog()).length;
            const checked = async () => ((await glue()).stats.locationChecks > g0.stats.locationChecks);
            const walk = await rp.walkPath(path, { tile: size, stopWhen: checked });
            await rp.waitFor(`${name}: the check is reported`, checked, 10000).catch(() => null);
            await page.waitForTimeout(500);
            const g1 = await glue();
            const counted = delta(g0, g1);
            const lines = (await panelLog()).slice(log0).split('\n').filter((l) => l.includes('[ap placement] checked'));
            const state = await rp.readGameState();
            out('ITEM pickup', { walk: { ok: walk.ok, steps: walk.steps, stopped: walk.stopped ?? false, why: walk.why ?? null, trace: walk.trace },
                counted, lines, level: state.level, region: g1.region });
            check(`${name}: walking onto it made exactly ONE location check, of "${entry.location}"`,
                counted.locationChecks === 1 && lines.length === 1 && lines[0].includes(`"${entry.location}"`), JSON.stringify({ counted, lines }));
            check(`${name}: the pickup moved nothing else (no region move, no logical hop, no warning; still in level ${entry.level}, region ${leg.toRegion})`,
                counted.regionMoves === 0 && counted.logicalMoves === 0 && counted.warnings === 0 && state.level === entry.level && g1.region === leg.toRegion,
                JSON.stringify({ counted, level: state.level, region: g1.region }));
        }

        try {
            out('world', { verdict: WORLD.verdict, set_id: WORLD.set?.set_id ?? null, itemsPlaced: WORLD.replaced,
                stairsRetargeted: WORLD.entrances?.retargeted ?? 0, unmoved: WORLD.entrances?.unmoved ?? [] });
            check(ROOM ? 'the load, made in node from the client\'s own rules, is eligible and retargets stairs' : 'the load, made in node from the client\'s own rules, is eligible', WORLD.verdict === 'eligible' && MOVED.length > 0,
                `${WORLD.verdict}: ${MOVED.length} moved`);
            const inPairs = new Set(PAIRS.flatMap((p) => [p.out.row.exit, p.back.row.exit]));
            out('pairs', { walkable: PAIRS.length, taking: TAKEN, unpaired: MOVED.filter((r) => !inPairs.has(r.exit)).map((r) => r.exit),
                list: PAIRS.map((p) => `${p.out.row.exit} <> ${p.back.row.exit}`) });
            check('every moved stairs is in a coupled pair the witness can walk', inPairs.size === MOVED.length && TAKEN.every((i) => PAIRS[i]),
                `${inPairs.size} of ${MOVED.length} moved exits in ${PAIRS.length} pair(s)`);
            if (TAKEN.some((i) => !PAIRS[i])) return rp.failures();
            await page.goto(URL_, { waitUntil: 'domcontentloaded' });
            await rp.waitFor('connected, with the room\'s rules', async () => { const s = await settled(page).catch(() => null); return s?.game === 'Seedling Playthrough' && !s.pend ? s.source : null; }, 90000);
            await page.waitForTimeout(1000);
            await rp.installWatchers();
            if (JS) {
                // ⛓ the panel's own runtime switch, set before the tab first activates (so its init reads `js`)
                await page.evaluate(async (key) => {
                    const sm = (await import('./app/core/settingsManager.js')).default;
                    await sm.updateSetting(key, 'js', { persist: false });
                }, RUNTIME_SETTING_KEY);
            }
            await rp.waitFor('the flashPanel tab activated', () => clickPanelTab(page, FLASH_PANEL));
            await rp.waitFor(`${RUNTIME} iframe mounted`, async () => page.frames().some((fr) => fr.url().includes(GAME_PAGE)));
            if (!JS) {
                await startWasmGame(() => rp.gameFrame(), { logs });
                await assertLogicOnlyChannel(rp.gameFrame());
            }
            await rp.waitFor("panel status 'ready'", async () => ((await page.evaluate(() =>
                document.querySelector('.flash-panel-status')?.textContent ?? '')) === 'ready' ? 'ready' : null), 120000);
            await rp.waitForApLoad(120000);
            const mounted = await rp.readLevelSet();
            const held = await pageSet();
            out('delivered', { page: held?.set_id ?? null, game: mounted?.active ?? mounted });
            check('the page delivered the set this probe built (same set_id), and the game reports it mounted',
                held?.set_id === WORLD.set.set_id && String(mounted?.active ?? '') === WORLD.set.set_id,
                JSON.stringify({ node: WORLD.set.set_id, page: held?.set_id, game: mounted?.active }));
            const ran = await page.evaluate(async () => {
                const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
                return { transport: p?.transport ?? null, setting: p?._initRuntime ?? null };
            });
            const status = JSON.parse(await rp.gameFrame().evaluate(() => window.__swfBridge.game.botStatus()));
            const frameUrl = new URL(rp.gameFrame().url());
            out('runtime', { asked: RUNTIME, panel: ran, game: status.runtime ?? null, page: `${frameUrl.pathname.split('/').pop()}${frameUrl.search}`,
                wire: await rp.gameFrame().evaluate(() => window.__swfBridge.game.wireCheck?.() ?? null) });
            check(`the game played is the ${RUNTIME} runtime: the panel runs transport "${RUNTIME}" and the game page says so`,
                ran.transport === RUNTIME && (status.runtime === 'js') === JS, JSON.stringify({ ...ran, game: status.runtime ?? null }));
            await rp.waitFor('the report recorder installed', installReports, 20000);
            out('ceremony', await ceremony());
            if (ROOM) await walkFromStart();
            for (const i of TAKEN) {
                // eslint-disable-next-line no-await-in-loop
                await cross(`PAIR ${i} OUT`, PAIRS[i].out);
                // eslint-disable-next-line no-await-in-loop
                await cross(`PAIR ${i} BACK`, PAIRS[i].back);
            }
            out('legs', legs);
            check('every leg was walked, or is unwalkable by hand for a reason read off the delivered room (named above)',
                legs.walked + legs.unwalked.length === legs.total && legs.walked > 0, JSON.stringify({ walked: legs.walked,
                    unwalked: legs.unwalked.map((u) => `${u.leg} ${u.exit}: ${u.why}`) }));
            if (WITH_ITEM) {
                check('a moved stairs lands in a room with a placed walk-in pickup the flood reaches', !!ITEM, ITEM ? ITEM.entry.location : 'none');
                if (ITEM) await itemLeg(ITEM);
            }
            console.log(`INFO: ${arm}the room-name message is not observable ${JS ? 'through the bridge verbs this witness reads' : 'on this build'}; each leg row carries the sign the game was handed (Message.as titles: ${JSON.stringify(TITLES)})`);
            console.log(`INFO: ${arm}${logs.filter((l) => l.startsWith('[pageerror]')).length} page error(s)${JS ? '' : ' (the logic-only channel\'s device loss)'}`);
            console.log(`INFO: ${arm}panel log: ${await panelLogTail().catch(() => '?')}`);
        } catch (e) {
            if (isBootFault(e)) { await page.close(); throw e; }
            check(`fatal: ${e.message}`, false, e.stack?.split('\n').slice(0, 4).join(' / '));
            console.log(`INFO: ${arm}panel log: ${await panelLogTail().catch(() => '?')}`);
        }
        await page.close();
        return bad + rp.failures() + (WITH_REFUSAL ? await refusalSession() : 0);
    }

    /**
     * The same rules on a build that cannot take the delivery: the load is refused, and because the world places
     * entrances the panel says so BY NAME, on its log, in `_apLoadRefusal` and on a sticky overlay over the game.
     */
    async function refusalSession() {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        const logs = [];
        page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
        const refusal = createRoomPlay({ page, wasmPage: OTHER_BUILD ? `${OTHER_BUILD.name}/game.html` : WASM_PAGE,
            logs, name: 'er-refusal' });
        const { failures, waitFor, gameFrame } = refusal;
        const check = (label, ok, detail) => refusal.check(`${arm}${label}`, ok, detail);
        try {
            check('the manifest holds a staged build that lacks a capability the preset\'s build declares', !!OTHER_BUILD,
                OTHER_BUILD ? `${OTHER_BUILD.name}: ${JSON.stringify(OTHER_BUILD.capabilities ?? [])}` : 'none');
            if (!OTHER_BUILD) { await page.close(); return failures(); }
            const otherPage = `${OTHER_BUILD.name}/game.html`;
            const rules = structuredClone(PRESET);
            rules.flash_panel[SLOT] = { ...rules.flash_panel[SLOT], wasm: otherPage };
            // ⛓ a scratch rules file under the git-ignored `test-results/` (served like any path; removed below):
            // a fulfilled route was measured stalling the app's boot on this page
            mkdirSync(dirname(REFUSAL_RULES), { recursive: true });
            writeFileSync(REFUSAL_RULES, JSON.stringify(rules));
            await page.goto(`${HOST}/frontend/?rules=../test-results/${REFUSAL_RULES_NAME}`, { waitUntil: 'domcontentloaded' });
            await waitFor('rules loaded', () => page.evaluate(() => window.stateManagerProxy?.getStaticData?.()?.regions?.size > 0));
            await waitFor('the flashPanel tab activated', () => clickPanelTab(page, FLASH_PANEL));
            await waitFor('wasm iframe mounted', async () => page.frames().some((fr) => fr.url().includes(otherPage)));
            await startWasmGame(() => gameFrame(), { logs });
            const seen = await waitFor('the AP load answered', () => page.evaluate(async () => {
                const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
                if (!p?._apLoadRefusal && !p?._apLoadResult) return null;
                const overlay = document.querySelector('.flash-panel-ap-overlay');
                return { refusal: p._apLoadRefusal ?? null, delivered: !!p._seedlingDelivery,
                    overlay: overlay ? { shown: getComputedStyle(overlay).display !== 'none', text: overlay.textContent } : null,
                    log: (document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').filter((l) => l.includes('ENTRANCE RANDOMIZATION')) };
            }), 180000);
            const brief = (t) => (typeof t === 'string' && t.length > 260 ? `${t.slice(0, 260)}… (${t.length} chars)` : t);
            console.log(`ROW ${arm}refusal ${JSON.stringify({ build: OTHER_BUILD.name, refusal: brief(seen.refusal), delivered: seen.delivered,
                overlay: seen.overlay ? { shown: seen.overlay.shown, sameText: seen.overlay.text === seen.refusal } : null, logLines: seen.log.length })}`);
            check(`REFUSAL (${OTHER_BUILD.name}): the load is refused and names the entrance randomization, with the reason`,
                typeof seen.refusal === 'string' && seen.refusal.startsWith('ENTRANCE RANDOMIZATION') && seen.refusal.includes('not delivered')
                    && seen.delivered === false, JSON.stringify({ refusal: brief(seen.refusal), delivered: seen.delivered }));
            check(`REFUSAL (${OTHER_BUILD.name}): a sticky overlay over the game says so, and the panel log carries the line`,
                seen.overlay?.shown === true && seen.overlay.text === seen.refusal && seen.log.length === 1,
                JSON.stringify({ shown: seen.overlay?.shown, sameText: seen.overlay?.text === seen.refusal, logLines: seen.log.length }));
        } catch (e) {
            if (isBootFault(e)) { await page.close(); throw e; }
            check(`fatal (refusal): ${e.message}`, false, e.stack?.split('\n').slice(0, 4).join(' / '));
        }
        rmSync(REFUSAL_RULES, { force: true });
        await page.close();
        return failures();
    }
}
