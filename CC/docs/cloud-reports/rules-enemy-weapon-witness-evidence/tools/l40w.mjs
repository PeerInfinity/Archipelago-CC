#!/usr/bin/env node
// rules-l40-pinned-witness: the four L40 pin-only bodies (K-b′ P2), per passage and per holding, on the MODEL (solve /
// author) and on the GAME (headless, the base's default build, the delivered AP level set). Built from the bulb-gate
// witness's bulb.mjs (solve/play) and the k-too-strict witness's wl.mjs (meta goals).
//
//   node l40w.mjs --solve=<dir> --scn=<s>[,…] [--hold=h,…]     production solver (twoPassSolve), <dir>/<scn>.<hold>.tape.json
//   node l40w.mjs --author=<dir> --lines=<lines.json> [--only=]  hand/param lines, closed loop on the model
//   node l40w.mjs --play=<dir> --tapes=a,b|ALL [--repeat=2]      one FRESH page per tape (takes the box lock); ROW per page
//
// Staging: the committed hammer fixture leg873 (L39 → L40 arrival (480,896), sphere-6.8 inventory: Sword, Shield ×1, Fire,
// Torch), `persistence` [] (the wandlock 480,560 shut). Per holding, the arm flags are cleared and set to exactly the
// holding; every other item (Torch, keys, seals) is the fixture's. `boot` is replaced by the scenario's.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;

