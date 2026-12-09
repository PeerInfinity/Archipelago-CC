/**
 * Tile-primitives SPIKE (2026-10-21) — the maze's push + button behaviour re-expressed as
 * ENGINE PRIMITIVES configured by a `tile_lib`, with helper scripts for the CONDITIONS only
 * (⚖ Q2 iii; design session tile-primitives-design, slice tile-primitives-spike). The real `step` is the oracle.
 *
 * Primitives, all native here:
 *   enter — the player moves onto a cell             condition: tileLib.cell.enter
 *   push  — a block on that cell moves one further   condition: tileLib.block.may_enter (asked of the cell BEYOND)
 *   hold  — a pressed button derives its token        condition: tileLib.button.pressed
 *   latch — an item cell is picked up on arrival      (no condition; flags are items)
 *   strike — ITEM ACTIONS: `USE:<id>` breaks the FACING cell for this visit
 *            condition: the `action_lib` entry's `condition` helper (`strikes`); the entry's `item`
 *            must be in the effective inventory (data, not a condition). `TURN_<dir>` sets facing.
 *   lane   — ARROW TRAPS: the player may not END a move on a cell of an armed lane
 *            condition: tileLib.trap.armed, asked of the destination with the stance AFTER the move
 *   cut    — ROPES: a rope obstacle activates its group token while cut      condition: tileLib.rope.cut
 *   sink   — BLOCK SINKS: a block pushed onto a sink cell is removed (the push primitive's effect); the
 *            `block_may_enter` condition lets it in through `tile.sink` whatever the cell's own clearance
 *   entry  — ENTRY GATES: entering a cell MOVING one way (a waterfall climbed north) needs its gate; read by
 *            the enter / push conditions through `tile.entry` (the gate's combos for THIS move's direction)
 *   strike-push — BLOCK KINDS (`block_lib`, session tile-mechanisms-m1): a kind that is not `walk` is never
 *            walk-pushed (data); a use moves each block of its footprint, farthest first, one cell the way the action's
 *            `push` says (the native `strikeDelta`: geometry)   condition: tileLib.block.struck (is it moved by this use),
 *            then tileLib.block.may_enter (asked of its next cell)
 *   wake   — BLOCK KINDS: a use turns a block of its footprint into the kind its `wake` names (data)
 *                                                       condition: tileLib.block.woken
 *   stay   — LATCHING BUTTONS (`buttonLib.<id>.latch`, session tile-mechanisms-m4-latch; not the item `latch` above): a latching button that its
 *            `pressed` condition holds on at the end of a step (or a pulse round) is recorded in the per-visit
 *            `latched`; it holds its token while pressed OR while its `latched` condition holds
 *                                                       condition: tileLib.button.latched
 *   open   — SIDED OPENERS (`sidedOpeners`, session tile-rules-automation-r-a4b): a one-sided lock whose `opens` condition holds for the
 *            player on its probe cell at the end of a step is recorded in the per-visit `latched`, and holds its event for the rest of the visit
 *                                                       condition: tileLib.lock.opens
 *   pulse  — PULSERS: at the end of every step each block on a pulser's reach is pushed away from it (the native
 *            `awayDelta`), simultaneously; then the player may not stand on a live reach
 *                                                       conditions: tileLib.pulser.shoves (asked of each block on a
 *            reach cell), tileLib.block.may_enter (of its next cell), tileLib.pulser.armed (of the player's cell)
 *
 * Helpers are called as `f(cell, tile)` with `state`/`player` ambient (⚖ Q4 v1): `state.has` reads
 * the EFFECTIVE inventory — carried plus held tokens — through the context's `hasItem`.
 */

import { evaluateRule } from '../../shared/ruleEngine/index.js';
import {
    INPUT_WAIT, TURN_PREFIX, USE_PREFIX, getObstacle, getItem, isFloor, posKey, copyInventory, holdInInventory, actionItems, actionUsable,
    sinksBlock, footprintCells, blockStrikeCells, stanceStrikes, ropeLatch, pullCatching, pullPasses, armedAfter, pullArmedAt, pullMoveContested,
    blockEntryAt, blockKindAt, moveBlockIn, strikeDelta, awayDelta, sidedOpeners, openerEvents,
} from '../mazeRoomEngine.js';

const DELTAS = { N: { dx: 0, dy: -1 }, S: { dx: 0, dy: 1 }, E: { dx: 1, dy: 0 }, W: { dx: -1, dy: 0 } };
const PLAYER = '1';

