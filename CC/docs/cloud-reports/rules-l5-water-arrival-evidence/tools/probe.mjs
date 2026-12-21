#!/usr/bin/env node
/**
 * rules-l5-water-arrival — THE GAME WITNESS. Every arm of `l5arms.ARMS`, on every variant it names, on FRESH app pages
 * (`seedling_playthrough` AP_1 by `?rules=`, the wasm page the preset names; the app's OWN delivery of the level set).
 *
 * A candidate is mounted by serving a SCRATCH COPY of the committed patch table (`l5arms.scratchPatchModule`: the
 * committed file's text with the candidate's `tileRow`s appended to `SEEDLING_SET_PATCHES`) in place of
 * `seedlingDemo/seedlingSetPatches.js`, by a Playwright route — the committed table is not edited. The copy the page
 * got is written under `<out>/scratch-table/`. CONTROL per page: the delivered set is READ BACK, its L5 room must hold
 * exactly the candidate's cells (and today's cells where the candidate does not touch), and the game's mounted set
 * id must be that set's; a page that does not mount the candidate is a FAIL row, never a pass.
 *
 * Each arm's item is GRANTED as the AP item (`stateManagerProxy.addItemToInventory`) and waited into the game's flag
 * (the app holds the game's flags to the AP inventory). The tape plays through the page's game
 * (`botLoadTape`/`botStart`/`botDrain`); the model replays it on the records the game ran (`MATCH` or the first
 * differing tick; the model STOPS at an undeclared kill-lock clear, and the stream is then held to it up to there).
 *
 * Run: node probe.mjs [--host=http://localhost:8000] [--out=<dir>] [--only=<arm@cand>,…] [--pages=2]
 * @own-argv
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as A from './l5arms.mjs';

const REPO = A.REPO;
const PROC = (p) => import(join(REPO, 'scripts/procgen', p));
const { HEADLESS_LOGIC_ONLY_ARGS } = await PROC('headlessChromium.js');
const { assertLogicOnlyChannel } = await PROC('seedlingChannel.js');
const { takeBoxLockOrExit } = await PROC('boxLock.js');
const { FLASH_PANEL, clickPanelTab, createRoomPlay, slotBlockOf } = await PROC('seedlingRoomPlay.js');
const { isBootFault, startWasmGame, withBootRetry, bootRetriesLine } = await PROC('seedlingProbeBoot.js');
const SD = (p) => import(join(REPO, 'frontend/modules/seedlingDemo', p));
const { PIN_NAMES, parseTape, gameVisibleTape } = await SD('tapeFormat.js');
const { mountedRecordsOf } = await SD('wasmWalkTape.js');
const { levelSourceFromAtlas } = await SD('atlasSource.js');
const { runTape } = await SD('tapeRunner.js');

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).slice(k.length + 3);
for (const a of argv) {
    if (!/^--(host|out|only|pages)=/.test(a)) { console.error(`probe.mjs: unknown argument ${a}`); process.exit(2); }
}
const HOST = opt('host', 'http://localhost:8000').replace(/\/+$/, '');
const OUT = opt('out', '');
const ONLY = opt('only', '');
const PAGES = Number(opt('pages', '2'));
const RULES_PATH = './presets/seedling_playthrough/AP_1/AP_1_rules.json';
const PRESET = JSON.parse(readFileSync(join(REPO, 'frontend', RULES_PATH.slice(2)), 'utf8'));
const WASM_PAGE = slotBlockOf(PRESET, 'flash_panel')?.wasm ?? '';
if (!WASM_PAGE || !existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', WASM_PAGE))) {
    console.log(`SKIP: no wasm artifact ${JSON.stringify(WASM_PAGE)}`);
    process.exit(0);
}

const RUNS = A.ARMS.flatMap((a) => a.cands.map((c) => ({ arm: a, cand: c, id: `${a.id}@${c}` })))
    .filter((r) => !ONLY || ONLY.split(',').includes(r.id));
console.log(`PAGE: ${WASM_PAGE} · ${RUNS.length} run(s) × ${PAGES} fresh page(s)`);
if (OUT) mkdirSync(join(OUT, 'scratch-table'), { recursive: true });

/** The L5 cells a variant must hold: [x, y, tx] for every candidate cell of every variant (today's tx where untouched). */
const L5_TODAY = new Map(A.L5.layers[0].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
const WATCHED = [...new Set(Object.values(A.CANDIDATE_CELLS).flat().map((c) => c.join(',')))];
const expectFor = (cand) => WATCHED.map((k) => [k, A.CANDIDATE_CELLS[cand].some((c) => c.join(',') === k) ? A.TX.floor : L5_TODAY.get(k)]);
const l5CellsOf = (rec) => {
    const tiles = Object.values(rec?.layers ?? {}).filter((l) => l.name === 'tiles').flatMap((l) => l.tiles);
    return WATCHED.map((k) => [k, tiles.filter((t) => `${t[0]},${t[1]}` === k).map((t) => t[2])]);
};

takeBoxLockOrExit({ name: 'rules-l5-water-arrival probe.mjs', kind: 'browser' });
const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
let failed = 0;
const check = (label, ok, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failed += 1;
};

async function openApp(cand, grant) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const logs = [];
    page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
    page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
    const body = A.scratchPatchModule(cand);
    let served = 0;
    await page.route('**/modules/seedlingDemo/seedlingSetPatches.js*', (route) => {
        served += 1;
        return route.fulfill({ status: 200, contentType: 'text/javascript', body });
    });
    const rp = createRoomPlay({ page, wasmPage: WASM_PAGE, logs, name: 'l5water' });
    try {
        await page.goto(`${HOST}/frontend/?rules=${RULES_PATH}`, { waitUntil: 'domcontentloaded' });
        await rp.waitFor('rules loaded', () => page.evaluate(() => window.stateManagerProxy?.getStaticData?.()?.regions?.size > 0));
        await rp.installWatchers();
        await rp.waitFor('the flashPanel tab activated', () => clickPanelTab(page, FLASH_PANEL));
        await rp.waitFor('wasm iframe mounted', async () => page.frames().some((fr) => fr.url().includes(WASM_PAGE)));
        await startWasmGame(() => rp.gameFrame(), { logs });
        await assertLogicOnlyChannel(rp.gameFrame());
        await rp.waitForApLoad(180000);
        await rp.waitFor('the delivered set', () => page.evaluate(async () => {
            const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
            return !!p?.seedlingPlaybackSurface?.()?.wasm?.deliveredSet;
        }), 120000);
    } catch (e) {
        await page.close();
        throw e;
    }
    if (grant) {
        await page.evaluate(async (name) => {
            const { default: proxy } = await import('./modules/stateManager/stateManagerProxySingleton.js');
            await proxy.addItemToInventory(name);
        }, grant.item);
        await rp.waitFor(`${grant.item} in the game (${grant.flag})`, async () => {
            const st = JSON.parse(String(await rp.gameFrame().evaluate(() => window.__swfBridge.game.botStatus())));
            return st?.items?.[grant.flag] === true;
        }, 60000);
    }
    const delivered = JSON.parse(await page.evaluate(async () => {
        const p = (await import('./modules/flashPanel/index.js')).getActivePanelInstance();
        return JSON.stringify(p.seedlingPlaybackSurface().wasm.deliveredSet);
    }));
    const mounted = await rp.readLevelSet();
    return { page, rp, logs, delivered, mounted, served, body };
}

