/**
 * The Mobile Layout panel (⚖ the maintainer 2026-12-10/11, liaison-12 uuids 3822ab60, cbab8746, a6381ff3, fb863981 Q2,
 * ebb14898 + 5c0d5f63; slice frontend-mobile-layout-panel). It edits the saved mobile arrangement
 * (app/layout/mobileArrangement.js): the number of tab groups (1–6), which group each panel is in and its order
 * there (select a panel, then ↑ ↓ ← →), the close (×) on the tabs (hidden by default), and Reset to the small default.
 *
 * ⛓ mini-panels-phone1 (⚖ the maintainer 2026-12-24): one row per mini line at the top of the phone's screen (Mana,
 * Checks, Playback Bot): a tick, and ← → for the line's own group; and "only in their own group" for all of them. The
 * miniPanels module says which lines this mode has and which are on; without it there is no such section.
 *
 * On a phone (a live mobile layout on a small preset) a change applies at once: the store's save tells the live
 * layout, which re-groups its tabs. On the desktop it edits the saved arrangement only (nothing on the desktop layout
 * moves) and offers a link to the mobile view.
 *
 * ⛔ No import of panelManager.js / mobileLayoutManager.js (they break the procgen CLIs): the live layout is reached
 * through the store's `getLiveMobileLayout` / `onArrangementSaved` seam.
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { reportStorageWriteFailure } from '../../app/core/storageQuota.js';
import { DEFAULT_LAYOUT_PRESET, MODE_PRESET_PREFIX, isSmallPreset } from '../../app/layout/layoutPresetChoice.js';
import {
    ARRANGEMENT_STORAGE_KEY, MAX_GROUPS, MIN_GROUPS, MOVES, canMove, effectiveGroups, getLiveMobileLayout,
    MINI_LINES, clampMiniGroups, loadArrangement, miniLineGroup, miniOf, movePanel, presetGroups, setGroupCount,
    updateArrangement, withMiniLine,
} from '../../app/layout/mobileArrangement.js';

export const MODULE_ID = 'mobileLayout';
export const COMPONENT_TYPE = 'mobileLayoutPanel';
export const PRESETS_URL = './layout-configs/layout_presets.json';

/**
 * ⚑ EVERY user-visible string of the panel, in one place. ⚖ Approved by the maintainer 2026-12-11 (liaison uuid 79813004,
 * relayed by js-39), pinned byte-exact in mobileLayoutUI.test.js. The module's title and description are in index.js's moduleInfo (the Quick Launch pins read them there).
 */
export const TEXT = Object.freeze({
    help: 'Select a panel, then move it with the arrows.',
    desktop: 'You are using the desktop layout. Changes are saved in this browser only, and apply when this browser shows the mobile layout (for example through Open mobile view). They do not reach your phone or any other device.',
    openMobile: 'Open mobile view',
    groupsLabel: 'Groups:',
    groupHeading: (n) => `Group ${n}`,
    empty: '(empty)',
    noTab: '(no tab)',
    moveUp: 'Move up',
    moveDown: 'Move down',
    moveLeft: 'Move to the previous group',
    moveRight: 'Move to the next group',
    showClose: 'Show close (×) on tabs',
    miniHeading: 'Mini panels: one line each, at the top of the screen',
    miniOwnGroupOnly: 'Show mini panels only in their own group',
    reset: 'Reset to default',
    // ⚖ the maintainer 5ec189a4 Q2 "ASK FIRST": Reset confirms in the panel before acting (wording 2026-12-24, with the mini panels).
    resetConfirm: 'Reset the mobile arrangement and the mini panels to the default? Your changes will be lost. The close (×) setting is kept.',
    resetConfirmYes: 'Reset',
    resetConfirmNo: 'Cancel',
    unreadable: 'The saved mobile arrangement could not be read; showing the default.',
});

