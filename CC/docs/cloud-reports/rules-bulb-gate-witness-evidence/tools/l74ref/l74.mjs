#!/usr/bin/env node
// rules-l74-darkshield-witness: L74 from the L73 landing (r8c18, 288,128) to the Darkshield (r2c2, 48,32), per ARM,
// on the MODEL (solve) and then on the GAME (headless, delivered AP level set).
//
//   node l74.mjs --solve=<dir> [--arm=a,b] [--goal=darkshield|r2c2|exit]   solve each arm in node, write <dir>/<arm>.tape.json
//   node l74.mjs --play=<dir>  [--arm=a,b] [--repeat=2]                      play each tape on a FRESH page, ROW per run
//
// Staging: the survey's own step-195 boot (`survey-seedling-route.mjs --through=end --step=195`, views/step-195-boot.json,
// committed as staging/survey-step-195-boot.json). Per arm, `seam.items` keeps every NON-arm item the route holds
// (Fire, Swim, Feather, Torch, Shield ×1) and sets the five arm flags to exactly the arm; `ds` adds the Dark Suit.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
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

const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasSpear', 'hasWand', 'hasDarkShield', 'hasFire'];
// Each arm: the flags it SETS on top of all arm flags cleared. `fire` stays per the route unless the arm says nofire.
export const ARMS = {
    'ds-shield2': { hasDarkSuit: true, hasDarkShield: true, hasFire: true },
    'ds-spear': { hasDarkSuit: true, hasSpear: true, hasFire: true },
    'ds-sword': { hasDarkSuit: true, hasSword: true, hasDarkSword: true, hasFire: true },   // the route holds BOTH swords
    'ds-sword1': { hasDarkSuit: true, hasSword: true, hasFire: true },                      // Progressive Sword ×1 only
    'ds-wand': { hasDarkSuit: true, hasWand: true, hasFire: true },
    'ds-none': { hasDarkSuit: true, hasFire: true },                                         // control: no arm (Fire kept)
    'ds-bare': { hasDarkSuit: true },                                                        // control: no arm, no Fire
    'route': null,
    'route-spear': { hasSpear: true, hasFire: true },                                       // no suit, the spear only
    'route-wand': { hasWand: true, hasFire: true },                                         // no suit, the wand only                                                                           // the route as it is (no DS)
};
export function stagingFor(arm) {
    const st = stagingFromTape(BOOT);
    const items = { ...st.seam.items };
    if (ARMS[arm]) { for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, ARMS[arm]); }
    return { ...st, seam: { ...st.seam, items } };
}
const GOALS = {
    darkshield: [{ kind: 'collect-placement', placement: { x: 48, y: 32 } }],
    exit: [{ kind: 'collect-placement', placement: { x: 48, y: 32 } }, { kind: 'reach-exit', exit: { x: 16, y: 144 } }],
    // Q4a reverse: from a staged boot inside r2c2 to the L73 teleporter@288,144, which stands in r8c18 (tile 18,9)
    back: [{ kind: 'reach-exit', exit: { x: 288, y: 144 } }],
};
const R2C2_BOOT = { level: 74, x: 48, y: 64 };   // tile (3,4), inside r2c2, the Darkshield left in place

if (arg('solve')) {
    const dir = arg('solve'); mkdirSync(dir, { recursive: true });
    const goalName = arg('goal') ?? 'darkshield';
    for (const arm of (arg('arm') ? arg('arm').split(',') : Object.keys(ARMS))) {
        const staging = goalName === 'back' ? { ...stagingFor(arm), boot: R2C2_BOOT } : stagingFor(arm);
        const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, SOURCE);
        const t0 = Date.now();
        try {
            const solved = await twoPassSolve({ makeRun, goals: GOALS[goalName], name: `l74-${arm}`, boot: staging.boot, persistence: staging.persistence, log: process.env.L74_LOG ? (...a) => console.log('LOG', ...a) : () => {} });
            const run = makeRun(solved.persistence);
            const eq = new Map((solved.out.equips ?? []).map((e) => [e.t, e.slot]));
            solved.out.perTick.forEach((k, t) => { if (eq.has(t)) run.equipNow(eq.get(t)); run.advance(k); });
            const tape = buildStagedTape({ staging: { ...staging, persistence: solved.persistence, equips: solved.out.equips ?? [] }, perTick: solved.out.perTick, name: `l74-${arm}-${goalName}` });
            writeFileSync(join(dir, `${goalName === 'darkshield' ? '' : goalName + '-'}${arm}.tape.json`), JSON.stringify(tape));
            console.log('SOLVE', JSON.stringify({ arm, goal: goalName, ok: true, ticks: solved.out.perTick.length, equips: solved.out.equips ?? [],
                modelHits: run.playerHits?.length ?? null, end: { level: run.level, x: run.state.x, y: run.state.y }, ms: Date.now() - t0 }));
        } catch (e) {
            console.log('SOLVE', JSON.stringify({ arm, goal: goalName, ok: false, ms: Date.now() - t0, refusal: String(e.message).slice(0, 900) }));
        }
    }
}

