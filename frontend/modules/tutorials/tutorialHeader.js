/**
 * tutorialHeader.js — which controls the Tutorial panel's header shows, row by
 * row, while a tutorial runs. Pure (no DOM), so the default vitest tier pins it;
 * tutorialUI.js `_stepView` draws the rows it returns.
 *
 * ⚖ the maintainer 2026-12-14 (slice tutorial-split-roomier): in the SPLIT state
 * (the panel in a stack of its own, desktop) the header is COMPACT, two rows
 * that do not wrap:
 *   row 1: ✕ (All tutorials) · the title on one line ('…', the full title as
 *          its tooltip) · '2/16' (tooltip 'Step 2 of 16') · Merge ⇧
 *   row 2: ◀ Back · Next ▶ · Do it · ▶ Play
 * The status line takes no space while it is empty (tutorials.css), and there
 * is no Quick Launch button: its tab is in the stack directly above. The full
 * panel (merged, or the mobile layout) keeps the header it had.
 */

/** The exit button's label in the compact header (its tooltip is unchanged). */
export const COMPACT_EXIT_LABEL = '✕';

/** Is the header compact? Only on the desktop layout, with the panel split out. */
export function isCompactHeader({ desktop, split }) {
    return Boolean(desktop && split);
}

/**
 * The header's rows, each a list of control keys: `exit`, `title`, `layout`
 * (Merge / Split), `quickLaunch`, `prev`, `position`, `next`, `doIt`, `play`.
 */
export function headerRows({ desktop, split }) {
    if (isCompactHeader({ desktop, split })) {
        return [['exit', 'title', 'position', 'layout'], ['prev', 'next', 'doIt', 'play']];
    }
    return [
        ['exit', 'title', ...(desktop ? ['layout'] : []), 'quickLaunch'],
        ['prev', 'position', 'next', 'doIt', 'play'],
    ];
}

/** The step counter's text and tooltip; `index` is 0-based. */
export function positionText(index, count, { compact }) {
    const full = `Step ${index + 1} of ${count}`;
    return compact ? { text: `${index + 1}/${count}`, title: full } : { text: full, title: null };
}
