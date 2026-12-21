/**
 * In-app: in loop mode, a hand-played crossing between two regions of one maze level that the app refuses changes
 * nothing in the Maze panel's JS view (⚖ the maintainer 2026-12-16: "not the player's place, the block, or the way they
 * face"). The real panel, the real loop-mode gate, the real procgenPlayer.
 *
 *   maze-cross-gate-refused-changes-nothing — on a small shared world made in memory (`mazeRoom/crossGateWorld.testkit.js`):
 *     loop mode on with nothing parked, the step that would push a block, open a chest, press a latch, pick up an item or
 *     take an exit on the far side is refused, and the player, their facing, the block, the AP state and the mana are as
 *     before; a bot-style walk over the same boundary stops at it. Parked on A's Manual block, and with loop mode off,
 *     the same press crosses and does all of it. One step that crosses and lands on an exit is told as two moves, in order.
 *   maze-cross-gate-loops-replay — a visit that crosses A -> B is recorded in loop mode (B's recording holds A's moves and
 *     the crossing), then B's block plays it back while A is walked by hand: as a Playback block, with Instant, and as a
 *     custom-queue entry. Where the recorded moves can be made from B's side too, the block finishes: the replay is the
 *     queue's own, not hand play, so its crossings are not stopped at the gate.
 *   maze-exit-gate-refused-changes-nothing — an exit with a chest and an item on its cell: refused in loop mode, the press changes
 *     nothing; parked on its region it is taken. One step that crosses and lands on the exit: the crossing counts, the player
 *     stays one step before the exit, and once the queue is parked there the next press takes it.
 *   maze-exit-gate-recording — such a visit recorded and played back (Playback, Instant): the block finishes.
 *   maze-reset-player-level-entrance — Reset Player, the real button (⚖ the maintainer 2026-12-20): came into the level by the
 *     door from Out, walked into A, reset: on the door in B, panel and app, one region move, path as after walking back, the
 *     pushed block back; the crossing after it works, by key and by the walker. In loop mode, parked on A's Manual block, it
 *     goes to A's entrance and the block stays parked and finishes. After a loop reset the old door is forgotten. The playback
 *     bar's ↺ Reset goes to the same places, and empties the walker's log.
 *
 * The rows load their own world and put loop mode, the speed, the mana flag, the view setting and the recordings back.
 */
import { registerTest } from '../testRegistry.js';
import { hashRulesData } from '../../shared/rulesHash.js';
import { clearForRegion, getSavedQueues } from '../../loops/savedQueueStore.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import loops from '../../loops/loopStateSingleton.js';
import { resolveQueueBlocks } from '../../loops/blockIdentity.js';
import { CHEST_EVENT, ITEM_LOCATION, LANE, LATCH_EVENT, crossGateRules } from '../../mazeRoom/crossGateWorld.testkit.js';

const AP_NAMES = [CHEST_EVENT, LATCH_EVENT, ITEM_LOCATION];

