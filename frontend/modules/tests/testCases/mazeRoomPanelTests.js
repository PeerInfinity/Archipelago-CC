/**
 * In-app rows for the Maze Room PANEL itself (not a mechanic in it).
 *
 * ⛓ maze-panel-bot-link-reopen (⚖ the maintainer 2026-12-04, "Reopen it"):
 *
 *   maze-room-bot-link-reopens-closed-bot — the "Whole world: Playback Bot ▸" link in "Play this room" brings a
 *   CLOSED Playback Bot back, the way a Quick Launch button does, and focuses it. The row:
 *     · loads the plain procgen_maze preset and brings the Maze Room forward;
 *     · SETS its own start: the Playback Bot module enabled with a tab (enableModule if it is not);
 *     · closes the bot's tab as its × does (`panelManager.destroyPanelByComponentType`: Golden Layout's
 *       itemDestroyed → `ui:panelManuallyClosed`; ⚖ S2: the module stays enabled) and waits for that;
 *     · opens Play this room (the panel's own `expandedSections`, rendered — not saved), clicks the link;
 *     · polls until the module is enabled with a tab and that tab is its stack's active item;
 *     · and until the reopened panel holds a live bot (`getActivePanel().getBot()`): a panel created after boot
 *       used to wait forever for the once-only `app:readyForUiDataLoad` ("Initializing…"), and the next row that
 *       used the bot (seedling-atlas-sphere-bot-completion) found none.
 *   Cleanup: the Play section's fold as it was, the bot tab open (enableModule if the reopen failed), and the Maze
 *   Room forward again. The open-tab case (focus only, no enableModule) and the order are pinned in node:
 *   `mazeRoom/mazeRoomUI.botLink.test.js`.
 *
 * Handles as Quick Launch's in-app rows use them (`quickLaunchTests.js`): a tab is found with
 * `window.goldenLayoutInstance.getAllContentItems()`, a module's state with `moduleManagerApi.getAllModuleStates()`.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { PLAYBACK_BOT_COMPONENT, PLAYBACK_BOT_MODULE } from '../../mazeRoom/mazeRoomUI.js';
import { getActivePanel as getBotPanel } from '../../playbackBot/index.js';

const PRESET = './presets/procgen_maze/AP_1/AP_1_rules.json';
const ACTION_TIMEOUT_MS = 10000;
const POLL_MS = 100;

function tabItem(componentType) {
    const items = window.goldenLayoutInstance?.getAllContentItems?.() ?? [];
    return items.find((it) => it.isComponent && it.componentType === componentType) ?? null;
}
const isActiveTab = (item) => !!item?.parent?.getActiveComponentItem && item.parent.getActiveComponentItem() === item;
const moduleEnabled = (moduleId) => window.moduleManagerApi?.getAllModuleStates?.()?.[moduleId]?.enabled === true;
const botOpen = () => moduleEnabled(PLAYBACK_BOT_MODULE) && tabItem(PLAYBACK_BOT_COMPONENT) !== null;

async function botLinkReopensClosedBot(testController) {
    testController.reportCondition('desktop layout (Golden Layout) with the module manager',
        !!window.goldenLayoutInstance && typeof window.moduleManagerApi?.enableModule === 'function'
        && typeof window.panelManager?.destroyPanelByComponentType === 'function');
    if (!window.goldenLayoutInstance) return testController.getOverallResult();

    await testController.loadRulesFromFile(PRESET);
    await testController.stateManager.pingWorker('after-rules-load', 5000);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    const panel = await testController.pollForValue(
        () => { const p = getPanelInstance(); return (p?.world && p.state && p.rootElement) ? p : null; },
        'maze panel mounted with a world', 20000, 250);
    testController.reportCondition('the maze panel holds a world', !!panel);
    if (!panel) return testController.getOverallResult();

    // The row SETS its start: the bot open.
    if (!botOpen()) await window.moduleManagerApi.enableModule(PLAYBACK_BOT_MODULE);
    const openAtStart = await testController.pollForCondition(botOpen,
        `${PLAYBACK_BOT_MODULE} enabled with a tab at the start`, ACTION_TIMEOUT_MS, POLL_MS);
    testController.reportCondition('the Playback Bot is open at the start', openAtStart);
    if (!openAtStart) return testController.getOverallResult();

    const playWasOpen = panel.expandedSections.has('play');
    try {
        await window.panelManager.destroyPanelByComponentType(PLAYBACK_BOT_COMPONENT);
        const gone = await testController.pollForCondition(
            () => tabItem(PLAYBACK_BOT_COMPONENT) === null,
            `${PLAYBACK_BOT_MODULE}'s tab gone after it is closed`, ACTION_TIMEOUT_MS, POLL_MS);
        // ⚖ S2: closing a tab only hides it. Before S2 the disable came a tick later: watch past it.
        await new Promise((r) => setTimeout(r, 150));
        const closed = gone && moduleEnabled(PLAYBACK_BOT_MODULE);
        testController.reportCondition('closing the bot tab hides it and leaves the module enabled (S2)', closed);
        if (!closed) return testController.getOverallResult();

        panel.expandedSections.add('play');
        panel.render();
        const link = panel.rootElement.querySelector('.maze-room-bot-link');
        testController.reportCondition('Play this room shows the "Whole world: Playback Bot ▸" link', !!link);
        if (!link) return testController.getOverallResult();
        link.click();

        const reopened = await testController.pollForCondition(botOpen,
            `${PLAYBACK_BOT_MODULE} enabled with a tab again after the click`, ACTION_TIMEOUT_MS, POLL_MS);
        testController.reportCondition('clicking the link reopens the Playback Bot', reopened);
        const focused = await testController.pollForCondition(() => isActiveTab(tabItem(PLAYBACK_BOT_COMPONENT)),
            `${PLAYBACK_BOT_COMPONENT} the active tab of its stack`, ACTION_TIMEOUT_MS, POLL_MS);
        testController.reportCondition('the reopened Playback Bot is the active tab of its stack', focused);
        const live = await testController.pollForCondition(() => !!getBotPanel()?.getBot?.(),
            'the reopened Playback Bot panel holds a bot (getBot() non-null)', ACTION_TIMEOUT_MS, POLL_MS);
        testController.reportCondition('the reopened Playback Bot is initialized (getBot() non-null)', live);
    } finally {
        if (!playWasOpen) panel.expandedSections.delete('play');
        panel.render();
        if (!botOpen()) {
            await window.moduleManagerApi.enableModule(PLAYBACK_BOT_MODULE);
            await testController.pollForCondition(botOpen, `${PLAYBACK_BOT_MODULE} open again (cleanup)`,
                ACTION_TIMEOUT_MS, POLL_MS);
        }
        testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'maze-room-bot-link-reopens-closed-bot',
    name: 'Maze Room: the Playback Bot link reopens a closed Playback Bot and focuses it',
    description: 'Closes the Playback Bot tab as its × does, clicks "Whole world: Playback Bot ▸" in Play this room, '
        + 'and polls until the module is enabled with a tab that is its stack\'s active item; restores the fold, '
        + 'the bot tab and the Maze Room.',
    testFunction: botLinkReopensClosedBot,
    category: 'Maze Room panel',
    enabled: false, // off by default — runs only in the test-substrates mode
});
