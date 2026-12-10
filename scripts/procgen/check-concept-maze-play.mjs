#!/usr/bin/env node
/**
 * nes-maze-rom S4: THE MAZE-ONLY CONCEPT WORLD, PLAYED — the committed `concept_maze` preset
 * (`make-seedling-spiral-room-preset.mjs --state=concept-maze`, from `CONCEPT_MAZE_STATE`; ⚖ Robert 2026-12-10,
 * Q8: committed as a new preset, playable from the preset list) played end to end in a headless page with real
 * keys. Every region is a maze room; the sword's gate is realised as a GUARDIAN and the swim's as WATER, both in the
 * maze, and two coloured keys open plain rule gates. Every expectation — the rooms, the gates, their items, the
 * looks, the victory — is read off that preset, never typed here (the shape of `check-concept-trial-play.mjs`,
 * with no text adventure).
 *
 *   Static — every region is a maze; the world names both gate concepts, each over its item concept's `Has`; the
 *     rooms chain from the START to the victory.
 *   Phase P — THE MAZE'S WORLD: in each concept gate's room, the panel's gate definition carries its concept, the
 *     preset's colour and symbol and `placement: gate`, and the room's item library the concept items' colours.
 *   Phase B — EACH GATE BARS THE WAY (read): on arriving in a room, every gate whose item is not held reads CLOSED
 *     by the renderer's clearance, and the engine's `whyBlocked` for the step onto it names it.
 *   Phase K — THE ITEMS: real keys walk to every item of the room; the state manager holds each.
 *   Phase O — EACH GATE OPENS: the same reads now say cleared and `whyBlocked` is null; real keys cross the room's
 *     forward exit into the next room.
 *   Phase C — WORLD COMPLETE: the completion condition does not hold before the victory, and holds after it.
 *
 * Prereqs: a dev server at the repo root (`--host=`, default http://localhost:8000).
 *
 * Run: node scripts/procgen/check-concept-maze-play.mjs [--host=http://localhost:8000] [--game=concept_maze]
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { takeBoxLockOrExit } from './boxLock.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { createRoomPlay } from './seedlingRoomPlay.js';

argvHelp(import.meta.url);

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door): the box lock, the preset read and the browser live in `main()`. */
if (isEntryPoint(import.meta.url)) await main();

