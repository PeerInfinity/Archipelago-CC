// mobileArrangement.js - the saved mobile arrangement: how many tab groups the mobile layout has, which group each
// panel is in, its order there, and whether the tabs show their close (×).
//
// ⛓ frontend-mobile-layout-panel (⚖ the maintainer 2026-12-10/11, liaison-12 uuids 3822ab60, cbab8746, a6381ff3, fb863981 Q2,
// ebb14898 + 5c0d5f63; design OK js-39):
// - one arrangement for every mode, saved in localStorage (`mobileLayout_arrangement`);
// - 1–6 groups; lowering the count moves the removed groups' panels, in order, to the end of the last remaining group;
// - a panel not in the arrangement goes where the mobile layout places an unlisted panel (after its `mobileAfter`
//   anchor, else the end of the group its declared column names, `declaredGroupIndex`); a panel missing from a
//   page (a mode without it) is skipped but KEEPS its saved place;
// - Reset → no saved groups: the boot's small default decides the grouping again (the × option is kept);
// - the close (×) on the tabs is HIDDEN by default (ebb14898 + 5c0d5f63, reversing 457ffd2f).
// ⛓ mini-panels-phone1 (⚖ the maintainer 2026-12-24): the mini lines at the top of the phone's screen (Mana, Checks,
// Playback Bot; miniPanels/phoneLines.js draws them) are kept here too: which are on, each line's own group, and
// whether they show only there. Reset puts them back with the groups.
//
// ⛔ IMPORTS NOTHING (pure, no DOM): the Mobile Layout panel (a module) and mobileLayoutManager.js (app/core) share it.
// Module code must not import panelManager.js or mobileLayoutManager.js (that breaks the procgen CLIs); the live
// mobile layout registers itself here (`setLiveMobileLayout`) and hears a save through `onArrangementSaved`.

/** The localStorage key. ⚠ The mobileLayout module's moduleInfo.storage declares it as a literal. */
export const ARRANGEMENT_STORAGE_KEY = 'mobileLayout_arrangement';
export const ARRANGEMENT_VERSION = 1;
export const MIN_GROUPS = 1;
export const MAX_GROUPS = 6;
/** ⚖ ebb14898 + 5c0d5f63: no × until the option is switched on. */
export const SHOW_CLOSE_DEFAULT = false;

/** The middle group: floor(n/2), 0-based (the right-of-centre group for an even n). */
export function middleGroupIndex(groupCount) {
    return Math.floor(Math.max(1, groupCount | 0) / 2);
}

/**
 * The group an unlisted panel joins, from its module's declared desktop column (`moduleInfo.column`): 1 (left) → the
 * first group, 3 (right) → the last, 2 → the middle; no declared column, or any other value → the middle.
 * ⚖ the maintainer 2026-12-15 ("Mobile uses declared column", "All 37", "Yes, every mode").
 */
export function declaredGroupIndex(column, groupCount) {
    if (column === 1) return 0;
    if (column === 3) return Math.max(1, groupCount | 0) - 1;
    return middleGroupIndex(groupCount);
}

/** The default arrangement: no saved groups, the × hidden, the mini lines as they start. */
export function defaultArrangement() {
    return { groups: null, showClose: SHOW_CLOSE_DEFAULT, mini: null };
}

// ── the mini lines ───────────────────────────────────────────────────────

/** The mini lines, in the order they show (⚖ the maintainer 2026-12-24: a fixed order). */
export const MINI_LINES = Object.freeze(['mana', 'checks', 'bot']);

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isGroupIndex = (value) => Number.isInteger(value) && value >= 0 && value < MAX_GROUPS;

/**
 * A stored `mini` value with every field present: `{ mana, checks, bot: { on, group }, ownGroupOnly }`. A line's `on`
 * or `group` is null when the player never set it. A field of the wrong type counts as never set (`readable` false).
 */
