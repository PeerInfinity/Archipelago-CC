#!/usr/bin/env node
// rules-bulb-knockback-witness: can the player control where L74's Bulb dies (or make it drown), leaving r2c2 for the
// L75 door (r8c1, teleporter@16,144) WITHOUT the Dark Suit?
//
// A line = holdings + a start (the route's own Darkshield prefix, or a staged boot) + a PROGRAM of steps, run closed loop
// on the production model (`createRunForStaging` = levelRun, the engine the survey uses; no hand stepper). Every line is
// judged on the model, and the model-clean ones (and representative refusals) are then played on the GAME (--play).
//
//   node kb.mjs --model=<dir> --lines=<file.json> [--only=a,b] [--trace]   author each line closed loop, write <dir>/<name>.tape.json
//   node kb.mjs --play=<dir> --tapes=a,b [--repeat=2]                       fresh page per tape (takes the box lock)
//
// Steps (each walks/acts until done, bounded by `max`):
//   {to:[x,y], hold:[keys], tol, max}     drive the arrow keys toward pixel (x,y) (both axes at once), plus `hold` keys
//   {path:[[x,y],…], hold, tol}          several `to`s
//   {keys:[…], n}                         hold exactly these keys n ticks
//   {wait:n}                              stand n ticks
//   {until:<cond>, keys:[…], max}         hold keys until cond: 'bulbGone' | 'bulbNear:<px>' | 'bulbX<…' | 'bulbX>…' |
//                                         'bulbY<…' | 'bulbY>…' | 'bulbHit' (hits>0) | 'pX<…' | 'pY>…' (the player) | 'level75'
//   {equip:'sword'|'fire'|'wand'|'spear'} select that item as primary (slot index from the staging's fresh slot array)
//   {door:true}                           hold `down` until the run is in L75 (max 120)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;

const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, gameVisibleTape, heldKeysAt, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');

const BOOT = parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8'));
const PREFIX = parseTape(readFileSync(join(HERE, 'staging/route-to-darkshield.tape.json'), 'utf8'));
const SETS = l25Sets(R);
const SOURCE = SETS.deliveredSource;

// Holdings. `route` = step 195's own items (Sword ×2, Spear, Wand, Fire, Shield ×1, no suit, no Dark Shield).
// `<arm>` keeps the route's NON-arm items (Shield ×1, Swim, Feather, Torch) and Fire, and sets the arm flags to that arm.
// `naked` = no arm, no Fire, no Shield. No holdings here has the Dark Suit.
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit'];
export const HOLD = {
    route: null,
    shield2: { hasDarkShield: true, hasFire: true },
    sword: { hasSword: true, hasDarkSword: true, hasFire: true },
    sword1: { hasSword: true, hasFire: true },
    spear: { hasSpear: true, hasFire: true },
    wand: { hasWand: true, hasFire: true },
    none: { hasFire: true },
    shieldonly: {},                        // Shield ×1 only (no arm, no Fire)
    naked: { hasShield: false },
};
// The same arms WITHOUT Shield ×1 (Fire kept): the AP row admits Sword / Spear / Wand with no shield at all.
for (const a of ['sword', 'sword1', 'spear', 'wand', 'none']) HOLD[`${a}-noshield`] = { ...HOLD[a], hasShield: false };
export function stagingFor(hold, boot = null) {
    const st = stagingFromTape(BOOT);
    const items = { ...st.seam.items };
    if (HOLD[hold]) { for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[hold]); }
    return { ...st, ...(boot ? { boot } : {}), seam: { ...st.seam, items } };
}

