#!/usr/bin/env node
/**
 * probe-seedling-arrow-lag — fidelity ARROWLAG: a tape played in the original game, with the player, every `Mobile`
 * (blocks, arrows, chasers) and every Button at each tick. It records only; `fidelityArrowLag.js` compares.
 *
 * Run (the dev server at the repo root, `SEEDLING_PORT`, default 8000; `SEEDLING_PAGE`, default the p4h build):
 *   node scripts/procgen/probe-seedling-arrow-lag.mjs --file=<tape.json> --out=<rows.json>
 * Several tapes: `--file=a.json,b.json --out=a.rows.json,b.rows.json`, a fresh browser page for each.
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);
if (isEntryPoint(import.meta.url)) await main();

async function playOnce(browser, url, tape) {
    const page = await browser.newPage();
    const ready = async (fn) => {
        for (let i = 0; i < 480 && !(await page.evaluate(fn)); i += 1) await page.waitForTimeout(250);
    };
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await ready(() => !!window.__runtimeReady);
    await page.click('#btn-start');
    await ready(() => !!(window.__swfBridge?.game?.botStatus));
    await assertLogicOnlyChannel(page);
    const bot = (n, a) => page.evaluate(([name, x]) => {
        const g = window.__swfBridge.game;
        return String(x === undefined ? g[name]() : g[name](x));
    }, [n, a]);
    for (const [n, a] of [['botLoadTape', JSON.stringify(tape)], ['botStart', undefined]]) {
        const said = await bot(n, a);
        if (said !== 'ok') throw new Error(`${n}: ${said}`);
    }
    const byTick = new Map();
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline) {
        const [m, a, s] = (await page.evaluate(() => {
            const g = window.__swfBridge.game;
            return [String(g.botMobiles()), String(g.botActivators()), String(g.botStatus())];
        })).map((x) => JSON.parse(x));
        // the FIRST poll at a tick (a room without a freeze: every poll at one tick reads the same state)
        if (!byTick.has(m.tick)) {
            const short = (r) => ({ cls: r.cls.split('::').pop(), x: r.x, y: r.y, vx: r.vx, vy: r.vy,
                ...(r.enemy ? { hits: r.enemy.hits } : {}) });
            byTick.set(m.tick, { t: m.tick, level: s.level, hits: s.hits, mobiles: m.mobiles.map(short),
                buttons: a.activators.filter((x) => /Button$/.test(x.cls)).map((x) => ({ x: x.x, y: x.y, active: x.active })) });
        }
        if (s.finished) {
            await page.close();
            return [...byTick.values()];
        }
    }
    throw new Error('the tape never finished inside the deadline');
}

async function main() {
    /**
     * @own-argv an absent flag answers null; lib's arg answers the string "undefined"
     */
    const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
    const files = arg('file')?.split(',') ?? [];
    const outs = arg('out')?.split(',') ?? [];
    if (files.length === 0 || files.length !== outs.length) {
        console.error('probe-seedling-arrow-lag: --file=<tape.json>[,…] and as many --out=<rows.json>[,…] are required');
        process.exit(2);
    }
    takeBoxLockOrExit({ name: 'probe-seedling-arrow-lag.mjs', kind: 'browser' });
    const { gameVisibleTape, parseTape } = await import(join(dirname(fileURLToPath(import.meta.url)), '..', '..',
        'frontend', 'modules', 'seedlingDemo', 'tapeFormat.js'));
    const page = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
    const url = `http://localhost:${process.env.SEEDLING_PORT || '8000'}/frontend/modules/flashPanel/wasm/${page}/game.html`;
    for (const [i, file] of files.entries()) {
        const tape = parseTape(readFileSync(file, 'utf8'));
        const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
        try {
            const rows = await playOnce(browser, url, gameVisibleTape(tape));
            writeFileSync(outs[i], `${JSON.stringify({ page, tape, rows })}\n`);
            console.log(`${file}: ${rows.length} tick(s) on ${page} -> ${outs[i]}`);
        } finally {
            await browser.close();
        }
    }
}
