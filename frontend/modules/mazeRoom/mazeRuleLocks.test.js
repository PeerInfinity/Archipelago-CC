/**
 * F8 lab-maze-rule-locks — locks with their own rule (`mazeRuleLocks`): placed, changed on one tile or on all, saved, loaded
 * and played by the ENGINE; every sentence by its exact approved text (⚖ the maintainer 2026-12-22, 21ddceee, item 3).
 */
import { describe, expect, it } from 'vitest';

import { applyEditOp } from './mazeRoomEditor.js';
import { createState, deserializeMazeWorld, step } from './mazeRoomEngine.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';
import { createMazeEditAdapter, mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { engineRulesOf, exportVerdictsOf } from './mazeAtlasDerivation.js';
import { placedRoomPayload } from './mazeLibraryEntry.js';
import { cellsOfObstacle } from './mazeStrikeFeatures.js';
import { RULE_LOCK_TEXTS, namesInRule, plainRule, ruleText } from './mazeRuleLocks.js';
import { applyDirective, applyEditOpToState, labPayload, loadPayload, undoEdit } from './mazeLab.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { isConceptGate } from './mazeConcepts.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { room } from './mazeDerivationStatus.fixture.js';

const has = (item_name, count) => ({ rule: 'Has', args: { item_name, ...(count ? { count } : {}) } });
const and = (...children) => ({ rule: 'And', children });
const or = (...children) => ({ rule: 'Or', children });
const TRUE = { rule: 'True_' };
const FALSE = { rule: 'False_' };
const DEEP = and(has('Sword'), or(has('Shield', 2), has('Wand')));

const side = (sc) => {
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    return sc;
};
const gate = (id, more = {}) => ({ [id]: { id, name: 'G', clear_set_type: 'rule', clear_rule: has('a'), color: '#123456', ...more } });
/** 9x5: a corridor with exit (8,1) behind lock M at (4,1), which also stands at (4,2) and (4,3): a wall of one lock. */
const PAYLOAD = (more = {}, extra = {}) => side(room(['#########', '#P..M...X', '#...M...#', '#...M...#', '#########'],
    { M: { obstacle: 'M' } }, { obstacleLib: gate('M', more), ...extra }));
/** The same with the lock on (4,1) alone, in a one-tile corridor. */
const SINGLE = (more = {}, extra = {}) => side(room(['#########', '#P..M...X', '#########', '#.......#', '#########'],
    { M: { obstacle: 'M' } }, { obstacleLib: gate('M', more), ...extra }));
const EMPTY = (extra = {}) => side(room(['#########', '#P......X', '#########', '#.......#', '#########'], {}, extra));
const load = (p) => deserializeMazeWorld(structuredClone(p));
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
const set = (x, y, rule, more = {}) => ({ op: 'setRuleLock', x, y, rule, ...more });
const ok = (w, op) => { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return r; };
const no = (w, op) => {
    const before = bytes(w);
    const r = applyEditOp(w, op);
    expect([r.ok, r.op]).toEqual([false, null]);
    expect(bytes(w)).toBe(before);
    return r.description;
};
const ruleAt = (w, x, y) => w.obstacleLib[w.obstacles.get(`${x},${y}`)].clear_rule;
/** Does the player get from the entrance to `x` on row 1 with `inv` (a list of items, repeats count)? */
function reaches(w, x, inv) {
    const counts = new Map();
    for (const i of inv) counts.set(i, (counts.get(i) ?? 0) + 1);
    let s = createState(w);
    for (let i = 0; i < w.width; i += 1) s = step(w, s, 'E', counts) ?? s;
    return s.player_pos.x >= x;
}

describe('the sentences (item 3)', () => {
    it('are the approved ones', () => {
        expect([RULE_LOCK_TEXTS.placed(4, 1, 'R'), RULE_LOCK_TEXTS.changed(4, 1, 'R'), RULE_LOCK_TEXTS.changedAll(69, 'R'),
            RULE_LOCK_TEXTS.emptyGroup(), RULE_LOCK_TEXTS.badCount(), RULE_LOCK_TEXTS.otherKind(), RULE_LOCK_TEXTS.isRemembered('L0 flag 1'),
            RULE_LOCK_TEXTS.dependedOn(), RULE_LOCK_TEXTS.oneSided(), RULE_LOCK_TEXTS.ofTile(), RULE_LOCK_TEXTS.onlyTogether()]).toEqual([
            'Placed a lock at (4,1), opened by R.',
            'The lock at (4,1) now opens with R.',
            '69 locks now open with R.',
            'Add at least one item to every "And" and "Or".',
            'A count must be a whole number, 1 or more.',
            'A lock can only use Has, And, Or, True and False.',
            '"L0 flag 1" is already the name of something this room remembers, so it cannot open a lock.',
            "Something else in this room depends on this lock's rule, so it can't be changed here.",
            'This is a one-sided lock. Erase it and place it again to change its item.',
            'This lock belongs to its tile. Erase the tile to remove it.',
            'These tiles share something the room remembers, so they can only be changed together.',
        ]);
    });

    it('a rule in words, and a long one cut with "…"', () => {
        expect(ruleText(DEEP)).toBe('Sword and (Shield x2 or Wand)');
        expect(ruleText(TRUE)).toBe('nothing (always open)');
        expect(ruleText(FALSE)).toBe('nothing at all (never opens)');
        expect(ruleText(or(has('Sword'), and(TRUE, FALSE)))).toBe('Sword or (always and never)');
        expect(ruleText(and(or(has('Sword')), has('Wand')))).toBe('Sword and Wand');
        const long = and(...Array.from({ length: 30 }, (_, i) => has(`Item ${i}`)));
        expect([...ruleText(long)]).toHaveLength(80);
        expect(ruleText(long).endsWith('…')).toBe(true);
        expect(ruleText(and(has('x'.repeat(76)), has('yy')))).toHaveLength(80);
    });
});

describe('a new lock', () => {
    it.each([[has('Sword'), 'Sword'], [DEEP, 'Sword and (Shield x2 or Wand)'], [TRUE, 'nothing (always open)'], [FALSE, 'nothing at all (never opens)']])('%j', (rule, words) => {
        const w = load(EMPTY());
        const r = ok(w, set(4, 1, rule));
        expect(r.description).toBe(`Placed a lock at (4,1), opened by ${words}.`);
        expect(r.op).toEqual({ op: 'setRuleLock', x: 4, y: 1, rule, id: 'rule_lock_1', all: false });
        const again = load(serializeMazeLevel(w));
        for (const inv of [[], ['Sword'], ['Sword', 'Wand'], ['Sword', 'Shield'], ['Sword', 'Shield', 'Shield'], ['Shield', 'Shield', 'Wand']]) {
            expect(reaches(again, 5, inv), inv.join()).toBe(evaluateRuleAgainstInventory(rule, new Map(inv.map((i) => [i, inv.filter((k) => k === i).length]))));
        }
    });

    it('is refused on a taken tile and on a wall, in the older words', () => {
        const w = load(EMPTY());
        expect(no(w, set(1, 1, TRUE))).toBe('Tile already holds an exit, the entrance or an entity; erase it first.');
        expect(no(w, set(0, 0, TRUE))).toBe('Obstacle must be on a floor tile.');
        ok(w, { op: 'setObstacle', x: 3, y: 1, id: 'door_red' });
        expect(no(w, set(3, 1, TRUE))).toBe('Tile already holds an exit, the entrance or an entity; erase it first.');
    });

    it('half-made and foreign rules are refused, at any depth', () => {
        const w = load(EMPTY());
        for (const wrap of [(r) => r, (r) => and(has('Sword'), or(r))]) {
            expect(no(w, set(4, 1, wrap(has(''))))).toBe('Choose the item that opens the lock first.');
            expect(no(w, set(4, 1, wrap(and())))).toBe('Add at least one item to every "And" and "Or".');
            expect(no(w, set(4, 1, wrap(or())))).toBe('Add at least one item to every "And" and "Or".');
            for (const count of [0, -1, 1.5, '2']) {
                expect(no(w, set(4, 1, wrap({ rule: 'Has', args: { item_name: 'a', count } })))).toBe('A count must be a whole number, 1 or more.');
            }
            for (const rule of [{ rule: 'HasAll', args: { item_names: ['a'] } }, { rule: 'CanReachRegion', args: {} }, {}, null]) {
                expect(no(w, set(4, 1, wrap(rule)))).toBe('A lock can only use Has, And, Or, True and False.');
            }
        }
    });

    it('takes no name of a signal or of something the room remembers', () => {
        const w = load(SINGLE({ events: [{ name: 'L0 flag 1' }] }, { buttons: [{ x: 2, y: 3, id: 'b' }, { x: 3, y: 3, id: 'c' }],
            buttonLib: { b: { kind: 'button', holds: 'sw_A0' }, c: { kind: 'button', holds: 'sw_B', latch: { event: 'latched' } } } }));
        expect(no(w, set(5, 1, has('sw_A0')))).toBe('"sw_A0" is already the name of a signal in this room, so it cannot open a lock.');
        for (const n of ['L0 flag 1', 'latched']) {
            expect(no(w, set(5, 1, or(has('a'), has(n))))).toBe(`"${n}" is already the name of something this room remembers, so it cannot open a lock.`);
        }
        for (const more of [{ event: 'plain' }, { opened_by: 'plain' }, { events: ['plain'] }]) {
            expect(no(load(SINGLE(more)), set(5, 1, has('plain')))).toBe('"plain" is already the name of something this room remembers, so it cannot open a lock.');
        }
    });
});

describe('changing a lock', () => {
    it('this tile only: a record of its own, the others keep theirs', () => {
        const w = load(PAYLOAD({ note: 'kept' }));
        const r = ok(w, set(4, 1, has('b', 2)));
        expect(r.description).toBe('The lock at (4,1) now opens with b x2.');
        expect(r.op.id).toBe('rule_lock_1');
        expect(w.obstacleLib.rule_lock_1).toEqual({ ...w.obstacleLib.M, id: 'rule_lock_1', clear_rule: has('b', 2) });
        expect(cellsOfObstacle(w, 'M')).toEqual(['4,2', '4,3']);
        expect(ruleAt(w, 4, 2)).toEqual(has('a'));
        expect([reaches(w, 5, ['a']), reaches(w, 5, ['b']), reaches(w, 5, ['b', 'b'])]).toEqual([false, false, true]);
    });

    it('all of them: the record itself', () => {
        const w = load(PAYLOAD());
        expect(ok(w, set(4, 2, has('Sword'), { all: true })).description).toBe('3 locks now open with Sword.');
        expect(cellsOfObstacle(w, 'M')).toHaveLength(3);
        expect(w.obstacleLib.M.clear_rule).toEqual(has('Sword'));
    });

    it('tile after tile: no record is left that no tile has (a leftover count would still stop the export)', () => {
        const w = load(PAYLOAD({ clear_rule: has('a', 2) }, { buttons: [{ x: 2, y: 2, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } }));
        const refused = () => exportVerdictsOf(serializeMazeLevel(w)).refusals.map((f) => f.feature);
        expect(refused()).toContain('rule_gate');
        for (const y of [1, 2, 3]) ok(w, set(4, y, has(`k${y}`)));
        for (const id of Object.keys(w.obstacleLib).filter((n) => w.obstacleLib[n].clear_rule)) expect(cellsOfObstacle(w, id), id).not.toEqual([]);
        expect(refused()).not.toContain('rule_gate');
    });

    it('a count beside a button is refused by the export, by name; uncounted it is not', () => {
        const w = load(EMPTY({ buttons: [{ x: 2, y: 3, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } }));
        ok(w, set(4, 1, has('a', 2)));
        expect(exportVerdictsOf(serializeMazeLevel(w)).refusals.map((f) => f.feature)).toEqual(['rule_gate']);
        ok(w, set(4, 1, has('a')));
        expect(exportVerdictsOf(serializeMazeLevel(w)).refusals).toEqual([]);
    });

    it('the same rule again changes nothing and says nothing', () => {
        const w = load(PAYLOAD());
        const before = bytes(w);
        expect(ok(w, set(4, 1, has('a', 1))).description).toBe('');
        expect(bytes(w)).toBe(before);
    });

    it('a lock with a picture of its own becomes a plain lock; its other data stays', () => {
        const picture = { concept: 'guardian', placement: 'gate', symbol: 'G', name: 'Guardian', color: '#ff0000', feature: 'concept' };
        const w = load(SINGLE({ ...picture, note: 'kept' }));
        expect(isConceptGate(w.obstacleLib.M)).toBe(true);
        ok(w, set(4, 1, has('b')));
        const e = w.obstacleLib.M;
        expect(isConceptGate(e)).toBe(false);
        expect([e.symbol, e.placement, e.note, e.name]).toEqual([undefined, undefined, 'kept', 'Logic Gate']);
        expect(e.color).not.toBe('#ff0000');
    });

    it('a name the lock\'s rule already has stays allowed; the same name in another lock is refused', () => {
        const w = load(SINGLE({ clear_rule: or(has('flag'), has('a')) }, {}));
        w.obstacleLib = { ...w.obstacleLib, ...gate('N', { events: [{ name: 'flag' }] }) };
        w.obstacles.set('6,1', 'N');
        ok(w, set(4, 1, or(has('flag'), has('b'))));
        expect(ruleAt(w, 4, 1)).toEqual(or(has('flag'), has('b')));
        expect(no(w, set(5, 1, has('flag')))).toMatch(/^"flag" is already the name of something this room remembers/);
    });
});

describe('locks the tool refuses, by property', () => {
    const DEPENDED = "Something else in this room depends on this lock's rule, so it can't be changed here.";
    const inEach = (p) => { for (const all of [false, true]) expect(no(load(p), set(4, 1, has('b'), { all }))).toBe(DEPENDED); };
    it.each([
        ['an event with a rule of its own', { events: [{ name: 'ev', rule: has('a') }] }],
        ['a side that opens by a rule', { events: [{ name: 'ev', probe: 'W', opens_from: { W: true, E: has('c') } }] }],
        ['a rule that names its own event', { clear_rule: or(has('a'), has('ev')), events: [{ name: 'ev' }] }],
        ['memory', { memory: true }],
        ['opened by another event', { opened_by: 'other' }],
    ])('%s', (_what, more) => inEach(SINGLE(more)));

    it('a lock that is also an entry gate', () => {
        inEach(SINGLE({}, { entry_gates: [{ x: 6, y: 1, dir: 'E', gate: 'M' }] }));
    });

    it('controls: a plain event, a side that is just open, and another lock\'s entry gate are no reason', () => {
        for (const p of [SINGLE({ events: [{ name: 'ev' }] }), SINGLE({ events: [{ name: 'ev', probe: 'W', opens_from: { W: true } }] }),
            SINGLE({}, { entry_gates: [{ x: 4, y: 1, dir: 'W', gate: 'door_red' }] })]) {
            const w = load(p);
            const was = structuredClone(w.obstacleLib.M.events);
            ok(w, set(4, 1, has('b')));
            expect(w.obstacleLib.M.events).toEqual(was);
        }
    });

    it('a lab-made one-sided lock, and a lock that belongs to its tile', () => {
        const w = load(EMPTY());
        ok(w, { op: 'setSidedLock', x: 4, y: 1, id: 'lock_1', side: 'W', item: 'Shield' });
        expect(no(w, set(4, 1, has('b')))).toBe('This is a one-sided lock. Erase it and place it again to change its item.');
        const adapter = createMazeEditAdapter({ tileKinds: () => ({ 'my:pool': { base: 'pit', pass: 'needs', needs: 'swim' } }) });
        const placed = adapter.apply(deserializeMazeWorldWithKinds(EMPTY({ itemLib: { 'Progressive Swim': { id: 'Progressive Swim', name: 'Swim' } } })), { op: 'setTileKind', x: 4, y: 1, kind: 'my:pool' });
        expect(placed.ok, placed.description).toBe(true);
        const r = adapter.apply(placed.record, set(4, 1, has('b')));
        expect([r.ok, r.description]).toEqual([false, 'This lock belongs to its tile. Erase the tile to remove it.']);
        const walk = adapter.apply(deserializeMazeWorldWithKinds(EMPTY()), set(4, 1, has('b')));
        expect(walk.ok).toBe(true);
    });
});

describe('a hand rule on a lock (its `covers` names the record)', () => {
    const BUTTON = { buttons: [{ x: 2, y: 2, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } };
    const handRule = (id, n = 0) => ({ id: `h${n}`, at: { x: 4, y: 2 - n }, opens_from: null, covers: [{ lib: 'obstacleLib', id }], rule: has('a') });
    /** The room as a CLOSE writes it: its hand rules are the set's, untouched by an edit of the room. */
    const verdicts = (w, ...ids) => exportVerdictsOf({ ...serializeMazeLevel(w), hand_rules: ids.map(handRule) });
    const refused = (w, ...ids) => verdicts(w, ...ids).refusals.map((f) => f.feature);

    it('one tile of a covered lock changed: that tile is not covered, so the export is refused by name until a hand rule covers it too', () => {
        for (const rule of [has('b'), has('b', 2)]) {
            const w = load(PAYLOAD({ clear_rule: has('a', 2) }, BUTTON));
            expect(refused(w, 'M')).toEqual([]);
            ok(w, set(4, 1, rule));
            expect(refused(w, 'M')).toEqual(['rule_gate']);
            expect(refused(w, 'M', 'rule_lock_1')).toEqual([]);
            expect(verdicts(w, 'M', 'rule_lock_1').hand.used).toContain('h0'); // the others are still the first one's
        }
        const all = load(PAYLOAD({ clear_rule: has('a', 2) }, BUTTON));
        ok(all, set(4, 1, has('b', 2), { all: true }));
        expect(refused(all, 'M')).toEqual([]); // the record itself changed, and stays covered
    });

    it('the covered lock itself gone with its last tile: the export is refused, and names the hand rule', () => {
        const w = load(EMPTY(BUTTON));
        ok(w, set(4, 1, has('a', 2)));
        expect(refused(w, 'rule_lock_1')).toEqual([]);
        ok(w, { op: 'clearEntity', x: 4, y: 1, thingsFirst: true });
        const [only, ...more] = verdicts(w, 'rule_lock_1').refusals;
        expect([only.feature, more]).toEqual(['hand_rules', []]);
        expect(only.detail).toContain('hand rule "h0" covers {"lib":"obstacleLib","id":"rule_lock_1"}, which the room does not hold');
    });
});

describe('with copy, paste, erase and UNDO', () => {
    const session = (p) => createEditSession(mazeEditAdapter, load(p));
    const paste = (s, x, y) => s.apply(rectPasteOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, s.record(), { x: 4, y: 1, w: 1, h: 1 }), x, y));

    it('a pasted lock with an event is changed together with its original, never two records with one event', () => {
        const s = session(SINGLE({ events: [{ name: 'ev' }] }));
        expect(paste(s, 6, 1).ok).toBe(true);
        const r = s.apply(set(6, 1, has('b')));
        expect([r.ok, r.description]).toEqual([false, 'These tiles share something the room remembers, so they can only be changed together.']);
        expect(s.apply(set(6, 1, has('b'), { all: true })).description).toBe('2 locks now open with b.');
        const carriers = Object.values(s.record().obstacleLib).filter((e) => e.events?.some((v) => v.name === 'ev'));
        expect(carriers).toHaveLength(1);
        expect(ruleAt(s.record(), 4, 1)).toEqual(has('b'));
    });

    it('one press is one UNDO, which brings the old record back; REDO the same id', () => {
        for (const all of [false, true]) {
            const s = session(PAYLOAD());
            const before = bytes(s.record());
            s.apply(set(4, 1, has('b'), { all }));
            const after = bytes(s.record());
            expect(after).not.toBe(before);
            s.undo();
            expect(bytes(s.record())).toBe(before);
            s.redo();
            expect(bytes(s.record())).toBe(after);
        }
    });

    it('a lock the tool made takes its record along when it is erased or painted over; a moved one keeps it', () => {
        const s = session(EMPTY());
        s.apply(set(4, 1, has('a', 2)));
        paste(s, 5, 1);
        expect(cellsOfObstacle(s.record(), 'rule_lock_1')).toHaveLength(2);
        s.apply({ op: 'clearEntity', x: 5, y: 1, thingsFirst: true });
        expect(s.record().obstacleLib.rule_lock_1).toBeDefined();
        const moved = s.apply(rectMoveOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, s.record(), { x: 4, y: 1, w: 1, h: 1 }), { x: 4, y: 1 }, 6, 1));
        expect(moved.ok, moved.description).toBe(true);
        expect(ruleAt(s.record(), 6, 1)).toEqual(has('a', 2));
        s.apply({ op: 'setObstacle', x: 6, y: 1, id: 'door_red' });
        expect(s.record().obstacleLib.rule_lock_1).toBeUndefined();
        s.undo();
        s.apply({ op: 'clearEntity', x: 6, y: 1, thingsFirst: true });
        expect(s.record().obstacleLib.rule_lock_1).toBeUndefined();
        s.undo();
        expect(ruleAt(s.record(), 6, 1)).toEqual(has('a', 2));
    });

    it.each([
        ['Paint', () => ({ op: 'setTile', x: 4, y: 1, tile: 'wall' })],
        ['another obstacle', () => ({ op: 'setObstacle', x: 4, y: 1, id: 'door_red' })],
        ['a pasted tile', (s) => rectPasteOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, s.record(), { x: 2, y: 3, w: 1, h: 1 }), 4, 1, { replace: true })],
    ])('covered by %s the record goes too, and UNDO brings it back', (_what, op) => {
        const s = session(EMPTY());
        s.apply(set(4, 1, has('a', 2)));
        const before = bytes(s.record());
        const r = s.apply(op(s));
        if (r.ok) {
            expect(s.record().obstacles.get('4,1')).not.toBe('rule_lock_1');
            expect(s.record().obstacleLib.rule_lock_1).toBeUndefined();
            s.undo();
        }
        expect(bytes(s.record())).toBe(before);
    });

    it('a new id never meets a name the room already has, also of a record no tile has', () => {
        const w = load(SINGLE());
        w.obstacleLib = { ...w.obstacleLib, ...gate('rule_lock_0'), ...gate('rule_lock_1'), ...gate('rule_lock_3') };
        const was = structuredClone(w.obstacleLib);
        expect(ok(w, set(5, 1, has('b'))).op.id).toBe('rule_lock_2');
        expect(ok(w, set(6, 1, has('b'), { id: 'rule_lock_3' })).op.id).toBe('rule_lock_4');
        for (const id of Object.keys(was)) expect(w.obstacleLib[id]).toEqual(was[id]);
    });

    it('it stays while an entry gate names it; a lock that came with the room leaves its record, as before', () => {
        const w = load(SINGLE());
        ok(w, set(6, 1, has('b')));
        ok(w, { op: 'setEntryGate', x: 2, y: 1, dir: 'E', gate: 'rule_lock_1' });
        ok(w, { op: 'clearEntity', x: 6, y: 1, thingsFirst: true });
        ok(w, { op: 'clearEntity', x: 4, y: 1, thingsFirst: true });
        expect(Object.keys(w.obstacleLib)).toEqual(expect.arrayContaining(['rule_lock_1', 'M']));
    });

    it('a stroke of new locks gives each tile a record of its own', () => {
        const s = session(EMPTY());
        const r = s.apply({ op: 'group', label: 'stroke', ops: [3, 4, 5].map((x) => set(x, 1, has('a'), { id: 'rule_lock_1' })) });
        expect(r.ok, r.description).toBe(true);
        expect([3, 4, 5].map((x) => s.record().obstacles.get(`${x},1`))).toEqual(['rule_lock_1', 'rule_lock_2', 'rule_lock_3']);
    });

    it('a character on the tile moves aside', () => {
        const p = EMPTY();
        p.things = [{ id: 'c', x: 4, y: 1, kind: 'character', concept: 'my:c', name: 'C', color: '#ffffff', symbol: 'C', description: 'd', says: 's' }];
        const s = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(p));
        expect(s.record().things).toHaveLength(1);
        expect(s.apply(set(4, 1, has('b'))).ok).toBe(true);
        expect(s.record().things).toHaveLength(1);
        expect(s.record().things[0]).not.toMatchObject({ x: 4, y: 1 });
        s.undo();
        expect(s.record().things[0]).toMatchObject({ x: 4, y: 1 });
    });
});

