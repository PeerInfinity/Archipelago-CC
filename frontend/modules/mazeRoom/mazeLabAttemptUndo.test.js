/**
 * UNDO TAKES BACK AN ATTEMPT, then the edits before it (⚖ the maintainer 2026-12-22), in rooms without things and with. Driven
 * through the functions the page's buttons call (`mazeLabAttemptUndo`); the clicks are the in-app row `maze-lab-attempt-undo`.
 */
import { describe, expect, it } from 'vitest';
import {
    agreementWithPayload, applyEdits, certifyInto, describeState, generateStep, generateWithDirectives, labPayload, loadPayload, paletteFor, planFrames,
    projectSession, savedLevelOf, solveState, undoEdit,
} from './mazeLab.js';
import { ATTEMPT_UNDO_TEXTS, arrive, attemptOn, noEditsText, redoCountOf, redoOn, undoOn } from './mazeLabAttemptUndo.js';

const SIZE = { width: 9, height: 7 };
const text = (v) => JSON.parse(JSON.stringify(v));
const level = (at) => JSON.stringify(savedLevelOf(at.state.record));
const file = (at) => JSON.stringify(labPayload(at.state));
const count = (at) => at.state.edits.length;
const tile = (at, [x, y]) => at.state.record.tiles[y * at.state.record.width + x];
const last = (at) => at.state.directives.at(-1);
const setTile = ([x, y], t) => ({ op: 'setTile', x, y, tile: t });
const thing = (id, kind, x, y) => ({ id, x, y, kind, concept: `my:${kind}/${id}`, name: `The ${id}`, color: '#c4c9d2', symbol: 'P', description: 'd', says: 's' });
/** A press in EDIT, as the tool and the page do it. */
function press(at, op) {
    const res = at.session.apply(op);
    expect(res.applied, res.description).toBe(true);
    return sync(at);
}
const sync = (at) => ({ ...at, state: projectSession(at.state, at.session) });
const undo = (at) => undoOn(at).at;
const redo = (at) => redoOn(at).at;
const WALL = { template: 'wall-segment', params: { ori: 'h', len: 1 }, bound: 1 };
const on = ([x, y]) => ({ ...WALL, anchor: { tx: x, ty: y } });
/** Where nothing can stand: the entrance. */
const REFUSED = on([0, 0]);
const keep = (at, spec) => { const out = attemptOn(at, spec); expect(last(out).outcome).toBe('KEPT'); return out; };
const refuse = (at, spec = REFUSED) => { const out = attemptOn(at, spec); expect(last(out).outcome).not.toBe('KEPT'); return out; };
const [P, Q, R, S] = [[4, 5], [2, 3], [7, 1], [5, 1]];

const ROOMS = {
    'without things': () => arrive(generateStep({ seed: 6, step: 0, ...SIZE })),
    'with things': () => {
        const p = text(labPayload(generateStep({ seed: 6, step: 0, ...SIZE })));
        p.level.things = [thing('a', 'character', 3, 3), thing('b', 'object', 2, 3), thing('c', 'info', 1, 5)];
        return arrive(loadPayload(p));
    },
};

