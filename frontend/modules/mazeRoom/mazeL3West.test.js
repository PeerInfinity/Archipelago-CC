/**
 * L3's west exit in `seedling_playthrough_maze` (slice rules-l3-west-shift; ⚖ the maintainer 2026-12-23 "Yes, let's build the
 * shift."): a player from L111 lands ON the exit, steps off it to the one other floor tile and back on to leave, with no item;
 * the ghost rock and the water beside it ask the same items from both sides as the rule does. Played on the app's own landing
 * (`tileArrival.fixture.js`) and engine.
 */
import { describe, expect, it } from 'vitest';

import { createState, getExitAt, getObstacle, isFloor, mazeVisitedKey, step, worldInputs } from './mazeRoomEngine.js';
import { CROSSINGS, RULES, WAREHOUSE, landOf } from './tileArrival.fixture.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { PATCH_L3_GHOSTROCK_EAST } from '../seedlingDemo/seedlingSetPatches.js';

const ROCK = { x: PATCH_L3_GHOSTROCK_EAST.to.x / 16, y: PATCH_L3_GHOSTROCK_EAST.to.y / 16 };
const IN = CROSSINGS.find((c) => c.source === 'level_111' && c.target.startsWith('level_3__'));
const POCKET = IN.target;
const INSIDE = 'level_3__r0c4';
const WORLD = WAREHOUSE.get(POCKET).world;
const LANDING = landOf(IN);
const BELOW = { x: LANDING.x, y: LANDING.y + 1 };
/** The dry lane beside the water: one water tile east of the rock. */
const LANE = { x: ROCK.x + 2, y: ROCK.y };
/** The water is a rule gate (Has Progressive Swim): the engine asks the caller for its answer. */
const gates = (held) => ({ evaluateRule: (rule) => evaluateRuleAgainstInventory(rule, held) });
const at = (inv, from) => ({ ...createState(WORLD), player_pos: { ...from }, inventory: new Set(inv) });

/** Every cell reached from `from` by the engine's own inputs (moves, turns, strikes), never walking on from an exit it stepped onto. */
function reach(from, inv) {
    const held = new Set(inv);
    const queue = [at(inv, from)];
    const seen = new Set(queue.map(mazeVisitedKey));
    const cells = new Set([`${from.x},${from.y}`]);
    while (queue.length) {
        const s = queue.shift();
        for (const input of worldInputs(WORLD)) {
            const n = step(WORLD, s, input, held, gates(held));
            if (n === null || seen.has(mazeVisitedKey(n))) continue;
            seen.add(mazeVisitedKey(n));
            cells.add(`${n.player_pos.x},${n.player_pos.y}`);
            const moved = n.player_pos.x !== s.player_pos.x || n.player_pos.y !== s.player_pos.y;
            if (!moved || !getExitAt(WORLD, n.player_pos.x, n.player_pos.y)) queue.push(n);
        }
    }
    return cells;
}
const has = (cells, { x, y }) => cells.has(`${x},${y}`);
const ruleOf = (from, to) => RULES.regions['1'][from].exits.find((e) => e.connected_region === to).access_rule;
const flat = (r) => (r.rule === 'And' ? r.children.flatMap(flat) : [r.args.item_name]).sort();

describe('L3\'s west exit in the maze', () => {
    it('the landing is the exit itself, on open floor; the rock stands beside it', () => {
        expect([isFloor(WORLD, LANDING.x, LANDING.y), getObstacle(WORLD, LANDING.x, LANDING.y) ?? null]).toEqual([true, null]);
        expect(getExitAt(WORLD, LANDING.x, LANDING.y).targetRegion).toBe(IN.source);
        expect(LANDING).toMatchObject({ x: ROCK.x - 1, y: ROCK.y });
        expect(getObstacle(WORLD, ROCK.x, ROCK.y)).toMatch(/rock/);
    });

    it('a bare player steps down off the exit and nowhere else, and back up onto it', () => {
        const off = ['N', 'E', 'S', 'W'].filter((d) => {
            const n = step(WORLD, at([], LANDING), d, new Set(), gates(new Set()));
            return n && (n.player_pos.x !== LANDING.x || n.player_pos.y !== LANDING.y);
        });
        expect(off).toEqual(['S']);
        const below = step(WORLD, at([], LANDING), 'S', new Set());
        expect(below.player_pos).toEqual(BELOW);
        expect(step(WORLD, below, 'N', new Set()).player_pos).toEqual({ x: LANDING.x, y: LANDING.y });
        expect(reach(LANDING, [])).toEqual(new Set([`${LANDING.x},${LANDING.y}`, `${BELOW.x},${BELOW.y}`]));
        expect([ruleOf(IN.source, POCKET), ruleOf(POCKET, IN.source)]).toEqual([{ rule: 'True_' }, { rule: 'True_' }]);
    });

    it('the rule\'s items, all of them and no fewer, take the player through from both sides', () => {
        const items = flat(ruleOf(POCKET, INSIDE));
        expect(flat(ruleOf(INSIDE, POCKET))).toEqual(items);
        expect(items.length).toBeGreaterThan(1);
        expect(has(reach(LANDING, items), LANE)).toBe(true);
        expect(has(reach(LANE, items), LANDING)).toBe(true);
        for (const missing of items) {
            const rest = items.filter((i) => i !== missing);
            expect(has(reach(LANDING, rest), LANE), `in without ${missing}`).toBe(false);
            expect(has(reach(LANE, rest), LANDING), `out without ${missing}`).toBe(false);
        }
    });
});
