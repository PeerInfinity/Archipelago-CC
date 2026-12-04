/**
 * In-app tests for the region atlas's MAZE projection
 * (CC/docs/plans/region-atlas-plan.md, Phases 5b and 6).
 *
 * Phase 4 bound an atlas region to the real recompiled Seedling game, and that
 * leg can only ever be a standalone verifier that SKIPs: it needs a 31 MB
 * gitignored wasm artifact, so an enumerated in-app test would be red on every
 * machine missing it. The maze projection is the answer to that — the same
 * geometry and the same item gating, playable from the committed repo — so these
 * legs CAN live in the suite, and they are the payoff of the phase.
 *
 *   1. seedling-atlas-maze-boundary-crossing — walking onto a boundary exit tile
 *      of the start sub-region crosses into the neighbouring ATLAS region
 *      through the real dispatcher, procgenPlayer and gameState, and the player
 *      arrives standing on the paired exit tile (the crossing they came through,
 *      not the region's entrance — which is what the exit_id-is-exitName
 *      invariant buys).
 *   2. seedling-atlas-maze-gated-crossing — a sub-region crossing whose rule the
 *      Phase-5a analyzer COMPUTED from the tile map blocks without the items and
 *      passes with them. Both halves are asserted, and the negative is bracketed
 *      by positives: the walk to the tile beside the gate has to succeed first,
 *      and the crossing has to happen afterwards, so "nothing moved" cannot pass
 *      because the machinery was dead.
 *   4. seedling-atlas-sphere-bot-completion (Phase 8) — the real playback bot
 *      BEATS that grown world: it builds its queue from the preset's EMBEDDED
 *      sphere log (this preset has no .jsonl sidecar), routes itself across
 *      generated regions and real map regions alike, and reaches `finished`
 *      holding the victory item. Its negative half matters as much: a router
 *      that picks an exit the projection walled used to stall in silence, and
 *      a timed poll cannot tell a silent stall from slow progress — so the
 *      leg also asserts the bot never entered an error status.
 *
 *   3. seedling-atlas-sphere-placed-region (Phase 6) — the same map, but walked
 *      in a world sphere growth GREW: generated maze regions with pieces of the
 *      real Seedling map hung off them behind the driver's synthetic gates. Its
 *      own assertion is that the arrival lands on a FLOOR tile — an atlas region
 *      is sized to its own bounds and is mostly wall, so the grid-mirror arrival
 *      a generated region uses would drop the player inside solid rock, and
 *      neither the compile nor the sphere oracle would notice.
 *
 * Everything is read off the LIVE world rather than hard-coded: which exit is
 * ungated, which is gated, what item its rule wants, and which tile to stand on.
 * A projection change that moves a tile therefore retargets these tests instead
 * of breaking them — and a projection that stops gating anything fails them.
 */

import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getActivePanel as getBotPanel } from '../../playbackBot/index.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { nativeReachUnder } from '../../mazeRoom/tileSpike/deriveLevelWorldLogic.js';
import { createState, sharedWorldOwnerAt, TURN_PREFIX, USE_PREFIX } from '../../mazeRoom/mazeRoomEngine.js';
import { substrateRegistryEntry } from '../../mazeRoom/mazeRoomLibrary.js';

const PRESET_PATH = './presets/seedling_atlas_maze/AP_1/AP_1_rules.json';
// A world sphere growth GREW with pieces of the same map hung off it
// (region-atlas Phase 6). Regenerate with the command in the preset's README.
const SPHERE_PRESET_PATH = './presets/seedling_atlas_sphere/AP_1/AP_1_rules.json';
const START_REGION = 'overworld_start__r8c0';

const KEY_FOR = Object.freeze({
    N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft',
});
const DELTA_FOR = Object.freeze({
    ArrowUp: { dx: 0, dy: -1 },
    ArrowDown: { dx: 0, dy: 1 },
    ArrowRight: { dx: 1, dy: 0 },
    ArrowLeft: { dx: -1, dy: 0 },
});

/** gameState's current region — the AP-side truth, not the panel's. */
function readCurrentRegion() {
    try {
        const gs = getGameStateSingleton();
        return gs?.getCurrentRegion?.() ?? gs?.currentRegion ?? null;
    } catch { return null; }
}

/** Load the maze-flavoured atlas preset and stand in the start sub-region. */
async function enterStartRegion(testController) {
    testController.log('Loading seedling_atlas_maze preset (the real Seedling map as maze worlds)…');
    await testController.loadRulesFromFile(PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 5000);
    testController.reportCondition('rules loaded', true);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });

    const panel = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.state && p.currentRegionId === START_REGION) ? p : null;
        },
        `maze panel mounted in ${START_REGION}`,
        20000, 250);
    testController.assertEqual(
        'the preset put the player in the atlas start sub-region', true, !!panel);
    if (!panel) return null;
    // The AP side agrees — otherwise the panel is showing a world gameState does
    // not think we are in, and every later "the region changed" is meaningless.
    testController.assertEqual('gameState agrees which region we are in',
        START_REGION, readCurrentRegion());
    return panel;
}

/** The obstacle sitting on an exit tile, or undefined when the exit is ungated. */
function gateOn(world, exit) {
    const id = world.obstacles.get(`${exit.x},${exit.y}`);
    return id ? { id, def: world.obstacleLib?.[id] } : undefined;
}

/**
 * A minimal set of {name, count} that satisfies a Rule Builder tree: an Or takes
 * its first branch, an And takes all of them. Derived from the rule the
 * PROJECTION emitted, so the test never names a Seedling item itself.
 */
function itemsSatisfying(rule) {
    if (!rule || typeof rule !== 'object') return [];
    if (rule.rule === 'Has') return [{ name: rule.args?.item_name, count: rule.args?.count ?? 1 }];
    if (rule.rule === 'Or') return itemsSatisfying(rule.children?.[0]);
    if (rule.rule === 'And') return (rule.children ?? []).flatMap(itemsSatisfying);
    return [];
}

/**
 * Empty the inventory of the items a gate wants, and prove it is empty, so the
 * negative half of a gate test means what it says. Returns what was held, in
 * {name, count} form, ready to grant back for the positive half.
 *
 * Two hazards, both of which HAVE bitten this suite:
 *
 * The inventory is not assumed empty. The only route to the tile beside a gate
 * can run over the very pickup that gate wants — it does in the committed
 * sphere world, whose wave-0 start region holds the sphere-1 items — so a
 * "blocked" asserted with the item in hand is a false red, and the crossing
 * that follows would have proved nothing either way.
 *
 * And the snapshot is FLUSHED before it is read. `getSnapshot()` returns the
 * proxy's uiCache, which the worker refreshes asynchronously: a pickup the walk
 * just made can still be in flight, and reading a stale zero skips the very
 * removal this exists to make. That is the subtler of the two, because it fails
 * only when the walk was fast — an order-of-operations race that presents as an
 * occasional unexplained red on a pinned world.
 */
