#!/usr/bin/env node
/**
 * MEASURE-ONLY (slice `seedling-fidelity-l54axe`, planner `seedling-fidelity-planning-35`). Not meant to land as is.
 * Writes evidence under `frontend/modules/seedlingDemo/fixtures/l54axe-evidence/routes/` and nothing else.
 *
 * Every route out of `level_54__r27c8` from the L54 (128,448) landing, at main's defaults (or another tree's, with
 * `--repo=<tree>`: the solver and model are imported FROM that tree), with the inventory the seed-1 sweep asks leg 435
 * with: the captured production solve request of leg 435 (`probe-seedling-divergence-sweep.mjs --capture-requests`,
 * stored as `routes/leg435-request.json`), its goal swapped per route.
 *
 *   --part=solve   `solveAnytime` (the worker's own dispatch, `replay-seedling-solve-request.mjs`'s recipe) per goal;
 *                  the plan is replayed on `createRunForStaging` for its per-tick path, the sub-regions it stands in
 *                  (`seedlingSubRegions.subRegionAt`), and the model's hits. Writes `routes/solve-<tag>-<goal>.json`
 *                  and the plan as a game tape.
 *   --part=game    each plan tape on ONE FRESH PAGE of the bare game (tick 0 at the boot's spawn, else refused); hits
 *                  and restarts per tick (the witness probe's sampler). Writes `routes/game-<tag>-<goal>.json`.
 *   --part=tapes   (game) replay the hand/searched candidate tapes in `routes/candidates-<tag>.json` the same way.
 *
 * ⛔ No cosmetic RNG is read or modelled.
 *
 * Run: node scripts/procgen/probe-l54axe-routes.mjs --part=solve|game|tapes [--repo=<tree>] [--tag=main]
 *      [--host=http://localhost:8000]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const SELF = join(HERE, '..', '..');
const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback);
const REPO = resolve(arg('repo', SELF));
const TAG = arg('tag', 'main');
export const OUT = join(SELF, 'frontend/modules/seedlingDemo/fixtures/l54axe-evidence/routes');
const imp = (p) => import(join(REPO, p));

/** The goals: the L52 door (leg 435's own) and the only other door of L54, the L53 door up in r1c8. */
export const GOALS = Object.freeze([
    { id: 'L52door', goal: { kind: 'reach-exit', exit: { x: 128, y: 464 } }, exit: 'level_54__r27c8 -> level_52__r0c7' },
    { id: 'L53door', goal: { kind: 'reach-exit', exit: { x: 144, y: 0 } },
        exit: 'level_54__r27c8 -> (r18c15 | r18c19 | r20c6) -> … -> level_54__r1c8 -> level_53__r14c9' },
]);

function requestFile() {
    const p = join(OUT, 'leg435-request.json');
    if (!existsSync(p)) throw new Error(`${p} missing — copy leg 435's captured request there first`);
    return JSON.parse(readFileSync(p, 'utf8'));
}

/** A tape the GAME can run from a staging + per-tick key sets (spans per key). */
export function tapeFromPlan(staging, solution, name, equips = []) {
    const spans = [];
    const open = new Map();
    solution.forEach((keys, t) => {
        const ks = new Set(keys);
        for (const [k, from] of [...open]) if (!ks.has(k)) { spans.push({ key: k, from, to: t }); open.delete(k); }
        for (const k of ks) if (!open.has(k)) open.set(k, t);
    });
    for (const [k, from] of open) spans.push({ key: k, from, to: solution.length });
    spans.sort((a, b) => a.from - b.from || a.key.localeCompare(b.key));
    return {
        tape_version: 8, game: 'seedling', name, description: 'probe-l54axe-routes (measure-only)',
        boot: staging.boot, noclip: false, noDamage: false, noHazards: [], grants: staging.grants ?? [],
        persistence: staging.persistence ?? [], equips, pins: staging.pins,
        save: staging.save, rng: staging.rng, seam: staging.seam, tick_count: solution.length, inputs: spans,
    };
}

