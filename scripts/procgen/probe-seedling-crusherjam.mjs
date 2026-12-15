#!/usr/bin/env node
/**
 * probe-seedling-crusherjam — ⛓ SEEDLING FIDELITY CRUSHERJAM (wave 76): A CRUSHER WHOSE CHARGE IS JAMMED BY A SOLID,
 * ON THE GAME, AGAINST THE MODEL (`CONTACT_FIDELITY.crusherJamAware`).
 *
 * L107 holds the shape: `pulser@80,32` shoves `pushableblockfire@64,32` one tile west (x 48, settled by t34: the next
 * pulse no longer reaches it) under `crusher@32,0`'s right half, so the crusher's first SOUTH step meets the block and
 * `Crusher.update` zeroes `v` (`crusher.stepCrusher`). The crusher is in no game readout, so the game's claim is the
 * player's stream and its hits (a contact is 1000 damage: `die()`), and the block's own row (`botMobiles`).
 *
 *   jam      boot E of the lane (88,72); wait for the block to settle; walk W into the S lane (x 40) and stand there
 *            (a clear sight line, inside the lane, 96 px below the crusher): the jam — never hit.
 *   control  boot IN the lane (40,72) at t0, when the block is still at x 64 (the step is clear): the crusher charges
 *            at once and reaches the player — an unjammed crusher in the same room.
 *   unjam    the jam's settle, then walk up the lane to (40,40), W of the block; face E and Fire-press: the block
 *            glides E to x 64 (32 ticks at 0.5 px), the step clears on the tick it arrives, and the charge resumes
 *            onto the player standing in the lane — the tick it hits is the witness.
 *
 * Each tape is played on a FRESH page (p4g, headless logic-only) on the DELIVERED vanilla set; the model replays the
 * same tape (`crusherJamModelSamples`). Split RNG (exact shakes).
 *
 * Run (a dev server at the repo root):
 *   node scripts/procgen/probe-seedling-crusherjam.mjs [--host=http://localhost:8000] [--only=<name>[,…]] [--record]
 *   --record   write `fixtures/crusherjam-witness/<name>.json` (the tape and the GAME's samples), which
 *              `fidelityCrusherJam.test.js` replays against the model — only on a PASS.
 * Prints `PASS:`/`FAIL:` rows and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. Takes the box lock (kind `browser`).
 */

import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');

/**
 * The seam: the L107 leg's own (`fixtures/crusherjam-witness/l107-leg-request.json.gz`: time 4884, rng seed 83904714 —
 * the beam towers' phase the plan prefix dodges), with the Fire wand added for the `unjam` press.
 */
const SEAM = Object.freeze({
    items: {
        hasSword: false, hasGhostSword: false, hasShield: false, hasFire: true, hasWand: false, hasFireWand: false,
        canSwim: false, hasSpear: false, hasDarkShield: false, hasDarkSuit: false, hasDarkSword: false,
        hasFeather: false, hasTorch: false,
    },
    beam: false, rock_set: false, hits_max: 3, time: 4884, primary: 0, secondary: 0,
    cutscene: [false, false, false, false], menu_state: 0,
});
/** Split RNG (exact shakes, `shakeExactSplit`): the leg's seed. */
const RNG = Object.freeze({ seed: 83904714, split: true, cosmetic: 0 });

/** The crusher, the block and the room. */
export const JAM_ROOM = Object.freeze({ level: 107, crusher: 'crusher@32,0', block: 'pushableblockfire@64,32' });

/**
 * The L107 leg's defaults plan (`level_107 <- in_L108_0_32 -> exit:out_teleporter_0_48`, answer `42af3af60831`, GAME
 * YES ×2 in `seedling-hammer-l107-reprobe` §6), cut at its tick 355: from the arrival on the ButtonRoom (which arms the
 * pulser) round the beam towers and up the crusher's south lane to (39.6, 55.3), 23 px under the crusher's body.
 * `[key, from, to)` holds.
 */
export const L107_PLAN_PREFIX = Object.freeze([['left', 0, 94], ['right', 94, 95], ['left', 95, 96], ['right', 98, 99], ['left', 101, 112], ['up', 101, 141], ['right', 112, 113], ['left', 113, 114], ['right', 114, 115], ['down', 146, 147], ['down', 152, 153], ['down', 158, 159], ['down', 164, 165], ['up', 168, 178], ['left', 177, 270], ['down', 178, 179], ['up', 179, 180], ['down', 184, 185], ['up', 189, 190], ['up', 200, 201], ['up', 213, 214], ['down', 221, 222], ['up', 225, 226], ['down', 231, 232], ['down', 244, 245], ['down', 258, 259], ['up', 267, 268], ['down', 271, 272], ['right', 272, 274], ['left', 278, 290], ['up', 280, 281], ['right', 290, 291], ['left', 291, 292], ['up', 294, 295], ['up', 298, 351], ['down', 351, 352], ['up', 352, 354]].map(([key, from, to]) => Object.freeze({ key, from, to })));
export const L107_PREFIX_TICKS = 355;

