/**
 * The Tutorial panel's split state (⚖ the maintainer 2026-12-14, slice tutorial-split-roomier):
 *   - the split gives the tutorial's stack HALF the column (it was 40%);
 *   - the header is compact: two rows, ✕ · title · '2/16' · Merge ⇧ over ◀ Back · Next ▶ · Do it · ▶ Play,
 *     no Quick Launch button; the full panel keeps its header.
 *
 * Node environment: Golden Layout's items are stubs with the fields splitOut reads and writes.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TUTORIAL_STACK_ID, TUTORIAL_STACK_SIZE, splitOut } from './tutorialLayout.js';
import { COMPACT_EXIT_LABEL, headerRows, isCompactHeader, positionText } from './tutorialHeader.js';

/** A stub stack/column with the parts of Golden Layout's ContentItem that splitOut touches. */
function item(kind, contentItems = []) {
    const it = {
        isStack: kind === 'stack', isColumn: kind === 'column', isRow: kind === 'row', isComponent: false,
        contentItems, parent: null, size: undefined, sizeUnit: undefined, id: undefined,
        addChild(child, index = this.contentItems.length) {
            this.contentItems.splice(index, 0, child);
            child.parent = this;
            if (kind === 'stack') child.parentItem = this;
        },
        removeChild(child) { this.contentItems.splice(this.contentItems.indexOf(child), 1); },
        replaceChild(old, neu) { this.contentItems[this.contentItems.indexOf(old)] = neu; neu.parent = this; },
        updateSize() {},
        setActiveComponentItem() {},
    };
    for (const c of contentItems) { c.parent = it; if (kind === 'stack') c.parentItem = it; }
    return it;
}

describe('the split (tutorialLayout.js splitOut)', () => {
    let saved;
    beforeEach(() => {
        saved = { window: globalThis.window, document: globalThis.document };
        globalThis.document = { querySelector: () => null };   // no mobile layout container: the desktop
        globalThis.window = {
            goldenLayoutInstance: {
                createContentItem: () => item('column'),
                createAndInitContentItem: (config) => Object.assign(item('stack'), { id: config.id }),
            },
        };
    });
    afterEach(() => {
        globalThis.window = saved.window;
        globalThis.document = saved.document;
    });

    it('gives the tutorial HALF the column: its stack and the stack above it end the same size', () => {
        const tutorial = { isComponent: true, componentType: 'tutorialPanel' };
        const other = { isComponent: true, componentType: 'inventoryPanel' };
        const left = item('stack', [other, tutorial]);
        const row = item('row', [left]);
        expect(splitOut(tutorial)).toBe(true);
        const column = row.contentItems[0];
        expect(column.isColumn).toBe(true);
        const [above, bottom] = column.contentItems;
        expect(above).toBe(left);
        expect(bottom.id).toBe(TUTORIAL_STACK_ID);
        expect(bottom.contentItems).toEqual([tutorial]);
        expect(above.size + bottom.size).toBe(100);
        expect(bottom.size).toBe(above.size);
        expect(TUTORIAL_STACK_SIZE).toBe(bottom.size);
    });
});

describe('the header (tutorialHeader.js)', () => {
    it('is compact only on the desktop with the panel split out', () => {
        expect(isCompactHeader({ desktop: true, split: true })).toBe(true);
        expect(isCompactHeader({ desktop: true, split: false })).toBe(false);
        expect(isCompactHeader({ desktop: false, split: false })).toBe(false);
    });

    it('split: two rows, ✕ · title · counter · Merge over ◀ Back · Next ▶ · Do it · ▶ Play, no Quick Launch', () => {
        expect(headerRows({ desktop: true, split: true })).toEqual([
            ['exit', 'title', 'position', 'layout'],
            ['prev', 'next', 'doIt', 'play'],
        ]);
        expect(headerRows({ desktop: true, split: true }).flat()).not.toContain('quickLaunch');
        expect(COMPACT_EXIT_LABEL).toBe('✕');
        expect(positionText(1, 16, { compact: true })).toEqual({ text: '2/16', title: 'Step 2 of 16' });
    });

    it('the full panel keeps its header (merged on the desktop, and the mobile layout)', () => {
        expect(headerRows({ desktop: true, split: false })).toEqual([
            ['exit', 'title', 'layout', 'quickLaunch'],
            ['prev', 'position', 'next', 'doIt', 'play'],
        ]);
        expect(headerRows({ desktop: false, split: false })).toEqual([
            ['exit', 'title', 'quickLaunch'],
            ['prev', 'position', 'next', 'doIt', 'play'],
        ]);
        expect(positionText(1, 16, { compact: false })).toEqual({ text: 'Step 2 of 16', title: null });
    });

    it('the panel draws the rows headerRows gives, and the CSS keeps the compact rows from wrapping', () => {
        const ui = readFileSync(new URL('./tutorialUI.js', import.meta.url), 'utf8');
        expect(ui).toContain('headerRows({ desktop, split })');
        expect(ui).toContain('compact ? COMPACT_EXIT_LABEL : TEXT.exit');
        const css = readFileSync(new URL('./tutorials.css', import.meta.url), 'utf8');
        expect(css).toMatch(/\.tut-compact \.tut-head \.tut-toolbar \{[^}]*flex-wrap: nowrap/);
        expect(css).toMatch(/\.tut-compact \.tut-status:empty \{[^}]*display: none/);
        expect(css).toMatch(/\.tut-compact \.tut-title \{[^}]*text-overflow: ellipsis/);
    });
});