describe.each(Object.entries(ROOMS))('a room %s', (_name, room) => {
    it('wall, ATTEMPT elsewhere: UNDO takes the ATTEMPT, then the wall', () => {
        const first = room();
        const painted = press(first, setTile(P, 'wall'));
        const kept = keep(painted, on(Q));
        expect([tile(kept, P), tile(kept, Q), count(kept)]).toEqual([1, 1, 0]);
        const back = undoOn(kept);
        expect(back.attempt).toBe(last(kept));
        expect([tile(back.at, P), tile(back.at, Q), count(back.at)]).toEqual([1, 0, 1]);
        expect(level(back.at)).toBe(level(painted));
        expect(back.at.state.directives).toEqual(first.state.directives);
        expect(back.at.state.trace).toEqual(first.state.trace);
        expect(back.at.state.keptTemplates).toEqual(first.state.keptTemplates);
        const start = undo(back.at);
        expect(level(start)).toBe(level(first));
        expect(undoOn(start)).toBe(null);
        expect(level({ state: undoEdit(undoEdit(kept.state)) })).toBe(level(first)); // the headless spelling
    });

    it('wall, floor, ATTEMPT there: its wall is there at once, after another edit and after opening the room again', () => {
        const kept = keep(press(press(room(), setTile(P, 'wall')), setTile(P, 'floor')), on(P));
        expect(tile(kept, P)).toBe(1);
        const more = press(kept, setTile(R, 'wall'));
        expect([tile(more, P), tile(more, R), count(more)]).toEqual([1, 1, 1]);
        expect(tile(arrive(more.state), P)).toBe(1);
        expect(tile(undo(more), P)).toBe(1);
    });

    it('a refused ATTEMPT leaves room, base, edits, UNDO and REDO as they were', () => {
        const one = press(room(), setTile(P, 'wall'));
        const two = undo(press(one, setTile(R, 'wall')));
        const out = refuse(two);
        expect(out.state.record).toBe(two.state.record);
        expect(out.state.baseRecord).toBe(two.state.baseRecord);
        expect(out.state.edits).toBe(two.state.edits);
        const redone = redo(out);
        expect(tile(redone, R)).toBe(1);
        const back = undo(undo(redone));
        expect([tile(back, R), tile(back, P)]).toEqual([0, 0]);
        expect(back.state.directives).toHaveLength(1);
    });

    it('two ATTEMPTs and edits between: every room comes back, byte for byte, down and up again', () => {
        const rooms = [room()];
        const go = (f) => rooms.push(f(rooms.at(-1)));
        go((a) => press(a, setTile(P, 'wall')));
        go((a) => keep(a, on(Q)));
        go((a) => press(a, setTile(R, 'wall')));
        go((a) => keep(a, on(S)));
        go((a) => press(a, setTile(P, 'floor')));
        const files = rooms.map(level);
        const lines = rooms.map((a) => (a.state.directives ?? []).length);
        let at = rooms.at(-1);
        for (let i = rooms.length - 2; i >= 0; i -= 1) {
            at = undo(at);
            expect([level(at), (at.state.directives ?? []).length]).toEqual([files[i], lines[i]]);
        }
        for (let i = 1; i < rooms.length; i += 1) {
            expect(redoCountOf(at)).toBe(rooms.length - i);
            at = redo(at);
            expect([level(at), (at.state.directives ?? []).length]).toEqual([files[i], lines[i]]);
        }
        expect(redoOn(at)).toBe(null);
    });

    it('the same ATTEMPT after UNDO lands at the same place, also when a refused one came after it', () => {
        const start = press(room(), setTile(P, 'wall'));
        const drawn = { template: 'wall-segment', params: {}, bound: 5 };
        const kept = keep(start, drawn);
        const both = refuse(kept);
        expect(both.state.directives).toHaveLength(2);
        const back = undo(both);
        expect(back.state.directives ?? []).toHaveLength(0);
        expect(file(keep(back, drawn))).toBe(file(kept));
    });

    it.each([
        ['a new edit', (a) => press(a, setTile(R, 'wall'))],
        ['the same edit, undone and made again', (a) => press(undo(a), setTile(P, 'wall'))],
        ['another ATTEMPT', (a) => keep(a, on(S))],
        ['a refused ATTEMPT', (a) => refuse(a)],
        ['"CLEAR the directives" and a change of the roster (both arrive anew)', (a) => arrive({ ...a.state })],
    ])('REDO of an ATTEMPT is ended by %s', (_what, then) => {
        const back = undo(keep(press(room(), setTile(P, 'wall')), on(Q)));
        expect(tile(redo(back), Q)).toBe(1);
        expect(redoOn(then(undo(keep(press(room(), setTile(P, 'wall')), on(Q)))))).toBe(null);
    });

    it('the certificate is that of the room on screen: the ATTEMPT\'s own solve, then the one before it', () => {
        const start = room();
        const solved = { ...start, state: certifyInto(start.state, start.session) };
        const line = (at) => describeState(at.state).split('  ·  ').find((s) => s.includes('CERTIFIED'));
        const before = solved.state.certification.steps;
        // a column of walls with its gap at the far end; then the oracle's walk of this room, step by step in the engine
        const column = [0, 1, 2, 3, 4, 5].map((y) => on([3, y]));
        const kept = column.reduce((at, spec) => keep(at, spec), solved);
        const { steps } = kept.state.certification;
        const frames = planFrames(kept.state, solveState(kept.state));
        expect(frames).toHaveLength(steps + 1);
        const goal = [...kept.state.record.exits.values()][0];
        expect(frames.at(-1).player).toMatchObject({ x: goal.x, y: goal.y });
        expect(steps).toBeGreaterThan(before);
        expect(line(kept)).toBe(`CERTIFIED — the oracle walked ${steps} step(s) to the goal`);
        expect(kept.state.certified).toBe(true);
        expect(refuse(kept).state.certification).toBe(kept.state.certification);
        let back = press(refuse(kept), setTile(P, 'wall'));
        expect(line(back)).toMatch(/^UNCERTIFIED/);
        for (let i = 0; i <= column.length; i += 1) back = undo(back);
        expect(back.state.certified).toBe(true);
        expect(line(back)).toBe(`CERTIFIED — the oracle walked ${before} step(s) to the goal`);
        const plain = undo(keep(room(), on(Q)));
        expect(line(plain)).toMatch(/^UNCERTIFIED/);
    });

    it('UNDO after "CLEAR the directives": the room and the lines from before the ATTEMPT', () => {
        const one = keep(press(room(), setTile(P, 'wall')), on(Q));
        const two = keep(one, on(S));
        const back = undoOn(arrive(Object.freeze({ ...two.state, directives: Object.freeze([]) })));
        expect(back.attempt.at).toEqual({ tx: S[0], ty: S[1] });
        expect(level(back.at)).toBe(level(one));
        expect(back.at.state.directives).toEqual(one.state.directives);
    });

    it('UNDO keeps the roster of now', () => {
        const roster = { axis: 'families', names: ['x'] };
        const kept = keep(room(), on(Q));
        const back = undo(arrive({ ...kept.state, roster }));
        expect(back.state.roster).toEqual(roster);
        expect(redo(back).state.roster).toEqual(roster);
    });

    it('the file: loads to the same room, never holds a state before, and UNDO after the load has nothing', () => {
        const kept = press(keep(press(room(), setTile(P, 'wall')), on(Q)), setTile(R, 'wall'));
        for (const key of ['beforeAttempt', 'takenBack', 'baseRecord']) expect(file(kept)).not.toContain(key);
        const loaded = arrive(loadPayload(text(labPayload(kept.state))));
        expect(level(loaded)).toBe(level(kept));
        expect(undoOn(loaded)).toBe(null);
        expect(redoOn(loaded)).toBe(null);
    });

    it('the EDIT panel\'s words for an empty list', () => {
        const kept = keep(room(), on(Q));
        expect(noEditsText(room().state)).toBe(ATTEMPT_UNDO_TEXTS.noEdits);
        expect(noEditsText(kept.state)).toBe(ATTEMPT_UNDO_TEXTS.noEditsSince);
        expect(noEditsText(undo(kept).state)).toBe(ATTEMPT_UNDO_TEXTS.noEdits);
        expect(noEditsText(loadPayload(text(labPayload(kept.state))))).toBe(ATTEMPT_UNDO_TEXTS.noEdits);
    });
});

