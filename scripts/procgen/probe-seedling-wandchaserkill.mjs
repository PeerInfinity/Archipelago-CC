#!/usr/bin/env node
/**
 * probe-seedling-wandchaserkill — ⛓ SEEDLING FIDELITY WANDCHASERKILL (wave 75): THE WAND KILL OF A NON-BULB BRIDGED
 * CHASER, ON THE GAME, TICK BY SAMPLED TICK, AGAINST THE MODEL.
 *
 * `WandShot.checkEntity` lands `Enemy.hit(3, p, 0.5, "Wand")` (`Projectiles/WandShot.as:112-124`). At `hitsMax` the
 * class's `startDeath("Wand")` runs: `play("die")` + `dieEffects` (Bob, Flyer, LavaRunner, Jellyfish, Puncher) or
 * `Enemy.startDeath`'s `destroy = true` + `dieEffects` (BobSoldier). `dieEffects("Wand")` adds `Explosion(x, y,
 * ["Player", "Enemy"], max(width, height), 1)` (`Enemies/Enemy.as:189-209`), whose `added()` hits the player and every
 * Enemy whose origin is in the disc (`Projectiles/Explosion.as:45-68`). Wave 74 refused that kill by name for every
 * class but the Bulb; `CONTACT_FIDELITY.wandShotChaserKill` stages it.
 *
 * Every shape runs on a FRESH page (p4g, headless logic-only), on the stripped L38 (its teleporters and `lightalpha`
 * only — waves 64–73's staging room) with the chaser(s) ADDED through `botLoadLevels` under the shape's own `set_id`
 * (the game runs unmodified), and is compared at every sampled tick with the model's replay: the player (exact), its
 * `hits`/`hits_timer`, every WandShot, and every chaser's position, `hits`, `hitsTimer`, "die" and `destroy`, and its
 * removal.
 *
 * Run (a dev server at the repo root):
 *   node scripts/procgen/probe-seedling-wandchaserkill.mjs [--host=http://localhost:8000] [--only=<name>[,…]] [--record] [--dump]
 *   --record   write `fixtures/wandchaserkill-witness/<name>.json` (the shape, its tape and the GAME's samples), which
 *              `fidelityWandChaserKill.test.js` replays against the model — only where the model matches.
 *   --dump     print the game's per-tick changes — a reading aid.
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
import { wandKillTape } from './probe-seedling-wandkill.mjs';
import { WAND_CHASER_KILL_SHAPES } from './wandChaserKillShapes.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');

/** The game's class names of the bridged chasers a shape stages. */
export const CHASER_CLASSES = Object.freeze(['Bob', 'BobSoldier', 'Flyer', 'Jellyfish', 'LavaRunner', 'Puncher', 'Bulb']);

/** The tape for one shape, as `parseTape` takes it (wave 71's seam, RNG and pins; the wand equipped). */
export function wandChaserKillTape(name, shapes = WAND_CHASER_KILL_SHAPES) {
    const w = shapes[name];
    if (!w) throw new Error(`wandChaserKillTape: no shape "${name}"`);
    const base = wandKillTape('turret-kill');
    return {
        ...base,
        name: `wandchaserkill-${name}`,
        description: `fidelity WANDCHASERKILL witness ${name} (probe-seedling-wandchaserkill.mjs)`,
        boot: { ...w.boot }, tick_count: w.ticks, inputs: w.inputs.map((r) => ({ ...r })),
        ...(w.hitsMax ? { seam: { ...base.seam, hits_max: w.hitsMax } } : {}),
    };
}

/** The room's entities as a shape stages them: the teleporters and `lightalpha` of the stripped room, then `stage`. */
export function stagedChaserEntities(entities, w) {
    const keep = entities.filter((e) => e.type === 'teleporter' || e.type === 'lightalpha');
    return [...keep, ...structuredClone(w.stage)];
}

/** The shape's level source: the atlas, with the shape's room stripped and staged. */
export async function wandChaserKillLevelSource(name, shapes = WAND_CHASER_KILL_SHAPES) {
    const w = shapes[name];
    const { atlasLevelSource } = await import(join(MODULE, 'levelSource.js'));
    const atlas = atlasLevelSource();
    return (n) => {
        const rec = atlas(n);
        return n !== w.boot.level ? rec : { ...rec, entities: stagedChaserEntities(rec.entities, w) };
    };
}

/** The GAME's rows of one `botMobiles()` reading: the player, every WandShot, every bridged chaser. */
export function chaserGameRowsOf(mobiles) {
    const rows = mobiles?.mobiles ?? [];
    const player = rows.find((r) => /Player$/.test(r.cls));
    const cls = (r) => CHASER_CLASSES.find((c) => new RegExp(`(^|[:.])${c}$`).test(r.cls)) ?? null;
    return {
        player: player ? { x: player.x, y: player.y } : null,
        shots: rows.filter((r) => /WandShot$/.test(r.cls)).map((r) => ({ x: r.x, y: r.y, anim: r.anim })),
        bodies: rows.filter((r) => cls(r) !== null).map((r) => ({
            cls: cls(r), x: r.x, y: r.y, vx: r.vx, vy: r.vy, anim: r.anim ?? '', destroy: r.destroy === true,
            hits: r.enemy?.hits ?? null, hitsTimer: r.enemy?.hits_timer ?? null,
        })),
    };
}

