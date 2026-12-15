/**
 * ⛓⛓⛓ **THE GROUP PICKER AND THE FREEZE CHECK** (lab slice `lab-group-picker`). `groupFreeze.js`: the menu as
 * data, the one freeze test, and the chokepoint every editor route applies through. Each route has its own row, so
 * skipping the check on any one of them turns that row red. Every row names its MUTANT.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { createEditSession, rectCopy, rectMoveOps, rectPasteOps, rectReplaceOps } from '../procgenCore/editCore.js';
import { checkedIdsInHtml, fakeDocument, idsInHtml, staticOptionsOf } from '../procgenCore/fakeEditorDom.testkit.js';
import { createSeedlingEditAdapter } from './seedlingEditAdapter.js';
import { applyEdit } from './watchEdit.js';
import { emptyLevel } from './procgenLevel.js';
import { parseOelLevel } from './procgenLevelOel.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { ROLES, buildLevelWorld, presserRecursionGroups } from './levelWorld.js';
import { bindOps, ropeEndOp } from './entityLinks.js';
import { mountWatchEditor } from './watchEditor.js';
import { createLifetime } from './watchLifetime.js';
import {
    FREEZE_REASON, freezeRefusal, freezeWarnings, freezingGroups, groupChoices, guardHost,
} from './groupFreeze.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(here(p), 'utf8');
const MAP = JSON.parse(read('../flashPanel/atlases/seedling-map.json'));
const EMBED = JSON.parse(read('./fixtures/seedling-vanilla-set.json'));
const schema = JSON.parse(read('./fixtures/seedling-ogmo-schema.json'));
const adapter = createSeedlingEditAdapter({
    schema, levelSource: levelSourceFromAtlas(MAP), vanillaSetId: EMBED.set_id, parseOel: parseOelLevel,
});
const W = { buildWorld: buildLevelWorld };
const L = (n) => MAP.levels.find((l) => l.level === n);
const L38 = L(38);
const empty = () => emptyLevel({ level: 1, width: 10, height: 10 });
const place = (tx, ty, type, attrs = {}) => ({ op: 'place', tx, ty, type, attrs });
const indexOf = (r, type, x, y) => r.entities.findIndex((e) => e.type === type && e.x === x && e.y === y);
/** A session over `record` behind the chokepoint. */
const guarded = (record) => {
    const host = createEditSession(adapter, record);
    return { host, s: guardHost(host, { adapter, ...W }) };
};
const refusedBy = (res, ...names) => {
    expect(res.ok).toBe(false);
    expect(res.reason).toBe(FREEZE_REASON);
    for (const n of names) expect(res.description).toContain(n);
};
/** L38 with a button at (2,2) in group `t`, placed without the check. */
const l38With = (t) => applyEdit(L38, place(2, 2, 'button', { tset: String(t) }));

describe('the freeze test itself', () => {
    it('no vanilla room freezes, so the check refuses nothing a shipped room holds', () => {
        for (const l of MAP.levels) expect(freezingGroups(l, W).groups).toEqual([]);
    });

    /** MUTANT (i): test `firstFrame` (or `bootBy`) instead of `trueLoops`. A flip-0 buttonroom + one button never
     *  freezes on entry, and still freezes the game the first time the button is pressed. */
    it('a group that freezes only when pressed is refused (trueLoops, not firstFrame)', () => {
        const next = l38With(1);
        const g = presserRecursionGroups(buildLevelWorld(next, { roles: ROLES })).find((x) => x.t === 1);
        expect(g).toMatchObject({ trueLoops: true, firstFrame: false, falseLoops: false });
        expect(freezeRefusal(L38, next, W)?.t).toBe(1);
    });

    /** MUTANT: refuse when the next record does not build, which would refuse every half-made rope. */
    it('abstains when the next record does not build (the builder adjudicates)', () => {
        const next = applyEdit(L38, place(2, 2, 'rope', { tset: '0' }));
        expect(() => buildLevelWorld(next, { roles: ROLES })).toThrow(/no <node>/);
        expect(freezeRefusal(L38, next, W)).toBe(null);
    });

    /** MUTANT (iii): a copied presser rule. The helper asks the model, imports its census, and names no kind. */
    it('the helper imports the model\'s census and holds no presser rule of its own', () => {
        const src = read('./groupFreeze.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        expect(src).toMatch(/import\s*\{[^}]*\bpresserRecursionGroups\b[^}]*\}\s*from\s*'\.\/levelWorld\.js'/);
        expect(src).toMatch(/import\s*\{[^}]*\bpresserRecursionMessage\b[^}]*\}\s*from\s*'\.\/levelWorld\.js'/);
        for (const word of ['button', 'buttonroom', 'rope', 'br0', 'br1', 'flip', 'falseLoops', 'firstFrame', 'bootBy']) {
            expect(src, word).not.toMatch(new RegExp(`['"\`]${word}['"\`]|\\.${word}\\b`));
        }
    });
});

