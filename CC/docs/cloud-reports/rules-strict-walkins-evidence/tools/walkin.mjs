#!/usr/bin/env node
// rules-strict-walkins: play one walk-in row on the wasm game (p4h) and report the event's flag, tick by tick.
//
//   node walkin.mjs --row=<row> --arm=<arm> [--set=delivered|vanilla] [--pages=2] [--pixels --shot=<png>] [--out=<dir>]
//   (with --pixels, --shot is taken on the poll that first sees the flag cleared, else when the tape finishes)
//   node walkin.mjs --list
//
// Boot: the REAL arrival of the near region (the door whose landing is that region's entrance: `{level, x: playerx,
// y: playery}`, exactly what `Teleporter.as:110` / the stairs pass to `new Game`). Grants: the row's minimal holding.
// Persistence: []: the event's flag is NOT cleared, nothing else is staged. `--set=delivered` loads the AP-delivered
// level set (seedling_playthrough AP_1's placement: every chest is an `APChest`, `Game.as:2335`); `vanilla` plays the
// built-in rooms. Each page is FRESH. The player is polled every ~15 ms: the first status whose
// `persistence_cleared` holds `{level, tag}` gives the clear tick and the player's position; the drained per-tick trail
// gives every cell the player stood in (tile = floor(x/16), floor((y+1)/16): `Player.as:434` checks (x, y + 1)), and
// its owner from the committed sub-region partition.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const arg = (k, d = null) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const flag = (k) => process.argv.includes(`--${k}`);
const { parseTape, PIN_NAMES } = await import(join(R, 'frontend/modules/seedlingDemo/tapeFormat.js'));

/** Hand-authored arms: `segs` = [[keys[], ticks], …] played in order. */
export const ROWS = JSON.parse(readFileSync(new URL('./rows.json', import.meta.url), 'utf8'));

export function tapeFor(row, armName) {
    const arm = row.arms[armName];
    if (!arm) throw new Error(`row ${row.id}: no arm ${armName}; know ${Object.keys(row.arms)}`);
    const inputs = [];
    let t = 0;
    for (const [keys, n] of arm.segs) {
        for (const key of keys) inputs.push({ key, from: t, to: t + n });
        t += n;
    }
    const grants = arm.grants ?? row.grants;
    return parseTape({
        tape_version: 8, game: 'seedling', name: `walkin-${row.id}-${armName}`, description: `rules-strict-walkins ${row.id} ${armName}`,
        boot: { level: row.level, x: (arm.boot ?? row.boot).x, y: (arm.boot ?? row.boot).y }, noclip: false, noDamage: false, noHazards: [],
        grants: grants.length ? [{ level: row.level, items: grants }] : [], persistence: [], equips: arm.equips ?? [], pins: [...PIN_NAMES],
        save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 1, split: false }, seam: {}, tick_count: t, inputs,
    });
}

