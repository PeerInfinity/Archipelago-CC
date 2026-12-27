/**
 * In-app: in Loop mode a route click on the Region Map writes the queue and moves nobody (⚖ the maintainer 2026-12-27, fc4584eb,
 * 5f658445). Real clicks on the map's canvas; the question is answered by its real buttons (`asked`: Escape and Cancel change
 * nothing).
 *
 *   map-click-running — the queue plays Bot blocks: the click adds the way, the queue goes on to it by itself, and pays.
 *   map-click-by-hand — a room played by hand: asked, one new loop, and the queue with the added way runs from its first entry.
 *   map-click-from-start — "Restart the path from the start", the queue running: asked, one new loop, the new way only.
 *   map-click-loop-off — Loop mode off: the click takes the player there, as ever.
 *
 * The world is loaded and put back as `mazeQueueSkipTests.js` does; the map is opened here, and closed when it was not open.
 */
import panelManager from '../../../app/core/panelManager.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { getPanelInstances } from '../../regionMap/index.js';
import { regionOfCell } from '../../regionMap/regionMapClickActions.js';
import { defaultClickActions } from '../../regionView/clickActions.js';
import { BY_HAND_QUESTION } from '../../regionView/regionActions.js';
import { ROOT_CLASS } from '../../commonUI/questionWindow.js';
import { NEW_LOOP_NO } from '../../loops/askNewLoop.js';
import { ROOM } from './mazeLeaveEndsWalkTests.js';
import { EAST, SOUTH, WAY, rowsOf } from './mazeQueueSkipTests.js';
import { cellPointOffSquares, clickCanvas, focusCell, setClickOptions } from './regionMapTests.js';
import { asked, entries, watch } from './removedWayTests.js';

const row = rowsOf('Map click in Loop mode');

/** The Region Map with the route `from`: `play(clickOn)`, where `clickOn(region)` clicks the region's cell. */
async function onMap(tc, open, from, play) {
    const ctx = buildContext({ eventBus: tc.eventBus });
    const opened = getPanelInstances().length === 0;
    try {
        if (opened) await panelManager.createPanelForComponent('regionMapPanel', 'Region Map', 2);
        open('regionMapPanel');
        const drawn = await tc.pollForCondition(() => {
            const d = getPanelInstances()[0]?.getDebugState();
            return d?.hasModel && d.viewport.w > 0 && d.lastPaint?.cells > 0;
        }, 'the Region Map is drawn', 20000, 50);
        tc.reportCondition('the Region Map is drawn', !!drawn);
        if (!drawn) return;
        const all = defaultClickActions();
        await setClickOptions(tc, ctx, { ...all, region: { ...all.region, 'path.route': { from } } });
        await play(async (region) => {
            const key = [...getPanelInstances()[0].view.get().displayGroups].find(([k, g]) => regionOfCell(k, g.members) === region)?.[0];
            const point = key && await focusCell(tc, key) ? cellPointOffSquares(key) : null;
            tc.reportCondition(`${region} is on the map`, !!point);
            if (point) await clickCanvas(tc, point.x, point.y, region);
        });
    } finally {
        await ctx.restoreSettings();
        ctx.dispose();
        if (opened) await panelManager.destroyPanelByComponentType('regionMapPanel');
    }
}

const done = (L) => L.getActionQueue().filter((e) => e.completed).length;

row('map-click-running', 'Loops: a map click while the queue runs adds the way, and the queue goes there',
    'A generated maze world in Loop mode, every room a Bot block. A click on another room in the Region Map during the first walk: the player stays, the way is added, and the queue walks it and pays.',
    async (tc, { gs, p, L, queue, begin, open }) => {
        queue([WAY.toEast], 'bot');
        await onMap(tc, open, 'pathEnd', async (clickOn) => {
            await begin();
            await tc.pollForCondition(() => !!p()?._visualizer?.isWalking(), 'the queue walks', 8000, 5);
            p()._visualizer.setRate(1);
            const seen = watch(tc, gs);
            const mana = gs.getCurrentMana();
            try {
                await clickOn(SOUTH);
                tc.assertEqual('the way is added, and the player is where they were', `${EAST} ${ROOM} ${SOUTH} | ${ROOM}`, `${entries(gs)} | ${gs.getCurrentRegion()}`);
                p()._visualizer.setRate(20);
                await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 20000, 25);
                tc.assertEqual('the queue has gone to the clicked room', `completed ${SOUTH} 3`, `${L.getProcessingState()} ${gs.getCurrentRegion()} ${done(L)}`);
                tc.reportCondition(`the way is paid (${mana - gs.getCurrentMana()})`, gs.getCurrentMana() < mana);
                seen.isNone('the click');
            } finally { seen.off(); }
        });
    });