describe('saved and loaded', () => {
    it.each([false, true])('the single-room page: the file holds the op and replays to the same room (all: %s)', (all) => {
        const base = loadPayload({ substrate: 'maze', seed: 1, playable_payload: PAYLOAD() });
        const { state, result } = applyEditOpToState(base, set(4, 1, DEEP, { all }));
        expect(result.ok, result.description).toBe(true);
        const file = JSON.parse(JSON.stringify(labPayload(state)));
        expect(file.edits.map((e) => e.op)).toEqual([{ op: 'setRuleLock', x: 4, y: 1, rule: DEEP, id: all ? 'M' : 'rule_lock_1', all }]);
        const again = loadPayload(file);
        expect(bytes(again.record)).toBe(bytes(state.record));
        const { state: replayed } = applyEditOpToState(base, file.edits[0].op);
        expect(bytes(replayed.record)).toBe(bytes(state.record));
        expect(bytes(undoEdit(state).record)).toBe(bytes(base.record));
    });

    it.each([
        ['one tile, then the others', [set(4, 1, has('b')), set(4, 2, TRUE, { all: true })], [has('b'), TRUE, TRUE]],
        ['all, then one tile', [set(4, 1, has('b'), { all: true }), set(4, 1, TRUE)], [TRUE, has('b'), has('b')]],
        ['one tile twice', [set(4, 1, has('b')), set(4, 1, TRUE)], [TRUE, has('a'), has('a')]],
    ])('a changed rule after an ATTEMPT is the rule the person gave: %s', (_what, ops, want) => {
        let state = loadPayload({ substrate: 'maze', seed: 1, playable_payload: PAYLOAD({}, { items: [{ x: 1, y: 3, id: 'b' }], itemLib: { b: { id: 'b', name: 'b' } } }) });
        for (const op of ops) state = applyEditOpToState(state, op).state;
        for (let i = 0; i < 3; i += 1) state = applyDirective(state, { template: 'wall-segment', params: { ori: 'h', len: 1 } }, i);
        expect(state.directives.some((d) => d.outcome === 'KEPT')).toBe(true);
        expect([1, 2, 3].map((y) => ruleAt(state.record, 4, y))).toEqual(want);
        expect([1, 2, 3].map((y) => ruleAt(loadPayload(JSON.parse(JSON.stringify(labPayload(state)))).record, 4, y))).toEqual(want);
    });

    it.each([false, true])('a set\'s room: CLOSE, open and CLOSE again give the same bytes (all: %s)', (all) => {
        const lib = createSetSession(createMazeSetAdapter(), setRecord({ schema_version: 1, library_id: 't', name: 't', entries: [{ entry_id: 'r0', substrate: 'maze', payload: PAYLOAD() }] }));
        const now = () => lib.record().library.entries[0].payload;
        const s = createEditSession(mazeEditAdapter, load(now()));
        s.apply(set(4, 1, DEEP, { all }));
        closeRoomSession(lib, s, 0);
        const first = JSON.stringify(now());
        const w = load(now());
        expect(ruleAt(w, 4, 1)).toEqual(DEEP);
        expect(ruleAt(w, 4, 2)).toEqual(all ? DEEP : has('a'));
        expect(closeRoomSession(lib, createEditSession(mazeEditAdapter, w), 0).applied).toBe(false);
        expect(JSON.stringify(now())).toBe(first);
    });
});