async function clearGateItems(testController, wants) {
    await testController.stateManager.pingWorker('before-item-clear', 5000);
    const countOf = (name) => Number(
        testController.stateManager.getSnapshot()?.inventory?.[name] ?? 0);

    const held = [];
    for (const wItem of wants) {
        const count = countOf(wItem.name);
        held.push({ ...wItem, count: Math.max(count, wItem.count) });
        if (count > 0) {
            testController.log(`removing ${wItem.name} x${count} picked up on the way`);
            await testController.stateManager.removeItemFromInventory(wItem.name, count);
        }
    }
    await testController.stateManager.pingWorker('after-item-clear', 5000);

    // Positive check before the negative one: without it, a removal that
    // silently did nothing would be indistinguishable from a gate that failed
    // to block, and the leg would accuse the wrong subsystem.
    const stillHeld = wants
        .map((w) => ({ name: w.name, count: countOf(w.name) }))
        .filter((w) => w.count > 0);
    testController.assertEqual('the gate items really are gone before the negative',
        '[]', JSON.stringify(stillHeld));

    return held;
}

/**
 * Tiles the player can stand on and walk to, without crossing an exit or a gate:
 * an ordinary flood over plain floor from `from`. A staging tile the player
 * cannot actually get to makes the whole leg red for a reason that has nothing
 * to do with what it tests, and in a generated world that happens — an exit can
 * sit in a pocket whose only approach is another exit tile.
 */
function walkableFrom(world, from) {
    const key = (x, y) => `${x},${y}`;
    const blocked = new Set([...world.obstacles.keys()]);
    for (const e of world.exits.values()) blocked.add(key(e.x, e.y));
    const seen = new Set([key(from.x, from.y)]);
    const queue = [{ x: from.x, y: from.y }];
    while (queue.length > 0) {
        const { x, y } = queue.shift();
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
            const nx = x + dx;
            const ny = y + dy;
            const k = key(nx, ny);
            if (seen.has(k) || blocked.has(k)) continue;
            if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue;
            if (world.tiles[ny * world.width + nx] !== 0) continue;
            seen.add(k);
            queue.push({ x: nx, y: ny });
        }
    }
    return seen;
}

/**
 * A tile beside `target` that is plain floor: not an exit, not an obstacle —
 * and, when `from` is given, one the player can actually walk to.
 *
 * `towardKey` is the key that walks FROM that tile ONTO `target` — i.e. the
 * direction back, (-dx, -dy). Getting this backwards makes the whole test
 * vacuous: the player walks AWAY from the gate, nothing moves onto it, and
 * "blocked" passes for the wrong reason.
 */
function stagingTileBeside(world, target, from = null) {
    const dirs = [
        { dx: 0, dy: -1, toward: 'S' }, // the tile is NORTH of target: press South
        { dx: 1, dy: 0, toward: 'W' },
        { dx: 0, dy: 1, toward: 'N' },
        { dx: -1, dy: 0, toward: 'E' },
    ];
    const reachable = from ? walkableFrom(world, from) : null;
    let fallback = null;
    for (const d of dirs) {
        const x = target.x + d.dx;
        const y = target.y + d.dy;
        if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
        if (world.tiles[y * world.width + x] !== 0) continue;
        if (world.obstacles.has(`${x},${y}`)) continue;
        let onExit = false;
        for (const e of world.exits.values()) if (e.x === x && e.y === y) { onExit = true; break; }
        if (onExit) continue;
        const tile = { x, y, towardKey: KEY_FOR[d.toward] };
        if (!reachable || reachable.has(`${x},${y}`)) return tile;
        // Keep the first unreachable candidate so the failure stays the old
        // "the walk did not arrive" rather than turning into "no tile at all".
        fallback = fallback ?? tile;
    }
    return fallback;
}

/** Walk the panel's real playback controller onto a tile and wait for arrival. */
async function walkTo(testController, panel, tile, label) {
    const controller = panel.getPlaybackController?.();
    if (!controller?.walkTo) {
        testController.assertEqual('the maze panel exposes a playback controller', true, false);
        return false;
    }
    controller.walkTo({ kind: 'tile', x: tile.x, y: tile.y });
    controller.instant?.();
    const arrived = await testController.pollForCondition(
        () => {
            const p = getPanelInstance();
            return p?.state?.player_pos?.x === tile.x && p.state.player_pos.y === tile.y;
        },
        label, 20000, 200);
    testController.assertEqual(label, true, !!arrived);
    return !!arrived;
}

/** One step through the REAL keyboard path (queue -> executor -> engine.step). */
function press(panel, key) {
    panel._handleKeydown({ key, preventDefault: () => {} });
}

/**
 * The key really does aim at the tile under test. Without this, a mis-signed
 * direction walks the player AWAY and "the step did not move it" passes for
 * entirely the wrong reason — which is exactly what happened on the first run.
 */
function assertAimedAt(testController, staging, target) {
    const d = DELTA_FOR[staging.towardKey];
    const aim = { x: staging.x + d.dx, y: staging.y + d.dy };
    testController.assertEqual(
        `pressing ${staging.towardKey} from (${staging.x},${staging.y}) aims at the tile under test`,
        `${target.x},${target.y}`, `${aim.x},${aim.y}`);
    return aim.x === target.x && aim.y === target.y;
}