export async function main({ game, host } = {}) {
    takeBoxLockOrExit({ name: 'check-concept-maze-play.mjs', kind: 'browser' });

    const HERE = dirname(fileURLToPath(import.meta.url));
    const REPO = join(HERE, '..', '..');
    const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))
        ?.slice(name.length + 3) ?? fallback);
    const HOST = (host ?? arg('host', 'http://localhost:8000')).replace(/\/+$/, '');
    const GAME = game ?? arg('game', 'concept_maze');

    // ── What the preset says ────────────────────────────────────────────────
    const { CONCEPTS, conceptOfItem } = await import(join(REPO, 'frontend/modules/procgenCore/concepts.js'));
    const PRESET = JSON.parse(readFileSync(join(REPO, `frontend/presets/${GAME}/AP_1/AP_1_rules.json`), 'utf8'));
    const SIDECARS = PRESET.preset_sidecars['1'];
    const REGIONS = PRESET.regions['1'];
    const START = REGIONS.Menu.exits[0].connected_region;
    const COMPLETION = PRESET.game_info?.['1']?.completion_condition ?? null;
    const VICTORY = COMPLETION?.item ?? null;
    const payload = (r) => SIDECARS[r]?.playable_payload ?? null;
    const needOf = (def) => (def?.clear_rule?.rule === 'Has' ? def.clear_rule.args.item_name : null);
    /** The rooms in play order: from the START, each room's exit into a room not yet visited (the world is a chain). */
    const ORDER = [START];
    for (;;) {
        const here = payload(ORDER.at(-1));
        const next = (here?.exits ?? []).map((e) => e.targetRegion).find((t) => t && !ORDER.includes(t));
        if (!next) break;
        ORDER.push(next);
    }
    const CONCEPT_GATES = Object.entries(SIDECARS).flatMap(([region, s]) => Object.values(s.playable_payload?.obstacleLib ?? {})
        .filter((d) => typeof d.concept === 'string').map((def) => ({ region, def })));

    const URL = `${HOST}/frontend/?game=${GAME}&seed=1`;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const logs = [];
    page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const {
        check, failures, waitFor, currentRegion, mazeKeyPlan, pressKeys, mazePlayer, mazeHasKeys,
    } = createRoomPlay({ page, wasmPage: '(none)', logs, name: 'check-concept-maze-play' });

    const held = (item) => page.evaluate((it) =>
        window.stateManagerProxy?.getLatestStateSnapshot?.()?.inventory?.[it] ?? 0, item);
    const completion = () => page.evaluate(() => {
        const sd = window.stateManagerProxy?.getStaticData?.();
        const snap = window.stateManagerProxy?.getLatestStateSnapshot?.();
        const cc = sd?.game_info?.[Object.keys(sd?.game_info ?? {})[0]]?.completion_condition ?? null;
        const holds = cc?.type === 'item_check' ? Number(snap?.inventory?.[cc.item] ?? 0) >= 1 : null;
        return { cc, holds };
    });
    /** The maze panel's own reads for a gate (as `check-concept-trial-play.mjs`): the renderer's clearance and `whyBlocked`. */
    const gateReads = (id) => page.evaluate(async ({ gid }) => {
        const p = (await import('./modules/mazeRoom/index.js')).getPanelInstance();
        const eng = await import('./modules/mazeRoom/mazeRoomEngine.js');
        const { isObstacleCleared } = await import('./modules/shared/procgen/library.js');
        const w = p?.world;
        if (!w) return null;
        const at = [...w.obstacles].find(([, oid]) => oid === gid)?.[0];
        if (!at) return { region: p.currentRegionId, error: `no ${gid} in the panel's world` };
        const [gx, gy] = at.split(',').map(Number);
        const evaluateRule = p._currentRuleEvaluator();
        const opts = evaluateRule ? { evaluateRule } : undefined;
        const cleared = isObstacleCleared(gid, p.state.inventory, w.obstacleLib, opts);
        const moves = [[0, 1, eng.INPUT_N], [0, -1, eng.INPUT_S], [1, 0, eng.INPUT_W], [-1, 0, eng.INPUT_E]];
        const from = moves.map(([dx, dy, input]) => ({ x: gx + dx, y: gy + dy, input }))
            .find((c) => c.x >= 0 && c.y >= 0 && c.x < w.width && c.y < w.height && w.tiles[c.y * w.width + c.x] === 0
                && !w.obstacles.has(`${c.x},${c.y}`));
        const why = from ? eng.whyBlocked(w, { ...p.state, player_pos: { x: from.x, y: from.y } }, from.input, undefined, opts) : 'no floor neighbour';
        const def = w.obstacleLib[gid];
        return {
            region: p.currentRegionId, gate: `${gx},${gy}`, cleared, why,
            def: { concept: def?.concept, color: def?.color, symbol: def?.symbol, placement: def?.placement },
            itemColours: Object.fromEntries(Object.entries(w.itemLib ?? {}).filter(([, r]) => r?.concept).map(([k, r]) => [k, r.color])),
        };
    }, { gid: id });

    try {
        // ── Static: what the preset says ────────────────────────────────────
        check(`every region of ${GAME} is a maze room, the START ${START} included`,
            Object.values(SIDECARS).length > 1 && Object.values(SIDECARS).every((s) => s.substrate === 'maze'),
            Object.entries(SIDECARS).map(([r, s]) => `${r}:${s.substrate}`).join(', '));
        check('the world names both gate concepts, guardian and water, each over its item concept\'s Has',
            JSON.stringify(CONCEPT_GATES.map(({ def }) => def.concept).sort()) === JSON.stringify(['guardian', 'water'])
            && CONCEPT_GATES.every(({ def }) => conceptOfItem(needOf(def), CONCEPTS) === { guardian: 'sword', water: 'swim' }[def.concept]),
            JSON.stringify(CONCEPT_GATES.map(({ region, def }) => [region, def.id, needOf(def)])));
        check(`the rooms chain from ${START} through every region to the victory ${VICTORY}`,
            ORDER.length === Object.keys(SIDECARS).length && payload(ORDER.at(-1))?.items?.some((i) => i.id === VICTORY)
            && COMPLETION?.type === 'item_check', ORDER.join(' -> '));

        // ── Boot ────────────────────────────────────────────────────────────
        await page.goto(URL, { waitUntil: 'domcontentloaded' });
        await waitFor('rules loaded', () => page.evaluate(
            () => window.stateManagerProxy?.getStaticData?.()?.regions?.size > 0));
        await waitFor(`the maze panel holds ${START}`, async () => ((await mazePlayer())?.region === START ? true : null), 30000);
        const keys = await waitFor('the maze panel has the keyboard', mazeHasKeys, 15000).catch(() => null);
        check(`boot: the player starts in the maze START ${START} and the MAZE panel has the page's keyboard`,
            (await currentRegion()) === START && typeof keys === 'string' && keys.startsWith('maze-room-panel'), String(keys));

        for (let i = 0; i < ORDER.length; i += 1) {
            const room = ORDER[i];
            const p = payload(room);
            if (i > 0) await waitFor(`the maze panel holds ${room}`, async () => ((await mazePlayer())?.region === room ? true : null), 20000);
            const gates = Object.values(p.obstacleLib ?? {});

            // ── Phase P — a concept gate's definition, as the panel holds it ──
            for (const def of gates.filter((d) => typeof d.concept === 'string')) {
                const r = await gateReads(def.id);
                check(`Phase P (${room}): ${def.id} is a concept gate — concept ${def.concept}, the preset's colour and symbol, placement gate`,
                    r?.def?.concept === def.concept && r.def.color === def.color && r.def.symbol === def.symbol && r.def.placement === 'gate',
                    JSON.stringify(r?.def));
                const want = Object.fromEntries(Object.entries(p.itemLib ?? {}).filter(([, row]) => row?.concept).map(([k, row]) => [k, row.color]));
                check(`Phase P (${room}): the room's item library carries the concept items in the preset's colours`,
                    Object.keys(want).length > 0 && JSON.stringify(r?.itemColours) === JSON.stringify(want), JSON.stringify(r?.itemColours));
            }

            // ── Phase B — every gate whose item is not held reads closed ────
            for (const def of gates) {
                if ((await held(needOf(def))) > 0) continue;
                const r = await gateReads(def.id);
                check(`Phase B (${room}): without ${needOf(def)}, ${def.id} reads CLOSED and whyBlocked names it`,
                    r?.cleared === false && typeof r.why === 'string' && r.why.startsWith(`${def.id} is shut`), JSON.stringify(r));
            }

            // ── Phase K — every item of the room ───────────────────────────
            if (room === ORDER.at(-1)) {
                const before = await completion();
                check('Phase C: before the victory the completion condition does NOT hold (the probe can say no)',
                    before.holds === false, JSON.stringify(before));
            }
            for (const it of p.items ?? []) {
                if ((await held(it.id)) > 0) continue;
                const plan = await mazeKeyPlan({ tile: { x: it.x, y: it.y } });
                await pressKeys(plan.keys ?? []);
                const got = await waitFor(`${it.id} arrives`, async () => ((await held(it.id)) >= 1) || null, 10000).catch(() => null);
                check(`Phase K (${room}): real keys walked to ${it.locationName} and the state manager holds ${it.id}`,
                    !!got, `${plan.keys?.length ?? plan.error} key(s); holds ${await held(it.id)}`);
            }

            // ── Phase O — the gates open; on to the next room ───────────────
            for (const def of gates) {
                const r = await waitFor(`${def.id} reads cleared`, async () => {
                    const g = await gateReads(def.id);
                    return g?.cleared === true ? g : null;
                }, 8000).catch(async () => gateReads(def.id));
                check(`Phase O (${room}): with ${needOf(def)} held, ${def.id} reads cleared and whyBlocked is null`,
                    r?.cleared === true && r.why === null, JSON.stringify(r));
            }
            const next = ORDER[i + 1];
            if (next) {
                const plan = await mazeKeyPlan({ exitTo: next });
                await pressKeys(plan.keys ?? []);
                const moved = await waitFor(`the player moves to ${next}`, async () =>
                    ((await currentRegion()) === next ? true : null), 15000).catch(() => false);
                check(`Phase O (${room}): real keys cross the exit into ${next}`, moved === true,
                    `${plan.keys?.length ?? plan.error} key(s); region ${await currentRegion()}`);
                if (moved !== true) break;
            }
        }

        // ── Phase C — world complete ────────────────────────────────────────
        const after = await completion();
        check('Phase C: WORLD COMPLETE — the rules\' completion_condition (off the page\'s static data) HOLDS on the live snapshot',
            after.holds === true && JSON.stringify(after.cc) === JSON.stringify(COMPLETION), JSON.stringify(after));
        check('no page error on the way', pageErrors.length === 0, pageErrors.join(' | '));
    } catch (err) {
        check(`fatal: ${err.message}`, false);
        console.log(`PAGE LOGS (last 60):\n${logs.slice(-60).join('\n')}`);
    } finally {
        await browser.close();
    }

    const failed = failures();
    console.log(failed === 0
        ? '\nOK: the maze-only concept world plays — each gate, the guardian and the water among them, stood closed '
            + 'until its item, and the victory completed the world'
        : `\nFAILED: ${failed} check(s)`);
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}
