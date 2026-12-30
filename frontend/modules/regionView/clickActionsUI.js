/**
 * ⛓ THE "ON CLICK" STRIP — the shared UI of a panel's click actions (mode-toggle design §4.5, slice CA-S2).
 *
 * ⚖ R2 (named choices), R5 (a Region list and a Location list), R6 (its own collapsible strip at the top of the
 * panel, outside Controls; collapsed, a one-line summary that keeps the ⏸ master switch), user 2026-11-16.
 *
 * It knows NO panel and NO action by name. It renders what `clickActions.js` has registered
 * (`listClickActions(target)`), generically:
 *   - a `toggle` is a checkbox;
 *   - a `choice` is a select per field: `choices` as an array is one select over those values (the setting is the
 *     value); `choices` as `{ field: [values] }` is one select per field (the setting is `{ field: value }`). Each
 *     select's first option is "off" (the setting `false`). Labels come from the descriptor (`label`,
 *     `choiceLabels`, `summary`).
 * A value that is switched off now (`offNow`) says so behind its name, and is grey; the setting is kept.
 * An enabled id with no registered action (its panel is not loaded) is KEPT in the settings and shown greyed out as
 * "(not loaded)"; the strip never drops a key it does not know.
 *
 * MOUNT: `mountClickActionsStrip({ panelId, container, getSettings, saveSettings, targets?, ask?, doc? })`.
 *   - `getSettings()` → the panel's current `clickActions` object (synchronous; the host keeps it in memory);
 *   - `saveSettings(next)` → the host stores `next` (a NEW object; the strip never mutates what it was given);
 *   - `container` gets the strip's root element appended; `doc` defaults to the page's `document`.
 *   - `targets` = the lists the panel shows (default: the maps' Region and Location; Locations: one, Exits: one);
 *   - `ask(text)` → true to go on: how the strip puts an action's question (`confirmChoice`). Default: the page's `confirm`.
 * ⛓ THE BOT'S LINE (PANEL-CLICKS-1): while a setting here sends the bot, a second line says what the bot's own panel says
 * (`Bot: …`), and follows it. Hidden while the bot has nothing to say.
 * → `{ element, render(), tell(text | null), seed(), setExpanded(bool), isExpanded(), destroy() }`. It re-renders on its own when an
 * action is registered or unregistered; the host calls `render()` when the settings change from outside.
 *
 * PER PANEL (CA-S4): the strip lists only the actions offered to `panelId` (`offeredTo`), and shows an action its
 * settings do not name by its `initial(panelId)` (`effectiveValue`), as a click runs it.
 * SEED (CA-S4): `seed()` writes those initial values into the panel's settings ONCE (`withInitialValues`;
 * `saveSettings(next, { seeded: true })`), so after that the stored value decides. The host calls it when its own load
 * has landed (never before: an unloaded host holds the defaults); from then on, a registration seeds the new action.
 */
import {
    listClickActions, activeActions, onClickActionsChanged, getClickAction, isOn, MAP_TARGETS, effectiveValue, withInitialValues,
    getBotSender, sendsBot,
} from './clickActions.js';

/** Class names / data attributes the in-app rows and the tests find the strip's parts by. */
export const STRIP = Object.freeze({
    root: 'click-actions-strip',
    header: 'click-actions-strip-header',
    toggle: 'click-actions-strip-toggle',
    summary: 'click-actions-strip-summary',
    note: 'click-actions-strip-note',
    master: 'click-actions-strip-master',
    body: 'click-actions-strip-body',
    list: 'click-actions-strip-list',
    row: 'click-actions-strip-row',
    unloaded: 'click-actions-strip-unloaded',
    bot: 'click-actions-strip-bot',
    refusal: 'click-actions-strip-refusal',
});

const TARGET_TITLES = Object.freeze({ region: 'Region', location: 'Location', exit: 'Exit' });
const OFF = '';
const NOT_LOADED = '(not loaded)';
const NOT_IN_LOOP_MODE = '(not in Loop mode)';

/** What stands behind an option that is switched off now (`offNow`), with a space before it; '' for any other. */
const offNote = (off) => (off ? ` ${NOT_IN_LOOP_MODE}` : '');

