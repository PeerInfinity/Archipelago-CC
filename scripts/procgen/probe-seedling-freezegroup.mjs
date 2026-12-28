#!/usr/bin/env node
/**
 * probe-seedling-freezegroup — ⛓ SEEDLING FIDELITY FREEZEGROUP: WHAT KEEPS MOVING WHILE THE GAME IS FROZEN, ON THE GAME.
 *
 * Plays each shape of `frontend/modules/seedlingDemo/fidelityFreezeGroup.js` twice, each run on a FRESH page (headless,
 * logic-only), on its level set delivered through `botLoadLevels` (an `embedded` shape: on the rooms the game was built
 * with). A tick can hold many game frames (a pickup's 150, a rock's 172), so the page keeps each tick's LAST reading of
 * `botMobiles()` / `botStatus()`: the enemies, their shots and the blocks, the player's hit count and the game's clock.
 * The player's position is the game's drained stream, one row per tick.
 *
 * Run (a dev server at the repo root, and the wasm submodule at its pinned commit):
 *   python3 scripts/serve-nocache.py 8190
 *   node scripts/procgen/probe-seedling-freezegroup.mjs --host=http://localhost:8190 --wait-for-box=3600 --only=rock-turrets --record
 *
 *   --host=<url>    the dev server (default http://localhost:8000)
 *   --group=gaps    the shapes of `fidelityFreezeGaps.js` instead, into `fixtures/freezegaps-witness/`
 *   --group=timers  the shapes of `fidelityFreezeTimers.js`, into `fixtures/freezetimers-witness/`
 *   --only=<name>[,…]   the shapes to play (default: all)
 *   --out=<dir>     write each recording there (default: print only)
 *   --record        write `fixtures/freeze-witness/<name>.json`, only when the two runs are identical and whole
 *   --runs=<n>      plays per shape (default and least 2); every play is compared with the first
 *   --plays=<dir>   write every play there too, the ones that differ included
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

/** ⛔ NOTHING RUNS ON IMPORT; the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const M = (p) => import(join(MODULE, p));
    const RUNS = Math.max(2, Number(arg('runs', '2')));
    const PLAYS = arg('plays', '');
    const { gameVisibleTape } = await M('tapeFormat.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { l25Sets } = await M('fidelityL25ApItem.js');
    const { FREEZEGROUP_CLASSES, FREEZEGROUP_PAGE, FREEZEGROUP_SHAPES, FREEZEGROUP_WITNESS_DIR, freezeSet, freezeShape } = await M('fidelityFreezeGroup.js');
    const { FREEZEGAPS_SHAPES, FREEZEGAPS_WITNESS_DIR, freezeGapShape } = await M('fidelityFreezeGaps.js');
    const { FREEZETIMERS_SHAPES, FREEZETIMERS_WITNESS_DIR, freezeTimerShape } = await M('fidelityFreezeTimers.js');
    const GROUPS = {
        group: { all: FREEZEGROUP_SHAPES, one: freezeShape, dir: FREEZEGROUP_WITNESS_DIR },
        gaps: { all: FREEZEGAPS_SHAPES, one: freezeGapShape, dir: FREEZEGAPS_WITNESS_DIR },
        timers: { all: FREEZETIMERS_SHAPES, one: freezeTimerShape, dir: FREEZETIMERS_WITNESS_DIR },
    };
    const group = GROUPS[arg('group', 'group')];
    if (!group) throw new Error(`--group=${arg('group', 'group')}: one of ${Object.keys(GROUPS).join(', ')}`);
    const OUT = flag('record') ? join(MODULE, 'fixtures', group.dir) : arg('out', '');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', FREEZEGROUP_PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${FREEZEGROUP_PAGE}`);
        process.exit(0);
    }
    const shapes = arg('only', '') ? arg('only', '').split(',').map(group.one) : group.all;
    const { vanilla } = l25Sets(REPO);
    for (const dir of [OUT, PLAYS]) if (dir) mkdirSync(dir, { recursive: true });

    takeBoxLockOrExit({ name: 'probe-seedling-freezegroup.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (shape, tape, set) => {
        const page = await browser.newPage();
        const errors = [];
        // The logic-only channel loses the GPU device on purpose; that one rejection is the page saying so.
        page.on('pageerror', (e) => { if (!/external Instance reference no longer exists/.test(e.message)) errors.push(e.message); });
        try {
            await page.goto(`${HOST}/frontend/modules/flashPanel/wasm/${FREEZEGROUP_PAGE}/game.html`, { waitUntil: 'domcontentloaded' });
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
            // The tape's last tick keeps its first reading: the page runs on after the tape without counting.
            await page.evaluate(({ classes, lastUntil, slash }) => {
                const g = window.__swfBridge.game;
                const rows = window.__freezeRows = [];
                const name = (r) => r.cls.split(/[:.]/).pop();
                let last = -1;
                const read = () => {
                    const m = JSON.parse(g.botMobiles());
                    if (Number.isInteger(m.tick) && (m.tick < lastUntil || m.tick !== last)) {
                        if (m.tick === last) rows.pop();
                        last = m.tick;
                        const s = JSON.parse(g.botStatus());
                        rows.push({ t: m.tick, hits: s.hits, timer: s.hits_timer, time: s.game_time, ...(slash ? { slash: s.slash } : {}),
                            bodies: m.mobiles.filter((r) => classes.includes(name(r))).map((r) => ({ cls: name(r), x: r.x, y: r.y,
                                vx: r.vx, vy: r.vy, anim: r.anim, index: r.anim_index, angle: r.angle,
                                ...(r.enemy === null ? {} : { hits: r.enemy.hits, timer: r.enemy.hits_timer }) })) });
                    }
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            }, { classes: [...FREEZEGROUP_CLASSES], lastUntil: tape.tick_count, slash: shape.slash === true });
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => { const s = JSON.parse(window.__swfBridge.game.botStatus()); return s.finished === true || !!s.error; },
                null, { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const samples = (await page.evaluate(() => window.__freezeRows)).filter((r) => r.t > 0 && r.t <= tape.tick_count);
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
            const set = freezeSet(vanilla, s);
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(s, tape, set));
            if (PLAYS) runs.forEach((r, i) => writeFileSync(join(PLAYS, `${s.name}.play${i + 1}.json`), `${JSON.stringify({ shape: s.name, ...r })}\n`));
            const [a] = runs;
            const byT = new Map(a.samples.map((r) => [r.t, r]));
            // A clock the shape does not declare is whatever the page booted with: said when it differs, not a difference.
            const text = (r) => JSON.stringify(s.time ? r : { ...r, time: null });
            const bad = [];
            let same = true;
            runs.slice(1).forEach((b, i) => {
                const met = b.samples.filter((r) => byT.has(r.t));
                const off = met.filter((r) => text(byT.get(r.t)) !== text(r));
                if (off.length) console.log(`  play ${i + 2} differs from play 1 on ${off.length} samples, first:\n  ${JSON.stringify(byT.get(off[0].t))}\n  ${JSON.stringify(off[0])}`);
                const clocks = [...new Set(met.map((r) => r.time - byT.get(r.t).time))];
                if (clocks.some((c) => c !== 0)) console.log(`  play ${i + 2}'s clock is off play 1's by ${clocks.slice(0, 5)} (${s.time ? 'declared' : 'not declared'})`);
                bad.push(...off.map((r) => r.t));
                same &&= off.length === 0 && JSON.stringify(a.stream) === JSON.stringify(b.stream) && a.hits === b.hits;
            });
            const all = new Map(runs.flatMap((r) => r.samples).map((r) => [r.t, r]));
            const samples = [...all.values()].sort((p, q) => p.t - q.t);
            const whole = runs.every((r) => r.mounted === (s.embedded ? null : set.set_id) && r.stream.length >= tape.tick_count);
            if (!same || !whole) failed += 1;
            console.log(`${s.name}: ${a.stream.length} positions, ${samples.length} samples of ${tape.tick_count} ticks, hits ${a.hits}; `
                + `${same ? 'the runs agree' : `⛔ THE RUNS DIFFER (samples ${bad.slice(0, 3).join(' ')})`}${whole ? '' : ' ⛔ INCOMPLETE'}`);
            if (OUT && (!flag('record') || (same && whole))) {
                writeFileSync(join(OUT, `${s.name}.json`), `${JSON.stringify({ shape: s.name, page: FREEZEGROUP_PAGE, set_id: a.mounted,
                    recordedBy: 'scripts/procgen/probe-seedling-freezegroup.mjs --record', ...(s.stage ? { stage: s.stage } : {}), ...(s.note ? { note: s.note } : {}), runs: RUNS, runsAgree: same,
                    hits: a.hits, tape, stream: a.stream, samples })}\n`);
            }
        }
    } finally {
        await browser.close();
    }
    process.exit(failed ? 1 : 0);
}