export const MAZE_TILE_LIB = {
    cell: { primitive: 'enter', enter: 'player_may_enter' },
    block: { primitive: 'push', may_enter: 'block_may_enter', struck: 'block_struck', woken: 'woken' },
    button: { primitive: 'hold', pressed: 'presses', latched: 'latched' },
    lock: { primitive: 'open', opens: 'opens' },
    trap: { primitive: 'lane', armed: 'lane_armed' },
    rope: { primitive: 'cut', cut: 'rope_cut' },
    pull: { primitive: 'pull', fires: 'pulled' },
    pulser: { primitive: 'pulse', armed: 'pulse_armed', shoves: 'pulse_shoves' },
};

/**
 * ⛔ A FRESH context per inventory. The rule engine caches helper results on
 * `context._helperCache` keyed by name + JSON(args) ONLY — the inventory is not in the key,
 * so a context reused after the inventory changed would answer from the old one.
 */
function makeContext(helpers, inventory) {
    return {
        _isSnapshotInterface: true,
        getPlayerId: () => PLAYER,
        getStaticData: () => ({ helpers: { [PLAYER]: helpers } }),
        hasItem: (name) => inventory.has(name),
        // ⛓ COUNTED ITEMS: a Map inventory answers its count (`state.count`); a Set holds everything once.
        countItem: (name) => (inventory instanceof Map ? inventory.get(name) ?? 0 : (inventory.has(name) ? 1 : 0)),
    };
}

function callHelper(context, name, cell, tile) {
    const rule = { type: 'helper', name, args: [{ type: 'name', name: 'cell' }, { type: 'name', name: 'tile' }] };
    const result = evaluateRule(rule, context, 0, { cell, tile });
    if (typeof result !== 'boolean') throw new Error(`tile helper ${name} returned ${String(result)}, not a boolean`);
    return result;
}

/**
 * The facts a v1 (cell-local) helper sees about one cell. `broken` is the state's per-visit list;
 * `actionId` is the use being asked about (`struck` = the obstacle lists it in `struck_by`).
 */
function tileAt(world, x, y, blocks, playerPos, broken = undefined, actionId = null, dir = null, blockKinds = undefined, latched = undefined) {
    const key = posKey(x, y);
    // ⛓ LATCHING BUTTONS: the latch's carried event (null: the button does not latch, or names none).
    const latch = world.buttons?.has(key) ? world.buttonLib?.[world.buttons.get(key)]?.latch ?? null : null;
    // ⛓ BLOCK KINDS (session tile-mechanisms-m1): the block's kind here and what its kind entry says (data the conditions read).
    const onBlock = blocks?.includes(key) ?? false;
    const kindEntry = onBlock ? blockEntryAt(world, { blockKinds }, key) : null;
    const pulser = world.pulsers?.find((p) => p.reach.includes(key)) ?? null;
    const obstacle = getObstacle(world, x, y) ?? null;
    const clearSet = obstacle === null ? null : clearSetOf(world, obstacle);
    const lanes = (world.trapLanes?.get(key) ?? []).map((i) => world.trapLib[world.traps[i].id]);
    // ⛓ ENTRY GATES: the gate on entering this cell moving `dir` — its combos, `[]` for no entry that way, null for none.
    const gateKey = dir === null ? null : `${key},${dir}`;
    let entry = null;
    if (gateKey !== null && world.entryGates?.has(gateKey)) {
        const gate = world.entryGates.get(gateKey);
        entry = gate === null ? [] : clearSetOf(world, gate);
    }
    const rope = obstacle !== null ? world.obstacleLib?.[obstacle] : null;
    // ⛓ PULLS: the trap whose disc this STEP (from `playerPos`, moving `dir`) enters from outside — the native geometry
    // (`pullCatching`) — and its gate's combos, which the `pulled` helper asks; null when no trap catches the step.
    const catching = dir === null ? null : pullCatching(world, playerPos, { x, y });
    const atCell = openerIndex(world).byCell.get(key);
    const openerOf = atCell !== undefined && atCell.stand === posKey(playerPos.x, playerPos.y) ? atCell : undefined;
    return {
        floor: isFloor(world, x, y),
        block: onBlock,
        kind: onBlock ? blockKindAt(world, { blockKinds }, key) : null,
        // the acting use moves this block's kind / wakes it (BLOCK KINDS); a pulse moves it (`pulsed`)
        block_struck: actionId !== null && (kindEntry?.struckBy.includes(actionId) ?? false),
        wakes: actionId !== null && (kindEntry?.wake?.struckBy.includes(actionId) ?? false),
        pulsed: kindEntry?.pulsed ?? false,
        // PULSERS: the group token of the pulser whose reach holds this cell (null: none reaches it)
        pulse: pulser?.token ?? null,
        player: playerPos.x === x && playerPos.y === y,
        button: world.buttons?.get(key) ?? null,
        // LATCHING BUTTONS: this cell's latching button was pressed earlier this visit (`state.latched`); the event its
        // latch carries from an earlier visit (null: none, or the button does not latch)
        latched: latched?.includes(key) ?? false,
        latch_event: latch?.event ?? null,
        obstacle,
        clear_set: clearSet,
        // ⛓ rules-l39: an obstacle's cut is recorded at its canonical cell (`at`, a rope's run), so that is where
        // this cell's `broken` is read — the native `strikeTargets` / `isOpen` agree.
        broken: broken?.includes(rope?.at ?? key) ?? false,
        // ⛓ An action an entry is struck by from its stances (`struck_from`, session tile-primitives-lightpoles; per action
        // since tile-fire-breaks-rocks) never strikes it through its cells.
        struck: actionId !== null && obstacle !== null && world.obstacleLib?.[obstacle]?.struck_from?.[actionId] === undefined
            && (world.obstacleLib?.[obstacle]?.struck_by ?? []).includes(actionId),
        // ARROW TRAPS: the group tokens of the traps whose lane holds this cell, by how they fire.
        lane_unless: lanes.filter((e) => e.fires === 'unless_active').map((e) => e.active),
        lane_while: lanes.filter((e) => e.fires === 'while_active').map((e) => e.active),
        // ROPES: the carried item that keeps this obstacle cut — the event its cut is, or the one that opens it from
        // elsewhere (`ropeLatch`; null when it is not a rope).
        event: rope?.activates ? ropeLatch(rope) : null,
        entry,
        // BLOCK SINKS: a block pushed here sinks (water, lava, a pit).
        sink: sinksBlock(world, x, y),
        pull: catching === null ? null : clearSetOf(world, catching.gate),
        // ⛓ SIDED OPENERS: the combos this cell's opener needs when the player stands on its probe cell; null otherwise.
        opener: openerOf === undefined ? null : (openerOf.rule ? ruleToClearSet(openerOf.rule, key) : clearSetOf(world, openerOf.id)),
    };
}