const isLoaded = (desc, value) => desc.choiceLoaded?.(value) !== false;

/** A descriptor's summary text for `value` (on), or null. */
function summaryOf(desc, value) {
    if (!isLoaded(desc, value)) return `${desc.summary(value)} ${NOT_LOADED}`;
    if (typeof desc.summary === 'function') return desc.summary(value) ?? null;
    if (typeof desc.summary === 'string') return desc.summary;
    return desc.label;
}

/**
 * The collapsed one-line summary of `settings` over what is registered now. Pure (exported for the tests and for a
 * host's tooltip). The first list's parts, then each other list's after its name ("location:"). An id that is on but not registered
 * shows as `<id> (not loaded)`. With `panelId`: only the actions offered to that panel, each by its effective value.
 * `targets`: the panel's lists; one list is named without a prefix.
 */
export function summarizeClickActions(settings, panelId = null, { targets = MAP_TARGETS } = {}) {
    if (!settings || typeof settings !== 'object') return 'On click: (no settings)';
    if (settings.enabled === false) return 'On click: ⏸ paused';
    const parts = {};
    for (const target of targets) {
        const wanted = settings[target] ?? {};
        const out = [];
        for (const { desc, value, off } of activeActions(target, panelId, wanted)) {
            const s = summaryOf(desc, value);
            if (s) out.push(`${s}${offNote(off)}`);
        }
        for (const [id, v] of Object.entries(wanted)) {
            if (getClickAction(id) || v === false || v === null || v === undefined) continue;
            out.push(`${id} (not loaded)`);
        }
        parts[target] = out;
    }
    if (targets.length === 1) return `On click: ${parts[targets[0]].join(' · ') || 'nothing'}`;
    const [first, ...rest] = targets;
    const more = rest.filter((t) => parts[t].length).map((t) => ` — ${t}: ${parts[t].join(' · ')}`).join('');
    return `On click: ${parts[first].join(' · ') || 'nothing'}${more}`;
}

/** `settings` with `settings[target][id] = value`, as a new object (nothing else is touched or dropped). */
export function withActionValue(settings, target, id, value) {
    const base = settings && typeof settings === 'object' ? settings : {};
    return { ...base, [target]: { ...(base[target] ?? {}), [id]: value } };
}

/** `settings` with the master switch set, as a new object. */
export function withEnabled(settings, enabled) {
    const base = settings && typeof settings === 'object' ? settings : {};
    return { ...base, enabled: !!enabled };
}

const labelOf = (desc, value) => desc.choiceLabels?.[value] ?? String(value);

