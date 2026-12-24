/** F8 lab-maze-rule-locks — the lab's tool "Lock with a rule": which op a click builds, the draft of a selected lock, the form's words, and the lists beside two brushes (⚖ the maintainer 2026-12-22, 21ddceee). */
import { describe, expect, it } from 'vitest';

import { applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { exportVerdictsOf } from './mazeAtlasDerivation.js';
import { serializeMazeLevel } from './procgenMaze.js';
import { agreementWithPayload, applyEdits, generateStep, generateWithDirectives, labPayload, loadPayload, projectSession, savedLevelOf } from './mazeLab.js';
import { arrive, attemptOn, redoOn, undoOn } from './mazeLabAttemptUndo.js';
import { MECHANISM_TOOLS } from './mazeLabMechanismTools.js';
import { createLabFeatureTool } from './mazeLabFeatureTools.js';
import { PLACES_LABEL, RULE_LOCK_FORM_TEXTS as T, RULE_LOCK_TOOL, createLabRuleLockTool, placesChoices, stillPlaced } from './mazeLabRuleLockTools.js';
import { room } from './mazeDerivationStatus.fixture.js';

const has = (item_name, count) => ({ rule: 'Has', args: { item_name, ...(count ? { count } : {}) } });
const M = (more = {}) => ({ M: { id: 'M', name: 'G', clear_set_type: 'rule', clear_rule: has('a'), color: '#123456', ...more } });
const world = (more = {}, extra = {}) => deserializeMazeWorld(room(['#########', '#P..M..RX', '#...M...#', '#########'],
    { M: { obstacle: 'M' }, R: { obstacle: 'door_red' } }, { obstacleLib: M(more), ...extra }));
const open = (more, extra) => createEditSession(mazeEditAdapter, world(more, extra));
const armed = () => { const t = createLabRuleLockTool(); t.arm(RULE_LOCK_TOOL.kind); return t; };
/** A click of the page: the tool's op, then the session. */
const click = (t, s, x, y) => { const op = t.opAt(s.record(), x, y); return op === null || op.refused ? op : s.apply(op); };
const selected = (more, extra) => { const t = armed(), s = open(more, extra); click(t, s, 4, 1); return { t, s }; };

describe('the approved words (item 1)', () => {
    it('are the approved ones', () => {
        expect([RULE_LOCK_TOOL.label, T.newLock, T.thisLock, T.changeThis, T.changeAll(3), T.cancel, T.shared(3), T.unsaved, PLACES_LABEL]).toEqual([
            'Lock with a rule', 'New lock. It opens with:', 'This lock opens with:', 'Change this tile', 'Change all 3 tiles', 'Cancel',
            '3 tiles share this lock.', 'The lock\'s rule isn\'t saved yet. Press "Change this tile" or "Cancel" first.', 'Places',
        ]);
        expect([T.notAHandRule, T.losesPicture, T.otherSides, T.notExported]).toEqual([
            'This rule opens the lock in the room. A hand rule only changes what the export asks for.',
            'If you change this rule, the lock loses its picture and becomes a plain lock.',
            "From some sides this tile asks for something else. This tool doesn't change that.",
            'The room can be played, but not exported: with a block, button or strike item in the room, a lock can\'t ask for more than one of an item.',
        ]);
    });
});

describe('clicks', () => {
    it('arming goes through F3\'s tool and leaves the other tools unarmed', () => {
        const f = createLabFeatureTool();
        f.arm(RULE_LOCK_TOOL.kind);
        expect([f.armed, f.ruleLock.armed, f.mechanism.armed]).toEqual(['ruleLock', 'ruleLock', null]);
        expect(f.opAt(world(), 4, 1)).toMatchObject({ op: 'setRuleLock' });
        f.arm(MECHANISM_TOOLS[0].kind);
        expect(f.ruleLock.armed).toBeNull();
        expect(f.ruleLock.opAt(world(), 4, 1)).toBeNull();
    });

    it('on a free tile: a new lock with the form\'s rule; an unfilled form is refused', () => {
        const t = armed(), s = open();
        expect(click(t, s, 2, 1).description).toBe('Choose the item that opens the lock first.');
        t.brush.rule = has('Sword', 1);
        expect(click(t, s, 2, 1).description).toBe('Placed a lock at (2,1), opened by Sword.');
        t.brush.rule.args.item_name = 'Wand';
        expect(s.record().obstacleLib.rule_lock_1.clear_rule).toEqual(has('Sword'));
    });

    it('on a lock: selects it, and writes nothing', () => {
        const { t, s } = selected();
        expect(s.ops()).toEqual([]);
        expect(t.selectedIn(s.record())).toMatchObject({ x: 4, y: 1, id: 'M', tiles: 2, changed: false });
        t.holder(s.record()).rule.args.item_name = 'z';
        expect(s.record().obstacleLib.M.clear_rule).toEqual(has('a'));
    });

    it('on an obstacle without a rule: refused, and what was selected stays', () => {
        const { t, s } = selected();
        expect(click(t, s, 7, 1).refused).toEqual(expect.any(String));
        expect(t.selectedIn(s.record())).not.toBeNull();
    });

    it('a view-only room: no selection, so nothing can wait', () => {
        const t = armed(), s = open();
        t.viewOnly = true;
        click(t, s, 4, 1);
        expect(t.selectedIn(s.record())).toBeNull();
    });
});

describe('the draft of a selected lock', () => {
    const drafted = (rule = has('b')) => { const r = selected(); r.t.holder(r.s.record()).rule = rule; return r; };

    it('waits until it is saved or cancelled, also with another tool', () => {
        const { t, s } = drafted();
        expect(t.waits(s.record())).toBe(true);
        t.arm(null);
        expect(t.waits(s.record())).toBe(true);
        expect(t.formIn(s.record())).not.toBeNull();
        expect(s.ops()).toEqual([]);
        t.drop();
        expect(t.waits(s.record())).toBe(false);
        expect(t.formIn(s.record())).toBeNull();
    });

    /** A lock N of its own beside the shared M. */
    const other = (t, s) => { s.apply({ op: 'setRuleLock', x: 2, y: 1, rule: has('n'), id: 'N', all: false }); return t.selectedIn(s.record()); };

    it('⚖ a click on another lock is refused, and draft and tile stay; after Cancel it selects that lock', () => {
        const { t, s } = drafted();
        other(t, s);
        const ops = s.ops().length;
        const { rev, brush } = t;
        expect(click(t, s, 2, 1)).toEqual({ refused: T.unsaved });
        expect(t.selectedIn(s.record())).toMatchObject({ x: 4, y: 1, id: 'M', changed: true });
        expect([t.holder(s.record()).rule, t.rev, t.brush, s.ops().length]).toEqual([has('b'), rev, brush, ops]);
        t.drop();
        expect(click(t, s, 2, 1).refused).toBeUndefined();
        expect(t.selectedIn(s.record())).toMatchObject({ x: 2, y: 1, id: 'N', changed: false });
    });

    it('…so is a lock this tool can\'t change, with its own reason', () => {
        const { t, s } = drafted();
        expect(click(t, s, 7, 1).refused).toEqual(expect.any(String));
        expect(t.selectedIn(s.record())).toMatchObject({ x: 4, y: 1, changed: true });
    });

    it('⚖ a click on the same lock keeps the draft, without a message, also with a field that holds no value', () => {
        for (const unread of [null, 'why']) {
            const { t, s } = drafted();
            t.unread = unread;
            const { rev } = t;
            const res = click(t, s, 4, 1);
            expect([res.ok, res.description, s.ops()]).toEqual([true, '', []]);
            expect([t.selected.rule, t.unread, t.rev, t.waits(s.record())]).toEqual([has('b'), unread, rev, true]);
        }
    });

    it('a click on the same lock\'s other tile keeps the draft too, and "Change this tile" is about the tile clicked last', () => {
        const { t, s } = drafted();
        expect(click(t, s, 4, 2)).toMatchObject({ ok: true, description: '' });
        expect(t.selectedIn(s.record())).toMatchObject({ x: 4, y: 2, id: 'M', changed: true });
        s.apply(t.changeOp(s.record(), false));
        const rule = (at) => s.record().obstacleLib[s.record().obstacles.get(at)].clear_rule;
        expect([rule('4,1'), rule('4,2')]).toEqual([has('a'), has('b')]);
    });

    it('an unchanged form stops nothing: a click on another lock selects it', () => {
        const { t, s } = selected();
        other(t, s);
        click(t, s, 2, 1);
        expect(t.selectedIn(s.record())).toMatchObject({ x: 2, y: 1, id: 'N' });
    });

    it('an unchanged one goes with the tool, and typing the old rule again is no change', () => {
        const { t, s } = drafted(has('a', 1));
        expect(t.waits(s.record())).toBe(false);
        t.arm(null);
        expect(t.selected).toBeNull();
    });

    it('a brush rule never waits', () => {
        const t = armed();
        t.brush.rule = has('zz');
        expect(t.waits(world())).toBe(false);
    });

    it.each([false, true])('its button saves it (all: %s)', (all) => {
        const { t, s } = drafted();
        expect(s.apply(t.changeOp(s.record(), all)).ok).toBe(true);
        expect(t.waits(s.record())).toBe(false);
        expect(t.selectedIn(s.record())).toMatchObject({ x: 4, y: 1, tiles: all ? 2 : 1 });
        expect(s.record().obstacleLib[s.record().obstacles.get('4,2')].clear_rule).toEqual(all ? has('b') : has('a'));
    });

    it('a field without a usable value waits too, and neither button nor click writes', () => {
        const { t, s } = selected();
        t.unread = 'why';
        expect(t.waits(s.record())).toBe(true);
        expect([t.changeOp(s.record(), false), t.changeOp(s.record(), true), t.opAt(s.record(), 2, 1)]).toEqual([{ refused: 'why' }, { refused: 'why' }, { refused: 'why' }]);
        t.drop();
        expect(t.unread).toBeNull();
    });

    it('UNDO and REDO under it: an untouched form follows the lock, a changed draft stays and is measured against the lock now', () => {
        const { t, s } = drafted();
        s.apply(t.changeOp(s.record(), true));
        t.formIn(s.record()); // the page draws after every press
        const rev = t.rev;
        s.undo();
        expect(t.waits(s.record())).toBe(false);
        expect(t.holder(s.record()).rule).toEqual(has('a'));
        expect(t.rev).toBeGreaterThan(rev);
        t.holder(s.record()).rule = has('b');
        s.redo();
        expect(t.waits(s.record())).toBe(false);
        t.holder(s.record()).rule = has('c');
        s.undo();
        expect(t.waits(s.record())).toBe(true);
        expect(s.apply(t.changeOp(s.record(), true)).description).toBe('2 locks now open with c.');
    });

    it('the lock erased, painted away or undone: the draft goes, and the form is the brush\'s', () => {
        const { t, s } = drafted();
        s.apply({ op: 'clearEntity', x: 4, y: 1, thingsFirst: true });
        expect(t.waits(s.record())).toBe(false);
        expect(t.selected).toBeNull();
        expect(t.formIn(s.record()).heading).toBe(T.newLock);
        const n = armed(), r = open();
        n.brush.rule = has('Sword');
        click(n, r, 2, 1);
        click(n, r, 2, 1);
        n.holder(r.record()).rule = has('Wand');
        expect(n.waits(r.record())).toBe(true);
        r.undo();
        expect(n.waits(r.record())).toBe(false);
    });
});

describe('what the form shows', () => {
    const PRICED = { buttons: [{ x: 2, y: 2, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } };
    it('nothing without the tool; the brush\'s form; a shared lock; a lock of one tile', () => {
        expect(createLabRuleLockTool().formIn(world())).toBeNull();
        expect(armed().formIn(world())).toEqual({ on: null, heading: T.newLock, notes: [T.notAHandRule], changeThis: false, changeAll: 0 });
        const { t, s } = selected();
        expect(t.formIn(s.record())).toMatchObject({ heading: T.thisLock, notes: [T.shared(2), T.notAHandRule], changeThis: true, changeAll: 2 });
        t.selected.rule = has('b');
        s.apply(t.changeOp(s.record(), false));
        expect(t.formIn(s.record())).toMatchObject({ notes: [T.notAHandRule], changeThis: true, changeAll: 0 });
    });

    it('a shared lock with an event: only together', () => {
        const { t, s } = selected({ events: [{ name: 'ev' }] });
        const f = t.formIn(s.record());
        expect(f).toMatchObject({ changeThis: false, changeAll: 2 });
        expect(f.notes).toContain('These tiles share something the room remembers, so they can only be changed together.');
    });

    it('a picture, and sides that ask for something else', () => {
        const { t, s } = selected({ concept: 'guardian' }, { entry_gates: [{ x: 4, y: 1, dir: 'W', gate: 'door_red' }] });
        expect(t.formIn(s.record()).notes).toEqual([T.shared(2), T.losesPicture, T.otherSides, T.notAHandRule]);
    });

    it('a count, only in a room with a block, button or strike item, and only where there is an export', () => {
        for (const [extra, rule, alone, said] of [[PRICED, has('b', 2), false, true], [PRICED, has('b', 1), false, false], [{}, has('b', 2), false, false], [PRICED, has('b', 2), true, false]]) {
            const t = armed();
            t.brush.rule = rule;
            const { notes } = t.formIn(world({}, extra), { alone });
            expect(notes.includes(T.notExported)).toBe(said);
            expect(notes.includes(T.notAHandRule)).toBe(!alone);
        }
    });
});

describe('the "not exported" note and hand rules', () => {
    const PRICED = { buttons: [{ x: 2, y: 2, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } };
    const cover = (id, n = 0) => ({ id: `h${n}`, at: { x: 4, y: 1 }, opens_from: null, covers: [{ lib: 'obstacleLib', id }], rule: has('a') });
    const exported = (w, handRules) => exportVerdictsOf({ ...serializeMazeLevel(w), hand_rules: handRules }).refusals.length === 0;
    const COUNTED = { clear_rule: has('a', 2) };

    /** ⛔ MUTANT: `staysCovered` always false, or always true. The note and the export are asked about the same room. */
    it.each([
        ['one tile, covered', (s) => s.apply({ op: 'clearEntity', x: 4, y: 2, thingsFirst: true }), COUNTED, ['M'], false],
        ['one tile, no hand rule', (s) => s.apply({ op: 'clearEntity', x: 4, y: 2, thingsFirst: true }), COUNTED, [], false],
        ['changed together, covered', () => {}, { ...COUNTED, events: [{ name: 'ev' }] }, ['M'], true],
        ['one tile, covered, but another lock of the room is not', (s) => { s.apply({ op: 'clearEntity', x: 4, y: 2, thingsFirst: true }); s.apply({ op: 'setRuleLock', x: 2, y: 1, rule: has('k'), id: 'rule_lock_1', all: false }); }, COUNTED, ['M'], false],
    ])('%s: the note is there exactly when the changed room is not exported', (_what, prepare, more, ids, all) => {
        const s = open(more, PRICED);
        prepare(s);
        const handRules = ids.map(cover);
        const t = armed();
        click(t, s, 4, 1);
        t.selected.rule = has('b', 3);
        const noted = t.formIn(s.record(), { handRules }).notes.includes(T.notExported);
        expect(s.apply(t.changeOp(s.record(), all)).ok).toBe(true);
        expect(noted).toBe(!(ids.length > 0 && exported(s.record(), handRules)));
    });

    it('several tiles: the note stays, because one tile changed on its own is not covered; so does a new lock\'s', () => {
        const s = open(COUNTED, PRICED);
        const t = armed();
        t.brush.rule = has('b', 2);
        expect(t.formIn(s.record(), { handRules: [cover('M')] }).notes).toContain(T.notExported);
        click(t, s, 4, 1);
        expect(t.formIn(s.record(), { handRules: [cover('M')] }).notes).toContain(T.notExported);
        s.apply({ op: 'setRuleLock', x: 4, y: 1, rule: has('b', 3), id: 'rule_lock_1', all: false });
        expect(exported(s.record(), [cover('M')])).toBe(false);
    });
});

describe('the lists beside the Item and Obstacle brushes (item 2)', () => {
    const ids = (...a) => placesChoices(...a).map((c) => c.value);
    it('the obstacles are the coloured key doors the room has; every item the room has; no other brush has a list', () => {
        const w = world();
        const doors = ids('obstacle', w, 'door_red');
        expect(doors).toContain('door_red');
        expect(doors.length).toBeGreaterThan(1);
        expect(doors.every((id) => id.startsWith('door_'))).toBe(true);
        expect(ids('item', w, 'victory')).toEqual(Object.keys(w.itemLib));
        expect(placesChoices('wall', w)).toBeNull();
        expect(placesChoices('obstacle', w)).toContainEqual({ value: 'door_blue', label: 'Blue Door (door_blue)' });
    });

    it('a chosen entry the room on the screen does not have: the brush is back at its start; without a choice nothing changes', () => {
        const list = [{ value: 'a' }, { value: 'b' }];
        expect([stillPlaced(list, 'b', true, 'a'), stillPlaced(list, 'gone', true, 'a'), stillPlaced(list, 'gone', false, 'a')]).toEqual(['b', 'a', 'gone']);
    });

    it('each choice can be placed', () => {
        const w = world();
        for (const [type, op] of [['obstacle', 'setObstacle'], ['item', 'setItem']]) {
            for (const id of ids(type, w, null)) expect(applyEditOp(world(), { op, x: 2, y: 1, id }).ok, id).toBe(true);
        }
    });

    it('what the brush places now is listed, wherever it stands in the room\'s own list', () => {
        const w = world();
        w.itemLib = { other: { id: 'other' }, ...w.itemLib };
        expect(ids('item', w, 'victory')[0]).toBe('other');
        expect(ids('item', w, 'victory')).toContain('victory');
        expect(ids('obstacle', w, 'M')).toContain('M');
        expect(ids('obstacle', w, 'door_red')).not.toContain('M');
    });
});

describe('beside ATTEMPT, on the single-room page', () => {
    const [P, Q] = [[4, 5], [2, 3]];
    const text = (v) => JSON.parse(JSON.stringify(v));
    const lock = ([x, y], rule, more = {}) => ({ op: 'setRuleLock', x, y, rule, id: 'rule_lock_1', all: false, ...more });
    const press = (at, op) => { expect(at.session.apply(op).ok).toBe(true); return at; };
    /** What the page's buttons do: `at` as it is after the edits. */
    const attempt = (at) => {
        const out = attemptOn(at, { template: 'wall-segment', params: { ori: 'h', len: 1 }, bound: 1, anchor: { tx: Q[0], ty: Q[1] } });
        expect(out.state.directives.at(-1).outcome).toBe('KEPT');
        return out;
    };
    const synced = (at) => ({ ...at, state: projectSession(at.state, at.session) });
    const lockAt = (level, [x, y]) => { const o = level.obstacles.find((c) => c.x === x && c.y === y); return [o?.id, level.obstacleLib?.[o?.id]?.clear_rule]; };
    /** What `?gen=` does with the file. */
    const replay = (p) => {
        const state = generateWithDirectives({
            seed: p.seed, biome: p.biome, step: p.bounds.obstacleTarget, bounds: p.bounds, budget: p.budget, width: p.width, height: p.height, directed: p.directives,
        });
        return p.edits.length ? applyEdits(state, p.edits) : state;
    };
    const start = () => arrive(generateStep({ seed: 6, step: 0, width: 9, height: 7 }));

    it.each([[false], [true]])('a changed rule survives a kept ATTEMPT, the save and the load (all tiles: %s)', (all) => {
        const at = synced(press(press(start(), lock(P, has('Sword'))), lock(P, has('Bow', 2), { all })));
        const kept = attempt(at);
        const want = ['rule_lock_1', has('Bow', 2)];
        expect(lockAt(savedLevelOf(kept.state.record), P)).toEqual(want);
        const file = text(labPayload(kept.state));
        expect(agreementWithPayload(file, replay(file)).differences).toEqual([]);
        expect(lockAt(savedLevelOf(replay(file).record), P)).toEqual(want);
        const loaded = arrive(loadPayload(file));
        expect(lockAt(savedLevelOf(loaded.session.record()), P)).toEqual(want);
    });

    it('the open form: a changed rule stays over ATTEMPT, its UNDO and its REDO, and goes with the lock', () => {
        let at = synced(press(start(), lock(P, has('Sword'))));
        const t = armed();
        t.opAt(at.session.record(), ...P);
        t.selected.rule = has('Bow');
        const draft = () => { const on = t.selectedIn(at.session.record()); return on && [on.changed, t.selected.rule]; };
        const waits = [true, has('Bow')];
        expect(draft()).toEqual(waits);
        at = attempt(at);
        expect(draft()).toEqual(waits);
        at = undoOn(at).at; // the ATTEMPT
        expect(draft()).toEqual(waits);
        at = redoOn(at).at;
        expect(draft()).toEqual(waits);
        expect(at.session.apply(t.changeOp(at.session.record(), false)).ok).toBe(true);
        expect(at.session.record().obstacleLib.rule_lock_1.clear_rule).toEqual(has('Bow'));
        at.session.undo();
        at = undoOn(undoOn(at).at).at; // the ATTEMPT, then the lock
        expect(draft()).toBeNull();
    });
});
