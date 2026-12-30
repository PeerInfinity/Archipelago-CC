/**
 * ⛓ DISCOVERY, CARRY ON in the real maze (⚖ the maintainer 2026-12-30, d88f2199): what Discovery's own walks (`target.discovery`) do
 * differently in the committed Seedling playthrough maze. They walk to the step that opens an obstacle whose own cell is out of reach,
 * and take the direct way into the next part of a level where it is at most 4 steps longer; and the bot goes through a level in one walk
 * where all parts of it are found. Every other walk stays as it is. The bot's rules: `playbackBot/carryOn.test.js`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { TARGET_SOURCES } from '../playbackBot/playbackBotUI.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { allItems, botInMaze, itemOf, regionOf, staticDataOf } from './botInMaze.testkit.js';
import { DIRECT_WALK_STATES, planToStep } from './mazeAutopather.js';
import { obstacleEventsOpened } from './mazeObstacleEvents.js';
import { createState, createWorld, setObstacle, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { doorInto, regions, rules } from './playthroughMaze.testkit.js';

const rigs = [];
afterEach(() => { for (const R of rigs.splice(0)) R.close(); closeRigs(); vi.restoreAllMocks(); });
/** `by`: the part of the same level the player comes from; else through the door from another level. */
const rig = async (view, region, { held = allItems(), by = null, ...more } = {}) => {
    const door = by ? { sourceRegion: by, targetRegion: region, exitName: lineTo(by, region).name } : doorInto(region);
    const R = await botInMaze({ view, start: door.sourceRegion, held, goals: [], world: structuredClone(rules), ...more });
    rigs.push(R);
    await R.come(door);
    expect(R.gs.getCurrentRegion()).toBe(region);
    return R;
};
/** What the panel plans for `target`, from where the player stands: `{taken, inputs, parts}`; the walk does not begin. */
function planOf(R, target) {
    const v = R.p._visualizer, from = v._state, region = v._regionId, taken = R.controller.walkTo(target), inputs = [...(v._plan ?? [])], parts = [region];
    let s = from;
    for (const input of inputs) {
        s = step(R.p.world, s, input, v._inventory, v._clearanceOpts ?? undefined);
        const part = sharedWorldOwnerAt(R.p.world, s.player_pos.x, s.player_pos.y);
        if (part && part !== parts.at(-1)) parts.push(part);
    }
    v.endWalk();
    R.p._botLeg = R.p._botWalkTarget = null;
    return { taken, inputs, parts, end: s.player_pos };
}
/** Everything but what the event `name` gives, and `items`. */
const without = (name, items) => { const held = allItems(); for (const n of [itemOf(name), ...items]) { if (!(n in held)) throw new Error(`no item ${n}`); delete held[n]; } return held; };

/** Places of an event whose obstacle can't be walked onto from the door, though a step beside it opens it; the third is a credit, with no cell of its own.
 *  Then what the player has not: with a Ghost Sword they would cross Level 101's pit, and Level 12's other lock on the same cell needs a Wand.
 *  Last, the part they come from: Level 12's door from another level is that very cell. */
const AIMS = [['level_101__r4c2', 'L101 flag 0: lightpole@144,64 cleared', ['Ghost Sword Fusion']],
    ['level_12__r42c28', 'L12 flag 12: bosslock@32,864 cleared', ['L12 flag 7: magicallock@32,864 cleared', 'Wand', 'Fire Wand Fusion'], 'level_12__r0c19'],
    ['level_101__r4c9', 'L101 flag 0: lightpole@144,64 cleared (from level_101__r4c9)', []]];
/** From a part of Level 3 the walk to the next one goes through the third, and one as long does not. */
const STRAIGHT = ['level_3__r8c6', 'level_3__r4c0', 'level_3__r0c4'];
/** Here the way without the third part is 32 steps, and 20 through it: too much longer. */
const FAR = ['level_74__r8c18', 'level_74__r8c1'];
/** Two parts of Level 0 side by side: the walk from one to the other enters no third one. */
const NEXT_DOOR = ['level_0__r2c13', 'level_0__r7c6'];
const lineTo = (from, to) => ({ kind: 'exit', name: regions[from].exits.find((e) => e.connected_region === to).name });