function author(L) {
    // prefix 'route': the route's own Darkshield line (it kills both LavaRunners with the sword). Under `route-noshield`
    // the same inputs replay with Shield ×1 removed (the prefix never bumps a body with the shield: checked per run below).
    let staging;
    if (L.prefix === 'route') {
        const st = stagingFromTape(PREFIX);
        if (L.hold === 'route-noshield') staging = { ...st, seam: { ...st.seam, items: { ...st.seam.items, hasShield: false } } };
        else if (L.hold === 'route') staging = st;
        else throw new Error('the route prefix takes the route holdings (or route-noshield) only');
    } else staging = stagingFor(L.hold, L.boot);
    const run = createRunForStaging(staging, SOURCE);
    const slots = inventorySlotsFor(staging.seam.items);
    const keys = []; const equips = []; const trail = [];
    const bulb = () => (run.entities('chasers') ?? []).find((b) => b.tag === 'bulb');
    const B = () => { const b = bulb(); return b ? { x: b.x, y: b.y, hits: b.hits, ht: b.hitsTimer ?? null, X: !!b.destroy, D: !!b.dying } : null; };
    let contacts = 0; let firstContact = null; let lastHits = 0;
    let bulbFate = null;
    const tick = (k) => {
        keys.push(new Set(k)); run.advance(new Set(k));
        const b = B();
        const drown = run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning);
        const newHit = run.playerHits.length > lastHits; lastHits = run.playerHits.length;
        if (newHit || drown) { contacts++; if (!firstContact) firstContact = { t: keys.length - 1, id: newHit ? run.playerHits.at(-1).id : null, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)], src: newHit ? run.playerHits.at(-1).source : 'drown', bulb: b && [+b.x.toFixed(1), +b.y.toFixed(1)] }; }
        if (!bulbFate && b && (b.X || b.D || b.hits >= 1)) bulbFate = { t: keys.length - 1, how: b.X && !b.D ? 'drowned/destroyed' : 'killed', at: [+b.x.toFixed(1), +b.y.toFixed(1)], tile: [Math.floor(b.x / 16), Math.floor(b.y / 16)] };
        if (!bulbFate && !b && keys.length > 1) bulbFate = { t: keys.length - 1, how: 'removed' };
        trail.push(`${keys.length - 1} L${run.level} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${b ? `B(${b.x.toFixed(1)},${b.y.toFixed(1)} h${b.hits} ht${b.ht ?? '?'}${b.X ? ' X' : ''}${b.D ? ' D' : ''})` : 'B-'} ${(run.entities('chasers') ?? []).filter((c) => c.tag !== 'bulb' && !c.destroy).map((c) => `${c.tag[0]}(${c.x.toFixed(0)},${c.y.toFixed(0)})`).join('')} ${k.join('+')}${newHit ? ' HIT:' + run.playerHits.at(-1).source : ''}${drown ? ' DROWN' : ''}`);
    };
    if (L.prefix === 'route') for (let i = 0; i < PREFIX.tick_count; i++) tick([...heldKeysAt(PREFIX, i)]);
    const prefixTicks = keys.length;
    const prefixEnd = { x: +run.state.x.toFixed(2), y: +run.state.y.toFixed(2), lrLive: (run.entities('chasers') ?? []).filter((c) => c.tag === 'lavarunner' && !c.destroy).length, bumps: (run.shieldBumps ?? []).filter((b) => b.shoved).length };
    const startLevel = run.level;
    // the r2c2 LavaRunner (spawn @24,56): live while not destroyed and not dying
    const lrLive = () => (run.entities('chasers') ?? []).find((c) => c.tag === 'lavarunner' && c.id?.includes('24,56') && !c.destroy && !c.dying && (c.hits ?? 0) < 2);
    const dirTo = (x, y) => { const dx = x - run.state.x; const dy = y - run.state.y; return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); };
    const cond = (c) => {
        const b = B();
        if (c === 'bulbGone') return !b || b.X || b.D || b.hits >= 1;
        if (c === 'bulbHit') return !!b && b.hits > 0;
        let m;
        if ((m = /^p([XY])([<>])(-?[\d.]+)$/.exec(c))) { const v = m[1] === 'X' ? run.state.x : run.state.y; return m[2] === '<' ? v < +m[3] : v > +m[3]; }
        if (c === 'level75') return run.level === 75;
        const lr = lrLive();
        if (c === 'lrGone') return !lr;
        if ((m = /^lrNear:(\d+)$/.exec(c))) return !!lr && Math.hypot(lr.x - run.state.x, lr.y - run.state.y) <= +m[1];
        if (!b) return false;
        if ((m = /^bulbNear:(\d+)$/.exec(c))) return Math.hypot(b.x - run.state.x, b.y - run.state.y) <= +m[1];
        if ((m = /^bulb([XY])([<>])(-?[\d.]+)$/.exec(c))) { const v = m[1] === 'X' ? b.x : b.y; return m[2] === '<' ? v < +m[3] : v > +m[3]; }
        throw new Error(`cond ${c}`);
    };
    const drive = ([tx, ty], hold = [], tol = 0.75, max = 400, swing = 0) => {
        for (let i = 0; i < max; i++) {
            if (run.level !== startLevel) return true;
            const dx = tx - run.state.x; const dy = ty - run.state.y;
            if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return true;
            const k = [...hold];
            if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left');
            if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
            if (swing && i % swing === 0) k.push('primary');
            tick(k);
        }
        return false;
    };
    let ok = true; let blind = false;
    for (const s of L.steps) {
        if (blind && !s.blind) throw new Error('only blind steps may follow a blind step');
        if (run.level !== startLevel) break;
        if (s.to) ok = drive(s.to, s.hold, s.tol, s.max, s.swing) && ok;
        else if (s.path) for (const p of s.path) ok = drive(p, s.hold, s.tol, s.max, s.swing) && ok;
        else if (s.until) { let i = 0; for (; i < (s.max ?? 600) && !cond(s.until); i++) tick(s.keys ?? []); if (!cond(s.until)) ok = false; }
        // {strike:'lr'|'bulb', reach, max, every}: stand; when the target is within reach, face it (one tick) and press
        // primary; repeat (every `every` ticks) until it is gone or `max` ticks pass.
        else if (s.strike) {
            const tgt = () => (s.strike === 'lr' ? lrLive() : (cond('bulbGone') ? null : bulb()));
            let last = -99;
            for (let i = 0; i < (s.max ?? 600) && tgt(); i++) {
                const t = tgt();
                if (Math.hypot(t.x - run.state.x, t.y - run.state.y) <= (s.reach ?? 16) && i - last >= (s.every ?? 12)) { const d = dirTo(t.x, t.y); tick([d]); tick([d, 'primary']); last = i; }
                else tick(s.keys ?? []);
            }
            if (tgt()) ok = false;
        }
        else if (s.keys) for (let i = 0; i < (s.n ?? 1); i++) tick(s.keys);
        // {blind:[[keys…], n], …]}: append raw inputs WITHOUT stepping the model (used only where the model refuses the
        // mechanic, e.g. a wand shot reaching a chaser: `wandShotChaserBodies` OFF). The line is then judged by the game only.
        else if (s.blind) { blind = true; for (const [k, n] of s.blind) for (let i = 0; i < n; i++) keys.push(new Set(k)); }
        else if (s.wait) for (let i = 0; i < s.wait; i++) tick([]);
        else if (s.equip) {
            const slot = slots.indexOf(INVENTORY_ITEM_IDS[s.equip]);
            if (slot < 0) throw new Error(`${L.name}: ${s.equip} not held (slots ${slots})`);
            equips.push({ t: keys.length, slot }); run.equipNow(slot);
        } else if (s.door) { for (let i = 0; i < 160 && run.level === startLevel; i++) tick(['down']); }
        else throw new Error(`step ${JSON.stringify(s)}`);
    }
    for (let i = 0; i < (L.tail ?? 0); i++) tick([]);
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    const verdict = blind ? 'MODEL-REFUSED (blind tail: game only)' : run.level === 75 && contacts === 0 ? 'MODEL-CLEAN' : (run.level !== 75 ? 'MODEL-NO (not at L75)' : 'MODEL-NO (contact)');
    return { tape, trail, row: { line: L.name, hold: L.hold, family: L.family, verdict, ticks: keys.length, prefixTicks, prefixEnd, slots, equips,
        end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) }, hits: run.playerHits.length, contacts, firstContact, bulbFate,
        bulbEnd: B() && { x: +B().x.toFixed(1), y: +B().y.toFixed(1), hits: B().hits }, tileWrites: (run.tileWrites ?? []).filter?.((w) => w.level === 74)?.slice(0, 4) ?? null, stepsOk: ok } };
}

