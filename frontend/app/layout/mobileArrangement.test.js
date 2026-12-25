/**
 * frontend-mobile-layout-panel (⚖ the maintainer 2026-12-10/11, liaison-12 uuids 3822ab60, cbab8746, a6381ff3, fb863981 Q2,
 * ebb14898 + 5c0d5f63; design OK js-39): the saved mobile arrangement, pure (no DOM).
 *
 * Pinned: the stored shape and its round trip; every unreadable value → the default, never a throw; the × hidden by
 * default; Reset (no saved groups); the four arrows at every edge; the group count 1–6 (lowering → the END of the
 * LAST remaining group, in order; raising → empty groups); the middle group per count (floor(n/2)); a new panel → its
 * declared column's group's end (none declared: the middle); a missing panel keeps its saved place; one arrangement for every mode's preset.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    ARRANGEMENT_STORAGE_KEY, ARRANGEMENT_VERSION, MAX_GROUPS, MIN_GROUPS, MOVES, SHOW_CLOSE_DEFAULT, canMove,
    defaultArrangement, effectiveGroups, getLiveMobileLayout, insertAtSavedPlace, isValidGroups, loadArrangement,
    middleGroupIndex, movePanel, onArrangementSaved, parseArrangement, presetGroups, saveArrangement,
    serializeArrangement, setGroupCount, setLiveMobileLayout, declaredGroupIndex, MINI_LINES, clampMiniGroups,
    miniLineGroup, miniLineInView, miniOf, updateArrangement, withMiniLine,
} from './mobileArrangement.js';

const presets = JSON.parse(readFileSync(new URL('../../layout-configs/layout_presets.json', import.meta.url), 'utf8'));

function memoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        map,
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
    };
}

const G = [['a', 'b', 'c'], ['d', 'e'], ['f']];

describe('the stored value', () => {
    it('the key, the version, and the × hidden by default (⚖ ebb14898 + 5c0d5f63)', () => {
        expect(ARRANGEMENT_STORAGE_KEY).toBe('mobileLayout_arrangement');
        expect(ARRANGEMENT_VERSION).toBe(1);
        expect(SHOW_CLOSE_DEFAULT).toBe(false);
        expect(defaultArrangement()).toEqual({ groups: null, showClose: false, mini: null });
        expect(loadArrangement(memoryStorage())).toEqual({ groups: null, showClose: false, mini: null, readable: true });
    });

    it('save → load round trip (groups and the × option)', () => {
        const storage = memoryStorage();
        expect(saveArrangement({ groups: G, showClose: true }, { storage })).toBe(true);
        expect(JSON.parse(storage.map.get(ARRANGEMENT_STORAGE_KEY))).toEqual({ version: 1, groups: G, showClose: true });
        expect(loadArrangement(storage)).toEqual({ groups: G, showClose: true, mini: null, readable: true });
        saveArrangement({ groups: null, showClose: false }, { storage });
        expect(loadArrangement(storage)).toEqual({ groups: null, showClose: false, mini: null, readable: true });
    });

    const corrupt = [
        ['not JSON', '{oops'],
        ['a number', '7'],
        ['an array', '[]'],
        ['null', 'null'],
        ['another version', JSON.stringify({ version: 2, groups: G, showClose: true })],
        ['no version', JSON.stringify({ groups: G, showClose: true })],
        ['groups not an array', JSON.stringify({ version: 1, groups: 'abc' })],
        ['no groups (0)', JSON.stringify({ version: 1, groups: [] })],
        ['seven groups', JSON.stringify({ version: 1, groups: [[], [], [], [], [], [], []] })],
        ['a panel twice', JSON.stringify({ version: 1, groups: [['a'], ['a']] })],
        ['a non-string panel', JSON.stringify({ version: 1, groups: [['a', 3]] })],
        ['an empty name', JSON.stringify({ version: 1, groups: [['']] })],
        ['a group not an array', JSON.stringify({ version: 1, groups: [['a'], 'b'] })],
    ];
    it.each(corrupt)('%s → the default groups, readable false, no throw', (_label, raw) => {
        const out = parseArrangement(raw);
        expect(out.groups).toBeNull();
        expect(out.readable).toBe(false);
        expect(loadArrangement(memoryStorage({ [ARRANGEMENT_STORAGE_KEY]: raw })).groups).toBeNull();
    });

    it('a bad × value → hidden, readable false; good groups beside it are kept', () => {
        expect(parseArrangement(JSON.stringify({ version: 1, groups: G, showClose: 'yes' }))).toEqual({ groups: G, showClose: false, mini: null, readable: false });
    });

    it('a storage that throws on read or write never throws out', () => {
        const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
        expect(loadArrangement(broken)).toEqual({ groups: null, showClose: false, mini: null, readable: true });
        const errors = [];
        expect(saveArrangement({ groups: G, showClose: true }, { storage: broken, onError: (e) => errors.push(e.message) })).toBe(false);
        expect(errors).toEqual(['full']);
    });

    it('loading never writes (a corrupt value is left as it is until the user changes something)', () => {
        const storage = memoryStorage({ [ARRANGEMENT_STORAGE_KEY]: '{oops' });
        loadArrangement(storage);
        expect(storage.map.get(ARRANGEMENT_STORAGE_KEY)).toBe('{oops');
    });

    it('serialize drops an invalid groups value to null', () => {
        expect(JSON.parse(serializeArrangement({ groups: G }))).toEqual({ version: 1, groups: G, showClose: false });
        const storage = memoryStorage();
        saveArrangement({ groups: [['a'], ['a']], showClose: true }, { storage });
        expect(loadArrangement(storage)).toEqual({ groups: null, showClose: true, mini: null, readable: true });
    });

    it('a save tells its listeners (the live mobile layout), and the seam holds the live layout', () => {
        const heard = [];
        const off = onArrangementSaved((a) => heard.push(a));
        saveArrangement({ groups: G, showClose: true }, { storage: memoryStorage() });
        off();
        saveArrangement({ groups: null }, { storage: memoryStorage() });
        expect(heard).toEqual([{ groups: G, showClose: true, mini: null }]);
        const live = { id: 'live' };
        setLiveMobileLayout(live);
        expect(getLiveMobileLayout()).toBe(live);
        setLiveMobileLayout(null);
        expect(getLiveMobileLayout()).toBeNull();
    });

    it('Reset = no saved groups: the small default decides again; the × option is what the caller passes (kept)', () => {
        const storage = memoryStorage();
        saveArrangement({ groups: G, showClose: true }, { storage });
        saveArrangement({ groups: null, showClose: loadArrangement(storage).showClose }, { storage });
        expect(loadArrangement(storage)).toEqual({ groups: null, showClose: true, mini: null, readable: true });
        // …and the default's groups are the small preset's, not `full`'s.
        expect(effectiveGroups(null, presetGroups(presets.default))).toEqual(presetGroups(presets.default));
        expect(effectiveGroups(null, presetGroups(presets.default))).not.toEqual(presetGroups(presets.full));
    });
});

describe('the four arrows (no wrap)', () => {
    it('↑ / ↓ within the group, disabled at its first / last panel', () => {
        expect(canMove(G, 'a', MOVES.UP)).toBe(false);
        expect(canMove(G, 'c', MOVES.DOWN)).toBe(false);
        expect(movePanel(G, 'b', MOVES.UP)).toEqual([['b', 'a', 'c'], ['d', 'e'], ['f']]);
        expect(movePanel(G, 'b', MOVES.DOWN)).toEqual([['a', 'c', 'b'], ['d', 'e'], ['f']]);
        expect(movePanel(G, 'a', MOVES.UP)).toEqual(G);
        expect(movePanel(G, 'c', MOVES.DOWN)).toEqual(G);
        expect(canMove(G, 'f', MOVES.UP)).toBe(false);
        expect(canMove(G, 'f', MOVES.DOWN)).toBe(false);
    });

    it('← / → to the END of the previous / next group, disabled in the first / last group', () => {
        expect(canMove(G, 'a', MOVES.LEFT)).toBe(false);
        expect(canMove(G, 'f', MOVES.RIGHT)).toBe(false);
        expect(movePanel(G, 'a', MOVES.RIGHT)).toEqual([['b', 'c'], ['d', 'e', 'a'], ['f']]);
        expect(movePanel(G, 'd', MOVES.LEFT)).toEqual([['a', 'b', 'c', 'd'], ['e'], ['f']]);
        expect(movePanel(G, 'f', MOVES.LEFT)).toEqual([['a', 'b', 'c'], ['d', 'e', 'f'], []]);
        // Into and out of an empty group.
        expect(movePanel([['a'], [], ['b']], 'a', MOVES.RIGHT)).toEqual([[], ['a'], ['b']]);
        expect(movePanel(G, 'a', MOVES.LEFT)).toEqual(G);
    });

    it('a move never changes its input', () => {
        const before = JSON.stringify(G);
        movePanel(G, 'b', MOVES.UP);
        movePanel(G, 'b', MOVES.RIGHT);
        setGroupCount(G, 1);
        expect(JSON.stringify(G)).toBe(before);
    });

    it('↑ / ↓ skip a panel this page does not have (it keeps its place among the others)', () => {
        const groups = [['a', 'x', 'b']];
        const visible = (t) => t !== 'x';
        expect(movePanel(groups, 'b', MOVES.UP, visible)).toEqual([['b', 'a', 'x']]);
        expect(movePanel(groups, 'a', MOVES.DOWN, visible)).toEqual([['x', 'b', 'a']]);
        expect(canMove([['x', 'a']], 'a', MOVES.UP, visible)).toBe(false);
        expect(canMove([['a', 'x']], 'a', MOVES.DOWN, visible)).toBe(false);
    });

    it('an unknown panel or direction does not move', () => {
        expect(canMove(G, 'zz', MOVES.UP)).toBe(false);
        expect(canMove(G, 'a', 'sideways')).toBe(false);
        expect(movePanel(G, 'zz', MOVES.RIGHT)).toEqual(G);
    });
});

describe('the group count (1–6)', () => {
    it('the bounds', () => {
        expect([MIN_GROUPS, MAX_GROUPS]).toEqual([1, 6]);
        expect(isValidGroups([[]])).toBe(true);
        expect(isValidGroups([[], [], [], [], [], []])).toBe(true);
        expect(setGroupCount(G, 0)).toHaveLength(1);
        expect(setGroupCount(G, 9)).toHaveLength(6);
    });

    it('raising adds empty groups at the end', () => {
        expect(setGroupCount(G, 5)).toEqual([...G, [], []]);
        expect(setGroupCount(G, 3)).toEqual(G);
    });

    it.each([
        [2, [['a', 'b', 'c'], ['d', 'e', 'f']]],
        [1, [['a', 'b', 'c', 'd', 'e', 'f']]],
    ])('lowering to %i moves the removed groups\' panels, in order, to the END of the LAST remaining group', (n, expected) => {
        expect(setGroupCount(G, n)).toEqual(expected);
    });

    it('lowering 6 → 2 keeps the order of every removed group', () => {
        expect(setGroupCount([['a'], ['b'], ['c'], ['d'], ['e'], ['f']], 2)).toEqual([['a'], ['b', 'c', 'd', 'e', 'f']]);
    });
});

describe('the middle group and a new panel', () => {
    it.each([[1, 0], [2, 1], [3, 1], [4, 2], [5, 2], [6, 3]])('%i groups → the middle is group index %i (floor(n/2))', (n, middle) => {
        expect(middleGroupIndex(n)).toBe(middle);
    });

    it.each([1, 2, 3, 4, 5, 6])('%i groups: declared column 1 → the first, 2 → the middle, 3 → the last; anything else → the middle', (n) => {
        expect(declaredGroupIndex(1, n)).toBe(0);
        expect(declaredGroupIndex(2, n)).toBe(middleGroupIndex(n));
        expect(declaredGroupIndex(3, n)).toBe(n - 1);
        for (const other of [undefined, null, 0, 4, -1, '3', NaN]) expect(declaredGroupIndex(other, n)).toBe(middleGroupIndex(n));
    });

    it.each([1, 2, 3, 4, 5, 6])('%i groups: effectiveGroups puts each extra at the end of its declared column\'s group', (n) => {
        const groups = Array.from({ length: n }, (_, i) => [`p${i}`]);
        const columns = { left: 1, mid: 2, right: 3, p0: 3 };
        const out = effectiveGroups(groups, null, ['left', 'mid', 'right', 'none', 'p0'], (t) => columns[t]);
        const expected = groups.map((g) => [...g]);
        expected[0].push('left');
        expected[middleGroupIndex(n)].push('mid');
        expected[n - 1].push('right');
        expected[middleGroupIndex(n)].push('none');
        // p0 is listed: it keeps its place whatever its column says.
        expect(out).toEqual(expected);
        expect(isValidGroups(out)).toBe(true);
    });

    it.each([1, 2, 3, 4, 5, 6])('%i groups: an undeclared panel not in the arrangement goes to the end of the middle group', (n) => {
        const groups = Array.from({ length: n }, (_, i) => [`p${i}`]);
        const out = effectiveGroups(groups, null, ['p0', 'new1', 'new2']);
        expect(out[middleGroupIndex(n)].slice(-2)).toEqual(['new1', 'new2']);
        expect(out.flat().filter((t) => t === 'p0')).toHaveLength(1);
    });

    it('a missing panel keeps its saved place: it comes back before the first saved-later panel present', () => {
        const saved = [['a', 'x', 'b', 'c'], ['d']];
        const columns = [['a', 'b', 'c'], ['d']];
        expect(insertAtSavedPlace(columns, saved, 'x')).toBe(true);
        expect(columns).toEqual([['a', 'x', 'b', 'c'], ['d']]);
        const sparse = [['a'], ['d']];
        expect(insertAtSavedPlace(sparse, [['a', 'y', 'b']], 'y')).toBe(true);
        expect(sparse).toEqual([['a', 'y'], ['d']]);
        expect(insertAtSavedPlace(columns, saved, 'zz')).toBe(false);
        expect(insertAtSavedPlace(columns, null, 'x')).toBe(false);
    });

    it('one arrangement for every mode: each small preset\'s extra panels join the middle group\'s end', () => {
        const saved = [['clientPanel'], ['regionsPanel', 'quickLaunchPanel'], ['exitsPanel']];
        for (const id of ['default', 'default+loops', 'default+flash']) {
            const all = presetGroups(presets[id]).flat();
            const out = effectiveGroups(saved, presetGroups(presets[id]), all);
            expect(out.slice(0, 1)).toEqual([['clientPanel']]);
            expect(out[2]).toEqual(['exitsPanel']);
            expect(out[1].slice(0, 2)).toEqual(['regionsPanel', 'quickLaunchPanel']);
            expect(new Set(out.flat())).toEqual(new Set([...all, ...saved.flat()]));
        }
    });

    it('the two Procgen Labs are two panels in `full`, each listed once (procgen-lab-split)', () => {
        const types = presetGroups(presets.full).flat();
        expect(types.filter((t) => t === 'mazeProcgenLabPanel')).toHaveLength(1);
        expect(types.filter((t) => t === 'seedlingProcgenLabPanel')).toHaveLength(1);
        expect(types).not.toContain('procgenLabPanel');
        expect(types.indexOf('mazeProcgenLabPanel')).toBeLessThan(types.indexOf('seedlingProcgenLabPanel'));
    });

    it('a panel a base lists twice is shown once, at its first place, so a move off such a base is always saved', () => {
        // No built-in preset lists a type twice any more (procgen-lab-split), so the base is made here.
        const base = presetGroups(presets.full).map((g) => [...g]);
        base[base.length - 1].push(base[0][0]);
        expect(base.flat().filter((t) => t === base[0][0])).toHaveLength(2);
        const shown = effectiveGroups(null, base);
        expect(isValidGroups(shown)).toBe(true);
        expect(shown.flat().filter((t) => t === base[0][0])).toHaveLength(1);
        expect(shown[0][0]).toBe(base[0][0]);
        const storage = memoryStorage();
        saveArrangement({ groups: movePanel(shown, 'tutorialPanel', MOVES.RIGHT), showClose: false }, { storage });
        expect(loadArrangement(storage).groups?.[1]?.at(-1)).toBe('tutorialPanel');
    });

    it('no small preset lists a panel twice (Reset shows exactly its grouping)', () => {
        for (const id of ['default', 'default+loops', 'default+flash']) {
            const all = presetGroups(presets[id]).flat();
            expect([id, new Set(all).size]).toEqual([id, all.length]);
            expect(effectiveGroups(null, presetGroups(presets[id]))).toEqual(presetGroups(presets[id]));
        }
    });

    it('presetGroups reads a preset\'s columns', () => {
        expect(presetGroups(presets.default)[0]).toEqual(['quickLaunchPanel', 'inventoryPanel', 'tutorialPanel', 'mobileLayoutPanel']);
        expect(presetGroups(null)).toEqual([[]]);
    });
});

describe('the mini lines (mini-panels-phone1, ⚖ the maintainer 2026-12-24)', () => {
    const never = { on: null, group: null };
    const DEFAULTS = { mana: never, checks: never, bot: never, ownGroupOnly: false };
    const only = (over) => ({ ...DEFAULTS, ownGroupOnly: true, ...over });
    const T = true; const F = false;

    it('the fixed order, and a save from before the lines loads as it is, with the defaults', () => {
        expect(MINI_LINES).toEqual(['mana', 'checks', 'bot']);
        const old = parseArrangement(JSON.stringify({ version: 1, groups: G, showClose: true }));
        expect(old).toEqual({ groups: G, showClose: true, mini: null, readable: true });
        expect(miniOf(old)).toEqual(DEFAULTS);
    });

    it('settings → storage → the same settings', () => {
        const storage = memoryStorage();
        const mini = { ...withMiniLine(null, 'bot', { on: true, group: 2 }), ownGroupOnly: true };
        saveArrangement({ groups: G, showClose: true, mini }, { storage });
        expect(loadArrangement(storage)).toEqual({ groups: G, showClose: true, mini, readable: true });
        expect(mini).toEqual({ ...DEFAULTS, bot: { on: true, group: 2 }, ownGroupOnly: true });
    });

    it.each([
        ['mini', 'on'], ['mini', []], ['mana', 1], ['mana', { on: 'yes' }], ['mana', { group: 6 }], ['mana', { group: -1 }],
        ['mana', { group: 1.5 }], ['ownGroupOnly', 'yes'],
    ])('a bad %s (%j): the default there, the rest kept, readable false', (name, bad) => {
        const good = { bot: { on: true, group: 1 } };
        const out = parseArrangement(JSON.stringify({ version: 1, groups: G, showClose: true, mini: name === 'mini' ? bad : { ...good, [name]: bad } }));
        expect(out).toMatchObject({ groups: G, showClose: true, readable: false });
        expect(miniOf(out)).toEqual(name === 'mini' ? DEFAULTS : { ...DEFAULTS, bot: good.bot });
    });

    it('a save of one field keeps the others', () => {
        const storage = memoryStorage();
        const mini = withMiniLine(null, 'checks', { on: true });
        updateArrangement({ groups: G }, { storage });
        updateArrangement({ mini }, { storage });
        updateArrangement({ showClose: true }, { storage });
        expect(loadArrangement(storage)).toEqual({ groups: G, showClose: true, mini, readable: true });
        updateArrangement({ groups: null, mini: null }, { storage }); // Reset
        expect(loadArrangement(storage)).toEqual({ groups: null, showClose: true, mini: null, readable: true });
    });

    it('a line never moved: Mana the last group, the others the middle one, for 1 to 6 groups', () => {
        const at = (line) => [1, 2, 3, 4, 5, 6].map((n) => miniLineGroup(null, line, n));
        expect(at('mana')).toEqual([0, 1, 2, 3, 4, 5]);
        expect(at('checks')).toEqual([0, 1, 1, 2, 2, 3]);
        expect(at('bot')).toEqual(at('checks'));
    });

    it('fewer groups: a set group that is gone becomes the last one left, and stays there; never set stays never set', () => {
        const mini = withMiniLine(withMiniLine(null, 'mana', { group: 5 }), 'bot', { group: 0 });
        const fewer = clampMiniGroups(mini, 2);
        expect(fewer).toEqual({ ...DEFAULTS, mana: { on: null, group: 1 }, bot: { on: null, group: 0 } });
        expect(miniLineGroup(clampMiniGroups(fewer, 6), 'mana', 6)).toBe(1);
        expect(clampMiniGroups(null, 1)).toBeNull();
    });

    it('in view: everywhere without the option, and with one group', () => {
        for (const line of MINI_LINES) {
            for (const g of [0, 1, 2]) expect(miniLineInView(null, line, g, [T, T, T])).toBe(true);
            expect(miniLineInView(only(), line, 0, [T])).toBe(true);
        }
    });

    it('in view with the option: its own group only; an own group without tabs → the last group that has some', () => {
        const where = (mini, line, hasTabs) => hasTabs.map((_, g) => miniLineInView(mini, line, g, hasTabs));
        expect(where(only(), 'mana', [T, T, T])).toEqual([F, F, T]);
        expect(where(only(), 'checks', [T, T, T])).toEqual([F, T, F]);
        expect(where(only({ mana: { on: null, group: 0 } }), 'mana', [T, T, T])).toEqual([T, F, F]);
        expect(where(only(), 'mana', [T, T, T, F])).toEqual([F, F, T, F]);
        expect(where(only({ mana: { on: null, group: 0 } }), 'mana', [F, T, T, F])).toEqual([F, F, T, F]);
        expect(where(only(), 'mana', [F, F, F])).toEqual([T, T, T]); // no tab at all: nowhere better
    });
});
