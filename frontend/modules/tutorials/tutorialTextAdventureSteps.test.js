/**
 * Text Adventure: the two steps that read the game's own page (content/other/textAdventure.js). The page learns of a found
 * item a moment after the app does, and answers `inventory` from what it knows; CI typed in between twice in eight runs.
 */
import { describe, expect, it } from 'vitest';
import { OTHER_TEXT_ADVENTURE } from './content/other/textAdventure.js';
import { walkTutorial } from './tutorialWalk.js';

const step = (id) => OTHER_TEXT_ADVENTURE.sections.flatMap((s) => s.blocks).find((b) => b.step?.id === id).step;

/** The app has found the key; the page's list of items and its lines are given. */
const ctx = ({ sidebar = '', lines = [] } = {}) => ({
    snapshot: () => ({ checkedLocations: ['Black Castle Gate'], inventory: { 'Black Key': 1 } }),
    query: ({ selector }) => (selector === '.tae-inventory-list' ? { textContent: sidebar }
        : { querySelectorAll: () => lines.map((textContent) => ({ textContent })) }),
});

/** A game whose page gets a found item `lateMs` after the app, and answers a typed line from its own copy, as engine.js does. */
function lateGame(lateMs) {
    const app = { checkedLocations: [], inventory: {} };
    const lines = [];
    let pageItems = [];
    const box = {
        value: '',
        ownerDocument: { defaultView: { KeyboardEvent: class { constructor(type, init) { Object.assign(this, init, { type }); } } } },
        dispatchEvent() {
            lines.push(`> ${this.value}`, pageItems.length ? `Inventory:  ${pageItems.join('  ')}` : 'Your inventory is empty.');
        },
    };
    return {
        lines,
        search() {
            app.checkedLocations.push('Black Castle Gate');
            app.inventory['Black Key'] = 1;
            setTimeout(() => { pageItems = ['Black Key']; }, lateMs);
        },
        ctx: {
            snapshot: () => app,
            query: ({ selector }) => ({
                '.tae-inventory-list': { textContent: pageItems.join('') || '(empty)' },
                '.tae-display': { querySelectorAll: () => lines.map((textContent) => ({ textContent })) },
                '.tae-input': box,
            })[selector],
        },
    };
}

describe('Text Adventure: what the page knows', () => {
    it('the page learns of the key late: the walk still types only once it can be answered', async () => {
        const game = lateGame(40);
        const end = await walkTutorial(OTHER_TEXT_ADVENTURE, {
            perform: async () => game.search(),
            standIn: ({ step: s }) => s.standIn(game.ctx),
            waitDone: async ({ step: s }) => {
                for (let i = 0; i < 60; i += 1) {
                    if (s.done(game.ctx)) return true;
                    await new Promise((r) => { setTimeout(r, 5); });
                }
                return false;
            },
        }, [step('search'), step('type-inventory')].map((s, index) => ({ step: s, index })));
        expect(end).toEqual({ end: 'complete' });
        expect(game.lines).toEqual(['> inventory', 'Inventory:  Black Key']);
    });

    it('the search is done only when the page has the key too', () => {
        expect(step('search').done(ctx({ sidebar: '(empty)' }))).toBe(false);
        expect(step('search').done(ctx({ sidebar: 'Black Key' }))).toBe(true);
    });

    it('the typed command counts when the page lists the key, whichever word asked for it', () => {
        const { done } = step('type-inventory');
        for (const typed of ['inventory', 'inv', 'items', 'i']) {
            expect(done(ctx({ lines: [`> ${typed}`, 'Inventory:  Black Key'] })), typed).toBe(true);
        }
    });

    it('an empty answer does not count, nor the line about finding it; asking again does', () => {
        const { done } = step('type-inventory');
        const lines = ['You search Black Castle Gate and find Black Key.', '> inventory', 'Your inventory is empty.'];
        expect(done(ctx({ lines }))).toBe(false);
        expect(done(ctx({ lines: [...lines, '> inventory', 'Inventory:  Black Key'] }))).toBe(true);
    });
});
