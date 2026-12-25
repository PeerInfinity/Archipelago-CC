#!/usr/bin/env node
/**
 * probe-seedling-suitrecord — ⛓ SEEDLING FIDELITY SUITRECORD: THE DARK SUIT'S CONTACTS, ON THE GAME.
 *
 * Plays each shape of `frontend/modules/seedlingDemo/fidelitySuitRecord.js` (a body touched with the suit, and the
 * same keys without it) twice, each run on a FRESH page (headless, logic-only), on the vanilla level set delivered
 * through `botLoadLevels` (an `embedded` shape: on the rooms the game was built with). The page keeps the first `botMobiles()` / `botStatus()` reading of each tick (a staged shape: the last): the touched
 * body's own fields (place, `v`, hits, `hitsTimer`, animation, fade) and the player's hit count. The player's position
 * is the game's drained stream, one row per tick.
 *
 * A shape of `frontend/modules/seedlingDemo/fidelityTurretFreeze.js`, asked for by name in `--only`, adds its `stage`
 * entities to that set first, and records into its own `witness` folder.
 *
 * Run (a dev server at the repo root, and the wasm submodule at its pinned commit):
 *   python3 scripts/serve-nocache.py 8140
 *   node scripts/procgen/probe-seedling-suitrecord.mjs --host=http://localhost:8140 --wait-for-box=3600 --only=sandtrap,sandtrap-ctl --record
 *
 *   --host=<url>    the dev server (default http://localhost:8000)
 *   --only=<name>[,…]   the shapes to play (default: all)
 *   --out=<dir>     write each recording there (default: print only)
 *   --record        write `fixtures/suitrecord-witness/<name>.json` (or the shape's own `witness` folder), only when the two runs are identical and whole
 *
 * Exit 1 when two runs of a shape differ, or a run is incomplete. What the model makes of it is the test's question.
 */
import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
const RUNS = 2;

