/**
 * actionNodesPanel — the substrate's own panel: every action of the region the player is in, one line each, as a tree.
 *
 * ⚖ the maintainer 2026-12-23/24 (25ae679d "show all the actions of the region", 16b9e22d "one line per action", 11bdc014
 * "A: the tree", "View in Region Graph": "A: yes"). From top to bottom:
 *   - the loop's number and clock, and where the player is;
 *   - "Expand All" / "Collapse All" (the text of every line), "View in Region Graph", the "Completed before" tick box;
 *   - the actions (`panelTree.js`), each with its level where a level changes a price, price, count, and one button that
 *     does what a click on its card does (`nodeClickAction.performNode`): **Queue act** in Loop mode, **Act** outside it;
 *     its arrow opens the card's text;
 *   - "Exits": the moves to other regions, with the same button;
 *   - the answer to the last button, below the list so that it moves no button;
 *   - **Completed before** (AN-TIME-2, AN-TIME-3): every action first performed in an earlier loop, and what led to it.
 *
 * ⛓ NO MORE THAN THE REGION GRAPH. A line is the card's own model (`nodeCardModel` over `nodeCardView`): undiscovered is
 * "???", and an action the graph does not draw is not listed.
 *
 * ⛓ COLOUR AND BUTTON. The colour is the card's (the live state while the queue runs, else the end of the queue). The
 * button is grey by the end of the queue in both cases, where its act would go (`performable`).
 *
 * ⛓ LINES ARE UPDATED IN PLACE. A running queue changes the mana every frame; a line rebuilt between press and release
 * would lose the click. Each line keeps its elements, and the line under the pointer keeps its place on the screen while
 * lines above it grow or shrink (as far as the panel can scroll).
 *
 * The content is a pure function (`actionNodesPanelModel`), so it is tested without a DOM.
 */

import eventBus from '../../app/core/eventBus.js';
import settingsManager from '../../app/core/settingsManager.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { getActionNodesRuntime } from './actionNodesRuntime.js';
import { formatClock } from './actionModel.js';
import { NODE_CARD_REFRESH_EVENTS, nodeCardView } from './nodeCardOverlay.js';
import {
    CHECK_MARK, GOAL_MARK, PERFORM_ALL_LABEL, STATE_STYLE, cardVisibility, loopRecordView, nodeCardModel, renderLoopRecord,
} from './nodeCard.js';
import { performNode, performable } from './nodeClickAction.js';
import { NOT_NOW, SHOWN } from './knownHours.js';
import { NODE_STATES } from './nodeStates.js';
import { actionTree, lineWords, openedWords, openerName } from './panelTree.js';
import { SHOW_COMPLETED_BEFORE_KEY } from './panelSettings.js';

export const ACTION_NODES_PANEL_COMPONENT_TYPE = 'actionNodesPanel';
export const ACTION_NODES_LOAD_REGION_EVENT = 'actionNodes:loadRegion';
export const EXPAND_ALL_LABEL = 'Expand All';
export const COLLAPSE_ALL_LABEL = 'Collapse All';
export const VIEW_IN_GRAPH_LABEL = 'View in Region Graph';
export const COMPLETED_BEFORE_LABEL = 'Completed before';
export const EXITS_LABEL = 'Exits';
const MODULE = 'actionNodes';
const PANEL_ID = 'actionNodesPanel';
const INDENT_PX = 18;

/**
 * The panel's content as data.
 * @param {object} input
 * @param {object} input.runtime
 * @param {object|null} input.view            `nodeCardView(…)`: what the cards show
 * @param {boolean} input.loopMode
 * @param {(id: string) => boolean} [input.canDo]   `performable(…)`: is the button live
 * @param {Set<string>} [input.open]          the opened lines
 * @param {Set<string>} [input.openRecords]   the opened lines whose "completed before" box is open
 * @param {boolean} [input.showCompletedBefore]
 */