describe('played: the exported rules are what the room does', () => {
    const lists = (items) => items.reduce((all, [n, max]) => all.flatMap((l) => Array.from({ length: max + 1 }, (_, k) => [...l, ...Array(k).fill(n)])), [[]]);
    const counted = (inv) => new Map(inv.map((i) => [i, inv.filter((k) => k === i).length]));
    it.each([
        ['a path room', {}, DEEP, [['a', 1], ['Sword', 1], ['Shield', 2], ['Wand', 1]]],
        ['a room with a button', { buttons: [{ x: 3, y: 3, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } },
            and(has('Sword'), or(has('Shield'), has('Wand'))), [['a', 1], ['Sword', 1], ['Shield', 1], ['Wand', 1]]],
    ])('%s, for every item list', (_what, extra, rule, axis) => {
        const w = load(SINGLE({}, extra));
        ok(w, set(4, 1, rule));
        const payload = serializeMazeLevel(w);
        const exported = engineRulesOf(payload).exits.get('exit_0');
        const seen = new Set();
        for (const inv of lists(axis)) {
            const opens = evaluateRuleAgainstInventory(exported, counted(inv));
            expect(opens, inv.join()).toBe(reaches(load(payload), 8, inv));
            seen.add(opens);
        }
        expect([...seen].sort()).toEqual([false, true]);
    });
});

describe('placed in a generated world', () => {
    it('the lock keeps its rule and opens by it', () => {
        const w = load(SINGLE());
        ok(w, set(4, 1, DEEP));
        const placed = load(placedRoomPayload(serializeMazeLevel(w)));
        expect(ruleAt(placed, 4, 1)).toEqual(DEEP);
        for (const inv of [['a'], ['Sword'], ['Sword', 'Shield'], ['Sword', 'Shield', 'Shield'], ['Sword', 'Wand']]) {
            expect(reaches(placed, 5, inv), inv.join()).toBe(reaches(w, 5, inv));
        }
    });
});

describe('rules in one spelling', () => {
    it('drops a count of 1 and what the five kinds do not carry, and reads names of older kinds', () => {
        expect(plainRule({ rule: 'And', note: 1, children: [has('a', 1), { rule: 'True_', args: {} }] })).toEqual(and(has('a'), TRUE));
        expect(namesInRule({ rule: 'HasAllCounts', args: { item_counts: { a: 2 } } })).toEqual(['a']);
        expect(namesInRule(or(has('a'), { rule: 'HasAll', args: { item_names: ['b', 'c'] } }))).toEqual(['a', 'b', 'c']);
    });
    it('cloneWorld shares the library, so a change writes a new one', () => {
        const w = load(PAYLOAD());
        const lib = w.obstacleLib;
        const next = cloneWorld(w);
        ok(next, set(4, 1, has('b'), { all: true }));
        expect(w.obstacleLib).toBe(lib);
        expect(lib.M.clear_rule).toEqual(has('a'));
    });
});