async function refusedChangesNothing(tc) {
    const gs = getGameStateSingleton();
    const checked = () => {
        const c = new Set(tc.stateManager.getLatestStateSnapshot?.()?.checkedLocations ?? []);
        return AP_NAMES.filter((n) => c.has(n));
    };
    const press = (key) => getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    /** Everything a step could change, as the player and the app have it. */
    const now = () => {
        const p = getPanelInstance();
        const s = p.state;
        return JSON.stringify({
            at: s && `${s.player_pos.x},${s.player_pos.y}`, facing: s?.facing, blocks: s?.blocks, broken: s?.broken, latched: s?.latched,
            turn: s?.turn, panel: p.currentRegionId, app: gs.getCurrentRegion(), mana: gs.getCurrentMana(), checked: checked(),
        });
    };
    /** Load the world fresh, loop mode off; `arrange` (parking the queue re-enters A); walk to (4, y), so the crossing is the next step east. */
    const standAt = async (y, what, arrange = null) => {
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        const rulesLoaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        const old = getPanelInstance()?.world ?? null;
        tc.eventBus.publish('files:jsonLoaded', { jsonData: crossGateRules(), selectedPlayerId: '1', sourceName: 'maze-cross-gate' });
        await rulesLoaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        const up = await tc.pollForCondition(() => {
            const p = getPanelInstance();
            return !!p?.world?.sharedWorld && p.world !== old && p.currentRegionId === 'A' && gs.getCurrentRegion() === 'A'
                && p.externalInventory !== null && checked().length === 0;
        }, `${what}: the panel stands in A, nothing checked`, 20000, 50);
        if (!up) { tc.reportCondition(`${what}: the panel stands in A, nothing checked`, false); return false; }
        if (arrange && !await arrange()) return false;
        // down column 4 and, for row 1, back up it, so the last step never faces the crossing
        for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', ...Array(Math.max(1, y - 1)).fill('ArrowDown'), ...(y === 1 ? ['ArrowUp'] : [])]) press(k);
        const { player_pos: at, facing } = getPanelInstance().state;
        const ready = at.x === 4 && at.y === y && facing !== 'E';
        if (!ready) tc.reportCondition(`${what}: the player stands at 4,${y}, not facing the crossing (${at.x},${at.y} ${facing})`, false);
        return ready;
    };

    /** Loop mode on, the queue parked on a Manual block for A. */
    const park = async (what) => {
        gs.noManaDepletionReset = true;
        gs.setLoopModeActive(true);
        gs.refillMana?.();
        gs.updatePath('B', 'A -> B', 'A');
        const visit = [...resolveQueueBlocks(loops.getActionQueue()).visits].reverse().find((v) => v.name === 'A');
        if (!visit) { tc.reportCondition(`${what}: the queue has a block for A`, false); return false; }
        loops.setBlockMode('A', visit.instance, 'manual');
        loops.setGameSpeed(10000);
        loops.startProcessing();
        const parked = await tc.pollForCondition(() => loops.livePlayRegion() === 'A', `${what}: the queue parks on A`, 10000, 50);
        if (!parked) tc.reportCondition(`${what}: the queue parks on A`, false);
        return !!parked;
    };

    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await getPanelInstance()?.syncView?.();

        for (const thing of ['block', 'chest', 'item', 'exit', 'latch']) {
            if (!await standAt(LANE[thing], `refused, ${thing}`)) return tc.getOverallResult();
            gs.setLoopModeActive(true);
            tc.reportCondition(`${thing}: loop mode is on and nothing is parked`, gs.isLoopModeActive && loops.livePlayRegion() === null);
            const before = now();
            press('ArrowRight');
            const refusal = getPanelInstance()._queueRefusal;
            await tc.stateManager.pingWorker('after-refused-press', 5000);
            await new Promise((resolve) => { setTimeout(resolve, 500); }); // room for a late change
            tc.reportCondition(`${thing}: the press is refused by the gate (${refusal})`, /gated/.test(refusal ?? ''));
            tc.assertEqual(`${thing}: the refused crossing changes nothing`, before, now());
        }

        if (!await standAt(LANE.block, 'refused walk')) return tc.getOverallResult();
        gs.setLoopModeActive(true);
        const beforeWalk = now();
        const walker = getPanelInstance()._visualizer;
        walker.setWorld(getPanelInstance().world, 'A', { spawnAt: { x: 4, y: LANE.block } });
        walker.walkToTile({ x: 5, y: LANE.block });
        walker.step();
        tc.reportCondition('a bot-style walk stops at the refused crossing', walker.isStuck() && walker.getState().log.at(-1)?.reason === 'gated');
        const walked = JSON.parse(now()), stood = JSON.parse(beforeWalk);
        tc.assertEqual('and leaves the player, the block and both regions where they were',
            JSON.stringify([stood.at, stood.blocks, stood.panel, stood.app]), JSON.stringify([walked.at, walked.blocks, walked.panel, walked.app]));

        for (const mode of ['loop mode off', 'parked on A']) {
            for (const [thing, name] of [['block', null], ['chest', CHEST_EVENT], ['item', ITEM_LOCATION], ['latch', LATCH_EVENT]]) {
                if (!await standAt(LANE[thing], `${mode}, ${thing}`, mode === 'parked on A' ? () => park(thing) : null)) return tc.getOverallResult();
                press('ArrowRight');
                const s = getPanelInstance().state;
                const here = [`${s.player_pos.x},${s.player_pos.y}`, s.facing, s.blocks.join(' '), getPanelInstance().currentRegionId, gs.getCurrentRegion()];
                tc.assertEqual(`${mode}, ${thing}: the same press crosses, for the panel and for the app`,
                    JSON.stringify([`5,${LANE[thing]}`, 'E', thing === 'block' ? `6,${LANE.block}` : `5,${LANE.block}`, 'B', 'B']), JSON.stringify(here));
                if (name) {
                    const told = await tc.pollForCondition(() => checked().includes(name), `${mode}: "${name}" is checked`, 10000, 50);
                    tc.reportCondition(`${mode}: "${name}" is checked`, !!told);
                }
                loops.stopProcessing?.();
            }
        }

        if (!await standAt(LANE.exit, 'crossing onto an exit')) return tc.getOverallResult();
        press('ArrowRight');
        await tc.pollForCondition(() => getPanelInstance().currentRegionId === 'Out' && gs.getCurrentRegion() === 'Out', 'the player is in Out', 10000, 50);
        const hops = gs.getPath().filter((e) => e.type === 'regionMove').slice(-2).map((e) => e.destinationRegion);
        tc.assertEqual('one step that crosses and takes an exit: the app has both moves, in order', 'B,Out', hops.join(','));
        tc.assertEqual('and both stand in Out', 'Out,Out', [getPanelInstance().currentRegionId, gs.getCurrentRegion()].join(','));
    } finally {
        loops.stopProcessing?.();
        gs.setLoopModeActive(false);
        gs.noManaDepletionReset = saved.noReset;
        loops.setGameSpeed(saved.speed);
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-cross-gate-refused-changes-nothing',
    name: 'Maze: a crossing the loop-mode gate refuses changes nothing',
    description: 'Loop mode on, nothing parked: a step into the next region of the same level is refused, and the player, their facing, the '
        + 'block, the chest, the latch, the item and the mana are as before; parked on a Manual block, or with loop mode off, it crosses.',
    testFunction: refusedChangesNothing,
    category: 'Maze crossing gate',
    enabled: false,
});

