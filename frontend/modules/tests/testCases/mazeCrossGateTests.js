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
 *   maze-cross-gate-loops-replay — a visit that crosses A -> B is recorded in loop mode: the level is one block, so its one
 *     recording holds the whole walk. The block plays it back from A to Out: as a Playback block, and with
 *     Instant. The replay is the queue's own, not hand play, so its crossings are not stopped at the gate.
 *   maze-level-is-one-block — the level by hand on one Manual block: over the line, back, over it again and out by the exit;
 *     the queue goes on and never pauses. The Loops panel shows one block under the level's name, opened it lists both parts,
 *     and the step over the line costs nothing.
 *   maze-visit-to-the-line — the level on Record, the queue ending with the step over the line: the visit is saved up to there.
 *     Played back with the same queue it ends at the line; with a longer one the Loops panel says so, and out by hand goes on.
 *   maze-exit-gate-refused-changes-nothing — an exit with a chest and an item on its cell: refused in loop mode, the press changes
 *     nothing; with loop mode off it is taken. One step that crosses and lands on the exit,
 *     on the level's own block: both are taken when the way out is queued; when the queue ends at the line the crossing counts, the
 *     exit is refused, and the player stays one step before it.
 *   maze-exit-gate-recording — a visit whose last step crosses and leaves, recorded and played back (Playback, Instant): the block finishes.
 *   maze-reset-player-level-entrance — Reset Player, the real button (⚖ the maintainer 2026-12-20): came into the level by the
 *     door from Out, walked into A, reset: on the door in B, panel and app, one region move, path as after walking back, the
 *     pushed block back; the crossing after it works, by key and by the walker. In loop mode, parked on A's Manual block, it
 *     goes to A's entrance and the block stays parked and finishes. After a loop reset the old door is forgotten. The playback
 *     bar's ↺ moves nobody: it only empties the walker's log; while the walker walks it is grey, and has its tooltip.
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
import { buildContext } from '../../tutorials/tutorialContext.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import loops from '../../loops/loopStateSingleton.js';
import { CHEST_EVENT, ITEM_LOCATION, LANE, LATCH_EVENT, crossGateRules } from '../../mazeRoom/crossGateWorld.testkit.js';

