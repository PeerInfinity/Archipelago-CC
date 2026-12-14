#!/usr/bin/env node
/**
 * MEASURE-ONLY (slice `seedling-fidelity-l54axe`, planner `seedling-fidelity-planning-35`). Not meant to land as is;
 * the planner harvests its evidence. It changes nothing tracked except the evidence files it writes under
 * `frontend/modules/seedlingDemo/fixtures/l54axe-evidence/`.
 *
 * ONE question: the spinning axe `spinningaxe@128,432` (rate −2) beside the L54 (128,448) landing — when does the
 * GAME hit a player there, and does the MODEL (`levelRun` at main's defaults) hit it at the same tick, with the same
 * knockback?
 *
 *   --part=game    each tape on ONE FRESH PAGE (the fixed lethal-landings probe's rule), the bare wasm game booted by
 *                  the tape (`new Game(level, x, y)`), a MessageChannel sampler keeping the LAST `botStatus` +
 *                  `botMobiles` sample of every game tick (hits, hits_timer, dead_frames, vx, vy), plus `botDrain`'s
 *                  exact x/y per tick. ⛔ A tape whose tick 0 is not at its boot's spawn (`spawnFromBoot`) is refused,
 *                  never counted. Writes `game-<tape>.json`.
 *   --part=model   the same tapes on `createRunForStaging` (the model at main's defaults), x/y/vx/vy/hits/hits_timer per
 *                  tick, `playerHits`, `playerDeaths`. Writes `model-<tape>.json`.
 *   --part=compare joins the two by tick: first hit tick, hit count, deaths, the first differing x/y. Writes
 *                  `compare.json` and prints one line per tape.
 *
 * The crossing tapes boot in L52 at the L54 door's return spawn (112,16) and hold `up` into `out_teleporter_112_0`,
 * with no delay and with a 37-tick idle first: if the axe's phase were carried from anything before the level entry
 * (`Game.time`, the page), the hit's tick relative to the arrival would move with the delay.
 * ⛔ The cosmetic RNG is never read or modelled; every tape pins `rng: {seed: 1, split: true}`.
 *
 * Run: node scripts/procgen/probe-l54axe-witness.mjs --part=game|model|compare [--host=http://localhost:8000]
 *      [--only=<tape>,<tape>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
export const OUT_DIR = join(REPO, 'frontend/modules/seedlingDemo/fixtures/l54axe-evidence');
const imp = (p) => import(join(REPO, p));

/** The route's seam at leg 435's arrival (the sweep row at 233abc0b40: items, hits_max 3, time 5293, primary 0). */
export const ROUTE_SEAM = Object.freeze({
    items: { hasSword: true, hasGhostSword: false, hasShield: true, hasFire: true, hasWand: false, hasFireWand: false,
        canSwim: true, hasSpear: false, hasDarkShield: false, hasDarkSuit: false, hasDarkSword: false, hasFeather: false,
        hasTorch: true },
    hits_max: 3, time: 5293, primary: 0,
});
const CONCH_SEAM = Object.freeze({ items: { canSwim: true } });
const LANDING = Object.freeze({ level: 54, x: 128, y: 448 });

/** Every tape this probe asks, by name. `seam` is a tape seam block; `grants` a grants block. */
export function tapeSpecs() {
    const T = 200;
    const specs = [];
    specs.push({ name: 'idle-conch', boot: LANDING, ticks: T, seam: CONCH_SEAM });
    specs.push({ name: 'idle-route', boot: LANDING, ticks: T, seam: ROUTE_SEAM });
    for (const key of ['up', 'down', 'left', 'right']) {
        specs.push({ name: `held-${key}-conch`, boot: LANDING, ticks: T, seam: CONCH_SEAM, inputs: [{ key, from: 0, to: T }] });
    }
    // the landing's neighbour tiles (the axe's own tile (128,432) holds its Solid hub: not a stand)
    for (const [x, y] of [[112, 432], [144, 432], [112, 448], [144, 448], [128, 464]]) {
        specs.push({ name: `nb-${x}-${y}-conch`, boot: { level: 54, x, y }, ticks: 120, seam: CONCH_SEAM });
    }
    // the real crossing from L52 (the door `out_teleporter_112_0`, its return spawn (112,16) as the boot)
    for (const delay of [0, 37]) {
        specs.push({ name: `cross-d${delay}-conch`, boot: { level: 52, x: 112, y: 16 }, ticks: delay + 200, seam: CONCH_SEAM,
            cross: { key: 'up', from: delay } });
    }
    return specs;
}