// ────────────────────────────────────────────────────────────────
// 1. A boundary crossing changes the AP region
// ────────────────────────────────────────────────────────────────
async function boundaryCrossing(testController) {
    const panel = await enterStartRegion(testController);
    if (!panel) return testController.getOverallResult();

    const world = panel.world;
    // An UNGATED boundary exit of this sub-region: one of the atlas's own level
    // links (the house door / the owl's nest stairs), which the projection put on
    // the marked entrance tile.
    const exit = [...world.exits.values()].find((e) => e.targetRegion && !gateOn(world, e));
    testController.assertEqual('the start sub-region has an ungated exit to walk out of',
        true, !!exit);
    if (!exit) return testController.getOverallResult();
    testController.log(`exit '${exit.exit_id}' at (${exit.x},${exit.y}) -> '${exit.targetRegion}' `
        + `(arrive at '${exit.targetExitId}')`);

    // Walk to the tile beside it, then step ON — the step is what crosses.
    const staging = stagingTileBeside(world, exit, panel.state.player_pos);
    testController.assertEqual('there is a floor tile beside the exit to step from',
        true, !!staging);
    if (!staging) return testController.getOverallResult();
    if (!await walkTo(testController, panel, staging,
        `walked to (${staging.x},${staging.y}), beside the exit`)) {
        return testController.getOverallResult();
    }
    if (!assertAimedAt(testController, staging, exit)) return testController.getOverallResult();

    press(panel, staging.towardKey);
    const crossed = await testController.pollForCondition(
        () => readCurrentRegion() === exit.targetRegion,
        `stepping onto the exit tile moved the AP region to '${exit.targetRegion}'`,
        15000, 200);
    if (!crossed) {
        testController.log(`DIAG: gameState region '${readCurrentRegion()}', panel `
            + `'${getPanelInstance()?.currentRegionId}', pos `
            + JSON.stringify(getPanelInstance()?.state?.player_pos));
    }
    testController.assertEqual(
        'walking a marked boundary tile crossed into the neighbouring atlas region '
        + '(through the real dispatcher, procgenPlayer and gameState)', true, !!crossed);
    if (!crossed) return testController.getOverallResult();

    // The substrate followed, and it is showing the destination's own world.
    const arrived = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.currentRegionId === exit.targetRegion) ? p : null;
        },
        `the maze panel adopted '${exit.targetRegion}'`, 15000, 200);
    testController.assertEqual('the maze panel adopted the destination region',
        true, !!arrived);
    if (!arrived) return testController.getOverallResult();

    // Arrival lands on the crossing we came through, not on the region's spawn.
    // This is what the exit_id-is-exitName invariant buys: procgenPlayer resolves
    // the source exit's targetExitId in the destination's exits Map.
    const back = arrived.world.exits.get(exit.targetExitId);
    testController.assertEqual('the destination carries the paired exit back here',
        true, !!back && back.targetRegion === START_REGION);
    if (back) {
        testController.assertEqual(
            'the player arrived ON the crossing tile, not at the region entrance',
            `${back.x},${back.y}`,
            `${arrived.state.player_pos.x},${arrived.state.player_pos.y}`);
    }

    return testController.getOverallResult();
}

// ────────────────────────────────────────────────────────────────
// 2. A computed gate blocks without the item and passes with it
// ────────────────────────────────────────────────────────────────
async function gatedCrossing(testController) {
    const panel = await enterStartRegion(testController);
    if (!panel) return testController.getOverallResult();

    const world = panel.world;
    let gated = null;
    for (const e of world.exits.values()) {
        const gate = gateOn(world, e);
        if (!gate?.def?.clear_rule || !e.targetRegion) continue;
        const wants = itemsSatisfying(gate.def.clear_rule);
        if (wants.length > 0 && wants.every((w) => typeof w.name === 'string')) {
            gated = { exit: e, gate, wants };
            break;
        }
    }
    testController.assertEqual(
        'the start sub-region has a rule-gated crossing (the analyzer computed one)',
        true, !!gated);
    if (!gated) return testController.getOverallResult();
    const { exit, gate, wants } = gated;
    testController.log(`gated crossing '${exit.exit_id}' at (${exit.x},${exit.y}) -> `
        + `'${exit.targetRegion}'; rule ${JSON.stringify(gate.def.clear_rule)}`);

    // ── positive control: get to the tile beside the gate ──────────
    const staging = stagingTileBeside(world, exit, panel.state.player_pos);
    testController.assertEqual('there is a floor tile beside the gate to step from',
        true, !!staging);
    if (!staging) return testController.getOverallResult();
    if (!await walkTo(testController, panel, staging,
        `walked to (${staging.x},${staging.y}), beside the gated crossing`)) {
        return testController.getOverallResult();
    }
    if (!assertAimedAt(testController, staging, exit)) return testController.getOverallResult();

    // ── the negative: the same step, without the items ────────────
    //
    // The inventory is emptied first rather than assumed empty — see
    // clearGateItems; the walk above is exactly the kind that can collect the
    // key on its way to the tile beside the lock.
    //
    // The keyboard path is synchronous (handleInput appends AND executes), so the
    // step has already resolved when press() returns; the extra beat is only so
    // an asynchronous region-move chain would have had time to fire if the step
    // HAD gone through.
    const held = await clearGateItems(testController, wants);

    press(panel, staging.towardKey);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const posAfterBlock = { ...getPanelInstance().state.player_pos };
    testController.assertEqual(
        'without the items, stepping onto the gated crossing does not move the player',
        `${staging.x},${staging.y}`, `${posAfterBlock.x},${posAfterBlock.y}`);
    testController.assertEqual('and the AP region did not change',
        START_REGION, readCurrentRegion());

    // ── grant through the normal item path ────────────────────────
    // `held`, not `wants`: whatever the walk collected is restored along with
    // what the rule asks for, so the positive half runs against the inventory
    // the player would really have had.
    for (const w of held) {
        testController.log(`granting ${w.name} x${w.count}`);
        await testController.stateManager.addItemToInventory(w.name, w.count);
    }
    await testController.stateManager.pingWorker('after-item-grant', 5000);

    // ── the positive: the same step now crosses ───────────────────
    press(panel, staging.towardKey);
    const crossed = await testController.pollForCondition(
        () => readCurrentRegion() === exit.targetRegion,
        `with the items, the same step crossed into '${exit.targetRegion}'`,
        15000, 200);
    if (!crossed) {
        testController.log(`DIAG: gameState region '${readCurrentRegion()}', pos `
            + JSON.stringify(getPanelInstance()?.state?.player_pos)
            + `, inventory-visible rule ${JSON.stringify(gate.def.clear_rule)}`);
    }
    testController.assertEqual(
        'the computed gate opened once the items were held, and the crossing fired '
        + 'a real region move', true, !!crossed);

    return testController.getOverallResult();
}