/**
 * The witness tapes (inputs are `{key, from, to}` holds).
 *   jam      the prefix, then stand in the lane (the block settled at x 48 since t40): never hit.
 *   unjam    the prefix, then up to (39.6, ~40) — W of the block, still in the lane — tap right (face E) and press
 *            the Fire wand: the block glides E to x 64; the step clears on its arrival and the crusher charges.
 *   control  boot IN the lane at (40, 72) with the ButtonRoom never pressed (the pulser unarmed, the block at x 64 —
 *            the step clear): the crusher charges at once — an unjammed crusher in the same room.
 */
export const CRUSHER_JAM_TAPES = Object.freeze({
    jam: { boot: { level: 107, x: 288, y: 176 }, ticks: 520, inputs: [...L107_PLAN_PREFIX] },
    unjam: { boot: { level: 107, x: 288, y: 176 }, ticks: 520,
        inputs: [...L107_PLAN_PREFIX, { key: 'up', from: 356, to: 372 }, { key: 'right', from: 380, to: 381 },
            { key: 'primary', from: 386, to: 387 }] },
    control: { boot: { level: 107, x: 40, y: 72 }, ticks: 120, inputs: [] },
});
export const CRUSHER_JAM_FIRE_SLOT = 0;

/** The tape for one witness, as `parseTape` takes it. */
export function crusherJamTape(name) {
    const w = CRUSHER_JAM_TAPES[name];
    if (!w) throw new Error(`crusherJamTape: no witness "${name}"`);
    return {
        game: 'seedling', tape_version: 8, name: `crusherjam-${name}`,
        description: `fidelity CRUSHERJAM witness ${name} (probe-seedling-crusherjam.mjs)`,
        boot: { ...w.boot }, noclip: false, noDamage: false, noHazards: [], grants: [],
        persistence: [], equips: [{ t: 1, slot: CRUSHER_JAM_FIRE_SLOT }], pins: ['sound', 'dead_frames'],
        save: { totem_parts: [], keys: [], seal_parts: [] }, rng: { ...RNG }, seam: structuredClone(SEAM),
        tick_count: w.ticks,
        inputs: w.inputs.map((i) => ({ ...i })),
    };
}

/**
 * The MODEL's readings, one per tick (index = the tick): the player, its hits and deaths, the crusher's live centre,
 * the block's box, the crusher contacts, and the danger's crusher answer at the player's box (horizon 0) with the
 * jam key OFF and ON. `switches` are the run's (`withContactFidelity`).
 */
export async function crusherJamModelSamples(tape, switches = {}) {
    const M = (p) => import(join(MODULE, p));
    const { createTapeStepper } = await M('tapeRunner.js');
    const { atlasLevelSource } = await M('levelSource.js');
    const { withContactFidelity } = await M('contactFidelity.js');
    const { crusherDanger } = await M('dangerMap.js');
    const { playerBoxAt } = await M('playerPhysicsV2.js');
    const src = atlasLevelSource();
    const col = [];
    let error = null;
    let final = null;
    withContactFidelity(switches, () => {
        let run = null;
        const st = createTapeStepper(tape, { levelSource: src, onTick: (t, s, h, rn) => { run = rn; } });
        try {
            let r = st.next();
            while (!r.done) {
                const o = r.value.observation;
                const inRoom = run && run.level === JAM_ROOM.level;
                const c = inRoom ? run.entities('crushers')?.get(JAM_ROOM.crusher) : null;
                const b = inRoom ? run.entities('pushables')?.get(JAM_ROOM.block) : null;
                const box = playerBoxAt(o.x, o.y);
                const ask = (on) => (inRoom ? withContactFidelity({ crusherJamAware: on },
                    () => crusherDanger(run, box).map((d) => d.why)) : null);
                col[o.t] = {
                    px: o.x, py: o.y, level: run ? run.level : tape.boot.level,
                    hits: run?.damage?.hits ?? null, deaths: (run?.playerDeaths ?? []).length,
                    crusher: c ? { x: c.x, y: c.y } : null,
                    block: b ? { x: b.rect.x, y: b.rect.y } : null,
                    contacts: (run?.crusherContacts ?? []).length,
                    dangerOff: ask(false), dangerOn: ask(true),
                };
                r = st.next();
            }
        } catch (e) {
            error = e.message;
        }
        final = run ? { playerHits: (run.playerHits ?? []).length, deaths: run.playerDeaths ?? [],
            contacts: run.crusherContacts ?? [], pulsePushes: run.pulsePushes ?? null } : null;
    });
    return { col, error, final };
}

