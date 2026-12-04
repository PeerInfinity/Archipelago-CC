#!/usr/bin/env node
// rules-bulb-gate-witness: the three Bulb rooms (L73 = Dungeon7/2, L74 = Dungeon7/3, L77 = Dungeon7/6), per SCENARIO and
// per ARM (with and without the Dark Suit), on the MODEL (solve / author) and then on the GAME (headless, delivered set).
// A generalisation of the L74 report's tools/l74.mjs (kept verbatim in tools/l74ref/).
//
//   node bulb.mjs --solve=<dir>  --scn=<scenario> [--arm=a,b]        solve each arm in node, <dir>/<scn>.<arm>.tape.json
//   node bulb.mjs --author=<dir> --line=<name>[,…]                     hand-authored lines (LINES below), closed loop on the model
//   node bulb.mjs --play=<dir>   --tapes=<file-stem>[,…] [--repeat=2]  play each tape on a FRESH page; ROW per run
//   node bulb.mjs --list                                                the scenarios, arms and lines
//
// Staging: the route survey's own step-195 boot (`survey-seedling-route.mjs --through=end --step=195`, committed by the L74
// report as staging/survey-step-195-boot.json and copied here). Per arm, `seam.items` keeps every NON-arm item the route
// holds (Swim, Feather, Torch, Shield ×1, …) and sets the arm flags to exactly the arm; `+ds` adds the Dark Suit, `-ds`
// leaves it off. The scenario replaces `boot` with the arrival the door gives (the OEL teleporter's playerx/playery).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;

const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, gameVisibleTape, heldKeysAt } = await M('tapeFormat.js');
const { twoPassSolve } = await M('twoPassSolve.js');
const { l25Sets } = await M('fidelityL25ApItem.js');

const BOOT = parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8'));
const SETS = l25Sets(R);
const SOURCE = SETS.deliveredSource;

const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasSpear', 'hasWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit'];
// The AP arms of `Or(Has('Progressive Shield', 2), HasAny('Progressive Sword', 'Ghost Spear', 'Wand'))`, one at a time,
// plus the no-arm controls. Fire is kept on every arm row (the route holds it; it is no AP arm: the flame does no damage).
const BASE_ARMS = {
    shield2: { hasDarkShield: true, hasFire: true },
    spear: { hasSpear: true, hasFire: true },
    sword: { hasSword: true, hasDarkSword: true, hasFire: true },   // the route holds BOTH swords
    sword1: { hasSword: true, hasFire: true },                      // Progressive Sword ×1 only
    wand: { hasWand: true, hasFire: true },
    none: { hasFire: true },                                         // control: no AP arm (Fire kept)
    bare: {},                                                        // control: no AP arm and no Fire
};
// `naked`: no AP arm, no Fire and no Shield ×1 (every other staging keeps the route's Shield ×1, a non-arm item).
const NAKED = { hasShield: false };
export const ARMS = { route: null };
for (const [k, v] of Object.entries(BASE_ARMS)) {
    ARMS[`${k}+ds`] = { ...v, hasDarkSuit: true };
    ARMS[`${k}-ds`] = { ...v };
}
ARMS['naked+ds'] = { hasDarkSuit: true };
ARMS['naked-ds'] = {};
export function stagingFor(arm, boot = null, persistenceExtra = []) {
    const st = stagingFromTape(BOOT);
    const items = { ...st.seam.items };
    if (ARMS[arm]) { for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, ARMS[arm]); }
    if (arm.startsWith('naked')) Object.assign(items, NAKED);
    return { ...st, ...(boot ? { boot } : {}), persistence: [...st.persistence, ...persistenceExtra], seam: { ...st.seam, items } };
}