// ────────────────────────────────────────────────────────────────
// 3. A GENERATED sphere world contains real map regions, behind its gate
// ────────────────────────────────────────────────────────────────
//
// The two legs above walk the vanilla map: the atlas's own regions, connected
// the way the game connects them. This one walks a world sphere growth GREW
// (region-atlas Phase 6): generated maze regions with pieces of the real
// Seedling map hung off them behind the driver's synthetic gates. The witness
// that matters is that the placed region is enterable AT ALL — an atlas region
// is sized to its own bounds and most of its tiles are wall, so an arrival
// computed the way a generated region's would be lands the player inside solid
// rock and the world is unplayable while still compiling and passing its oracle.
async function generatedSphereWorld(testController) {
    testController.log('Loading seedling_atlas_sphere (a grown sphere world with real map regions)…');
    await testController.loadRulesFromFile(SPHERE_PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 5000);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });

    let panel = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.state && p.currentRegionId) ? p : null;
        },
        'maze panel mounted in the grown world', 20000, 250);
    testController.assertEqual('the grown world loaded', true, !!panel);
    if (!panel) return testController.getOverallResult();

    // Which GENERATED region hosts a GATED door into a placed atlas region. It is
    // discovered from the committed preset rather than named, because the grown
    // world is regenerated whenever the sorter changes and the leg should follow
    // it — an atlas region is named after the map (`overworld_start__r1c6`),
    // never after its grid cell, which is how the search can tell them apart.
    const isGeneratedName = (n) => /^region_\d+_\d+$/.test(n);
    const doc = await (await fetch(SPHERE_PRESET_PATH)).json();
    const sidecars = doc.preset_sidecars?.['1'] ?? {};
    let hostName = null;
    for (const [name, sidecar] of Object.entries(sidecars)) {
        if (!isGeneratedName(name)) continue;
        const p = sidecar.playable_payload ?? {};
        const gated = new Set((p.obstacles ?? [])
            .filter((o) => p.obstacleLib?.[o.id]?.clear_set_type === 'rule')
            .map((o) => `${o.x},${o.y}`));
        const door = (p.exits ?? []).find((e) => e.targetRegion
            && !isGeneratedName(e.targetRegion) && gated.has(`${e.x},${e.y}`));
        if (door) { hostName = name; break; }
    }
    testController.assertEqual(
        'some generated region gates a door into a placed atlas region', true, !!hostName);
    if (!hostName) return testController.getOverallResult();

    // Stand in it. The world's own start region need not be that host (growth
    // hangs the map wherever the plan puts it), so the leg RELOCATES through the
    // same seam a real crossing uses — procgenPlayer receives user:regionMove
    // and publishes the panel's loadRegion — instead of assuming a layout.
    if (panel.currentRegionId !== hostName) {
        testController.log(`relocating from '${panel.currentRegionId}' to host '${hostName}'`);
        window.eventDispatcher.publish('seedling-atlas-test', 'user:regionMove', {
            sourceRegion: panel.currentRegionId, targetRegion: hostName, exitName: null,
        }, { initialTarget: 'bottom' });
        const moved = await testController.pollForCondition(
            () => getPanelInstance()?.currentRegionId === hostName
                && readCurrentRegion() === hostName,
            `the panel and gameState both moved to '${hostName}'`, 15000, 200);
        testController.assertEqual('relocated into the hosting region', true, !!moved);
        if (!moved) return testController.getOverallResult();
    }
    panel = getPanelInstance();

    const startRegion = panel.currentRegionId;
    testController.assertEqual('gameState agrees which region we are in',
        startRegion, readCurrentRegion());

    const world = panel.world;
    const toAtlas = [...world.exits.values()]
        .find((e) => e.targetRegion && !isGeneratedName(e.targetRegion) && gateOn(world, e));
    testController.assertEqual(
        'the hosting region has a gated exit into a placed atlas region', true, !!toAtlas);
    if (!toAtlas) return testController.getOverallResult();
    testController.log(`exit '${toAtlas.exit_id}' -> atlas region '${toAtlas.targetRegion}'`);

    // The sphere driver's synthetic gate: the HOST is a generated maze region, so
    // the gate is realised physically on the way out of it. Read the wanted items
    // off it rather than naming them — this leg should survive a re-grow.
    const gate = gateOn(world, toAtlas);
    testController.assertEqual('the exit into the atlas region carries the driver\'s gate',
        true, !!gate?.def?.clear_rule);
    const wants = itemsSatisfying(gate?.def?.clear_rule);
    testController.log(`gate rule ${JSON.stringify(gate?.def?.clear_rule)}`);

    const staging = stagingTileBeside(world, toAtlas, panel.state.player_pos);
    testController.assertEqual('there is a floor tile beside the exit to step from',
        true, !!staging);
    if (!staging) return testController.getOverallResult();
    if (!await walkTo(testController, panel, staging,
        `walked to (${staging.x},${staging.y}), beside the exit into the atlas region`)) {
        return testController.getOverallResult();
    }
    if (!assertAimedAt(testController, staging, toAtlas)) return testController.getOverallResult();

    // The negative, bracketed by the walk that had to succeed before it and the
    // crossing that must succeed after. See clearGateItems for why the inventory
    // is emptied rather than assumed empty, and flushed before it is read.
    const held = await clearGateItems(testController, wants);

    press(panel, staging.towardKey);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const blocked = getPanelInstance().state.player_pos;
    testController.assertEqual(
        'without the gate items the step onto the exit does not move the player',
        `${staging.x},${staging.y}`, `${blocked.x},${blocked.y}`);
    testController.assertEqual('and the AP region did not change',
        startRegion, readCurrentRegion());

    for (const wItem of held) {
        testController.log(`granting ${wItem.name} x${wItem.count}`);
        await testController.stateManager.addItemToInventory(wItem.name, wItem.count);
    }
    await testController.stateManager.pingWorker('after-item-grant', 5000);

    press(panel, staging.towardKey);
    const crossed = await testController.pollForCondition(
        () => readCurrentRegion() === toAtlas.targetRegion,
        `stepping onto the exit crossed into the placed atlas region `
        + `'${toAtlas.targetRegion}'`, 15000, 200);
    testController.assertEqual(
        'a grown sphere world can be walked into a region of the REAL Seedling map',
        true, !!crossed);
    if (!crossed) {
        testController.log(`DIAG: gameState region '${readCurrentRegion()}', panel `
            + `'${getPanelInstance()?.currentRegionId}', pos `
            + JSON.stringify(getPanelInstance()?.state?.player_pos));
        return testController.getOverallResult();
    }

    const arrived = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.currentRegionId === toAtlas.targetRegion) ? p : null;
        },
        `the maze panel adopted '${toAtlas.targetRegion}'`, 15000, 200);
    testController.assertEqual('the maze panel adopted the placed atlas region',
        true, !!arrived);
    if (!arrived) return testController.getOverallResult();

    // THE assertion of this leg: the arrival tile is walkable. Most of an atlas
    // region is wall, so the driver's usual grid-mirror arrival tile would put
    // the player inside solid terrain with nowhere to step.
    const w = arrived.world;
    const pos = arrived.state.player_pos;
    testController.assertEqual(
        'the player arrived standing on a FLOOR tile of the real map, not inside a wall',
        0, w.tiles[pos.y * w.width + pos.x]);

    // And the real map came with it: its own gates are in the grown world.
    const ruleGates = [...w.obstacles.values()]
        .filter((id) => w.obstacleLib?.[id]?.clear_set_type === 'rule');
    testController.log(`the placed region carries ${ruleGates.length} of the map's own `
        + `rule gate(s) and ${w.exits.size} routed exit(s)`);
    testController.assertEqual('the placed region kept a way back to its parent',
        true, [...w.exits.values()].some((e) => e.targetRegion === startRegion));

    return testController.getOverallResult();
}

