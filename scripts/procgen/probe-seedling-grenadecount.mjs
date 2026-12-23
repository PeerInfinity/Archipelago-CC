#!/usr/bin/env node
/**
 * probe-seedling-grenadecount — ⛓ SEEDLING FIDELITY GRENADECOUNT: WHEN A KILL LOCK OPENS IN A ROOM WITH A PLACED
 * GRENADE, ON THE GAME, TICK BY TICK.
 *
 * `Lock.checkEnemies()` latches a `tset == -1` lock when `Game.totalEnemies() == 0` (`Puzzlements/Lock.as:112-118`),
 * and `totalEnemies()` counts `classCount(Grenade)` (`Game.as:1855-1882`). `Grenade.animEnd` blasts at the end of
 * "explode" and calls `FP.world.remove(this)` at the end of "hit" (`Enemies/Grenade.as:131-148`), and
 * `World.removeUpdate` is what lowers the count. So the lock should wait for the grenade's REMOVAL, not its blast.
 *
 * The shapes (the staged ones on the stripped L38 of `wandChaserKillShapes.js`, its `lavarunner-kill` prefix):
 *   grenade-last   the runner is killed and removed while the grenade is dormant; the player presses the lock in the
 *                  corridor for longer than the lock's fade (it must stay shut), leaves, arms the grenade, returns and
 *                  presses until the lock opens.
 *   runner-last    the control: the grenade is gone first and the RUNNER is the last counted body, so the lock's own
 *                  delay after a removal is measured without a grenade in it.
 *   l78-a, l78-b   vanilla L78, two long tapes that end in L79 (fixture-only shapes: their tape is in the fixture).
 *
 * Every run is a FRESH page (headless logic-only) with the level set delivered through `botLoadLevels`. The page keeps
 * the first `botMobiles()` reading of each tick (and `botActivators()` where the build has it: p4h); the player's
 * position is the game's own drained stream, one row per tick.
 *
 * Run (a dev server at the repo root):
 *   node scripts/procgen/probe-seedling-grenadecount.mjs [--host=http://localhost:8000] [--page=seedling_bot_ap_p4g]
 *        [--only=<name>[,…]] [--runs=2] [--record]
 *   --record   write `fixtures/grenadecount-witness/<name>.json`, only when every run of the shape is identical.
 * Prints `PASS:`/`FAIL:` rows and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. Takes the box lock (kind `browser`).
 */

import { chromium } from 'playwright';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';
import { stagedChaserEntities } from './probe-seedling-wandchaserkill.mjs';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
export const WITNESS_DIR = join(MODULE, 'fixtures', 'grenadecount-witness');
export const SHAPES = Object.freeze(['grenade-last', 'runner-last', 'l78-a', 'l78-b']);
/** `totalEnemies()`'s classes that these rooms can hold (`Game.as:1855-1882`; a `LavaTrap` is not one). */
const COUNTED = Object.freeze(['LavaRunner', 'Grenade']);

export const readWitness = (name) => JSON.parse(readFileSync(join(WITNESS_DIR, `${name}.json`), 'utf8'));

/** The shape's level source: the atlas, with a staged shape's room stripped and staged. */
export async function grenadeCountLevelSource(w) {
    const { atlasLevelSource } = await import(join(MODULE, 'levelSource.js'));
    const atlas = atlasLevelSource();
    if (!w.stage) return atlas;
    return (n) => {
        const rec = atlas(n);
        return n !== w.tape.boot.level ? rec : { ...rec, entities: stagedChaserEntities(rec.entities, w) };
    };
}

const shortCls = (c) => c.split(/[:.]/).at(-1);

/**
 * What one game run says. `last(cls)`: the last sampled tick that still holds a body of the class; `first after`: the
 * first sampled tick without it. Where both neighbours were sampled the removal tick is exact (`exact`).
 */
