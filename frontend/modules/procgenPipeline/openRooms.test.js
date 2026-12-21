/**
 * openRooms — **EVERY ROOM A PANEL HAS OPEN IS REMEMBERED UNTIL THAT ROOM ENDS** (⚖ the maintainer 2026-12-20: only
 * CLOSE saves). The two panels' REAL handlers, with a scripted door per lab page: one room at a time, as the labs do.
 * What the door itself does is `procgenLab/labOpeningRoundTrip.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rig = vi.hoisted(() => ({ doors: [], gate: null }));

/** The door: refuses a second room on a page, as the labs do; `page: null` is an editor that answers nothing (bounce). */
async function door(substrate, session) {
    if (rig.gate) await rig.gate;
    const page = { maze: 'maze', flash_seedling: 'seedling' }[substrate];
    const d = { page, session, up: false, over: false, raised: 0, closed: 0 };
    if (page && rig.doors.some((x) => x.page === page && x.up)) {
        return { ok: false, why: 'x', refused: 'room-open', page };
    }
    rig.doors.push(d);
    if (!page) return undefined;
    d.up = !rig.holding;
    const end = (call) => (...args) => { if (d.over) return; d.over = true; d.up = false; call(...args); };
    d.CLOSE = end((saved) => session.onSave(saved ?? { room: session.name }));
    d.leave = (how = { gone: false }) => end(() => session.onLeft(how))();
    return { ok: true, isOpen: () => d.up, raise: () => { d.raised += 1; }, close: () => { d.closed += 1; end(() => {})(); } };
}

vi.mock('./regionEditors.js', async (real) => ({ ...(await real()), openRoomEditor: (s, session) => door(s, session) }));
vi.mock('./pipelineRoomEdit.js', async (real) => ({
    ...(await real()),
    openPipelineRoom: async (region) => ({ ok: true, session: { name: region.region_id } }),
    regionFromPipelineSave: async (_opened, saved) => ({ region: { region_id: saved.room, edited: true } }),
}));
vi.mock('../apworldEditor/regionRoundTrip.js', async (real) => ({
    ...(await real()),
    inspectRegionRoom: async (doc, _player, name) => ({ ok: true, substrate: doc.at[name], session: { name }, frozen: [] }),
    openRegionRoom: (inspection, onOp, calls) => door(inspection.substrate, {
        ...inspection.session, onSave: (saved) => onOp({ op: { room: saved.room }, moved: 0 }), ...calls,
    }),
}));

import '../mazeRoom/mazeRoomLibrary.js';
import '../flashPanel/flashSeedlingLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import ApworldEditorUI from '../apworldEditor/apworldEditorUI.js';
import { createOpenRooms } from './openRooms.js';

const AT = { M1: 'maze', M2: 'maze', S1: 'flash_seedling', B1: 'bounce' };
const settle = () => new Promise((done) => { setTimeout(done, 0); });

const PANELS = {
    pipeline: () => {
        const ui = Object.create(ProcgenPipelineUI.prototype);
        const grid = () => {
            const all = Object.entries(AT).map(([region_id, substrate]) => ({ region_id, substrate }));
            return { allRegions: () => all };
        };
        const wrote = [];
        Object.assign(ui, {
            _labRooms: createOpenRooms(), message: '', warning: '', scenario: { items: {} },
            _stepState: { grow: { grid: grid() } }, _onRegionEdited: (region, edited) => wrote.push([region.region_id, edited.region_id]),
            render() { this._dropLabRoomsOffGrid(); },
        });
        return {
            wrote,
            press: (name) => ui._editRegion(ui._stepState.grow.grid.allRegions().find((r) => r.region_id === name), {}),
            replaceWorld: () => { ui._stepState = { grow: { grid: grid() } }; ui.message = ''; ui.render(); },
            destroy: () => ui._closeLabRooms(),
            line: () => ui.message,
        };
    },
    'APWorld Editor': () => {
        const ui = Object.create(ApworldEditorUI.prototype);
        const wrote = [];
        Object.assign(ui, {
            _openRooms: createOpenRooms(), rulesDoc: { at: AT }, playerId: '1', _opMessage: '', _documentToken: 0,
            _regionGenSeeds: new Map(), _roomVerdicts: new Map(), _expandedSidecarJson: new Set(), _render() {},
            _applyOp(op) { wrote.push([op.room, op.room]); return { ok: true, applied: true, description: op.room }; },
            _checkSavedRoom() {},
        });
        return {
            ui, wrote,
            press: (name) => ui._handleEditRoom(name),
            replaceWorld: () => ui._openSession({ at: AT }, {}),
            destroy: () => ui._closeRoomEditor(),
            line: () => ui._opMessage,
        };
    },
};
const LEFT = (name) => `"${name}" was left without CLOSE, so nothing was saved.`;

beforeEach(() => { vi.stubGlobal('alert', () => {}); });
afterEach(() => { rig.doors = []; rig.gate = null; rig.holding = false; vi.unstubAllGlobals(); });