export function actionNodesPanelModel({ runtime, view, loopMode, canDo = () => false, open = new Set(),
    openRecords = new Set(), showCompletedBefore = true }) {
    if (!runtime?.isLoaded?.() || !view) return { empty: true, text: 'No ActionNodes node is loaded.' };
    const { model } = view; // as a text may read it (AN-REVEAL-1: held names left out)
    const start = model.nodes[model.startIndex].id;
    const region = model.regioned ? (runtime.liveState().at ?? model.travelStart) : null;
    const visibility = (id) => cardVisibility(model, id, view.isDiscovered);
    const nameOf = openerName(visibility, (id) => model.nodes[model.nodeIx.get(id)]?.name ?? id);
    const lineOf = (id, place) => {
        const payload = view.payloads[id];
        const before = view.completedBefore(id);
        const card = nodeCardModel({
            payload, state: view.states[id], visibility: visibility(id), model,
            checked: !!payload?.location && view.checked(payload.location),
            completedBefore: showCompletedBefore ? before : null,
            loopRecord: openRecords.has(id) ? view.loopRecord(id) : null, recordOpen: openRecords.has(id),
            level: view.level(id), hidden: view.hidden(id) ?? SHOWN,
            needKind: view.needKind?.(id) ?? null,
        });
        if (!card) return null;
        const line = { id, depth: place?.depth ?? 0, under: place?.under ?? null, state: card.state, title: card.title, placeholder: card.placeholder };
        if (card.placeholder) return line;
        const goal = card.goal ? [GOAL_MARK] : [];
        return {
            ...line,
            words: place ? lineWords(place, nameOf) : null,
            level: card.level,
            price: card.mana,
            count: [...goal, ...(card.checked ? [CHECK_MARK] : []), ...(card.used ? [card.used] : [])].join(' '),
            canAct: canDo(id),
            open: open.has(id),
            text: openedText(card, place ? openedWords(place, nameOf) : null,
                card.state === NODE_STATES.NOT_REACHED && (view.hidden(id) ?? SHOWN).after ? NOT_NOW.text : null),
            repeatable: card.repeatable,
            completedBefore: card.completedBefore ?? null,
            recordOpen: !!card.recordOpen,
            record: card.record ?? null,
        };
    };
    const nodes = model.nodes.map((n) => ({ id: n.id, region: n.region, after: n.after.map((set) => set.map((i) => model.nodes[i].id)) }));
    const keptBack = (id) => (view.hidden(id) ?? SHOWN).after || (view.needKind?.(id) ?? null) !== null;
    const lines = actionTree({ nodes, start, region, visibility, keptBack }).map((place) => lineOf(place.id, place)).filter(Boolean);
    const exits = region === null ? [] : model.exits.filter((x) => x.from === region).map((x) => lineOf(x.id, null)).filter(Boolean);
    const openable = [...lines, ...exits].filter((l) => !l.placeholder);
    const completedBefore = runtime.completedBefore();
    return {
        empty: false,
        loopText: loopTextOf(runtime),
        whereText: runtime.placeLine()?.text ?? null,
        // The region's own actions and exits, for "View in Region Graph"; the start too, which stands in its box.
        regionNames: region === null ? null : [
            ...model.nodes.filter((n) => (n.id === start ? model.travelStart : n.region) === region).map((n) => n.id),
            ...model.exits.filter((x) => x.from === region).map((x) => x.id),
        ],
        actLabel: loopMode ? 'Queue act' : 'Act',
        lines,
        exits,
        allOpen: openable.length > 0 && openable.every((l) => l.open),
        showCompletedBefore,
        completedBefore: completedBefore.map((c) => ({ ...c, text: `${c.name} · loop ${c.loop}` })),
        // AN-TIME-3: what led to each of them (kept apart, so the list above stays the runtime's `completedBefore()`).
        loopRecords: Object.fromEntries(completedBefore
            .map((c) => [c.nodeId, loopRecordView(model, runtime.loopRecordOf?.(c.nodeId) ?? null, c.loop)])),
    };
}

/**
 * The opened line's text: the card's lines, what opens the action, and its check: `[{cls, text, unmet}]`. `notNow`: the
 * refusal's word for an action not reached whose opener the case keeps back (its line names no opener).
 */
function openedText(card, after, notNow) {
    const out = [];
    const add = (cls, text) => { if (text) out.push({ cls, text, unmet: card.unmet?.line === cls }); };
    add('window', card.window);
    add('needs', `needs  ${card.needs}`);
    add('gives', `gives  ${card.gives}`);
    add('after', after);
    add('click', card.click);
    add('why', card.unmet?.text ?? notNow);
    add('location', card.location ? `${card.goal ? 'goal' : 'check'}: ${card.location}${card.checked ? ` ${CHECK_MARK}` : ''}` : null);
    return out;
}

