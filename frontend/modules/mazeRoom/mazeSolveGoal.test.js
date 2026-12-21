/** lab-maze-older-issues (d) — SOLVE walks to where the goal stands now, also after the exit tool moved it (⚖ the maintainer 2026-12-20). */
import { describe, expect, it } from 'vitest';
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
});
