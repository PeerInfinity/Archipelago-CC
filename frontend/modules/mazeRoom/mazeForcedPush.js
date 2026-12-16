/**
 * mazeRoom/mazeForcedPush — **COULD A STRIKE OR A PULSE KNOCK A BLOCK THROUGH A DOOR THE PLAYER HAS OPENED?**
 * (session tile-forced-push; ⚖ the maintainer 2026-12-16, d257c678 and f0db5ddb "Yes, refuse those too")
 *
 * A strike and a pulse move a block only if the next cell is open (`blockMayEnter`), and an item can open that cell. So
 * holding MORE can move a block that would have stayed, and the priced search assumes more items never close a way: the
 * exported rule would be LOOSER. (A walking push is the player's choice, and needs no test.)
 *
 * A STATIC test that errs STRICTER: where a block can stand is over-estimated (every door counts as open, other blocks
 * are ignored, no start cell is read, so every arrival is covered). Not counted:
 *   · a strike that does nothing else. The player can leave it out: a strike changes only what it breaks, wakes and pushes
 *     (`step`), so it counts only when the same use also breaks an obstacle or moves or wakes ANOTHER block. A pulse always counts;
 *   · a LONE block that can only end up standing in the door (`endsInTheDoor`).
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only CALLS the engine's geometry.
 */
import {
    actionItems, awayDelta, blockActionIds, footprintCells, getObstacle, isFloor, ropeLatch, sinksBlock, stanceStrikes, strikeDelta,
} from './mazeRoomEngine.js';

const DIRS = Object.freeze({ N: { dx: 0, dy: -1 }, E: { dx: 1, dy: 0 }, S: { dx: 0, dy: 1 }, W: { dx: -1, dy: 0 } });
const keyOf = (x, y) => `${x},${y}`;
const xyOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };
const listAt = (map, key) => { if (!map.has(key)) map.set(key, []); return map.get(key); };

function ruleNames(rule, out) {
    if (!rule || typeof rule !== 'object') return out;
    for (const n of [rule.args?.item_name, ...(rule.args?.item_names ?? []), ...Object.keys(rule.args?.item_counts ?? {})]) if (typeof n === 'string') out.add(n);
    for (const c of rule.children ?? []) ruleNames(c, out);
    return out;
}
const clearanceNames = (entry) => [...((entry.clear_set_type ?? 'combo_list') === 'rule'
    ? ruleNames(entry.clear_rule, new Set()) : new Set((entry.clear_set ?? []).flat()))];

/**
 * Which ITEMS open an obstacle: `{itemsOpening(id) → Set, madeHere(name)}`. A name the room makes itself (a button's or a cut
 * rope's signal, an event) is the same for every item list, unless an item makes it:
 *   - the game has an item of that name, or of the `event` / `opened_by` name that keeps its maker open. ⛓ An event name counts
 *     ONLY then: a maze-set export writes no event item, so nothing else can carry one in (`mazeForcedPush.test.js` pins it);
 *   - it is a one-sided lock's event, and an item opens the lock: the player opens it on the same visit.
 */
function openersOf(world, gameItems) {
    const lib = world.obstacleLib ?? {};
    const placed = [...new Set([...(world.obstacles?.values() ?? []), ...(world.entryGates?.values() ?? [])])].map((id) => lib[id]).filter(Boolean);
    const makers = new Map(); // a name the room makes → [{latch: the carried name that keeps it made} | {lock: what opens the lock}]
    const made = (name, maker) => { if (name) listAt(makers, name).push(maker); };
    for (const id of new Set(world.buttons?.values() ?? [])) {
        const b = world.buttonLib?.[id];
        made(b?.holds, { latch: b?.latch?.event });
        made(b?.latch?.event, {});
    }
    for (const e of placed) {
        made(e.activates, { latch: ropeLatch(e) });
        made(e.event, {});
        for (const v of e.events ?? []) made(v?.name, v?.probe ? { lock: v.rule ? [...ruleNames(v.rule, new Set())] : clearanceNames(e) } : {});
    }
    const given = new Set([...gameItems, ...(world.items?.values() ?? [])]);
    for (const a of Object.values(world.actionLib ?? {})) for (const i of actionItems(a)) given.add(i);
    for (const e of placed) for (const n of clearanceNames(e)) if (!makers.has(n)) given.add(n);
    const itemsBehind = (name, out, seen) => {
        if (seen.has(name)) return out;
        seen.add(name);
        if (given.has(name)) out.add(name);
        for (const { latch, lock } of makers.get(name) ?? []) {
            if (latch && given.has(latch)) out.add(latch);
            for (const n of lock ?? []) itemsBehind(n, out, seen);
        }
        return out;
    };
    return {
        itemsOpening: (id) => (lib[id] ? clearanceNames(lib[id]) : []).reduce((out, n) => itemsBehind(n, out, new Set()), new Set()),
        madeHere: (name) => makers.has(name),
    };
}

/**
 * **EVERY FORCED PUSH WHOSE OUTCOME DEPENDS ON THE ITEMS CARRIED**: `[{block, from, to, how: 'strike'|'pulse', items}]`:
 * the block's starting cell, the push, and the items that open the cell it would enter.
 *
 * @param {object} world a deserialized maze room
 * @param {{gameItems?: string[]}} [opts] every item the exported set places (a room judged alone cannot see them)
 */
