#!/usr/bin/env node
/**
 * play-tapes — plays each tape of `tapes/index.json` ON THE GAME (headless wasm `seedling_bot_ap_p4g`, the delivered
 * level set), ONE FRESH PAGE PER TAPE, and records the game's end, hits and ticks beside the model's (slice
 * rules-axe-arc-scout). The play loop is `seedling-hammer-small-walls-evidence/tools/legwitness.mjs`'s `--play`, verbatim
 * in its page steps. The tapes stage no equips, so the slot array is irrelevant (legwitness §3.2's trap does not apply).
 *
 * Run: SEEDLING_PORT=8000 node play-tapes.mjs [--only=<substring>] [--out=game-results.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const R = resolve(HERE, '../../../../..');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const TAPES = join(HERE, '..', arg('dir') ?? 'tapes');
const index = JSON.parse(readFileSync(join(TAPES, 'index.json'), 'utf8')).filter((r) => !arg('only') || r.tape.includes(arg('only')));

const { parseTape, gameVisibleTape } = await M('tapeFormat.js');
const { chromium } = await import('playwright');
const { HEADLESS_LOGIC_ONLY_ARGS } = await import(join(R, 'scripts/procgen/headlessChromium.js'));
const { assertLogicOnlyChannel } = await import(join(R, 'scripts/procgen/seedlingChannel.js'));
const { takeBoxLockOrExit } = await import(join(R, 'scripts/procgen/boxLock.js'));
const { planLevelSetChunks } = await M('levelSetValidator.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4g';
const HOST = `http://localhost:${process.env.SEEDLING_PORT || '8000'}`;
takeBoxLockOrExit({ name: 'rules-axe-arc-scout-witness', kind: 'browser' });
const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
const results = [];
try {
    for (const row of index) {
        const gtape = parseTape(readFileSync(join(TAPES, row.tape), 'utf8'));
        const page = await browser.newPage();
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await until(page, () => page.evaluate(() => !!window.__runtimeReady), 180000);
            await page.click('#btn-start');
            await until(page, () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000);
            await assertLogicOnlyChannel(page);
            const answers = [];
            for (const c of planLevelSetChunks(l25Sets(R).delivered).chunks) answers.push(await call(page, 'botLoadLevels', JSON.stringify(c)));
            if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
            const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(gtape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
            const samples = [];
            let lastT = -1, status, firstHitT = null, prevHits = 0;
            for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                status = JSON.parse(String(await call(page, 'botStatus')));
                if (status.error) throw new Error(status.error);
                if ((status.hits ?? 0) > prevHits && firstHitT === null) firstHitT = status.tick;
                prevHits = status.hits ?? prevHits;
                if (Number.isInteger(status.tick) && status.tick >= lastT + 5) { lastT = status.tick; samples.push([status.tick, status.level, status.x, status.y, status.hits]); }
                if (status.finished) break;
                await page.waitForTimeout(10);
            }
            const out = { ...row, game: { finished: !!status.finished, ticks: gtape.tick_count, end: { level: status.level, x: status.x, y: status.y },
                hits: status.hits ?? null, firstHitSeenAt: firstHitT, dead: status.dead ?? null } };
            console.log('ROW', JSON.stringify({ tape: row.tape, kind: row.kind, model: row.model.hits.length, game: out.game }));
            results.push({ ...out, samples });
        } catch (e) {
            console.log('ROW', JSON.stringify({ tape: row.tape, error: String(e.message).slice(0, 300) }));
            results.push({ ...row, error: String(e.message) });
        } finally { await page.close(); }
        writeFileSync(arg('out') ?? join(HERE, '..', 'game-results.json'), JSON.stringify(results, null, 1));
    }
} finally { await browser.close(); }