/** An obstacle-lib entry's clearance as `[item, n]` combos — an obstacle's, or an ENTRY GATE's (either type). */
function clearSetOf(world, id) {
    const entry = world.obstacleLib?.[id];
    const type = entry?.clear_set_type ?? 'combo_list';
    if (type === 'rule') return ruleToClearSet(entry.clear_rule, id);
    if (type === 'combo_list') return (entry?.clear_set ?? []).map((combo) => combo.map((item) => [item, 1]));
    throw new Error(`spike: obstacle ${id} is ${type}, only combo_list and rule are modelled`);
}

/** Join two `[item, n]` combos: an item named by both needs the larger count. */
function joinCombos(a, b) {
    const need = new Map(a);
    for (const [item, n] of b) need.set(item, Math.max(need.get(item) ?? 0, n));
    return [...need];
}

/**
 * A `clear_set_type: 'rule'` obstacle's rule as the combo list the `cleared` helper reads, so the
 * condition is answered against THIS step's effective inventory (held tokens and a search's
 * hypothetical inventory included) — not a stateManager snapshot (brief, spike finding F2).
 * A combo is a list of `[item, n]` pairs: ⛓ COUNTED ITEMS (session tile-primitives-counted-rules, ⚖ "Count map"; this
 * replaced grow-levels' "Refuse counted rules") — `Has(item, count n)` needs n, which `cleared` asks via `state.count`.
 * Has / And / Or / True_ / False_ only; any other kind is refused BY NAME (registry D3).
 */
export function ruleToClearSet(rule, obstacle = '?') {
    switch (rule?.rule) {
        case 'True_': return [[]];
        case 'False_': return [];
        case 'Has': return [[[rule.args.item_name, rule.args.count ?? 1]]];
        case 'Or': return (rule.children ?? []).flatMap((c) => ruleToClearSet(c, obstacle));
        case 'And': return (rule.children ?? []).reduce(
            (acc, c) => acc.flatMap((a) => ruleToClearSet(c, obstacle).map((b) => joinCombos(a, b))), [[]]);
        default:
            throw new Error(`tile logic: obstacle ${obstacle}'s clear_rule kind ${rule?.rule ?? rule?.type} is not modelled`);
    }
}

/**
 * The HOLD primitive: carried ∪ the token of every button whose `pressed` condition holds — and the CUT
 * primitive: ∪ the token every rope `activates` whose `cut` condition holds (`broken` = this visit's).
 */
