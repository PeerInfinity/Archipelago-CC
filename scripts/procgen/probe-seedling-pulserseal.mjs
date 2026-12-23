#!/usr/bin/env node
/**
 * probe-seedling-pulserseal — ⛓ SEEDLING FIDELITY PULSERSEAL: A PULSER THROUGH A SEAL PIECE'S DEAD FRAMES, ON THE GAME,
 * AGAINST THE MODEL WITH `pulserDeadFrameUpdate` OFF AND ON.
 *
 * Each shape of `fidelityPulserSeal.js` (the staged room and its control) is played twice, each run on a FRESH page of
 * the game (headless, logic-only). The room is level data through `botLoadLevels`, under its own `set_id`; no game edit.
 * The model replays the same tape on the same level set (`l25Sets().vanilla`, the one mounted), and the player's drained
 * stream is compared at every tick. `botStatus` is sampled beside it for `dead_frames` and the hit count.
 *
 * Run (a dev server at the repo root, and the wasm submodule at its pinned commit):
 *   python3 scripts/serve-nocache.py 8123
 *   node scripts/procgen/probe-seedling-pulserseal.mjs --host=http://localhost:8123 --wait-for-box=1800 [--out=<file.json>]
 *   SEEDLING_PAGE=<build> node scripts/procgen/probe-seedling-pulserseal.mjs …     another staged build
 *
 *   --host=<url>   the dev server (default http://localhost:8000)
 *   --out=<file>   write the recording there (default: print only)
 *
 * The recording holds the first run of each shape and whether the second was identical.
 * Exit 1 when two runs of a shape differ, or a run is incomplete. Which arm the game agrees with is printed, not judged.
 */
import { chromium } from 'playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg } from './reference/lib.mjs';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
const RUNS = 2;

/** ⛔ NOTHING RUNS ON IMPORT; the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const OUT = arg('out', '');
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4g';
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const M = (p) => import(join(MODULE, p));
    const { gameVisibleTape } = await M('tapeFormat.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { withContactFidelity } = await M('contactFidelity.js');
    const { l25Sets } = await M('fidelityL25ApItem.js');
    const { DF_LEVEL } = await M('fidelityDeadFrame.js');
    const { df2ShapeTape, df2StagedRecord } = await M('fidelityDeadFrame2.js');
    const { PULSER_SEAL_SHAPES, comparePulserSeal, knockTicks, replayPulserSeal } = await M('fidelityPulserSeal.js');
    const sets = l25Sets(REPO);
    const stagedSet = (s) => ({ ...sets.vanilla, set_id: `${sets.vanilla.set_id}-pulserseal-${s.name}`,
        rooms: sets.vanilla.rooms.map((r) => (r.id !== DF_LEVEL ? r : { ...r,
            source: { record: { ...df2StagedRecord({ level: DF_LEVEL, ...r.source.record }, s), level: undefined } } })) });

    takeBoxLockOrExit({ name: 'probe-seedling-pulserseal.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => {
        const g = window.__swfBridge && window.__swfBridge.game;
        if (!g || typeof g[name] !== 'function') return null;
        return String(x === undefined ? g[name]() : g[name](x));
    }, [n, a]);
    const waitFor = async (page, what, fn, ms, every) => {
        for (const t0 = Date.now(); ;) {
            const v = await fn();
            if (v) return v;
            if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
            if (every) await page.waitForTimeout(every);
        }
    };
    const play = async (set, tape) => {
        const page = await browser.newPage();
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await waitFor(page, 'the runtime', () => page.evaluate(() => !!window.__runtimeReady), 180000, 200);
            await page.click('#btn-start');
            await waitFor(page, 'the bot', () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000, 200);
            await assertLogicOnlyChannel(page);
            const answers = [];
            for (const c of planLevelSetChunks(set).chunks) answers.push(await call(page, 'botLoadLevels', JSON.stringify(c)));
            if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
            const mounted = JSON.parse(await call(page, 'botLevelSet'))?.active ?? null;
            const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
            // `[tick, dead_frames, hits]`, the last reading of each (tick, hits) the sampling sees.
            const status = [];
            const end = await waitFor(page, 'the tape to finish', async () => {
                const s = JSON.parse(await call(page, 'botStatus'));
                if (s.error) throw new Error(`botStatus: ${s.error}`);
                const last = status.at(-1);
                const row = [s.tick, s.dead_frames, s.hits];
                if (last && (last[1] !== row[1] || last[2] !== row[2]) && last[0] === row[0] && last[2] === row[2]) status[status.length - 1] = row;
                else if (!last || last[1] !== row[1] || last[2] !== row[2]) status.push(row);
                return s.finished ? s : null;
            }, 120000, 0);
            const stream = (JSON.parse(await call(page, 'botDrain'))?.ticks ?? []).map((o) => ({ level: o.level, x: o.x, y: o.y }));
            return { mounted, tick: end.tick, hits: end.hits, dead: end.dead_frames, status, stream };
        } finally {
            await page.close();
        }
    };
    let failed = 0;
    const shapes = [];
    try {
        for (const s of PULSER_SEAL_SHAPES) {
            const set = stagedSet(s);
            const tape = df2ShapeTape(REPO, s);
            const model = Object.fromEntries([['OFF', false], ['ON', true]].map(([k, on]) =>
                [k, withContactFidelity({ pulserDeadFrameUpdate: on }, () => replayPulserSeal(REPO, s, sets.vanillaSource))]));
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(set, tape));
            const [a, ...rest] = runs;
            const same = rest.every((r) => JSON.stringify(r.stream) === JSON.stringify(a.stream) && r.dead === a.dead && r.hits === a.hits);
            const whole = runs.every((r) => r.mounted === set.set_id && r.stream.length >= tape.tick_count);
            if (!same || !whole) failed += 1;
            console.log(`${s.name}: mounted ${a.mounted}, ${a.stream.length} ticks of ${tape.tick_count}, dead ${a.dead}, hits ${a.hits}; `
                + `${same ? 'the runs agree' : '⛔ THE RUNS DIFFER'}${whole ? '' : ' ⛔ INCOMPLETE'}`);
            console.log(`  knockbacks: game ${knockTicks(a.stream).join(' ')}`);
            for (const [k, m] of Object.entries(model)) {
                const c = comparePulserSeal(a.stream, m.rows);
                console.log(`  model ${k}: ${c.compared} ticks compared, ${c.bad.length} differ (first ${c.bad[0] ?? 'none'}), worst ${c.worstPx} px; `
                    + `knockbacks ${knockTicks(m.rows).join(' ')}${m.error ? `; ⛔ ${m.error.message}` : ''}`);
            }
            shapes.push({ shape: s.name, set: a.mounted, tape, runs: runs.length, runsAgree: same, whole: a });
        }
    } finally {
        await browser.close();
    }
    if (OUT) writeFileSync(OUT, `${JSON.stringify({ recordedBy: 'scripts/procgen/probe-seedling-pulserseal.mjs', build: PAGE, shapes })}\n`);
    process.exit(failed ? 1 : 0);
}