export function mountClickActionsStrip({ panelId, container, getSettings, saveSettings, targets = MAP_TARGETS,
    ask = (text) => globalThis.confirm?.(text) !== false, doc = globalThis.document } = {}) {
    if (typeof panelId !== 'string' || !panelId) throw new Error('mountClickActionsStrip: `panelId` is required');
    if (typeof getSettings !== 'function' || typeof saveSettings !== 'function') {
        throw new Error('mountClickActionsStrip: `getSettings` and `saveSettings` are required');
    }
    if (!doc?.createElement) throw new Error('mountClickActionsStrip: no document to build in');

    const el = (tag, cls, text) => {
        const e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    };

    let expanded = false;
    let destroyed = false;
    let seeding = false; // set by the host's first seed(): from then on a registration seeds the new action too

    const root = el('div', STRIP.root);
    root.dataset.panelId = panelId;
    Object.assign(root.style, {
        background: 'rgba(0, 0, 0, 0.7)', color: 'white', fontSize: '12px', padding: '3px 6px',
        borderRadius: '3px', maxWidth: '360px',
    });

    const header = el('div', STRIP.header);
    Object.assign(header.style, { display: 'flex', alignItems: 'center', gap: '6px', userSelect: 'none' });
    const toggle = el('button', STRIP.toggle, '▸');
    toggle.type = 'button';
    toggle.title = 'Show the click options';
    Object.assign(toggle.style, { background: 'none', border: '1px solid #555', color: 'white', padding: '0 5px',
        fontSize: '10px', cursor: 'pointer', borderRadius: '2px' });
    const summary = el('span', STRIP.summary, '');
    Object.assign(summary.style, { flex: '1', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
    const master = el('button', STRIP.master, '⏸');
    master.type = 'button';
    Object.assign(master.style, { background: 'none', border: '1px solid #555', color: 'white', padding: '0 5px',
        fontSize: '11px', cursor: 'pointer', borderRadius: '2px' });
    header.appendChild(toggle);
    header.appendChild(summary);
    header.appendChild(master);

    const body = el('div', STRIP.body);
    Object.assign(body.style, { display: 'none', marginTop: '4px', paddingTop: '4px', borderTop: '1px solid #555' });

    const botLine = el('div', STRIP.bot);
    Object.assign(botLine.style, { display: 'none', marginTop: '2px', overflowWrap: 'anywhere' });

    root.appendChild(header);
    root.appendChild(botLine);
    // What a click in this panel did not do, and why; until the next click or a change here.
    const refusalLine = el('div', STRIP.refusal);
    Object.assign(refusalLine.style, { display: 'none', marginTop: '2px', overflowWrap: 'anywhere' });
    root.appendChild(refusalLine);
    root.appendChild(body);

    let botHeard = null;   // the sender this strip listens to
    let botOff = null;
    function renderBot() {
        if (destroyed) return;
        const sender = getBotSender();
        if (sender !== botHeard) {
            botOff?.();
            botHeard = sender;
            botOff = sender?.onStatusChanged?.(renderBot) ?? null;
        }
        const s = getSettings();
        const says = s?.enabled !== false && sendsBot(s, targets, panelId) ? sender?.status?.() ?? null : null;
        botLine.textContent = says ? `Bot: ${says}` : '';
        botLine.style.display = says ? 'block' : 'none';
    }

    /** Say why the last click did nothing; null takes the line away. */
    function tell(text) {
        refusalLine.textContent = text ?? '';
        refusalLine.style.display = text ? 'block' : 'none';
    }

    const save = (next) => {
        if (destroyed) return;
        saveSettings(next);
        tell(null);
        render();
    };

    /** Write the offered actions' initial values the settings do not name yet, once (see the header). */
    function seed() {
        if (destroyed) return [];
        seeding = true;
        const { settings: next, added } = withInitialValues(panelId, getSettings(), targets);
        if (added.length) saveSettings(next, { seeded: true });
        return added;
    }

    const onToggle = () => setExpanded(!expanded);
    toggle.addEventListener('click', onToggle);
    summary.addEventListener('click', onToggle);
    master.addEventListener('click', () => {
        const s = getSettings();
        save(withEnabled(s, s?.enabled === false));
    });

    function rowFor(target, desc, value, settings) {
        const row = el('div', STRIP.row);
        row.dataset.actionId = desc.id;
        Object.assign(row.style, { margin: '2px 0', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' });
        if (desc.kind === 'toggle') {
            const label = el('label');
            label.style.cursor = 'pointer';
            const box = el('input');
            box.type = 'checkbox';
            box.checked = value === true;
            box.dataset.actionId = desc.id;
            box.addEventListener('change', () => save(withActionValue(getSettings(), target, desc.id, !!box.checked)));
            const off = desc.offNow?.(true, null) ?? null;
            if (off) {
                box.disabled = true;
                Object.assign(label.style, { cursor: 'default', opacity: '0.5' });
            }
            label.appendChild(box);
            label.appendChild(el('span', '', ` ${desc.label}${offNote(off)}`));
            row.appendChild(label);
            if (box.checked && !off && desc.note) {
                const note = el('div', STRIP.note, desc.note);
                Object.assign(note.style, { flexBasis: '100%', opacity: '0.75', marginLeft: '20px' });
                row.appendChild(note);
            }
            return row;
        }
        row.appendChild(el('span', '', `${desc.label}:`));
        const fields = Array.isArray(desc.choices) ? [null] : Object.keys(desc.choices);
        for (const field of fields) {
            const values = field === null ? desc.choices : desc.choices[field];
            const sel = el('select');
            sel.dataset.actionId = desc.id;
            if (field !== null) sel.dataset.field = field;
            const off = el('option', '', desc.offLabel ?? 'off');
            off.value = OFF;
            sel.appendChild(off);
            for (const v of values) {
                if (desc.choiceOffered?.(v, panelId) === false) continue;
                const loaded = isLoaded(desc, v);
                if (!loaded && v !== value) continue;
                const off = desc.offNow?.(field === null ? v : { [field]: v }, null) ?? null;
                const o = el('option', '', loaded ? `${labelOf(desc, v)}${offNote(off)}` : `${labelOf(desc, v)} ${NOT_LOADED}`);
                o.value = String(v);
                if (off) o.disabled = true;
                sel.appendChild(o);
            }
            const current = !isOn(desc, value) ? OFF : (field === null ? value : value?.[field]);
            sel.value = current === undefined || current === null ? OFF : String(current);
            sel.addEventListener('change', () => {
                const picked = sel.value;
                const question = picked === OFF ? null : desc.confirmChoice?.(picked) ?? null;
                if (question && !ask(question)) { render(); return; }
                const now = getSettings()?.[target]?.[desc.id];
                let next;
                if (picked === OFF) next = false;
                else if (field === null) next = picked;
                else {
                    // Only the declared fields: a stale field (a pre-ruling route's `distance`) is dropped here.
                    const prev = now && typeof now === 'object' ? now : {};
                    next = {};
                    for (const f of fields) {
                        const v = f === field ? picked : (prev[f] ?? desc.choices[f][0]);
                        next[f] = v;
                    }
                }
                save(withActionValue(getSettings(), target, desc.id, next));
            });
            row.appendChild(sel);
        }
        return row;
    }

    function unloadedRow(id, value) {
        const row = el('div', `${STRIP.row} ${STRIP.unloaded}`);
        row.dataset.actionId = id;
        Object.assign(row.style, { margin: '2px 0', opacity: '0.5', fontStyle: 'italic' });
        row.title = 'Its panel is not loaded; the setting is kept';
        row.textContent = `${id}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)} (not loaded)`;
        return row;
    }

    function render() {
        if (destroyed) return;
        const settings = getSettings();
        const enabled = settings?.enabled !== false;
        summary.textContent = summarizeClickActions(settings, panelId, { targets });
        summary.title = summary.textContent;
        master.textContent = enabled ? '⏸' : '▶';
        master.title = enabled ? 'Pause every click action (the master switch)' : 'Resume the click actions';
        master.setAttribute?.('aria-pressed', enabled ? 'false' : 'true');
        master.dataset.enabled = enabled ? 'true' : 'false';
        root.style.opacity = enabled ? '1' : '0.75';
        toggle.textContent = expanded ? '▾' : '▸';
        root.dataset.expanded = expanded ? 'true' : 'false';
        body.style.display = expanded ? 'block' : 'none';
        renderBot();
        body.innerHTML = '';
        for (const target of targets) {
            const list = el('div', STRIP.list);
            list.dataset.target = target;
            const title = el('div', '', `${TARGET_TITLES[target]}:`);
            title.style.fontWeight = 'bold';
            list.appendChild(title);
            const wanted = settings?.[target] ?? {};
            const known = new Set();
            for (const desc of listClickActions(target, panelId)) {
                known.add(desc.id);
                list.appendChild(rowFor(target, desc, effectiveValue(desc, panelId, wanted), settings));
            }
            for (const [id, v] of Object.entries(wanted)) {
                if (known.has(id) || getClickAction(id) || v === false || v === null || v === undefined) continue;
                list.appendChild(unloadedRow(id, v));
            }
            body.appendChild(list);
        }
    }

    function setExpanded(on) {
        expanded = !!on;
        render();
    }

    const unsubscribe = onClickActionsChanged(() => {
        if (seeding) seed();
        tell(null);
        render();
    });
    container?.appendChild?.(root);
    render();

    return {
        element: root,
        render,
        tell,
        seed,
        setExpanded,
        isExpanded: () => expanded,
        destroy() {
            if (destroyed) return;
            destroyed = true;
            unsubscribe();
            botOff?.();
            root.parentNode?.removeChild?.(root);
        },
    };
}
