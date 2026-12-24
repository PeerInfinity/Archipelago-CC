#!/usr/bin/env node
/**
 * probe-seedling-ceilingfall — ⛓ SEEDLING FIDELITY CEILINGFALL: WHEN THE GAME STEERS AGAIN AFTER A HIT DURING A FALL FROM
 * THE CEILING.
 *
 * `Player.update`'s fall arm runs no `hitUpdate()` (`Player.as:499-583`), so `hitsTimer` should stand still until the
 * first tick on the ground. The shapes are `fidelityCeilingFall.CEILING_FALL_SHAPES`; each run is a FRESH page (headless
 * logic-only) on the delivered set (`vanillaRecordSet`), and the player's position is the game's own drained stream.
 *
 * Run (a dev server at the repo root):
 *   node scripts/procgen/probe-seedling-ceilingfall.mjs [--host=http://localhost:8000] [--page=seedling_bot_ap_p4h]
 *        [--only=<name>[,…]] [--runs=2] [--record]
 *   --record   write `fixtures/ceilingfall-witness/<name>.json`, only when every run of the shape is identical.
 * Prints `PASS:`/`FAIL:` rows and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. Takes the box lock (kind `browser`).
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';

argvHelp(import.meta.url);

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
const WITNESS_DIR = join(MODULE, 'fixtures', 'ceilingfall-witness');

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door); the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const M = (p) => import(join(MODULE, p));
    const { CEILING_FALL_SHAPES, ceilingFallTape } = await M('fidelityCeilingFall.js');
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE = arg('page', 'seedling_bot_ap_p4h');
    const RUNS = Number(arg('runs', '2'));
    const only = arg('only', Object.keys(CEILING_FALL_SHAPES).join(',')).split(',');
    const record = flag('record');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const { gameVisibleTape } = await M('tapeFormat.js');
    const { compactTicks, deliveredMap, sourceOf } = await M('fidelityLevelTiles.js');
    const { runTape } = await M('tapeRunner.js');
    const { vanillaRecordSet } = await M('levelSetExporter.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
    const map = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
    const { set } = vanillaRecordSet(readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json'), map);
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };

    takeBoxLockOrExit({ name: 'probe-seedling-ceilingfall.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (tape) => {
        const page = await browser.newPage();
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => !!window.__runtimeReady, null, T);
            await page.click('#btn-start');
            await page.waitForFunction(() => !!window.__swfBridge?.game?.botStatus, null, T);
            await assertLogicOnlyChannel(page);
            const call = (n, a) => page.evaluate(([name, x]) => String(x === null ? window.__swfBridge.game[name]()
                : window.__swfBridge.game[name](x)), [n, a ?? null]);
            let answer;
            for (const c of planLevelSetChunks(set).chunks) answer = await call('botLoadLevels', JSON.stringify(c));
            if (answer !== 'ok') throw new Error(`botLoadLevels: ${answer}`);
            const mounted = JSON.parse(await call('botLevelSet')).active;
            const loaded = await call('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => JSON.parse(window.__swfBridge.game.botStatus()).finished === true, null,
                { timeout: 300000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            if (status.error) throw new Error(`game: ${status.error}`);
            return { mounted, hits: status.hits, ticks: compactTicks(JSON.parse(await call('botDrain')).ticks) };
        } finally {
            await page.close();
        }
    };
    try {
        for (const name of only) {
            const tape = ceilingFallTape(name);
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(tape));
            check(`${name}: every run ran the tape on the delivered set`, runs.every((r) => r.mounted === set.set_id
                && r.ticks.length === tape.tick_count + 1), `${runs[0].mounted}, ${runs[0].ticks.length} rows`);
            const same = runs.every((r) => JSON.stringify(r) === JSON.stringify(runs[0]));
            check(`${name}: ${RUNS} run(s) agree`, same);
            const model = compactTicks(runTape(tape, { levelSource: sourceOf(deliveredMap(map)) }).ticks);
            const at = runs[0].ticks.findIndex((o, i) => JSON.stringify(o) !== JSON.stringify(model[i]));
            check(`${name}: the model replays the game's stream`, at < 0,
                at < 0 ? '' : `first at t${at}: game ${JSON.stringify(runs[0].ticks[at])}, model ${JSON.stringify(model[at])}`);
            if (record && same) {
                mkdirSync(WITNESS_DIR, { recursive: true });
                writeFileSync(join(WITNESS_DIR, `${name}.json`), `${JSON.stringify({ name, build: PAGE, set_id: set.set_id,
                    runs: RUNS, recordedBy: 'scripts/procgen/probe-seedling-ceilingfall.mjs --record',
                    tape: { boot: tape.boot, inputs: tape.inputs }, hits: runs[0].hits, ticks: runs[0].ticks })}\n`);
                console.log(`recorded fixtures/ceilingfall-witness/${name}.json`);
            }
        }
    } catch (e) {
        check('the wasm runs', false, String(e.message).split('\n')[0]);
    } finally {
        await browser.close();
    }
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}