if (arg('model')) {
    const dir = arg('model'); mkdirSync(dir, { recursive: true });
    const lines = JSON.parse(readFileSync(arg('lines'), 'utf8'));
    const only = arg('only')?.split(',');
    for (const [name, L] of Object.entries(lines)) {
        if (only && !only.includes(name)) continue;
        try {
            const { tape, trail, row } = author({ name, ...L });
            if (arg('write') !== 'no') writeFileSync(join(dir, `${name}.tape.json`), JSON.stringify(tape));
            console.log('MODEL', JSON.stringify(row));
            if (process.argv.includes('--trace')) console.log(trail.slice(row.prefixTicks).join('\n'));
        } catch (e) { console.log('MODEL', JSON.stringify({ line: name, error: String(e.stack).slice(0, 600) })); }
    }
}
export { author };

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
    takeBoxLockOrExit({ name: 'rules-bulb-knockback-witness', kind: 'browser' });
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
                        const bodies = (mob.mobiles ?? []).filter((r) => /LavaRunner|Bulb/.test(r.cls)).map((r) => `${r.cls.split('::').pop()}(${r.x.toFixed(1)},${r.y.toFixed(1)})${r.destroy ? 'X' : ''}`);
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
                    verdict: status.finished && end?.level === 75 && contacts.length === 0 && maxHits === 0 ? 'GAME YES' : 'GAME NO' };
                console.log('ROW', JSON.stringify(row));
                writeFileSync(join(dir, `${name}.game${rep}.json`), JSON.stringify({ row, contacts, samples, ticks: ticks.map((o) => [o.level, +o.x.toFixed(2), +o.y.toFixed(2)]) }));
            } catch (e) {
                console.log('ROW', JSON.stringify({ tape: name, rep, error: String(e.message).split('\n')[0] }));
            } finally { await page.close(); }
        }
    }
    await browser.close();
}