describe.each(['js', 'nes'])('%s view', (view) => {
    it.each(AIMS)('from %s to "%s": to the step that opens it, and it opens', async (region, name, no, by = null) => {
        const R = await rig(view, region, { held: without(name, no), by }), event = regions[region].locations.find((l) => l.name === name).credit_of ?? name;
        const plain = planOf(R, { kind: 'location', name }), aimed = planOf(R, { kind: 'location', name, discovery: true });
        expect([plain.inputs, aimed.taken, aimed.inputs.length > 0]).toEqual([[], true, true]);
        R.controller.walkTo({ kind: 'location', name, discovery: true });
        R.controller.play(20);
        await R.until(() => R.has(event), 60000);
        expect([R.has(event), R.errors]).toEqual([true, []]);
    }, 60000);
    it('the direct way into the next part of a level', async () => {
        const [from, to, third] = STRAIGHT, R = await rig(view, from), line = lineTo(from, to);
        const plain = planOf(R, line), direct = planOf(R, { ...line, discovery: true });
        expect(plain.parts).toEqual(expect.arrayContaining([from, third]));
        expect(direct.parts).toEqual([from, to]);
        expect(direct.inputs.length).toBeLessThanOrEqual(plain.inputs.length + 4);
        R.controller.walkTo({ ...line, discovery: true });
        R.controller.play(20);
        await R.until(() => R.gs.getCurrentRegion() !== from, 60000);
        // the first move: the clock runs on, and the room then plays by itself
        expect([R.way().find((l) => l.startsWith('MOVE')), R.errors]).toEqual([`MOVE ${from}>${to}`, []]);
    }, 60000);
    it.each([true, false])('Level 67\'s chest from the entrance by the Bot\'s Discovery, in one walk through both parts only if both are found: %s', async (both) => {
        const CHEST = 'Level 067 - Boss Key 4', IN = 'level_67__r6c11';
        const found = (r) => r === IN || (both && r === regionOf(CHEST)), staticData = staticDataOf(rules);
        let R = null;
        const discovery = { isActive: () => true, contentSettings: () => ({}), ruleHolds: (rule) => !rule || evaluateRule(rule, createSnapshotInterface(R.snap, staticData)) === true,
            state: () => ({ isRegionDiscovered: found, isExitDiscovered: found, isLocationDiscovered: (n) => found(regionOf(n)) }) };
        R = await rig(view, IN, { discovery });
        R.bot.setTargetSource(TARGET_SOURCES.discovery);
        void R.bot.play(20);
        await R.until(() => R.has(CHEST) || R.gs.getCurrentRegion() !== IN, 60000);
        if (both) await R.until(() => R.has(CHEST), 60000);
        expect([both, R.sent[0], R.has(CHEST), R.errors]).toEqual([both, expect.stringMatching(both ? /^location / : /^exit /), both, []]);
    }, 60000);
});

it('without the mark no walk asks for either; a stair is walked to as ever, with it or without', async () => {
    const R = await rig('js', STRAIGHT[0]), v = R.p._visualizer, asked = [vi.spyOn(v, 'wayToOpen'), vi.spyOn(v, 'directInto')];
    const all = regions[STRAIGHT[0]].exits.map((e) => ({ kind: 'exit', name: e.name })), stairs = all.filter(({ name }) => !R.p._inThisWorld(regions[STRAIGHT[0]].exits.find((e) => e.name === name).connected_region));
    for (const target of all) planOf(R, target);
    planOf(R, { kind: 'location', name: regions[STRAIGHT[1]].locations[0]?.name ?? 'none' });
    expect([stairs.length > 0, asked.map((s) => s.mock.calls.length)]).toEqual([true, [0, 0]]);
    for (const target of stairs) expect(planOf(R, { ...target, discovery: true })).toEqual(planOf(R, target));
    expect(asked.map((s) => s.mock.calls.length)).toEqual([0, 0]);
}, 60000);

