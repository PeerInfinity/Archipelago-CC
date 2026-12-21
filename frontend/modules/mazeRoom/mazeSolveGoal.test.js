/** lab-maze-older-issues (d) — SOLVE walks to where the goal stands now, also after the exit tool moved it (⚖ the maintainer 2026-12-20). */
import { describe, expect, it } from 'vitest';
import { createEditSession } from '../procgenCore/editCore.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { applyDirective, applyEditOpToState, certify, generateStep, labPayload, loadPayload, solveState } from './mazeLab.js';

const generated = () => generateStep({ seed: 1, step: 0 });
/** The same room as a file from elsewhere: its goal has another exit's id. */
const loaded = () => {
    const payload = JSON.parse(JSON.stringify(labPayload(generated())));
    const level = payload.level ?? payload;
    level.exits[0].exit_id = 'exit_0';
    return loadPayload(payload);
};
const press = (state, op) => {
    const out = applyEditOpToState(state, op);
    expect(out.result.ok, out.result.description).toBe(true);
    return out.state;
};
const goalOf = (state) => [...state.record.exits.values()][0];
const endOf = (state) => { const r = solveState(state); return { verdict: r.verdict, at: r.certification?.endedAt }; };
const reload = (state) => loadPayload(JSON.parse(JSON.stringify(labPayload(state))));

describe.each([['a generated room', generated], ['a loaded room, whose goal has another id', loaded]])('%s', (_name, room) => {
    it('goal moved: SOLVE ends on its new tile, as after a save and a load', () => {
        const before = room();
        const { exit_id: id, x, y } = goalOf(before);
        const moved = press(before, { op: 'setExit', x: 5, y: 5, exit_id: id });
        expect({ x, y }).not.toEqual({ x: 5, y: 5 });
        expect(endOf(before)).toMatchObject({ verdict: 'SOLVED', at: { x, y } });
        expect(endOf(moved)).toMatchObject({ verdict: 'SOLVED', at: { x: 5, y: 5 } });
        expect(endOf(reload(moved))).toEqual(endOf(moved));
        expect(certify(moved).certification.endedAt).toMatchObject({ x: 5, y: 5 });
    });

    it('goal moved, then ATTEMPT: what is kept is solved to the new tile', () => {
        const before = room();
        const moved = press(before, { op: 'setExit', x: 5, y: 5, exit_id: goalOf(before).exit_id });
        const out = applyDirective(moved, { template: 'wall-segment', params: { ori: 'v', len: 1 } }, 0);
        expect(out.directives.at(-1).outcome).toBe('KEPT');
        expect(endOf(out)).toMatchObject({ verdict: 'SOLVED', at: { x: 5, y: 5 } });
    });

    it('a second exit placed: SOLVE still goes to the goal', () => {
        const before = room();
        const { x, y } = goalOf(before);
        expect(endOf(press(before, { op: 'setExit', x: 5, y: 5, exit_id: null }))).toMatchObject({ verdict: 'SOLVED', at: { x, y } });
    });

    describe('goal deleted, other exits left: SOLVE ends where it does after a save and a load', () => {
        const place = (state, x, y) => press(state, { op: 'setExit', x, y, exit_id: null });
        const goalless = (state) => press(state, { op: 'clearExit', x: goalOf(state).x, y: goalOf(state).y });
        const agrees = (state, at) => {
            expect(endOf(state)).toMatchObject({ verdict: 'SOLVED', at });
            expect(endOf(reload(state))).toEqual(endOf(state));
        };

        it('one exit left', () => agrees(goalless(place(room(), 5, 5)), { x: 5, y: 5 }));

        it('two exits left, and the first of them moved', () => {
            const state = goalless(place(place(room(), 5, 5), 3, 5));
            agrees(state, { x: 5, y: 5 });
            agrees(press(state, { op: 'setExit', x: 4, y: 2, exit_id: goalOf(state).exit_id }), { x: 4, y: 2 });
        });

        it('a new exit placed after the deletion', () => agrees(place(goalless(place(room(), 5, 5)), 3, 5), { x: 5, y: 5 }));

        it('a wall on the goal\'s old tile doesn\'t matter; undo of the deletion brings the goal back', () => {
            const before = place(room(), 5, 5);
            const { x, y } = goalOf(before);
            const session = createEditSession(mazeEditAdapter, before.record);
            expect(session.apply({ op: 'clearExit', x, y }).ok).toBe(true);
            expect(session.apply({ op: 'setTile', x, y, tile: 'wall' }).ok).toBe(true);
            agrees({ ...before, record: session.record() }, { x: 5, y: 5 });
            session.undo();
            session.undo();
            expect(endOf({ ...before, record: session.record() })).toMatchObject({ verdict: 'SOLVED', at: { x, y } });
        });
    });
});
