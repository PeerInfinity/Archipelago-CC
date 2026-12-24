#!/usr/bin/env node
/**
 * probe-seedling-totem-restart — ⛓ SEEDLING FIDELITY TOTEMRESTART: WHERE A DEATH IN THE TOTEM BOSS'S ROOM RESTARTS THE
 * PLAYER, ON THE GAME, TICK BY TICK.
 *
 * Plays each shape of `frontend/modules/seedlingDemo/fidelityTotemRestart.js` twice, each run on a FRESH page of the p4h
 * build (headless, logic-only), on the level set the shape names, delivered through `botLoadLevels`. The player is the
 * game's drained stream, one row per tick; the damage and the restart point (`Game.playerPosition`, `checkpoint`) are
 * `botStatus()`'s, read once per animation frame: the first reading of each tick, and `within`, every later change of the
 * restart point under the same tick (the Wand's rock span freezes the count while the boss wakes).
 *
 * Run (a dev server at the repo root, and the wasm submodule at its pinned commit):
 *   python3 scripts/serve-nocache.py 8140
 *   node scripts/procgen/probe-seedling-totem-restart.mjs --host=http://localhost:8140 --wait-for-box=3600 --record
 *
 *   --host=<url>    the dev server (default http://localhost:8000)
 *   --only=<name>[,…]   the shapes to play (default: all)
 *   --out=<dir>     write each recording there (default: print only)
 *   --record        write `fixtures/totemrestart-witness/<name>.json`, only when the two runs are identical and whole
 *
 * Exit 1 when two runs of a shape differ, or a run is incomplete. What the model makes of it is the test's question.
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
const RUNS = 2;

/** ⛔ NOTHING RUNS ON IMPORT; the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const OUT = flag('record') ? join(MODULE, 'fixtures', 'totemrestart-witness') : arg('out', '');
    const M = (p) => import(join(MODULE, p));
    const { gameVisibleTape } = await M('tapeFormat.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { TOTEM_RESTART_PAGE: PAGE, TOTEM_RESTART_SHAPES, totemRestartRooms, totemRestartTape } = await M('fidelityTotemRestart.js');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const names = arg('only', Object.keys(TOTEM_RESTART_SHAPES).join(',')).split(',');
    const shapes = names.map((name) => ({ name, tape: totemRestartTape(name), set: totemRestartRooms(name, REPO).set }));
    if (OUT) mkdirSync(OUT, { recursive: true });

    takeBoxLockOrExit({ name: 'probe-seedling-totem-restart.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async ({ tape, set }) => {
        const page = await browser.newPage();
        const errors = [];
        // The logic-only channel loses the GPU device on purpose; that one rejection is the page saying so.
        page.on('pageerror', (e) => { if (!/external Instance reference no longer exists/.test(e.message)) errors.push(e.message); });
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => !!window.__runtimeReady, null, T);
            await page.click('#btn-start');
            await page.waitForFunction(() => !!window.__swfBridge?.game?.botStatus, null, T);
            await assertLogicOnlyChannel(page);
            const call = (n, a) => page.evaluate(([name, x]) => String(x === null ? window.__swfBridge.game[name]()
                : window.__swfBridge.game[name](x)), [n, a ?? null]);
            let answer = 'ok';
            for (const c of planLevelSetChunks(set).chunks) answer = await call('botLoadLevels', JSON.stringify(c));
            if (answer !== 'ok') throw new Error(`botLoadLevels: ${answer}`);
            const mounted = JSON.parse(await call('botLevelSet')).active;
            const loaded = await call('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            // One reading per animation frame, inside the page: at most one tick per frame. A gap is reported, never filled.
            await page.evaluate(() => {
                const g = window.__swfBridge.game;
                const rows = window.__trRows = [];
                const within = window.__trWithin = [];
                let pair = '';
                const read = () => {
                    const s = JSON.parse(g.botStatus());
                    const at = [s.checkpoint?.x ?? null, s.checkpoint?.y ?? null];
                    if (Number.isInteger(s.tick) && rows.at(-1)?.[0] !== s.tick) rows.push([s.tick, s.hits, ...at]);
                    else if (!s.finished && s.checkpoint && at.join() !== pair) within.push([s.tick, ...at]);
                    if (s.checkpoint) pair = at.join();
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            });
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => { const s = JSON.parse(window.__swfBridge.game.botStatus()); return s.finished === true || !!s.error; },
                null, { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const samples = (await page.evaluate(() => window.__trRows)).filter(([t]) => t > 0 && t <= tape.tick_count);
            const within = (await page.evaluate(() => window.__trWithin)).filter(([t]) => t > 0);
            if (status.error || errors.length) throw new Error(`game: ${status.error || errors[0]}`);
            return { mounted, stream: drained.ticks.map((o) => [o.t, o.level, o.x, o.y]), samples, within };
        } finally {
            await page.close();
        }
    };
    let failed = 0;
    try {
        for (const s of shapes) {
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(s));
            const [a, b] = runs;
            // a frame of the page can hold two ticks: a tick one run did not read is taken from the other, never filled
            const byT = new Map(a.samples.map((r) => [r[0], JSON.stringify(r)]));
            const bad = b.samples.filter((r) => byT.has(r[0]) && byT.get(r[0]) !== JSON.stringify(r)).map(([t]) => t);
            const same = JSON.stringify(a.stream) === JSON.stringify(b.stream) && JSON.stringify(a.within) === JSON.stringify(b.within)
                && bad.length === 0;
            const samples = [...new Map(runs.flatMap((r) => r.samples).map((r) => [r[0], r])).values()].sort((p, q) => p[0] - q[0]);
            const whole = runs.every((r) => r.mounted === s.set.set_id && r.stream.length >= s.tape.tick_count) && samples.length === s.tape.tick_count;
            if (!same || !whole) failed += 1;
            console.log(`${s.name}: ${a.stream.length} positions, ${samples.length} samples of ${s.tape.tick_count} ticks, within a tick ${JSON.stringify(a.within)}; `
                + `${same ? 'the runs agree' : `⛔ THE RUNS DIFFER (samples ${bad.slice(0, 3).join(' ')})`}${whole ? '' : ' ⛔ INCOMPLETE'}`);
            if (OUT && (!flag('record') || (same && whole))) {
                writeFileSync(join(OUT, `${s.name}.json`), `${JSON.stringify({ shape: s.name, page: PAGE, set_id: a.mounted,
                    recordedBy: 'scripts/procgen/probe-seedling-totem-restart.mjs --record', runs: RUNS, runsAgree: same,
                    tape: s.tape, stream: a.stream, samples, within: a.within })}\n`);
            }
        }
    } finally {
        await browser.close();
    }
    process.exit(failed ? 1 : 0);
}
