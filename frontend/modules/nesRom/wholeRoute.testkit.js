/**
 * Test helper (not a test; nes-maze-rom S23): a way to the goal through a whole packed world, found when the test runs, so it
 * follows whatever the preset holds. The player always takes the shortest way to a check not made yet, in the packed model
 * with no host (packedStepper.js: a check gives its own item at once), until the goal item is held.
 */
import { NO_FACING } from './dataFormat.js';
import { arrive, createEngine, engineArrive, engineInput, IN_TURN, IN_USE, IN_WAIT, stepPacked } from './packedStepper.js';

const covers = (a, b) => a.every((v, i) => (v & ~b[i]) === 0);
const checkDone = (e, l) => (e.locChecked[(l - 1) >> 3] >> ((l - 1) & 7)) & 1;

/** The inputs from here to the nearest step that makes a new check, or null. A state is dropped when one with less broken and latched was there. */
function toNextCheck(t, e, cap) {
    const seen = new Map();
    const isNew = (s) => {
        const k = `${s.room},${s.x},${s.y}|${t.rooms[s.room - 1].blocks.length ? s.blocks.join() : ''}|${s.armed || ''}`, list = seen.get(k);
        if (!list) { seen.set(k, [s]); return true; }
        if (list.some((o) => covers(s.broken, o.broken) && covers(s.latched, o.latched))) return false;
        list.push(s);
        return true;
    };
    const start = { room: e.room, x: e.x, y: e.y, turn: 0, facing: e.facing, broken: Uint8Array.from(e.broken), blocks: Uint16Array.from(e.blocks), latched: Uint8Array.from(e.latched), armed: e.armed ?? 0 };
    isNew(start);
    let steps = 0;
    for (let ring = [[start, null, []]]; ring.length && steps < cap;) {
        const next = [];
        for (const from of ring) {
            const s = from[0], room = t.rooms[s.room - 1];
            const take = (inputs) => {
                let r = s;
                for (const i of inputs) { r = stepPacked(t, r, i, e.counts); if (!r) return null; }
                steps += 1;
                let to = { ...r, room: r.cross || s.room };
                if ((r.loc && !checkDone(e, r.loc)) || r.opens.some((o) => !checkDone(e, o))) return [to, from, inputs];
                if (r.exit) {
                    if (!r.exitEntrance) return null;
                    to = { ...arrive(t, r.exitEntrance, 0, e.counts), armed: 0 };
                }
                if (isNew(to)) next.push([to, from, inputs]);
                return null;
            };
            const tries = [[0], [1], [2], [3]];
            if (room.pulls.length) tries.push([IN_WAIT]);
            if (s.facing !== NO_FACING) {
                for (let f = 0; f < 4; f++) {
                    room.actions.forEach((_, k) => { // a use only where it breaks or moves something
                        const r = stepPacked(t, { ...s, facing: f }, IN_USE + k, e.counts);
                        if (r && (r.broken.join() !== s.broken.join() || r.blocks.join() !== s.blocks.join())) tries.push(s.facing === f ? [IN_USE + k] : [IN_TURN + f, IN_USE + k]);
                    });
                }
            }
            for (const inputs of tries) {
                const hit = take(inputs);
                if (!hit) continue;
                const path = [];
                for (let n = hit; n[1]; n = n[1]) path.unshift(...n[2]);
                return path;
            }
        }
        ring = next;
    }
    return null;
}

/** @returns {{ inputs: number[], goal: boolean }} the inputs from the start to the goal (`goal` false: as far as it came) */
export function routeToGoal(t, { cap = 400_000 } = {}) {
    const e = createEngine(t, true), inputs = [];
    engineArrive(t, e, t.startEntrance);
    while (!e.goal) {
        const path = toNextCheck(t, e, cap);
        if (!path) break;
        for (const i of path) { if (!engineInput(t, e, i)) throw new Error(`routeToGoal: input ${i} refused in room ${e.room}`); inputs.push(i); }
    }
    return { inputs, goal: e.goal === 1 };
}