async function play(page, inFrame, tape) {
    const call = (name, a) => inFrame((args) => {
        const [n, x] = args;
        const g = window.__swfBridge && window.__swfBridge.game;
        if (!g || typeof g[n] !== 'function') return null;
        return String(x === undefined ? g[n]() : g[n](x));
    }, [name, a]);
    if (await call('botLoadTape', JSON.stringify(gameVisibleTape(tape))) !== 'ok') throw new Error('botLoadTape');
    if (await call('botStart') !== 'ok') throw new Error('botStart');
    const t0 = Date.now();
    for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const st = JSON.parse((await call('botStatus')) ?? 'null');
        if (st?.error) throw new Error(`botStatus: ${st.error}`);
        if (st?.finished) {
            const drained = JSON.parse((await call('botDrain')) ?? 'null');
            return { status: st, raw: drained?.ticks ?? [], ticks: (drained?.ticks ?? []).map((o) => [o.t, o.level, o.x, o.y]) };
        }
        if (Date.now() - t0 > 10 * 60 * 1000) throw new Error('timeout waiting for the tape to finish');
        // eslint-disable-next-line no-await-in-loop
        await page.waitForTimeout(250);
    }
}

const firstDivergence = (g, m, upTo = Infinity) => {
    const n = Math.min(Math.max(g.length, m.length), upTo + 1);
    for (let i = 0; i < n; i += 1) {
        if (JSON.stringify(g[i] ?? null) !== JSON.stringify(m[i] ?? null)) return { t: i, game: g[i] ?? null, model: m[i] ?? null };
    }
    return null;
};
/** In-level jumps > 4 px in one tick (a respawn, never a walk). */
const jumpsOf = (ticks) => ticks.slice(1).flatMap((o, i) => {
    const p = ticks[i];
    return o[1] === p[1] && (Math.abs(o[2] - p[2]) > 4 || Math.abs(o[3] - p[3]) > 4) ? [{ t: o[0], from: p.slice(2), to: o.slice(2) }] : [];
});
const transitionsOf = (ticks) => ticks.slice(1).flatMap((o, i) => (o[1] === ticks[i][1] ? []
    : [{ t: o[0], from: ticks[i][1], to: o[1], at: [o[2], o[3]] }]));