/**
 * Phase 8, slice B — the real playback bot BEATS the grown atlas world.
 *
 * The headless witness (frontend/modules/procgenPipeline/atlasMazeBot.slow.test.js)
 * proves the same world beatable by walking tiles through the engine directly.
 * This leg proves the SHIPPED bot does it: the sphere queue, the PathFinder
 * router, the maze playback controller, procgenPlayer's warehouse and the real
 * dispatcher, all in a browser.
 *
 * Two things this can witness that the headless walk cannot:
 *   - the queue comes from the preset's EMBEDDED `sphere_log` (there is no
 *     .jsonl beside this preset), through the module that prefers it;
 *   - a router pick the substrate cannot reach is now a NAMED error status
 *     instead of a silent stall. That distinction is the whole reason this
 *     leg is not just "poll until finished": a stalled bot and a slow bot look
 *     identical to a timeout, so the run asserts no error status ever appeared
 *     as well as asserting completion.
 */
/**
 * ⚖ Q1 (Robert 2026-12-03): the bot's maze rate for this row. `bot.instant()` makes only the FIRST leg instant; every
 * later leg walks at the bot's rate (the 4 Hz default, `playbackBotUI.js` DEFAULT_RATE_HZ), which was ~42 s of this
 * row. The 4 Hz pace stays covered by the playback-bot rows; this row's subject is the route, not the pace. The rate
 * is put back when the row ends.
 */
const SPHERE_ROW_BOT_RATE_HZ = 60;

/** The run's order, as a digest the W0 premise compares (slice test-audit-seedling-pace): legs, checks, statuses. */
function sphereRunDigest(bot, gs, checked) {
    const regions = (gs?.getPath?.() ?? []).filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion);
    const text = JSON.stringify({ regions, checked, statuses: bot.getLog?.() ?? [] });
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return `regions ${regions.length}, checked ${checked.length}, statuses ${(bot.getLog?.() ?? []).length}, digest ${h.toString(16)}`;
}

async function sphereWorldBotCompletion(testController) {
    const rate = { bot: null, before: null };
    try {
        return await sphereWorldBotCompletionBody(testController, rate);
    } finally {
        if (rate.bot && rate.before != null) rate.bot.setRate(rate.before);
    }
}

async function sphereWorldBotCompletionBody(testController, rate) {
    // The bot panel must be mounted BEFORE the rules load: procgenPlayer
    // publishes its synthetic initial user:regionMove on rulesLoaded, and a bot
    // that is not listening yet never learns its starting region.
    testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
    const botPanel = await testController.pollForValue(
        () => getBotPanel(), 'playback bot panel instance', 5000, 100);
    testController.reportCondition('playback bot panel mounted', !!botPanel);
    const bot = botPanel?.getBot?.();
    testController.reportCondition('bot reachable via panel.getBot()', !!bot);
    if (!bot) return testController.getOverallResult();

    testController.log('Loading the sphere-grown Seedling atlas world…');
    await testController.loadRulesFromFile(SPHERE_PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 5000);

    // The queue's source. This preset carries its sphere log INSIDE rules.json;
    // sphereState prefers that embedded array over a sidecar file, and there is
    // no sidecar to fall back to — so a non-empty queue here IS the assertion
    // that the embedded path works.
    const sphereState = getSphereStateSingleton();
    const sphereLoaded = await testController.pollForCondition(
        () => (sphereState.getSphereData()?.length ?? 0) > 0,
        'the EMBEDDED sphere log was loaded (this preset has no .jsonl sidecar)',
        10000, 200);
    testController.reportCondition('embedded sphere log loaded', !!sphereLoaded);
    if (!sphereLoaded) return testController.getOverallResult();

    bot.refresh();
    testController.log(`start region '${bot.getCurrentRegion?.() ?? '?'}' `
        + '(the queue is built lazily on the first play/instant)');
    testController.reportCondition('bot picked up its starting region',
        !!bot.getCurrentRegion?.());

    // Every status the bot passes through, READ OFF ITS LOG rather than
    // sampled. `_setStatus` appends each distinct status to `_log`, so the log
    // is the mutation record: an `error:` that is overwritten a millisecond
    // later still appears in it, and an interval sampler would miss exactly
    // that case — which is the interesting one, since `instant()` drives the
    // whole queue in a tight loop.
    const errorStatuses = () => (bot.getLog?.() ?? [])
        .filter((line) => typeof line === 'string' && line.startsWith('error:'));

    Object.assign(rate, { bot, before: bot._rate });
    bot.setRate(SPHERE_ROW_BOT_RATE_HZ);
    testController.log(`bot rate = ${SPHERE_ROW_BOT_RATE_HZ} Hz for the legs after Instant's first (put back after)`);
    await bot.instant();
    const finished = await testController.pollForCondition(
        () => (bot.getStatus() || '').startsWith('finished'),
        'the bot drained its whole sphere queue', 60000, 250);

    if (!finished) {
        testController.log(`bot final status: "${bot.getStatus()}"`);
        testController.log('bot status log (tail): '
            + JSON.stringify(bot.getLog?.().slice(-12) ?? []));
    }
    testController.assertEqual(
        'the shipped playback bot BEAT a sphere-grown world containing real map regions',
        true, !!finished);

    // The silent-stall guard. A router pick the maze projection walled (the AP
    // graph lists crossings the projection deliberately does not) used to leave
    // the bot waiting forever; it now names the target it cannot reach.
    //
    // Positive control FIRST: an empty error list means nothing unless the log
    // it is filtered from was actually written. Assert the bot recorded real
    // statuses before believing it recorded no errors.
    const statusLog = bot.getLog?.() ?? [];
    testController.assertEqual('the bot wrote a status log to read errors out of',
        true, statusLog.length > 1 && statusLog.some((l) => String(l).startsWith('finished')));
    testController.assertEqual(
        'the bot never hit an unreachable-target error draining the queue',
        '[]', JSON.stringify(errorStatuses()));

    // Completion means the goal item, not just an empty queue.
    await testController.stateManager.pingWorker('after-bot-run', 5000);
    const inventory = testController.stateManager.getSnapshot()?.inventory ?? {};
    // The goal item is the preset's own completion_condition, not a spelling.
    const goalItem = (await (await fetch(SPHERE_PRESET_PATH)).json())
        .game_info?.['1']?.completion_condition?.item;
    testController.assertEqual('the bot is holding the victory item',
        true, !!goalItem && Number(inventory[goalItem] ?? 0) > 0);

    // It really crossed regions rather than finishing where it started. The
    // witness is gameState's own PATH — the AP-side record of every regionMove
    // that actually landed — not the bot's status log (plain text) and not its
    // own cursor, which would just be the bot agreeing with itself.
    const gs = getGameStateSingleton();
    const walked = () => new Set(
        (gs?.getPath?.() ?? [])
            .filter((e) => e.type === 'regionMove')
            .map((e) => e.destinationRegion)
            .filter(Boolean));
    const afterQueue = walked();
    testController.log(`gameState path visited ${afterQueue.size} region(s): `
        + JSON.stringify([...afterQueue]));
    testController.assertEqual('the run was cross-region, not a single-room walk',
        true, afterQueue.size > 1);

    // Now the atlas half. The SPHERE QUEUE alone never enters a placed map
    // region in this world: every advancement item sits in a generated region,
    // and the one location the atlas marks (`Starting House - Chest`) holds
    // filler, so the sphere log does not name it. Asserting "the queue walked
    // into the real map" would therefore have been an assertion about this
    // particular fill, not about the bot.
    //
    // What IS worth proving is that the bot can ROUTE INTO a placed atlas
    // region — the leg where a walled AP-only crossing would strand it. Send it
    // there by name; walkToLocation routes across regions one exit at a time,
    // re-entering on every arrival.
    const ATLAS_LOCATION = 'Starting House - Chest';
    testController.log(`routing the bot to '${ATLAS_LOCATION}' in a placed atlas region…`);
    bot.walkToLocation(ATLAS_LOCATION);
    const reachedAtlas = await testController.pollForCondition(
        () => [...walked()].some((r) => r !== 'Menu' && !/^region_\d+_\d+$/.test(r)),
        'the bot routed itself into a region of the REAL Seedling map', 40000, 250);

    const atlasRegions = [...walked()]
        .filter((r) => r !== 'Menu' && !/^region_\d+_\d+$/.test(r));
    testController.log(`real-map regions walked: ${JSON.stringify(atlasRegions)}; `
        + `bot status "${bot.getStatus()}"`);
    testController.assertEqual(
        'the bot routed itself into a region of the REAL Seedling map',
        true, !!reachedAtlas);

    // Re-checked AFTER the manual leg: routing into the atlas is exactly where a
    // walled AP-only crossing would strand the router, so the silent-stall guard
    // has to cover this half too.
    testController.assertEqual(
        'no unreachable-target error at any point', '[]', JSON.stringify(errorStatuses()));
    const checkedOrder = [...(testController.stateManager.getSnapshot()?.checkedLocations ?? [])];
    testController.log(`W0-DIGEST at ${bot._rate} Hz: ${sphereRunDigest(bot, gs, checkedOrder)}`);

    return testController.getOverallResult();
}

