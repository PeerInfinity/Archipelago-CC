/**
 * miniRow.js — the mini row: stacks at the top of the layout's middle column (Checks, the Playback Bot) or of its
 * right one (the Mana line; `where: 'right'`), each holding one panel in its MINI view (the panel shrunk, most of its
 * content hidden), each just tall enough for its content.
 *
 * ⛓ Every move keeps the component INSTANCE, as the Tutorial's split does (tutorials/tutorialLayout.js):
 * `removeChild(item, keepChild = true)` + `addChild`. A panel's state (the Playback Bot's whole run) survives
 * going mini and back. The empty stack a move leaves removes itself, and a column left with one child
 * collapses into it, so leaving the mini row needs no layout surgery.
 *
 * ⛓ LOCKED vs DRAGGABLE: Golden Layout fixes a stack's header when the stack is created, so switching
 * re-creates each mini stack with the other header config and moves the same component into it. Locked =
 * no tab header (a fixed strip: nothing to drag or close); draggable = an ordinary tab the user can drag
 * anywhere (the panel stays mini wherever it goes, until it is expanded).
 *
 * ⛓ HEIGHT: Golden Layout sizes items in percent only, so `fitColumn` measures each mini panel's content and
 * sets its stack's percent of the column; the other children share the rest in their old proportions.
 *
 * ⛓ HIDDEN = NO SIZE, never removed: taking a strip out or putting it in moves the column's own stack in the page,
 * and that reloads a game page (an iframe) in it. So a strip that is not shown stays in place with size 0, and
 * so does the gap beside it (`setNoSize`).
 */
import {
    ResolvedStackItemConfig, SizeUnitEnum,
} from '../../libs/golden-layout/js/esm/golden-layout.js';
import { getPanelUi } from '../../app/core/panelUiRegistry.js';
import {
    MINI_STACK_PREFIX, columnIndex, ensureColumnAround, firstFullStack, isMiniStack,
} from '../../app/core/miniStacks.js';

export { MINI_STACK_PREFIX, isMiniStack };
/** The share a new mini stack starts with, until fitColumn sizes it to its content. */
const NEW_MINI_PERCENT = 5;

// ── pure decisions (unit-tested) ─────────────────────────────────────────

/**
 * Where the checks text goes (⚖ the user, 2026-10-20): with only Checks on, the Checks panel has its own mini
 * row; with the Playback Bot mini too, the text rides in the bot's mini row and the Checks panel is taken out.
 */
export function planChecks({ checksOn, botMini }) {
    return {
        checksPanelInRow: !!checksOn && !botMini,
        botShowsChecks: !!checksOn && !!botMini,
    };
}

/**
 * Percent sizes for a column's children: each mini child gets `px / columnPx` of the column, the others share
 * what is left in proportion to their current sizes. `children`: `[{ mini, px?, size }]`. Returns the sizes,
 * or null when the column has no height yet (not laid out).
 */
export function fitSizes(children, columnPx) {
    if (!(columnPx > 0)) return null;
    const minis = children.map((c) => (c.mini ? Math.min(100, (100 * c.px) / columnPx) : null));
    const miniTotal = minis.reduce((sum, p) => sum + (p ?? 0), 0);
    const rest = Math.max(0, 100 - miniTotal);
    const othersTotal = children.reduce((sum, c) => sum + (c.mini ? 0 : (c.size > 0 ? c.size : 1)), 0);
    return children.map((c, i) => (c.mini ? minis[i]
        : (othersTotal > 0 ? (rest * (c.size > 0 ? c.size : 1)) / othersTotal : rest)));
}

// ── the live layout ──────────────────────────────────────────────────────

function layout() {
    return typeof window !== 'undefined' ? window.goldenLayoutInstance ?? null : null;
}

/** True on the desktop (Golden Layout) layout; the mobile layout has no mini row. */
export function isDesktopLayout() {
    return Boolean(layout()) && !document.querySelector('.mobile-layout-container');
}

/** The layout's first component item of `componentType`, or null. */
export function componentItem(componentType) {
    const items = layout()?.getAllContentItems?.() ?? [];
    return items.find((it) => it.isComponent && it.componentType === componentType) ?? null;
}

/**
 * The panel UI object of a component item. Golden Layout calls the panel factory as a plain function, so it
 * keeps nothing for us; panelManager records every panel in app/core/panelUiRegistry.js.
 */
export function panelOf(item) {
    return getPanelUi(item?.container);
}

/** Is `item` (a component) in a mini stack? */
export function inMiniRow(item) {
    return isMiniStack(item?.parentItem);
}

const COLUMN = Object.freeze({ middle: 2, right: 3 });

/** The middle or right column's item (a stack, or the column a mini row already made), or null. */
function columnItem(where = 'middle') {
    const root = layout()?.rootItem;
    if (!root) return null;
    if (!root.isRow) return root;
    const kids = root.contentItems;
    return kids[columnIndex(COLUMN[where], kids.length)] ?? null;
}