describe.each(Object.keys(PANELS))('%s: a room open in each lab', (which) => {
    const both = async () => {
        const p = PANELS[which]();
        await p.press('M1');
        await p.press('S1');
        expect(p.line()).toMatch(/^Editing "S1"/);
        return { ...p, m: rig.doors[0], s: rig.doors[1] };
    };

    it.each([['m', 's'], ['s', 'm']])('each CLOSE saves its own room (%s first), and the other stays known', async (first, second) => {
        const p = await both();
        const name = { m: 'M1', s: 'S1' };
        p[first].CLOSE();
        await settle();
        expect(p.wrote).toEqual([[name[first], name[first]]]);
        // the other one is still open: the same Edit ▸ brings its lab forward and loads nothing
        await p.press(name[second]);
        expect(p[second].raised).toBe(1);
        expect(rig.doors).toHaveLength(2);
        expect(p.line()).toMatch(new RegExp(`^Editing "${name[second]}"`));
        p[second].CLOSE();
        await settle();
        expect(p.wrote[1]).toEqual([name[second], name[second]]);
    });

    it('another world: both are given up, both are named, and neither CLOSE writes anything', async () => {
        const p = await both();
        p.replaceWorld();
        expect(p.line()).toBe(`${LEFT('M1')} ${LEFT('S1')}`);
        expect([p.m.closed, p.s.closed]).toEqual([1, 1]);
        p.m.CLOSE();
        p.s.CLOSE();
        await settle();
        expect(p.wrote).toEqual([]);
    });

    it('the panel goes away: both are given up', async () => {
        const p = await both();
        p.destroy();
        expect([p.m.closed, p.s.closed]).toEqual([1, 1]);
    });

    it('one is left: said about that one, the other is untouched', async () => {
        const p = await both();
        p.m.leave();
        expect(p.line()).toBe(`${LEFT('M1')} Press Edit ▸ to open it again.`);
        expect(p.s.closed).toBe(0);
        p.s.CLOSE();
        await settle();
        expect(p.wrote).toEqual([['S1', 'S1']]);
    });

    /** ⚖ the maintainer 2026-12-21 (665b5ed0). ⛔ MUTANT: the panel drops `how`. */
    it('one was removed in the lab: said in those words, about that one', async () => {
        const p = await both();
        p.m.leave({ gone: true });
        expect(p.line()).toBe('"M1" was removed in the lab, so nothing was saved. Press Edit ▸ to open it again.');
        p.s.leave({ gone: false });
        expect(p.line()).toBe(`${LEFT('S1')} Press Edit ▸ to open it again.`);
    });

    it('a second room in the SAME lab is refused, and changes nothing for the rooms that are open', async () => {
        const p = await both();
        await p.press('M2');
        expect(p.line()).toBe('"M2" was not opened, because another room is still open in the maze lab. CLOSE that one first.');
        p.m.CLOSE();
        p.s.CLOSE();
        await settle();
        expect(p.wrote).toEqual([['M1', 'M1'], ['S1', 'S1']]);
    });

    it('a room still on its way is not given up for one in the other lab, but is for one in its own', async () => {
        const p = PANELS[which]();
        rig.holding = true;
        await p.press('M1');
        await p.press('S1');
        expect(rig.doors.map((d) => d.closed)).toEqual([0, 0]);
        await p.press('M2');
        expect(rig.doors.map((d) => d.closed)).toEqual([1, 0, 0]);
        expect(p.line()).toMatch(/^Editing "M2"/);
    });

    it('two presses on one room while its lab is being created: the last one counts, and the line stays "Editing"', async () => {
        const p = PANELS[which]();
        let go;
        rig.gate = new Promise((done) => { go = done; });
        rig.holding = true;
        const presses = [p.press('M1'), p.press('M1')];
        await settle();
        go();
        await Promise.all(presses);
        expect(rig.doors.map((d) => d.closed)).toEqual([1, 0]);
        expect(p.line()).toMatch(/^Editing "M1"/);
        rig.doors[1].CLOSE();
        await settle();
        expect(p.wrote).toEqual([['M1', 'M1']]);
    });
});

describe.each(Object.keys(PANELS))('%s: a press that a later one has replaced', (which) => {
    it('says nothing any more, whatever its door answers', async () => {
        const p = PANELS[which]();
        let first;
        rig.gate = new Promise((done) => { first = done; });
        const late = p.press('M1');
        await settle();
        rig.gate = null;
        await p.press('M2');
        expect(p.line()).toMatch(/^Editing "M2"/);
        first(); // the lab has M2 open, so it refuses M1 only now
        await late;
        expect(rig.doors).toHaveLength(1);
        expect(p.line()).toMatch(/^Editing "M2"/);
    });
});

describe('APWorld Editor: the bounce editor, whose door answers nothing', () => {
    it('maze open, then bounce: CLOSE of the maze room saves it and leaves the bounce room known', async () => {
        const p = PANELS['APWorld Editor']();
        await p.press('M1');
        await p.press('B1');
        expect(p.ui.roomEditorSession.region).toBe('B1');
        rig.doors[0].CLOSE();
        expect(p.wrote).toEqual([['M1', 'M1']]);
        expect(p.ui.roomEditorSession.region).toBe('B1');
        rig.doors[1].session.onSave({ room: 'B1' });
        expect(p.wrote[1]).toEqual(['B1', 'B1']);
        expect(p.ui.roomEditorSession).toBe(null);
    });

    it('maze open, then bounce, then another document: the maze room is given up and named', async () => {
        const p = PANELS['APWorld Editor']();
        await p.press('M1');
        await p.press('B1');
        p.replaceWorld();
        expect(p.line()).toBe(LEFT('M1'));
        rig.doors[0].CLOSE();
        expect(p.wrote).toEqual([]);
    });
});