const KEY_OF = Object.freeze({ N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft' });

async function withRecordings(tc, scenarios) {
    const gs = getGameStateSingleton();
    const hand = (dirs) => { for (const d of dirs) getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEY_OF[d], bubbles: true })); };
    const where = () => [getPanelInstance()?.currentRegionId ?? null, gs.getCurrentRegion()].join(',');
    const instanceOf = (region) => [...resolveQueueBlocks(loops.getActionQueue()).visits].reverse().find((v) => v.name === region)?.instance;
    const parkedOn = (region, what) => tc.pollForCondition(() => loops.livePlayRegion() === region && where() === `${region},${region}`,
        `${what}: the queue is parked on ${region}`, 10000, 50);

    /** Record A -> B -> Out by hand, then play B's block back as `how`; what came of it, or null (reported). */
    const recordAndReplay = async ({ staggered = false, rules = crossGateRules({ staggered }), how, toB, tail }) => {
        const what = `${staggered ? 'staggered' : 'plain'} border, ${how}`;
        loops.stopProcessing?.();
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        const old = getPanelInstance()?.world ?? null;
        const rulesLoaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'maze-cross-gate-replay' });
        await rulesLoaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        const up = await tc.pollForCondition(() => getPanelInstance()?.world?.sharedWorld && getPanelInstance().world !== old && where() === 'A,A'
            && getPanelInstance().externalInventory !== null, `${what}: the panel stands in A`, 20000, 50);
        if (!up) { tc.reportCondition(`${what}: the panel stands in A`, false); return null; }
        const hash = hashRulesData(loops._cachedRulesData);
        const forget = () => { for (const r of ['A', 'B', 'Out']) clearForRegion(hash, r, 'maze'); };
        forget();
        try {
            gs.noManaDepletionReset = true;
            gs.setLoopModeActive(true);
            gs.refillMana?.();
            gs.updatePath('B', 'A -> B', 'A');
            gs.updatePath('Out', 'B -> Out', 'B');
            loops.setBlockMode('A', instanceOf('A'), 'manual');
            loops.setBlockMode('B', instanceOf('B'), 'record');
            loops.setGameSpeed(10000);
            loops.startProcessing();
            if (!await parkedOn('A', what)) { tc.reportCondition(`${what}: recording, parked on A (${where()})`, false); return null; }
            hand(toB);
            if (!await parkedOn('B', what)) { tc.reportCondition(`${what}: recording, parked on B (${where()})`, false); return null; }
            hand(tail);
            const left = await tc.pollForCondition(() => where() === 'Out,Out' && getSavedQueues(hash, 'B', 'maze').length === 1, `${what}: the visit is recorded`, 10000, 50);
            const [recording] = getSavedQueues(hash, 'B', 'maze');
            const crossings = (recording?.actions ?? []).filter((a) => a.actionType === 'cross').length;
            if (!left || crossings !== 1) { tc.reportCondition(`${what}: B's recording holds the crossing (${where()}; ${crossings})`, false); return null; }

            loops.stopProcessing?.();
            loops.setBlockMode('B', instanceOf('B'), 'playback');
            loops.setBlockInstant('B', instanceOf('B'), how === 'Instant');
            if (how === 'custom queue') {
                const path = gs.getPath().slice();
                gs.addCustomQueueAction('B', { recordedAt: recording.recordedAt }, 'replay');
                const added = gs.path.pop(); // it belongs before the exit that leaves B
                gs.path = [...path.slice(0, -1), added, ...path.slice(-1)];
                gs.emitPathUpdated();
            }
            loops.startProcessing();
            if (!await parkedOn('A', what)) { tc.reportCondition(`${what}: replaying, parked on A (${where()})`, false); return null; }
            hand(toB);
            await tc.pollForCondition(() => where() === 'Out,Out' || /^Replay stopped/.test(getPanelInstance().message ?? ''), `${what}: the replay ends`, 15000, 50);
            return { where: where(), message: getPanelInstance().message, parked: loops._manualActionEntered === true, actions: recording.actions };
        } finally {
            loops.stopProcessing?.();
            getPanelInstance()?._stopReplay?.();
            forget();
        }
    };

    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await getPanelInstance()?.syncView?.();
        await scenarios(recordAndReplay);
    } finally {
        loops.stopProcessing?.();
        gs.setLoopModeActive(false);
        gs.noManaDepletionReset = saved.noReset;
        loops.setGameSpeed(saved.speed);
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

const loopsReplay = (tc) => withRecordings(tc, async (recordAndReplay) => {
    for (const how of ['Playback', 'Instant', 'custom queue']) {
        const end = await recordAndReplay({ staggered: true, how, toB: 'WSE', tail: 'SS' });
        if (!end) return;
        tc.reportCondition(`${how}: the block finishes, panel and app both in Out (${JSON.stringify(end)})`, end.where === 'Out,Out' && !end.parked);
    }
    // ⚠ A KNOWN PROBLEM, not the wanted behaviour: B's recording starts with A's moves, so from B's side they usually run
    // into something and the block stays parked. Pinned only so that a change here is seen.
    const end = await recordAndReplay({ staggered: false, how: 'Playback', toB: 'ESEEE', tail: 'EWSS' });
    if (end) {
        tc.reportCondition(`known problem, as before: an ordinary recording stops at a wall and the block stays parked (${JSON.stringify(end)})`,
            end.where === 'B,B' && end.parked && /^Replay stopped .*wall/.test(end.message ?? ''));
    }
});

registerTest({
    id: 'maze-cross-gate-loops-replay',
    name: 'Maze: a loops replay of a visit with an in-world crossing still finishes its block',
    description: 'Records A -> B -> Out in loop mode and plays B\'s block back (Playback, Instant, custom queue): where the recorded moves can be '
        + 'made, the block finishes; the loop-mode gate does not stop the crossings of the queue\'s own replay.',
    testFunction: loopsReplay,
    category: 'Maze crossing gate',
    enabled: false,
});

/** The exit on the crossing column with a chest and the item on its own cell; `atExit`: A is entered right before it. */
function exitRules({ atExit = false } = {}) {
    const rules = crossGateRules();
    const payload = rules.preset_sidecars['1'].A.playable_payload;
    const exit = { x: 5, y: LANE.exit };
    payload.obstacles.push({ ...exit, id: 'chest' });
    payload.items = payload.items.map((i) => ({ ...i, ...exit }));
    if (atExit) payload.entrance = payload.shared_world.entrances.A = { x: 4, y: LANE.exit };
    return rules;
}

async function exitRefused(tc) {
    const gs = getGameStateSingleton();
    const names = [CHEST_EVENT, ITEM_LOCATION];
    const checked = () => { const c = new Set(tc.stateManager.getLatestStateSnapshot?.()?.checkedLocations ?? []); return names.filter((n) => c.has(n)); };
    const press = (dirs) => { for (const d of dirs) getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEY_OF[d], bubbles: true })); };
    const where = () => [getPanelInstance()?.currentRegionId ?? null, gs.getCurrentRegion()].join(',');
    const player = () => {
        const s = getPanelInstance().state;
        return JSON.stringify({ at: `${s.player_pos.x},${s.player_pos.y}`, facing: s.facing, turn: s.turn, blocks: s.blocks, mana: gs.getCurrentMana(), checked: checked() });
    };
    const settle = async () => { await tc.stateManager.pingWorker('after-press', 5000); await new Promise((r) => { setTimeout(r, 500); }); };
    const load = async (what) => {
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        const old = getPanelInstance()?.world ?? null;
        const rulesLoaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: exitRules(), selectedPlayerId: '1', sourceName: 'maze-exit-gate' });
        await rulesLoaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        const up = await tc.pollForCondition(() => getPanelInstance()?.world?.sharedWorld && getPanelInstance().world !== old && where() === 'A,A'
            && getPanelInstance().externalInventory !== null && checked().length === 0, `${what}: the panel stands in A`, 20000, 50);
        if (!up) tc.reportCondition(`${what}: the panel stands in A, nothing checked`, false);
        return !!up;
    };
    const parkedOn = async (region) => {
        const ok = await tc.pollForCondition(() => loops.livePlayRegion() === region, `the queue parks on ${region}`, 10000, 50);
        if (!ok) tc.reportCondition(`the queue parks on ${region}`, false);
        return !!ok;
    };
    const taken = async (what) => {
        await tc.pollForCondition(() => where() === 'Out,Out' && checked().length === 2, `${what}: in Out, chest and item told`, 10000, 50);
        tc.assertEqual(`${what}: panel and app are in Out, the chest and the item are checked`, `Out,Out ${names}`, `${where()} ${checked()}`);
    };

    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await getPanelInstance()?.syncView?.();

        if (!await load('plain exit')) return tc.getOverallResult();
        press('SSEEEEES'); // (1,1) down to row 3, east over the border to (6,3), down to (6,4)
        tc.assertEqual('plain exit: the player stands in B beside the exit', 'B,B 6,4', `${where()} ${getPanelInstance().state.player_pos.x},${getPanelInstance().state.player_pos.y}`);
        gs.setLoopModeActive(true);
        tc.reportCondition('loop mode is on and nothing is parked', gs.isLoopModeActive && loops.livePlayRegion() === null);
        const before = player();
        press('W');
        const refusal = getPanelInstance()._queueRefusal;
        await settle();
        tc.reportCondition(`plain exit: the press is refused by the gate (${refusal})`, /gated/.test(refusal ?? ''));
        tc.assertEqual('plain exit: the refused exit changes nothing', `B,B ${before}`, `${where()} ${player()}`);
        gs.setLoopModeActive(false);
        press('W');
        await taken('plain exit, loop mode off');

        if (!await load('crossing and exit')) return tc.getOverallResult();
        gs.noManaDepletionReset = true;
        gs.setLoopModeActive(true);
        gs.refillMana?.();
        gs.updatePath('B', 'A -> B', 'A');
        gs.updatePath('Out', 'B -> Out', 'B');
        for (const region of ['A', 'B']) {
            const visit = [...resolveQueueBlocks(loops.getActionQueue()).visits].reverse().find((v) => v.name === region);
            loops.setBlockMode(region, visit?.instance, 'manual');
        }
        loops.setGameSpeed(10000);
        loops.startProcessing();
        if (!await parkedOn('A')) return tc.getOverallResult();
        press('SSSEEE'); // (4,4)
        const stood = player();
        press('E');
        tc.assertEqual('crossing and exit: the crossing counts, the player stays one step before the exit, nothing else changes',
            `B,B ${stood}`, `${where()} ${player()}`);
        if (!await parkedOn('B')) return tc.getOverallResult();
        await settle();
        tc.assertEqual('crossing and exit: nothing presses again by itself', `B,B ${stood}`, `${where()} ${player()}`);
        press('E');
        await taken('crossing and exit, parked on B');
    } finally {
        loops.stopProcessing?.();
        gs.setLoopModeActive(false);
        gs.noManaDepletionReset = saved.noReset;
        loops.setGameSpeed(saved.speed);
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-exit-gate-refused-changes-nothing',
    name: 'Maze: an exit the loop-mode gate refuses changes nothing',
    description: 'Loop mode on: an exit cell with a chest and an item is refused and nothing changes; with loop mode off it is taken. One step that '
        + 'crosses a border and lands on the exit: the crossing counts, the player stays one step before the exit, and the next press takes it.',
    testFunction: exitRefused,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-exit-gate-recording',
    name: 'Maze: a visit with a refused exit is recorded and plays back',
    description: 'Records a visit whose crossing also led onto an exit the gate refused, then plays its block back (Playback, Instant): the recording '
        + 'says so, and the block finishes.',
    testFunction: (tc) => withRecordings(tc, async (recordAndReplay) => {
        for (const how of ['Playback', 'Instant']) {
            const end = await recordAndReplay({ rules: exitRules({ atExit: true }), how, toB: 'WEE', tail: 'E' });
            if (!end) return;
            tc.reportCondition(`${how}: the recorded crossing says its exit was refused`, end.actions.find((a) => a.actionType === 'cross')?.params.exitRefused === true);
            tc.reportCondition(`${how}: the block finishes, panel and app both in Out (${JSON.stringify(end)})`, end.where === 'Out,Out' && !end.parked);
        }
    }),
    category: 'Maze crossing gate',
    enabled: false,
});