/** The column the mini row lives in, making it (by wrapping the column's stack) when it does not exist yet. */
function ensureColumn(where) {
    const lm = layout();
    const item = columnItem(where);
    return lm && item ? ensureColumnAround(lm, item) : null;
}

function newMiniStack(column, componentType, locked, index) {
    const lm = layout();
    const config = ResolvedStackItemConfig.createDefault();
    config.id = `${MINI_STACK_PREFIX}${componentType}`;
    if (locked) {
        config.header = { show: false, popout: false, close: false, maximise: false, minimise: false, tabDropdown: false };
    }
    const stack = lm.createAndInitContentItem(config, column);
    column.addChild(stack, index, true);
    // ⛔ Sizes in PERCENT before anything resizes (as tutorialLayout's split does): the new stack a small share,
    // the others scaled into the rest.
    const others = column.contentItems.filter((kid) => kid !== stack);
    const total = others.reduce((sum, kid) => sum + (kid.size > 0 ? kid.size : 1), 0);
    for (const kid of others) {
        kid.size = ((100 - NEW_MINI_PERCENT) * (kid.size > 0 ? kid.size : 1)) / total;
        kid.sizeUnit = SizeUnitEnum.Percent;
    }
    stack.size = NEW_MINI_PERCENT;
    stack.sizeUnit = SizeUnitEnum.Percent;
    return stack;
}

/** Index in the mini column after its existing mini stacks (minis stack in the order they arrived). */
function miniInsertIndex(column) {
    let i = 0;
    while (i < column.contentItems.length && isMiniStack(column.contentItems[i])) i++;
    return i;
}

/**
 * The active tab of a column's full stack — what a reconcile puts back in front afterwards: opening
 * a closed panel there (enableModule) makes it the active tab, and moving it on up leaves Golden Layout to
 * pick a fallback tab (the last one), not the one the user was looking at.
 */
export function columnActiveItem(where = 'middle') {
    return firstFullStack(columnItem(where))?.getActiveComponentItem?.() ?? null;
}

/** Bring `item` to the front of its stack again (a no-op when it moved into the mini row or is gone). */
export function reactivate(item) {
    const stack = item?.parentItem;
    if (!stack?.isStack || isMiniStack(stack) || !stack.contentItems.includes(item)) return;
    stack.setActiveComponentItem(item, false);
}

/**
 * Move `item` (a component) into a mini stack of its own at the top of the middle (or right) column. No-op when
 * it is already in one. Returns true when it ends in the mini row.
 */
export function moveToMiniRow(item, { locked, where = 'middle' }) {
    if (!item || !isDesktopLayout()) return false;
    if (inMiniRow(item)) return true;
    const column = ensureColumn(where);
    if (!column) return false;
    const from = item.parentItem;
    const stack = newMiniStack(column, item.componentType, locked, miniInsertIndex(column));
    from.removeChild(item, true);
    stack.addChild(item);
    stack.setActiveComponentItem(item, false);
    column.updateSize(false);
    return true;
}

/**
 * Create a panel that is not open directly in a mini stack of its own. It never passes through the column's tabs, so
 * the tab in front there stays in front. The panel's module must be on. Returns its component item, or null.
 */
export function createInMiniRow(componentType, title, { locked, where = 'middle' }) {
    if (!isDesktopLayout()) return null;
    const column = ensureColumn(where);
    if (!column) return null;
    const stack = newMiniStack(column, componentType, locked, miniInsertIndex(column));
    stack.addItem({ type: 'component', componentType, title });
    column.updateSize(false);
    return stack.contentItems[0] ?? null;
}

/**
 * Move `item` out of the mini row, as the active tab of the middle column's first full stack. Returns true when
 * it moved (or was already outside the mini row).
 */
export function moveToFull(item) {
    if (!item || !isDesktopLayout()) return false;
    if (!inMiniRow(item)) return true;
    const home = firstFullStack(columnItem()) ?? firstFullStack(layout()?.rootItem);
    if (!home) return false;
    item.parentItem.removeChild(item, true);   // empties → removes itself → the column collapses when bare
    home.addChild(item);
    home.setActiveComponentItem(item, false);
    return true;
}

/**
 * Re-create every mini stack whose header does not match `locked`, moving its panel across. A mini panel the
 * user dragged out of the mini row comes back into it when the row is locked.
 */
export function relock(items, { locked, where = 'middle' }) {
    for (const item of items) {
        if (!item) continue;
        const stack = item.parentItem;
        const ok = inMiniRow(item) && stack.headerShow !== undefined && (!stack.headerShow) === locked;
        if (ok) continue;
        if (inMiniRow(item)) {
            const column = stack.parent;
            const index = column.contentItems.indexOf(stack);
            const fresh = newMiniStack(column, item.componentType, locked, index);
            stack.removeChild(item, true);
            fresh.addChild(item);
            fresh.setActiveComponentItem(item, false);
            column.updateSize(false);
        } else if (locked) {
            moveToMiniRow(item, { locked, where });
        }
    }
}