/** The block both parts of the world's level are played in (⚖ the maintainer 2026-12-22, 9cbb9f2b), under the level's name. */
const LEVEL = 'cross-gate';
const blocksOf = () => loops.queueBlocks().visits;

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

    /** Loop mode on, the queue parked on a Manual block for A's level. */
    const park = async (what) => {
        gs.noManaDepletionReset = true;
        gs.setLoopModeActive(true);
        gs.refillMana?.();
        gs.updatePath('B', 'A -> B', 'A');
        const visit = blocksOf().findLast((v) => v.name === LEVEL);
        if (!visit) { tc.reportCondition(`${what}: the queue has a block for the level`, false); return false; }
        loops.setBlockMode(LEVEL, visit.instance, 'manual');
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
    const instance = () => blocksOf().findLast((v) => v.name === LEVEL)?.instance;
    const parkedOn = (region, what) => tc.pollForCondition(() => loops.livePlayRegion() === region && where() === `${region},${region}`,
        `${what}: the queue is parked on ${region}`, 10000, 50);

    /** Record A -> B -> Out by hand (`walk`), then play the level's block back as `how`; what came of it, or null (reported). */
    const recordAndReplay = async ({ staggered = false, rules = crossGateRules({ staggered }), how, walk }) => {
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
        const forget = () => { for (const r of [LEVEL, 'Out']) clearForRegion(hash, r, 'maze'); };
        forget();
        try {
            gs.noManaDepletionReset = true;
            gs.setLoopModeActive(true);
            gs.refillMana?.();
            gs.updatePath('B', 'A -> B', 'A');
            gs.updatePath('Out', 'B -> Out', 'B');
            loops.setBlockMode(LEVEL, instance(), 'record');
            loops.setGameSpeed(10000);
            loops.startProcessing();
            if (!await parkedOn('A', what)) { tc.reportCondition(`${what}: recording, parked on A (${where()})`, false); return null; }
            hand(walk);
            const left = await tc.pollForCondition(() => where() === 'Out,Out' && getSavedQueues(hash, LEVEL, 'maze').length === 1, `${what}: the visit is recorded`, 10000, 50);
            const [recording] = getSavedQueues(hash, LEVEL, 'maze');
            const steps = (recording?.actions ?? []).reduce((n, a) => n + (a.loops ?? 1), 0);
            const crossings = (recording?.actions ?? []).filter((a) => a.actionType === 'cross').length;
            tc.reportCondition(`${what}: one recording, of the whole walk (${where()}; ${steps} steps, ${crossings} over the line)`, !!left && crossings >= 1 && steps === walk.length);
            if (!left) return null;

            loops.stopProcessing?.();
            loops.setBlockMode(LEVEL, instance(), 'playback');
            loops.setBlockInstant(LEVEL, instance(), how === 'Instant');
            loops.restartFromStart({ autoStart: true, newLoop: true });
            await tc.pollForCondition(() => where() === 'Out,Out' || /^Replay stopped/.test(getPanelInstance().message ?? ''), `${what}: the replay ends`, 15000, 50);
            return { where: where(), message: getPanelInstance().message, stopped: /^Replay stopped/.test(getPanelInstance().message ?? ''), actions: recording.actions };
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
    for (const [how, staggered, walk] of [['Playback', true, 'WSESS'], ['Playback', false, 'ESEEEEWSS'], ['Instant', false, 'ESEEEEWSS']]) {
        const end = await recordAndReplay({ staggered, how, walk });
        if (!end) return;
        tc.reportCondition(`${how}: the block finishes, panel and app both in Out (${JSON.stringify(end)})`, end.where === 'Out,Out' && !end.stopped);
    }
});

registerTest({
    id: 'maze-cross-gate-loops-replay',
    name: 'Maze: a loops replay of a visit with an in-world crossing still finishes its block',
    description: 'Records A -> B -> Out in loop mode as one visit of the level and plays its block back (Playback, Instant): '
        + 'the block finishes; the loop-mode gate does not stop the crossings of the queue\'s own replay.',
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

        // both parts are one block: with the way out queued the step takes both; a queue that ends at the line waits for nothing more
        for (const ends of [true, false]) {
            const what = `crossing and exit, ${ends ? 'the queue ends at the line' : 'the way out queued'}`;
            if (!await load(what)) return tc.getOverallResult();
            gs.noManaDepletionReset = true;
            gs.setLoopModeActive(true);
            gs.refillMana?.();
            gs.updatePath('B', 'A -> B', 'A');
            if (!ends) gs.updatePath('Out', 'B -> Out', 'B');
            loops.setBlockMode(LEVEL, blocksOf().findLast((v) => v.name === LEVEL)?.instance, 'manual');
            loops.setGameSpeed(10000);
            loops.startProcessing();
            if (!await parkedOn('A')) return tc.getOverallResult();
            press('SSSEEE'); // (4,4)
            const stood = player();
            press('E');
            if (ends) {
                await settle();
                tc.assertEqual(`${what}: the crossing counts, the player stays one step before the exit, nothing else changes`, `B,B ${stood}`, `${where()} ${player()}`);
                tc.assertEqual(`${what}: nothing waits any more`, null, loops.livePlayRegion());
                gs.setLoopModeActive(false);
                press('E');
            }
            await taken(what);
            loops.stopProcessing?.();
        }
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
        + 'crosses a border and lands on the exit, on the level\'s own block: both are taken, or, when the queue ends at the border, the crossing only.',
    testFunction: exitRefused,
    category: 'Maze crossing gate',
    enabled: false,
});

registerTest({
    id: 'maze-exit-gate-recording',
    name: 'Maze: a visit that crosses and leaves in one step is recorded and plays back',
    description: 'Records a visit whose last step crosses a border and lands on the exit, then plays its block back (Playback, Instant): the recording '
        + 'has no refused exit, and the block finishes.',
    testFunction: (tc) => withRecordings(tc, async (recordAndReplay) => {
        for (const how of ['Playback', 'Instant']) {
            const end = await recordAndReplay({ rules: exitRules({ atExit: true }), how, walk: 'WEE' });
            if (!end) return;
            tc.reportCondition(`${how}: the recorded crossing says nothing of a refused exit`, end.actions.find((a) => a.actionType === 'cross')?.params.exitRefused === undefined);
            tc.reportCondition(`${how}: the block finishes, panel and app both in Out (${JSON.stringify(end)})`, end.where === 'Out,Out' && !end.stopped);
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
    const barButton = () => [...getPanelInstance().rootElement.querySelectorAll('.maze-room-playback button')].find((b) => b.textContent.includes('↺'));
    const barReset = () => {
        const btn = barButton();
        if (!btn) { tc.reportCondition('the ↺ button is in the panel', false); return; }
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
        const before = hops();
        press('WNNNEW'); // into A, up to row 1, push the block from B's first column, back into A
        tc.assertEqual('walked into A, the block pushed', `A,A 4,1 6,${LANE.block}`, `${where()} ${getPanelInstance().state.blocks}`);
        reset();
        tc.assertEqual('Reset Player: on the door, in B, for the panel and the app', 'B,B 5,4', where());
        tc.assertEqual('the path is cut back to the step through the door', before, hops());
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
        tc.assertEqual('in A again, for the bar\'s ↺', 'A,A 3,4', where());
        const hopsBefore = hops();
        const blocks = getPanelInstance().state.blocks.join(' ');
        const logged = walker.getState().log.length > 0;
        barReset();
        tc.assertEqual('↺ on the playback bar: the player stays, for the panel and the app', 'A,A 3,4', where());
        tc.assertEqual('the path and the blocks are as they were', `${hopsBefore} | ${blocks}`, `${hops()} | ${getPanelInstance().state.blocks.join(' ')}`);
        tc.assertEqual('the walker\'s log had steps, and is empty now', 'true 0', `${logged} ${walker.getState().log.length}`);
        walker.walkToTile({ x: 1, y: 1 });
        walker.play(1);
        tc.assertEqual('while the walker walks ↺ is grey, with its tooltip', 'true Forget what ▶ has done here (you stay where you are)',
            `${barButton()?.disabled} ${barButton()?.title}`);
        walker.endWalk();
        tc.assertEqual('after it ↺ can be pressed again', 'false', `${barButton()?.disabled}`);

        if (!await load('loop mode')) return tc.getOverallResult();
        gs.noManaDepletionReset = true;
        gs.setLoopModeActive(true);
        gs.refillMana?.();
        for (const [to, exit, from] of [['B', 'A -> B', 'A'], ['Out', 'B -> Out', 'B'], ['B', 'Out -> B', 'Out'], ['A', 'B -> A', 'B'], ['B', 'A -> B', 'A']]) gs.updatePath(to, exit, from);
        for (const v of blocksOf()) {
            if (v.name !== 'Menu') loops.setBlockMode(v.name, v.instance, 'manual'); // nobody can play Menu: it would stay parked there
        }
        loops.setGameSpeed(10000);
        loops.startProcessing();
        for (const [region, dirs] of [['A', 'SSSEEEE'], ['Out', 'EW'], ['B', 'W']]) {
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
        tc.assertEqual('loop mode: ↺ moves nobody', 'A,A 1,1', where());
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

/** The small split level with costs of its own, Loop mode on, the player in A: `play({ gs, hand, where, parkedOn })`, then everything back as it was. */
async function onTheLevel(tc, id, play) {
    const gs = getGameStateSingleton();
    const hand = (dirs) => { for (const d of dirs) getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEY_OF[d], bubbles: true })); };
    const where = () => [getPanelInstance()?.currentRegionId ?? null, gs.getCurrentRegion()].join(',');
    const parkedOn = async (region, what) => {
        const ok = await tc.pollForCondition(() => loops.livePlayRegion() === region && where() === `${region},${region}`, what, 10000, 50);
        tc.reportCondition(`${what} (${loops.livePlayRegion()}; ${where()})`, !!ok);
        return !!ok;
    };
    /** By the event the Loops panel hears too. */
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    const ctx = buildContext({ eventBus: tc.eventBus });
    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await getPanelInstance()?.syncView?.();
        await loopMode(false);
        const old = getPanelInstance()?.world ?? null;
        const rules = crossGateRules();
        const regions = { Menu: { moveCost: 1 }, [LEVEL]: { moveCost: 8 }, Out: { moveCost: 1 } };
        rules.loop_costs = { 1: { version: '1.0', generatedFrom: id, regions, locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 } };
        const rulesLoaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: id });
        await rulesLoaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        for (const panelId of ['mazeRoomPanel', 'loopsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId });
        const up = await tc.pollForCondition(() => getPanelInstance()?.world?.sharedWorld && getPanelInstance().world !== old && where() === 'A,A'
            && getPanelInstance().externalInventory !== null && gs.isLoopModeActive, 'the panel stands in A, Loop mode is on', 20000, 50); // costs in the rules turn it on
        tc.reportCondition('the panel stands in A, Loop mode is on', !!up);
        if (!up) return tc.getOverallResult();

        gs.noManaDepletionReset = true;
        gs.refillMana?.();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const region of ['A', 'B', 'Out']) discoveryStateSingleton.discoverRegion(region);
        await play({ gs, hand, where, parkedOn });
    } finally {
        loops.stopProcessing?.();
        loops.clearQueue();
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
        gs.noManaDepletionReset = saved.noReset;
        loops.setGameSpeed(saved.speed);
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

const LEVEL_BLOCK = () => document.querySelector(`.loop-region-block[data-region="${LEVEL}"]`);

const levelIsOneBlock = (tc) => onTheLevel(tc, 'maze-level-is-one-block', async ({ gs, hand, parkedOn }) => {
    gs.updatePath('B', 'A -> B', 'A');
    gs.updatePath('Out', 'B -> Out', 'B');
    const [block, ...more] = blocksOf().filter((v) => v.name !== 'Menu' && v.name !== 'Out');
    gs.updatePath('B', 'Out -> B', 'Out');
    tc.assertEqual('the queue has one block for the level, both moves in it', `${LEVEL} 0`, `${block?.name} ${more.length}`);
    loops.setBlockMode(LEVEL, block.instance, 'manual');
    loops.setBlockMode('Out', 1, 'manual');
    loops.setGameSpeed(10000);
    loops.startProcessing();
    if (!await parkedOn('A', 'the queue waits in A')) return;

    const drawn = await tc.pollForCondition(() => !!LEVEL_BLOCK(), 'the Loops panel shows the level\'s block', 10000, 50);
    tc.reportCondition('the Loops panel shows the level\'s block, and none for a part', !!drawn && !document.querySelector('.loop-region-block[data-region="A"], .loop-region-block[data-region="B"]'));
    if (!LEVEL_BLOCK()?.querySelector('.region-part-header')) LEVEL_BLOCK()?.querySelector('.loop-region-header')?.click();
    await tc.pollForCondition(() => !!LEVEL_BLOCK()?.querySelector('.region-part-header'), 'the block is open', 5000, 50);
    tc.assertEqual('opened, it lists the parts', 'A,B', [...(LEVEL_BLOCK()?.querySelectorAll('.region-part-header') ?? [])].map((h) => h.textContent).join(','));
    tc.assertEqual('the queued step over the line costs 0, the way out the level\'s cost', '0.0,-8.0',
        [...(LEVEL_BLOCK()?.querySelectorAll('.loop-action-cost') ?? [])].map((c) => c.textContent.trim()).join(','));
    const green = () => document.querySelector('#loop-state-banner')?.textContent ?? '';
    const banner = green();
    tc.reportCondition(`the green line names the level: ${banner}`, banner.includes(LEVEL) && banner.includes('exit to Out'));

    hand('SEEE');
    hand('E');
    if (!await parkedOn('B', 'over the line: the same block waits in B')) return;
    hand('W');
    if (!await parkedOn('A', 'back over it: the same block waits in A')) return;
    tc.assertEqual('the queue is not paused', false, loops._offQueue !== null);
    hand('E');
    if (!await parkedOn('B', 'over it again')) return;
    hand('ESSW');
    if (!await parkedOn('Out', 'out by the exit: the queue goes on to the next block')) return;
    tc.assertEqual('both moves of the level are done, no pause', 'true,true,false', [...loops.getActionQueue().slice(-3, -1).map((a) => !!a.completed), loops._offQueue !== null].join(','));
    await tc.pollForCondition(() => green().includes(`exit to ${LEVEL} `), 'the green line of Out', 5000, 50);
    tc.reportCondition(`the way back is named by the level: ${green()}`, green().includes(`exit to ${LEVEL} `));

    // Loop mode off before the queue is done (⚖ the maintainer 2026-12-30, b870473e)
    const path = () => gs.getPath().map((e) => e.locationName ?? e.destinationRegion).join(',');
    const line = () => document.querySelector('.loop-left-behind')?.textContent ?? '';
    const off = async (what, want, says) => {
        tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
        await tc.pollForCondition(() => !gs.isLoopModeActive && line().includes(says), `${what}: the panel says what went`, 5000, 50);
        const end = path().split(',').slice(-want.split(',').length).join(','); // the hop out of the menu may stand before it
        tc.assertEqual(`${what}: the path ends where the player is`, `${want} | ${gs.getCurrentRegion()}`, `${end} | ${gs.getLastRegionInPath()}`);
        tc.reportCondition(`${what}: the panel says what went: ${line()}`, line().includes(says));
        tc.assertEqual(`${what}: no line about the queue stays`, 'none', document.querySelector('#loop-state-banner')?.style.display);
    };
    await off('off in Out', 'B,A,B,Out', '1 queue entry ');
    tc.eventBus.publish('loops:setLoopMode', { action: 'enable', activatePanel: false }, 'tests');
    await tc.pollForCondition(() => gs.isLoopModeActive, 'Loop mode on again', 10000, 25);
    loops.clearQueue();
    gs.updatePath('B', 'A -> B', 'A');
    gs.addLocationCheck(ITEM_LOCATION, 'B');
    gs.updatePath('Out', 'B -> Out', 'B');
    loops.setBlockMode(LEVEL, 1, 'manual');
    loops.startProcessing();
    if (!await parkedOn('A', 'a new queue waits in A')) return;
    hand('SSEEEE');
    if (!await parkedOn('B', 'in B, the check done')) return;
    await tc.pollForCondition(() => loops.getActionQueue()[1]?.completed === true, 'the check is done in the queue', 5000, 50);
    await off('off in B', `B,${ITEM_LOCATION}`, '1 queue entry ');
});

registerTest({
    id: 'maze-level-is-one-block',
    name: 'Maze: a level of two parts is one block of the Loops queue',
    description: 'A small split level on one Manual block, walked by key presses: over the line, back, over it again and out. The queue never '
        + 'pauses; the Loops panel shows one block under the level\'s name, which lists both parts, and the step over the line costs nothing. Loop mode off before the queue is done: '
        + 'the path is cut to the player, a check done in their room stays in it, and the Loops panel says what went.',
    testFunction: levelIsOneBlock,
    category: 'Maze crossing gate',
    enabled: false,
});

/** ⚖ the maintainer 2026-12-23 (105c8f91). */
const visitToTheLine = (tc) => onTheLevel(tc, 'maze-visit-to-the-line', async ({ gs, hand, where, parkedOn }) => {
    const hash = hashRulesData(loops._cachedRulesData);
    const forget = () => { for (const r of [LEVEL, 'Out']) clearForRegion(hash, r, 'maze'); };
    const autoSwitch = loops.autoSwitchToPlaybackAfterRecord;
    const message = () => getPanelInstance()?.message ?? '';
    const line = () => { const el = document.querySelector('#loop-playback-stopped'); return el && el.style.display !== 'none' ? el.textContent : ''; };
    const recordings = () => getSavedQueues(hash, LEVEL, 'maze');
    forget();
    try {
        loops.autoSwitchToPlaybackAfterRecord = true;
        gs.updatePath('B', 'A -> B', 'A');
        const { instance } = blocksOf().find((v) => v.name === LEVEL);
        loops.setBlockMode(LEVEL, instance, 'record');
        loops.setBlockInstant(LEVEL, instance, false);
        loops.setGameSpeed(10000);
        loops.startProcessing();
        if (!await parkedOn('A', 'recording, the queue waits in A')) return;
        hand('SEEEE');
        const kept = await tc.pollForCondition(() => recordings().length === 1, 'the visit is saved at the line', 10000, 50);
        const [recording] = recordings();
        tc.reportCondition(`the visit is saved at the line (${where()}; ${recording?.name})`, !!kept && where() === 'B,B');
        if (!kept) return;
        tc.assertEqual('it has the five steps, one over the line, and no way out', '5 1 null',
            `${recording.actions.reduce((n, a) => n + (a.loops ?? 1), 0)} ${recording.actions.filter((a) => a.actionType === 'cross').length} ${recording.departureExitId}`);
        tc.assertEqual('the block is on Playback now', 'playback', loops.getBlockMode(LEVEL, instance));
        await tc.pollForCondition(() => !!LEVEL_BLOCK(), 'the Loops panel shows the level\'s block', 10000, 50);
        const button = (text) => [...(LEVEL_BLOCK()?.querySelectorAll('.saved-queue-button') ?? [])].find((b) => b.textContent === text);
        if (!button('Change queue…')) LEVEL_BLOCK()?.querySelector('.loop-region-header')?.click();
        await tc.pollForCondition(() => !!button('Change queue…'), 'the opened block has "Change queue…"', 5000, 50);
        button('Change queue…')?.click();
        const listed = () => [...(LEVEL_BLOCK()?.querySelectorAll('.saved-queue-row .saved-queue-way') ?? [])].map((w) => w.textContent);
        await tc.pollForCondition(() => listed().length > 0, 'the list has it', 5000, 50);
        tc.assertEqual('the list has it, with no way out', 'ends in this room', listed().join(' / '));
        button('Close')?.click();

        loops.restartFromStart({ autoStart: true, newLoop: true });
        const same = await tc.pollForCondition(() => where() === 'B,B' && loops.getActionQueue().every((a) => a.completed) && /^Replay stopped/.test(message()), 'the same queue: to the line', 15000, 50);
        tc.reportCondition(`the same queue: walked to the line, the queue is finished (${where()}; ${message()})`, !!same);
        tc.assertEqual('nobody waits, nothing is paused, no line in the Loops panel', 'null,false,', [loops.livePlayRegion(), loops._offQueue !== null, line()].map(String).join(','));

        gs.updatePath('Out', 'B -> Out', 'B');
        gs.updatePath('B', 'Out -> B', 'Out');
        loops.setBlockMode('Out', 1, 'manual');
        loops.restartFromStart({ autoStart: true, newLoop: true });
        if (!await parkedOn('B', 'a longer queue: walked to the line, the block waits there')) return;
        await tc.pollForCondition(() => line().includes('stopped before the exit'), 'the Loops panel says so', 5000, 50);
        tc.reportCondition(`the Loops panel says so: ${line()}`, line().includes(LEVEL) && line().includes('stopped before the exit'));
        hand('ESSW');
        if (!await parkedOn('Out', 'out by hand: the queue goes on')) return;
        tc.assertEqual('one recording still, the same one', String(recording.recordedAt), recordings().map((r) => r.recordedAt).join(','));
    } finally {
        loops.stopProcessing?.();
        getPanelInstance()?._stopReplay?.();
        loops.autoSwitchToPlaybackAfterRecord = autoSwitch;
        forget();
    }
});

registerTest({
    id: 'maze-visit-to-the-line',
    name: 'Maze: a queue that ends at a line inside a level saves the visit up to there',
    description: 'A split level on Record, the queue ending with the step over its line: the visit is saved and listed with no way out. Played back '
        + 'with the same queue it walks to the line and the queue is finished; with a longer one the Loops panel says that the recording stopped, '
        + 'and the queue goes on after the way out by hand.',
    testFunction: visitToTheLine,
    category: 'Maze crossing gate',
    enabled: false,
});