// ── HAND-AUTHORED lines (closed loop on the model, then judged on the game) ──────────────────────────────────────────
// A line = a staged boot + tile waypoints, walked axis by axis to each tile's centre (x first unless the waypoint says 'y').
const C = (t) => t * 16 + 8;
export const LINES = {
    // Q4b: r8c18 → r1c7 with the Dark Suit and NOTHING else (no arm, no Fire): the solver's own ds-bare Darkshield line
    // up to the tick it stands on crumble tile (9,3) (`prefix`), then north into r1c7 ((9,2) → (9,1)) and stand there.
    'q4-r8c18-r1c7-ds-bare': { arm: 'ds-bare', prefix: { tape: 'solve/ds-bare.tape.json', untilTile: '9,3' },
        way: [[9, 2, 'y'], [9, 1, 'y'], [8, 1]], hold: 5 },
    // (no-suit control: the route's own Darkshield line, solve/route.tape.json, already crosses r1c7's (8,2) and (7,2))
};
// Q4a reverse for shield2: the solver refused that arm by strategy, so the ds-bare REVERSE line's inputs are replayed
// under the shield2 staging (a hand-supplied line; same inputs, different items).
// The leg the survey's step 195 actually REFUSES: after the Darkshield, r2c2 → r8c1 → teleporter@16,144 (L75), with the
// route's own holdings (no suit). The route's solved Darkshield line, then the waypoints the planner itself returns from
// that state toward (24,136): (3,5) → (4,5) → (4,7) → (1,7) → (1,8), then down onto the teleporter (1,9).
LINES['exit-route-after-darkshield'] = { arm: 'route', replay: 'solve/route.tape.json', way: [[3, 5, 'y'], [4, 5], [4, 7, 'y'], [1, 7], [1, 9, 'y']], hold: 10 };
// the same with the Sword SWUNG while walking (route holdings; slot 0 = the sword at boot): the Bulb is a 1-hit Bob.
LINES['exit-route-sword-swing'] = { arm: 'route', replay: 'solve/route.tape.json', swing: 12, way: [[3, 5, 'y'], [4, 5], [4, 7, 'y', -3], [1, 7, 'x', -3], [1, 9, 'y']], hold: 10 };
// the sword swung all the way (no nudge): the Bulb dies on a corridor tile and the walk crosses the lava it leaves
LINES['exit-route-sword-swing-always'] = { arm: 'route', replay: 'solve/route.tape.json', swing: 12, swingAlways: true, way: [[3, 5, 'y'], [4, 5], [4, 7, 'y'], [1, 7], [1, 9, 'y']], hold: 10 };
// LURE AND KILL: the Bulb's death turns ITS tile to lava (Bulb.as endAnim, `tile.t = 17`), so it must not die in the
// one-tile corridor (4,5)..(4,7),(1..3,7). Stand at (3,3) facing down (the wide part of r2c2) until it comes within
// `reach` px, swing, wait out its drop, then walk the corridor to the L75 teleporter.
LINES['exit-route-lure-kill'] = { arm: 'route', replay: 'solve/route.tape.json', lure: { stand: [3, 3], reach: 18, maxWait: 900 },
    way: [[3, 5, 'y'], [4, 5], [4, 7, 'y', -3], [1, 7, 'x', -3], [1, 9, 'y']], hold: 10 };
