/**
 * In-app test for the Lore panel, on the committed `meta_trial` world: with nothing unlocked every row is "???" and the panel
 * says nothing of the things; the player enters a room, and what is in it unlocks; the world is loaded again, and it is still
 * unlocked; Forget locks it all. What to expect is read off the world's document, never typed.
 *
 * The row starts from an empty lore memory and a closed panel, with "Skip the menu" off (on, the load itself puts the player
 * in the first room and its things are met), and puts back what it found.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelUi } from '../../../app/core/panelUiRegistry.js';
import { moduleInfo } from '../../lorePanel/index.js';
import { isSkipMenuEnabled, setSkipMenuEnabled } from '../../menuPanel/index.js';
import { WORDS } from '../../lorePanel/lorePanelUI.js';
import { worldLore } from '../../lorePanel/worldLore.js';

const PRESET = './presets/meta_trial/AP_1/AP_1_rules.json';
const PLAYER = '1';
const PANEL = moduleInfo.componentType;
const KEY = moduleInfo.storage[0].key;
const TIMEOUT_MS = 15000;
const POLL_MS = 50;

const tabItem = () => (window.goldenLayoutInstance?.getAllContentItems?.() ?? [])
    .find((it) => it.isComponent && (it.container?.componentType ?? it.componentType) === PANEL) ?? null;
const panel = () => (tabItem() ? getPanelUi(tabItem().container) : null);

async function closePanel(tc) {
    if (tabItem()) await window.panelManager.destroyPanelByComponentType(PANEL);
    tc.reportCondition('the panel has no tab', await tc.pollForCondition(() => tabItem() === null, 'the tab to be gone', TIMEOUT_MS, POLL_MS));
}

async function lorePanelUnlocksAndRemembers(tc) {
    const doc = await (await fetch(PRESET, { cache: 'no-store' })).json();
    const lore = worldLore(doc, PLAYER);
    const [region, here] = [...lore.inRegion].find(([, ids]) => ids.length > 1) ?? [];
    tc.reportCondition(`⛓ premise: a room of ${PRESET} holds several things (${region})`, !!region);
    if (!region) return tc.getOverallResult();

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs.isLoopModeActive) gs.setLoopModeActive(false);
    const load = async () => {
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', TIMEOUT_MS);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: structuredClone(doc), selectedPlayerId: PLAYER, sourceName: 'lore-panel-row' });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 3000);
    };
    const rows = () => [...(panel()?.getRootElement().querySelectorAll('.lore-locked, .cl-entry') ?? [])];
    const open = () => rows().filter((r) => r.classList.contains('cl-entry')).map((r) => r.dataset.id);
    const locked = () => rows().filter((r) => r.classList.contains('lore-locked'));
    const drawn = (what, test) => tc.pollForCondition(() => rows().length > 0 && test(), what, TIMEOUT_MS, POLL_MS);

    const before = localStorage.getItem(KEY);
    const skipMenu = isSkipMenuEnabled();
    await closePanel(tc);
    try {
        localStorage.removeItem(KEY);
        await setSkipMenuEnabled(false);
        await load();
        tc.eventBus.publish('ui:activatePanel', { panelId: PANEL });
        tc.reportCondition('the panel opens, and every row is locked', await drawn('the locked rows', () => open().length === 0));
        tc.reportCondition('a locked row is "???" and has no other attribute than its class',
            locked().every((r) => r.outerHTML === `<div class="lore-locked">${WORDS.locked}</div>`));

        window.eventDispatcher.publish('lore-panel-row', 'user:regionMove',
            { sourceRegion: gs.getCurrentRegion(), targetRegion: region, exitName: null }, { initialTarget: 'bottom' });
        const shown = here.filter((id) => panel().entries.some((e) => e.id === id)).sort();
        tc.reportCondition(`entering ${region} unlocks what is in it`, await drawn('the unlocked rows', () => open().length === shown.length));
        tc.assertEqual('the unlocked rows are the room\'s things', JSON.stringify(shown), JSON.stringify(open().sort()));
        const row = rows().find((r) => r.dataset.id === shown[0]);
        row.querySelector('.cl-row').click();
        tc.reportCondition('a click opens its card, with the lore text',
            await tc.pollForCondition(() => row.querySelector('.cl-card [data-slot="lore"] .cl-words')?.textContent, 'the card', TIMEOUT_MS, POLL_MS));

        await load();
        tc.reportCondition('the world loaded again: the player is elsewhere', gs.getCurrentRegion() !== region);
        tc.reportCondition('and it is still unlocked', await drawn('the rows after the reload', () => JSON.stringify(open().sort()) === JSON.stringify(shown)));

        const press = (text) => [...panel().getRootElement().querySelectorAll('button')].find((b) => b.textContent === text).click();
        press(WORDS.forget);
        press(WORDS.yes);
        tc.reportCondition('Forget locks every row', await drawn('the locked rows after Forget', () => open().length === 0));
    } finally {
        await closePanel(tc);
        await setSkipMenuEnabled(skipMenu);
        if (before === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, before);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'lore-panel-unlocks-and-remembers',
    name: 'Lore: locked rows say nothing, entering a room unlocks its things, a reload keeps them, Forget locks them',
    description: 'Loads the committed meta_trial world with an empty lore memory, opens the Lore panel (every row "???"), enters a '
        + 'room and sees its things unlock and a card open, loads the world again (still unlocked), and forgets the lore.',
    testFunction: lorePanelUnlocksAndRemembers,
    category: 'Lore',
});