const rows = [];
try {
    for (const R of RUNS) {
        for (let pg = 1; pg <= PAGES; pg += 1) {
            const tape = parseTape({ ...A.tapeAt(R.id, R.arm.boot, R.arm.inv, R.arm.ticks, R.arm.inputs), pins: [...PIN_NAMES] });
            const grant = A.GRANTS[R.arm.inv] ?? null;
            // eslint-disable-next-line no-await-in-loop
            await withBootRetry(`${R.id}#${pg}`, async () => {
                const opened = await openApp(R.cand, grant);
                const { page, delivered, mounted } = opened;
                const inFrame = (fn, a) => opened.rp.gameFrame().evaluate(fn, a);
                try {
                    if (OUT) writeFileSync(join(OUT, 'scratch-table', `seedlingSetPatches.${R.cand}.js.txt`), opened.body);
                    const records = mountedRecordsOf(delivered);
                    const have = l5CellsOf(records.get(5));
                    const want = expectFor(R.cand);
                    const cellsOk = JSON.stringify(have.map(([k, v]) => [k, v.length === 1 ? v[0] : v])) === JSON.stringify(want);
                    const tag = `${R.id}#${pg}`;
                    check(`${tag}: the page served the scratch table (${opened.served}×) and its delivered set ${delivered.set_id} holds L5 ${JSON.stringify(want)}`,
                        opened.served > 0 && cellsOk, JSON.stringify(have));
                    check(`${tag}: the game mounted that set`, mounted?.mounted === delivered.set_id, `${mounted?.mounted} vs ${delivered.set_id}`);
                    const l12 = records.get(12)?.entities?.find((e) => e.type === 'stairsdown' && Number(e.x) === Number(A.L12_STAIRS.x)
                        && Number(e.y) === Number(A.L12_STAIRS.y));
                    const l5door = records.get(5)?.entities?.find((e) => e.type === 'stairsup' && Number(e.x) === Number(A.DOOR_BACK.x)
                        && Number(e.y) === Number(A.DOOR_BACK.y));
                    const g = await play(page, inFrame, tape);
                    let model = null;
                    let stop = null;
                    try { model = runTape(tape, { levelSource: levelSourceFromAtlas(records) }); } catch (e) {
                        if (!e.undeclaredKillLock) throw e;
                        stop = e.undeclaredKillLock;
                    }
                    const mTicks = model ? model.ticks.map((o) => [o.t, o.level, o.x, o.y]) : [];
                    const boot = tape.boot;
                    const t0 = g.ticks[0];
                    const bootOk = !!t0 && t0[0] === 0 && t0[1] === boot.level && t0[2] === boot.x + 8 && t0[3] === boot.y + 8;
                    const div = model ? firstDivergence(g.ticks, mTicks) : null;
                    const tr = transitionsOf(g.ticks);
                    const jumps = jumpsOf(g.ticks);
                    const row = { id: R.id, page: pg, arm: R.arm.id, cand: R.cand, inv: R.arm.inv, build: WASM_PAGE.split('/')[0],
                        set_id: delivered.set_id, mounted: mounted?.mounted ?? null, l5_cells: have,
                        l12_stairs_to_l5: l12 ? { to: l12.attrs?.to, playerx: l12.attrs?.playerx, playery: l12.attrs?.playery } : null,
                        l5_door_back: l5door ? { to: l5door.attrs?.to, playerx: l5door.attrs?.playerx, playery: l5door.attrs?.playery } : null,
                        boot, tick0: t0 ?? null, bootOk, observations: g.ticks.length, transitions: tr, jumps,
                        dead_frames: g.status.dead_frames ?? null, hits: g.status.hits ?? null, items: g.status.items ?? null,
                        final: g.ticks.at(-1) ?? null,
                        model: model ? { match: div === null, firstDivergence: div, transitions: model.transitions,
                            deaths: model.playerDeaths, hits: model.playerHits, final: mTicks.at(-1) } : { stop },
                        status: { ...g.status, items: undefined }, tape: gameVisibleTape(tape), ticks: g.ticks };
                    rows.push(row);
                    console.log(`ROW ${JSON.stringify({ ...row, tape: undefined, ticks: undefined, status: undefined, l5_cells: undefined })}`);
                    if (grant) check(`${tag}: the game held ${grant.flag} (granted as AP ${grant.item})`, g.status.items?.[grant.flag] === true);
                    check(`${tag}: tick 0 is the boot (${boot.level} @ ${boot.x + 8},${boot.y + 8})`, bootOk, JSON.stringify(t0));
                    check(`${tag}: the game ran the tape to its end`, g.ticks.length === tape.tick_count + 1, `${g.ticks.length} obs`);
                    if (model) {
                        check(`${tag}: the model replays the game's stream (${div === null ? 'MATCH' : `first divergence t${div.t}`})`, div === null, JSON.stringify(div));
                    } else {
                        const early = firstDivergence(g.ticks, runTapePrefix(tape, records, stop.t - 1), stop.t - 1);
                        check(`${tag}: the model STOPS at t${stop.t} (${stop.id}, ${stop.cause}: kill lock ${stop.locks}); the stream matches up to t${stop.t - 1}`,
                            early === null, JSON.stringify(early));
                    }
                    console.log(`VERDICT ${tag}: ${tr.length ? tr.map((x) => `L${x.from}→L${x.to}@t${x.t}`).join(' ') : 'no crossing'} · `
                        + `jumps ${jumps.length} (${jumps.map((j) => `t${j.t}`).join(',')}) · hits ${g.status.hits} · final ${JSON.stringify(g.ticks.at(-1))}`);
                } catch (e) {
                    if (isBootFault(e)) throw e;
                    console.log(`PAGE LOGS (last 15):\n${opened.logs.slice(-15).join('\n')}`);
                    check(`${R.id}#${pg}: the tape played`, false, String(e.message).split('\n')[0]);
                } finally {
                    await page.close();
                }
            });
        }
    }
} finally {
    await browser.close();
}

/** The model's stream up to tick `n` (a shortened copy of the tape, so it ends before the kill-lock stop). */
function runTapePrefix(tape, records, n) {
    const short = parseTape({ ...tape, tick_count: n,
        inputs: tape.inputs.filter((i) => i.from < n).map((i) => ({ ...i, to: Math.min(i.to, n) })) });
    return runTape(short, { levelSource: levelSourceFromAtlas(records) }).ticks.map((o) => [o.t, o.level, o.x, o.y]);
}

console.log(bootRetriesLine());
if (OUT) {
    mkdirSync(join(OUT, 'witness'), { recursive: true });
    for (const r of rows) writeFileSync(join(OUT, 'witness', `${r.id}#${r.page}.json`), `${JSON.stringify(r)}\n`);
    console.log(`wrote ${rows.length} witness file(s) to ${OUT}/witness`);
}
console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