/** The game's rows of one `botMobiles()` read: the player, and every PushableBlockFire. */
export function crusherJamGameRows(mobiles) {
    const rows = mobiles?.mobiles ?? [];
    const player = rows.find((r) => /Player$/.test(r.cls));
    return {
        player: player ? { x: player.x, y: player.y } : null,
        blocks: rows.filter((r) => /PushableBlockFire$/.test(r.cls)).map((r) => ({ x: r.x, y: r.y })),
    };
}

const near = (a, b) => Math.abs(a - b) < 1e-9;

/**
 * Compare one game sample against the model's reading at that tick: the player's point, the block's corner, the
 * hits. Returns the disagreements, as text.
 */
export function compareCrusherJamSample(t, g, m) {
    if (!m) return [`t ${t}: no model sample`];
    const out = [];
    if (g.player && !(near(g.player.x, m.px) && near(g.player.y, m.py))) {
        out.push(`t ${t}: player game (${g.player.x}, ${g.player.y}) model (${m.px}, ${m.py})`);
    }
    if (g.blocks && m.block && g.blocks.length === 1
        && !(near(g.blocks[0].x, m.block.x) && near(g.blocks[0].y, m.block.y))) {
        out.push(`t ${t}: block game (${g.blocks[0].x}, ${g.blocks[0].y}) model (${m.block.x}, ${m.block.y})`);
    }
    if (g.hits !== null && g.hits !== undefined && m.hits !== null && g.hits !== m.hits) {
        out.push(`t ${t}: hits game ${g.hits} model ${m.hits}`);
    }
    return out;
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door); the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    /**
     * @own-argv `arg(name, null)` answers null (`arg('only', null)?.split(',')`); lib's arg answers the string "null"
     */
    const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))
        ?.slice(name.length + 3) ?? fallback);
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4g';
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const PAGE_URL = `${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`;
    const RECORD = process.argv.includes('--record');
    const DUMP = process.argv.includes('--dump');
    const M = (p) => import(join(MODULE, p));
    const { parseTape, gameVisibleTape } = await M('tapeFormat.js');
    const { vanillaRecordSet } = await M('levelSetExporter.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
    const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
    const EMBED = readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json');
    const set = vanillaRecordSet(EMBED, MAP).set;
    console.log(`PAGE: ${PAGE} · delivered ${set.set_id}`);

    takeBoxLockOrExit({ name: 'probe-seedling-crusherjam.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };
    const call = (page, n, a) => page.evaluate(([name, x]) => {
        const g = window.__swfBridge && window.__swfBridge.game;
        if (!g || typeof g[name] !== 'function') return null;
        return String(x === undefined ? g[name]() : g[name](x));
    }, [n, a]);
    const waitFor = async (page, what, fn, ms, every = 250) => {
        for (const t0 = Date.now(); ;) {
            const v = await fn();
            if (v) return v;
            if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
            await page.waitForTimeout(every);
        }
    };
    const play = async (tape) => {
        const page = await browser.newPage();
        try {
            await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
            await waitFor(page, 'runtime ready', () => page.evaluate(() => !!window.__runtimeReady), 180000);
            await page.click('#btn-start');
            await waitFor(page, 'bot callbacks', () => page.evaluate(() => !!(window.__swfBridge?.game?.botStatus)), 180000);
            await assertLogicOnlyChannel(page);
            const answers = [];
            for (const c of planLevelSetChunks(set).chunks) answers.push(await call(page, 'botLoadLevels', JSON.stringify(c)));
            if (answers.at(-1) !== 'ok') throw new Error(`botLoadLevels: ${answers.join(', ')}`);
            const mounted = JSON.parse(await call(page, 'botLevelSet'));
            const loaded = await call(page, 'botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            if (await call(page, 'botStart') !== 'ok') throw new Error('botStart');
            const frames = [];
            const status = await waitFor(page, 'the tape to finish', async () => {
                const raw = await page.evaluate(() => {
                    const g = window.__swfBridge.game;
                    return [String(g.botMobiles()), String(g.botStatus())];
                });
                const m = JSON.parse(raw[0]);
                const s = JSON.parse(raw[1]);
                if (s?.error) throw new Error(`botStatus: ${s.error}`);
                // ⚠ a death resets `hits`: `dead_frames` (the frames the game spent in a death) is the death's readout.
                frames.push({ t: m.tick ?? s.tick, stick: s.tick, level: s.level, hits: s.hits ?? null,
                    deadFrames: s.dead_frames ?? null, rows: crusherJamGameRows(m) });
                return s.finished ? s : null;
            }, 10 * 60 * 1000, 10);
            return { status, mounted, frames };
        } finally {
            await page.close();
        }
    };
    try {
        const only = arg('only', null)?.split(',');
        for (const name of Object.keys(CRUSHER_JAM_TAPES)) {
            if (only && !only.includes(name)) continue;
            const tape = parseTape(JSON.stringify(crusherJamTape(name)));
            const model = await crusherJamModelSamples(tape);
            const g = await play(tape);
            const byTick = new Map();
            for (const f of g.frames) {
                if (Number.isInteger(f.t) && f.t >= 0 && f.t <= tape.tick_count && f.rows.player && !byTick.has(f.t)) {
                    byTick.set(f.t, f.stick === f.t ? f : { ...f, hits: null, deadFrames: null });
                }
            }
            const samples = [...byTick.values()].sort((a, b) => a.t - b.t).filter((f) => f.t > 0);
            const dis = samples.flatMap((f) => compareCrusherJamSample(f.t, { ...f.rows, hits: f.hits }, model.col[f.t]));
            if (DUMP) {
                let prev = '';
                for (const f of samples) {
                    const m = model.col[f.t];
                    const line = JSON.stringify({ lv: f.level, p: [f.rows.player.x, f.rows.player.y], hits: f.hits,
                        b: f.rows.blocks.map((b) => [b.x, b.y]), m: m ? [m.px, m.py, m.hits, m.deaths, m.crusher, m.block] : null });
                    if (line !== prev) console.log(`DUMP ${name} t${f.t} ${line}`);
                    prev = line;
                }
                console.log(`DUMP ${name} status ${JSON.stringify(g.status)}`);
            }
            const firstHit = (rows, key) => rows.find((r) => (r[key] ?? 0) > 0)?.t ?? null;
            const gameHit = firstHit(samples, 'hits');
            // `dead_frames` (the `dead_frames` pin) jumps by 20 on the sample AFTER a death's tick — as the boot's own 20
            // show at t1, not t0 — so a death is the tick before a step (the player's stream, respawn included, is
            // compared tick for tick above, which pins the same tick independently).
            const gameDeaths = samples.filter((f, i) => i > 1 && f.deadFrames !== null && samples[i - 1].deadFrames !== null
                && samples[i - 2].deadFrames !== null && f.deadFrames > samples[i - 1].deadFrames
                && samples[i - 1].deadFrames === samples[i - 2].deadFrames).map((f) => f.t - 1);
            const deadSteps = samples.filter((f, i) => i === 0 || f.deadFrames !== samples[i - 1].deadFrames)
                .map((f) => [f.t, f.deadFrames]);
            const modelDeaths = (model.final?.deaths ?? []).map((d) => d.t);
            const modelHit = model.col.findIndex((m) => m && (m.hits > 0 || m.deaths > 0));
            console.log(`ROW ${JSON.stringify({ name, set_id: set.set_id, mounted: g.mounted?.active, samples: samples.length,
                hits: g.status?.hits ?? null, level: g.status?.level ?? null, gameFirstHitSample: gameHit,
                deadFrames: g.status?.dead_frames ?? null, deadSteps: deadSteps.slice(0, 12), gameDeaths, modelDeaths,
                modelFirstHit: modelHit < 0 ? null : modelHit, modelError: model.error,
                modelContacts: model.final?.contacts ?? null })}`);
            check(`${name}: the player, the block and the hits are the model's at every sampled tick`,
                dis.length === 0 && model.error === null && samples.length > 0, dis.slice(0, 8).join(' | ') || model.error || '');
            check(`${name}: the game's deaths (dead_frames' steps) are the model's, tick for tick`,
                JSON.stringify(gameDeaths) === JSON.stringify(modelDeaths), `game [${gameDeaths}] model [${modelDeaths}]`);
            if (RECORD && dis.length === 0 && JSON.stringify(gameDeaths) === JSON.stringify(modelDeaths) && model.error === null && samples.length > 0) {
                const dir = join(MODULE, 'fixtures', 'crusherjam-witness');
                mkdirSync(dir, { recursive: true });
                const out = {
                    name, page: PAGE, delivered_set: set.set_id,
                    recordedBy: 'scripts/procgen/probe-seedling-crusherjam.mjs --record',
                    note: 'the GAME\'s rows (`botMobiles()`: the player and the PushableBlockFire; `botStatus()`\'s `hits` '
                        + 'and `dead_frames` where read on the same tick) at each sampled tick, and the final status',
                    status: g.status ?? null,
                    samples: samples.map((f) => ({ t: f.t, level: f.level, ...f.rows, hits: f.hits, deadFrames: f.deadFrames })),
                    tape: crusherJamTape(name),
                };
                writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(out)}\n`);
                console.log(`recorded fixtures/crusherjam-witness/${name}.json — ${out.samples.length} sample(s)`);
            }
        }
    } catch (e) {
        check('the wasm runs', false, String(e.message).split('\n')[0]);
    } finally {
        await browser.close();
    }
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}