const ROPES = new WeakMap();
/** The world's rope cells `[[posKey, id]]`, cached per obstacle map (rebuilt when it changes size). */
function ropeCells(world) {
    const hit = ROPES.get(world.obstacles);
    if (hit && hit.size === world.obstacles.size && hit.lib === world.obstacleLib) return hit.ropes;
    const ropes = [...world.obstacles].filter(([, id]) => world.obstacleLib?.[id]?.activates);
    ROPES.set(world.obstacles, { size: world.obstacles.size, lib: world.obstacleLib, ropes });
    return ropes;
}

export function scriptedEffectiveInventory(world, carried, playerPos, blocks, tileLib, helpers, broken = undefined, latched = undefined) {
    const ropes = ropeCells(world);
    const opened = openerEvents(world, latched); // SIDED OPENERS: open for the rest of this visit
    if ((!world.buttons || world.buttons.size === 0) && ropes.length === 0 && opened === null) return carried;
    const out = copyInventory(carried);
    for (const token of opened ?? []) holdInInventory(out, token);
    const ctx = makeContext(helpers, carried);
    for (const [key, buttonId] of world.buttons ?? []) {
        const entry = world.buttonLib?.[buttonId];
        const token = entry?.holds;
        if (!token) continue;
        const [x, y] = key.split(',').map(Number);
        const here = tileAt(world, x, y, blocks, playerPos, undefined, null, null, undefined, latched);
        // ⛓ LATCHING BUTTONS (session tile-mechanisms-m4-latch): a latching button (data: its entry's `latch`) holds
        // its token while pressed now OR while its `latched` condition holds (pressed this visit, or its event carried).
        if (callHelper(ctx, tileLib.button.pressed, { x, y }, here)
            || (entry.latch && callHelper(ctx, tileLib.button.latched, { x, y }, here))) holdInInventory(out, token);
    }
    for (const [key, id] of ropes) {
        const [x, y] = key.split(',').map(Number);
        if (callHelper(ctx, tileLib.rope.cut, { x, y }, tileAt(world, x, y, blocks, playerPos, broken))) {
            holdInInventory(out, world.obstacleLib[id].activates);
        }
    }
    return out;
}

/**
 * ⛓ ONE EFFECTIVE INVENTORY PER STATE (tile-k-bprime-main, ⚖ rules-17 "byte-identical speed-up"): a search expands a state
 * once and steps it with every input macro, and each step asked `scriptedEffectiveInventory` of the SAME state again — 70% of
 * the scripted L40 calib row (the buttons' and ropes' helpers on fresh tiles). Memoised by the state object, and used only
 * while the arguments it was computed from still read the same (world, tile lib, helpers by identity; the inventory, cell,
 * blocks, cuts and latches by content), so a caller that mutates a state between steps gets a fresh answer. The value is
 * the one `scriptedEffectiveInventory` returns, which no caller mutates (its no-button path already hands back `carried`).
 */
const EFFECTIVE = new WeakMap();
const contentOf = (inventory) => (inventory instanceof Map
    ? [...inventory].map(([item, n]) => `${item}×${n}`) : [...inventory]).sort().join('\u0001');
function stateEffectiveInventory(world, state, tileLib, helpers) {
    const sig = `${contentOf(state.inventory)}|${state.player_pos.x},${state.player_pos.y}|${state.blocks?.join(';') ?? '-'}`
        + `|${state.broken?.join(';') ?? '-'}|${state.latched?.join(';') ?? '-'}`;
    const hit = EFFECTIVE.get(state);
    if (hit && hit.world === world && hit.tileLib === tileLib && hit.helpers === helpers && hit.sig === sig) return hit.inv;
    const inv = scriptedEffectiveInventory(world, state.inventory, state.player_pos, state.blocks, tileLib, helpers, state.broken, state.latched);
    // ⛓ ENFORCED, not assumed: a memoised COPY refuses every mutation by name. (`carried` itself — the no-button path — is the
    // state's own inventory, handed back exactly as before the memo: the memo is re-validated by content, so it cannot go stale.)
    if (inv !== state.inventory) lockInventory(inv);
    EFFECTIVE.set(state, { world, tileLib, helpers, sig, inv });
    return inv;
}
const LOCKED = (name) => () => { throw new Error(`scripted effective inventory: a memoised value is shared — ${name} refused`); };
function lockInventory(inv) {
    for (const m of inv instanceof Map ? ['set', 'delete', 'clear'] : ['add', 'delete', 'clear']) {
        Object.defineProperty(inv, m, { value: LOCKED(m), enumerable: false });
    }
    return Object.freeze(inv);
}
/** Test-only: the memoised effective inventory of `state` (the lock pin). */
export { stateEffectiveInventory as _stateEffectiveInventory };

/**
 * The LANE condition at the player's cell of `state` (a search's arrival in a live lane reaches nothing).
 * The primitive covers LANE cells only: elsewhere no trap aims, and the helper is not asked.
 */
