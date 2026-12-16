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
 *
 * The row loads its own world and puts loop mode, the speed, the mana flag and the view setting back.
 */
import { registerTest } from '../testRegistry.js';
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
