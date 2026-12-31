#!/usr/bin/env node
/**
 * probe-seedling-podtrap — ⛓ SEEDLING FIDELITY PODTRAP: A SAND TRAP AGAINST A PUSHED BLOCK, AND A POD THAT CLOSES ON
 * THE PLAYER, ON THE GAME.
 *
 * Plays each shape of `frontend/modules/seedlingDemo/fidelityPodTrap.js` twice, each run on a FRESH page (headless,
 * logic-only), on the vanilla level set delivered through `botLoadLevels`. The page keeps the first `botMobiles()` /
 * `botStatus()` reading of each tick: the blocks, the sand traps, the Owl, the pods and the player's hit count. The
 * player's position is the game's drained stream, one row per tick.
 *
 * Run (a dev server at the repo root, and the wasm submodule at its pinned commit):
 *   python3 scripts/serve-nocache.py 8140
 *   node scripts/procgen/probe-seedling-podtrap.mjs --host=http://localhost:8140 --wait-for-box=3600 --only=trap-below --record
 *
 *   --table=<t>     `podtrap` (default), or `blockenemies`: a pushed block against other enemies
 *                   (`fidelityBlockEnemies.js`, `fixtures/blockenemies-witness/`, some shapes on a staged room)
 *                   `drillsight`: a drill on a room's first update (`fidelityDrillSight.js`, `fixtures/drillsight-witness/`)
 *                   `lavatongue`: a lava trap's tongue ride (`fidelityLavaTongue.js`, `fixtures/lavatongue-witness/`);
 *                   its samples also hold the game clock, whether input is received, and each trap's sprite frame
 *                   `traphits`: weapons against a lava trap (`fidelityTrapHits.js`, `fixtures/traphits-witness/`); as
 *                   `lavatongue`, and each body's hit timer and its `hitByDarkStuff`
 *                   `firewand`: the Fire Wand (`fidelityFireWand.js`, `fixtures/firewand-witness/`, played on p4h); its samples
 *                   also hold the count of sword tests, the item slots, the slots on X and C, and the room's cleared tags
 *                   `plainweapons`: the ordinary Fire and Wand (`fidelityPlainWeapons.js`, `fixtures/plainweapons-witness/`, p4h); as
 *                   `firewand`, and `frozen` holds the first dead frames of every tick that stands still, whatever freezes it
 *                   `pickuptouch`: the talk key let go as a pickup with a text is touched (`fidelityPickupTouch.js`,
 *                   `fixtures/pickuptouch-witness/`, played on p4h); samples as `firewand`
 *                   `botride`: a ride the Bot planned itself (`fidelityBotRide.js`, `fixtures/botride-witness/`, played on p4h);
 *                   samples as `lavatongue`
 *                   A shape with `menus: [{at, frames}]` opens the V menu from its tape (V let go on tick `at`, which stops
 *                   the tape's clock) and closes it with a real key after `frames` frozen frames; `frozen` then holds one
 *                   reading per frozen frame
 *   --host=<url>    the dev server (default http://localhost:8000)
 *   --only=<name>[,…]   the shapes to play (default: all)
 *   --out=<dir>     write each recording there (default: print only), and beside it `<name>.plays.json`, both plays as read
 *   --record        write `fixtures/podtrap-witness/<name>.json`, only when the two runs are identical and whole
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

/** Two runs' dead-frame readings, on the frames both of them caught. */
const deadRowsAgree = (a, b) => {
    const seen = new Map(a.map((r) => [`${r.t}/${r.k}`, JSON.stringify(r)]));
    return b.every((r) => !seen.has(`${r.t}/${r.k}`) || seen.get(`${r.t}/${r.k}`) === JSON.stringify(r));
};

