#!/usr/bin/env node
// rules-k-wand-rows-witness: copied from rules-wand-lavarunner-witness's wl.mjs; the --play verdict reads a per-tape
// <name>.meta.json goal ({level, dst:[[cx,cy]...], exitOk}) instead of "reached L75". Original header:
// rules-wand-lavarunner-witness: does the Wand ALONE (no Shield ×1, no Dark Suit; Fire kept where the route holds it)
// get a player past a LavaRunner on the GAME?
//
// The model cannot shoot a chaser (a wand shot that meets a stepped chaser stops and `applyWandShotToBoss` refuses
// it), so the wand part of every line is HAND-AUTHORED as raw key segments. The model is used only to (a) stage the
// tape exactly as the game boots it (`buildStagedTape`, the fresh page's slot array) and (b) replay the inputs up to the
// first shot that meets a chaser, as a sanity trail. The GAME judges every line.
//
//   node wl.mjs --model=<dir> --lines=<file.json> [--only=a,b] [--trace]   build <dir>/<name>.tape.json (+ model trail)
//   node wl.mjs --play=<dir> --tapes=a,b [--repeat=2] [--every=1]            fresh page per tape (takes the box lock)
//
// A line: { hold, boot:{level,x,y}?, base:'l74'|<staging file>, chaser:'<tag>@x,y' (the body to watch), equip:'wand',
//           segs: [[[keys…], n], …] }   — keys are 'left','right','up','down','primary'.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;

const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, gameVisibleTape, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');

const SETS = l25Sets(R);
const SOURCE = SETS.deliveredSource;
const BOOT_FILE = join(HERE, 'staging/survey-step-195-boot.json');

// Holdings: the arm flags are cleared, then these are set. NO holdings here has Shield ×1, the Dark Shield or the suit.
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
export const HOLD = {
    'wand-noshield': { hasWand: true, hasFire: true },   // the brief's holdings: Wand + the route's Fire, no Shield ×1
    'wandonly': { hasWand: true },                       // Wand and nothing else
    'naked': {},                                        // control: no arm
    'naked-suit': { hasDarkSuit: true },                // control: no arm, Dark Suit (an And(Dark Suit, ARM) shape)
    'sword1': { hasSword: true },                     // rules-l73-spear-witness: Progressive Sword x1 alone
    'sword-noshield': { hasSword: true, hasDarkSword: true, hasFire: true }, // control: the route's Sword ×2 (+Fire), no Shield ×1
    'route': null,                                      // the step-195 boot's own items, untouched
};
export function stagingFor(L) {
    const st = stagingFromTape(parseTape(readFileSync(L.base ? join(HERE, L.base) : BOOT_FILE, 'utf8')));
    const items = { ...st.seam.items };
    if (HOLD[L.hold] !== null) { for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[L.hold]); }
    // rules-enemy-weapon-witness: Swim only where the row asks it (`swim: true`); the step-195 boot holds it
    if (L.swim !== undefined) items.canSwim = !!L.swim;
    return { ...st, ...(L.boot ? { boot: L.boot } : {}), seam: { ...st.seam, items } };
}

function author(L) {
    const staging = stagingFor(L);
    const slots = inventorySlotsFor(staging.seam.items);
    const equips = [];
    if (L.equip) {
        const slot = slots.indexOf(INVENTORY_ITEM_IDS[L.equip]);
        if (slot < 0) throw new Error(`${L.name}: ${L.equip} not held (slots ${slots})`);
        equips.push({ t: 0, slot });
    }
    const keys = [];
    for (const [k, n] of L.segs) for (let i = 0; i < n; i++) keys.push(new Set(k));
    // model trail, up to the first refusal (a wand shot meeting the chaser) or the end
    const run = createRunForStaging(staging, SOURCE);
    if (equips.length) run.equipNow(equips[0].slot);
    const trail = []; let refused = null;
    const tag = (L.chaser ?? '').split('@')[0];
    for (let t = 0; t < keys.length; t++) {
        try { run.advance(keys[t]); } catch (e) { refused = { t, why: String(e.message).slice(0, 160) }; break; }
        const cs = (run.entities('chasers') ?? []).filter((c) => !c.destroy && (!tag || c.tag === tag || c.tag === 'bulb'));
        trail.push(`${t} L${run.level} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${cs.map((c) => `${c.tag}(${c.x.toFixed(1)},${c.y.toFixed(1)} h${c.hits ?? 0})`).join(' ')} ${[...keys[t]].join('+')}${run.playerHits.length ? ` HITS=${run.playerHits.length}` : ''}`);
    }
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    return { tape, trail, row: { line: L.name, hold: L.hold, ticks: keys.length, slots, equips, modelRefused: refused, modelEnd: { level: run.level, x: +run.state.x.toFixed(2), y: +run.state.y.toFixed(2), hits: run.playerHits.length } } };
}

if (arg('model')) {
    const dir = arg('model'); mkdirSync(dir, { recursive: true });
    const lines = JSON.parse(readFileSync(arg('lines'), 'utf8'));
    const only = arg('only')?.split(',');
    for (const [name, L] of Object.entries(lines)) {
        if (name.startsWith('_') || (only && !only.includes(name))) continue;
        try {
            const { tape, trail, row } = author({ name, ...L });
            writeFileSync(join(dir, `${name}.tape.json`), JSON.stringify(tape));
            if (L.meta) writeFileSync(join(dir, `${name}.meta.json`), JSON.stringify(L.meta));   // rules-enemy-weapon-witness: the --play goal
            console.log('MODEL', JSON.stringify(row));
            if (process.argv.includes('--trace')) console.log(trail.join('\n'));
        } catch (e) { console.log('MODEL', JSON.stringify({ line: name, error: String(e.stack).slice(0, 600) })); }
    }
}