/**
 * What the panel says after a press: a refusal, or fewer acts than were left ("perform all remaining", with the plan's
 * reason). A full success says nothing, the line's count shows it; the route's question has its own dialog.
 */
export function spokenAnswer(r) {
    return r.dialog || (r.ok && !r.capped) ? null : (r.text ?? null);
}

/** "Loop 2 · 11:00" (the clock only in a timed world). */
export function loopTextOf(runtime) {
    const m = runtime.model;
    const clock = m?.clock || m?.windowed ? ` · ${formatClock(m, runtime.clock)}` : '';
    return `Loop ${runtime.loopNumber}${clock}`;
}

function el(tag, attrs = {}, text = null, css = '') {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== null) e.textContent = text;
    if (css) e.style.cssText = css;
    return e;
}

const setText = (e, text) => { if (e.textContent !== (text ?? '')) e.textContent = text ?? ''; };
/** Show or hide an element, keeping the `display` it was made with. */
const show = (e, on) => {
    e._shownAs ??= e.style.display;
    e.style.display = on ? e._shownAs : 'none';
};

/** One action's line. Its elements live as long as the line does; `update` changes what differs. */
class ActionLine {
    constructor(id, { onToggle, onAct, onPerformAll, onToggleRecord }) {
        this.id = id;
        this.root = el('div', { class: 'an-line', 'data-node-id': id }, null, 'margin:2px 0;border-left:4px solid;border-radius:2px;');
        const row = el('div', { class: 'an-line__row' }, null, 'display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;padding:3px 5px;');
        this.head = el('div', { class: 'an-line__head' }, null, 'flex:1 1 120px;min-width:0;display:flex;gap:6px;');
        this.arrow = el('span', { class: 'an-line__arrow' }, null, 'flex:none;width:12px;');
        const names = el('span', {}, null, 'min-width:0;overflow-wrap:anywhere;');
        this.title = el('span', { class: 'an-line__title' });
        this.words = el('span', { class: 'an-line__words' }, null, 'opacity:0.7;margin-left:6px;');
        names.append(this.title, this.words);
        this.head.append(this.arrow, names);
        this.head.addEventListener('click', () => { if (!this.model.placeholder) onToggle(id); });
        this.head.addEventListener('keydown', (e) => {
            if (this.model.placeholder || (e.key !== 'Enter' && e.key !== ' ')) return;
            e.preventDefault();
            onToggle(id);
        });
        this.facts = el('div', { class: 'an-line__facts' }, null, 'flex:none;margin-left:auto;display:flex;align-items:center;gap:8px;white-space:nowrap;');
        this.level = el('span', { class: 'an-line__level' }, null, 'min-width:46px;color:#7fbf7f;');
        this.price = el('span', { class: 'an-line__price' }, null, 'min-width:64px;text-align:right;');
        this.count = el('span', { class: 'an-line__count' }, null, 'min-width:40px;text-align:right;');
        this.button = el('button', { type: 'button', class: 'an-act button', 'data-testid': 'an-act', 'data-node-id': id });
        this.button.addEventListener('click', () => onAct(id));
        this.facts.append(this.level, this.price, this.count, this.button);
        row.append(this.head, this.facts);
        this.body = el('div', { class: 'an-line__body' }, null, 'padding:0 5px 5px 23px;overflow-wrap:anywhere;');
        this.text = el('div', { class: 'an-line__text' });
        this.tag = el('div', { class: 'an-line__completed-before', role: 'button', tabindex: '0' }, null, 'color:#9ecbff;font-style:italic;cursor:pointer;');
        this.tag.addEventListener('click', () => onToggleRecord(id));
        this.tag.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onToggleRecord(id);
        });
        this.record = el('div', {});
        this.performAll = el('button', { type: 'button', class: 'an-line__perform-all button', 'data-node-id': id }, PERFORM_ALL_LABEL);
        this.performAll.addEventListener('click', () => onPerformAll(id));
        this.body.append(this.text, this.tag, this.record, this.performAll);
        this.root.append(row, this.body);
        this._drawn = null;
    }

    update(m, actLabel) {
        const now = JSON.stringify([m, actLabel]);
        if (now === this._drawn) return;
        this._drawn = now;
        this.model = m;
        const st = STATE_STYLE[m.state];
        Object.assign(this.root.dataset, { state: m.state, depth: String(m.depth), under: m.under ?? '' });
        this.root.style.marginLeft = `${m.depth * INDENT_PX}px`;
        this.root.style.borderLeftColor = st.border;
        this.root.style.background = st.background;
        this.root.style.color = m.placeholder ? '#999' : '#ddd';
        setText(this.title, m.title);
        setText(this.words, m.words);
        show(this.words, !!m.words);
        const open = !m.placeholder && m.open;
        setText(this.arrow, m.placeholder ? '' : (open ? '▼' : '▶'));
        show(this.arrow, !m.placeholder);
        this.head.style.cursor = m.placeholder ? '' : 'pointer';
        if (m.placeholder) for (const a of ['role', 'tabindex', 'aria-expanded']) this.head.removeAttribute(a);
        else for (const [a, v] of [['role', 'button'], ['tabindex', '0'], ['aria-expanded', String(open)]]) this.head.setAttribute(a, v);
        show(this.facts, !m.placeholder);
        show(this.body, open);
        if (m.placeholder) return;
        setText(this.level, m.level);
        show(this.level, !!m.level);
        setText(this.price, m.price);
        setText(this.count, m.count);
        setText(this.button, actLabel);
        this.button.disabled = !m.canAct;
        this.performAll.disabled = !m.canAct;
        if (!open) return;
        this.text.replaceChildren(...m.text.map((t) => el('div', { class: `an-line__${t.cls}` }, t.text,
            t.unmet || t.cls === 'why' ? 'color:#e0a030;' : '')));
        show(this.tag, !!m.completedBefore);
        setText(this.tag, `${m.completedBefore} ${m.recordOpen ? '▾' : '▸'}`);
        this.tag.setAttribute('aria-expanded', String(m.recordOpen));
        this.record.replaceChildren(...(m.record ? [renderLoopRecord(document, m.record, 'an-line__loop-record')] : []));
        show(this.performAll, m.repeatable);
    }
}