// ────────────────────────────────────────────────────────────────
// 5. L15 as ONE shared level world (tile-primitives Stage 2)
// ────────────────────────────────────────────────────────────────
const L15_PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const L15_R1C5 = 'level_15__r1c5';
const L15_R1C9 = 'level_15__r1c9';

const L0_R8C0 = 'level_0__r7c6';
const L13 = 'level_13';
const L14 = 'level_14';
const L16_R1C1 = 'level_16__r1c1';

/** Run a planned input list on the panel through its real key handler; stops at the first refusal. */
function runPlan(panel, world, plan) {
    for (const input of plan) {
        if (input.startsWith(TURN_PREFIX)) {
            panel._handleKeydown({ key: KEY_FOR[input.slice(TURN_PREFIX.length)], shiftKey: true, preventDefault: () => {} });
        } else if (input.startsWith(USE_PREFIX)) {
            press(panel, world.actionLib[input.slice(USE_PREFIX.length)].key);
        } else {
            press(panel, KEY_FOR[input]);
        }
        if (panel._queueRefusal) break;
    }
}

/** The plan from where the player stands to the exit leading to `target`, holding `inventory`. */
function planToExit(panel, target, inventory) {
    const world = panel.world;
    const exit = [...world.exits.values()].find((e) => e.targetRegion === target);
    if (!exit) return null;
    const reach = nativeReachUnder({ ...world, entrance: { ...panel.state.player_pos } }, inventory);
    return reach.planTo(`${exit.x},${exit.y}`);
}

/**
 * Seedling L14 → L15 → L16 in the maze (tile-primitives Stage 2; grown to L14 + L16 by session
 * tile-primitives-levels-gap3, ⚖ "L14 + L16"). The preset starts where the game does, in L0 r7c6 (session
 * tile-primitives-grow-ring2, ⚖ "level_0, row walks in"): the player walks empty-handed down L0's stairs to L13
 * and on to L14 (the atlas: True_ both). L14's stairs land the player in L15,
 * which plays as ONE shared level world: the sword is refused before it is held; once granted through
 * stateManager, the player breaks both rocks, pushes the block onto the button and walks through the held
 * lock — and crossing into r1c9 changes the AP region (dispatcher, procgenPlayer, gameState) while the panel
 * KEEPS the level's state: same world object, the block still on the button, both rocks still broken. Then
 * r1c9's stairs take the player OUT of the shared world into L16's — a different world object. Every route
 * is planned off the LIVE world (`nativeReachUnder`), never hard-coded.
 */