export function scriptedStandsInArmedLane(world, state, helpers, tileLib = MAZE_TILE_LIB) {
    const { x, y } = state.player_pos;
    if (!world.trapLanes?.has(posKey(x, y))) return false;
    const inv = scriptedEffectiveInventory(world, state.inventory, state.player_pos, state.blocks, tileLib, helpers, state.broken, state.latched);
    return callHelper(makeContext(helpers, inv), tileLib.trap.armed, { x, y },
        tileAt(world, x, y, state.blocks, state.player_pos, state.broken));
}

/**
 * ⛓ SIDED OPENERS — a lookup over the world's openers (`sidedOpeners`, the same data `tile.opener` is read from): by lock
 * cell, and by probe cell. Only an index: whether a lock opens is the `opens` helper's answer. Cached per opener list.
 */
const OPENER_INDEX = new WeakMap();
const NO_OPENERS = Object.freeze({ byCell: new Map(), byStand: new Map() });
export function openerIndex(world) {
    const rows = sidedOpeners(world);
    if (rows.length === 0) return NO_OPENERS;
    let hit = OPENER_INDEX.get(rows);
    if (hit) return hit;
    const byCell = new Map();
    const byStand = new Map();
    for (const o of rows) {
        byCell.set(o.key, o);
        if (!byStand.has(o.stand)) byStand.set(o.stand, []);
        byStand.get(o.stand).push(o);
    }
    hit = { byCell, byStand };
    OPENER_INDEX.set(rows, hit);
    return hit;
}

/**
 * `step`'s contract: the next state, or a refusal naming the PRIMITIVE that refused —
 * `{ next: null, refused: { primitive, cell, helper } }`. `latch: false` turns the item pickup
 * off: an AP-logic search holds a fixed inventory and a location tile grants nothing.
 */
export function scriptedStep(world, state, input, helpers, tileLib = MAZE_TILE_LIB, opts = {}) {
    let out = scriptedStepCore(world, state, input, helpers, tileLib, opts);
    if (out.next !== null && world.pulsers) out = scriptedPulse(world, out.next, helpers, tileLib);
    if (out.next !== null) scriptedLatch(world, out.next, helpers, tileLib, state.player_pos);
    return out;
}

/**
 * ⛓ LATCHING BUTTONS — the LATCH primitive's effect on `next` (FRESH, mutated): each latching button (data) whose
 * `pressed` condition holds on this stance joins `next.latched` (sorted, once) — the native `noteLatches`, which skips
 * one whose event is carried (data: it is down already, and the record would only split the state).
 */
function scriptedLatch(world, next, helpers, tileLib, from = null) {
    if (next.latched === undefined) return;
    const ctx = makeContext(helpers, next.inventory);
    let added = false;
    for (const [key, buttonId] of world.buttons ?? []) {
        const latch = world.buttonLib?.[buttonId]?.latch;
        if (!latch || next.latched.includes(key) || (latch.event && next.inventory.has(latch.event))) continue;
        const [x, y] = key.split(',').map(Number);
        if (!callHelper(ctx, tileLib.button.pressed, { x, y }, tileAt(world, x, y, next.blocks, next.player_pos))) continue;
        next.latched.push(key);
        added = true;
    }
    // ⛓ SIDED OPENERS: the OPEN primitive (`tileLib.lock.opens`), the native `noteLatches`' other half. `tile.opener` is null off the
    // probe cell, so only the openers whose probe cell is this stance or the cell the step left are asked (`openerIndex`).
    const { byStand } = openerIndex(world);
    if (byStand.size === 0) { if (added) next.latched.sort(); return; }
    const asked = [...(byStand.get(posKey(next.player_pos.x, next.player_pos.y)) ?? []),
        ...(from !== null && (from.x !== next.player_pos.x || from.y !== next.player_pos.y) ? byStand.get(posKey(from.x, from.y)) ?? [] : [])];
    for (const o of asked) {
        if (next.latched.includes(o.key) || next.inventory.has(o.event)) continue;
        const [x, y] = o.key.split(',').map(Number);
        // The stance after the step, else the cell it left (the native `noteLatches`' `from`: an arrival on the probe cell).
        let tile = tileAt(world, x, y, next.blocks, next.player_pos);
        if (tile.opener === null && from !== null) tile = tileAt(world, x, y, next.blocks, from);
        if (tile.opener === null) continue;
        const inv = scriptedEffectiveInventory(world, next.inventory, next.player_pos, next.blocks, tileLib, helpers, next.broken, next.latched);
        if (!callHelper(makeContext(helpers, inv), tileLib.lock.opens, { x, y }, tile)) continue;
        next.latched.push(o.key);
        added = true;
    }
    if (added) next.latched.sort();
}