const { restoreRequest } = await import(join(R, 'scripts/procgen/seedlingSolveRequestCodec.js'));
const { createRunForStaging } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, gameVisibleTape, inventorySlotsFor } = await M('tapeFormat.js');
const { twoPassSolve } = await M('twoPassSolve.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SETS = l25Sets(R);
const SOURCE = SETS.deliveredSource;
const fx = JSON.parse(gunzipSync(readFileSync(join(R, 'frontend/modules/seedlingDemo/fixtures/hammer-bk2-approach-order/leg873-l39-l40-bk2-request.json.gz'))));
const REQ = restoreRequest(fx.requests[0].request);

const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
export const HOLD = {
    naked: {},                                             // ∅: no arm, no Shield ×1, no Fire
    shf: { hasShield: true, hasFire: true },               // Shield ×1 + Fire: the closure diff's other no-arm states
    sword: { hasSword: true, hasShield: true, hasFire: true },  // arm control: the fixture's own (Sword ×1, Shield ×1, Fire)
};
export function stagingFor(hold, boot, persistence = []) {
    const st = REQ.staging;
    const items = { ...st.seam.items };
    for (const f of ARM_FLAGS) items[f] = false;
    Object.assign(items, HOLD[hold]);
    return { ...st, boot, persistence, equips: [], seam: { ...st.seam, items }, inventory_slots: inventorySlotsFor(items) };
}
const T = 16;
const tile = (x, y) => ({ x: x * T, y: y * T });
// Scenarios. `boot` px (top-left of the player's tile; the arrival's own for doors), goal for the solver, and `dst` tiles /
// `exitOk` for the verdict. The gated sides are from the P2 grid (l40map.mjs): bottleneck (x,y) and the move entering it.
export const SCN = {
    // puncher@128,624 (spawn (8,39), resting (8,39),(11,42)); Totem Part 160,640 = tile (10,40) in r39c9
    'tot-door':  { boot: { level: 40, x: 480, y: 896 }, goals: [{ kind: 'collect-placement', placement: { x: 160, y: 640 } }], gate: '(11,42) W', item: [10, 40], itemTag: 25 },
    // the round trip: L39 arrival → the Totem → back out of the L39 door (the item cleared AND the level 39 reached)
    'tot-rt':    { boot: { level: 40, x: 480, y: 896 }, goals: [], gate: '(11,42) W, then out E (free)', item: [10, 40], itemTag: 25, exitOk: true, exitTo: 39, dst: [[30, 57]] },
    // THROUGH the puncher's room: k (16,42) → (11,42) W → m → (8,39) N (P2: FREE from m) → i (8,33)
    'k-i':       { boot: { level: 40, ...tile(16, 42) }, goals: [], gate: '(11,42) W then (8,39) N', dst: [[8, 33], [8, 32]] },
    'tot-e':     { boot: { level: 40, ...tile(16, 42) }, goals: [{ kind: 'collect-placement', placement: { x: 160, y: 640 } }], gate: '(11,42) W', item: [10, 40], itemTag: 25 },
    'tot-n':     { boot: { level: 40, ...tile(8, 33) }, goals: [{ kind: 'collect-placement', placement: { x: 160, y: 640 } }], gate: '(8,39) S', item: [10, 40], itemTag: 25 },
    // r26c13 -> L39: g room (arrival from r23c29 at (26,27)) west through h, south down i, through m, east along row 42 to the door
    'g-l39':     { boot: { level: 40, ...tile(26, 27) }, goals: [{ kind: 'reach-exit', exit: { x: 480, y: 912 } }], gate: '(8,39) S', exitOk: true, exitTo: 39 },
    'i-l39':     { boot: { level: 40, ...tile(8, 33) }, goals: [{ kind: 'reach-exit', exit: { x: 480, y: 912 } }], gate: '(8,39) S', exitOk: true, exitTo: 39 },
    // bob@192,480 (spawn (12,30), resting (12,30),(8,30),(9,30)): i north, row 30 east into g
    'b192-e':    { boot: { level: 40, ...tile(8, 31) }, goals: [], gate: '(8,30) N, (9,30) E, (12,30) E', dst: [[15, 29], [15, 30], [16, 29], [16, 30], [15, 27], [16, 27]] },
    // the ER pair's own end: on through g to a g pit's fallthrough (control@224,432 → L43)
    'i-l43':     { boot: { level: 40, ...tile(8, 31) }, goals: [], gate: '(8,30) N, (9,30) E, (12,30) E', exitOk: true, exitTo: 43, dst: [] },
    // the whole ER chain: the L39 arrival → row 42 west → the puncher's room (11,42) W → (8,39) N → i → row 30 E past
    // bob@192,480 → g → a pit → L43 (closure pair level_39__r0c9 → level_43__r13c7, and L19's in ER)
    'door-l43':  { boot: { level: 40, x: 480, y: 896 }, goals: [], gate: '(11,42) W; (8,30) N, (9,30) E, (12,30) E', exitOk: true, exitTo: 43, dst: [] },
    // the corridor bobs: bob@736,752 (46,47), bob@736,800 (46,50); Chest (880,816) = tile (55,51)
    'chest-k':   { boot: { level: 40, ...tile(46, 43) }, goals: [{ kind: 'collect-placement', placement: { x: 880, y: 816 } }], gate: '(46,47) S, (46,50) S', item: [55, 51], itemTag: 13 },
    'chest-door':{ boot: { level: 40, x: 480, y: 896 }, goals: [{ kind: 'collect-placement', placement: { x: 880, y: 816 } }], gate: '(46,47) S, (46,50) S', item: [55, 51], itemTag: 13 },
    'c752-s':    { boot: { level: 40, ...tile(46, 43) }, goals: [], gate: '(46,47) S', dst: [[46, 48], [46, 49]] },
    'c800-s':    { boot: { level: 40, ...tile(46, 48) }, goals: [], gate: '(46,50) S', dst: [[46, 51], [46, 52], [46, 53], [47, 53]] },
    'c800-n':    { boot: { level: 40, ...tile(47, 53) }, goals: [], gate: '(46,50) N', dst: [[46, 48], [46, 49]] },
    // after both corridor bobs: q (47,53) to the Chest stance (the BobSoldier's pocket)
    'chest-q':   { boot: { level: 40, ...tile(47, 53) }, goals: [{ kind: 'collect-placement', placement: { x: 880, y: 816 } }], gate: 'none (past both bobs)', item: [55, 51], itemTag: 13 },
    // through both corridor bobs to q (the Chest's sub-region r51c46), from k
    'cq-s':      { boot: { level: 40, ...tile(46, 43) }, goals: [], gate: '(46,47) S, (46,50) S', dst: [[46, 52], [46, 53], [47, 53]] },
    'c752-n':    { boot: { level: 40, ...tile(46, 49) }, goals: [], gate: '(46,47) N', dst: [[46, 44], [46, 43], [46, 42]] },
};
const tapeName = (scn, hold, tag = '') => `${scn}.${hold}${tag}`;

export function metaFor(scn) {
    const S = SCN[scn];
    return { level: 40, dst: S.dst ?? (S.item ? [S.item] : []), exitOk: !!S.exitOk, exitTo: S.exitTo ?? null, item: S.item ?? null, itemTag: S.itemTag ?? null, gate: S.gate };
}

if (arg('solve')) {
    const dir = arg('solve'); mkdirSync(dir, { recursive: true });
    for (const scn of arg('scn').split(',')) for (const hold of (arg('hold') ?? Object.keys(HOLD).join(',')).split(',')) {
        const S = SCN[scn];
        const staging = stagingFor(hold, S.boot);
        const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, SOURCE);
        const t0 = Date.now();
        try {
            const solved = await twoPassSolve({ makeRun, goals: S.goals, name: `${scn}-${hold}`, boot: staging.boot, persistence: staging.persistence, log: () => {} });
            const run = makeRun(solved.persistence);
            const eq = new Map((solved.out.equips ?? []).map((e) => [e.t, e.slot]));
            solved.out.perTick.forEach((k, t) => { if (eq.has(t)) run.equipNow(eq.get(t)); run.advance(k); });
            const tape = buildStagedTape({ staging: { ...staging, persistence: solved.persistence, equips: solved.out.equips ?? [] }, perTick: solved.out.perTick, name: tapeName(scn, hold) });
            writeFileSync(join(dir, `${tapeName(scn, hold)}.tape.json`), JSON.stringify(tape));
            writeFileSync(join(dir, `${tapeName(scn, hold)}.meta.json`), JSON.stringify(metaFor(scn)));
            console.log('SOLVE', JSON.stringify({ scn, hold, ok: true, ticks: solved.out.perTick.length, equips: solved.out.equips ?? [], modelHits: run.playerHits?.length ?? null, end: { level: run.level, x: run.state.x, y: run.state.y }, ms: Date.now() - t0 }));
        } catch (e) {
            console.log('SOLVE', JSON.stringify({ scn, hold, ok: false, ms: Date.now() - t0, refusal: String(e.message).slice(0, 900) }));
        }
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
    takeBoxLockOrExit({ name: 'rules-l40-pinned-witness', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
    let proved = false;
    const names = arg('tapes') === 'ALL' ? readdirSync(dir).filter((f) => f.endsWith('.tape.json')).map((f) => f.slice(0, -10)).filter((n) => !process.argv.includes('--skip-played') || !existsSync(join(dir, `${n}.game1.json`))) : arg('tapes').split(',');
    const repBase = Number(arg('rep-base') ?? 0);
    for (const name of names) for (let rep = 1 + repBase; rep <= repeat + repBase; rep++) {
        const file = join(dir, `${name}.tape.json`);
        if (!existsSync(file)) { console.log('ROW', JSON.stringify({ tape: name, skipped: 'no tape' })); continue; }
        const tape = parseTape(readFileSync(file, 'utf8'));
        const meta = JSON.parse(readFileSync(join(dir, `${name}.meta.json`), 'utf8'));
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
            let lastT = -1; let status; let maxHits = 0; let slotsSeen = null;
            for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                status = JSON.parse(await call(page, 'botStatus'));
                if (status.error) throw new Error(status.error);
                if (!slotsSeen && status.inventory_slots?.length) slotsSeen = status.inventory_slots;
                maxHits = Math.max(maxHits, status.hits ?? 0);
                if ((status.hits_timer > 0 || status.drown_timer > 0) && contacts.at(-1)?.t !== status.tick) contacts.push({ t: status.tick, level: status.level, x: Math.round(status.x), y: Math.round(status.y), hits_timer: status.hits_timer, drown_timer: status.drown_timer, hits: status.hits });
                if (Number.isInteger(status.tick) && status.tick !== lastT) {
                    lastT = status.tick;
                    const mob = JSON.parse(await call(page, 'botMobiles'));
                    const bodies = (mob.mobiles ?? []).filter((r) => /Bob|Puncher|Spinner|Soldier|Explosion|Turret|Ice/.test(r.cls));
                    samples.push({ t: status.tick, level: status.level, x: +status.x.toFixed(2), y: +status.y.toFixed(2), hits: status.hits, ht: status.hits_timer,
                        bodies: bodies.filter((r) => Math.hypot(r.x - status.x, r.y - status.y) < 140).map((r) => ({ c: r.cls.split('::').pop(), x: +r.x.toFixed(1), y: +r.y.toFixed(1) })) });
                }
                if (status.finished) break;
                await page.waitForTimeout(5);
            }
            const drained = JSON.parse(await call(page, 'botDrain'));
            const ticks = drained?.ticks ?? [];
            const end = ticks.at(-1) ? { level: ticks.at(-1).level, x: ticks.at(-1).x, y: ticks.at(-1).y } : null;
            // goal: the item collected (the tape ends on its pickup: the end within 12 px of the item tile's centre),
            // or the end inside a destination tile, or (exitOk) the level changed
            const inDst = end && end.level === 40 && meta.dst.some(([cx, cy]) => Math.abs(end.x - (cx * 16 + 8)) <= 12 && Math.abs(end.y - (cy * 16 + 8)) <= 12);
            const cleared = status.persistence_cleared ?? [];
            // an item scenario: the item's own persistence tag cleared on this page (the AP item picked up)
            const gotItem = meta.itemTag != null && cleared.some((c) => c.level === 40 && c.tag === meta.itemTag);
            const atGoal = meta.itemTag != null && meta.exitTo != null ? gotItem && end?.level === meta.exitTo : meta.itemTag != null ? gotItem : !!(inDst || (meta.exitOk && end && end.level !== 40 && (meta.exitTo == null || end.level === meta.exitTo)));
            const row = { tape: name, rep, page: PAGE, atGoal, finished: !!status.finished, obs: ticks.length, tick_count: tape.tick_count, end,
                hits: status.hits ?? null, maxHits, cleared, contactTicks: contacts.length, firstContact: contacts[0] ?? null, slots: slotsSeen, gate: meta.gate,
                verdict: status.finished && atGoal && contacts.length === 0 && maxHits === 0 ? 'GAME YES' : 'GAME NO' };
            console.log('ROW', JSON.stringify(row));
            writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row, finalStatus: status, contacts, samples, ticks: ticks.map((o) => [o.level, +o.x.toFixed(2), +o.y.toFixed(2)]) }));
        } catch (e) {
            console.log('ROW', JSON.stringify({ tape: name, rep, error: String(e.message).split('\n')[0] }));
        } finally { await page.close(); }
    }
    await browser.close();
}