/**
 * THE DESKTOP SEAM (⚖ the maintainer 79813004: desktop editing KEPT). True: the desktop edits the saved
 * arrangement (this browser's storage only). False: the desktop shows `TEXT.desktop` and no controls. The one switch.
 */
export const DESKTOP_EDITING = true;

/** The arrow buttons: [move, glyph, title]. */
export const ARROWS = Object.freeze([
    [MOVES.UP, '↑', TEXT.moveUp],
    [MOVES.DOWN, '↓', TEXT.moveDown],
    [MOVES.LEFT, '←', TEXT.moveLeft],
    [MOVES.RIGHT, '→', TEXT.moveRight],
]);

/** The address of the mobile view: this page's address with `layout=mobile`, every other parameter kept. */
export function mobileViewHref(href) {
    const url = new URL(href);
    url.searchParams.set('layout', 'mobile');
    return url.toString();
}

/** The small preset a boot in `mode` loads: `default+<mode>` when it exists, else `default`. */
export function smallPresetIdFor(presets, mode) {
    const modePreset = `${MODE_PRESET_PREFIX}${mode}`;
    return presets && mode && Object.prototype.hasOwnProperty.call(presets, modePreset) ? modePreset : DEFAULT_LAYOUT_PRESET;
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export class MobileLayoutUI {
    constructor(container, componentState) {
        this.container = container;
        this.componentState = componentState || {};
        this.selected = null;
        this.presets = null;
        this.groups = [[]];
        // ⚖ the maintainer 2026-12-13 ("Yes, fix it"; slice mobile-layout-presets-wait): until the presets are loaded
        // the panel's base is one empty group, so every control is off and nothing can be saved.
        this.presetsReady = false;
        this.loading = null;
        this.arrangement = loadArrangement();
        this._buildDom();
        // Drawn at once with the controls off: they come on when refresh() has the presets.
        this.render();
        container?.on?.('destroy', () => this.destroy());
    }

    getRootElement() { return this.rootElement; }

    onMount() {
        return this.refresh();
    }

    onShow() {
        // A failed presets fetch is tried again when the tab is shown (the controls stay off until it loads).
        if (!this.presetsReady) return this.refresh();
        this.render();
    }

    destroy() {
        this.destroyed = true;
    }

    /** The live mobile layout this panel runs in, or null (the desktop). */
    live() {
        return getLiveMobileLayout();
    }

    /** True on a phone whose layout applies the arrangement (a small preset): changes show at once. */
    appliesLive() {
        return Boolean(this.live()?.isInitialized && this.live()?.startsSmall);
    }

    /**
     * Load the presets (the live layout's on a phone; the served file on the desktop), then draw. The controls are
     * enabled only once there are presets (`presetsReady`); a failed fetch leaves them off.
     */
    async refresh() {
        const live = this.live();
        if (live?.layoutPresets) {
            this.presets = live.layoutPresets;
        } else if (!this.presets) {
            this.loading ??= (async () => {
                try {
                    const response = await fetch(PRESETS_URL);
                    return response.ok ? await response.json() : null;
                } catch {
                    return null;
                }
            })();
            const loaded = await this.loading;
            this.loading = null;
            this.presets ??= loaded;
        }
        this.presetsReady = Boolean(this.presets);
        this.render();
    }

    _buildDom() {
        this.rootElement = el('div', 'mobile-layout-panel');
        this.helpEl = el('p', 'mlp-help', TEXT.help);
        this.desktopEl = el('p', 'mlp-desktop', TEXT.desktop);
        this.linkEl = el('a', 'mlp-open-mobile', TEXT.openMobile);
        this.linkEl.target = '_blank';
        this.linkEl.rel = 'noopener';
        this.desktopEl.appendChild(document.createTextNode(' '));
        this.desktopEl.appendChild(this.linkEl);
        this.noticeEl = el('p', 'mlp-unreadable', TEXT.unreadable);

        const countRow = el('label', 'mlp-count');
        countRow.appendChild(document.createTextNode(`${TEXT.groupsLabel} `));
        this.countEl = el('select', 'mlp-count-select');
        for (let n = MIN_GROUPS; n <= MAX_GROUPS; n++) {
            const option = el('option', null, String(n));
            option.value = String(n);
            this.countEl.appendChild(option);
        }
        this.countEl.addEventListener('change', () => this.setCount(Number(this.countEl.value)));
        countRow.appendChild(this.countEl);

        this.arrowsEl = el('div', 'mlp-arrows');
        this.arrowButtons = new Map();
        for (const [move, glyph, title] of ARROWS) {
            const b = el('button', `mlp-move mlp-move-${move}`, glyph);
            b.type = 'button';
            b.title = title;
            b.setAttribute('aria-label', title);
            b.dataset.move = move;
            b.addEventListener('click', () => this.move(move));
            this.arrowButtons.set(move, b);
            this.arrowsEl.appendChild(b);
        }

        this.groupsEl = el('div', 'mlp-groups');

        this.miniEl = el('div', 'mlp-mini');
        this.miniEl.appendChild(el('div', 'mlp-mini-heading', TEXT.miniHeading));
        this.miniRows = new Map(MINI_LINES.map((line) => [line, this._buildMiniRow(line)]));
        const ownRow = el('label', 'mlp-mini-own-group');
        this.ownGroupEl = el('input', 'mlp-mini-own-group-input');
        this.ownGroupEl.type = 'checkbox';
        this.ownGroupEl.addEventListener('change', () => this.setOwnGroupOnly(this.ownGroupEl.checked));
        ownRow.append(this.ownGroupEl, document.createTextNode(` ${TEXT.miniOwnGroupOnly}`));
        this.miniEl.appendChild(ownRow);

        const closeRow = el('label', 'mlp-show-close');
        this.showCloseEl = el('input', 'mlp-show-close-input');
        this.showCloseEl.type = 'checkbox';
        this.showCloseEl.addEventListener('change', () => this.setShowClose(this.showCloseEl.checked));
        closeRow.appendChild(this.showCloseEl);
        closeRow.appendChild(document.createTextNode(` ${TEXT.showClose}`));

        this.resetEl = el('button', 'mlp-reset', TEXT.reset);
        this.resetEl.type = 'button';
        this.resetEl.addEventListener('click', () => this.askReset());

        // ⚖ the maintainer 5ec189a4 Q2: an in-panel confirm (not window.confirm, so the in-app rows can drive it).
        this.confirmEl = el('div', 'mlp-reset-confirm');
        this.confirmEl.setAttribute('role', 'alertdialog');
        this.confirmEl.appendChild(el('p', 'mlp-reset-confirm-text', TEXT.resetConfirm));
        this.confirmYesEl = el('button', 'mlp-reset-yes', TEXT.resetConfirmYes);
        this.confirmYesEl.type = 'button';
        this.confirmYesEl.addEventListener('click', () => this.reset());
        this.confirmNoEl = el('button', 'mlp-reset-no', TEXT.resetConfirmNo);
        this.confirmNoEl.type = 'button';
        this.confirmNoEl.addEventListener('click', () => this.cancelReset());
        this.confirmEl.append(this.confirmYesEl, this.confirmNoEl);
        this.confirming = false;

        this.controlsEl = el('div', 'mlp-editor');
        const controls = el('div', 'mlp-controls');
        controls.append(countRow, this.arrowsEl);
        const footer = el('div', 'mlp-footer');
        footer.append(closeRow, this.resetEl);
        this.controlsEl.append(this.helpEl, this.noticeEl, controls, this.groupsEl, this.miniEl, footer, this.confirmEl);
        this.rootElement.append(this.desktopEl, this.controlsEl);
    }

    /** One mini line's row: `☑ Mana ← Group 3 →`. The rows stay, so a pressed arrow keeps the focus. */
    _buildMiniRow(line) {
        const row = el('div', 'mlp-mini-row');
        row.dataset.line = line;
        const label = el('label', 'mlp-mini-tick');
        const tick = el('input', 'mlp-mini-input');
        tick.type = 'checkbox';
        tick.addEventListener('change', () => this.setMiniLine(line, { on: tick.checked }));
        const title = el('span', 'mlp-mini-title');
        label.append(tick, title);
        const group = el('span', 'mlp-mini-group');
        const [left, right] = [[-1, '←', TEXT.moveLeft], [1, '→', TEXT.moveRight]].map(([step, glyph, tooltip]) => {
            const button = el('button', 'mlp-mini-move', glyph);
            button.type = 'button';
            button.title = tooltip;
            button.setAttribute('aria-label', tooltip);
            button.addEventListener('click', () => this.moveMiniLine(line, step));
            return button;
        });
        row.append(label, left, group, right);
        this.miniEl.appendChild(row);
        return { row, tick, title, group, left, right };
    }

    _renderMini(ready) {
        const states = centralRegistry.getPublicFunction?.('miniPanels', 'getPhoneLines')?.() ?? [];
        this.miniEl.hidden = states.length === 0;
        const count = this.groups.length;
        const own = this.ownGroupEl;
        own.disabled = !ready;
        own.checked = miniOf(this.arrangement).ownGroupOnly;
        for (const [line, { row, tick, title, group, left, right }] of this.miniRows) {
            const state = states.find((s) => s.line === line);
            row.hidden = !state;
            const at = miniLineGroup(this.arrangement.mini, line, count);
            title.textContent = ` ${state?.title ?? ''}`;
            tick.checked = state?.on === true;
            tick.disabled = !ready;
            group.textContent = TEXT.groupHeading(at + 1);
            left.disabled = !ready || at === 0;
            right.disabled = !ready || at === count - 1;
        }
    }

    /** The small preset's groups for this page (the live one's on a phone; this mode's on the desktop). */
    baseGroups() {
        const live = this.live();
        const id = live && isSmallPreset(live.activeLayoutId)
            ? live.activeLayoutId
            : smallPresetIdFor(this.presets, typeof window !== 'undefined' ? window.G_currentActiveMode : null);
        return presetGroups(this.presets?.[id] ?? this.presets?.[DEFAULT_LAYOUT_PRESET]);
    }

    /** True when this page has the panel (a mode without it: skipped, its place kept). */
    isVisible(type) {
        const live = this.live();
        if (live?.panels) return live.panels.has(type);
        return centralRegistry.getAllPanelComponents?.()?.has?.(type) === true;
    }

    titleOf(type) {
        const fromLive = this.live()?.panels?.get?.(type)?.title;
        if (fromLive) return fromLive;
        const info = centralRegistry.getAllPanelComponents?.()?.get?.(type)?.moduleInfo;
        return info?.title || info?.name || type;
    }

    /** A phone's open panels the arrangement does not list (each sits at the end of its declared column's group). */
    openExtras() {
        const live = this.live();
        if (!this.appliesLive()) return [];
        const out = [];
        for (let i = 0; i < live.columnCount; i++) out.push(...live.openPanelsOf(i));
        return out;
    }

    render() {
        if (this.destroyed) return;
        this.arrangement = loadArrangement();
        this.groups = effectiveGroups(this.arrangement.groups, this.baseGroups(), this.openExtras(),
            (t) => this.live()?.panels?.get(t)?.column);
        const visible = (t) => this.isVisible(t);
        if (this.selected && !this.groups.flat().includes(this.selected)) this.selected = null;

        const live = this.live();
        this.desktopEl.hidden = Boolean(live?.isInitialized);
        this.controlsEl.hidden = !live?.isInitialized && !DESKTOP_EDITING;
        const ready = this.presetsReady;
        this.confirmEl.hidden = !this.confirming;
        this.resetEl.disabled = this.confirming || !ready;
        this.countEl.disabled = !ready;
        this.showCloseEl.disabled = !ready;
        if (typeof window !== 'undefined') this.linkEl.href = mobileViewHref(window.location.href);
        this.noticeEl.hidden = this.arrangement.readable !== false;
        this.countEl.value = String(this.groups.length);
        this.showCloseEl.checked = this.arrangement.showClose === true;
        this._renderMini(ready);

        for (const [move, button] of this.arrowButtons) {
            button.disabled = !ready || !this.selected || !canMove(this.groups, this.selected, move, visible);
        }

        this.groupsEl.replaceChildren();
        this.groups.forEach((group, index) => {
            const box = el('div', 'mlp-group');
            box.dataset.group = String(index);
            box.appendChild(el('div', 'mlp-group-heading', TEXT.groupHeading(index + 1)));
            const list = el('ol', 'mlp-group-list');
            const shown = group.filter(visible);
            if (shown.length === 0) list.appendChild(el('li', 'mlp-empty', TEXT.empty));
            for (const type of shown) {
                const item = el('li', 'mlp-item');
                item.dataset.componentType = type;
                item.tabIndex = 0;
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', String(type === this.selected));
                if (type === this.selected) item.classList.add('selected');
                item.appendChild(el('span', 'mlp-item-title', this.titleOf(type)));
                if (this.appliesLive() && !live.isPanelOpen(type)) {
                    item.classList.add('mlp-no-tab');
                    item.appendChild(el('span', 'mlp-item-marker', ` ${TEXT.noTab}`));
                }
                item.addEventListener('click', () => this.select(type));
                item.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        this.select(type);
                    }
                });
                list.appendChild(item);
            }
            box.appendChild(list);
            this.groupsEl.appendChild(box);
        });
    }

    select(type) {
        if (!this.presetsReady) return;
        this.selected = this.selected === type ? null : type;
        this.render();
    }

    /** Save what changed; the other saved fields stay as they are. */
    save(change) {
        updateArrangement(change, {
            onError: (error, value) => reportStorageWriteFailure({ key: ARRANGEMENT_STORAGE_KEY, value, error, owner: 'Mobile Layout' }),
        });
        this.render();
    }

    move(direction) {
        if (!this.presetsReady || !this.selected) return;
        const visible = (t) => this.isVisible(t);
        if (!canMove(this.groups, this.selected, direction, visible)) return;
        this.save({ groups: movePanel(this.groups, this.selected, direction, visible) });
    }

    setCount(count) {
        if (!this.presetsReady) return this.render();
        const groups = setGroupCount(this.groups, count);
        this.save({ groups, mini: clampMiniGroups(this.arrangement.mini, groups.length) });
    }

    setShowClose(on) {
        if (!this.presetsReady) return this.render();
        // The saved groups stay as they are (none stays none: the small default keeps deciding).
        this.save({ showClose: on === true });
    }

    /** One mini line's `on` or `group`. */
    setMiniLine(line, change) {
        if (!this.presetsReady) return this.render();
        this.save({ mini: withMiniLine(this.arrangement.mini, line, change) });
    }

    moveMiniLine(line, step) {
        const group = miniLineGroup(this.arrangement.mini, line, this.groups.length) + step;
        if (group < 0 || group >= this.groups.length) return;
        this.setMiniLine(line, { group });
    }

    setOwnGroupOnly(on) {
        if (!this.presetsReady) return this.render();
        this.save({ mini: { ...miniOf(this.arrangement), ownGroupOnly: on === true } });
    }

    /** Reset asks first (⚖ the maintainer 5ec189a4 Q2): the confirm shows; nothing changes yet. */
    askReset() {
        if (!this.presetsReady) return;
        this.confirming = true;
        this.render();
    }

    cancelReset() {
        this.confirming = false;
        this.render();
    }

    /** The confirm's Reset: no saved groups (the small default decides again), the mini lines too; the × option is kept. */
    reset() {
        if (!this.confirming || !this.presetsReady) return;
        this.confirming = false;
        this.save({ groups: null, mini: null });
    }
}