async function partSolve() {
    const { restoreRequest } = await import('./seedlingSolveRequestCodec.js');
    const { levelSourceFromAtlas } = await imp('frontend/modules/seedlingDemo/atlasSource.js');
    const { solveAnytime, ANYTIME_PASSES } = await imp('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
    const { createRunForStaging } = await imp('frontend/modules/seedlingDemo/tapeRunner.js');
    const { buildSubRegionMap, subRegionAt } = await imp('frontend/modules/flashPanel/seedlingSubRegions.js');
    const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'), 'utf8'));
    const partition = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
    const { map } = buildSubRegionMap({ rules, partition });
    mkdirSync(OUT, { recursive: true });
    const captured = requestFile();
    for (const G of GOALS) {
        const req = restoreRequest({ ...captured, solverGoal: G.goal, name: `l54axe-${G.id}` });
        const { passes = ANYTIME_PASSES, source, ...tape } = req;
        const levelSource = levelSourceFromAtlas(source.records);
        const t0 = Date.now();
        let answer;
        try { answer = solveAnytime({ ...tape, source, levelSource }, { passes }); } catch (e) { answer = { ok: false, kind: 'threw', message: String(e.message) }; }
        const ms = Date.now() - t0;
        const row = { tag: TAG, repo: REPO === SELF ? '.' : 'other tree', goal: G.id, exit: G.exit, ok: !!answer.ok, kind: answer.kind ?? null,
            message: answer.ok ? null : String(answer.message ?? '').slice(0, 2000), work: answer.work ?? null, ms,
            passes: (answer.passes ?? []).map(({ ms: _m, ...r }) => r) };
        if (answer.ok) {
            const plan = answer.plan;
            const solution = plan.solution.map((k) => [...k]);
            row.ticks = solution.length;
            row.verbs = plan.verbs ?? plan.strategy ?? null;
            row.equips = plan.equips ?? [];
            // the model's replay of the plan (the lab's modelRows recipe: staging, prefix, solution)
            const run = createRunForStaging(req.staging, levelSource, { scratchPersistence: req.scratchPersistence === true });
            const prefix = req.perTick ?? [];
            const keys = [...prefix, ...solution.map((k) => new Set(k))];
            const eq = new Map((plan.equips ?? []).map((e) => [e.t + prefix.length, e.slot]));
            const path = [];
            const subs = [];
            const rec = (t) => {
                const s = run.state;
                const sub = subRegionAt(map, run.level, s.x, s.y);
                path.push({ t, level: run.level, x: s.x, y: s.y, hits: run.damage.hits });
                if (sub && subs.at(-1)?.sub !== sub) subs.push({ t, sub });
            };
            rec(0);
            for (let i = 0; i < keys.length; i += 1) {
                if (eq.has(i)) run.equipNow(eq.get(i));
                run.advance(keys[i]);
                rec(i + 1 - prefix.length);
            }
            row.modelHits = run.playerHits.map((h) => ({ t: h.t ?? h.tick ?? null, source: h.source ?? null, id: h.id ?? null }));
            row.modelDeaths = run.playerDeaths.length;
            row.subRegions = subs;
            row.end = path.at(-1);
            row.path = path.filter((p, i) => i % 5 === 0 || i === path.length - 1);
            row.tape = tapeFromPlan(req.staging, solution, `l54axe-${TAG}-${G.id}`,
                (plan.equips ?? []).map((e) => ({ t: e.t, slot: e.slot })));
        }
        writeFileSync(join(OUT, `solve-${TAG}-${G.id}.json`), `${JSON.stringify(row)}\n`);
        console.log(`SOLVE ${TAG} ${G.id}: ${row.ok ? `PLAN ${row.ticks} t, model hits ${JSON.stringify(row.modelHits)}, deaths ${row.modelDeaths}, `
            + `subs ${row.subRegions.map((s) => `${s.sub}@${s.t}`).join(' > ')}` : `REFUSED ${row.kind}: ${row.message.slice(0, 400)}`} `
            + `(work ${row.work}, ${ms} ms)`);
    }
}

async function gameRun(tapes) {
    const { chromium } = await import('playwright');
    const { HEADLESS_LOGIC_ONLY_ARGS } = await import('./headlessChromium.js');
    const { assertLogicOnlyChannel } = await import('./seedlingChannel.js');
    const { takeBoxLockOrExit } = await import('./boxLock.js');
    const { spawnFromBoot } = await import(join(SELF, 'frontend/modules/seedlingDemo/playerPhysicsV1.js'));
    const { parseTape } = await import(join(SELF, 'frontend/modules/seedlingDemo/tapeFormat.js'));
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE_URL = `${HOST}/frontend/modules/flashPanel/wasm/seedling_bot_ap_p4h/game.html`;
    takeBoxLockOrExit({ name: 'probe-l54axe-routes.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const out = [];
    for (const raw of tapes) {
        const tape = parseTape(raw);
        const page = await browser.newPage();
        const bot = (name, a) => page.evaluate(([n, x]) => String(window.__swfBridge.game[n](x)), [name, a]);
        try {
            await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
            for (let i = 0; i < 480 && !(await page.evaluate(() => !!window.__runtimeReady)); i += 1) await page.waitForTimeout(250);
            await page.click('#btn-start');
            for (let i = 0; i < 480 && !(await page.evaluate(() => !!(window.__swfBridge?.game?.botStatus))); i += 1) await page.waitForTimeout(250);
            await assertLogicOnlyChannel(page);
            const loaded = await bot('botLoadTape', JSON.stringify(tape));
            if (loaded !== 'ok') throw new Error(`botLoadTape ${tape.name}: ${loaded}`);
            await page.evaluate(() => {
                const g = window.__swfBridge.game;
                const J = (s) => { try { return JSON.parse(s); } catch { return null; } };
                const st = { on: true, rows: new Map(), firsts: new Map() };
                window.__l54 = st;
                const ch = new MessageChannel();
                ch.port1.onmessage = () => {
                    if (!st.on) return;
                    try {
                        const s = J(g.botStatus());
                        if (s && Number.isInteger(s.tick)) {
                            const row = { t: s.tick, level: s.level, hits: s.hits, hits_timer: s.hits_timer, dead: s.dead_frames };
                            if (!st.firsts.has(s.tick)) st.firsts.set(s.tick, row);
                            st.rows.set(s.tick, row);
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
                if (rows.length) rows[rows.length - 1] = window.__l54.firsts.get(rows.at(-1).t);
                return rows;
            });
            const ticks = JSON.parse(await bot('botDrain')).ticks ?? [];
            const t0 = ticks.find((o) => o.t === 0);
            const want = spawnFromBoot(tape.boot);
            if (!t0 || t0.level !== tape.boot.level || t0.x !== want.x || t0.y !== want.y) {
                out.push({ name: tape.name, refused: `the boot did not land — tick 0 at ${JSON.stringify(t0)}` });
                continue;
            }
            const hits = [];
            const restarts = [];
            for (let i = 1; i < sampled.length; i += 1) {
                const a = sampled[i - 1];
                const b = sampled[i];
                if ((b.hits ?? 0) > (a.hits ?? 0)) hits.push(b.t);
                if (b.dead > a.dead && b.t > 2 && b.level === a.level && b.level === tape.boot.level) restarts.push(b.t);
            }
            const crossed = ticks.find((o) => o.level !== tape.boot.level) ?? null;
            out.push({ name: tape.name, ticks: ticks.length - 1, hits, restarts, crossed: crossed && { t: crossed.t, level: crossed.level },
                end: ticks.at(-1), sampledTicks: sampled.length, stream: ticks, sampled });
        } finally {
            await page.close();
        }
    }
    await browser.close();
    return out;
}

async function partGame() {
    const tapes = [];
    for (const G of GOALS) {
        const p = join(OUT, `solve-${TAG}-${G.id}.json`);
        if (!existsSync(p)) continue;
        const row = JSON.parse(readFileSync(p, 'utf8'));
        if (row.tape) tapes.push(row.tape);
    }
    const res = await gameRun(tapes);
    for (const r of res) {
        writeFileSync(join(OUT, `game-${r.name}.json`), `${JSON.stringify(r)}\n`);
        console.log(`GAME ${r.name}: ${r.refused ?? `hits ${JSON.stringify(r.hits)} restarts ${JSON.stringify(r.restarts)} crossed ${JSON.stringify(r.crossed)} end L${r.end.level} (${r.end.x},${r.end.y}) ticks ${r.ticks}`}`);
    }
}

async function partTapes() {
    const p = join(OUT, `candidates-${TAG}${arg('suffix', '')}.json`);
    const cands = JSON.parse(readFileSync(p, 'utf8'));
    const res = await gameRun(cands.map((c) => c.tape));
    for (const r of res) {
        const c = cands.find((x) => x.tape.name === r.name);
        writeFileSync(join(OUT, `game-${r.name}.json`), `${JSON.stringify({ ...r, model: c.model })}\n`);
        console.log(`GAME ${r.name}: ${r.refused ?? `hits ${JSON.stringify(r.hits)} restarts ${JSON.stringify(r.restarts)} crossed ${JSON.stringify(r.crossed)} end L${r.end.level} (${r.end.x.toFixed(2)},${r.end.y.toFixed(2)})`} | model ${JSON.stringify(c.model)}`);
    }
}

/**
 * `--part=search`: a MODEL-side beam search (the model is the game here: `probe-l54axe-witness.mjs`, 13 tapes, x/y
 * byte-identical) for a HITLESS input sequence from the landing into each target sub-region of an exit. Macro steps of
 * `STEP` ticks, one of 9 held sets (none + 8 directions); a node that takes a hit, dies or leaves L54 is dropped; the
 * beam keeps the `BEAM` nodes nearest the target (one per 2-px cell). Two stagings: `route` (leg 435's request: the
 * route's items) and `edge` (the same with only `canSwim` — the edge's own inventory, Progressive Swim). The found
 * tapes go to `routes/candidates-<tag>.json` for `--part=tapes` (the game's verdict). A target the search does not
 * reach is reported as NOT FOUND (evidence of absence only for this search's family, never a proof).
 */
async function partSearch() {
    const { restoreRequest } = await import('./seedlingSolveRequestCodec.js');
    const { levelSourceFromAtlas } = await imp('frontend/modules/seedlingDemo/atlasSource.js');
    const { createRunForStaging } = await imp('frontend/modules/seedlingDemo/tapeRunner.js');
    const { buildSubRegionMap, subRegionAt } = await imp('frontend/modules/flashPanel/seedlingSubRegions.js');
    const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'), 'utf8'));
    const partition = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
    const { map } = buildSubRegionMap({ rules, partition });
    const req = restoreRequest(requestFile());
    const levelSource = levelSourceFromAtlas(req.source.records);
    const STEP = Number(arg('step', '4'));
    const BEAM = Number(arg('beam', '120'));
    const MAXT = Number(arg('max-ticks', '480'));
    // `--idle-prefix=w`: the player stands still for w ticks first (how late may the escape start?)
    const IDLE = Number(arg('idle-prefix', '0'));
    const ONLY_STAGING = arg('stagings', 'route,edge').split(',');
    const edgeItems = Object.fromEntries(Object.keys(req.staging.seam.items).map((k) => [k, k === 'canSwim']));
    const stagings = {
        route: req.staging,
        // the edge's inventory: Progressive Swim only — no item slot (the route's `inventory_slots` holds the sword's)
        edge: { ...req.staging, inventory_slots: [], seam: { ...req.staging.seam, items: edgeItems, primary: 0 } },
    };
    const DIRS = [[], ['up'], ['down'], ['left'], ['right'], ['up', 'left'], ['up', 'right'], ['down', 'left'], ['down', 'right']];
    // the target tiles per sub-region, off the partition (never typed)
    const entry = map.levels.get(54)[0];
    const tilesOf = (sub) => {
        const ch = map.alphabet[entry.subs.indexOf(sub)];
        const out = [];
        entry.rows.forEach((row, ty) => [...row].forEach((c, tx) => { if (c === ch) out.push([(tx + entry.origin[0]) * 16 + 8, (ty + entry.origin[1]) * 16 + 8]); }));
        return out;
    };
    const targets = (arg('targets', 'r18c15,r18c19,r20c6')).split(',');
    const cands = [];
    for (const [sname, staging] of Object.entries(stagings).filter(([n]) => ONLY_STAGING.includes(n))) {
        for (const tsub of targets) {
            const want = `level_54__${tsub}`;
            const tiles = tilesOf(tsub);
            const dist = (x, y) => Math.min(...tiles.map(([cx, cy]) => Math.hypot(cx - x, cy - y)));
            const replay = (seq) => {
                const run = createRunForStaging(staging, levelSource, { scratchPersistence: true });
                for (let k = 0; k < IDLE; k += 1) {
                    run.advance(new Set());
                    if (run.playerHits.length || run.playerDeaths.length || run.level !== 54) return { run, bad: true };
                }
                for (const d of seq) for (let k = 0; k < STEP; k += 1) {
                    run.advance(new Set(DIRS[d]));
                    if (run.playerHits.length || run.playerDeaths.length || run.level !== 54) return { run, bad: true };
                    if (subRegionAt(map, 54, run.state.x, run.state.y) === want) return { run, bad: false, done: true };
                }
                return { run, bad: false, done: false };
            };
            let beam = [{ seq: [], d: dist(136, 456) }];
            let found = null;
            let best = Infinity;
            const t0 = Date.now();
            for (let layer = 0; layer * STEP < MAXT && !found && beam.length; layer += 1) {
                const next = new Map();
                for (const node of beam) {
                    for (let d = 0; d < DIRS.length; d += 1) {
                        const seq = [...node.seq, d];
                        let r;
                        try { r = replay(seq); } catch (e) { continue; }
                        if (r.bad) continue;
                        const { x, y } = r.run.state;
                        if (r.done) { found = { seq, x, y, t: r.run.ticksCompleted ?? null }; break; }
                        const dd = dist(x, y);
                        const cell = `${Math.round(x / 2)},${Math.round(y / 2)}`;
                        if (!next.has(cell) || next.get(cell).d > dd) next.set(cell, { seq, d: dd });
                    }
                    if (found) break;
                }
                beam = [...next.values()].sort((a, b) => a.d - b.d).slice(0, BEAM);
                best = Math.min(best, beam[0]?.d ?? Infinity);
            }
            const ms = Date.now() - t0;
            if (!found) {
                console.log(`SEARCH ${sname}${IDLE ? ` idle${IDLE}` : ''} -> ${tsub}: NOT FOUND within ${MAXT} t (best distance ${best.toFixed(1)} px, beam ${BEAM}, step ${STEP}, ${ms} ms)`);
                cands.push({ staging: sname, idle: IDLE, target: tsub, found: false, best, beam: BEAM, step: STEP, maxTicks: MAXT });
                continue;
            }
            const solution = [...Array(IDLE).fill([]), ...found.seq.flatMap((d) => Array(STEP).fill(DIRS[d]))];
            // trim to the tick it entered, and re-verify on a fresh run (hits, deaths, the sub-region)
            const run = createRunForStaging(staging, levelSource, { scratchPersistence: true });
            let enteredAt = null;
            for (let i = 0; i < solution.length; i += 1) {
                run.advance(new Set(solution[i]));
                if (subRegionAt(map, 54, run.state.x, run.state.y) === want) { enteredAt = i + 1; break; }
            }
            const trimmed = solution.slice(0, enteredAt);
            const model = { hits: run.playerHits.length, deaths: run.playerDeaths.length, enteredAt, end: { x: run.state.x, y: run.state.y } };
            const tape = tapeFromPlan(staging, trimmed, `l54axe-${TAG}-${sname}-to-${tsub}${IDLE ? `-idle${IDLE}` : ''}`);
            cands.push({ staging: sname, idle: IDLE, target: tsub, found: true, model, tape });
            console.log(`SEARCH ${sname}${IDLE ? ` idle${IDLE}` : ''} -> ${tsub}: FOUND, enters at t${enteredAt}, model hits ${model.hits} deaths ${model.deaths} (${ms} ms)`);
        }
    }
    mkdirSync(OUT, { recursive: true });
    const SUF = IDLE ? `-idle${IDLE}` : '';
    writeFileSync(join(OUT, `candidates-${TAG}${SUF}.json`), `${JSON.stringify(cands.filter((c) => c.found))}\n`);
    writeFileSync(join(OUT, `search-${TAG}${SUF}.json`), `${JSON.stringify(cands.map(({ tape, ...c }) => ({ ...c, inputs: tape?.inputs })))}\n`);
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) {
    const part = arg('part', '');
    if (part === 'search') await partSearch();
    else if (part === 'solve') await partSolve();
    else if (part === 'game') await partGame();
    else if (part === 'tapes') await partTapes();
    else { console.log('usage: --part=solve|game|tapes'); process.exit(2); }
}