it('things: an erased character comes back with the second UNDO; one the ATTEMPT moved goes back with the first', () => {
    const where = (at) => Object.fromEntries(at.state.record.things.map((t) => [t.id, `${t.x},${t.y}`]));
    const start = ROOMS['with things']();
    const all = { a: '3,3', b: '2,3', c: '1,5' };
    expect(where(start)).toEqual(all);
    const erased = press(start, { op: 'clearEntity', x: 3, y: 3, thingsFirst: true });
    const { a: _a, ...rest } = all;
    expect(where(erased)).toEqual(rest);
    const kept = keep(erased, on(Q)); // on the object's tile
    expect(where(kept).b).not.toBe('2,3');
    expect(where(undo(kept))).toEqual(rest);
    expect(where(undo(undo(kept)))).toEqual(all);
});

describe('seeded walks of edits and ATTEMPTs', () => {
    const NAMES = paletteFor('maze-v1').templates.map((t) => t.name);
    const replay = (p) => {
        const state = generateWithDirectives({
            seed: p.seed, biome: p.biome, step: p.bounds.obstacleTarget, bounds: p.bounds, budget: p.budget, width: p.width, height: p.height, directed: p.directives,
        });
        return p.edits.length ? applyEdits(state, p.edits) : state;
    };
    it('every room comes back down and up; every file replays (`?gen=`)', () => {
        const seen = { kept: 0, refused: 0, undone: 0, listed: 0 };
        for (let seed = 1; seed <= 60; seed += 1) {
            let r = seed * 7919;
            const rnd = (n) => { r = (r * 1103515245 + 12345) & 0x7fffffff; return (r >> 8) % n; };
            let at = arrive(generateStep({ seed, step: seed % 3, ...SIZE }));
            const rooms = [at];
            for (let i = 0; i < 9; i += 1) {
                const [x, y] = [rnd(9), rnd(7)];
                if (rnd(3) === 0) {
                    const next = attemptOn(at, { template: NAMES[rnd(NAMES.length)], params: {}, ...(rnd(2) ? { bound: 1, anchor: { tx: x, ty: y } } : { bound: 5 }) });
                    const kept = last(next).outcome === 'KEPT';
                    seen[kept ? 'kept' : 'refused'] += 1;
                    seen.listed += Object.hasOwn(last(next), 'edits') ? 1 : 0;
                    at = next;
                    if (kept) rooms.push(at);
                } else if (at.session.apply(setTile([x, y], rnd(2) ? 'wall' : 'floor')).applied) {
                    at = sync(at);
                    rooms.push(at);
                }
            }
            const p = text(labPayload(at.state));
            const again = replay(p);
            expect(agreementWithPayload(p, again).differences, `seed ${seed}`).toEqual([]);
            const files = rooms.map(level);
            for (let i = files.length - 2; i >= 0; i -= 1) { at = undo(at); seen.undone += 1; expect(level(at), `seed ${seed}`).toBe(files[i]); }
            expect(undoOn(at)).toBe(null);
            for (let i = 1; i < files.length; i += 1) { at = redo(at); expect(level(at), `seed ${seed}`).toBe(files[i]); }
        }
        for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(20);
    });

    it('wall, floor, then a refused ATTEMPT or two: the file\'s edits are made once', () => {
        const painted = press(press(ROOMS['without things'](), setTile(P, 'wall')), setTile(P, 'floor'));
        const p = text(labPayload(press(refuse(refuse(painted)), setTile(R, 'wall')).state));
        expect(p.directives.map((d) => d.edits.length)).toEqual([2, 2]);
        expect(replay(p).edits).toHaveLength(3);
        expect(agreementWithPayload(p, replay(p)).differences).toEqual([]);
    });

    it('a file from before ATTEMPTs listed their edits replays as it did: directives, then edits', () => {
        const at = keep(ROOMS['without things'](), on(Q));
        const p = text(labPayload(press(at, setTile(P, 'wall')).state));
        expect(p.directives.some((d) => Object.hasOwn(d, 'edits'))).toBe(false);
        expect(agreementWithPayload(p, replay(p)).agrees).toBe(true);
    });
});
