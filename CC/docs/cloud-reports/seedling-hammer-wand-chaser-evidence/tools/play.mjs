import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = '/home/user/Archipelago-CC/';
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const { parseTape, gameVisibleTape } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SETS = l25Sets(R);
if (arg('play')) {
    const { createRequire } = await import('node:module'); const { chromium } = createRequire(R + 'package.json')('playwright');
    const { HEADLESS_LOGIC_ONLY_ARGS } = await import(join(R, 'scripts/procgen/headlessChromium.js'));
    const { assertLogicOnlyChannel } = await import(join(R, 'scripts/procgen/seedlingChannel.js'));
    const { takeBoxLockOrExit } = await import(join(R, 'scripts/procgen/boxLock.js'));
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const dir = arg('play');
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
    const HOST = `http://localhost:${process.env.SEEDLING_PORT || '8000'}`;
    const repeat = Number(arg('repeat') ?? 2);
    const goalLevel = Number(arg('goal') ?? 75);
    takeBoxLockOrExit({ name: 'hammer-wand-chaser-witness', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
    let proved = false;
    const jobs = [];
    const tapeNames = arg('tapes') === 'ALL' ? (await import('node:fs')).readdirSync(dir).filter((f) => f.endsWith('.tape.json')).map((f) => f.slice(0, -10)).filter((n) => !arg('skip-played') || !existsSync(join(dir, `${n}.game1.json`))) : arg('tapes').split(',');
    for (const name of tapeNames) for (let rep = 1; rep <= repeat; rep++) jobs.push([name, rep]);
    const par = Number(arg('par') ?? 1);
    const worker = async () => { for (let j; (j = jobs.shift());) await playOne(...j); };
    async function playOne(name, rep) {
        const file = join(dir, `${name}.tape.json`);
        if (!existsSync(file)) { console.log('ROW', JSON.stringify({ tape: name, skipped: 'no tape' })); return; }
        const tape = parseTape(readFileSync(file, 'utf8'));
        {
            const page = await browser.newPage();
            try {
                await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
                await until(page, () => page.evaluate(() => !!window.__runtimeReady), 180000);
                await page.click('#btn-start');
                await until(page, () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000);
                if (!proved) { proved = true; await assertLogicOnlyChannel(page); }
                const answers = [];
                for (const c of planLevelSetChunks(SETS.delivered).chunks) answers.push(await call(page, 'botLoadLevels', JSON.stringify(c)));
                if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
                const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(tape)));
                if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
                if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
                const samples = []; const contacts = [];
                let lastT = -1; let status; let maxHits = 0; let slotsSeen = null; let lrKilledAt = null;
                for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                    status = JSON.parse(await call(page, 'botStatus'));
                    if (status.error) throw new Error(status.error);
                    if (!slotsSeen && status.inventory_slots?.length) slotsSeen = status.inventory_slots;
                    maxHits = Math.max(maxHits, status.hits ?? 0);
                    if ((status.hits_timer > 0 || status.drown_timer > 0) && contacts.at(-1)?.t !== status.tick) contacts.push({ t: status.tick, level: status.level, x: Math.round(status.x), y: Math.round(status.y), hits_timer: status.hits_timer, drown_timer: status.drown_timer, hits: status.hits });
                    if (Number.isInteger(status.tick) && status.tick !== lastT) {
                        lastT = status.tick;
                        const mob = JSON.parse(await call(page, 'botMobiles'));
                        const bodies = (mob.mobiles ?? []).filter((r) => /LavaRunner|Bulb|WandShot|Explosion/.test(r.cls));
                        samples.push({ t: status.tick, level: status.level, x: +status.x.toFixed(2), y: +status.y.toFixed(2), hits: status.hits, ht: status.hits_timer,
                            bodies: bodies.map((r) => ({ c: r.cls.split('::').pop(), x: +r.x.toFixed(1), y: +r.y.toFixed(1), ...Object.fromEntries(Object.entries(r).filter(([k]) => !['cls', 'x', 'y'].includes(k))) })) });
                    }
                    if (status.finished) break;
                    await page.waitForTimeout(5);
                }
                const drained = JSON.parse(await call(page, 'botDrain'));
                const ticks = drained?.ticks ?? [];
                const end = ticks.at(-1) ? { level: ticks.at(-1).level, x: ticks.at(-1).x, y: ticks.at(-1).y } : null;
                const lrSeen = samples.filter((s) => s.bodies.some((b) => b.c === 'LavaRunner'));
                const row = { tape: name, rep, page: PAGE, finished: !!status.finished, obs: ticks.length, tick_count: tape.tick_count, end,
                    hits: status.hits ?? null, maxHits, contactTicks: contacts.length, firstContact: contacts[0] ?? null, deaths: status.deaths ?? null,
                    slots: slotsSeen, samples: samples.length, lrLast: lrSeen.at(-1) ? { t: lrSeen.at(-1).t, lr: lrSeen.at(-1).bodies.filter((b) => b.c === 'LavaRunner') } : 'never seen',
                    verdict: status.finished && end?.level === goalLevel && contacts.length === 0 && maxHits === 0 ? 'GAME YES' : 'GAME NO' };
                console.log('ROW', JSON.stringify({ ...row, lrLast: undefined, lrFinal: lrSeen.at(-1)?.bodies.filter((b) => b.c === 'LavaRunner' && b.on_screen).map((b) => ({ x: b.x, y: b.y, hits: b.enemy?.hits, destroy: b.destroy, anim: b.anim })) }));
                writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row, contacts, samples, ticks: ticks.map((o) => [o.level, +o.x.toFixed(2), +o.y.toFixed(2)]) }));
            } catch (e) {
                console.log('ROW', JSON.stringify({ tape: name, rep, error: String(e.message).split('\n')[0] }));
            } finally { await page.close(); }
        }
    }
    await Promise.all(Array.from({ length: par }, worker));
    await browser.close();
}