function readMini(value) {
    let readable = value == null || isObject(value);
    const source = isObject(value) ? value : {};
    const field = (holder, name, valid) => {
        if (holder[name] == null) return null;
        if (valid(holder[name])) return holder[name];
        readable = false;
        return null;
    };
    const isBoolean = (v) => typeof v === 'boolean';
    const mini = { ownGroupOnly: field(source, 'ownGroupOnly', isBoolean) === true };
    for (const line of MINI_LINES) {
        const own = field(source, line, isObject) ?? {};
        mini[line] = { on: field(own, 'on', isBoolean), group: field(own, 'group', isGroupIndex) };
    }
    return { mini, readable };
}

/** The mini-line settings of an arrangement, every field present (readMini). */
export function miniOf(arrangement) {
    return readMini(arrangement?.mini).mini;
}

/** The settings with one line's fields changed. */
export function withMiniLine(mini, line, change) {
    const full = readMini(mini).mini;
    return { ...full, [line]: { ...full[line], ...change } };
}

/** A line's own group, 0-based: the one set, else Mana the last group and the others the middle one. */
export function miniLineGroup(mini, line, groupCount) {
    const last = Math.max(1, groupCount | 0) - 1;
    const set = readMini(mini).mini[line].group;
    if (set !== null) return Math.min(set, last);
    return line === 'mana' ? last : middleGroupIndex(groupCount);
}

/**
 * The settings after the group count was set to `count`: a line whose set group is gone goes to the last one left, as
 * panels do, and stays there. Null stays null (nothing was set).
 */
export function clampMiniGroups(mini, count) {
    if (mini == null) return null;
    let out = readMini(mini).mini;
    for (const line of MINI_LINES) {
        if (out[line].group !== null && out[line].group >= count) out = withMiniLine(out, line, { group: count - 1 });
    }
    return out;
}

/**
 * Whether a line shows while group `current` is in view. `hasTabs[i]` says whether group i has a tab. With "only in
 * their own group" a line whose own group has no tab shows in the last group that has one (⚖ the maintainer
 * 2026-12-24: "Move it to a group that exists"); nothing is stored, so it goes back by itself.
 */
export function miniLineInView(mini, line, current, hasTabs) {
    if (!readMini(mini).mini.ownGroupOnly || hasTabs.length <= 1) return true;
    const own = miniLineGroup(mini, line, hasTabs.length);
    const shownIn = hasTabs[own] ? own : hasTabs.lastIndexOf(true);
    return shownIn === -1 || shownIn === current;
}

/** True when `groups` is 1–6 arrays of non-empty strings with no panel listed twice. */
export function isValidGroups(groups) {
    if (!Array.isArray(groups) || groups.length < MIN_GROUPS || groups.length > MAX_GROUPS) return false;
    const seen = new Set();
    for (const group of groups) {
        if (!Array.isArray(group)) return false;
        for (const type of group) {
            if (typeof type !== 'string' || type === '' || seen.has(type)) return false;
            seen.add(type);
        }
    }
    return true;
}

/**
 * Read a stored value. Never throws. `readable` is false when there WAS a value and it could not be used (a JSON
 * error, another version, the wrong shape): the default is used then, and the stored value is left as it is until
 * the user changes something.
 * @param {string|null|undefined} raw
 * @returns {{ groups: string[][]|null, showClose: boolean, mini: object|null, readable: boolean }}
 */
export function parseArrangement(raw) {
    const out = { ...defaultArrangement(), readable: true };
    if (raw == null || raw === '') return out;
    let value;
    try {
        value = JSON.parse(raw);
    } catch {
        return { ...out, readable: false };
    }
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== ARRANGEMENT_VERSION) {
        return { ...out, readable: false };
    }
    let readable = true;
    if (value.groups != null) {
        if (isValidGroups(value.groups)) out.groups = value.groups.map((g) => [...g]);
        else readable = false;
    }
    if (value.showClose !== undefined) {
        if (typeof value.showClose === 'boolean') out.showClose = value.showClose;
        else readable = false;
    }
    if (value.mini != null) {
        const read = readMini(value.mini);
        out.mini = read.mini;
        readable &&= read.readable;
    }
    return { ...out, readable };
}

