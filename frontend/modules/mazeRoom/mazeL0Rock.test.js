/**
 * L0's doorway to L12 in `seedling_playthrough_maze` (slice rules-l0-rock-west; ⚖ the maintainer 2026-12-22, the east rock one
 * tile left): a player from L12 lands beside the rock on ordinary floor, steps onto the door and is back, and the rock asks for
 * the same items from both sides as the rule does. Played on the app's own landing (`tileArrival.fixture.js`) and engine.
 */
import { describe, expect, it } from 'vitest';

import { createState, getExitAt, getObstacle, isFloor, mazeVisitedKey, step, worldInputs } from './mazeRoomEngine.js';
import { CROSSINGS, RULES, WAREHOUSE, landOf } from './tileArrival.fixture.js';
import { PATCH_L0_ROCK_WEST } from '../seedlingDemo/seedlingSetPatches.js';

const cell = ({ x, y }) => ({ x: x / 16, y: y / 16 });
const ROCK = cell(PATCH_L0_ROCK_WEST.to);
const IN = CROSSINGS.find((c) => c.source === 'level_12__r0c19' && c.target.startsWith('level_0__'));
const WORLD = WAREHOUSE.get(IN.target).world;
const LANDING = landOf(IN);
const DOOR = { x: LANDING.x + 1, y: LANDING.y };
const at = (inv, from) => ({ ...createState(WORLD), player_pos: { ...from }, inventory: new Set(inv) });

/** Every cell reached from `from` by the engine's own inputs (moves, turns, strikes), never walking out of an exit. */
function reach(from, inv) {
    const held = new Set(inv);
    const queue = [at(inv, from)];
    const seen = new Set(queue.map(mazeVisitedKey));
    const cells = new Set([`${from.x},${from.y}`]);
    while (queue.length) {
        const s = queue.shift();
        if (getExitAt(WORLD, s.player_pos.x, s.player_pos.y)) continue;
        for (const input of worldInputs(WORLD)) {
            const n = step(WORLD, s, input, held);
            if (n === null || seen.has(mazeVisitedKey(n))) continue;
            seen.add(mazeVisitedKey(n));
            cells.add(`${n.player_pos.x},${n.player_pos.y}`);
            queue.push(n);
        }
    }
    return cells;
}
const has = (cells, { x, y }) => cells.has(`${x},${y}`);
const WEST = { x: ROCK.x - 1, y: ROCK.y };
const itemsOf = (rule) => (rule.children ?? [rule]).map((c) => c.args.item_name).sort();

describe('L0\'s doorway to L12 in the maze', () => {
    it('the landing is open floor beside the rock, and the door back is the next cell', () => {
        expect(LANDING).toMatchObject({ x: ROCK.x + 1, y: ROCK.y });
        expect([isFloor(WORLD, LANDING.x, LANDING.y), getObstacle(WORLD, LANDING.x, LANDING.y) ?? null]).toEqual([true, null]);
        expect(getObstacle(WORLD, ROCK.x, ROCK.y)).toMatch(/^rock_/);
        expect(getExitAt(WORLD, DOOR.x, DOOR.y).targetRegion).toBe(IN.source);
    });

    it('a bare player steps right onto the door; the rock holds from both sides', () => {
        expect(step(WORLD, at([], LANDING), 'E', new Set()).player_pos).toEqual(DOOR);
        expect(reach(LANDING, [])).toEqual(new Set([`${LANDING.x},${LANDING.y}`, `${DOOR.x},${DOOR.y}`]));
        expect(has(reach(WEST, []), LANDING)).toBe(false);
    });

    it('the rule\'s items, and each of them alone, open it from both sides', () => {
        const regions = RULES.regions['1'];
        const rule = (from, to) => regions[from].exits.find((e) => e.connected_region === to).access_rule;
        const items = itemsOf(rule(IN.target, 'level_0__r7c6'));
        expect(itemsOf(rule('level_0__r7c6', IN.target))).toEqual(items);
        expect(items.length).toBeGreaterThan(1);
        for (const item of items) {
            expect(has(reach(LANDING, [item]), WEST), `${item} from the door`).toBe(true);
            expect(has(reach(WEST, [item]), DOOR), `${item} from the room`).toBe(true);
        }
        expect(rule(IN.source, IN.target)).toEqual({ rule: 'True_' });
    });
});
