/**
 * A small MADE-UP solve recording, for the tests and the page check. No game data: one 10x10-cell room, one ask with a
 * failed "Walking only" pass (an enemy ends two routes, the second an exact repeat) and a "Dashes allowed" pass that
 * finds a dash, and one movement search. `<img>` in an enemy's id is there to prove the page shows file text as text.
 */
export const SAMPLE_ENEMY = 'wallflyer@16,16<img src=x onerror="window.__ran=true">';

export function sampleRecording({ v = 1 } = {}) {
    const node = (id, parent, kind, name, t, d, w, result = 'ok', more = {}) => ({ k: 'node', id, parent, kind, name, t, d, u: 0, w, result, why: null, whyKind: null, data: null, ...more });
    const preview = (id, parent, t, d, path, end, more = {}) => ({ k: 'preview', id, parent, t, d, u: 0, level: 1, tick: 5, path, wps: [[30, 10]], tolerance: 1, opts: [], end, why: null, bodies: [[SAMPLE_ENEMY, 0, 0]], hits: [], ...more });
    const rows = Array.from({ length: 10 }, (_, i) => (i === 0 || i === 9 ? '##########' : '#........#'));
    const lines = [
        { k: 'header', v, name: 'sample', commit: '0000000000', recordedAt: '2026-12-20T00:00:00Z', level: 1, goal: { kind: 'reach-exit', exit: { x: 0, y: 8 } },
            entry: { x: 8, y: 8 }, ticksBefore: 3, setUp: { from: 2, arrivalTicks: 3 }, strip: null, rooms: { 1: { cell: 4, rows } } },
        { k: 'path', id: 0, n: 4, xy: [80, 80, 20, 0, 20, 0, 20, 0], held: [['R', 4]] },
        { k: 'path', id: 1, n: 3, xy: [80, 80, 0, 20, 0, 20], held: [['D', 2], ['P', 1]] },
        { k: 'track', id: 0, n: 4, xy: [160, 160, -10, 0, -10, 0, -10, 0] },
        preview(6, 5, 10, 20, 0, 'stopped', { hits: [[SAMPLE_ENEMY, 3]] }),
        preview(7, 5, 30, 20, 0, 'stopped', { hits: [[SAMPLE_ENEMY, 3]] }),
        node(5, 4, 'option', 'dodge', 5, 50, 2, 'failed', { why: 'every wait is dangerous', whyKind: 'danger' }),
        node(8, 4, 'option', 'time', 55, 1, 0, 'failed'),
        node(10, 9, 'search', 'mover', 60, 100, 3, 'failed', { why: 'budget', whyKind: 'bound', data: { expansions: 9, tried: 30, cell: 4, cells: [[2, 2, 20, 1], [3, 2, 10, 5]] } }),
        node(9, 4, 'option', 'kill', 58, 104, 3, 'failed', { data: { target: 'bob@1,1' } }),
        node(11, 4, 'option', 'time', 163, 1, 0, 'failed', { why: 'too far', whyKind: 'bound' }),
        node(4, 3, 'climb', 'climb', 4, 162, 5, 'failed', { whyKind: 'danger', why: 'nothing works' }),
        node(3, 2, 'walk', 'walk', 3, 165, 5, 'failed', { whyKind: 'danger', why: 'nothing works' }),
        node(2, 1, 'pass', 'none', 2, 168, 5, 'failed', { whyKind: 'danger', why: 'nothing works' }),
        preview(14, 13, 181, 10, 0, 'arrived'),
        preview(15, 13, 191, 10, 1, 'crossed'),
        preview(16, 13, 201, 10, 1, 'crossed', { tick: 6 }),
        node(13, 12, 'dash', 'planSwordDash', 180, 40, 4, 'ok', { data: { baseline: 4, ticks: 3, previews: [14, 15, 16], candidates: [[0, 'D', 'accepted', 3, null], [1, 'D', 'danger', null, 'hit at tick 8']] } }),
        node(12, 1, 'pass', 'all', 172, 60, 4, 'ok'),
        node(1, null, 'ask', 'first ask', 0, 240, 9, 'ok', { data: { budget: 640, ticks: 3 } }),
        { k: 'footer', end: 'solved', ms: 250, recorderMs: 1, asks: [{ name: 'first ask', budget: 640, ok: true, kind: null, work: 9, ticks: 3, ms: 240 }], lines: {} },
    ];
    return `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`;
}
