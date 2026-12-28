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

/** The next `n` frames of the app's page. */
export const appFrames = async (n) => { for (let i = 0; i < n; i += 1) await new Promise((done) => { requestAnimationFrame(done); }); };

const BOUNCE = './presets/bounce_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json';

/** The game under the cover stands still, and goes on with the player's return (⚖ the maintainer 2026-12-27, "Cover it and stop it"). */
export async function gameStandsStillUnderTheCover(tc) {
    const { isSkipMenuEnabled, setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const skipped = await isSkipMenuEnabled();
    const page = () => {
        const frame = [...document.querySelectorAll('iframe[src*="bounceDemo/game/"]')].find((f) => f.contentWindow?.__bounceDebug);
        return frame ? { root: frame.parentElement, player: () => frame.contentWindow.__bounceDebug().player } : null;
    };
    /** Does the ball move? It never rests in a running game. */
    const moves = async () => {
        const seen = new Set();
        for (let i = 0; i < 40; i += 1) { seen.add(page()?.player()?.y); await appFrames(1); }
        return seen.size > 5 ? 'runs' : `${seen.size} height(s)`;
    };
    /** The word to the game's page takes a moment: wait until the ball kept its height (`still`), or changed it, at `n` looks in a row. */
    const settles = (still, n = 10) => {
        let [last, same] = [null, 0];
        return tc.pollForCondition(() => {
            const y = page()?.player()?.y;
            same = (y === last) === still ? same + 1 : 0;
            last = y;
            return same >= n;
        }, still ? 'the ball hangs still' : 'the ball moves', 10000, 40);
    };
    try {
        await setSkipMenuEnabled(false);
        const rules = await (await fetch(BOUNCE)).json();
        const load = async () => {
            const loaded = tc.waitForEvent('stateManager:rulesLoaded', 15000);
            tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: BOUNCE });
            await loaded;
        };
        await load();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'bounceDemoPanel' });
        const start = Object.keys(rules.preset_sidecars['1']).find((r) => rules.preset_sidecars['1'][r].substrate === 'bounce');
        moveTo(start);
        const up = await tc.pollForCondition(() => page()?.player() && coverIn(page().root) === null, 'the game is open', 20000, 50);
        tc.reportCondition('the game is open in its region', !!up);
        if (!up) return tc.getOverallResult();
        tc.assertEqual('in its region it runs', 'runs', await moves());
        await load();
        tc.assertEqual('the same world loaded again: the menu, and the cover', `Menu ${COVER_TEXT}`, `${regionNow()} ${coverIn(page().root)}`);
        tc.reportCondition('the ball comes to hang still', !!await settles(true));
        tc.assertEqual('under the cover it stands still', '1 height(s)', await moves());
        moveTo(start);
        tc.reportCondition('back in its region the ball moves', !!await settles(false));
        tc.assertEqual('and the game is open and goes on', 'null runs', `${coverIn(page().root)} ${await moves()}`);
    } finally {
        await setSkipMenuEnabled(skipped);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'game-cover-stands-still',
    name: 'Game cover: the game under the cover stands still, and goes on when the player is back',
    description: 'bounce_worldgen, "Skip the menu" off: the ball moves in its region; the same world loaded again covers the game and the ball hangs still; '
        + 'back in the region it moves.',
    testFunction: gameStandsStillUnderTheCover,
    category: 'Game cover',
    enabled: false, // off by default — runs only in the test-substrates mode
});