/**
 * The MODEL's readings, one per tick (index 0 = boot): the player, its `hits`/`hitsTimer`, every live shot, every
 * chaser (`run.entities('chasers')`: removed bodies are absent), and at the end the kills, blasts and player hits.
 */
export async function modelWandChaserKillSamples(tape, switches, { levelSource }) {
    const M = (p) => import(join(MODULE, p));
    const { createTapeStepper } = await M('tapeRunner.js');
    const { withContactFidelity } = await M('contactFidelity.js');
    const { withWandVerb } = await M('wandVerb.js');
    const { CHASERS } = await M('chasers.js');
    const col = [];
    let error = null;
    let final = null;
    withWandVerb(true, () => withContactFidelity(switches, () => {
        let run = null;
        const st = createTapeStepper(tape, { levelSource, onTick: (t, s, h, rn) => { run = rn; } });
        try {
            let r = st.next();
            while (!r.done) {
                const o = r.value.observation;
                col[o.t] = {
                    px: o.x, py: o.y, level: run ? run.level : tape.boot.level,
                    hits: run?.damage?.hits ?? null, hitsTimer: run?.damage?.hitsTimer ?? null,
                    shots: (run?.wandShotsLive ?? []).filter((s) => !s.removed).map((s) => ({ x: s.x, y: s.y, anim: s.anim })),
                    bodies: (run?.entities('chasers') ?? []).map((c) => ({ cls: CHASERS[c.tag].as3, id: c.id, x: c.x, y: c.y,
                        hits: c.hits, hitsTimer: c.hitsTimer, dying: c.dying === true, destroy: c.destroy === true })),
                };
                r = st.next();
            }
        } catch (e) {
            error = e.message;
        }
        final = run ? {
            chaserHits: run.wandChaserHits, kills: run.wandKills, blasts: run.wandKillBlasts,
            chaserKills: run.chaserKills, blastBodyHits: run.wandKillBlastBodyHits,
            playerHits: (run.playerHits ?? []).map((h) => ({ t: h.t, source: h.source })),
        } : null;
    }));
    return { col, error, final };
}

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/**
 * Compare one game sample against the model's reading at its tick (`m`) and, for the bodies, the reading one tick
 * later too (`m1`: the game's body rows may lead its player row by one tick). Returns the disagreements, as text.
 */