async function resetToTheDoor(tc) {
    const gs = getGameStateSingleton();
    const press = (dirs) => { for (const d of dirs) getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEY_OF[d], bubbles: true })); };
    /** Panel region, app region, the player's cell. */
    const where = () => { const { x, y } = getPanelInstance()?.state?.player_pos ?? {}; return `${getPanelInstance()?.currentRegionId},${gs.getCurrentRegion()} ${x},${y}`; };
    const hops = () => gs.getPath().filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion).join(',');
    const reaches = async (want, what) => {
        await tc.pollForCondition(() => where() === want, `${what}: ${want}`, 10000, 50);
        tc.assertEqual(what, want, where());
        return where() === want;
    };
    const parkedOn = async (region, what) => {
        const ok = await tc.pollForCondition(() => loops.livePlayRegion() === region, `${what}: the queue parks on ${region}`, 10000, 50);
        if (!ok) tc.reportCondition(`${what}: the queue parks on ${region} (${where()})`, false);
        return !!ok;
    };
    /** The button itself, its section opened for it. */
    const reset = () => {
        const p = getPanelInstance();
        if (!p.rootElement.querySelector('.maze-room-reset-player-btn')) { p.expandedSections.add('play'); p.collapsedSections.delete('play'); p._renderNow(); }
        const btn = p.rootElement.querySelector('.maze-room-reset-player-btn');
        if (!btn) { tc.reportCondition('the Reset Player button is in the panel', false); return; }
        btn.click();
    };
    /** The playback bar's own ↺ button, in the same section. */
    const barReset = () => {
        const btn = [...getPanelInstance().rootElement.querySelectorAll('.maze-room-playback button')].find((b) => b.textContent.includes('↺'));
        if (!btn) { tc.reportCondition('the ↺ Reset button is in the panel', false); return; }
        btn.click();
    };
    const load = async (what) => {
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        const old = getPanelInstance()?.world ?? null;
        const rulesLoaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: crossGateRules(), selectedPlayerId: '1', sourceName: 'maze-reset-entrance' });
        await rulesLoaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        const up = await tc.pollForCondition(() => getPanelInstance()?.world?.sharedWorld && getPanelInstance().world !== old
            && where() === 'A,A 1,1' && getPanelInstance().externalInventory !== null, `${what}: the panel stands in A`, 20000, 50);
        if (!up) tc.reportCondition(`${what}: the panel stands in A (${where()})`, false);
        return !!up;
    };

    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    const sections = getPanelInstance() ? [new Set(getPanelInstance().expandedSections), new Set(getPanelInstance().collapsedSections)] : null;
    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await getPanelInstance()?.syncView?.();

        if (!await load('loop mode off')) return tc.getOverallResult();
        press('SSSEEEE'); // down to row 4 and east: over the border onto the exit, into Out
        if (!await reaches('Out,Out 1,1', 'out of the level')) return tc.getOverallResult();
        press('EW'); // off Out's door and onto it again
        if (!await reaches('B,B 5,4', 'back in by B\'s door')) return tc.getOverallResult();
        press('WNNNEW'); // into A, up to row 1, push the block from B's first column, back into A
        tc.assertEqual('walked into A, the block pushed', `A,A 4,1 6,${LANE.block}`, `${where()} ${getPanelInstance().state.blocks}`);
        const before = hops();
        reset();
        tc.assertEqual('Reset Player: on the door, in B, for the panel and the app', 'B,B 5,4', where());
        tc.assertEqual('the path has the way back to B at its end', `${before},B`, hops());
        tc.assertEqual('the level is fresh: the block is back', `5,${LANE.block}`, getPanelInstance().state.blocks.join(' '));
        press('W');
        tc.assertEqual('the crossing after it works', 'A,A 4,4', where());
        reset();
        const walker = getPanelInstance()._visualizer;
        walker.walkToTile({ x: 3, y: 4 });
        walker.step(); walker.step();
        tc.assertEqual('and by the walker, which starts from the door too', 'A,A 3,4', where());
        reset();
        tc.assertEqual('back on the door once more', 'B,B 5,4', where());
        press('WW');
        tc.assertEqual('in A again, for the bar\'s reset', 'A,A 3,4', where());
        const hopsBefore = hops();
        barReset();
        tc.assertEqual('↺ Reset on the playback bar: on the door, in B, for the panel and the app', 'B,B 5,4', where());
        tc.assertEqual('the path has the way back to B at its end there too', `${hopsBefore},B`, hops());
        tc.assertEqual('the walker stands there as well, with an empty log', '5,4 0', (({ player_pos: p, log }) => `${p.x},${p.y} ${log.length}`)(walker.getState()));

        if (!await load('loop mode')) return tc.getOverallResult();
        gs.noManaDepletionReset = true;
        gs.setLoopModeActive(true);
        gs.refillMana?.();
        for (const [to, exit, from] of [['B', 'A -> B', 'A'], ['Out', 'B -> Out', 'B'], ['B', 'Out -> B', 'Out'], ['A', 'B -> A', 'B'], ['B', 'A -> B', 'A']]) gs.updatePath(to, exit, from);
        for (const v of resolveQueueBlocks(loops.getActionQueue()).visits) {
            if (v.name !== 'Menu') loops.setBlockMode(v.name, v.instance, 'manual'); // nobody can play Menu: it would stay parked there
        }
        loops.setGameSpeed(10000);
        loops.startProcessing();
        for (const [region, dirs] of [['A', 'SSSEEEE'], ['B', 'E'], ['Out', 'EW'], ['B', 'W']]) {
            if (!await parkedOn(region, 'loop mode, the way there')) return tc.getOverallResult();
            press(dirs);
        }
        if (!await parkedOn('A', 'loop mode, in A by way of B\'s door')) return tc.getOverallResult();
        tc.assertEqual('loop mode: in A, in by B\'s door', 'A,A 4,4', where());
        const queue = hops();
        reset();
        tc.assertEqual('loop mode: Reset Player goes to A\'s entrance', 'A,A 1,1', where());
        await new Promise((resolve) => { setTimeout(resolve, 500); }); // room for a late wake
        barReset();
        await new Promise((resolve) => { setTimeout(resolve, 500); });
        tc.assertEqual('loop mode: ↺ Reset goes there too', 'A,A 1,1', where());
        tc.assertEqual('the block is still parked on A and the queue is as it was', `A ${queue}`, `${loops.livePlayRegion()} ${hops()}`);
        press('EEEE');
        tc.assertEqual('and its crossing is taken as usual', 'B,B 5,1', where());

        loops.clearQueue(); // the loops' own way back to the start region
        if (!await reaches('A,A 1,1', 'after a loop reset: at the start')) return tc.getOverallResult();
        gs.setLoopModeActive(false);
        press('E');
        reset();
        tc.assertEqual('and Reset Player knows no door any more', 'A,A 1,1', where());
    } finally {
        loops.stopProcessing?.();
        gs.setLoopModeActive(false);
        gs.noManaDepletionReset = saved.noReset;
        loops.setGameSpeed(saved.speed);
        const p = getPanelInstance();
        if (p && sections) { [p.expandedSections, p.collapsedSections] = sections; p.render(); }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-reset-player-level-entrance',
    name: 'Maze: Reset Player goes back to the door the player came into the level by',
    description: 'In by B\'s door, walked into A, Reset Player: on the door in B, the app told, the level fresh, and the next crossing works. In loop '
        + 'mode it stays in the parked block\'s part; after a loop reset the door is forgotten.',
    testFunction: resetToTheDoor,
    category: 'Maze crossing gate',
    enabled: false,
});