export async function tapeOf(spec, crossTick = null) {
    const { PIN_NAMES, parseTape } = await imp('frontend/modules/seedlingDemo/tapeFormat.js');
    let inputs = spec.inputs ?? [];
    if (spec.cross) inputs = [{ key: spec.cross.key, from: spec.cross.from, to: crossTick ?? spec.cross.from + 40 }];
    return parseTape({
        tape_version: 8, game: 'seedling', name: `l54axe-${spec.name}`, description: 'probe-l54axe-witness (measure-only)',
        boot: spec.boot, noclip: false, noDamage: false, noHazards: [], grants: spec.grants ?? [],
        persistence: [], equips: [], pins: [...PIN_NAMES],
        save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { seed: 1, split: true }, seam: spec.seam ?? {},
        tick_count: spec.ticks, inputs,
    });
}

const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback);

async function partGame() {
    const { chromium } = await import('playwright');
    const { HEADLESS_LOGIC_ONLY_ARGS } = await import('./headlessChromium.js');
    const { assertLogicOnlyChannel } = await import('./seedlingChannel.js');
    const { takeBoxLockOrExit } = await import('./boxLock.js');
    const { spawnFromBoot } = await imp('frontend/modules/seedlingDemo/playerPhysicsV1.js');
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'), 'utf8'));
    const PAGE_NAME = rules.flash_panel?.[Object.keys(rules.flash_panel ?? {})[0]]?.wasm
        ?? Object.values(rules).find((v) => v?.['1']?.flash_panel)?.['1']?.flash_panel?.wasm ?? 'seedling_bot_ap_p4h';
    const page0 = typeof PAGE_NAME === 'string' && PAGE_NAME.includes('/') ? PAGE_NAME.split('/')[0] : PAGE_NAME;
    const PAGE_URL = `${HOST}/frontend/modules/flashPanel/wasm/${page0}/game.html`;
    console.log(`INFO: page ${page0}`);
    takeBoxLockOrExit({ name: 'probe-l54axe-witness.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });

    async function runOne(tape) {
        const page = await browser.newPage();
        const logs = [];
        page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
        page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
        const bot = (name, a) => page.evaluate(([n, x]) => String(window.__swfBridge.game[n](x)), [name, a]);
        try {
            await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
            for (let i = 0; i < 480 && !(await page.evaluate(() => !!window.__runtimeReady)); i += 1) await page.waitForTimeout(250);
            await page.click('#btn-start');
            for (let i = 0; i < 480 && !(await page.evaluate(() => !!(window.__swfBridge?.game?.botStatus))); i += 1) await page.waitForTimeout(250);
            await assertLogicOnlyChannel(page);
            const loaded = await bot('botLoadTape', JSON.stringify(tape));
            if (loaded !== 'ok') throw new Error(`botLoadTape ${tape.name}: ${loaded}`);
            // the sampler: the LAST sample of every game tick, between the game's frames (a MessageChannel loop)
            await page.evaluate(() => {
                const g = window.__swfBridge.game;
                const J = (s) => { try { return JSON.parse(s); } catch { return null; } };
                const rows = new Map();
                const firsts = new Map();
                const st = { on: true, rows, firsts, polls: 0 };
                window.__l54 = st;
                const ch = new MessageChannel();
                ch.port1.onmessage = () => {
                    if (!st.on) return;
                    try {
                        const s = J(g.botStatus());
                        const m = J(g.botMobiles());
                        st.polls += 1;
                        if (s && Number.isInteger(s.tick)) {
                            const p = (m?.mobiles ?? []).find((r) => String(r.cls ?? '').endsWith('Player'));
                            const row = { t: s.tick, level: s.level, x: s.x, y: s.y, vx: p?.vx ?? null, vy: p?.vy ?? null,
                                hits: s.hits, hits_timer: s.hits_timer, dead: s.dead_frames, frozen: s.frozen_timer,
                                drown: s.drown_timer, finished: !!s.finished, cp: s.checkpoint_at_load ?? null };
                            if (!firsts.has(s.tick)) firsts.set(s.tick, row);
                            rows.set(s.tick, row);
                        }
                    } catch { /* mid-swap */ }
                    ch.port2.postMessage(0);
                };
                ch.port2.postMessage(0);
            });
            if (await bot('botStart') !== 'ok') throw new Error(`botStart ${tape.name} refused`);
            const deadline = Date.now() + 5 * 60 * 1000;
            for (;;) {
                const s = JSON.parse(await bot('botStatus'));
                if (s.finished) break;
                if (s.error) throw new Error(`${tape.name}: ${s.error}`);
                if (Date.now() > deadline) throw new Error(`${tape.name}: deadline`);
                await page.waitForTimeout(100);
            }
            const sampled = await page.evaluate(() => {
                window.__l54.on = false;
                const rows = [...window.__l54.rows.values()];
                // a play's final tick keeps its first poll (the polls after the end are frames the tape never observed)
                if (rows.length) rows[rows.length - 1] = window.__l54.firsts.get(rows.at(-1).t);
                return { rows, polls: window.__l54.polls };
            });
            const ticks = JSON.parse(await bot('botDrain')).ticks ?? [];
            const t0 = ticks.find((o) => o.t === 0);
            const want = spawnFromBoot(tape.boot);
            if (!t0 || t0.level !== tape.boot.level || t0.x !== want.x || t0.y !== want.y) {
                throw new Error(`${tape.name}: the boot did not land — tick 0 at ${t0 ? `L${t0.level} (${t0.x},${t0.y})` : 'none'}, `
                    + `the boot's spawn L${tape.boot.level} (${want.x},${want.y}) — REFUSED, not counted`);
            }
            return { ticks, sampled: sampled.rows, polls: sampled.polls, pageErrors: logs.filter((l) => l.startsWith('[pageerror]')) };
        } catch (e) {
            console.log(`PAGE LOGS (last 20):\n${logs.slice(-20).join('\n')}`);
            throw e;
        } finally {
            await page.close();
        }
    }

    const only = arg('only', '') ? arg('only', '').split(',') : null;
    mkdirSync(OUT_DIR, { recursive: true });
    for (const spec of tapeSpecs().filter((s) => !only || only.includes(s.name))) {
        let tape = await tapeOf(spec);
        let crossTick = null;
        if (spec.cross) {
            // pass 1 finds the arrival tick; pass 2 releases `up` there (fresh page each)
            const r1 = await runOne(tape);
            crossTick = r1.ticks.find((o) => o.level === 54)?.t ?? null;
            if (crossTick === null) throw new Error(`${spec.name}: never crossed to L54`);
            tape = await tapeOf(spec, crossTick);
        }
        const r = await runOne(tape);
        const arrival = r.ticks.find((o) => o.level === 54)?.t ?? null;
        writeFileSync(join(OUT_DIR, `game-${spec.name}.json`), `${JSON.stringify({ spec, tape, arrival, crossTick,
            polls: r.polls, pageErrors: r.pageErrors, ticks: r.ticks, sampled: r.sampled })}\n`);
        const hitTicks = [];
        for (let i = 1; i < r.sampled.length; i += 1) {
            if ((r.sampled[i].hits ?? 0) > (r.sampled[i - 1].hits ?? 0)) hitTicks.push(r.sampled[i].t);
        }
        console.log(`GAME ${spec.name}: arrival t${arrival} hits@${JSON.stringify(hitTicks)} sampled ${r.sampled.length}/${r.ticks.length} ticks, polls ${r.polls}`);
    }
    await browser.close();
}

async function partModel() {
    const { createRunForStaging } = await imp('frontend/modules/seedlingDemo/tapeRunner.js');
    const { heldKeysAt } = await imp('frontend/modules/seedlingDemo/tapeFormat.js').catch(() => ({}));
    const { levelSourceFromAtlas } = await imp('frontend/modules/seedlingDemo/atlasSource.js');
    const { patchedMapDocument } = await imp('frontend/modules/seedlingDemo/seedlingSetPatches.js');
    const MAP = patchedMapDocument(JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8')));
    const levelSource = levelSourceFromAtlas(MAP);
    const only = arg('only', '') ? arg('only', '').split(',') : null;
    for (const spec of tapeSpecs().filter((s) => !only || only.includes(s.name))) {
        const gpath = join(OUT_DIR, `game-${spec.name}.json`);
        // the model replays the GAME's own tape (the crossing's release tick is the game's pass-1 answer)
        const tape = existsSync(gpath) ? JSON.parse(readFileSync(gpath, 'utf8')).tape : await tapeOf(spec);
        const held = (t) => new Set(tape.inputs.filter((s) => t >= s.from && t < s.to).map((s) => s.key));
        const run = createRunForStaging(tape, levelSource);
        const rows = [];
        let error = null;
        const read = (t) => {
            const st = run.state;
            const d = run.damage;
            rows.push({ t, level: run.level, x: st.x, y: st.y, vx: st.vx, vy: st.vy, hits: d.hits, hits_timer: d.hitsTimer,
                playerHits: run.playerHits.length, deaths: run.playerDeaths.length });
        };
        read(0);
        for (let t = 0; t < tape.tick_count; t += 1) {
            try { run.advance(held(t)); } catch (e) { error = { t: t + 1, message: String(e.message).slice(0, 600) }; break; }
            read(t + 1);
        }
        writeFileSync(join(OUT_DIR, `model-${spec.name}.json`), `${JSON.stringify({ spec: spec.name, error, rows,
            playerHits: JSON.parse(JSON.stringify(run.playerHits)), playerDeaths: JSON.parse(JSON.stringify(run.playerDeaths)) })}\n`);
        const hitTicks = run.playerHits.map((h) => h.t ?? h.tick ?? null);
        console.log(`MODEL ${spec.name}: hits ${run.playerHits.length} @${JSON.stringify(hitTicks)} deaths ${run.playerDeaths.length}`
            + `${error ? ` ERROR t${error.t}: ${error.message.slice(0, 200)}` : ''}`);
        void heldKeysAt;
    }
}

function partCompare() {
    const out = [];
    for (const spec of tapeSpecs()) {
        const gp = join(OUT_DIR, `game-${spec.name}.json`);
        const mp = join(OUT_DIR, `model-${spec.name}.json`);
        if (!existsSync(gp) || !existsSync(mp)) continue;
        const g = JSON.parse(readFileSync(gp, 'utf8'));
        const m = JSON.parse(readFileSync(mp, 'utf8'));
        const gHit = [];
        const gDeath = [];
        for (let i = 1; i < g.sampled.length; i += 1) {
            const a = g.sampled[i - 1];
            const b = g.sampled[i];
            if ((b.hits ?? 0) > (a.hits ?? 0)) gHit.push(b.t);
            if (b.t > 2 && (b.dead ?? 0) > (a.dead ?? 0) && b.t !== a.t) gDeath.push(b.t);
        }
        // restarts: dead_frames climbing at a tick past 2 (the lethal probe's rule), one per episode
        const restarts = [];
        let inEp = false;
        for (let i = 1; i < g.sampled.length; i += 1) {
            const up = g.sampled[i].dead > g.sampled[i - 1].dead && g.sampled[i].t > 2;
            if (up && !inEp) restarts.push(g.sampled[i].t);
            inEp = up;
        }
        const mHit = [];
        for (let i = 1; i < m.rows.length; i += 1) if (m.rows[i].playerHits > m.rows[i - 1].playerHits) mHit.push(m.rows[i].t);
        const mDeath = [];
        for (let i = 1; i < m.rows.length; i += 1) if (m.rows[i].deaths > m.rows[i - 1].deaths) mDeath.push(m.rows[i].t);
        const gx = new Map(g.ticks.map((o) => [o.t, o]));
        let firstXY = null;
        for (const r of m.rows) {
            const o = gx.get(r.t);
            if (!o) continue;
            if (o.level !== r.level || o.x !== r.x || o.y !== r.y) {
                firstXY = { t: r.t, game: { level: o.level, x: o.x, y: o.y }, model: { level: r.level, x: r.x, y: r.y } };
                break;
            }
        }
        const row = { tape: spec.name, ticks: g.ticks.length - 1, arrival: g.arrival, gameHits: gHit, gameRestarts: restarts,
            modelHits: mHit, modelDeaths: mDeath, modelError: m.error, firstXYDiff: firstXY,
            matchedXYTicks: firstXY ? firstXY.t : (m.error ? m.error.t - 1 : m.rows.length - 1) };
        out.push(row);
        console.log(`COMPARE ${JSON.stringify(row)}`);
    }
    writeFileSync(join(OUT_DIR, 'compare.json'), `${JSON.stringify(out, null, 1)}\n`);
}

const part = arg('part', '');
/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) {
    if (part === 'game') await partGame();
    else if (part === 'model') await partModel();
    else if (part === 'compare') partCompare();
    else { console.log('usage: --part=game|model|compare'); process.exit(2); }
}
