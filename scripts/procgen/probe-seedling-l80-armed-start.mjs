#!/usr/bin/env node
/**
 * Seedling's L80 LAVATRAP ARMED ON A FRESH START, ON THE GAME (slice tile-l80-armed-start, stage A: a witness only): does
 * the game reel a player who starts at (4,8)'s centre and steps into (5,6)'s disc?
 *
 * A trap's `wait` starts TRUE (`LavaTrap.as:26`) and clears on the first frame the player is out of range (`:99-103`); the
 * player spawns at the tile's centre (`Player.as:375`). (4,8)'s centre (72,136) is 35.8 px from (5,6)'s (88,104), so
 * `int(FP.distance) > 32` and the trap is ARMED from the first tick, though (4,8) is a PARTIAL cell of its disc. The maze
 * starts every fresh state UNARMED (the pin `seedlingLavaTrapArmedStart.test.js`), so from L80 r8c4 it does not reel a step
 * the game (by this reading) reels. This probe asks the game.
 *
 * L80's geometry, read off the map and the producer's grid: traps at (5,6) and (2,14) (the latter's disc is far from every
 * tape here). (4,7), north of (4,8), is a WALL (a "Solid" that cuts the launch line, `LavaTrap.as:88`); (5,7) is a pit,
 * which the tongue crosses. So `north` does not step into (4,7): it holds UP inside (4,8) against that wall, where the
 * player's centre comes within 32 px of the trap, but the launch line from (88,104) passes through (4,7). `east` steps into
 * (5,8), whose line to the trap runs over the pit.
 *
 * Tapes, each on a FRESH page on the DELIVERED set, the Dark Suit held (released on the trap's own tile, `:64-69`),
 * `noDamage` (L80's lava runners):
 *   east             holds RIGHT from (4,8)'s centre (armed at spawn) into (5,8)
 *   north            holds UP from (4,8)'s centre (armed at spawn) against the (4,7) wall
 *   control-armed    holds UP from (5,9)'s centre, outside every disc, into (5,8): it must reel, or the probe cannot see a pull
 *   control-unarmed  holds LEFT for 30 ticks from (5,5)'s centre, INSIDE the disc (the trap waits), staying in range on the
 *                    lava: it must NOT reel (the wait)
 *
 * Prints `PASS:`/`FAIL:` rows, `ROW {json}` (the trap the player was released on, or null; the final tile; the tick of the
 * grab), and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. The `east`/`north` rows expect the reel (the game's arming rule); a
 * FAIL there is the FINDING, not a broken probe, once both controls pass. A control's FAIL makes the run unmeasured.
 * Prereqs: a dev server at the repo root (`--host=`, default http://localhost:8000); the wasm build, or SKIP.
 * Takes the box lock. Headless LOGIC-ONLY (`CHANNEL: headless logic-only`), so it runs in CI too.
 *
 * Run: node scripts/procgen/probe-seedling-l80-armed-start.mjs [--host=http://localhost:8000] [--only=east,…] [--repeat=N] [--dump]
 */
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const TILE = 16;
/** L80's two LavaTraps (tile coordinates, the map's entities `lavatrap@80,96` and `lavatrap@32,224`). */
export const L80_TRAPS = Object.freeze([[5, 6], [2, 14]]);

/** Ticks holding the key, then idle ticks: the tongue's grab and reel land inside them. */
const HOLD = 40;
const SETTLE = 120;

/** The tapes. Exported for the unit rows. */
export function l80Tapes() {
    const tape = (name, [tx, ty], key, hold = HOLD) => ({
        tape_version: 6, game: 'seedling', noclip: false, noDamage: true, noHazards: [], persistence: [], equips: [],
        save: { totem_parts: [], keys: [], seal_parts: [] },
        name: `l80-armed-start-${name}`, description: `probe-seedling-l80-armed-start: ${name}`,
        boot: { level: 80, x: tx * TILE, y: ty * TILE }, grants: [{ level: 80, items: ['darksuit'] }],
        tick_count: HOLD + SETTLE, inputs: [{ key, from: 0, to: hold }],
    });
    return {
        east: tape('east', [4, 8], 'right'),
        north: tape('north', [4, 8], 'up'),
        'control-armed': tape('control-armed', [5, 9], 'up'),
        'control-unarmed': tape('control-unarmed', [5, 5], 'left', 30),
    };
}

const tileOf = (o) => (o ? [Math.floor(o.x / TILE), Math.floor(o.y / TILE)] : null);

/** The trap whose TILE the player stands in, or null (the tongue lets go 7 px out, inside the trap's own tile). */
export function trapAt(o) {
    if (!o) return null;
    const [x, y] = tileOf(o);
    const hit = L80_TRAPS.find(([tx, ty]) => tx === x && ty === y);
    return hit ? [...hit] : null;
}

/**
 * What one run says. Exported for the unit rows. The GRAB tick is the first tick whose step from the tick before is not a
 * walk: more than 1 px (the walk is 0.8 px a tick, `Player.as:73`), or any motion after the key is released. The tongue
 * sets the player's x,y to its tip each tick (`LavaTrap.as:58-60`), so the reel's first tick jumps.
 */