describe('PLACE (the menu, or a typed tset)', () => {
    /** MUTANT: no check on the place route. */
    it('L38 + a button in group 0 is refused, naming group 0 and both buttons', () => {
        const { host, s } = guarded(L38);
        refusedBy(s.apply(place(2, 2, 'button', { tset: '0' })), 'group 0', 'button@80,192', 'button@32,32');
        expect(host.ops()).toEqual([]);
    });

    it('L38 + a button in the default new group is allowed, and the room still builds', () => {
        const { host, s } = guarded(L38);
        const fresh = groupChoices(L38, { schema, adapter, ...W, type: 'button' })[0];
        expect(fresh).toMatchObject({ value: 'new', t: 3, refusal: null });
        expect(s.apply(place(2, 2, 'button', { tset: String(fresh.t) })).applied).toBe(true);
        expect(() => buildLevelWorld(host.record(), { roles: ROLES })).not.toThrow();
        expect(freezingGroups(host.record(), W).groups).toEqual([]);
    });

    it('two buttons in one fresh group of a room with none: the second is refused; a button + a lock is allowed', () => {
        const { s } = guarded(empty());
        expect(s.apply(place(1, 1, 'button', { tset: '0' })).applied).toBe(true);
        expect(s.apply(place(3, 1, 'lock', { tset: '0', tag: '-1' })).applied).toBe(true);
        refusedBy(s.apply(place(5, 1, 'button', { tset: '0' })), 'group 0', 'button@16,16', 'button@80,16');
    });

    /** MUTANT (ii, non-tset): check only ops that write a `tset`. A rope's END is a `nodes` op. */
    it('NODE: a rope in a button\'s group freezes the game once it has an end, and the end is refused', () => {
        const { host, s } = guarded(empty());
        expect(s.apply(place(1, 1, 'button', { tset: '0' })).applied).toBe(true);
        // ⛓ a rope with no node does not build, so placing it abstains; the NODE that completes it is judged
        expect(s.apply(place(1, 3, 'rope', { tset: '0' })).applied).toBe(true);
        const r = host.record();
        refusedBy(s.apply(ropeEndOp(r, indexOf(r, 'rope', 16, 48), 4, { schema })), 'group 0', 'button@16,16');
    });
});

describe('LINK, ATTRS and paste', () => {
    const withFresh = () => {
        const g = guarded(L38);
        expect(g.s.apply(place(2, 2, 'button', { tset: '3' })).applied).toBe(true);
        return g;
    };

    /** MUTANT (ii): no check on LINK's join arm. */
    it('LINK join into a freezing group is refused', () => {
        const { host, s } = withFresh();
        const r = host.record();
        const op = bindOps(r, indexOf(r, 'button', 32, 32), indexOf(r, 'button', 80, 192), { schema });
        refusedBy(s.apply(op), 'group 0', 'button@80,192', 'button@32,32');
    });

    /** MUTANT (ii): no check on LINK's Shift-fresh arm. */
    it('LINK Shift-fresh of two pressers is refused', () => {
        const { host, s } = withFresh();
        const r = host.record();
        const op = bindOps(r, indexOf(r, 'button', 32, 32), indexOf(r, 'button', 80, 192), { schema, fresh: true });
        refusedBy(s.apply(op), 'button@80,192', 'button@32,32');
    });

    it('LINK button → lock is allowed', () => {
        const { host, s } = guarded(empty());
        s.apply(place(1, 1, 'button', { tset: '0' }));
        s.apply(place(3, 1, 'lock', { tset: '1', tag: '-1' }));
        const r = host.record();
        expect(s.apply(bindOps(r, indexOf(r, 'lock', 48, 16), indexOf(r, 'button', 16, 16), { schema })).applied).toBe(true);
    });

    /** MUTANT (ii): no check on the ATTRS brush (or the typed form, which writes the same box). */
    it('ATTRS tset=0 on the L38 placed button is refused', () => {
        const { s } = withFresh();
        refusedBy(s.apply({ op: 'attrs', tx: 2, ty: 2, attrs: { tset: '0' } }), 'group 0', 'button@32,32');
    });

    /** MUTANT (ii, non-tset): an ATTRS edit that keeps `tset` and changes `flip` or `room`. */
    it('ATTRS of a buttonroom\'s flip or room can create a freezing group, and is refused', () => {
        const { host, s } = guarded(empty());
        s.apply(place(1, 1, 'button', { tset: '0' }));
        expect(s.apply(place(3, 1, 'buttonroom', { tset: '0', flip: '1', room: '-1', tag: '-1' })).applied).toBe(true);
        refusedBy(s.apply({ op: 'attrs', tx: 3, ty: 1, attrs: { tset: '0', flip: '0', room: '-1', tag: '-1' } }), 'group 0');
        expect(s.apply({ op: 'attrs', tx: 3, ty: 1, attrs: { tset: '0', flip: '0', room: '39', tag: '-1' } }).applied)
            .toBe(true);
        refusedBy(s.apply({ op: 'attrs', tx: 3, ty: 1, attrs: { tset: '0', flip: '0', room: '-1', tag: '-1' } }), 'group 0');
        expect(host.ops()).toHaveLength(3);
    });

    const clip = () => rectCopy(adapter, applyEdit(empty(), place(1, 1, 'button', { tset: '0' })), { x: 1, y: 1, w: 1, h: 1 });

    /** MUTANT (ii): no check on paste ADD. */
    it('a paste (ADD) of a clip holding a group-0 button into L38 is refused', () => {
        const { s } = guarded(L38);
        refusedBy(s.apply(rectPasteOps(adapter, L38, clip(), 2, 2, {})), 'group 0', 'button@80,192', 'button@32,32');
    });

    /** MUTANT (ii): no check on paste REPLACE. */
    it('a paste (REPLACE) of the same clip is refused', () => {
        const { s } = guarded(L38);
        refusedBy(s.apply(rectReplaceOps(adapter, L38, clip(), 2, 2, {})), 'group 0');
    });
});