/**
 * ⛓ PULSERS — the pulse that ends every scripted step, on `next` (FRESH, mutated): rounds in which each block on a reach
 * cell is asked of `shoves` and its next cell (the native `awayDelta` from its pulser) of `may_enter`, all against the
 * blocks before the round, until a round moves nothing; then the player's cell, if a reach cell, of `armed`.
 */
function scriptedPulse(world, next, helpers, tileLib) {
    const at = (x, y, dir = null) => tileAt(world, x, y, next.blocks, next.player_pos, next.broken, null, dir, next.blockKinds);
    // Rounds until one moves nothing (the native `settlePulses`; `checkPulsers` makes it end).
    for (let moves = null; moves === null || moves.length > 0;) {
        const ctx = makeContext(helpers, scriptedEffectiveInventory(world, next.inventory, next.player_pos, next.blocks, tileLib, helpers, next.broken, next.latched));
        moves = [];
        scriptedLatch(world, next, helpers, tileLib);
        for (const key of next.blocks ?? []) {
            const [x, y] = key.split(',').map(Number);
            const here = at(x, y);
            if (here.pulse === null || !callHelper(ctx, tileLib.pulser.shoves, { x, y }, here)) continue;
            const d = awayDelta(world.pulsers.find((p) => p.reach.includes(key)), { x, y });
            if (d === null) continue;
            const dir = Object.keys(DELTAS).find((k) => DELTAS[k].dx === d.dx && DELTAS[k].dy === d.dy);
            if (!callHelper(ctx, tileLib.block.may_enter, { x: x + d.dx, y: y + d.dy }, at(x + d.dx, y + d.dy, dir))) continue;
            moves.push([key, posKey(x + d.dx, y + d.dy)]);
        }
        for (const [from, to] of moves) moveBlockIn(world, next, from, to);
    }
    const { x, y } = next.player_pos;
    const stand = at(x, y);
    if (stand.pulse !== null) {
        const after = makeContext(helpers, scriptedEffectiveInventory(world, next.inventory, next.player_pos, next.blocks, tileLib, helpers, next.broken, next.latched));
        if (callHelper(after, tileLib.pulser.armed, { x, y }, stand)) {
            return { next: null, refused: { primitive: 'pulse', cell: { x, y }, helper: tileLib.pulser.armed } };
        }
    }
    return { next, refused: null };
}