// LURE PROBES for the game: stand and wait only (no walk after), so the game's own Bulb position can be sampled.
for (const [sx, sy] of [[4, 3], [5, 3], [5, 4]]) LINES[`lure-probe-${sx}${sy}`] = { arm: 'route', replay: 'solve/route.tape.json', lure: { stand: [sx, sy], reach: 18, maxWait: 600 }, way: [], hold: 0 };
for (const [sx, sy] of [[4, 4], [4, 3], [5, 4], [3, 4], [4, 5]]) LINES[`exit-route-lure-kill-${sx}${sy}`] = { ...LINES['exit-route-lure-kill'], lure: { stand: [sx, sy], reach: 18, maxWait: 900 } };
LINES['q4-back-ds-shield2-from-ds-bare'] = { arm: 'ds-shield2', boot: { level: 74, x: 48, y: 64 }, replay: 'back/back-ds-bare.tape.json' };

if (arg('author')) {
    const dir = arg('author'); mkdirSync(dir, { recursive: true });
    for (const name of (arg('line') ? arg('line').split(',') : Object.keys(LINES))) {
        const L = LINES[name];
        const base = stagingFor(L.arm);
        const staging = L.boot ? { ...base, boot: L.boot } : base;
        const run = createRunForStaging(staging, SOURCE);
        const keys = [];
        // the Bulb (bulb@48,112) as the run's own chaser family reports it; swinging stops once it is gone
        const bulbAlive = () => (run.entities('chasers') ?? []).some((b) => b.tag === 'bulb' && !b.dying && !b.destroy && b.hits < 1);
        const trail = [];
        const tick = (k) => { keys.push(k); run.advance(new Set(k)); trail.push([run.level, Math.round(run.state.x), Math.round(run.state.y)]); };
        const src = L.replay ?? L.prefix?.tape;
        if (src) {
            const p = parseTape(readFileSync(join(HERE, src), 'utf8'));
            for (let i = 0; i < p.tick_count; i++) {
                tick([...heldKeysAt(p, i)]);
                if (L.prefix && `${Math.floor(run.state.x / 16)},${Math.floor(run.state.y / 16)}` === L.prefix.untilTile) break;
            }
        }
        L.way ??= []; L.hold ??= 0;
        let lure = null;
        if (L.lure) {
            const [sx, sy] = L.lure.stand;
            for (let i = 0; i < 200 && Math.abs(run.state.y - C(sy)) > 0.75; i++) tick([run.state.y < C(sy) ? 'down' : 'up']);
            for (let i = 0; i < 200 && Math.abs(run.state.x - C(sx)) > 0.75; i++) tick([run.state.x < C(sx) ? 'right' : 'left']);
            tick(['down']);   // face down (one tick)
            const bulb = () => (run.entities('chasers') ?? []).find((b) => b.tag === 'bulb');
            let swungAt = null;
            for (let i = 0; i < L.lure.maxWait; i++) {
                const b = bulb();
                if (!b || b.destroy) break;
                if (swungAt === null && b.hits < 1 && Math.hypot(b.x - run.state.x, b.y - run.state.y) <= L.lure.reach) { tick(['primary']); swungAt = keys.length; continue; }
                tick([]);
            }
            const b = bulb();
            lure = { swungAt, bulbAt: b ? [Math.round(b.x), Math.round(b.y)] : 'removed', tilesNowLava: null };
        }
        const go = (axis, target, n = 600) => {
            for (let i = 0; i < n; i++) {
                if (run.level !== 74) return true;   // crossed a door: the line is over
                const v = axis === 'x' ? run.state.x : run.state.y;
                if (Math.abs(v - target) <= 0.75) return true;
                const dir = axis === 'x' ? (v < target ? 'right' : 'left') : (v < target ? 'down' : 'up');
                // `swing`: press primary every `swing` ticks while walking (the sword faces the walk direction)
                tick(L.swing && keys.length % L.swing === 0 && (L.swingAlways || bulbAlive()) ? [dir, 'primary'] : [dir]);
            }
            return false;
        };
        const tiles = [];
        let ok = true;
        for (const [tx, ty, first, dy = 0] of L.way) {   // dy: a pixel nudge of the y target (row 7's lava floor)
            const order = first === 'y' ? [['y', C(ty) + dy], ['x', C(tx)]] : [['x', C(tx)], ['y', C(ty) + dy]];
            for (const [a, v] of order) if (!go(a, v)) { ok = false; break; }
            tiles.push(`${Math.floor(run.state.x / 16)},${Math.floor(run.state.y / 16)}`);
            if (!ok) break;
        }
        for (let i = 0; i < L.hold; i++) tick([]);
        const tape = buildStagedTape({ staging, perTick: keys.map((k) => new Set(k)), name: `l74-${name}` });
        writeFileSync(join(dir, `${name}.tape.json`), JSON.stringify(tape));
        console.log('AUTHOR', JSON.stringify({ line: name, arm: L.arm, ok, ticks: keys.length, modelHits: run.playerHits.length,
            end: { level: run.level, x: run.state.x, y: run.state.y }, tiles, lure, hitsAt: run.playerHits.map((h) => `t${h.t} L${h.level} ${h.source} ${h.id} hits=${h.hits} at ${JSON.stringify(trail[h.t])}`) }));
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
    takeBoxLockOrExit({ name: 'rules-l74-darkshield-witness', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
    let proved = false;
    const names = arg('arm') ? arg('arm').split(',') : arg('lines') ? Object.keys(LINES) : Object.keys(ARMS);
    for (const name of names) {
        let text;
        try { text = readFileSync(join(dir, `${name}.tape.json`), 'utf8'); } catch { console.log('ROW', JSON.stringify({ arm: name, skipped: 'no tape' })); continue; }
        const tape = parseTape(text);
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
                for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                    status = JSON.parse(await call(page, 'botStatus'));
                    if (status.error) throw new Error(status.error);
                    if ((status.hits_timer > 0 || status.drown_timer > 0) && contacts.at(-1)?.t !== status.tick) contacts.push({ t: status.tick, level: status.level, x: Math.round(status.x), y: Math.round(status.y), hits_timer: status.hits_timer, drown_timer: status.drown_timer, hits: status.hits });
                    if (Number.isInteger(status.tick) && status.tick >= lastT + 3) {
                        lastT = status.tick;
                        const mob = JSON.parse(await call(page, 'botMobiles'));
                        const runners = (mob.mobiles ?? []).filter((r) => /LavaRunner|Bulb/.test(r.cls)).map((r) => `${r.cls.split('::').pop()}(${Math.round(r.x)},${Math.round(r.y)})${r.destroy ? 'X' : ''}`);
                        samples.push({ t: status.tick, level: status.level, x: status.x, y: status.y, hits: status.hits, runners: runners.join(' ') });
                    }
                    if (status.finished) break;
                    await page.waitForTimeout(20);
                }
                const drained = JSON.parse(await call(page, 'botDrain'));
                const ticks = drained?.ticks ?? [];
                const clears = [...new Set((status.persistence_cleared ?? []).map((c) => `${c.level}:${c.tag}`))].sort();
                const row = { arm: name, rep, page: PAGE, finished: !!status.finished, obs: ticks.length, tick_count: tape.tick_count,
                    end: ticks.at(-1) ? { level: ticks.at(-1).level, x: ticks.at(-1).x, y: ticks.at(-1).y } : null, hits: status.hits ?? null,
                    contactTicks: contacts.length, firstContact: contacts[0] ?? null,
                    darkshield: clears.includes('74:0'), clearsL74: clears.filter((c) => c.startsWith('74:')),
                    minY: Math.min(...ticks.filter((o) => o.level === 74).map((o) => o.y)), minX: Math.min(...ticks.filter((o) => o.level === 74).map((o) => o.x)) };
                console.log('ROW', JSON.stringify(row));
                writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row, status, contacts, samples, ticks: ticks.map((o) => [o.level, o.x, o.y]) }));
            } catch (e) {
                console.log('ROW', JSON.stringify({ arm: name, rep, error: String(e.message).split('\n')[0] }));
            } finally { await page.close(); }
        }
    }
    await browser.close();
}