if (arg('play')) {
    const { chromium } = await import('playwright');
    const { HEADLESS_LOGIC_ONLY_ARGS } = await import(join(R, 'scripts/procgen/headlessChromium.js'));
    const { assertLogicOnlyChannel } = await import(join(R, 'scripts/procgen/seedlingChannel.js'));
    const { takeBoxLockOrExit } = await import(join(R, 'scripts/procgen/boxLock.js'));
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const dir = arg('play');
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
    const HOST = `http://localhost:${process.env.SEEDLING_PORT || '8000'}`;
    const repeat = Number(arg('repeat') ?? 2);
    const goalLevel = Number(arg('goal') ?? 75);
    takeBoxLockOrExit({ name: 'rules-enemy-weapon-witness', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
    let proved = false;
    const jobs = [];
    const tapeNames = arg('tapes') === 'ALL' ? (await import('node:fs')).readdirSync(dir).filter((f) => f.endsWith('.tape.json')).map((f) => f.slice(0, -10)).filter((n) => !arg('skip-played') || !existsSync(join(dir, `${n}.game1.json`))) : arg('tapes').split(',');
    const repBase = Number(arg('rep-base') ?? 0);   // rules-k-arms-witness: a 2nd-page run keeps game1 (writes game<rep+base>)
    for (const name of tapeNames) for (let rep = 1; rep <= repeat; rep++) jobs.push([name, rep + repBase]);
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
                        const bodies = (mob.mobiles ?? []).filter((r) => /LavaRunner|Jellyfish|Bulb|WandShot|Explosion|Bob|Puncher|Flyer|Slime|Spike|Chain|Ghost|Totem|Turret|Trap|Grenade|Tongue/.test(r.cls));
                        samples.push({ t: status.tick, level: status.level, x: +status.x.toFixed(2), y: +status.y.toFixed(2), hits: status.hits, ht: status.hits_timer,
                            bodies: bodies.map((r) => ({ c: r.cls.split('::').pop(), x: +r.x.toFixed(1), y: +r.y.toFixed(1), ...Object.fromEntries(Object.entries(r).filter(([k]) => !['cls', 'x', 'y'].includes(k))) })) });
                    }
                    if (status.finished) break;
                    await page.waitForTimeout(5);
                }
                const drained = JSON.parse(await call(page, 'botDrain'));
                const ticks = drained?.ticks ?? [];
                const end = ticks.at(-1) ? { level: ticks.at(-1).level, x: ticks.at(-1).x, y: ticks.at(-1).y } : null;
                // rules-enemy-weapon-witness: the watched class comes from the meta (`watch`), default LavaRunner
                const metaFile0 = join(dir, `${name}.meta.json`);
                const WATCH = (existsSync(metaFile0) ? JSON.parse(readFileSync(metaFile0, 'utf8')).watch : null) ?? 'LavaRunner';
                const lrSeen = samples.filter((s) => s.bodies.some((b) => b.c === WATCH));
                // goal: the tape's meta (<name>.meta.json): end inside a destination-component tile on its level, or (exitOk) a level change
                const metaFile = join(dir, `${name}.meta.json`);
                const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : null;
                const atGoal = meta ? (end && ((end.level === meta.level && meta.dst.some(([cx, cy]) => Math.floor(end.x / 16) === cx && Math.floor(end.y / 16) === cy)) || (meta.exitOk && end.level !== meta.level)))
                    : end?.level === goalLevel;
                const row = { tape: name, rep, page: PAGE, atGoal, finished: !!status.finished, obs: ticks.length, tick_count: tape.tick_count, end,
                    hits: status.hits ?? null, maxHits, contactTicks: contacts.length, firstContact: contacts[0] ?? null, deaths: status.deaths ?? null,
                    slots: slotsSeen, samples: samples.length, watch: WATCH, lrLast: lrSeen.at(-1) ? { t: lrSeen.at(-1).t, lr: lrSeen.at(-1).bodies.filter((b) => b.c === WATCH) } : 'never seen',
                    verdict: status.finished && atGoal && contacts.length === 0 && maxHits === 0 ? 'GAME YES' : 'GAME NO' };
                console.log('ROW', JSON.stringify({ ...row, lrLast: undefined, lrFinal: lrSeen.at(-1)?.bodies.filter((b) => b.c === WATCH).map((b) => ({ x: b.x, y: b.y, hits: b.enemy?.hits, destroy: b.destroy, anim: b.anim })) }));
                writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row: { ...row, lrFinal: lrSeen.at(-1)?.bodies.filter((b) => b.c === WATCH).map((b) => ({ x: b.x, y: b.y, hits: b.enemy?.hits, destroy: b.destroy, anim: b.anim })), lrLastT: lrSeen.at(-1)?.t ?? null }, contacts, samples, ticks: ticks.map((o) => [o.level, +o.x.toFixed(2), +o.y.toFixed(2)]) }));
            } catch (e) {
                console.log('ROW', JSON.stringify({ tape: name, rep, error: String(e.message).split('\n')[0] }));
            } finally { await page.close(); }
        }
    }
    await Promise.all(Array.from({ length: par }, worker));
    await browser.close();
}