/** The text stored for an arrangement. */
export function serializeArrangement({ groups = null, showClose = SHOW_CLOSE_DEFAULT, mini = null } = {}) {
    return JSON.stringify({
        version: ARRANGEMENT_VERSION,
        groups: groups ? groups.map((g) => [...g]) : null,
        showClose: showClose === true,
        ...(mini == null ? {} : { mini: readMini(mini).mini }),
    });
}

const defaultStorage = () => {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
        return null;
    }
};

/** The saved arrangement (the default when there is none, or it cannot be read). Never throws. */
export function loadArrangement(storage = defaultStorage()) {
    let raw = null;
    try {
        raw = storage?.getItem?.(ARRANGEMENT_STORAGE_KEY) ?? null;
    } catch {
        raw = null;
    }
    return parseArrangement(raw);
}

const savedListeners = new Set();

/** Hear every save (the live mobile layout re-groups its tabs). Returns the unsubscribe. */
export function onArrangementSaved(fn) {
    savedListeners.add(fn);
    return () => savedListeners.delete(fn);
}

/**
 * Save an arrangement and tell the listeners. Returns false when the write failed (`onError` gets the error; the
 * listeners still hear the arrangement, so a phone applies it for this session).
 */
export function saveArrangement(arrangement, { storage = defaultStorage(), onError = null } = {}) {
    const clean = {
        groups: arrangement?.groups && isValidGroups(arrangement.groups) ? arrangement.groups.map((g) => [...g]) : null,
        showClose: arrangement?.showClose === true,
        mini: arrangement?.mini == null ? null : readMini(arrangement.mini).mini,
    };
    let ok = true;
    try {
        storage?.setItem?.(ARRANGEMENT_STORAGE_KEY, serializeArrangement(clean));
    } catch (error) {
        ok = false;
        try { onError?.(error, serializeArrangement(clean)); } catch { /* the reporter must not break a save */ }
    }
    for (const fn of [...savedListeners]) {
        try { fn(clean); } catch { /* one listener must not stop another */ }
    }
    return ok;
}

/** Save `change` (some of `groups`, `showClose`, `mini`) and keep every other saved field as it is. */
export function updateArrangement(change, options = {}) {
    const { groups, showClose, mini } = loadArrangement(options.storage);
    return saveArrangement({ groups, showClose, mini, ...change }, options);
}

const viewListeners = new Set();

/** Hear when the live mobile layout's groups, tabs or group in view may have changed. Returns the unsubscribe. */
export function onLiveGroupsChanged(fn) {
    viewListeners.add(fn);
    return () => viewListeners.delete(fn);
}

/** Called by mobileLayoutManager.js, the only one that knows. */
export function liveGroupsChanged() {
    for (const fn of [...viewListeners]) {
        try { fn(); } catch { /* a line at the top must not stop the tabs */ }
    }
}

let liveLayout = null;

/** Called by mobileLayoutManager.js when it initialises (null on the desktop: no live mobile layout). */
export function setLiveMobileLayout(manager) {
    liveLayout = manager ?? null;
}

/** The live mobile layout of this page, or null (the desktop, a unit test, a CLI). */
export function getLiveMobileLayout() {
    return liveLayout;
}

/** The component types of a layout preset's columns, per column (its stacks' `componentType`s, in order). */
export function presetGroups(preset) {
    const columns = preset?.root?.content;
    if (!Array.isArray(columns) || columns.length === 0) return [[]];
    return columns.map((column) => (column?.content ?? []).map((item) => item?.componentType).filter((t) => typeof t === 'string'));
}

const copy = (groups) => groups.map((g) => [...g]);

/**
 * The group count set to `count` (clamped to 1–6). Lowering moves the removed groups' panels, in order, to the end
 * of the last remaining group; raising adds empty groups at the end.
 */
export function setGroupCount(groups, count) {
    const n = Math.min(MAX_GROUPS, Math.max(MIN_GROUPS, count | 0));
    const out = copy(groups);
    while (out.length < n) out.push([]);
    if (out.length > n) {
        const removed = out.splice(n).flat();
        out[n - 1].push(...removed);
    }
    return out;
}

