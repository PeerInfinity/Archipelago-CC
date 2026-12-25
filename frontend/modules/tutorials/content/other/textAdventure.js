/**
 * Other: the Text Adventure substrate, on the Adventure preset (⚖ the maintainer 2026-12-24: the titles, and every step's
 * text "Yes, as they stand"). Ready: its walk row performs every step, the by-hand one by its stand-in.
 * Shape: ../../tutorialShape.js.
 *
 * ⛔ Imports only content (the guide generator imports it in node).
 */
const TEXT = { panel: 'textAdventureSubstrateWrapperPanel' };
const INVENTORY = { panel: 'inventoryPanel' };
const GRAPH = { panel: 'regionGraphPanel' };
const WORLD = Object.freeze({ game: 'adventure', seed: 1 });
/** Something the game's own page draws (textAdventureEngine/engine.js), inside the panel's iframe. */
const page = (selector) => ({ ...TEXT, frame: 'iframe', selector });
const exit = (name) => page(`.tae-link[data-exit-id="${name}"]`);
const place = (name) => page(`.tae-link[data-item-id="${name}"]`);
const START = 'Menu';
const SKIP_HOP_MS = 1500;
const TYPED = 'inventory';
const KEY = 'Black Key';

const checked = (ctx) => [...(ctx.snapshot()?.checkedLocations ?? [])];
/** Adventure as it was loaded: the player has not moved, and nothing is checked. */
const isFresh = async (ctx) => ctx.region() === START && checked(ctx).length === 0
    && await ctx.isPresetLoaded(WORLD.game, WORLD.seed);
/**
 * The page itself has the key. It answers `inventory` from its own copy of the items, which reaches it a moment after the
 * app has them; typed in between, the answer is "Your inventory is empty.", and it stays.
 */
const pageHasKey = (ctx) => (ctx.query(page('.tae-inventory-list'))?.textContent ?? '').includes(KEY);
/** The page has listed what the player carries, the key with it (`inv`, `items` and `i` ask for the same list). */
const listed = (ctx) => [...(ctx.query(page('.tae-display'))?.querySelectorAll('.tae-msg') ?? [])]
    .some((m) => m.textContent.startsWith('Inventory:') && m.textContent.includes(KEY));

export const OTHER_TEXT_ADVENTURE = Object.freeze({
    id: 'other-text-adventure',
    title: 'Text Adventure: explore by typing or clicking',
    summary: 'Walk through Adventure as a text game: read a room, take an exit, search a place, use what you find.',
    modes: ['textadventure'],
    track: 'other',
    status: 'ready',
    doc: 'docs/json/user/tutorials/other-text-adventure.md',
    intro: [],
    sections: [
        {
            id: 'look-around',
            title: 'Look around',
            blocks: [
                {
                    step: {
                        id: 'load',
                        text: 'Load **Adventure** (seed 1). If it is already open and you have not started, this step is already done. If you are already in the Overworld, press **Do it**: it starts Adventure again in the first room.',
                        run: async (ctx) => {
                            if (await isFresh(ctx)) return;
                            await ctx.loadPreset(WORLD.game, WORLD.seed);
                            // The default mode's "Skip the menu" moves the player on, past the exit step 3 takes. The hop
                            // is made as the load ends, so wait for it (it never comes where the setting is off).
                            await ctx.waitFor(() => ctx.region() === 'Overworld', SKIP_HOP_MS);
                            if (ctx.region() !== START) ctx.restartAtMenu();
                        },
                        done: isFresh,
                        doneTimeoutMs: 30000,
                    },
                },
                {
                    step: {
                        id: 'open-panel',
                        text: 'Open the **Text Adventure Substrate** tab. It describes the room you are in and lists its exits. Green means you can use it now, red means something is missing.',
                        actions: [{ activate: TEXT }],
                        done: (ctx) => ctx.isPanelShowing(TEXT) && ctx.exists(exit('GameStart')),
                        doneTimeoutMs: 30000,
                    },
                },
                {
                    step: {
                        id: 'game-start',
                        text: 'Click the green exit **GameStart**. You are in the Overworld, with places to search and more exits.',
                        actions: [{ click: exit('GameStart') }],
                        done: (ctx) => ctx.region() === 'Overworld' && ctx.exists(place('Black Castle Gate')),
                    },
                },
            ],
        },
        {
            id: 'find-something',
            title: 'Find something',
            blocks: [
                {
                    step: {
                        id: 'search',
                        text: `The exit **BlackCastlePort** is red: you have no key for it. Click **Black Castle Gate** to search there. You find the ${KEY}.`,
                        actions: [{ click: place('Black Castle Gate') }],
                        done: (ctx) => checked(ctx).includes('Black Castle Gate') && ctx.snapshot()?.inventory?.[KEY] > 0
                            && pageHasKey(ctx),
                    },
                },
                {
                    step: {
                        id: 'type-inventory',
                        text: `Click in the box under the text, type \`${TYPED}\` and press Enter. The text lists what you carry. *(by hand)*`,
                        byHand: true,
                        standIn: async (ctx) => {
                            const box = ctx.query(page('.tae-input'));
                            box.value = TYPED;
                            box.dispatchEvent(new box.ownerDocument.defaultView.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                        },
                        done: listed,
                    },
                },
                {
                    step: {
                        id: 'open-inventory',
                        text: `Open the **Inventory** tab: the ${KEY} is there too. The text and the other panels show the same game.`,
                        actions: [{ activate: INVENTORY }],
                        done: (ctx) => ctx.isPanelShowing(INVENTORY) && ctx.exists({ ...INVENTORY, selector: `.item-button.active[data-item="${KEY}"]` }),
                    },
                },
            ],
        },
        {
            id: 'use-it',
            title: 'Use it',
            blocks: [
                {
                    step: {
                        id: 'black-castle',
                        text: '**BlackCastlePort** is green now. Type `move BlackCastlePort`, or click it. You are in the Black Castle.',
                        actions: [{ click: page('.tae-link-accessible[data-exit-id="BlackCastlePort"]') }],
                        done: (ctx) => ctx.region() === 'BlackCastle',
                    },
                },
                {
                    step: {
                        id: 'open-graph',
                        text: 'Open the **Region Graph** tab: the same rooms as a map, with the one you are in marked.',
                        actions: [{ activate: GRAPH }],
                        done: (ctx) => ctx.isPanelShowing(GRAPH),
                    },
                },
            ],
        },
    ],
    outro: {
        title: 'At the end',
        blocks: [{ prose: 'Type `help` for all the commands. You can also type just the name of a place or an exit.' }],
    },
});