const PART = JSON.parse(readFileSync(join(R, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
const PT = Object.values(PART.atlases).find((a) => a.atlas === 'seedling-playthrough.json');
export function ownerOf(level, tx, ty) {
    const r = PT.regions[`level_${level}`];
    if (!r) return '?';
    const ch = r.rows[ty - r.origin[1]]?.[tx - r.origin[0]];
    if (!ch || ch === '.') return '-';
    return r.sub_regions[PART.alphabet.indexOf(ch)];
}
export const cellOf = (x, y) => [Math.floor(x / 16), Math.floor((y + 1) / 16)];

if (flag('list')) { for (const r of ROWS) console.log(r.id, `L${r.level}`, r.near, '->', r.far, Object.keys(r.arms).join(',')); process.exit(0); }

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
    const row = ROWS.find((r) => r.id === arg('row'));
    if (!row) throw new Error(`no row ${arg('row')}`);
    const armName = arg('arm');
    const tape = tapeFor(row, armName);
    const out = arg('out');
    if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, `${row.id}-${armName}.tape.json`), JSON.stringify(tape, null, 1)); }
    const { chromium } = await import('playwright');
    const { HEADLESS_LOGIC_ONLY_ARGS, HEADLESS_WEBGPU_ARGS } = await import(join(R, 'scripts/procgen/headlessChromium.js'));
    const { assertLogicOnlyChannel } = await import(join(R, 'scripts/procgen/seedlingChannel.js'));
    const { takeBoxLockOrExit } = await import(join(R, 'scripts/procgen/boxLock.js'));
    const { gameVisibleTape } = await import(join(R, 'frontend/modules/seedlingDemo/tapeFormat.js'));
    const pixels = flag('pixels');
    const setName = arg('set', 'delivered');
    let chunks = [];
    if (setName === 'delivered') {
        const { planLevelSetChunks } = await import(join(R, 'frontend/modules/seedlingDemo/levelSetValidator.js'));
        const { l25Sets } = await import(join(R, 'frontend/modules/seedlingDemo/fidelityL25ApItem.js'));
        chunks = planLevelSetChunks(l25Sets(R).delivered).chunks;
    }
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
    const HOST = `http://localhost:${process.env.SEEDLING_PORT || '8000'}`;
    takeBoxLockOrExit({ name: `rules-strict-walkins ${row.id} ${armName}`, kind: 'browser' });
    const browser = await chromium.launch({ args: pixels ? HEADLESS_WEBGPU_ARGS : HEADLESS_LOGIC_ONLY_ARGS });
    const call = (page, n, a) => page.evaluate(([name, x]) => String(x === undefined ? window.__swfBridge.game[name]() : window.__swfBridge.game[name](x)), [n, a]);
    const until = async (page, fn, ms) => { for (const t0 = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout'); await page.waitForTimeout(100); } };
    const pages = Number(arg('pages', '2'));
    const want = (c) => Number(c.level) === row.level && Number(c.tag) === row.tag;
    let allYes = true;
    for (let p = 0; p < pages; p++) {
        const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
        const logs = [];
        page.on('pageerror', (e) => logs.push(e.message));
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await until(page, () => page.evaluate(() => !!window.__runtimeReady), 180000);
            await page.click('#btn-start');
            await until(page, () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000);
            if (!pixels) await assertLogicOnlyChannel(page);
            for (const c of chunks) { const a = await call(page, 'botLoadLevels', JSON.stringify(c)); if (a !== 'ok' && c === chunks.at(-1)) throw new Error(`botLoadLevels ${a}`); }
            const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
            let st;
            let clear = null;
            let preCleared = null;
            const trail = [];
            const mob = [];
            let lastMobT = -100;
            for (const t0 = Date.now(); Date.now() - t0 < 10 * 60 * 1000;) {
                st = JSON.parse(await call(page, 'botStatus'));
                if (st.error) throw new Error(st.error);
                if (preCleared === null && st.arm?.armed_at >= 0) preCleared = (st.persistence_cleared ?? []).filter(want).length > 0;
                if (!clear && (st.persistence_cleared ?? []).some(want)) {
                    clear = { tick: st.tick, x: st.x, y: st.y, cell: cellOf(st.x, st.y), level: st.level };
                    if (pixels && arg('shot')) { mkdirSync(dirname(arg('shot')), { recursive: true }); await page.screenshot({ path: arg('shot') }); }
                }
                if (flag('mobiles') && Number.isInteger(st.tick) && st.tick >= lastMobT + 10) {
                    lastMobT = st.tick;
                    const m = JSON.parse(await call(page, 'botMobiles'));
                    mob.push([st.tick, Math.round(st.x), Math.round(st.y), (m.mobiles ?? []).filter((r) => /Enemies::/.test(r.cls) && !r.destroy).map((r) => `${r.cls.split('::').pop()}(${Math.round(r.x)},${Math.round(r.y)})`).join(' ')]);
                }
                if (st.finished) break;
                await page.waitForTimeout(15);
            }
            if (pixels && arg('shot') && !clear) { mkdirSync(dirname(arg('shot')), { recursive: true }); await page.screenshot({ path: arg('shot') }); }
            const drained = JSON.parse(await call(page, 'botDrain'));
            for (const o of drained.ticks ?? []) trail.push(o);
            const owners = [];
            const cells = [];
            for (const o of trail) {
                if (o.level !== row.level) { const k = `L${o.level}`; if (owners.at(-1) !== k) owners.push(k); continue; }
                const [cx, cy] = cellOf(o.x, o.y);
                const k = `${cx},${cy}`;
                if (cells.at(-1)?.k !== k) cells.push({ k, t: o.t, owner: ownerOf(row.level, cx, cy) });
                const ow = ownerOf(row.level, cx, cy);
                if (owners.at(-1) !== ow) owners.push(ow);
            }
            const farBefore = clear ? cells.filter((c) => c.t <= clear.tick && c.owner === row.far).map((c) => c.k) : null;
            const farAfter = cells.filter((c) => c.owner === row.far).map((c) => `${c.k}@${c.t}`);
            const res = {
                row: row.id, arm: armName, set: setName, page: p + 1, page_name: PAGE, finished: !!st.finished, tick_count: tape.tick_count,
                obs: trail.length, hits: st.hits ?? null, dead_frames: st.dead_frames, items: st.items, slots: st.inventory_slots, primary: st.primary,
                flag: `${row.level}:${row.tag}`, cleared_at_boot: preCleared, cleared: !!clear, clear,
                far_before_clear: farBefore, far_cells: farAfter.slice(0, 12),
                end: trail.at(-1) ? { level: trail.at(-1).level, x: trail.at(-1).x, y: trail.at(-1).y, cell: cellOf(trail.at(-1).x, trail.at(-1).y) } : null,
                owners_walked: owners.join('>'), cells: cells.map((c) => `${c.k}[${c.owner}]@${c.t}`).join(' '),
                mobiles: mob.length ? mob : undefined, cleared_all: (st.persistence_cleared ?? []).filter((c) => Number(c.level) === row.level), pageerrors: logs.slice(0, 3),
            };
            console.log('ROW', JSON.stringify(res));
            if (out) writeFileSync(join(out, `${row.id}-${armName}-${setName}-p${p + 1}.json`), JSON.stringify({ ...res, trail: trail.map((o) => [o.t, o.level, o.x, o.y]) }));
            if (!clear) allYes = false;
        } catch (e) {
            console.log('ROW', JSON.stringify({ row: row.id, arm: armName, page: p + 1, error: String(e.message).split('\n')[0], logs: logs.slice(0, 3) }));
            allYes = false;
        } finally { await page.close(); }
    }
    await browser.close();
    console.log(allYes ? 'CLEARED ON EVERY PAGE' : 'NOT CLEARED ON EVERY PAGE');
}