// Scenarios: the arrival each door gives (OEL `teleporter … to=N playerx playery`) and the goals.
export const SCN = {
    // Q1: the L74 reverse row, r8c1 -> r2c2 (+ the Darkshield), from the L75 -> L74 arrival (Dungeon7/4.oel `to="74"`
    // playerx 16 playery 128 = tile (1,8)).
    'l74-rev': { boot: { level: 74, x: 16, y: 128 }, goals: [{ kind: 'collect-placement', placement: { x: 48, y: 32 } }] },
    // L73 (Dungeon7/2): from the L72 arrival (Dungeon7/1.oel to=73 playerx 32 playery 128 = tile (2,8), r8c2) to the L74
    // door `teleporter@64,0` (r0c4), across r5c7 and the Bulb's r4c4; and back.
    'l73-fwd': { boot: { level: 73, x: 32, y: 128 }, goals: [{ kind: 'reach-exit', exit: { x: 64, y: 0 } }] },
    'l73-rev': { boot: { level: 73, x: 64, y: 16 }, goals: [{ kind: 'reach-exit', exit: { x: 32, y: 144 } }] },
    // L77 (Dungeon7/6): from the L76 arrival (Dungeon7/5.oel to=77 playerx 16 playery 32 = tile (1,2), r2c0) to the L78 door
    // `teleporter@96,304` (r18c6); and back from the L78 arrival (Dungeon7/7.oel to=77 playerx 96 playery 288).
    'l77-fwd': { boot: { level: 77, x: 16, y: 32 }, goals: [{ kind: 'reach-exit', exit: { x: 96, y: 304 } }] },
    // The Bulb's own passage inside r2c0, isolated from the LavaTrap: a staged boot at (4,10) (the south end of r2c0, north
    // of the trap) to the L76 door teleporter@0,32. A staged boot, not an arrival.
    'l77-n': { boot: { level: 77, x: 64, y: 160 }, goals: [{ kind: 'reach-exit', exit: { x: 0, y: 32 } }] },
    'l77-rev': { boot: { level: 77, x: 96, y: 288 }, goals: [{ kind: 'reach-exit', exit: { x: 0, y: 32 } }] },
};

const tapeName = (scn, arm) => `${scn}.${arm.replace('+', 'P').replace('-', 'M')}`;

if (process.argv.includes('--list')) {
    console.log('scenarios', Object.keys(SCN).join(' '));
    console.log('arms', Object.keys(ARMS).join(' '));
}

if (arg('solve')) {
    const dir = arg('solve'); mkdirSync(dir, { recursive: true });
    const scn = SCN[arg('scn')];
    for (const arm of (arg('arm') ? arg('arm').split(',') : Object.keys(ARMS))) {
        const staging = stagingFor(arm, scn.boot);
        const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, SOURCE);
        const t0 = Date.now();
        try {
            const solved = await twoPassSolve({ makeRun, goals: scn.goals, name: `${arg('scn')}-${arm}`, boot: staging.boot, persistence: staging.persistence, log: process.env.BULB_LOG ? (...a) => console.log('LOG', ...a) : () => {} });
            const run = makeRun(solved.persistence);
            const eq = new Map((solved.out.equips ?? []).map((e) => [e.t, e.slot]));
            let bulbEnd = null;
            solved.out.perTick.forEach((k, t) => { if (eq.has(t)) run.equipNow(eq.get(t)); run.advance(k); });
            const b = (run.entities?.('chasers') ?? []).find((c) => c.tag === 'bulb');
            bulbEnd = b ? { x: Math.round(b.x), y: Math.round(b.y), hits: b.hits, dying: !!b.dying, destroy: !!b.destroy } : 'gone';
            const tape = buildStagedTape({ staging: { ...staging, persistence: solved.persistence, equips: solved.out.equips ?? [] }, perTick: solved.out.perTick, name: tapeName(arg('scn'), arm) });
            writeFileSync(join(dir, `${tapeName(arg('scn'), arm)}.tape.json`), JSON.stringify(tape));
            console.log('SOLVE', JSON.stringify({ scn: arg('scn'), arm, ok: true, ticks: solved.out.perTick.length, equips: solved.out.equips ?? [],
                modelHits: run.playerHits?.length ?? null, end: { level: run.level, x: run.state.x, y: run.state.y }, bulbEnd, ms: Date.now() - t0 }));
        } catch (e) {
            console.log('SOLVE', JSON.stringify({ scn: arg('scn'), arm, ok: false, ms: Date.now() - t0, refusal: String(e.message).slice(0, 700) }));
        }
    }
}

