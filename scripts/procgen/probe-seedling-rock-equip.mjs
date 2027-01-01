#!/usr/bin/env node
/**
 * probe-seedling-rock-equip — hammer-phase ROCK-EQUIP (`rockBreakEquip.ROCK_BREAK_EQUIP`): THE BLADE TAKEN TO A ROCK WITH
 * ANOTHER ITEM IN HAND, THE SOLVER'S PLANS PLAYED ON THE GAME.
 *
 * Each row of `rockBreakEquipRows.ROCKEQUIP_WITNESSES` is planned with the switch ON and played twice, each time on a
 * FRESH page (headless, the logic-only channel). The two runs must be identical, and the game must be the model on every
 * sampled tick (the player at 0 px, the level, the hits, each rock's persistence write). The equips the game fired
 * (`botStatus.equips`) must be the plan's, at the same ticks and slots, and its own `Main.primary` the model's slot.
 *
 * fidelity SPEARROCK's rows (`rockSpearBreakRows.ROCKSPEAR_WITNESSES`: the Ghost Spear and no sword, the thrust breaks the
 * rock) are played the same way, into `fixtures/rockspear-witness/`.
 *
 * Run (the dev server at the repo root, `SEEDLING_PORT`, default 8000; the wasm submodule at its pinned commit):
 *   node scripts/procgen/probe-seedling-rock-equip.mjs                    # every row: plan, play, compare
 *   node scripts/procgen/probe-seedling-rock-equip.mjs --only=rockequip-l0-wand
 *   node scripts/procgen/probe-seedling-rock-equip.mjs --record           # also write fixtures/<rockequip|rockspear>-witness/<name>.json
 * Prints `PASS:`/`FAIL:` rows and `ALL CHECKS PASSED` / `N CHECK(S) FAILED`. Takes the box lock.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADLESS_LOGIC_ONLY_ARGS } from './headlessChromium.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { assertLogicOnlyChannel } from './seedlingChannel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { compareFireBreak, fireBreakModelSamples, fireBreakSampleOf }
    from '../../frontend/modules/seedlingDemo/fidelityFireBreak.js';
import { ROCKEQUIP_WITNESS_DIR, ROCKEQUIP_WITNESSES, compareRockEquipSlots, rockEquipBootSelection, rockEquipModelSlots, rockEquipPlan }
    from '../../frontend/modules/seedlingDemo/rockBreakEquipRows.js';
import { ROCKSPEAR_WITNESS_DIR, ROCKSPEAR_WITNESSES } from '../../frontend/modules/seedlingDemo/rockSpearBreakRows.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const MODULE = join(REPO, 'frontend', 'modules', 'seedlingDemo');
async function playOnGame(page, tapeJson) {
    const { gameVisibleTape, parseTape } = await import(join(MODULE, 'tapeFormat.js'));
    const tape = parseTape(JSON.stringify(tapeJson));
    const bot = (n, a) => page.evaluate(([name, x]) => {
        const g = window.__swfBridge.game;
        return String(x === undefined ? g[name]() : g[name](x));
    }, [n, a]);
    const loaded = await bot('botLoadTape', JSON.stringify(gameVisibleTape(tape)));
    if (loaded !== 'ok') throw new Error(`botLoadTape: ${loaded}`);
    const started = await bot('botStart');
    if (started !== 'ok') throw new Error(`botStart: ${started}`);
    const byTick = new Map();
    const deadline = Date.now() + 600000;
    let status = null;
    while (Date.now() < deadline) {
        const s = JSON.parse(await page.evaluate(() => String(window.__swfBridge.game.botStatus())));
        if (Number.isInteger(s.tick)) byTick.set(s.tick, { ...fireBreakSampleOf(s, tape.boot.level), primary: s.primary });
        if (s.finished) { status = s; break; }
    }
    if (!status) throw new Error('the tape never finished inside the deadline');
    return { status, samples: [...byTick.values()].filter((s) => s.t < tape.tick_count).sort((a, b) => a.t - b.t) };
}

async function main() {
    /**
     * @own-argv an absent flag with no fallback answers null; lib's arg answers the string "undefined"
     */
    const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
    const only = arg('only')?.split(',') ?? null;
    const RECORD = process.argv.includes('--record');
    takeBoxLockOrExit({ name: 'probe-seedling-rock-equip.mjs', kind: 'browser' });
    const PAGE_NAME = process.env.SEEDLING_PAGE || 'seedling_bot_ap_p4h';
    const PAGE_URL = `http://localhost:${process.env.SEEDLING_PORT || '8000'}`
        + `/frontend/modules/flashPanel/wasm/${PAGE_NAME}/game.html`;
    let failures = 0;
    const check = (name, ok, detail) => {
        if (!ok) failures += 1;
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` — ${detail}` : ''}`);
    };
    const ROWS = [...ROCKEQUIP_WITNESSES.map((w) => [w, ROCKEQUIP_WITNESS_DIR]), ...ROCKSPEAR_WITNESSES.map((w) => [w, ROCKSPEAR_WITNESS_DIR])];
    for (const [w, dir] of ROWS) {
        if (only && !only.includes(w.name)) continue;
        const { solved, tape } = await rockEquipPlan(w);
        const equips = w.equips ?? 2 * w.breaks;
        check(`${w.name}: the plan selects ${equips} slot(s) for its ${w.breaks} break(s)`, solved.out.equips.length === equips, `${solved.out.perTick.length} t; ${JSON.stringify(solved.out.equips)}`);
        const model = await fireBreakModelSamples(tape, {});
        const runs = [];
        for (let n = 0; n < 2; n += 1) {
            const browser = await chromium.launch({ args: HEADLESS_LOGIC_ONLY_ARGS });
            try {
                const page = await browser.newPage();
                await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
                await page.waitForFunction(() => !!window.__runtimeReady, null, { timeout: 120000 });
                await page.click('#btn-start');
                await page.waitForFunction(() => !!(window.__swfBridge?.game?.botStatus), null, { timeout: 120000 });
                await assertLogicOnlyChannel(page);
                runs.push(await playOnGame(page, tape));
            } finally {
                await browser.close();
            }
        }
        const [{ status, samples }, second] = runs;
        const seen = new Map(second.samples.map((x) => [x.t, JSON.stringify(x)]));
        const apart = samples.filter((x) => seen.has(x.t) && seen.get(x.t) !== JSON.stringify(x));
        check(`${w.name}: two runs on fresh pages are the same`, apart.length === 0, `${apart.length} tick(s) differ`);
        const bad = compareFireBreak(samples, model.samples, w.rocks.map((r) => r.tag));
        check(`${w.name}: the game is the model at 0 px on all ${samples.length} sampled tick(s)`, bad.length === 0,
            bad.slice(0, 4).join('; '));
        const modelSlots = await rockEquipModelSlots(tape);
        const boot = rockEquipBootSelection(samples, modelSlots, status.equips ?? [], solved.out.equips);
        check(`${w.name}: the staging's selection, applied within tick 0`, boot.length === 0, boot.join('; '));
        const slots = compareRockEquipSlots(samples, modelSlots);
        check(`${w.name}: the game's own selected slot is the model's on every sampled tick after 0`, slots.length === 0, slots.slice(0, 4).join('; '));
        const fired = JSON.stringify((status.equips ?? []).map((e) => ({ t: e.t, slot: e.slot })));
        check(`${w.name}: the game fired the plan's equips at the plan's ticks`, fired === JSON.stringify(tape.equips), fired);
        for (const r of w.rocks) {
            const first = samples.find((x) => x.level === tape.boot.level && x.cleared.includes(r.tag))?.t ?? null;
            const rock = model.rocks.find((k) => k.id === r.id) ?? null;
            check(`${w.name}: the game writes {${tape.boot.level},${r.tag}} at the model's goneAt + 1`,
                rock !== null && first === rock.goneAt + 1, `game t${first}; model goneAt t${rock?.goneAt}`);
        }
        check(`${w.name}: ends in L${w.to}, no hit`, status.level === w.to && samples.every((x) => !x.hits), `level ${status.level}`);
        if (RECORD && failures === 0) {
            mkdirSync(dir, { recursive: true });
            const path = join(dir, `${w.name}.json`);
            writeFileSync(path, `${JSON.stringify({ name: w.name, page: PAGE_NAME,
                recordedBy: 'scripts/procgen/probe-seedling-rock-equip.mjs --record', end: { level: status.level, tick: status.tick },
                equips: status.equips, rocks: model.rocks, tape, samples })}\n`);
            console.log(`recorded ${path.slice(REPO.length + 1)}: ${samples.length} tick(s)`);
        }
    }
    if (failures) { console.log(`\n${failures} CHECK(S) FAILED`); process.exit(1); }
    console.log('\nALL CHECKS PASSED');
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door); the box is taken inside `main`. */
if (isEntryPoint(import.meta.url)) await main();