async function l15SharedLevelWorld(testController) {
    testController.log('Loading seedling_playthrough_maze (L0 → L13 → L14 → L15 → L16; L15 and L16 shared level worlds)…');
    await testController.loadRulesFromFile(L15_PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 5000);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    const inL0 = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.state && p.currentRegionId === L0_R8C0) ? p : null;
        },
        `maze panel mounted in ${L0_R8C0}`, 20000, 250);
    testController.assertEqual('the preset put the player in L0 r7c6, the game\'s own start', true, !!inL0);
    if (!inL0) return testController.getOverallResult();

    // ── L0 → L13 → L14, empty-handed: the start's stairs, then L13's ──
    let here = inL0;
    for (const [from, to] of [[L0_R8C0, L13], [L13, L14]]) {
        const leg = planToExit(here, to, []);
        testController.assertEqual(`${from} reaches its way to ${to} empty-handed (the atlas: True_)`, true, !!leg);
        if (!leg) return testController.getOverallResult();
        runPlan(here, here.world, leg);
        here = await testController.pollForValue(
            () => {
                const p = getPanelInstance();
                return (p?.world && p.state && p.currentRegionId === to && readCurrentRegion() === to) ? p : null;
            },
            `the way down moved the player into ${to}`, 20000, 250);
        testController.assertEqual(`the player is in ${to} (gameState + panel)`, true, !!here);
        if (!here) return testController.getOverallResult();
    }
    const inL14 = here;

    // ── L14's stairs down: a door between two worlds ──
    const down = planToExit(inL14, L15_R1C5, []);
    testController.assertEqual('L14 reaches its stairs to L15 empty-handed (the atlas: True_)', true, !!down);
    if (!down) return testController.getOverallResult();
    runPlan(inL14, inL14.world, down);
    const panel = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world?.sharedWorld && p.state && p.currentRegionId === L15_R1C5) ? p : null;
        },
        `the stairs moved the player into ${L15_R1C5}`, 20000, 250);
    testController.assertEqual('the stairs put the player in L15 r1c5 on a shared level world', true, !!panel);
    if (!panel) return testController.getOverallResult();
    testController.assertEqual('gameState agrees: the AP region is L15 r1c5', L15_R1C5, readCurrentRegion());
    const world = panel.world;

    // ── negative: no sword, no strike ──
    press(panel, world.actionLib.sword.key);
    testController.assertEqual('Z without the sword is refused by the engine',
        'use sword blocked: use sword needs Progressive Sword', panel._queueRefusal);

    // ── grant the sword through the normal stateManager path ──
    await testController.stateManager.addItemToInventory('Progressive Sword', 1);
    const held = await testController.pollForCondition(
        () => getPanelInstance()?.externalInventory?.has?.('Progressive Sword') === true,
        'the panel sees the granted sword', 15000, 200);
    testController.assertEqual('the panel sees the granted sword', true, !!held);
    if (!held) return testController.getOverallResult();

    const start = `${panel.state.player_pos.x},${panel.state.player_pos.y}`;
    const reach = nativeReachUnder({ ...world, entrance: { ...panel.state.player_pos } }, ['Progressive Sword']);
    const goal = [...reach.cells.keys()].find((c) => {
        const [x, y] = c.split(',').map(Number);
        return sharedWorldOwnerAt(world, x, y) === L15_R1C9;
    });
    testController.assertEqual(`with the sword, r1c9 is reachable from ${start}`, true, !!goal);
    if (!goal) return testController.getOverallResult();
    const plan = reach.planTo(goal);
    testController.log(`plan to ${goal}: ${plan.length} inputs, ${plan.filter((i) => i.startsWith(USE_PREFIX)).length} strikes`);
    runPlan(panel, world, plan);
    testController.assertEqual('every input of the plan ran', null, panel._queueRefusal);

    const crossed = await testController.pollForCondition(
        () => readCurrentRegion() === L15_R1C9 && getPanelInstance()?.currentRegionId === L15_R1C9,
        `walking onto r1c9's floor moved the AP region to ${L15_R1C9}`, 15000, 200);
    testController.assertEqual('the in-world crossing changed the AP region (gameState + panel)', true, !!crossed);
    const now = getPanelInstance();
    testController.assertEqual('the panel KEPT the same world object', true, now?.world === world);
    testController.assertEqual('the block is still on the button', '7,2', now?.state?.blocks?.join('|'));
    testController.assertEqual('both rocks are still broken', '6,1|6,5', now?.state?.broken?.join('|'));
    testController.assertEqual('the player stands where the plan ended', goal,
        `${now?.state?.player_pos?.x},${now?.state?.player_pos?.y}`);

    // ── r1c9's stairs down: OUT of one shared world into another ──
    const toL16 = planToExit(now, L16_R1C1, ['Progressive Sword']);
    testController.assertEqual('r1c9 reaches its stairs to L16 (the atlas: True_)', true, !!toL16);
    if (!toL16) return testController.getOverallResult();
    runPlan(now, world, toL16);
    const inL16 = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world?.sharedWorld?.key === 'level_16' && p.currentRegionId === L16_R1C1
                && readCurrentRegion() === L16_R1C1) ? p : null;
        },
        `the stairs moved the player into ${L16_R1C1}`, 20000, 250);
    testController.assertEqual('the stairs put the player in L16 r1c1 — L16\'s own shared world (gameState + panel)', true, !!inL16);
    testController.assertEqual('a DIFFERENT world object from L15\'s', true, !!inL16 && inL16.world !== world);
    return testController.getOverallResult();
}