export function readRun(run) {
    const samples = run.samples;
    const gone = {};
    for (const cls of COUNTED) {
        const has = samples.filter((s) => s.bodies.some((b) => b.cls === cls));
        if (!has.length) continue;
        const last = has.at(-1).t;
        const next = samples.find((s) => s.t > last)?.t ?? null;
        gone[cls] = { last, gone: next, exact: next === last + 1 };
    }
    const hit = samples.filter((s) => s.bodies.some((b) => b.cls === 'Grenade' && b.anim === 'hit'));
    const pre = hit.length ? samples.filter((s) => s.t < hit[0].t).at(-1) : null;
    const zero = samples.find((s) => !s.bodies.some((b) => COUNTED.includes(b.cls)))?.t ?? null;
    const active = samples.find((s) => s.locks?.some((l) => l.t === -1 && l.active))?.t ?? null;
    const open = samples.find((s) => s.locks && s.level === samples[0].level
        && s.locks.some((l) => l.t === -1 && l.type === ''))?.t ?? null;
    return { gone, blast: hit.length ? { t: hit[0].t, exact: pre?.t === hit[0].t - 1 } : null, zero, active, open };
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door); the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const PAGE = arg('page', 'seedling_bot_ap_p4g');
    const RUNS = Number(arg('runs', '2'));
    const only = arg('only', SHAPES.join(',')).split(',');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const M = (p) => import(join(MODULE, p));
    const { parseTape, gameVisibleTape, gameStreamFromDrain } = await M('tapeFormat.js');
    const { vanillaRecordSet } = await M('levelSetExporter.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const readJson = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
    const vanilla = vanillaRecordSet(readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json'),
        readJson('frontend/modules/flashPanel/atlases/seedling-map.json')).set;
    const setFor = (w) => (!w.stage ? vanilla : { ...vanilla, set_id: `${vanilla.set_id}-gc-${w.name}`,
        rooms: vanilla.rooms.map((r) => (r.id !== w.tape.boot.level ? r : { ...r, source: { record: {
            ...r.source.record, entities: stagedChaserEntities(r.source.record.entities, w) } } })) });
    let failed = 0;
    const check = (label, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed += 1;
    };

    takeBoxLockOrExit({ name: 'probe-seedling-grenadecount.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (set, tape) => {
        const page = await browser.newPage();
        const errors = [];
        // The logic-only channel loses the GPU device on purpose; that one rejection is the page saying so.
        page.on('pageerror', (e) => { if (!/external Instance reference no longer exists/.test(e.message)) errors.push(e.message); });
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => !!window.__runtimeReady, null, T);
            await page.click('#btn-start');
            await page.waitForFunction(() => !!window.__swfBridge?.game?.botStatus, null, T);
            await assertLogicOnlyChannel(page);
            const call = (n, a) => page.evaluate(([name, x]) => String(x === null ? window.__swfBridge.game[name]()
                : window.__swfBridge.game[name](x)), [n, a ?? null]);
            let answer;
            for (const c of planLevelSetChunks(set).chunks) answer = await call('botLoadLevels', JSON.stringify(c));
            if (answer !== 'ok') throw new Error(`botLoadLevels: ${answer}`);
            const mounted = JSON.parse(await call('botLevelSet')).active;
            const loaded = await call('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            // One reading per animation frame, inside the page: the game ticks at most once per frame, so no tick is missed
            // while the page is not throttled (a gap is reported, never filled).
            await page.evaluate(() => {
                const g = window.__swfBridge.game;
                const rows = window.__gcRows = [];
                let last = -1;
                const read = () => {
                    const m = JSON.parse(g.botMobiles());
                    if (Number.isInteger(m.tick) && m.tick !== last) {
                        last = m.tick;
                        rows.push([m, typeof g.botActivators === 'function' ? JSON.parse(g.botActivators()) : null]);
                    }
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            });
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => JSON.parse(window.__swfBridge.game.botStatus()).finished === true, null,
                { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const rows = await page.evaluate(() => window.__gcRows);
            if (status.error || errors.length) throw new Error(`game: ${status.error || errors[0]}`);
            const levelAt = new Map(drained.ticks.map((o) => [o.t, o.level]));
            const samples = rows.filter(([m]) => m.tick > 0 && m.tick <= tape.tick_count).map(([m, a]) => ({
                t: m.tick, level: levelAt.get(m.tick) ?? null,
                bodies: m.mobiles.filter((r) => COUNTED.includes(shortCls(r.cls))).map((r) => ({
                    cls: shortCls(r.cls), x: r.x, y: r.y, anim: r.anim ?? '', index: r.anim_index, collidable: r.collidable })),
                ...(a ? { locks: a.activators.filter((l) => shortCls(l.cls) === 'Lock')
                    .map(({ x, y, alpha, active, type, t }) => ({ x, y, alpha, active, type, t })) } : {}),
            }));
            return { mounted, hits: status.hits, transitions: gameStreamFromDrain(drained).derived ?? null,
                stream: drained.ticks.map((o) => [o.t, o.level, o.x, o.y]), samples };
        } finally {
            await page.close();
        }
    };
    try {
        for (const name of only) {
            const w = readWitness(name);
            const set = setFor(w);
            const tape = parseTape(JSON.stringify(w.tape));
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(set, tape));
            for (const [i, r] of runs.entries()) {
                const here = r.samples.filter((s) => s.level === tape.boot.level);
                console.log(`ROW ${JSON.stringify({ name, page: PAGE, run: i, mounted: r.mounted, hits: r.hits,
                    observations: r.stream.length, samples: r.samples.length, of: tape.tick_count,
                    ...readRun({ samples: here }), end: r.stream.at(-1) })}`);
                check(`${name} #${i}: the game ran on the delivered set`, r.mounted === set.set_id, r.mounted);
            }
            const same = runs.every((r) => JSON.stringify(r.stream) === JSON.stringify(runs[0].stream));
            check(`${name}: ${RUNS} run(s) agree on every position`, same);
            const byT = new Map(runs[0].samples.map((s) => [s.t, JSON.stringify(s)]));
            const bad = runs.slice(1).flatMap((r) => r.samples.filter((s) => byT.has(s.t) && byT.get(s.t) !== JSON.stringify(s)));
            check(`${name}: ${RUNS} run(s) agree on every body sampled in both`, bad.length === 0, bad.slice(0, 2)
                .map((s) => `t${s.t}`).join(' '));
            if (flag('record') && same && bad.length === 0) {
                const all = new Map();
                for (const r of runs) for (const s of r.samples) all.set(s.t, s);
                const { name: n, note, stage, tape: raw } = w;
                writeFileSync(join(WITNESS_DIR, `${name}.json`), `${JSON.stringify({ name: n, note, stage,
                    page: PAGE, set_id: set.set_id, runs: RUNS,
                    recordedBy: 'scripts/procgen/probe-seedling-grenadecount.mjs --record',
                    hits: runs[0].hits, tape: raw, stream: runs[0].stream,
                    samples: [...all.values()].sort((a, b) => a.t - b.t) })}\n`);
                console.log(`recorded fixtures/grenadecount-witness/${name}.json`);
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