function scriptedStepCore(world, state, input, helpers, tileLib, { latch = true } = {}) {
    const noInput = { next: null, refused: { primitive: 'input', cell: null, helper: null } };
    if (input === INPUT_WAIT) {
        const waited = { ...cloneState(state), turn: state.turn + 1 };
        // ⛓ PULL PASSES (the native WAIT): ARMED in a cell of a trap's disc, its `pulled` helper answering for the gate, the
        // WAIT is reeled onto the trap; two armed traps over the cell is refused, as natively.
        const armed = pullArmedAt(world, state);
        if (armed.length === 0) return { next: waited, refused: null };
        const ctx = makeContext(helpers, stateEffectiveInventory(world, state, tileLib, helpers));
        const here = { x: state.player_pos.x, y: state.player_pos.y };
        const takers = armed.filter((p) => callHelper(ctx, tileLib.pull.fires, here, { ...tileAt(world, here.x, here.y, state.blocks, state.player_pos, state.broken, null, null), pull: clearSetOf(world, p.gate) }));
        if (takers.length > 1) return noInput;
        if (takers.length === 1) {
            const trap = takers[0];
            waited.player_pos = { x: trap.x, y: trap.y };
            const there = latch ? getItem(world, trap.x, trap.y) : null;
            if (there) holdInInventory(waited.inventory, there);
            waited.pullArmed = armedAfter(world, state.pullArmed, waited.player_pos, null, posKey(trap.x, trap.y));
        }
        return { next: waited, refused: null };
    }
    if (typeof input === 'string' && input.startsWith(TURN_PREFIX)) {
        const dir = input.slice(TURN_PREFIX.length);
        if (state.facing === undefined || !DELTAS[dir]) return noInput;
        const next = cloneState(state);
        next.facing = dir;
        next.turn += 1;
        return { next, refused: null };
    }
    if (typeof input === 'string' && input.startsWith(USE_PREFIX)) {
        const actionId = input.slice(USE_PREFIX.length);
        const entry = state.facing === undefined ? undefined : world.actionLib?.[actionId];
        if (!entry) return noInput;
        const inv = stateEffectiveInventory(world, state, tileLib, helpers);
        if (!actionUsable(entry, inv)) {
            return { next: null, refused: { primitive: 'strike', cell: null, helper: null, item: actionItems(entry).join(' + ') } };
        }
        const next = cloneState(state);
        next.turn += 1;
        // ⚖ "use at air" is legal: the condition only decides whether each cell of the use's footprint BREAKS
        // (⛓ WEAPON FOOTPRINTS: the native `footprintCells` — the faced cell unless the action carries a `footprint`).
        const ctx = makeContext(helpers, inv);
        const struck = new Set();
        for (const { x: fx, y: fy } of footprintCells(world, state, actionId)) {
            const cell = tileAt(world, fx, fy, state.blocks, state.player_pos, state.broken, actionId);
            if (!callHelper(ctx, entry.condition, { x: fx, y: fy }, cell)) continue;
            // ⛓ rules-l39: an obstacle's canonical cell (`at`, a rope's run) takes the strike — the native
            // `strikeTargets`' key, so the two paths hold one cut state; a run hit on several cells of ONE use is
            // cut once (whether it was cut before is the helper's question, never answered here).
            const key = world.obstacleLib?.[getObstacle(world, fx, fy)]?.at ?? posKey(fx, fy);
            if (!struck.has(key)) next.broken.push(key);
            struck.add(key);
        }
        // ⛓ STRUCK FROM A STANCE (session tile-primitives-lightpoles): the native `stanceStrikes` names the obstacles this
        // stance + facing reaches (a pole's bob box); the condition is asked of each one's canonical cell, as struck.
        for (const key of stanceStrikes(world, state, actionId)) {
            const [ax, ay] = key.split(',').map(Number);
            const cell = { ...tileAt(world, ax, ay, state.blocks, state.player_pos, state.broken, actionId), struck: true };
            if (!callHelper(ctx, entry.condition, { x: ax, y: ay }, cell) || struck.has(key)) continue;
            next.broken.push(key);
            struck.add(key);
        }
        next.broken.sort();
        // ⛓ BLOCK KINDS (session tile-mechanisms-m1; struck blocks since tile-primitives-sphere-order-2): the native
        // `blockStrikeCells` (farthest first); each block there asked of the `struck` condition, its move the native
        // `strikeDelta` (null: a diagonal, not moved), its next cell asked of the push condition; then each block of the
        // footprint asked of the `woken` condition against the stance BEFORE the use. A block moved off a button may arm
        // the lane the player stands in.
        if (world.blockLib && state.blocks?.length) {
            const moved = next.blocks;
            for (const { x, y } of blockStrikeCells(world, state, actionId)) {
                if (!next.blocks.includes(posKey(x, y))) continue;
                const here = tileAt(world, x, y, next.blocks, state.player_pos, state.broken, actionId, null, next.blockKinds);
                if (!callHelper(ctx, tileLib.block.struck, { x, y }, here)) continue;
                const step = strikeDelta(world, state, actionId, { x, y });
                if (step === null) continue;
                const bx = x + step.dx;
                const by = y + step.dy;
                const dir = Object.keys(DELTAS).find((k) => DELTAS[k].dx === step.dx && DELTAS[k].dy === step.dy);
                const beyond = tileAt(world, bx, by, next.blocks, state.player_pos, state.broken, null, dir, next.blockKinds);
                if (!callHelper(ctx, tileLib.block.may_enter, { x: bx, y: by }, beyond)) continue;
                moveBlockIn(world, next, posKey(x, y), posKey(bx, by));
            }
            for (const { x, y } of footprintCells(world, state, actionId)) {
                const key = posKey(x, y);
                const here = tileAt(world, x, y, state.blocks, state.player_pos, state.broken, actionId, null, state.blockKinds);
                if (!here.block || !callHelper(ctx, tileLib.block.woken, { x, y }, here)) continue;
                // `becomes` is data: a kind that names no wake has nothing to become, whatever the condition says.
                const becomes = blockEntryAt(world, state, key)?.wake?.becomes;
                if (becomes !== undefined) next.blockKinds = { ...next.blockKinds, [key]: becomes };
            }
            if (next.blocks !== moved && world.trapLanes && scriptedStandsInArmedLane(world, next, helpers, tileLib)) {
                return { next: null, refused: { primitive: 'lane', cell: { ...state.player_pos }, helper: tileLib.trap.armed } };
            }
        }
        return { next, refused: null };
    }
    const delta = DELTAS[input];
    if (!delta) return noInput;
    const nx = state.player_pos.x + delta.dx;
    const ny = state.player_pos.y + delta.dy;
    // ⛓ PULL PASSES (the native move): armed, a step two traps take is refused by name (which reels first is not settled)
    if (pullMoveContested(world, state.player_pos, { x: nx, y: ny }, state.pullArmed)) {
        return { next: null, refused: { primitive: 'pull', cell: { x: nx, y: ny }, helper: null } };
    }
    const inv = stateEffectiveInventory(world, state, tileLib, helpers);
    const ctx = makeContext(helpers, inv);
    const target = tileAt(world, nx, ny, state.blocks, state.player_pos, state.broken, null, input);
    // the armed traps take a step inside their disc too (the native `pullsTaking`)
    const catchingArmed = state.pullArmed === undefined ? null : pullCatching(world, state.player_pos, { x: nx, y: ny }, state.pullArmed);
    if (state.pullArmed !== undefined) target.pull = catchingArmed === null ? null : clearSetOf(world, catchingArmed.gate);
    if (!callHelper(ctx, tileLib.cell.enter, { x: nx, y: ny }, target)) {
        return { next: null, refused: { primitive: 'enter', cell: { x: nx, y: ny }, helper: tileLib.cell.enter } };
    }
    let pushedFrom = null;
    let pushedTo = null;
    if (target.block && !blockEntryAt(world, state, posKey(nx, ny))?.walk) {
        return { next: null, refused: { primitive: 'push', cell: { x: nx, y: ny }, helper: null } };
    }
    if (target.block) {
        const bx = nx + delta.dx;
        const by = ny + delta.dy;
        const beyond = tileAt(world, bx, by, state.blocks, state.player_pos, state.broken, null, input);
        if (!callHelper(ctx, tileLib.block.may_enter, { x: bx, y: by }, beyond)) {
            return { next: null, refused: { primitive: 'push', cell: { x: bx, y: by }, helper: tileLib.block.may_enter } };
        }
        pushedFrom = posKey(nx, ny);
        pushedTo = posKey(bx, by);
    }
    const next = cloneState(state);
    next.player_pos = { x: nx, y: ny };
    next.turn += 1;
    if (next.facing !== undefined) next.facing = input;
    // ⛓ BLOCK SINKS: the push primitive's effect — onto a sink cell the block is gone (the helper said it may enter).
    if (pushedFrom !== null) moveBlockIn(world, next, pushedFrom, pushedTo);
    if (world.trapLanes && scriptedStandsInArmedLane(world, next, helpers, tileLib)) {
        return { next: null, refused: { primitive: 'lane', cell: { x: nx, y: ny }, helper: tileLib.trap.armed } };
    }
    const itemId = latch ? getItem(world, nx, ny) : null;
    if (itemId) holdInInventory(next.inventory, itemId);
    // ⛓ PULLS (session tile-primitives-sphere-order-9): the entered tile's `pull` fact (the native geometry) asked of the
    // `pulled` helper, against the effective inventory after the move landed (a pickup there included) — the native
    // `pullAfterMove`'s clearance, answered by the tile definition. Pulled, the step ends on the trap's cell.
    let reeled = null;
    if (target.pull !== null) {
        const after = makeContext(helpers, scriptedEffectiveInventory(world, next.inventory, next.player_pos, next.blocks, tileLib, helpers, next.broken, next.latched));
        if (callHelper(after, tileLib.pull.fires, { x: nx, y: ny }, target)) {
            const trap = pullCatching(world, state.player_pos, next.player_pos, state.pullArmed ?? null);
            // ⛓ PULL PASSES (the native move): across a crossing the producer names, not reeled — the trap is armed
            if (next.pullArmed !== undefined && pullPasses(trap, state.player_pos, next.player_pos)) {
                next.pullArmed = armedAfter(world, state.pullArmed, next.player_pos, posKey(trap.x, trap.y));
                return { next, refused: null };
            }
            reeled = trap;
            next.player_pos = { x: trap.x, y: trap.y };
            const there = latch ? getItem(world, trap.x, trap.y) : null;
            if (there) holdInInventory(next.inventory, there);
        }
    }
    if (next.pullArmed !== undefined) next.pullArmed = armedAfter(world, state.pullArmed, next.player_pos, null, reeled === null ? null : posKey(reeled.x, reeled.y));
    return { next, refused: null };
}

function cloneState(state) {
    const next = {
        player_pos: { ...state.player_pos },
        turn: state.turn,
        inventory: copyInventory(state.inventory),
    };
    if (state.blocks !== undefined) next.blocks = state.blocks.slice();
    if (state.blockKinds !== undefined) next.blockKinds = { ...state.blockKinds };
    if (state.facing !== undefined) next.facing = state.facing;
    if (state.broken !== undefined) next.broken = state.broken.slice();
    if (state.latched !== undefined) next.latched = state.latched.slice();
    if (state.pullArmed !== undefined) next.pullArmed = state.pullArmed.slice();
    return next;
}