it('a stair whose cell lies in another part of the level is walked to as ever: the direct way into that part would end beside it', async () => {
    // made up, as no committed room has one: the stair stands where the walk over the line into the next part ends
    const [from, to, third] = STRAIGHT, R = await rig('js', from), over = planOf(R, lineTo(from, to)), target = { kind: 'exit', name: 'made-up stair' };
    R.p.world.exits.set('made-up', { exit_id: 'made-up', exitName: target.name, ...over.end, targetRegion: doorInto(from).sourceRegion });
    const plain = planOf(R, target);
    expect([plain.end, sharedWorldOwnerAt(R.p.world, plain.end.x, plain.end.y), plain.parts.includes(third)]).toEqual([over.end, to, true]);
    expect(planOf(R, { ...target, discovery: true })).toEqual(plain);
}, 60000);

it('a step that opens an obstacle is found though it ends where the walk began', () => {
    const world = createWorld(3, 2, { obstacleLib: { lock: { clear_set: [['key']], events: [{ name: 'opened' }] } } });
    setObstacle(world, 1, 0, 'lock');
    const start = { ...createState(world), player_pos: { x: 1, y: 0 } }, way = planToStep(world, start, (a, b) => obstacleEventsOpened(world, a, b).includes('opened'), { inventory: new Set(['key']) });
    expect([way?.length, way?.end]).toEqual([2, { x: 1, y: 0 }]); // off the open lock and back onto it
});

it('a direct way that is more than 4 steps longer is not taken', async () => {
    const [from, to] = FAR, R = await rig('js', from), line = lineTo(from, to), plain = planOf(R, line);
    expect(plain.parts.filter((part) => ![from, to].includes(part))).not.toEqual([]);
    expect(planOf(R, { ...line, discovery: true })).toEqual(plain);
}, 60000);

it('where the walk stays as it is, its way and its cell are looked for once: a second search would double the pause in a large level', async () => {
    const [from, to] = FAR, R = await rig('js', from), v = R.p._visualizer, looks = vi.spyOn(v, '_findWay'), cells = vi.spyOn(R.p, '_resolveWalkToTile');
    planOf(R, { ...lineTo(from, to), discovery: true });
    expect([looks.mock.calls.length, cells.mock.calls.length]).toEqual([1, 1]);
    const [here, next] = NEXT_DOOR, N = await rig('js', here), once = vi.spyOn(N.p._visualizer, '_findWay'), near = planOf(N, { ...lineTo(here, next), discovery: true });
    expect([near.parts, once.mock.calls.length]).toEqual([NEXT_DOOR, 1]); // no third part on the way
    const [region, event, no] = AIMS[1], Q = await rig('js', region, { held: without(event, [...no, 'Yellow Key']), by: AIMS[1][3] }), again = vi.spyOn(Q.p._visualizer, '_findWay');
    planOf(Q, { kind: 'location', name: event, discovery: true });
    expect(again).toHaveBeenCalledTimes(1); // no way, and no step that opens it
}, 60000);

it('a way that takes more states than the direct way may look at is walked as without the mark (Level 16)', async () => {
    const R = await rig('js', 'level_16__r1c9', { by: 'level_16__r1c1', held: { 'Progressive Sword': 1 } }), line = lineTo('level_16__r1c9', 'level_16__r4c21'), plain = planOf(R, line);
    const { inputs, capped } = R.p._visualizer._findWay(plain.end, R.p._visualizer._stateWalkPlanner(DIRECT_WALK_STATES)) ?? { inputs: null };
    expect([plain.inputs.length > 0, inputs === null || capped === true]).toEqual([true, true]);
    expect(planOf(R, { ...line, discovery: true })).toEqual(plain);
}, 120000);

it('the walk under way keeps its plan when it is asked for again, also to a place without a cell of its own', async () => {
    const [region, name, no] = AIMS[2], R = await rig('js', region, { held: without(name, no) }), target = { kind: 'location', name, discovery: true };
    R.controller.walkTo(target);
    R.controller.play(20);
    await R.run(120);
    const plan = R.p._visualizer._plan, look = vi.spyOn(R.p._visualizer, 'wayToOpen');
    expect([R.controller.walkTo(target), R.p._visualizer._plan === plan, look.mock.calls.length]).toEqual([true, true, 0]);
}, 60000);