/** Golden Layout's own gap between the children of `parent`, as it was before `setNoSize` changed it. */
const ownGap = new WeakMap();

/**
 * Take the gaps beside the size-0 children of a row or column away, and hide those children. Golden Layout counts one
 * gap (`_splitterSize`) per pair of children whatever their size, so the count is spread: n - 1 gaps less the hidden.
 */
function setNoSize(parent, isHidden) {
    const kids = parent.contentItems;
    if (!ownGap.has(parent)) ownGap.set(parent, parent._splitterSize);
    const gaps = kids.length - 1;
    const hidden = kids.filter((kid) => isHidden(kid)).length;
    parent._splitterSize = gaps > 0 ? (ownGap.get(parent) * Math.max(0, gaps - hidden)) / gaps : ownGap.get(parent);
    for (const kid of kids) kid.element?.classList.toggle('mini-strip-hidden', isHidden(kid));
    // The gap after a hidden child, or before it when it is the last one.
    const without = new Set(kids.filter((kid) => isHidden(kid))
        .map((kid) => (kid === kids[gaps] ? kid.element?.previousElementSibling : kid.element?.nextElementSibling)));
    for (const node of parent.element?.children ?? []) {
        if (node.classList.contains('lm_splitter')) node.classList.toggle('mini-strip-hidden', without.has(node));
    }
}

/** Set children's percents; true when one of them really moved. */
function setSizes(kids, sizes) {
    const moved = kids.some((kid, i) => Math.abs((kid.size ?? 0) - sizes[i]) > 0.25
        || (sizes[i] === 0) !== (kid.size === 0) || kid.sizeUnit !== SizeUnitEnum.Percent);
    if (!moved) return false;
    kids.forEach((kid, i) => { kid.size = sizes[i]; kid.sizeUnit = SizeUnitEnum.Percent; });
    return true;
}

/**
 * Size a column's mini stacks to their content. `measure(item)` returns a mini panel's content height in px, or null
 * for a strip that is not shown (no size at all). A stack's header (draggable mode) is added to it.
 * Returns false when the column has no height yet (still loading): call again later.
 */
export function fitColumn(measure, where = 'middle') {
    const column = columnItem(where);
    if (!column?.isColumn) return true;
    const kids = column.contentItems;
    if (!kids.some(isMiniStack)) return true;
    const hidden = new Set();
    const children = kids.map((kid) => {
        if (!isMiniStack(kid)) return { mini: false, size: kid.size };
        const item = kid.contentItems[0];
        const content = item ? measure(item) : 0;
        if (content === null) { hidden.add(kid); return { mini: true, px: 0 }; }
        const headerPx = kid.headerShow ? (kid.header?.element?.offsetHeight ?? 0) : 0;
        return { mini: true, px: Math.ceil(content + headerPx) };
    });
    // With a gap taken away the percents are of more px: first the gaps, then the sizes.
    const gapBefore = column._splitterSize;
    setNoSize(column, (kid) => hidden.has(kid));
    const gaps = column._splitterSize * (kids.length - 1);
    const sizes = fitSizes(children, (column.element?.clientHeight ?? 0) - gaps);
    if (!sizes) return false;
    if (setSizes(kids, sizes) || gapBefore !== column._splitterSize) column.updateSize(false);
    return true;
}

/** The right column's share of the row while it is closed: what it gets back when a panel opens there. */
let closedRightSize = null;

/**
 * ⛓ The right column with every tab closed goes away, as it does with no strip above it: the strip left alone there
 * gets no width, and the other columns take the room. A panel opened there (panelManager puts it under the strip)
 * brings the column back at its old width.
 */
export function fitRightColumnWidth() {
    const root = layout()?.rootItem;
    if (!root?.isRow || root.contentItems.length < 2) return;
    const kids = root.contentItems;
    const right = columnItem('right');
    const empty = firstFullStack(right) === null;
    if (empty === (right.size === 0)) return;
    const others = kids.filter((kid) => kid !== right);
    if (empty) closedRightSize = right.size;
    const size = empty ? 0 : (closedRightSize ?? 100 / kids.length);
    const total = others.reduce((sum, kid) => sum + kid.size, 0);
    setSizes(kids, kids.map((kid) => (kid === right ? size : (kid.size * (100 - size)) / total)));
    // Golden Layout gives every child of a row at least 10 px, by the ROW's minimum: none while a column is closed.
    root.minSize = empty ? 0 : undefined;
    root.minSizeUnit = SizeUnitEnum.Pixel;
    setNoSize(root, (kid) => empty && kid === right);
    root.updateSize(false);
}
