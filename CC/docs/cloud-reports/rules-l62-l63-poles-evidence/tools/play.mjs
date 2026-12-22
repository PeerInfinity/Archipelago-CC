#!/usr/bin/env node
// Play the tapes on the REAL game (the wasm build), each on a FRESH page, several pages of ONE browser at a time.
//   node play.mjs [--only=a,b] [--repeat=2] [--jobs=4] [--out=<jsonl>] [--pixels --shots=<dir>]
// What is read, all from the game: `persistence_cleared` (the saved flags), `botMobiles`' DarkTraps (present / dying),
// the level, the player, hits, the items and slots. `--pixels` renders, and takes a picture at each mark of a tape.
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { POLES, SETTLE } from './cases.mjs';
const HERE = new URL('./', import.meta.url).pathname;
const R = new URL('../../../../../', import.meta.url).pathname;
const { parseTape, gameVisibleTape } = await import(`${R}frontend/modules/seedlingDemo/tapeFormat.js`);
const { HEADLESS_LOGIC_ONLY_ARGS, HEADLESS_WEBGPU_ARGS } = await import(`${R}scripts/procgen/headlessChromium.js`);
const { assertLogicOnlyChannel } = await import(`${R}scripts/procgen/seedlingChannel.js`);
const { takeBoxLockOrExit } = await import(`${R}scripts/procgen/boxLock.js`);
const { planLevelSetChunks } = await import(`${R}frontend/modules/seedlingDemo/levelSetValidator.js`);
const { l25Sets } = await import(`${R}frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const PIX = process.argv.includes('--pixels');
const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
const only = arg('only')?.split(',');
const names = readdirSync(`${HERE}../tapes`).map((f) => f.replace(/\.json$/, '')).filter((n) => !only || only.includes(n));
if (!names.length) throw new Error('no tape matches');
const queue = [];
for (let r = 1; r <= Number(arg('repeat', '2')); r += 1) for (const n of names) queue.push([n, r]);
const out = arg('out');
if (out) writeFileSync(out, '');
if (PIX) mkdirSync(arg('shots'), { recursive: true });
const chunks = planLevelSetChunks(l25Sets(R).delivered).chunks;
takeBoxLockOrExit({ name: 'rules-l62-l63-poles play.mjs', kind: 'browser' });
const browser = await chromium.launch({ args: PIX ? HEADLESS_WEBGPU_ARGS : HEADLESS_LOGIC_ONLY_ARGS });
const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
async function play(name, rep) {
    const { case: c, tape: raw } = JSON.parse(readFileSync(`${HERE}../tapes/${name}.json`, 'utf8'));
    const P = POLES[c.pole];
    const tape = parseTape(raw);
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const call = (n, a) => page.evaluate(([f, x]) => String(x === undefined ? window.__swfBridge.game[f]() : window.__swfBridge.game[f](x)), [n, a]);
    const row = { case: name, run: rep, page: PAGE, ticks: tape.tick_count };
    const t0 = Date.now();
    try {
        await page.goto(`http://localhost:8000/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
        await until(page, () => page.evaluate(() => !!window.__runtimeReady), 180000);
        await page.click('#btn-start');
        await until(page, () => page.evaluate(() => !!window.__swfBridge?.game?.botStatus), 180000);
        if (!PIX) await assertLogicOnlyChannel(page);
        for (const k of chunks) { const a = await call('botLoadLevels', JSON.stringify(k)); if (k === chunks.at(-1) && a !== 'ok') throw new Error(`botLoadLevels ${a}`); }
        const l = await call('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
        if (l !== 'ok') throw new Error(`botLoadTape ${l}`);
        if (await call('botStart') !== 'ok') throw new Error('botStart');
        const read = (s, m) => {
            const flag = (tag) => (s.persistence_cleared ?? []).some((x) => Number(x.level) === P.level && Number(x.tag) === tag);
            return { level: s.level, poleFlag: flag(P.tag), trapFlags: P.traps.map((t) => flag(t.tag)),
                traps: s.level !== P.level ? null : P.traps.map((t) => { const b = m.mobiles.find((r) => /DarkTrap$/.test(r.cls) && Math.abs(r.x - t.at[0]) < 4 && Math.abs(r.y - t.at[1]) < 4); return !b ? 'gone' : b.anim === 'die1' ? 'dying' : 'standing'; }) };
        };
        const track = [];
        const at = {};
        const marks = Object.entries(c.marks);
        const shot = new Set();
        let last = null;
        for (; Date.now() - t0 < 9 * 60 * 1000;) {
            const [a, b] = (await page.evaluate(() => [String(window.__swfBridge.game.botStatus()), String(window.__swfBridge.game.botMobiles())])).map((x) => JSON.parse(x));
            if (a.error) throw new Error(a.error);
            if (!(a.arm?.pending) && a.arm?.armed_at >= 0) {
                const now = read(a, b);
                if (JSON.stringify(now) !== last) { last = JSON.stringify(now); track.push({ t: a.tick, x: +a.x.toFixed(1), y: +a.y.toFixed(1), hits: a.hits, ...now }); }
                for (const [m, t] of marks) if (a.tick <= t || a.finished || !at[m]) at[m] = a.tick <= t || !at[m] ? { t: a.tick, x: +a.x.toFixed(1), y: +a.y.toFixed(1), hits: a.hits, ...now } : at[m];
                if (PIX) for (const [m, t] of marks) if (!shot.has(m) && a.tick >= t - (m === 'before' ? 6 : 25)) { shot.add(m); await page.screenshot({ path: `${arg('shots')}/${name}-${m}.png` }); row[`shot_${m}`] = a.tick; }
            }
            if (a.finished) { Object.assign(row, { finished: true, hits: a.hits, slots: a.inventory_slots, primary: a.primary, slash: a.slash, end: { level: a.level, x: a.x, y: a.y } }); break; }
            await page.waitForTimeout(15);
        }
        const d = JSON.parse(await call('botDrain')).ticks ?? [];
        row.obs = d.length;
        row.jumps = d.filter((o, i) => i && (o.level !== d[i - 1].level || Math.hypot(o.x - d[i - 1].x, o.y - d[i - 1].y) > 12)).map((o) => ({ t: o.t, level: o.level, x: +o.x.toFixed(1), y: +o.y.toFixed(1) }));
        row.at = at; row.track = track;
    } catch (e) { row.error = String(e.message).split('\n')[0]; } finally { await page.close(); }
    row.ms = Date.now() - t0;
    if (out) appendFileSync(out, `${JSON.stringify(row)}\n`);
    console.log(row.error ? `ERROR ${name} r${rep}: ${row.error}` : `ROW ${name} r${rep} ${row.ms}ms hits ${row.hits} ${Object.entries(row.at).map(([m, v]) => `${m}@${v.t}:L${v.level} flag=${v.poleFlag ? 'LIT' : 'dark'} traps=${v.traps?.join('/')} tf=${v.trapFlags.map(Number).join('')}`).join(' | ')} jumps ${row.jumps.map((j) => `${j.t}>L${j.level}`).join(' ')}`);
}
await Promise.all(Array.from({ length: Number(arg('jobs', '4')) }, async () => { while (queue.length) await play(...queue.shift()); }));
await browser.close();
void SETTLE;
