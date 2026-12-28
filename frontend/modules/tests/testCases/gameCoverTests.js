/**
 * In-app: no game can be played while the player isn't in one of its regions (⚖ the maintainer 2026-12-27). A world of two games is loaded
 * again from inside one of them, "Skip the menu" off: both are covered, the keys reach neither, and leaving the menu opens the one it leads to.
 * (Seedling's own row, with its Start button, is `seedling-js-runtime-cover`.)
 */
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { registerTest } from '../testRegistry.js';

const WORLD = './presets/concept_trial/AP_1/AP_1_rules.json';
export const COVER_TEXT = "You aren't in one of this game's regions.";

/** The text of the cover shown inside `root`, or null. */
export function coverIn(root) {
    const cover = root?.querySelector('.substrate-inactive-overlay');
    return cover && cover.style.display !== 'none' ? cover.querySelector('.substrate-inactive-overlay-message').textContent : null;
}

/** Does a key press in the game's page get past the page's window? */
export function pageHearsKeys(frame) {
    const doc = frame.contentDocument;
    let heard = 0;
    const hear = () => { heard += 1; };
    doc.addEventListener('keydown', hear);
    doc.body.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown', { key: 'F13', bubbles: true, cancelable: true }));
    doc.removeEventListener('keydown', hear);
    return heard > 0;
}

export const regionNow = () => centralRegistry.getPublicFunction('gameState', 'getCurrentRegion')?.() ?? null;
export const moveTo = (targetRegion, exitName = null) => loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: regionNow(), targetRegion, exitName }, { initialTarget: 'bottom' });

export async function gameCoverOnTheMenu(tc) {
    const { isSkipMenuEnabled, setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const skipped = await isSkipMenuEnabled();
    const load = async () => {
        const rules = await (await fetch(WORLD)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 15000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: WORLD });
        await loaded;
        return rules.preset_sidecars['1'];
    };
    try {
        await setSkipMenuEnabled(false);
        for (const id of ['mazeRoomPanel', 'textAdventureSubstrateWrapperPanel']) tc.eventBus.publish('ui:activatePanel', { panelId: id });
        const page = await tc.pollForValue(() => {
            const f = document.querySelector('iframe.tasw-iframe');
            return f?.contentDocument?.body?.childElementCount ? f : null;
        }, 'the text adventure\'s page', 20000, 50);
        tc.reportCondition('the text adventure\'s page is there', !!page);
        if (!page) return tc.getOverallResult();
        const [text, maze] = [page.parentElement, () => document.querySelector('.maze-room-panel')?.parentElement ?? null];
        const texts = () => [coverIn(text), coverIn(maze())];

        const sidecars = await load();
        const ofGame = (id) => Object.keys(sidecars).find((r) => sidecars[r].substrate === id);
        moveTo(ofGame('text_adventure'));
        tc.assertEqual('in the text adventure it is open, and its page hears keys', 'null true', `${coverIn(text)} ${pageHearsKeys(page)}`);
        await load();
        tc.assertEqual('the same world loaded again: the player is on the menu', 'Menu', regionNow());
        tc.assertEqual('both games are covered, with the sentence', JSON.stringify([COVER_TEXT, COVER_TEXT]), JSON.stringify(texts()));
        tc.assertEqual('the text adventure\'s page hears no key', false, pageHearsKeys(page));
        moveTo(ofGame('text_adventure'), 'GameStart');
        tc.assertEqual('after leaving the menu it is open again and hears keys', 'null true', `${coverIn(text)} ${pageHearsKeys(page)}`);
        moveTo(ofGame('maze'));
        tc.assertEqual('in the maze only the maze is open', 'false null false',
            `${coverIn(text) === null} ${coverIn(maze())} ${pageHearsKeys(page)}`);
    } finally {
        await setSkipMenuEnabled(skipped);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'game-cover-on-the-menu',
    name: 'Game cover: a world loaded again from inside a game, "Skip the menu" off, covers its games',
    description: 'concept_trial (a text adventure region and maze regions), "Skip the menu" off: loaded again from inside the text adventure, both games '
        + 'are covered and no key reaches the text adventure\'s page; after leaving the menu it is open again.',
    testFunction: gameCoverOnTheMenu,
    category: 'Game cover',
    enabled: false, // off by default — runs only in the test-substrates mode
});