describe('a room that already freezes', () => {
    const frozen = l38With(0);

    it('opens (the fold does not judge), says so by group, and allows an edit that is no worse', () => {
        const host = createEditSession(adapter, frozen);
        const s = guardHost(host, { adapter, ...W });
        const warn = freezeWarnings(frozen, W);
        expect(warn).toHaveLength(1);
        expect(warn[0]).toMatch(/already freezes the game in group 0\..*button@80,192.*button@32,32/);
        expect(s.apply(place(5, 5, 'pushableblock')).applied).toBe(true);
        // MUTANT (move): refuse every op in a frozen room. A MOVE of a member keeps the group's size.
        const moved = rectMoveOps(adapter, host.record(), rectCopy(adapter, host.record(), { x: 2, y: 2, w: 1, h: 1 }),
            { x: 2, y: 2 }, 3, 3, {});
        expect(s.apply(moved).applied).toBe(true);
        // MUTANT (delete): a REMOVE of a member makes the group smaller and is never refused.
        expect(s.apply({ op: 'remove', tx: 3, ty: 3 }).applied).toBe(true);
        expect(freezeWarnings(host.record(), W)).toEqual([]);
    });

    it('refuses an edit that adds a member to the freezing group', () => {
        const { s } = guarded(frozen);
        refusedBy(s.apply(place(6, 6, 'button', { tset: '0' })), 'group 0', 'adds button@96,96');
    });

    /** MUTANT: route UNDO or REDO through the check. They return to a state that existed, and are never refused. */
    it('UNDO and REDO are never refused, even into a freezing state', () => {
        const host = createEditSession(adapter, L38);
        host.apply(place(2, 2, 'button', { tset: '0' }));
        host.apply(place(5, 5, 'pushableblock'));
        const s = guardHost(host, { adapter, ...W });
        expect(s.undo()).toBeTruthy();
        expect(freezeWarnings(s.record(), W)).toHaveLength(1);
        expect(s.undo()).toBeTruthy();
        expect(s.redo()).toBeTruthy();
        expect(freezeWarnings(s.record(), W)).toHaveLength(1);
        expect(s.ops()).toHaveLength(1);
    });
});