registerTest({
    id: 'seedling-playthrough-maze-l15-level-world',
    name: 'Seedling playthrough (maze): L0 → L13 → L14 → L15 (one shared level world) → L16',
    description: 'Seedling L0–L16 in the maze (tile-primitives Stage 2 + levels-gap3 + grow-ring2): from the '
               + 'game\'s own start in L0 the player walks empty-handed to L13 and L14; L14\'s stairs '
               + 'land the player in L15, projected as ONE maze world; the sword is refused before it '
               + 'is held; once granted, the player breaks both rocks, pushes the block onto the button '
               + 'and crosses the held lock into r1c9 — the AP region changes through the real '
               + 'dispatcher / procgenPlayer / gameState while the panel keeps the same world, the block '
               + 'and the broken rocks — then takes r1c9\'s stairs into L16\'s own shared world.',
    testFunction: l15SharedLevelWorld,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
    id: 'seedling-atlas-maze-boundary-crossing',
    name: 'Seedling atlas (maze): walking a marked boundary crosses the AP region',
    description: 'Loads the maze-flavoured Seedling atlas preset, walks onto one of the '
               + "atlas's own marked boundary tiles in the start sub-region, and asserts "
               + 'the AP region changes through the real dispatcher / procgenPlayer / '
               + 'gameState — and that the player arrives standing on the paired crossing '
               + 'tile rather than the destination\'s entrance.',
    testFunction: boundaryCrossing,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
    id: 'seedling-atlas-maze-gated-crossing',
    name: 'Seedling atlas (maze): a computed gate blocks without its item and passes with it',
    description: 'A sub-region crossing whose rule the Phase-5a analyzer computed from the '
               + 'real tile map: the step onto it is a no-op with an empty inventory and '
               + 'crosses once the rule\'s item is granted through the normal stateManager '
               + 'path. Both halves are asserted, the negative bracketed by the walk that '
               + 'must succeed before it and the crossing that must succeed after.',
    testFunction: gatedCrossing,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
    id: 'seedling-atlas-sphere-placed-region',
    name: 'Seedling atlas (sphere): a grown world can be walked into a real map region',
    description: 'Loads a sphere-grown world that placed pieces of the real Seedling map '
               + 'behind the driver\'s synthetic gates, proves the gate blocks and then '
               + 'opens, and asserts the arrival lands on a FLOOR tile of the real map — '
               + 'the failure an atlas region sized to its own bounds invites, and one no '
               + 'compile or sphere oracle would catch.',
    testFunction: generatedSphereWorld,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
    id: 'seedling-atlas-sphere-bot-completion',
    name: 'Seedling atlas (sphere): the playback bot beats the grown world',
    description: 'Drives the SHIPPED playback bot through the sphere-grown Seedling atlas '
               + 'world: queue built from the preset\'s embedded sphere log, cross-region '
               + 'routing over generated and real-map regions, terminal "finished" status '
               + 'with the victory item held — and no unreachable-target error along the '
               + 'way, since a silent stall is indistinguishable from slow progress.',
    testFunction: sphereWorldBotCompletion,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ MAZE SEEDLING ART S1 (slice maze-seedling-art-1, ⚖ 2026-10-28 rulings 1–3 + 6): the playthrough preset's
 * maze worlds are drawn over the level's own room in the Seedling graphics (the content-pack stack
 * `graphics.seedling`), switched on by the DATA. The row SETS its own state (the toggle on), then reads: the art
 * loaded with every sheet decoded, the canvas at 32 px a cell, the room baked ONCE (a move and a toggle round
 * trip are cache hits, not rebuilds), the toggle turning it off (20 px, no layer). It also LOGS the canvas cost
 * per render, art on vs off, on L0 and on the biggest level (L12, adopted for the measurement only).
 * ⛓ S2 (maze-seedling-art-2): after the move, the live sprites drew (the census matched every maze object of the
 * room, the player is its sprite) — the per-state frame choice is pinned in node (`mazeSeedlingSprites.test.js`).
 */
const ART_L12 = 'level_12__r0c19';

async function seedlingArtStaticRoom(testController) {
    testController.log('Loading seedling_playthrough_maze with the Seedling art on…');
    await testController.loadRulesFromFile(L15_PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 5000);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    const panel = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.state && p.currentRegionId === L0_R8C0) ? p : null;
        },
        `maze panel mounted in ${L0_R8C0}`, 20000, 250);
    testController.assertEqual('the preset put the player in L0', true, !!panel);
    if (!panel) return testController.getOverallResult();
    panel.seedlingArtEnabled = true;
    panel.render();

    const status = await testController.pollForValue(
        () => {
            const s = getPanelInstance()?.getSeedlingArtStatus?.();
            return (s && (s.status === 'failed' || (s.status === 'ready' && s.builds >= 1))) ? s : null;
        },
        'the Seedling art loaded and the L0 room was baked', 30000, 200);
    testController.assertEqual('the art loaded', 'ready', status?.status ?? null);
    if (status?.status !== 'ready') {
        testController.log(`art status: ${JSON.stringify(status)}`);
        return testController.getOverallResult();
    }
    testController.log(`art: ${JSON.stringify(status)}`);
    testController.assertEqual('switched on by the data: L0 of a Seedling atlas', 0, status.skin?.level ?? null);
    testController.assertEqual('sheets decoded (> 0)', true, status.sheets > 0);
    testController.assertEqual('no sheet failed', 0, status.failedSheets);
    testController.assertEqual('the room is mostly sprites', true, (status.last?.sprites ?? 0) > (status.last?.rects ?? 0));

    const canvasOf = () => getPanelInstance()?.rootElement?.querySelector('.maze-room-canvas') ?? null;
    testController.assertEqual('the canvas is 32 px a cell', panel.world.width * 32, canvasOf()?.width ?? null);
    const toggle = () => getPanelInstance()?.rootElement?.querySelector('[data-toggle="seedling-art"] input') ?? null;
    testController.assertEqual('the "Seedling art" toggle is shown, checked', true, toggle()?.checked === true);

    // ── a move re-renders with ONE blit: a cache hit, not a rebuild ──
    const before = panel.getSeedlingArtStatus();
    const from = { ...panel.state.player_pos };
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        press(panel, key);
        if (panel.state.player_pos.x !== from.x || panel.state.player_pos.y !== from.y) break;
    }
    const moved = panel.state.player_pos.x !== from.x || panel.state.player_pos.y !== from.y;
    testController.assertEqual('one step moved the player', true, moved);
    const after = panel.getSeedlingArtStatus();
    testController.assertEqual('the move rebuilt nothing', before.builds, after.builds);
    testController.assertEqual('the move hit the baked room', true, after.hits > before.hits);
    // ⛓ S2 (maze-seedling-art-2): the maze's own things are LIVE sprites over the room, the player one of them
    testController.assertEqual('S2: the census matched every maze object of the room', 0, after.censusRefusals ?? null);
    testController.assertEqual('S2: the player is drawn as its sprite', true, after.playerSprite === true);
    testController.log(`S2: ${after.sprites} live sprite(s) over the L0 room`);

    // ── the toggle: off is today's 20 px draw; on again is a cache hit ──
    const off = toggle();
    off.checked = false;
    off.dispatchEvent(new Event('change'));
    testController.assertEqual('toggle off: the canvas is 20 px a cell', panel.world.width * 20, canvasOf()?.width ?? null);
    const on = toggle();
    on.checked = true;
    on.dispatchEvent(new Event('change'));
    testController.assertEqual('toggle on again: 32 px a cell', panel.world.width * 32, canvasOf()?.width ?? null);
    testController.assertEqual('toggle on again rebuilt nothing', after.builds, panel.getSeedlingArtStatus().builds);

    // ── the canvas cost per render, art on vs off (logged: the latency spot-check) ──
    const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const timeArms = (label) => {
        const arm = (enabled) => {
            panel.seedlingArtEnabled = enabled;
            panel._renderMaze();
            const ms = [];
            for (let i = 0; i < 15; i++) {
                const t0 = performance.now();
                panel._renderMaze();
                ms.push(performance.now() - t0);
            }
            return median(ms);
        };
        const tOff = arm(false);
        const tOn = arm(true);
        testController.log(`[latency] ${label}: _renderMaze median art OFF ${tOff.toFixed(2)} ms, art ON ${tOn.toFixed(2)} ms`);
        return { tOff, tOn };
    };
    timeArms(`L0 ${panel.world.width}x${panel.world.height}`);
    // the panel's own copy of the load: the runner's publish bypasses stateManager's getLastRawJsonData cache
    const raw = panel._loadedRules().rules;
    const l12Payload = raw?.preset_sidecars?.['1']?.[ART_L12]?.playable_payload;
    testController.assertEqual(`the preset carries ${ART_L12}`, true, !!l12Payload);
    if (l12Payload) {
        const saved = { world: panel.world, state: panel.state };
        try {
            panel.world = substrateRegistryEntry.deserializeWorld(JSON.parse(JSON.stringify(l12Payload)));
            panel.state = createState(panel.world);
            const b0 = panel.getSeedlingArtStatus().builds;
            const t0 = performance.now();
            panel._renderMaze();
            testController.log(`[latency] L12 bake (first art render) ${(performance.now() - t0).toFixed(1)} ms`);
            testController.assertEqual('L12 baked once', b0 + 1, panel.getSeedlingArtStatus().builds);
            timeArms(`L12 ${panel.world.width}x${panel.world.height}`);
            testController.assertEqual('L12 timed without a rebuild', b0 + 1, panel.getSeedlingArtStatus().builds);
        } finally {
            Object.assign(panel, saved);
            panel.seedlingArtEnabled = true;
            panel.render();
        }
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'maze-seedling-art-static-room',
    name: 'Maze: the Seedling playthrough drawn in the Seedling graphics (static room)',
    description: 'maze-seedling-art-1 (S1): a Seedling-atlas maze world is drawn over its level\'s own room from '
               + 'the content-pack art library, switched on by the data; sheets decoded, 32 px cells, the room '
               + 'baked once and blitted per render; the toggle turns it off. Logs the per-render canvas cost '
               + 'art on vs off on L0 and L12.',
    testFunction: seedlingArtStaticRoom,
    category: 'Maze Seedling art',
    enabled: false, // off by default — runs only in the test-substrates mode
});