export function readRun(ticks, status, holdTo = HOLD) {
    const in80 = ticks.filter((o) => o.level === 80);
    const first = in80.find((o) => trapAt(o));
    let grabAt = null;
    for (let i = 1; i < in80.length && grabAt === null; i += 1) {
        const a = in80[i - 1];
        const b = in80[i];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d > 1.0 || (b.t > holdTo + 1 && d > 0.01)) grabAt = b.t;
    }
    return {
        levels: [...new Set(ticks.map((o) => o.level))],
        start: in80[0] ?? null,
        releasedOn: first ? trapAt(first) : null,
        releasedAt: first?.t ?? null,
        grabAt,
        final: ticks.at(-1) ?? null,
        finalTile: tileOf(ticks.at(-1)),
        hits: status?.hits ?? null,
    };
}

/** The expectation per tape: the armed tapes reel onto (5,6); the unarmed control does not. */
export const EXPECTED = Object.freeze({ east: [5, 6], north: [5, 6], 'control-armed': [5, 6], 'control-unarmed': null });
export function expectL80(name, r) {
    return JSON.stringify(r.releasedOn) === JSON.stringify(EXPECTED[name]);
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))
        ?.slice(name.length + 3) ?? fallback);
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4g';
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) { console.log(`SKIP: no wasm artifact ${PAGE}`); process.exit(0); }
    const PAGE_URL = `${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`;
    const M = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
    const { PIN_NAMES, parseTape, gameVisibleTape } = await M('tapeFormat.js');
    const { vanillaRecordSet } = await M('levelSetExporter.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
    const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
    const EMBED = readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json');
    const set = vanillaRecordSet(EMBED, MAP).set;
    console.log(`PAGE: ${PAGE} · delivered ${set.set_id}`);

    takeBoxLockOrExit({ name: 'probe-seedling-l80-armed-start.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };
    const call = (page, n, a) => page.evaluate(([name, x]) => {
        const g = window.__swfBridge && window.__swfBridge.game;
        if (!g || typeof g[name] !== 'function') return null;
        return String(x === undefined ? g[name]() : g[name](x));
    }, [n, a]);
    const json = async (page, n, a) => { const r = await call(page, n, a); return r === null ? null : JSON.parse(r); };
    const waitFor = async (page, what, fn, ms) => {
        for (const t0 = Date.now(); ;) {
            const v = await fn();
            if (v) return v;
            if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
            await page.waitForTimeout(250);
        }
    };
    const logs = [];
    const run = async (tape) => {
        const page = await browser.newPage();
        page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        try {
            await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
            await waitFor(page, 'runtime ready', () => page.evaluate(() => !!window.__runtimeReady), 180000);
            await page.click('#btn-start');
            await waitFor(page, 'bot callbacks', () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000);
            await assertLogicOnlyChannel(page);
            const answers = [];
            for (const c of planLevelSetChunks(set).chunks) answers.push(await call(page, 'botLoadLevels', JSON.stringify(c)));
            if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
            const mounted = await json(page, 'botLevelSet');
            const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
            const status = await waitFor(page, 'the tape to finish', async () => {
                const st = await json(page, 'botStatus');
                if (st?.error) throw new Error(`botStatus: ${st.error}`);
                return st?.finished ? st : null;
            }, 10 * 60 * 1000);
            const drained = await json(page, 'botDrain');
            return { status, mounted, ticks: (drained?.ticks ?? []).map((o) => ({ t: o.t, x: o.x, y: o.y, level: o.level })) };
        } finally {
            await page.close();
        }
    };
    try {
        const only = arg('only', null)?.split(',');
        const repeat = Math.max(1, Number(arg('repeat', '1')) || 1);
        for (const [name, raw] of Object.entries(l80Tapes()).flatMap((e) => Array(repeat).fill(e))) {
            if (only && !only.includes(name)) continue;
            const tape = parseTape({ ...raw, pins: [...PIN_NAMES] });
            const g = await run(tape);
            const read = readRun(g.ticks, g.status, raw.inputs[0].to);
            const row = { tape: name, set_id: set.set_id, mounted: g.mounted?.active, observations: g.ticks.length,
                grants: tape.grants, ...read };
            console.log(`ROW ${JSON.stringify(row)}`);
            if (process.argv.includes('--dump')) console.log(`TICKS ${g.ticks.map((o) => `${o.t}:${o.level}:${o.x.toFixed(1)},${o.y.toFixed(1)}`).join(' ')}`);
            check(`${name}: the game ran the tape to its end on the delivered set`,
                g.ticks.length === tape.tick_count + 1 && g.mounted?.active === set.set_id, `${g.ticks.length} obs, ${g.mounted?.active}`);
            const what = {
                east: 'armed at (4,8)\'s centre, the step east into (5,8) is reeled onto (5,6)',
                north: 'armed at (4,8)\'s centre, holding UP against (4,7) is reeled onto (5,6)',
                'control-armed': 'from (5,9), outside every disc, the step into (5,8) is reeled onto (5,6) (the probe sees a pull)',
                'control-unarmed': 'from (5,5), inside the disc, a walk that stays in range is NOT reeled (the trap waits)',
            }[name];
            check(`${name}: ${what}`, expectL80(name, read),
                JSON.stringify({ start: read.start, releasedOn: read.releasedOn, grabAt: read.grabAt, final: read.final }));
        }
    } catch (e) {
        console.log(`PAGE LOGS (last 20):\n${logs.slice(-20).join('\n')}`);
        check('the wasm runs', false, String(e.message).split('\n')[0]);
    } finally {
        await browser.close();
    }
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}