/** ⛔ NOTHING RUNS ON IMPORT; the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const outOf = (shape) => (flag('record') ? join(MODULE, 'fixtures', shape.witness ?? 'suitrecord-witness') : arg('out', ''));
    const M = (p) => import(join(MODULE, p));
    const { gameVisibleTape } = await M('tapeFormat.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { l25Sets } = await M('fidelityL25ApItem.js');
    const { SUIT_PAGE, SUIT_SHAPES } = await M('fidelitySuitRecord.js');
    const { recordShape, stagedSet } = await M('fidelityTurretFreeze.js');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', SUIT_PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${SUIT_PAGE}`);
        process.exit(0);
    }
    const shapes = arg('only', '') ? arg('only', '').split(',').map(recordShape) : SUIT_SHAPES;
    const { vanilla } = l25Sets(REPO);
    for (const s of shapes) if (outOf(s)) mkdirSync(outOf(s), { recursive: true });

    takeBoxLockOrExit({ name: 'probe-seedling-suitrecord.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (shape, tape, set) => {
        const page = await browser.newPage();
        const errors = [];
        // The logic-only channel loses the GPU device on purpose; that one rejection is the page saying so.
        page.on('pageerror', (e) => { if (!/external Instance reference no longer exists/.test(e.message)) errors.push(e.message); });
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${SUIT_PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => !!window.__runtimeReady, null, T);
            await page.click('#btn-start');
            await page.waitForFunction(() => !!window.__swfBridge?.game?.botStatus, null, T);
            await assertLogicOnlyChannel(page);
            const call = (n, a) => page.evaluate(([name, x]) => String(x === null ? window.__swfBridge.game[name]()
                : window.__swfBridge.game[name](x)), [n, a ?? null]);
            let answer = 'ok';
            for (const c of shape.embedded ? [] : planLevelSetChunks(set).chunks) answer = await call('botLoadLevels', JSON.stringify(c));
            if (answer !== 'ok') throw new Error(`botLoadLevels: ${answer}`);
            const mounted = shape.embedded ? null : JSON.parse(await call('botLevelSet')).active;
            const loaded = await call('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            // One reading per animation frame, inside the page: at most one tick per frame. A gap is reported, never filled.
            // A staged shape keeps the tick's LAST reading: its freeze can put several game frames in one tick (a pickup's
            // release frame), and the model's row is the state after the last of them. `first` = the first one, where it differs.
            // The tape's last tick keeps its first reading: the page runs on after the tape without counting.
            await page.evaluate(({ cls, lastUntil }) => {
                const g = window.__swfBridge.game;
                const rows = window.__suitRows = [];
                let last = -1;
                const read = () => {
                    const m = JSON.parse(g.botMobiles());
                    if (Number.isInteger(m.tick) && (m.tick < lastUntil || m.tick !== last)) {
                        const was = m.tick === last ? rows.pop() : null;
                        last = m.tick;
                        const s = JSON.parse(g.botStatus());
                        rows.push({ t: m.tick, hits: s.hits, timer: s.hits_timer, suit: s.items.hasDarkSuit,
                            bodies: m.mobiles.filter((r) => cls.includes(r.cls.split(/[:.]/).pop())).map((r) => ({
                                cls: r.cls.split(/[:.]/).pop(), x: r.x, y: r.y, vx: r.vx, vy: r.vy, ...(r.enemy === null ? {} : { hits: r.enemy.hits, max: r.enemy.hits_max,
                                timer: r.enemy.hits_timer, dark: r.enemy.hit_by_dark_stuff, active: r.enemy.activated }),
                                anim: r.anim, index: r.anim_index, alpha: r.alpha, destroy: r.destroy })) });
                        if (was) {
                            const { first = was, ...then } = was;
                            const now = rows.at(-1);
                            if (was.first || JSON.stringify(then) !== JSON.stringify(now)) now.first = first;
                        }
                    }
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            }, { cls: [shape.body.cls, ...(shape.body.watch ?? [])], lastUntil: shape.stage ? tape.tick_count : 0 });
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => { const s = JSON.parse(window.__swfBridge.game.botStatus()); return s.finished === true || !!s.error; },
                null, { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const samples = (await page.evaluate(() => window.__suitRows)).filter((r) => r.t > 0 && r.t <= tape.tick_count);
            if (status.error || errors.length) throw new Error(`game: ${status.error || errors[0]}`);
            // the page runs on after the tape, so the damage is the last SAMPLE's, never this late `botStatus`'s
            return { mounted, hits: samples.at(-1)?.hits ?? null, stream: drained.ticks.map((o) => [o.t, o.level, o.x, o.y]), samples };
        } finally {
            await page.close();
        }
    };
    let failed = 0;
    try {
        for (const s of shapes) {
            const tape = s.tape();
            const set = stagedSet(vanilla, s);
            const OUT = outOf(s);
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(s, tape, set));
            const [a, b] = runs;
            const byT = new Map(a.samples.map((r) => [r.t, JSON.stringify(r)]));
            const bad = b.samples.filter((r) => byT.has(r.t) && byT.get(r.t) !== JSON.stringify(r)).map((r) => r.t);
            const same = JSON.stringify(a.stream) === JSON.stringify(b.stream) && a.hits === b.hits && bad.length === 0;
            const all = new Map(runs.flatMap((r) => r.samples).map((r) => [r.t, r]));
            const samples = [...all.values()].sort((p, q) => p.t - q.t);
            const whole = runs.every((r) => r.mounted === (s.embedded ? null : set.set_id) && r.stream.length >= tape.tick_count);
            if (!same || !whole) failed += 1;
            console.log(`${s.name}: ${a.stream.length} positions, ${samples.length} samples of ${tape.tick_count} ticks, hits ${a.hits}; `
                + `${same ? 'the runs agree' : `⛔ THE RUNS DIFFER (samples ${bad.slice(0, 3).join(' ')})`}${whole ? '' : ' ⛔ INCOMPLETE'}`);
            if (OUT && (!flag('record') || (same && whole))) {
                writeFileSync(join(OUT, `${s.name}.json`), `${JSON.stringify({ shape: s.name, page: SUIT_PAGE, set_id: a.mounted,
                    recordedBy: 'scripts/procgen/probe-seedling-suitrecord.mjs --record', ...(s.stage ? { stage: s.stage } : {}), runs: RUNS, runsAgree: same,
                    hits: a.hits, tape, stream: a.stream, samples })}\n`);
            }
        }
    } finally {
        await browser.close();
    }
    process.exit(failed ? 1 : 0);
}