export class ActionNodesPanel {
    constructor(container) {
        this.container = container;
        this.message = null;
        this.open = new Set(); // the opened lines
        this.openRecords = new Set(); // the opened lines whose "completed before" box is open
        this.openEntries = new Set(); // AN-TIME-3: the Completed-before entries left open
        this.showCompletedBefore = true;
        this.lines = new Map(); // id → ActionLine
        this._world = null;
        this._pointed = null; // the line under the pointer
        this._unsubs = [];
        this._build();
        const sub = (ev, fn) => {
            try {
                const off = eventBus.subscribe(ev, fn, MODULE);
                if (typeof off === 'function') this._unsubs.push(off);
            } catch { /* unknown in this module set */ }
        };
        sub(ACTION_NODES_LOAD_REGION_EVENT, () => {
            this.message = null;
            this.refresh();
        });
        for (const ev of NODE_CARD_REFRESH_EVENTS) sub(ev, () => this.refresh());
        sub('stateManager:rawJsonDataLoaded', () => this.refresh());
        sub('settings:changed', ({ key } = {}) => { if (!key || key === '*' || key.startsWith('moduleSettings')) this._loadSetting(); });
        this.container.on?.('destroy', () => this.destroy());
        this._loadSetting();
        this.render();
    }

    getRootElement() {
        return this.root;
    }