describe('the menu', () => {
    /** MUTANT: a menu that lists a cross-room flag or a sentinel as a group, or reorders by contents. */
    it('lists exactly the room\'s groups plus "new group", in a stable order, and marks the freezing ones', () => {
        const rows = groupChoices(L38, { schema, adapter, ...W, type: 'button', attrs: { tset: '0' }, at: { tx: 2, ty: 2 } });
        expect(rows.map((r) => [r.value, r.t, Boolean(r.refusal)])).toEqual([
            ['new', 3, false], ['0', 0, true], ['1', 1, true], ['2', 2, true],
        ]);
        expect(rows.map((r) => r.label)).toEqual([
            'new group (3)',
            '⛔ group 0: <button> at (80,192) + <cover> at (144,112) — freezes the game',
            '⛔ group 1: <buttonroom> at (208,224) + <pulser> at (80,224) — freezes the game',
            '⛔ group 2: <buttonroom> at (144,128) + <cover> at (208,224) — freezes the game',
        ]);
        // a lock is a responder: the same groups, nothing marked
        expect(groupChoices(L38, { schema, adapter, ...W, type: 'lock' }).map((r) => [r.value, Boolean(r.refusal)]))
            .toEqual([['new', false], ['0', false], ['1', false], ['2', false]]);
    });

    it('no menu for a type with no group, or a forced one', () => {
        for (const type of ['pushableblock', 'spinner', 'shieldlock', 'bosslock']) {
            expect(groupChoices(L38, { schema, adapter, ...W, type }), type).toEqual([]);
        }
    });

    /** MUTANT: the mark computed by a second rule. The mark IS the refusal the chokepoint returns. */
    it('the mark and the refusal are one function: each marked row\'s sentence is the click\'s', () => {
        const at = { tx: 2, ty: 2 };
        for (const r of groupChoices(L38, { schema, adapter, ...W, type: 'button', at })) {
            const res = guarded(L38).s.apply(place(at.tx, at.ty, 'button', { tset: String(r.t) }));
            if (r.refusal) expect(res.description).toBe(r.refusal.message);
            else expect(res.applied).toBe(true);
        }
    });
});

describe('the panel (watch.html ids, node-side DOM)', () => {
    const HTML = read('./watch.html');
    const IDS = idsInHtml(HTML, 'genEdit');
    const mount = (record) => {
        const doc = fakeDocument(IDS.keys(), { tagOf: (id) => IDS.get(id) });
        const $ = (id) => doc.getElementById(id);
        for (const v of staticOptionsOf(HTML, 'genEditTool')) {
            const o = doc.createElement('option');
            o.value = v;
            $('genEditTool').appendChild(o);
        }
        for (const id of checkedIdsInHtml(HTML, 'genEdit')) $(id).checked = true;
        const canvas = doc.createElement('div').appendChild(doc.createElement('canvas'));
        canvas.width = record.width * 16;
        canvas.height = record.height * 16;
        const said = [];
        const host = createEditSession(adapter, record);
        const ui = mountWatchEditor({
            canvas, host, adapter, cellAt: (e) => e?.cell ?? null, lifetime: createLifetime('groupFreeze.test'),
            schema, ...W, say: (text, bad) => said.push([Boolean(bad), text]), doc,
        });
        const setSel = (id, v) => { $(id).value = v; $(id).dispatch('change'); };
        const click = (tx, ty) => canvas.dispatch('click', { cell: { tx, ty } });
        return { $, ui, host, said, setSel, click };
    };

    it('typing a button shows the menu at "new group"; picking group 0 marks it, and the PLACE is refused', () => {
        const { $, ui, host, said, setSel, click } = mount(L38);
        expect($('genEditGroup').hidden).toBe(true);
        $('genEditType').value = 'button';
        $('genEditType').dispatch('change');
        expect($('genEditGroup').hidden).toBe(false);
        expect(JSON.parse($('genEditAttrs').value).tset).toBe('3');
        expect(ui.groupMenu().map((r) => [r.value, r.freezes])).toEqual([['new', false], ['0', true], ['1', true], ['2', true]]);
        setSel('genEditGroup', '0');
        expect(JSON.parse($('genEditAttrs').value).tset).toBe('0');
        expect(said.at(-1)).toEqual([true, expect.stringMatching(/^⛔ not applied: group 0 would freeze the game.*refused\.$/)]);
        setSel('genEditTool', 'place');
        click(2, 2);
        expect(host.ops()).toEqual([]);
        expect(said.at(-1)).toEqual([true, expect.stringMatching(/group 0 would freeze.*button@80,192.*button@32,32/)]);
        setSel('genEditGroup', 'new');
        click(2, 2);
        expect(host.ops()).toHaveLength(1);
        expect(host.ops()[0].attrs.tset).toBe('3');
        // the next "new group" is the next free one, and the room's issue list carries no freeze
        expect(ui.groupMenu()[0]).toMatchObject({ value: 'new', t: 4 });
        expect(ui.links().freezes).toEqual([]);
    });

    it('a pushableblock shows no menu; an already-freezing room opens with its warning in the issue list', () => {
        const { $, ui } = mount(l38With(0));
        $('genEditType').value = 'pushableblock';
        $('genEditType').dispatch('change');
        expect($('genEditGroup').hidden).toBe(true);
        expect(ui.links().freezes).toHaveLength(1);
        const items = [...$('genEditLinkIssues').children].map((li) => [li.className, li.textContent]);
        expect(items[0]).toEqual(['link-freeze', expect.stringMatching(/^⚠ this room already freezes the game in group 0/)]);
    });
});