/** [group, index] of `type`, or null. */
export function locate(groups, type) {
    for (let g = 0; g < groups.length; g++) {
        const i = groups[g].indexOf(type);
        if (i !== -1) return [g, i];
    }
    return null;
}

/** The four moves. `up`/`down`: within the group; `left`/`right`: to the END of the previous/next group. */
export const MOVES = Object.freeze({ UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right' });

/**
 * Whether `type` can move `direction`. `visible(type)` says which entries this page shows (a panel missing here is
 * skipped over: up/down swap with the nearest SHOWN neighbour). Edges, no wrap: up on the group's first shown panel,
 * down on its last, left in the first group, right in the last.
 */
export function canMove(groups, type, direction, visible = () => true) {
    const at = locate(groups, type);
    if (!at) return false;
    const [g, i] = at;
    const group = groups[g];
    switch (direction) {
        case MOVES.UP: return group.slice(0, i).some(visible);
        case MOVES.DOWN: return group.slice(i + 1).some(visible);
        case MOVES.LEFT: return g > 0;
        case MOVES.RIGHT: return g < groups.length - 1;
        default: return false;
    }
}

/** The arrangement after moving `type` one step `direction` (unchanged, as a copy, when it cannot move). */
export function movePanel(groups, type, direction, visible = () => true) {
    const out = copy(groups);
    if (!canMove(groups, type, direction, visible)) return out;
    const [g, i] = locate(out, type);
    const group = out[g];
    if (direction === MOVES.UP || direction === MOVES.DOWN) {
        let j = i;
        do { j += direction === MOVES.UP ? -1 : 1; } while (!visible(group[j]));
        group.splice(i, 1);
        // At j: before the shown neighbour going up; after it going down (removing `type` shifted it to j - 1). The
        // hidden entries between keep their order.
        group.splice(j, 0, type);
        return out;
    }
    group.splice(i, 1);
    out[g + (direction === MOVES.LEFT ? -1 : 1)].push(type);
    return out;
}

/**
 * The groups a page shows: the saved ones, else `base` (the small preset's), plus `extra` types not in them (a
 * phone's open panels the arrangement does not list), in order, each at the end of the group its declared column names
 * (`declaredGroupIndex`, as the live layout places it). Always valid (isValidGroups) for 1–6 groups.
 * @param {string[][]|null} saved
 * @param {string[][]|null} base
 * @param {string[]} [extra]
 * @param {(type: string) => number|undefined} [columnOf] - a panel's declared column (none: the middle group)
 */
export function effectiveGroups(saved, base, extra = [], columnOf = () => undefined) {
    // A panel listed twice (no built-in preset does since procgen-lab-split gave each Procgen Lab its own type, but a
    // base or a save may) is kept at its FIRST place only, so what the panel shows is always a valid arrangement and a move is never dropped by the save's
    // validation.
    const seen = new Set();
    const groups = copy(saved ?? base ?? [[]]).map((g) => g.filter((t) => !seen.has(t) && seen.add(t)));
    if (groups.length === 0) groups.push([]);
    const listed = new Set(groups.flat());
    for (const type of extra) {
        if (!listed.has(type)) {
            groups[declaredGroupIndex(columnOf(type), groups.length)].push(type);
            listed.add(type);
        }
    }
    return groups;
}

/**
 * A panel registered after the columns were built goes back to its SAVED place: in its saved group, before the
 * first panel saved after it that the column has; else at that group's end. Mutates `columns`.
 * @returns {boolean} whether the saved arrangement placed it (false: not in it, or no such column)
 */
export function insertAtSavedPlace(columns, savedGroups, type) {
    const at = savedGroups ? locate(savedGroups, type) : null;
    if (!at || !columns[at[0]]) return false;
    const [g, i] = at;
    const column = columns[g];
    const later = savedGroups[g].slice(i + 1).find((t) => column.includes(t));
    if (later) column.splice(column.indexOf(later), 0, type);
    else column.push(type);
    return true;
}
