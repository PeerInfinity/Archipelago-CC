#!/usr/bin/env node
// seedling-hammer-axe-l75 (copied from seedling-hammer-bulb-shove's play.mjs; changed: the verdict's level is GOAL_LEVEL, default 71,
// and the body filter adds SpinningAxe): play solver-emitted tapes on the GAME (the wasm page), the rules-arc knockback witness's own
// `--play` loop (Archipelago-CC-history@021abdb, rules-bulb-knockback-witness-evidence/tools/kb.mjs), copied unchanged
// but for the tape input: `--play=<dir> --tapes=<name,…>` reads `<dir>/<name>.tape.json`. Takes the box lock; needs a dev
// server on 8000. A row is GAME YES when the page finished in L75 with 0 hits and 0 contact ticks.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = '/home/user/Archipelago-CC/';
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const { parseTape, gameVisibleTape } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SETS = l25Sets(R);
const GOAL_LEVEL = Number(process.env.GOAL_LEVEL ?? 71);
if (arg('play')) {
    const { chromium } = await import('/home/user/Archipelago-CC/node_modules/playwright/index.mjs');
    const { HEADLESS_LOGIC_ONLY_ARGS } = await import(join(R, 'scripts/procgen/headlessChromium.js'));
    const { assertLogicOnlyChannel } = await import(join(R, 'scripts/procgen/seedlingChannel.js'));
    const { takeBoxLockOrExit } = await import(join(R, 'scripts/procgen/boxLock.js'));
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const dir = arg('play');
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
    const HOST = `http://localhost:${process.env.SEEDLING_PORT || '8000'}`;
    const repeat = Number(arg('repeat') ?? 2);
    takeBoxLockOrExit({ name: 'seedling-hammer-detour-cost witness', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
    let proved = false;
    for (const name of arg('tapes').split(',')) {
        const file = join(dir, `${name}.tape.json`);
        if (!existsSync(file)) { console.log('ROW', JSON.stringify({ tape: name, skipped: 'no tape' })); continue; }
        const tape = parseTape(readFileSync(file, 'utf8'));
        for (let rep = 1; rep <= repeat; rep++) {
            const page = await browser.newPage();
            try {
                await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
                await until(page, () => page.evaluate(() => !!window.__runtimeReady), 180000);
                await page.click('#btn-start');
                await until(page, () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000);
                if (!proved) { await assertLogicOnlyChannel(page); proved = true; }
                const answers = [];
                for (const c of planLevelSetChunks(SETS.delivered).chunks) answers.push(await call(page, 'botLoadLevels', JSON.stringify(c)));
                if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
                const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(tape)));
                if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
                if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
                const samples = []; const contacts = [];
                let lastT = -1; let status; let maxHits = 0; let slotsSeen = null;
                for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                    status = JSON.parse(await call(page, 'botStatus'));
                    if (status.error) throw new Error(status.error);
                    if (!slotsSeen && status.inventory_slots) slotsSeen = status.inventory_slots;
                    maxHits = Math.max(maxHits, status.hits ?? 0);
                    if ((status.hits_timer > 0 || status.drown_timer > 0) && contacts.at(-1)?.t !== status.tick) contacts.push({ t: status.tick, level: status.level, x: Math.round(status.x), y: Math.round(status.y), hits_timer: status.hits_timer, drown_timer: status.drown_timer, hits: status.hits });
                    if (Number.isInteger(status.tick) && status.tick >= lastT + 2) {
                        lastT = status.tick;
                        const mob = JSON.parse(await call(page, 'botMobiles'));
                        const bodies = (mob.mobiles ?? []).filter((r) => /Flyer|SpinningAxe|BeamTower|Beam/.test(r.cls)).map((r) => `${r.cls.split('::').pop()}(${r.x.toFixed(1)},${r.y.toFixed(1)})${r.destroy ? 'X' : ''}`);
                        samples.push({ t: status.tick, level: status.level, x: +status.x.toFixed(2), y: +status.y.toFixed(2), hits: status.hits, bodies: bodies.join(' ') });
                    }
                    if (status.finished) break;
                    await page.waitForTimeout(15);
                }
                const drained = JSON.parse(await call(page, 'botDrain'));
                const ticks = drained?.ticks ?? [];
                const bulbSeen = samples.filter((s) => /Bulb/.test(s.bodies));
                const end = ticks.at(-1) ? { level: ticks.at(-1).level, x: ticks.at(-1).x, y: ticks.at(-1).y } : null;
                const row = { tape: name, rep, page: PAGE, finished: !!status.finished, obs: ticks.length, tick_count: tape.tick_count, end,
                    hits: status.hits ?? null, maxHits, contactTicks: contacts.length, firstContact: contacts[0] ?? null, deaths: status.deaths ?? null,
                    slots: slotsSeen, bulbLast: bulbSeen.at(-1) ? `t${bulbSeen.at(-1).t} ${bulbSeen.at(-1).bodies.match(/Bulb\([^)]*\)X?/)?.[0]}` : 'never seen',
                    verdict: status.finished && end?.level === GOAL_LEVEL && contacts.length === 0 && maxHits === 0 ? 'GAME YES' : 'GAME NO' };
                console.log('ROW', JSON.stringify(row));
                writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row, contacts, samples, ticks: ticks.map((o) => [o.level, +o.x.toFixed(2), +o.y.toFixed(2)]) }));
            } catch (e) {
                console.log('ROW', JSON.stringify({ tape: name, rep, error: String(e.message).split('\n')[0] }));
            } finally { await page.close(); }
        }
    }
    await browser.close();
}
