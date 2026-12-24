/**
 * miniStacks.js — what a MINI STACK is, for the code that must tell it from a column's own stack of tabs: the mini
 * strips' module (modules/miniPanels/miniRow.js) and panelManager, which opens panels in a column.
 *
 * A mini stack holds one panel in its mini view (the Mana line, Checks, the Playback Bot) above a column. It is never
 * a place to open a panel in: it may have no tabs at all.
 */
import {
    ResolvedItemConfig, ResolvedStackItemConfig, SizeUnitEnum,
} from '../../libs/golden-layout/js/esm/golden-layout.js';

/** A mini stack's id is this prefix + the panel's componentType. */
export const MINI_STACK_PREFIX = 'mini-row:';

export function isMiniStack(item) {
    return Boolean(item?.isStack) && typeof item.id === 'string' && item.id.startsWith(MINI_STACK_PREFIX);
}

/** The first stack under `item` that is not a mini stack (depth-first), or null. */
export function firstFullStack(item) {
    if (!item) return null;
    if (item.isStack) return isMiniStack(item) ? null : item;
    for (const child of item.contentItems ?? []) {
        const found = firstFullStack(child);
        if (found) return found;
    }
    return null;
}

/** The index of the root row's child that is column `column` (1 left, 2 middle, 3 right) of `childCount`. */
export function columnIndex(column, childCount) {
    if (childCount <= 1 || column === 1) return 0;
    return column === 3 ? childCount - 1 : 1;
}

/** `item` when it is a column, else a new column in its place holding it (it keeps the item's width). */
export function ensureColumnAround(lm, item) {
    if (item.isColumn) return item;
    const parent = item.parent;
    if (!parent) return null;
    const column = lm.createContentItem(ResolvedItemConfig.createDefault('column'), item);
    parent.replaceChild(item, column);
    column.addChild(item, 0, true);
    item.size = 100;                      // ⛔ every child of a row/column must be in PERCENT before a resize
    item.sizeUnit = SizeUnitEnum.Percent; //    (Golden Layout asserts ROCCAS6692 otherwise)
    return column;
}

/**
 * A column whose tabs were all closed holds only its mini stacks: give it a stack for tabs again, under them.
 * @param {object} lm the GoldenLayout
 * @param {object} item the root row's child (a mini stack alone, or a column of them)
 * @param {string|undefined} stackId the column's stack id in the presets ('right-stack', …)
 * @returns {object|null} the new, empty stack
 */
export function addFullStackUnderMinis(lm, item, stackId) {
    const column = ensureColumnAround(lm, item);
    if (!column) return null;
    const config = ResolvedStackItemConfig.createDefault();
    if (stackId) config.id = stackId;
    const stack = lm.createAndInitContentItem(config, column);
    column.addChild(stack, column.contentItems.length, true);
    // The strips keep a small share until they are fitted to their content again (miniRow.fitColumn).
    const strips = column.contentItems.length - 1;
    for (const kid of column.contentItems) {
        kid.size = kid === stack ? 100 - 5 * strips : 5;
        kid.sizeUnit = SizeUnitEnum.Percent;
    }
    column.updateSize(false);
    return stack;
}