export function compareChaserKillSample(t, g, m, m1) {
    const out = [];
    if (!m) return [`t ${t}: the model has no reading`];
    if (!g.player || !near(g.player.x, m.px) || !near(g.player.y, m.py)) {
        out.push(`t ${t}: player game (${g.player?.x}, ${g.player?.y}) model (${m.px}, ${m.py})`);
    }
    if (g.hits !== undefined && g.hits !== null && (g.hits !== m.hits || g.hitsTimer !== m.hitsTimer)) {
        out.push(`t ${t}: player hits/hits_timer game ${g.hits}/${g.hitsTimer} model ${m.hits}/${m.hitsTimer}`);
    }
    if (g.shots.length !== m.shots.length) out.push(`t ${t}: shots game ${JSON.stringify(g.shots)} model ${JSON.stringify(m.shots)}`);
    for (const s of g.shots) {
        if (!m.shots.some((x) => near(x.x, s.x) && near(x.y, s.y))) {
            out.push(`t ${t}: the game's shot at (${s.x}, ${s.y}) has no model shot (${JSON.stringify(m.shots)})`);
        }
    }
    const fits = (gb, mm) => mm && mm.bodies.length === g.bodies.length && mm.bodies.some((b) => b.cls === gb.cls
        && near(b.x, gb.x, 1e-6) && near(b.y, gb.y, 1e-6) && b.hits === gb.hits && b.hitsTimer === gb.hitsTimer
        && b.dying === (gb.anim === 'die' || (b.dying && gb.destroy)) && b.destroy === gb.destroy);
    for (const gb of g.bodies) {
        if (!fits(gb, m) && !fits(gb, m1)) {
            out.push(`t ${t}: ${gb.cls} game (${gb.x}, ${gb.y}) h${gb.hits} ht${gb.hitsTimer} "${gb.anim}" D${gb.destroy} `
                + `model ${JSON.stringify(m.bodies.map((b) => [b.cls, b.x, b.y, b.hits, b.hitsTimer, b.dying, b.destroy]))}`);
        }
    }
    if (g.bodies.length !== m.bodies.length && (!m1 || g.bodies.length !== m1.bodies.length)) {
        out.push(`t ${t}: bodies game ${g.bodies.length} model ${m.bodies.length}`);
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
    const vanilla = vanillaRecordSet(EMBED, MAP).set;
    const setFor = (name) => {
        const w = WAND_CHASER_KILL_SHAPES[name];
        return { ...vanilla, set_id: `${vanilla.set_id}-wck-${name}`, rooms: vanilla.rooms.map((r) => (r.id !== w.boot.level ? r
            : { ...r, source: { record: { ...r.source.record, entities: stagedChaserEntities(r.source.record.entities, w) } } })) };
    };
    console.log(`PAGE: ${PAGE} · delivered ${vanilla.set_id}`);

    takeBoxLockOrExit({ name: 'probe-seedling-wandchaserkill.mjs', kind: 'browser' });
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
    const play = async (set, tape) => {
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
                frames.push({ t: m.tick ?? s.tick, stick: s.tick, level: s.level, hits: s.hits ?? null,
                    hitsTimer: s.hits_timer ?? null, rows: chaserGameRowsOf(m), raw: DUMP ? m : null });
                return s.finished ? s : null;
            }, 10 * 60 * 1000, 10);
            return { status, mounted, frames };
        } finally {
            await page.close();
        }
    };
    try {
        const only = arg('only', null)?.split(',');
        for (const name of Object.keys(WAND_CHASER_KILL_SHAPES)) {
            if (only && !only.includes(name)) continue;
            const w = WAND_CHASER_KILL_SHAPES[name];
            const set = setFor(name);
            const tape = parseTape(JSON.stringify(wandChaserKillTape(name)));
            const levelSource = await wandChaserKillLevelSource(name);
            const model = await modelWandChaserKillSamples(tape, w.switches, { levelSource });
            const g = await play(set, tape);
            const byTick = new Map();
            for (const f of g.frames) {
                if (Number.isInteger(f.t) && f.t >= 0 && f.t <= tape.tick_count && f.rows.player && !byTick.has(f.t)) {
                    byTick.set(f.t, f.stick === f.t ? f : { ...f, hits: null, hitsTimer: null });
                }
            }
            const samples = [...byTick.values()].sort((a, b) => a.t - b.t).filter((f) => f.t > 0 && f.level === tape.boot.level);
            const dis = samples.flatMap((f) => compareChaserKillSample(f.t, { ...f.rows, hits: f.hits, hitsTimer: f.hitsTimer },
                model.col[f.t], model.col[f.t + 1]));
            if (DUMP) {
                let prev = '';
                for (const f of samples) {
                    const line = JSON.stringify({ p: [f.rows.player.x, f.rows.player.y], hits: f.hits, ht: f.hitsTimer,
                        shots: f.rows.shots.map((s) => [s.x, s.y, s.anim]),
                        b: f.rows.bodies.map((b) => [b.cls, b.x, b.y, b.anim, b.hits, b.hitsTimer, b.destroy]),
                        other: (f.raw?.mobiles ?? []).filter((r) => !/Player$|WandShot$/.test(r.cls)
                            && !CHASER_CLASSES.some((c) => r.cls.endsWith(c))).map((r) => [r.cls, r.x, r.y, r.anim]) });
                    if (line !== prev) console.log(`DUMP ${name} t${f.t} ${line}`);
                    prev = line;
                }
            }
            console.log(`ROW ${JSON.stringify({ name, set_id: set.set_id, mounted: g.mounted?.active, samples: samples.length,
                gameHits: g.status?.hits ?? null, modelError: model.error, modelKills: model.final?.kills ?? null,
                modelBlasts: model.final?.blasts ?? null, modelPlayerHits: model.final?.playerHits ?? null,
                modelChaserKills: model.final?.chaserKills ?? null })}`);
            check(`${name}: the game ran on the staged set`, g.mounted?.active === set.set_id, `${g.mounted?.active}`);
            check(`${name}: the model runs the tape`, model.error === null, model.error ?? '');
            check(`${name}: every player row, hit, shot and chaser is the model's at every sampled tick`,
                dis.length === 0, dis.slice(0, 8).join(' | '));
            if (RECORD && dis.length === 0 && model.error === null) {
                const dir = join(MODULE, 'fixtures', 'wandchaserkill-witness');
                mkdirSync(dir, { recursive: true });
                const out = {
                    name, page: PAGE, set_id: set.set_id, delivered_set: vanilla.set_id,
                    recordedBy: 'scripts/procgen/probe-seedling-wandchaserkill.mjs --record',
                    note: w.note,
                    sampleFormat: 'the GAME\'s rows (`botMobiles()`: the player, every WandShot, every bridged chaser with '
                        + 'its hits / hits_timer / anim / destroy; `botStatus()`\'s `hits`/`hits_timer` where read on the same '
                        + 'tick) at each sampled tick',
                    stage: w.stage, switches: w.switches,
                    hits: g.status?.hits ?? null,
                    samples: samples.map((f) => ({ t: f.t, ...f.rows, hits: f.hits, hitsTimer: f.hitsTimer })),
                    tape: wandChaserKillTape(name),
                };
                writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(out)}\n`);
                console.log(`recorded fixtures/wandchaserkill-witness/${name}.json — ${out.samples.length} sample(s)`);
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