export function forcedPushesOf(world, { gameItems = [] } = {}) {
    if (!world.blocks?.size || !world.blockLib) return [];
    const { itemsOpening, madeHere } = openersOf(world, gameItems);
    /** The cell a block on `key` is moved to by `d`, doors counted as open; null: never (a wall, or an entry gate, which no block crosses). */
    const next = (key, d) => {
        if (!d) return null;
        const { x, y } = xyOf(key);
        const [nx, ny] = [x + d.dx, y + d.dy];
        const dir = Object.keys(DIRS).find((k) => DIRS[k].dx === d.dx && DIRS[k].dy === d.dy);
        return (isFloor(world, nx, ny) || sinksBlock(world, nx, ny)) && !world.entryGates?.has(`${nx},${ny},${dir}`) ? keyOf(nx, ny) : null;
    };
    const sinks = (key) => { const { x, y } = xyOf(key); return sinksBlock(world, x, y); };

    // every use of every action that hits a cell, and the push each pulser gives its reach
    const strikes = new Map();
    for (const action of blockActionIds(world)) {
        for (let i = 0; i < world.width * world.height; i++) {
            const at = { x: i % world.width, y: Math.floor(i / world.width) };
            if (!isFloor(world, at.x, at.y)) continue;
            for (const facing of Object.keys(DIRS)) {
                const stance = { player_pos: at, facing };
                const cells = footprintCells(world, stance, action);
                for (const c of cells) listAt(strikes, keyOf(c.x, c.y)).push({ action, stance, cells, d: strikeDelta(world, stance, action, c) });
            }
        }
    }
    const pulses = new Map((world.pulsers ?? []).flatMap((p) => p.reach.map((key) => [key, awayDelta(p, xyOf(key))])));

    // where each block can stand, and as which kind
    const stands = new Map();
    const queue = [];
    const stand = (block, key, kind) => {
        if (key === null) return;
        const here = listAt(stands, key);
        if (here.some((s) => s.block === block && s.kind === kind)) return;
        const s = { block, key, kind, entry: world.blockLib[kind] };
        here.push(s);
        queue.push(s);
    };
    for (const [key, kind] of world.blocks) stand(key, key, kind);
    for (const { block, key, kind, entry } of queue) {
        if (sinks(key)) continue;
        if (entry.wake) stand(block, key, entry.wake.becomes);
        const { x, y } = xyOf(key);
        if (entry.walk) for (const d of Object.values(DIRS)) if (isFloor(world, x - d.dx, y - d.dy)) stand(block, next(key, d), kind);
        for (const s of strikes.get(key) ?? []) if (entry.struckBy.includes(s.action)) stand(block, next(key, s.d), kind);
        if (entry.pulsed) stand(block, next(key, pulses.get(key)), kind);
    }

    /** Does the use do anything besides moving `block`? (Breaks an obstacle in its footprint or from its stance, or moves or wakes another block.) */
    const useful = (block, { action, stance, cells }) => stanceStrikes(world, stance, action).length > 0 || cells.some((c) => {
        const o = world.obstacleLib?.[getObstacle(world, c.x, c.y)];
        if (o && o.struck_from?.[action] === undefined && (o.struck_by ?? []).includes(action)) return true;
        return (stands.get(keyOf(c.x, c.y)) ?? []).some((s) => s.block !== block
            && (s.entry.struckBy.includes(action) || !!s.entry.wake?.struckBy.includes(action)));
    });
    /**
     * ⛓ THE LONE BLOCK: knocked into the door cell it stays there and is only IN THE WAY, of a cell the player could not enter
     * without the item. Holds while ALL of these do, each checked below or pinned as a fact of the engine:
     *   - it is the only block, and there is no pulser;
     *   - no cell it could stand on has a button. ⛓ Fact: a block changes a signal only by standing on a button;
     *   - no arrow trap: a strike that pushes is refused when it leaves the player in an armed lane, one that pushes nothing is
     *     not (`step`), so the push alone can take the strike away;
     *   - no useful strike could move it on from the door cell;
     *   - the door opens to items only: one that also opens to a strike, or to a name made here, is a way without the item.
     * ⛓ Fact: a block that sinks is removed and fills nothing. If a later change lets a block fill water, or do anything else
     * but stand on a button and be in the way, this exception must go.
     */
    const aloneInRoom = world.blocks.size === 1 && !world.pulsers?.length && !world.traps?.length
        && !queue.some((s) => world.buttons?.has(s.key));
    const endsInTheDoor = (block, to, door) => aloneInRoom && !door.struck_by?.length && !clearanceNames(door).some(madeHere)
        && !(stands.get(to) ?? []).some((s) => (strikes.get(to) ?? []).some((u) => s.entry.struckBy.includes(u.action)
            && next(to, u.d) !== null && useful(block, u)));

    const out = [];
    for (const { block, key, entry } of queue) {
        const ask = (d, how) => {
            const to = next(key, d);
            if (to === null || sinks(to) || sinks(key)) return;
            const { x, y } = xyOf(to);
            const id = getObstacle(world, x, y);
            const items = id ? itemsOpening(id) : new Set();
            if (items.size > 0 && !endsInTheDoor(block, to, world.obstacleLib[id])) out.push({ block, from: key, to, how, items: [...items].sort() });
        };
        for (const s of strikes.get(key) ?? []) if (entry.struckBy.includes(s.action) && useful(block, s)) ask(s.d, 'strike');
        if (entry.pulsed) ask(pulses.get(key), 'pulse');
    }
    return out;
}

/** The starting cells ("x,y") of the blocks that could be knocked through an opened door: the `knocked` condition of `block_kind`. */
export const knockedBlocks = (world, opts) => [...new Set(forcedPushesOf(world, opts).map((p) => p.block))];

/** The items that open those doors: what the hand-rule check must try. */
export const knockingItems = (world, opts) => [...new Set(forcedPushesOf(world, opts).flatMap((p) => p.items))].sort();