// ── HAND-AUTHORED lines (closed loop on the model, then judged on the game) ──────────────────────────────────────────
// A line = a staged boot + steps. Steps: [tx, ty, firstAxis?, dyNudge?] walks axis by axis to the tile centre;
// {wait: n} stands n ticks; {waitBulb: 'gone'|'near', reach, max} stands until the Bulb is gone / within reach px;
// {face: dir} one tick facing; {swing: n} presses primary every n ticks while walking (from here on); {noswing: true}.
const C = (t) => t * 16 + 8;
export const LINES = {};

if (arg('author')) {
    const dir = arg('author'); mkdirSync(dir, { recursive: true });
    const linesFile = arg('lines-file') ?? join(HERE, 'tools/lines.json');
    Object.assign(LINES, JSON.parse(readFileSync(linesFile, 'utf8')));
    for (const name of arg('line').split(',')) {
        const L = LINES[name];
        const staging = stagingFor(L.arm, L.boot);
        const run = createRunForStaging(staging, SOURCE);
        const keys = [];
        const bulb = () => (run.entities('chasers') ?? []).find((b) => b.tag === 'bulb');
        const bulbAlive = () => { const b = bulb(); return !!b && !b.dying && !b.destroy && b.hits < 1; };
        const trail = [];
        let swing = 0;
        let bulbGoneAt = null;
        const tick = (k) => {
            keys.push(k); run.advance(new Set(k)); trail.push([run.level, Math.round(run.state.x), Math.round(run.state.y)]);
            if (bulbGoneAt === null && !bulbAlive()) { const b = bulb(); bulbGoneAt = { t: keys.length - 1, at: b ? [Math.round(b.x), Math.round(b.y)] : 'removed', how: b ? (b.destroy ? 'destroy' : 'drop') : 'removed' }; }
        };
        if (L.replay) {
            const p = parseTape(readFileSync(join(HERE, L.replay), 'utf8'));
            for (let i = 0; i < (L.replayTicks ?? p.tick_count); i++) tick([...heldKeysAt(p, i)]);
        }
        let startLevel = run.level;
        const deaths = () => run.ledger('playerDeaths').length;
        const go = (axis, target, n = 600) => {
            for (let i = 0; i < n; i++) {
                if (run.level !== startLevel) return true;
                const v = axis === 'x' ? run.state.x : run.state.y;
                if (Math.abs(v - target) <= 0.75) return true;
                const d = axis === 'x' ? (v < target ? 'right' : 'left') : (v < target ? 'down' : 'up');
                tick(swing && keys.length % swing === 0 && bulbAlive() ? [d, 'primary'] : [d]);
            }
            return false;
        };
        const tiles = [];
        let ok = true;
        for (const s of L.steps) {
            if (run.level !== startLevel && !s.door) break;
            if (Array.isArray(s)) {
                const [tx, ty, first, dy = 0, dx = 0] = s;
                const order = first === 'y' ? [['y', C(ty) + dy], ['x', C(tx) + dx]] : [['x', C(tx) + dx], ['y', C(ty) + dy]];
                for (const [a, v] of order) if (!go(a, v)) { ok = false; break; }
                tiles.push(`${Math.floor(run.state.x / 16)},${Math.floor(run.state.y / 16)}`);
                if (!ok) break;
            } else if (s.wait) { for (let i = 0; i < s.wait; i++) tick([]); }
            // {door: dir, level: N}: hold `dir` until the run is in level N (a door crossing); later steps walk in N.
            else if (s.door) {
                for (let i = 0; i < 400 && run.level !== s.level; i++) tick([s.door]);
                startLevel = run.level;
                if (run.level !== s.level) { ok = false; break; }
            }
            else if (s.face) { tick([s.face]); }
            else if (s.press) { for (let i = 0; i < (s.n ?? 1); i++) tick([...(s.hold ? [s.hold] : []), s.press]); }
            else if (s.swing !== undefined) { swing = s.swing; }
            else if (s.waitBulb) {
                for (let i = 0; i < (s.max ?? 900); i++) {
                    const b = bulb();
                    if (s.waitBulb === 'gone' && !bulbAlive()) break;
                    if (s.waitBulb === 'near' && b && Math.hypot(b.x - run.state.x, b.y - run.state.y) <= s.reach) break;
                    tick(s.hold ? [s.hold] : []);
                }
            }
        }
        for (let i = 0; i < (L.hold ?? 0); i++) tick([]);
        const tape = buildStagedTape({ staging, perTick: keys.map((k) => new Set(k)), name });
        writeFileSync(join(dir, `${name}.tape.json`), JSON.stringify(tape));
        const b = bulb();
        console.log('AUTHOR', JSON.stringify({ line: name, arm: L.arm, ok, ticks: keys.length, modelHits: run.playerHits.length, deaths: deaths(),
            end: { level: run.level, x: run.state.x, y: run.state.y }, tiles, bulbGoneAt, bulbEnd: b ? [Math.round(b.x), Math.round(b.y), b.destroy ? 'X' : ''] : 'removed',
            hitsAt: run.playerHits.map((h) => `t${h.t} L${h.level} ${h.source} ${h.id} hits=${h.hits} at ${JSON.stringify(trail[h.t])}`) }));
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
    takeBoxLockOrExit({ name: 'rules-bulb-gate-witness', kind: 'browser' });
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
                const samples = [];
                let lastT = -1; let status;
                // CONTACTS: a lava touch without the suit is `hit(null, 0, null, 0)` — no heart, but it starts `hitsTimer`
                // and the 10-tick `drownTimer`. Both are sampled on every poll, so a 0-damage contact is visible too.
                const contacts = [];
                let maxHits = 0;
                for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                    status = JSON.parse(await call(page, 'botStatus'));
                    if (status.error) throw new Error(status.error);
                    maxHits = Math.max(maxHits, status.hits ?? 0);
                    if ((status.hits_timer > 0 || status.drown_timer > 0) && contacts.at(-1)?.t !== status.tick) contacts.push({ t: status.tick, level: status.level, x: Math.round(status.x), y: Math.round(status.y), hits_timer: status.hits_timer, drown_timer: status.drown_timer, hits: status.hits });
                    if (Number.isInteger(status.tick) && status.tick >= lastT + 3) {
                        lastT = status.tick;
                        const mob = JSON.parse(await call(page, 'botMobiles'));
                        const bodies = (mob.mobiles ?? []).filter((r) => /LavaRunner|Bulb|LavaTrap/.test(r.cls)).map((r) => `${r.cls.split('::').pop()}(${Math.round(r.x)},${Math.round(r.y)})${r.destroy ? 'X' : ''}`);
                        samples.push({ t: status.tick, level: status.level, x: status.x, y: status.y, hits: status.hits, bodies: bodies.join(' ') });
                    }
                    if (status.finished) break;
                    await page.waitForTimeout(20);
                }
                const drained = JSON.parse(await call(page, 'botDrain'));
                const ticks = drained?.ticks ?? [];
                const clears = [...new Set((status.persistence_cleared ?? []).map((c) => `${c.level}:${c.tag}`))].sort();
                const bulbSeen = samples.filter((s) => /Bulb/.test(s.bodies));
                const row = { tape: name, rep, page: PAGE, finished: !!status.finished, obs: ticks.length, tick_count: tape.tick_count,
                    end: ticks.at(-1) ? { level: ticks.at(-1).level, x: ticks.at(-1).x, y: ticks.at(-1).y } : null, hits: status.hits ?? null, maxHits,
                    contactTicks: contacts.length, firstContact: contacts[0] ?? null, deaths: status.deaths ?? null,
                    bulbLast: bulbSeen.at(-1)?.bodies.match(/Bulb\([^)]*\)X?/)?.[0] ?? 'never seen', bulbGoneBy: (samples.find((s, i) => i > 0 && /Bulb/.test(samples[i - 1].bodies) && !/Bulb/.test(s.bodies)) ?? null)?.t ?? null,
                    clears: clears.filter((c) => /^7[3-7]:/.test(c)) };
                console.log('ROW', JSON.stringify(row));
                writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row, status, contacts, samples, ticks: ticks.map((o) => [o.level, o.x, o.y]) }));
            } catch (e) {
                console.log('ROW', JSON.stringify({ tape: name, rep, error: String(e.message).split('\n')[0] }));
            } finally { await page.close(); }
        }
    }
    await browser.close();
}