row('map-click-by-hand', 'Loops: a map click while a room is played by hand starts a new loop',
    'A generated maze world in Loop mode, rooms played by hand. A click on another room in the Region Map while the second room is played: asked first; then one new loop, and the queue with the added way stops at the first room again.',
    async (tc, { gs, L, queue, begin, leave, waits, open }) => {
        queue([WAY.toEast, WAY.fromEast], 'manual');
        await begin();
        await waits(ROOM);
        await leave(WAY.toEast);
        await waits(EAST);
        await onMap(tc, open, 'pathEnd', async (clickOn) => {
            const seen = watch(tc, gs);
            try {
                // A game page that connects late is told where the player is. That is no move, so the question stays.
                const shown = () => document.querySelector(`.${ROOT_CLASS}`);
                await clickOn(SOUTH);
                await tc.pollForCondition(() => !!shown(), 'the question', 4000, 10);
                tc.eventBus.publish('gameState:regionChanged', { oldRegion: null, newRegion: EAST, resync: true }, 'gameState');
                tc.reportCondition('told where the player is: the question stays', !!shown());
                [...shown()?.querySelectorAll('button') ?? []].find((b) => b.textContent === NEW_LOOP_NO)?.click();
                await asked(tc, gs, L, 'the click', () => clickOn(SOUTH), BY_HAND_QUESTION);
                await waits(ROOM);
                seen.isOne('the click');
                tc.assertEqual('the way is added to the queue, nothing of it is done', `${EAST} ${ROOM} ${SOUTH} 0`, `${entries(gs)} ${done(L)}`);
            } finally { seen.off(); }
        });
    });

row('map-click-from-start', 'Loops: a map click whose way begins at the start starts a new loop',
    'A generated maze world in Loop mode, Bot blocks. With "from the start" chosen, a click on another room in the Region Map after a move was made: asked first; then one new loop, and the queue runs the new way only.',
    async (tc, { gs, p, L, queue, begin, open }) => {
        queue([WAY.toEast, WAY.fromEast], 'bot');
        await onMap(tc, open, 'start', async (clickOn) => {
            await begin();
            await tc.pollForCondition(() => gs.getCurrentRegion() === EAST && p()?._visualizer?.isWalking(), 'the queue walks the second room', 15000, 5);
            document.querySelector('#loop-ui-toggle-pause')?.click();
            const paused = await tc.pollForCondition(() => L.getProcessingState() === 'paused', 'paused in the second room', 8000, 20);
            tc.reportCondition(`paused in the second room (${gs.getCurrentRegion()})`, !!paused && gs.getCurrentRegion() === EAST);
            const seen = watch(tc, gs);
            try {
                await asked(tc, gs, L, 'the click', () => clickOn(SOUTH));
                await tc.pollForCondition(() => gs.getCurrentRegion() === ROOM, 'the player is at the start', 5000, 25);
                seen.isOne('the click');
                tc.assertEqual('the new way only, not begun, still paused', `${SOUTH} 0 paused ${ROOM}`, `${entries(gs)} ${done(L)} ${L.getProcessingState()} ${gs.getCurrentRegion()}`);
                document.querySelector('#loop-ui-toggle-pause')?.click();
                await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 15000, 25);
                tc.assertEqual('Resume: the queue goes the new way', `completed ${SOUTH}`, `${L.getProcessingState()} ${gs.getCurrentRegion()}`);
            } finally { seen.off(); L.setPaused(false); }
        });
    });

row('map-click-loop-off', 'Region Map: with Loop mode off a click takes the player there',
    'A generated maze world with Loop mode off. A click on another room in the Region Map takes the player there at once, and asks nothing.',
    async (tc, { gs, L, open }) => {
        L.clearQueue();
        gs.setLoopModeActive(false);
        await onMap(tc, open, 'pathEnd', async (clickOn) => {
            await clickOn(EAST);
            await tc.pollForCondition(() => gs.getCurrentRegion() === EAST, 'the player is there', 5000, 25);
            tc.assertEqual('the player is there, and Loop mode is off', `${EAST} false`, `${gs.getCurrentRegion()} ${gs.isLoopModeActive}`);
        });
    });
