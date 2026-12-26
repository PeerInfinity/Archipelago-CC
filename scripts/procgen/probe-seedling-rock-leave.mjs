#!/usr/bin/env node
/**
 * probe-seedling-rock-leave — ⛓ SEEDLING FIDELITY ROCKLEAVE: A ROOM LEFT DURING A BREAKABLE ROCK'S BREAK ANIMATION,
 * ON THE GAME, TICK BY TICK (`--topic=burn`: OR WHILE A `BurnableTree` BURNS, `fidelityBurnLeave.js`).
 *
 * `BreakableRock.hit` only starts the "break" animation; `endAnim` writes `Game.setPersistence(tag, false)` and removes
 * the rock (`Puzzlements/BreakableRock.as`). A crossing before `endAnim`'s update should leave no write, so the rock is
 * whole on re-entry. `Teleporter.update` runs BEFORE the rock's (a later `add` updates first) and `new Game(to, …)`
 * sets `Main.level` in its constructor, so a crossing ON `endAnim`'s update should write the DESTINATION's slot.
 *
 * The shapes are `fidelityRockLeave.ROCKLEAVE_TAPES` (shipped rooms: L16 ↔ L17, L92 → L87, a death in L40). Every run is a FRESH page
 * (headless logic-only). The player is the game's own drained stream, one row per tick; the cleared flags are
 * `botStatus().persistence_cleared`, read once per animation frame and kept when they change.
 *
 * Run (a dev server at the repo root):
 *   node scripts/procgen/probe-seedling-rock-leave.mjs [--host=http://localhost:8000] [--page=seedling_bot_ap_p4h]
 *        [--topic=rock|burn] [--only=<name>[,…]] [--runs=2] [--record]
 *   --record   write `fixtures/<rockleave|burnleave>-witness/<name>.json`, only when every run of the shape is identical.
 * Compares each shape with the model, the topic's key ON, and prints `ROW {json}`. The game's runs agreeing
 * is a check; the model's difference is one too. Prints `PASS:`/`FAIL:` rows and `ALL CHECKS PASSED` / `N CHECK(S)
 * FAILED`. Takes the box lock (kind `browser`).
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

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door); the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE = arg('page', 'seedling_bot_ap_p4h');
    const RUNS = Number(arg('runs', '2'));
    const TOPIC = arg('topic', 'rock');
    if (!['rock', 'burn'].includes(TOPIC)) throw new Error(`--topic=${TOPIC}: rock or burn`);
    const rockLeave = await import(join(MODULE, 'fidelityRockLeave.js'));
    const burnLeave = await import(join(MODULE, 'fidelityBurnLeave.js'));
    const { checksOf, deliveredRooms, firstStreamDiff } = rockLeave;
    const { TAPES, WITNESS_DIR, tapeOf, modelOf, roomsOf, keys } = TOPIC === 'burn'
        ? { TAPES: burnLeave.BURNLEAVE_TAPES, WITNESS_DIR: burnLeave.BURNLEAVE_WITNESS_DIR, tapeOf: burnLeave.burnLeaveTape,
            modelOf: burnLeave.burnLeaveModel, roomsOf: burnLeave.burnLeaveRooms, keys: { treeLeftMidBurn: true } }
        : { TAPES: rockLeave.ROCKLEAVE_TAPES, WITNESS_DIR: rockLeave.ROCKLEAVE_WITNESS_DIR, tapeOf: rockLeave.rockLeaveTape,
            modelOf: rockLeave.rockLeaveModel, roomsOf: (spec) => (spec.delivered ? deliveredRooms() : null), keys: { rockLeftMidBreak: true } };
    const { gameVisibleTape, parseTape } = await import(join(MODULE, 'tapeFormat.js'));
    const APP = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/games/seedling.json'), 'utf8'));
    const { planLevelSetChunks } = await import(join(MODULE, 'levelSetValidator.js'));
    const { withContactFidelity } = await import(join(MODULE, 'contactFidelity.js'));
    const only = arg('only', Object.keys(TAPES).join(',')).split(',');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };

    takeBoxLockOrExit({ name: 'probe-seedling-rock-leave.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (tapeJson, rooms, delivered) => {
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
            if (rooms) {
                const configured = await call('configure', JSON.stringify({ classes: APP.classes,
                    state_properties: APP.state_properties, path_reads: APP.path_reads }));
                if (configured !== 'ok') throw new Error(`configure: ${configured}`);
                const answers = [];
                for (const c of planLevelSetChunks(rooms.set).chunks) answers.push(await call('botLoadLevels', JSON.stringify(c)));
                if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
            }
            const loaded = await call('botLoadTape', JSON.stringify(gameVisibleTape(parseTape(JSON.stringify(tapeJson)))));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            await page.evaluate((wantReports) => {
                const g = window.__swfBridge.game;
                const rows = window.__rlRows = [];
                const reports = window.__rlReports = [];
                const pending = () => (wantReports ? JSON.parse(g.readState()).pendingCheck : '');
                let seen = null;
                const read = () => {
                    const s = JSON.parse(g.botStatus());
                    if (Number.isInteger(s.tick) && rows.at(-1)?.[0] !== s.tick) rows.push([s.tick, s.persistence_cleared ?? []]);
                    const now = pending();
                    if (seen !== null && now !== seen) reports.push([s.tick, s.level ?? null, now]);
                    seen = now;
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            }, delivered);
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => JSON.parse(window.__swfBridge.game.botStatus()).finished === true, null,
                { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const [rows, reports] = await page.evaluate(() => [window.__rlRows, window.__rlReports]);
            if (status.error || errors.length) throw new Error(`game: ${status.error || errors[0]}`);
            const spell = (c) => (typeof c === 'string' ? c : `${c.level}:${c.tag}`);
            const flags = [];
            for (const [i, [t, cleared]] of rows.entries()) {
                const now = cleared.map(spell).sort();
                // `exact`: the tick before was read too, so the flag appeared on this observation and not in a gap
                if (JSON.stringify(now) !== JSON.stringify(flags.at(-1)?.cleared)) {
                    flags.push({ t, exact: i > 0 && rows[i - 1][0] === t - 1, cleared: now });
                }
            }
            return { reports, stream: drained.ticks.map((o) => [o.t, o.level, o.x, o.y]), flags,
                cleared: (status.persistence_cleared ?? []).map(spell).sort() };
        } finally {
            await page.close();
        }
    };
    try {
        for (const name of only) {
            const tape = tapeOf(name);
            const { rock } = TAPES[name];
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(tape, roomsOf(TAPES[name]), TAPES[name].delivered === true));
            const model = withContactFidelity(keys, () => modelOf(tape, TAPES[name]));
            const g = runs[0];
            const crossing = g.stream.find((o) => o[1] !== tape.boot.level)?.[0] ?? null;
            console.log(`ROW ${JSON.stringify({ name, page: PAGE, observations: g.stream.length, of: tape.tick_count,
                rock, crossing, flags: g.flags, cleared: g.cleared, end: g.stream.at(-1),
                model: { transitions: model.transitions, rocks: model.rocks, burns: model.burns, cleared: model.cleared, end: model.stream.at(-1) } })}`);
            const same = runs.every((r) => JSON.stringify([r.stream, r.cleared]) === JSON.stringify([g.stream, g.cleared]));
            check(`${name}: ${RUNS} run(s) agree on every position and on the flags`, same);
            const diff = firstStreamDiff(g.stream, model.stream);
            if (TAPES[name].known) console.log(`KNOWN: ${name}: ${TAPES[name].known} — ${JSON.stringify(diff)}`);
            else check(`${name}: the model walks the game's stream`, diff === null, diff ? JSON.stringify(diff) : '');
            check(`${name}: the model's flags are the game's`, JSON.stringify(model.cleared) === JSON.stringify(g.cleared),
                `game ${g.cleared.join(' ') || '-'}, model ${model.cleared.join(' ') || '-'}`);
            const checks = TAPES[name].delivered ? checksOf(g.reports, g.flags) : null;
            if (checks) console.log(`CHECKS ${JSON.stringify({ name, reports: runs.map((r) => r.reports), checks })}`);
            if (flag('record') && same) {
                mkdirSync(WITNESS_DIR, { recursive: true });
                writeFileSync(join(WITNESS_DIR, `${name}.json`), `${JSON.stringify({ name, page: PAGE, runs: RUNS,
                    recordedBy: `scripts/procgen/probe-seedling-rock-leave.mjs${TOPIC === 'burn' ? ' --topic=burn' : ''} --record`, rock,
                    ...(TAPES[name].fixture ? { tapeFrom: TAPES[name].fixture } : { tape }),
                    crossing, ...(checks ? { delivered: true, reports: g.reports } : {}), flags: g.flags, cleared: g.cleared, rows: '[t, level, x, y]', stream: g.stream })}\n`);
                console.log(`recorded ${name}.json`);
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