/** ⛔ NOTHING RUNS ON IMPORT; the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    const M = (p) => import(join(MODULE, p));
    const { gameVisibleTape } = await M('tapeFormat.js');
    const { planLevelSetChunks } = await M('levelSetValidator.js');
    const { l25Sets } = await M('fidelityL25ApItem.js');
    const TABLE = arg('table', 'podtrap');
    const { PODTRAP_PAGE, PODTRAP_SHAPES, podTrapShape } = await M('fidelityPodTrap.js');
    const E = await M('fidelityBlockEnemies.js');
    const D = await M('fidelityDrillSight.js');
    const L = await M('fidelityLavaTongue.js');
    const H = await M('fidelityTrapHits.js');
    const F = await M('fidelityFireWand.js');
    const W = await M('fidelityPlainWeapons.js');
    const B = await M('fidelityBotRide.js');
    const P = await M('fidelityPickupTouch.js');
    const table = {
        podtrap: { shapes: PODTRAP_SHAPES, shapeOf: podTrapShape, dir: 'podtrap-witness', setOf: (vanilla) => vanilla,
            classes: ['PushableBlock', 'SandTrap', 'FinalBoss'], collidable: false },
        blockenemies: { shapes: E.BLOCKENEMIES_SHAPES, shapeOf: E.blockEnemiesShape, dir: E.BLOCKENEMIES_WITNESS_DIR,
            setOf: E.blockEnemiesSet, classes: [...E.BLOCKENEMIES_CLASSES], collidable: true },
        drillsight: { shapes: D.DRILLSIGHT_SHAPES, shapeOf: D.drillSightShape, dir: D.DRILLSIGHT_WITNESS_DIR,
            setOf: (vanilla) => vanilla, classes: [...D.DRILLSIGHT_CLASSES], collidable: false },
        lavatongue: { shapes: L.LAVATONGUE_SHAPES, shapeOf: L.lavaTongueShape, dir: L.LAVATONGUE_WITNESS_DIR,
            setOf: (vanilla) => vanilla, classes: [...L.LAVATONGUE_CLASSES], collidable: false, clock: true },
        traphits: { shapes: H.TRAPHITS_SHAPES, shapeOf: H.trapHitsShape, dir: H.TRAPHITS_WITNESS_DIR,
            setOf: (vanilla) => vanilla, classes: [...H.TRAPHITS_CLASSES], collidable: false, clock: true, damage: true },
        firewand: { shapes: F.FIREWAND_SHAPES, shapeOf: F.fireWandShape, dir: F.FIREWAND_WITNESS_DIR, page: F.FIREWAND_PAGE,
            setOf: (vanilla) => vanilla, classes: [...F.FIREWAND_CLASSES], collidable: false, damage: true, weapons: true },
        plainweapons: { shapes: W.PLAINWEAPONS_SHAPES, shapeOf: W.plainWeaponsShape, dir: W.PLAINWEAPONS_WITNESS_DIR, page: W.PLAINWEAPONS_PAGE,
            setOf: (vanilla) => vanilla, classes: [...W.PLAINWEAPONS_CLASSES], collidable: false, damage: true, weapons: true, deadRows: 45 },
        pickuptouch: { shapes: P.PICKUPTOUCH_SHAPES, shapeOf: P.pickupTouchShape, dir: P.PICKUPTOUCH_WITNESS_DIR, page: W.PLAINWEAPONS_PAGE,
            setOf: (vanilla) => vanilla, classes: [...W.PLAINWEAPONS_CLASSES], collidable: false, damage: true, weapons: true },
        botride: { shapes: B.BOTRIDE_SHAPES, shapeOf: B.botRideShape, dir: B.BOTRIDE_WITNESS_DIR, page: B.BOTRIDE_PAGE,
            setOf: (vanilla) => vanilla, classes: [...B.BOTRIDE_CLASSES], collidable: false, clock: true },
    }[TABLE];
    if (!table) throw new Error(`--table=${TABLE}: podtrap, blockenemies, drillsight, lavatongue, traphits, firewand, plainweapons, pickuptouch or botride`);
    const PAGE = table.page ?? PODTRAP_PAGE;
    const OUT = flag('record') ? join(MODULE, 'fixtures', table.dir) : arg('out', '');
    if (!existsSync(join(REPO, 'frontend/modules/flashPanel/wasm', PAGE, 'game.html'))) {
        console.log(`SKIP: no wasm artifact ${PAGE}`);
        process.exit(0);
    }
    const shapes = arg('only', '') ? arg('only', '').split(',').map(table.shapeOf) : table.shapes;
    const vanilla = l25Sets(REPO).vanilla;
    if (OUT) mkdirSync(OUT, { recursive: true });

    takeBoxLockOrExit({ name: 'probe-seedling-podtrap.mjs', kind: 'browser' });
    const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
    const T = { timeout: 180000 };
    const play = async (tape, set, menus = []) => {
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
            let answer = 'ok';
            for (const c of planLevelSetChunks(set).chunks) answer = await call('botLoadLevels', JSON.stringify(c));
            if (answer !== 'ok') throw new Error(`botLoadLevels: ${answer}`);
            const mounted = JSON.parse(await call('botLevelSet')).active;
            const shown = gameVisibleTape(tape);
            // the game asks a tape_version 13 tape for `hold`, and the projection writes it only when it is true
            const loaded = await call('botLoadTape', JSON.stringify(shown.tape_version === 13 ? { hold: false, ...shown } : shown));
            if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
            // One reading per animation frame, inside the page: at most one tick per frame. A gap is reported, never filled.
            await page.evaluate(({ classes, collidable, clock, damage, weapons, menus, deadRows }) => {
                const g = window.__swfBridge.game;
                const rows = window.__podTrapRows = [];
                const name = (r) => r.cls.split(/[:.]/).pop();
                let last = -1;
                const frozen = window.__podTrapFrozen = [];
                const open = new Map(); // tick -> dead frames when the freeze was first seen
                let dead = 0; // with `deadRows` a tick's frames count from the last reading before it, so a skipped frame shifts nothing
                const v = (type) => (document.querySelector('canvas') ?? document.body).dispatchEvent(
                    new KeyboardEvent(type, { key: 'v', code: 'KeyV', keyCode: 86, which: 86, bubbles: true }));
                const readFrozen = (m) => { // a menu's freeze: the tick stands still while the dead frames climb
                    const menu = menus.find((x) => x.at + 1 === m.tick);
                    if (!menu && (deadRows === 0 || m.tick < 2)) return; // tick 1 carries the frames before the tape
                    const s = JSON.parse(g.botStatus());
                    if (!open.has(m.tick)) open.set(m.tick, s.dead_frames);
                    dead = s.dead_frames;
                    const k = s.dead_frames - open.get(m.tick);
                    if (k === 0 || frozen.at(-1)?.t === m.tick && frozen.at(-1).k === k) return;
                    if (menu || k <= deadRows) frozen.push({ t: m.tick, k, x: s.x, y: s.y, hits: s.hits, timer: s.hits_timer,
                        bodies: m.mobiles.filter((r) => classes.includes(name(r))).map((r) => ({ cls: name(r), x: r.x, y: r.y, anim: r.anim, frame: r.frame })) });
                    if (!menu) return;
                    if (k >= menu.frames - 2 && !menu.down) { menu.down = true; v('keydown'); }
                    else if (menu.down && !menu.up) { menu.up = true; v('keyup'); }
                };
                const read = () => {
                    const m = JSON.parse(g.botMobiles());
                    if (m.tick === last) readFrozen(m);
                    if (Number.isInteger(m.tick) && m.tick !== last) {
                        last = m.tick;
                        const s = JSON.parse(g.botStatus());
                        if (deadRows > 0) open.set(m.tick, dead);
                        dead = s.dead_frames;
                        rows.push({ t: m.tick, hits: s.hits, timer: s.hits_timer,
                            ...(clock ? { time: s.game_time, input: s.receive_input } : {}),
                            ...(weapons ? { swings: s.slash.tests, slots: s.inventory_slots.join(), x: s.primary, c: s.secondary,
                                off: s.persistence_cleared.filter((r) => r.level === s.level).map((r) => r.tag).join() } : {}),
                            bodies: m.mobiles.filter((r) => classes.includes(name(r))).map((r) => ({ cls: name(r), x: r.x, y: r.y,
                                vx: r.vx, vy: r.vy, anim: r.anim, ...(clock ? { frame: r.frame } : {}), ...(collidable ? { collidable: r.collidable } : {}), ...(r.enemy === null ? {} : { hits: r.enemy.hits,
                                    ...(damage ? { timer: r.enemy.hits_timer, dark: r.enemy.hit_by_dark_stuff } : {}) }) })),
                            pods: m.pods.map((p) => ({ x: p.x, y: p.y, anim: p.anim, frame: p.frame })) });
                    }
                    requestAnimationFrame(read);
                };
                requestAnimationFrame(read);
            }, { classes: table.classes, collidable: table.collidable, clock: table.clock === true, damage: table.damage === true, weapons: table.weapons === true, menus, deadRows: table.deadRows ?? 0 });
            if (await call('botStart') !== 'ok') throw new Error('botStart');
            await page.waitForFunction(() => { const s = JSON.parse(window.__swfBridge.game.botStatus()); return s.finished === true || !!s.error; },
                null, { timeout: 600000, polling: 250 });
            const status = JSON.parse(await call('botStatus'));
            const drained = JSON.parse(await call('botDrain'));
            const frozen = await page.evaluate(() => window.__podTrapFrozen);
            const samples = (await page.evaluate(() => window.__podTrapRows)).filter((r) => r.t > 0 && r.t <= tape.tick_count);
            if (status.error || errors.length) throw new Error(`game: ${status.error || errors[0]}`);
            // the page runs on after the tape, so the damage is the last SAMPLE's, never this late `botStatus`'s
            return { mounted, hits: samples.at(-1)?.hits ?? null, stream: drained.ticks.map((o) => [o.t, o.level, o.x, o.y]), samples, ...(menus.length || table.deadRows ? { frozen } : {}) };
        } finally {
            await page.close();
        }
    };
    let failed = 0;
    try {
        for (const s of shapes) {
            const tape = s.tape();
            const set = table.setOf(vanilla, s);
            const runs = [];
            for (let i = 0; i < RUNS; i += 1) runs.push(await play(tape, set, s.menus));
            const [a, b] = runs;
            const byT = new Map(a.samples.map((r) => [r.t, JSON.stringify(r)]));
            const bad = b.samples.filter((r) => byT.has(r.t) && byT.get(r.t) !== JSON.stringify(r)).map((r) => r.t);
            const same = JSON.stringify(a.stream) === JSON.stringify(b.stream) && a.hits === b.hits && bad.length === 0
                && (table.deadRows ? deadRowsAgree(a.frozen, b.frozen) : JSON.stringify(a.frozen) === JSON.stringify(b.frozen));
            // a dead frame one run missed is taken from the other; a frame both saw must be the same in both
            if (table.deadRows) a.frozen = [...new Map([...b.frozen, ...a.frozen].map((r) => [`${r.t}/${r.k}`, r])).values()].sort((p, q) => p.t - q.t || p.k - q.k);
            const all = new Map(runs.flatMap((r) => r.samples).map((r) => [r.t, r]));
            const samples = [...all.values()].sort((p, q) => p.t - q.t);
            const whole = runs.every((r) => r.mounted === set.set_id && r.stream.length >= tape.tick_count);
            if (!same || !whole) failed += 1;
            console.log(`${s.name}: ${a.stream.length} positions, ${samples.length} samples of ${tape.tick_count} ticks, hits ${a.hits}; `
                + `${same ? 'the runs agree' : `⛔ THE RUNS DIFFER (samples ${bad.slice(0, 3).join(' ')})`}${whole ? '' : ' ⛔ INCOMPLETE'}`);
            if (OUT && !flag('record')) writeFileSync(join(OUT, `${s.name}.plays.json`), JSON.stringify(runs));
            if (OUT && (!flag('record') || (same && whole))) {
                writeFileSync(join(OUT, `${s.name}.json`), `${JSON.stringify({ shape: s.name, page: PAGE, set_id: a.mounted,
                    recordedBy: 'scripts/procgen/probe-seedling-podtrap.mjs' + `${TABLE === 'podtrap' ? '' : ` --table=${TABLE}`} --record`, runs: RUNS, runsAgree: same,
                    hits: a.hits, tape, stream: a.stream, samples, ...(a.frozen ? { menus: s.menus, frozen: a.frozen } : {}) })}\n`);
            }
        }
    } finally {
        await browser.close();
    }
    process.exit(failed ? 1 : 0);
}
