/**
 * phoneLines.js — the mini lines at the top of the phone's screen, over whatever tab is open: Mana, Checks and the
 * Playback Bot, in that order (⚖ the maintainer 2026-12-24). The Mobile Layout panel switches them; their settings
 * are part of the saved mobile arrangement (app/layout/mobileArrangement.js), apart from the desktop's switches.
 *
 * A line shows when it is on, when the world has mana (the Mana line), and, with "only in their own group", while its
 * group is in view (miniLineInView). A line that is on but not shown keeps its content: a bot run goes on.
 *
 * ⛓ The Playback Bot's line is the running panel itself, lent by the phone layout (lendPanel): it has no tab
 * meanwhile. ⤢, or anything else that opens the panel, takes it back and switches the line off.
 *
 * ⛓ The strip is put ABOVE the panels and nothing else moves: moving the panels' element would reload a game page.
 * With no line in it, it has no height. A press on it leaves the keyboard focus where it is (the maze's keys).
 */
import {
    MINI_LINES, miniLineInView, miniOf, onLiveGroupsChanged, updateArrangement, withMiniLine,
} from '../../app/layout/mobileArrangement.js';
import { reportStorageWriteFailure } from '../../app/core/storageQuota.js';
import { mountChecksLine } from '../commonUI/checksLine.js';
import { RULES_PENDING_EVENTS } from '../commonUI/rulesPendingNotice.js';
import { ManaPanelUI } from '../manaPanel/manaPanelUI.js';
import { stateManagerProxySingleton } from '../stateManager/index.js';

export const STRIP_CLASS = 'mini-lines';
export const LINE_CLASS = 'mini-line';
export const LINE_TITLES = Object.freeze({ mana: 'Mana', checks: 'Checks', bot: 'Playback Bot' });
/** What the Checks line hears, filed under this module. */
export const PHONE_LINE_EVENTS = Object.freeze(['stateManager:snapshotUpdated', 'stateManager:rulesLoaded', ...RULES_PENDING_EVENTS]);
const MODULES = Object.freeze({ mana: 'manaPanel', checks: 'checksPanel', bot: 'playbackBot' });
const BOT_COMPONENT = 'playbackBotPanel';

/** Every line with its switch. Mana starts on (`manaDefault`: off where tests boot `full`), the others off. */
export function phoneLineStates(arrangement, manaDefault) {
    const mini = miniOf(arrangement);
    return MINI_LINES.map((line) => ({ line, title: LINE_TITLES[line], on: mini[line].on ?? (line === 'mana' && manaDefault) }));
}

export class PhoneLines {
    /**
     * @param {object} deps - `layout`: the live phone layout; `worldHasMana()`; `manaOnByDefault()`; `hasModule(id)`:
     *   this mode has it; `enableModule(id)`: switches it on when it is off. `mountChecks`, `Mana`: for the unit tests.
     */
    constructor({
        layout, bus, worldHasMana, manaOnByDefault, hasModule, enableModule, mountChecks = mountChecksLine, Mana = ManaPanelUI,
    }) {
        Object.assign(this, { layout, bus, worldHasMana, manaOnByDefault, hasModule, enableModule, mountChecks, Mana });
        this.strip = document.createElement('div');
        this.strip.className = STRIP_CLASS;
        this.strip.addEventListener('mousedown', (event) => event.preventDefault(), true);
        this.lines = {};
        for (const line of MINI_LINES) {
            const box = document.createElement('div');
            box.className = `${LINE_CLASS} ${LINE_CLASS}-${line}`;
            box.dataset.line = line;
            box.hidden = true;
            this.strip.appendChild(box);
            this.lines[line] = { box, content: null };
        }
        layout.addTopStrip(this.strip);
        this.off = onLiveGroupsChanged(() => this.refresh());
        this._watchHeight();
    }

    /** Make the strip match the settings, the world and the group in view. Touches only what differs. */
    refresh() {
        const { layout } = this;
        const mini = miniOf(layout.arrangement);
        const hasTabs = Array.from({ length: layout.columnCount }, (_, i) => layout.openPanelsOf(i).length > 0);
        for (const { line, on } of phoneLineStates(layout.arrangement, this.manaOnByDefault())) {
            const entry = this.lines[line];
            const wanted = on && this.hasModule(MODULES[line]);
            if (wanted && !entry.content) this[`_open_${line}`](entry);
            else if (!wanted && entry.content) this[`_close_${line}`](entry);
            const show = wanted && Boolean(entry.content) && (line !== 'mana' || this.worldHasMana())
                && miniLineInView(mini, line, layout.currentColumn, hasTabs);
            if (entry.box.hidden === show) entry.box.hidden = !show;
        }
    }

    _open_mana(entry) {
        entry.content = new this.Mana(null);
        entry.box.appendChild(entry.content.getRootElement());
    }

    _close_mana(entry) {
        entry.content.getRootElement().remove();
        entry.content.destroy();
        entry.content = null;
    }

    _open_checks(entry) {
        const text = document.createElement('div');
        entry.box.appendChild(text);
        entry.content = this.mountChecks(text, { bus: this.bus, stateManager: stateManagerProxySingleton, moduleName: 'miniPanels' });
    }

    _close_checks(entry) {
        entry.content.dispose();
        entry.content.element.remove();
        entry.content = null;
    }

    async _open_bot(entry) {
        if (this.openingBot) return;   // the tab going away refreshes the lines before the loan is done
        this.openingBot = true;
        try { await this._borrowBot(entry); } finally { this.openingBot = false; }
        if (entry.content) this.refresh();
    }

    /** Its module may be switched off, or its panel never made: switched on first, as the desktop does. */
    async _borrowBot(entry) {
        const { layout } = this;
        const front = layout.activePanel;
        await this.enableModule(MODULES.bot);   // opens it as a tab, in front
        if (front && front !== layout.activePanel) layout.showPanel(front);
        const on = phoneLineStates(layout.arrangement, false).find((s) => s.line === 'bot').on;
        const lent = on ? layout.lendPanel(BOT_COMPONENT, () => this._botTakenBack(entry)) : null;
        if (!lent) return;
        entry.content = lent.instance;
        this.botHome = lent.element;
        entry.box.appendChild(lent.instance.getRootElement());
        lent.instance.setMiniMode(true, { onExpand: () => layout.addPanel(BOT_COMPONENT, { focus: true }) });
    }

    /** Switched off: its tab is back, without coming to the front. */
    _close_bot() {
        this.layout.addPanel(BOT_COMPONENT, { focus: false });
    }

    /** The phone layout opens the panel, or destroys it: its content goes back into it, and the line is off. */
    _botTakenBack(entry) {
        const panel = entry.content;
        entry.content = null;
        entry.box.hidden = true;
        panel.setMiniMode(false);
        this.botHome.appendChild(panel.getRootElement());
        const mini = miniOf(this.layout.arrangement);
        if (mini.bot.on) {
            updateArrangement({ mini: withMiniLine(mini, 'bot', { on: false }) }, {
                onError: (error, value) => reportStorageWriteFailure({ key: 'mobileLayout_arrangement', value, error, owner: 'Mobile Layout' }),
            });
        }
    }

    /** The panels are as much lower as the strip is high: the one showing is told, as when the phone is turned. */
    _watchHeight() {
        if (typeof ResizeObserver === 'undefined') return;
        let last = 0;
        this.observer = new ResizeObserver(() => {
            const now = this.strip.offsetHeight;
            if (now === last) return;
            last = now;
            this.layout.handleOrientationChange();
        });
        this.observer.observe(this.strip);
    }
}
