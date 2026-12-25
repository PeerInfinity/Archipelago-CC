/**
 * One use of every tool of the maze lab, for tests: `LAB_TOOL_USES[<tool>](payload, x, y, item)` gives the edit ops of that
 * tool pressed on (x, y), or null where the tool has no use for the cell.
 */
import { applyEditOp } from './mazeRoomEditor.js';
import { laneFrom } from './mazeMechanisms.js';

const SIDES = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
const HELD = ['items', 'obstacles', 'blocks', 'buttons'];
const keyOf = (x, y) => `${x},${y}`;
const isWall = (w, x, y) => w.tiles[y * w.width + x] !== 0;
const inside = (w, x, y) => x >= 0 && y >= 0 && x < w.width && y < w.height;
const free = (w, x, y) => inside(w, x, y) && !isWall(w, x, y) && !HELD.some((k) => w[k]?.has(keyOf(x, y)))
    && ![...w.exits.values(), w.entrance].some((e) => e.x === x && e.y === y);
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const onFree = (f) => (w, x, y, item) => (free(w, x, y) ? f(w, x, y, item) : null);
/** The side of (x, y) on which there is floor. */
const floorSide = (w, x, y) => Object.keys(SIDES).find((d) => {
    const [u, v] = [x + SIDES[d][0], y + SIDES[d][1]];
    return inside(w, u, v) && !isWall(w, u, v);
});
/** A button for the signal the tool waits for, on the first free tile. */
function buttonFor(w, x, y) {
    for (let v = 0; v < w.height; v++) {
        for (let u = 0; u < w.width; u++) {
            if ((u !== x || v !== y) && free(w, u, v)) return { op: 'setMechButton', x: u, y: v, latch: false, signal: 'sig_look' };
        }
    }
    return null;
}
const withButton = (f) => (w, x, y, item) => {
    const button = buttonFor(w, x, y);
    const op = button && f(w, x, y, item);
    return op ? [button, op] : null;
};
const struck = (feature) => onFree((_w, x, y, item) => [{ op: 'setStruck', x, y, feature, action: 'strike_1', item, key: null }]);

export const LAB_TOOL_USES = Object.freeze({
    floor: (w, x, y) => (isWall(w, x, y) ? [{ op: 'setTile', x, y, tile: 'floor' }] : null),
    wall: onFree((_w, x, y) => [{ op: 'setTile', x, y, tile: 'wall' }]),
    entrance: onFree((_w, x, y) => [{ op: 'setEntrance', x, y }]),
    item: onFree((_w, x, y, item) => [{ op: 'setItem', x, y, id: item }]),
    obstacle: onFree((_w, x, y) => [{ op: 'setObstacle', x, y, id: 'door_blue' }]),
    pushBlock: onFree((_w, x, y) => [{ op: 'setBlock', x, y }]),
    flag: onFree((_w, x, y) => [{ op: 'setFlag', x, y }]),
    erase: (w, x, y) => (HELD.some((k) => w[k]?.has(keyOf(x, y))) ? [{ op: 'clearEntity', x, y, thingsFirst: true }] : null),
    exit: onFree((_w, x, y) => [{ op: 'setExit', x, y }]),
    gate: onFree((_w, x, y) => [{ op: 'setEntryGate', x, y, dir: 'N', gate: (x + y) % 2 ? 'door_blue' : null }]),
    rock: struck('rock'),
    pole: struck('pole'),
    rope: struck('rope'),
    stance: onFree((w, x, y, item) => (free(w, x + 1, y) ? [
        { op: 'setStruck', x, y, feature: 'pole', action: 'strike_1', item, key: null },
        { op: 'setStance', x: x + 1, y, dir: 'W', of: keyOf(x, y), action: 'strike_1' }] : null)),
    block: onFree((_w, x, y, item) => [{ op: 'setBlockKind', x, y, action: 'strike_1', item, key: null }]),
    mechButton: onFree((_w, x, y) => [{ op: 'setMechButton', x, y, latch: (x + y) % 2 === 1 }]),
    mechDoor: withButton((w, x, y) => (free(w, x, y) ? { op: 'setSignalDoor', x, y, signal: 'sig_look' } : null)),
    mechLock: onFree((w, x, y, item) => (floorSide(w, x, y) ? [{ op: 'setSidedLock', x, y, side: floorSide(w, x, y), item }] : null)),
    mechTrap: withButton((w, x, y) => {
        const lane = Object.keys(SIDES).map((d) => laneFrom(w, x, y, d)).find((l) => l.length);
        return lane ? { op: 'setArrowTrap', x, y, signal: 'sig_look', fires: 'while_active', lane } : null;
    }),
    mechPulser: withButton((w, x, y) => {
        const side = isWall(w, x, y) ? floorSide(w, x, y) : null;
        return side ? { op: 'setPulser', x, y, signal: 'sig_look', reach: [keyOf(x + SIDES[side][0], y + SIDES[side][1])] } : null;
    }),
    hazardSink: onFree((_w, x, y) => [{ op: 'toggleSink', x, y }]),
    hazardPull: onFree((_w, x, y, item) => [{ op: 'setPull', x, y, item }]),
    movingHazard: onFree((_w, x, y) => [{ op: 'setMovingHazard', x, y, shape: 'linear', length: 2, dir: 'E' }]),
    ruleLock: onFree((_w, x, y, item) => [{ op: 'setRuleLock', x, y, rule: x % 2 ? has(item) : { rule: 'False_' } }]),
});

/** Presses `tool` in `world`, in place, on the first cell from (x, y) on where it takes. False when it takes nowhere. */
export function pressTool(world, tool, { x = 0, y = 0, item }) {
    const cells = world.width * world.height;
    for (let n = 0, at = y * world.width + x; n < cells; n++, at = (at + 1) % cells) {
        const ops = LAB_TOOL_USES[tool](world, at % world.width, Math.floor(at / world.width), item);
        if (ops && ops.map((op) => applyEditOp(world, op).ok).every(Boolean)) return true;
    }
    return false;
}