    _build() {
        this.root = el('div', { class: 'action-nodes-panel', 'data-testid': 'action-nodes-panel' }, null,
            'padding:8px;font-size:13px;overflow:auto;height:100%;box-sizing:border-box;overflow-anchor:none;');
        this.emptyBox = el('div', { class: 'an-empty' });
        this.content = el('div', {});
        this.loopLine = el('div', { class: 'an-loop', 'data-testid': 'an-loop' }, null, 'opacity:0.75;font-size:11px;');
        this.where = el('div', { class: 'an-where' }, null, 'font-weight:bold;font-size:15px;');
        const tools = el('div', { class: 'an-tools' }, null, 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;');
        this.expandAll = el('button', { type: 'button', class: 'an-expand-all button' }, EXPAND_ALL_LABEL);
        this.expandAll.addEventListener('click', () => this._onExpandAll());
        this.viewInGraph = el('button', { type: 'button', class: 'an-view-in-graph button' }, VIEW_IN_GRAPH_LABEL);
        this.viewInGraph.addEventListener('click', () => { if (this.model?.regionNames) deps().viewInGraph?.(this.model.regionNames); });
        const tick = el('label', { class: 'an-show-completed-before' }, null, 'display:inline-flex;align-items:center;gap:3px;cursor:pointer;');
        this.tick = el('input', { type: 'checkbox' });
        this.tick.addEventListener('change', () => this._onTick(this.tick.checked));
        tick.append(this.tick, el('span', {}, COMPLETED_BEFORE_LABEL));
        tools.append(this.expandAll, this.viewInGraph, tick);
        this.list = el('div', { class: 'an-lines' });
        this.exitsBox = el('div', { class: 'an-exits' });
        this.exitsList = el('div', { class: 'an-exits-lines' });
        this.exitsBox.append(el('div', { class: 'an-exits-title' }, EXITS_LABEL, 'margin-top:6px;'), this.exitsList);
        this.messageBox = el('div', { class: 'an-message' }, null, 'opacity:0.8;margin-top:4px;');
        this.before = el('div', { class: 'an-completed-before', 'data-testid': 'an-completed-before' }, null,
            'border-top:1px solid #444;margin-top:6px;padding-top:4px;');
        this.content.append(this.loopLine, this.where, tools, this.list, this.exitsBox, this.messageBox, this.before);
        this.root.append(this.emptyBox, this.content);
        this.root.addEventListener('pointerover', (e) => { this._pointed = e.target?.closest?.('.an-line') ?? null; });
        this.root.addEventListener('pointerleave', () => { this._pointed = null; });
        this.container.element.appendChild(this.root);
        this._handlers = {
            onToggle: (id) => this._toggle(this.open, id),
            onToggleRecord: (id) => this._toggle(this.openRecords, id),
            onAct: (id) => this._perform(id, 1),
            onPerformAll: (id) => this._perform(id, 'remaining'),
        };
    }

    async _loadSetting() {
        let on = true;
        try { on = (await settingsManager.getSetting(SHOW_COMPLETED_BEFORE_KEY, true)) !== false; } catch { /* the default */ }
        if (on === this.showCompletedBefore) return;
        this.showCompletedBefore = on;
        this.refresh();
    }

    async _onTick(on) {
        this.showCompletedBefore = on;
        this.render();
        try { await settingsManager.updateSetting(SHOW_COMPLETED_BEFORE_KEY, on); }
        catch (e) { console.warn('[actionNodes] could not save a setting', e); }
    }

    /** Redraw once for all the events of one task. */
    refresh() {
        if (this._pending || this._destroyed) return;
        this._pending = true;
        queueMicrotask(() => {
            this._pending = false;
            if (!this._destroyed) this.render();
        });
    }

    render() {
        const d = deps();
        if (d.runtime.model !== this._world) { // another world: nothing of the last one stays
            this._world = d.runtime.model;
            this.message = null;
            for (const set of [this.open, this.openRecords, this.openEntries]) set.clear();
        }
        const m = actionNodesPanelModel({
            runtime: d.runtime,
            view: nodeCardView({ runtime: d.runtime, ...d.viewDeps }),
            loopMode: d.gameState?.()?.isLoopModeActive === true,
            canDo: performable(d),
            open: this.open, openRecords: this.openRecords, showCompletedBefore: this.showCompletedBefore,
        });
        this.model = m;
        show(this.emptyBox, m.empty);
        show(this.content, !m.empty);
        if (m.empty) {
            setText(this.emptyBox, m.text);
            return;
        }
        const pointed = this._pointed?.isConnected ? this._pointed : null;
        const was = pointed?.getBoundingClientRect().top;
        setText(this.loopLine, m.loopText);
        setText(this.where, m.whereText);
        show(this.where, !!m.whereText);
        setText(this.expandAll, m.allOpen ? COLLAPSE_ALL_LABEL : EXPAND_ALL_LABEL);
        show(this.viewInGraph, !!m.regionNames);
        this.tick.checked = m.showCompletedBefore;
        this._drawLines(m);
        setText(this.messageBox, this.message);
        this._drawCompletedBefore(m);
        if (pointed?.isConnected) {
            const moved = pointed.getBoundingClientRect().top - was;
            if (moved) this.root.scrollTop += moved;
        }
    }

    _drawLines(m) {
        const wanted = new Set([...m.lines, ...m.exits].map((l) => l.id));
        for (const [id, line] of this.lines) {
            if (wanted.has(id)) continue;
            line.root.remove();
            this.lines.delete(id);
        }
        const place = (box, models) => models.forEach((l, i) => {
            if (!this.lines.has(l.id)) this.lines.set(l.id, new ActionLine(l.id, this._handlers));
            const line = this.lines.get(l.id);
            line.update(l, m.actLabel);
            if (box.children[i] !== line.root) box.insertBefore(line.root, box.children[i] ?? null);
        });
        place(this.list, m.lines);
        place(this.exitsList, m.exits);
        show(this.exitsBox, m.exits.length > 0);
    }

    /** AN-TIME-2 (⚖ Q6, minimal form): the actions first performed in an earlier loop, each tagged "loop N". */
    _drawCompletedBefore(m) {
        show(this.before, m.showCompletedBefore);
        const now = JSON.stringify([m.showCompletedBefore, m.completedBefore, m.loopRecords]);
        if (now === this._beforeDrawn) return;
        this._beforeDrawn = now;
        this.before.replaceChildren();
        if (!m.showCompletedBefore) return;
        this.before.appendChild(el('div', { class: 'an-completed-before-title' }, `${COMPLETED_BEFORE_LABEL} (${m.completedBefore.length})`));
        if (!m.completedBefore.length) this.before.appendChild(el('div', { class: 'an-completed-before-none' }, 'nothing yet'));
        for (const c of m.completedBefore) {
            const view = m.loopRecords[c.nodeId] ?? null;
            const entry = el('details', { class: 'an-completed-before-entry', 'data-node': c.nodeId, 'data-loop': String(c.loop) });
            if (this.openEntries.has(c.nodeId)) entry.open = true;
            const summary = el('summary', { class: 'an-completed-before-summary' }, c.text, 'cursor:pointer;');
            const latest = view?.sections?.find((x) => x.label === 'latest');
            if (latest) {
                summary.appendChild(el('span', { class: 'an-completed-before-latest' }, `latest loop ${latest.loop}`,
                    'margin-left:4px;border:1px solid #3a5a7a;color:#9ecbff;border-radius:3px;padding:0 4px;font-size:11px;'));
            }
            entry.appendChild(summary);
            if (view) entry.appendChild(renderLoopRecord(document, view, 'an-completed-before-record'));
            entry.addEventListener('toggle', () => {
                if (entry.open) this.openEntries.add(c.nodeId); else this.openEntries.delete(c.nodeId);
            });
            this.before.appendChild(entry);
        }
    }

    _toggle(set, id) {
        if (!set.delete(id)) set.add(id);
        this.render();
    }

    _onExpandAll() {
        if (this.model.allOpen) this.open.clear();
        else for (const l of [...this.model.lines, ...this.model.exits]) if (!l.placeholder) this.open.add(l.id);
        this.render();
    }

    _perform(id, times) {
        const r = performNode(deps(), id, { times, panelId: PANEL_ID });
        this.message = spokenAnswer(r);
        this.render();
    }

    destroy() {
        this._destroyed = true;
        for (const off of this._unsubs) {
            try { off(); } catch { /* ignore */ }
        }
        this._unsubs = [];
    }
}

let _deps = null;
/**
 * What the panel works with (index.js): `nodeClickAction.performNode`'s deps, as a click on the card has them, plus
 * `viewDeps` (`nodeCardView`'s, as the cards have them) and `viewInGraph(regionNames)`.
 */
export function setActionNodesPanelDeps(d) { _deps = d ?? null; }
const deps = () => _deps ?? {
    runtime: getActionNodesRuntime(),
    gameState: () => { try { return getGameStateSingleton(); } catch { return null; } },
};
