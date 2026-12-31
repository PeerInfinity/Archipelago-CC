/**
 * The prices of the queue's walks (`walkPrices.js`), with a made-up substrate: when a walk is planned, how long its price is kept, and
 * who pays for a location. The maze's own walks, and what is paid for them: `mazeRoom/mazeQueuePrices.test.js` and
 * `mazeRoom/mazeWalkPrices.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WalkPrices } from './walkPrices.js';

const TILE = 2, CHECK = 30;
const go = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from}>${to}` });
const get = (locationName, region) => ({ type: 'locationCheck', locationName, sourceRegion: region });
const explore = (region) => ({ type: 'customAction', actionName: 'explore', sourceRegion: region });

let W, H, rows, held, planned, onPlanned;
/** Every move is three steps, a check two and the location; `H.on`: locations a walk steps on beside its goal; `H.no`: goals without a walk;
 * `H.far`: from this door every walk is three steps longer. */
const hook = {
  visitPlan: ({ warehouse, region, door, entries }) => {
    const nameOf = (e) => e.locationName ?? e.destinationRegion;
    return { world: warehouse.get(region).world, key: JSON.stringify([region, door?.exitName ?? null, held]), entryKeys: entries.map(nameOf), *plan() {
      const out = [];
      for (const e of entries) {
        yield;
        planned.push(nameOf(e));
        if (H.no.has(nameOf(e))) break;
        const step = (location = null) => ({ region: e.sourceRegion, location });
        out.push([step(), step(), ...(door && door.exitName === H.far ? [step(), step(), step()] : []), ...(H.on[nameOf(e)] ?? []).map(step), step(e.locationName ?? null)]);
      }
      return { rows: entries.map((_, i) => out[i] ?? null), exit: { exitName: H.takes ?? `${entries.at(-1).exitUsed}` } };
    } };
  },
  priceOf: ({ check }) => { const base = check ? CHECK : TILE; return { base, cost: base * H.xp }; },
};
beforeEach(() => {
  vi.useFakeTimers();
  planned = [];
  held = 0;
  H = { on: {}, no: new Set(), checked: [], loop: 0, xp: 1, takes: null, far: null, plain: new Set(['Menu']), start: 'A' };
  const rooms = new Map(['A', 'A2', 'B', 'C', 'D'].map((r) => [r, { world: { exits: new Map() } }]));
  onPlanned = vi.fn();
  W = new WalkPrices({ blockOf: (r) => r?.[0], hookOf: (r) => (H.plain.has(r) ? null : hook), warehouse: () => rooms, checked: () => H.checked, savedQueuesOf: () => [],
    loopStart: () => H.start, loop: () => H.loop, queueRows: () => rows, onPlanned });
});
afterEach(() => vi.useRealTimers());

const queue = (...entries) => { rows = entries.map((e) => ({ entry: e })); };
const costs = () => { const of = W.ofQueue(); return rows.map(({ entry }) => of(entry)?.cost ?? null); };
const settle = () => vi.advanceTimersByTimeAsync(100);
const MOVE = 3 * TILE, GET = 2 * TILE + CHECK;

describe('planning', () => {
  it('a read never plans: it orders, and when all is there the queue is told once', async () => {
    queue(go('A', 'B'), get('x', 'B'), go('B', 'C'), get('y', 'C'));
    expect([costs(), planned]).toEqual([[null, null, null, null], []]);
    costs();
    await settle();
    expect([costs(), planned, onPlanned.mock.calls.length]).toEqual([[MOVE, GET, MOVE, GET], ['B', 'x', 'C', 'y'], 1]);
    await settle();
    expect([planned.length, onPlanned.mock.calls.length]).toEqual([4, 1]);
  });
  it('while it goes on, each row changes once, visit by visit', async () => {
    vi.useRealTimers();
    queue(go('A', 'B'), get('x', 'B'), go('B', 'C'), get('y', 'C'));
    const seen = [costs()], clock = vi.spyOn(performance, 'now');
    let now = 0;
    clock.mockImplementation(() => (now += 100)); // a turn is over after one search
    while (!onPlanned.mock.calls.length) { await new Promise((r) => setTimeout(r, 0)); seen.push(costs()); }
    clock.mockRestore();
    const changes = rows.map((_, i) => seen.filter((s, n) => n > 0 && s[i] !== seen[n - 1][i]).length);
    expect([changes, seen.length > 5, seen.at(-1)]).toEqual([[1, 1, 1, 1], true, [MOVE, GET, MOVE, GET]]);
  });
  it.each([[false, 'the page gets its turn at every stop'], [true, 'a page nobody sees finishes the search it began']])('a plan that stops within its search, hidden %s: %s', async (hidden) => {
    const clock = vi.spyOn(performance, 'now'), { visitPlan } = hook, seen = [], had = globalThis.document;
    let now = 0, at = 0;
    clock.mockImplementation(() => (now += 1000)); // a turn is over after one stop
    hook.visitPlan = (v) => { const p = visitPlan(v); return { ...p, *plan() { for (at = 1; at <= 5; at += 1) yield true; return yield* p.plan(); } }; };
    globalThis.document = { hidden };
    try {
      queue(get('x', 'A'));
      costs();
      while (!onPlanned.mock.calls.length) { await vi.advanceTimersByTimeAsync(1); seen.push(at); expect(costs()).toEqual([planned.length ? GET : null]); }
    } finally { Object.assign(hook, { visitPlan }); globalThis.document = had; clock.mockRestore(); }
    expect(new Set(seen.filter((n) => n < 6)).size > 2).toBe(!hidden);
    if (hidden) expect(Math.min(...seen)).toBe(6);
  });
  it('an item while a plan is stopped within its search: the price that comes is the one for what is held now', async () => {
    const clock = vi.spyOn(performance, 'now'), { visitPlan } = hook, seen = new Set();
    let now = 0;
    clock.mockImplementation(() => (now += 1000));
    hook.visitPlan = (v) => { const p = visitPlan(v), then = held; return { ...p, *plan() { for (let i = 0; i < 5; i += 1) yield true; const r = yield* p.plan(); return then ? { ...r, rows: r.rows.map((s) => [...s, s[0]]) } : r; } }; };
    try {
      queue(get('x', 'A'));
      costs();
      await vi.advanceTimersByTimeAsync(2);
      held = 1;
      for (let i = 0; i < 60; i += 1) { seen.add(costs()[0]); await vi.advanceTimersByTimeAsync(1); }
    } finally { Object.assign(hook, { visitPlan }); clock.mockRestore(); }
    expect([[...seen], onPlanned.mock.calls.length]).toEqual([[null, GET + TILE], 1]);
  });
  it('an item: every row keeps its price until the new one is there', async () => {
    queue(go('A', 'B'), get('x', 'B'));
    costs(); await settle();
    held = 1;
    H.on.x = ['z'];
    expect(costs()).toEqual([MOVE, GET]);
    await settle();
    expect([costs(), planned.length, onPlanned.mock.calls.length]).toEqual([[MOVE, GET + CHECK], 4, 2]);
  });
  it('the beginning of a planned visit is planned; a visit in a room that was changed is not', async () => {
    queue(go('A', 'B'), get('x', 'B'), get('y', 'B'));
    costs(); await settle();
    queue(go('A', 'B'), get('x', 'B'));
    expect([costs(), planned.length]).toEqual([[MOVE, GET], 3]);
    W._host.warehouse().set('B', { world: { exits: new Map() } });
    queue(go('A', 'B'), get('x', 'B'));
    expect(costs()).toEqual([MOVE, null]);
  });
  it('other rules: nothing is known any more, and a plan under way is dropped', async () => {
    queue(go('A', 'B'), get('x', 'B'));
    costs(); await settle();
    held = 1; costs();
    W.forget();
    await settle();
    expect([costs(), planned.length]).toEqual([[null, null], 2]);
  });
  it('a plan that throws: the plain price, said once, and the rest goes on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    H.on = { get x() { throw new Error('no'); } };
    queue(go('A', 'B'), get('x', 'B'), go('B', 'C'), get('y', 'C'));
    costs(); await settle();
    expect([costs(), warn.mock.calls.length]).toEqual([[MOVE, null, null, GET], 1]);
    await settle();
    expect(warn.mock.calls.length).toBe(1);
  });
});

describe('where a visit begins', () => {
  const doors = () => [...W._plans.keys()].map((k) => JSON.parse(k).slice(0, 2));
  it('the loop\'s start; then behind the exit that the walk took, or the one queued when there is no walk', async () => {
    H.takes = 'another';
    queue(go('A', 'B'), go('B', 'C'));
    costs(); await settle();
    expect(doors()).toEqual([['A', null], ['B', 'another']]);
    H.takes = null; H.plain.add('A');
    queue(go('A', 'B'), go('B', 'C'));
    costs(); await settle();
    expect(doors().at(-1)).toEqual(['B', 'A>B']);
  });
  it('behind a room that is not paid by the step; not known behind nothing', async () => {
    H.start = 'Menu';
    queue(go('Menu', 'B'), get('x', 'B'));
    costs(); await settle();
    expect([costs(), doors()]).toEqual([[null, GET], [['B', 'Menu>B']]]);
    queue(get('x', 'B'));
    costs(); await settle();
    expect([costs(), planned.length]).toEqual([[null], 1]);
  });
  it('an entry that keeps how its visit was entered, for its move was taken out', async () => {
    queue({ ...get('x', 'B'), enteredVia: { sourceRegion: 'C', exitUsed: 'C>B' } });
    costs(); await settle();
    expect([costs(), doors()]).toEqual([[GET], [['B', 'C>B']]]);
  });
  it('... but the way the queue really comes counts first: the move before it, or the start of the loop', async () => {
    const kept = { enteredVia: { sourceRegion: 'C', exitUsed: 'C>B' } };
    queue(go('A', 'B'), { ...get('x', 'B'), ...kept });
    costs(); await settle();
    expect(doors()).toEqual([['A', null], ['B', 'A>B']]);
    queue({ ...get('y', 'A'), ...kept });
    costs(); await settle();
    expect(doors().at(-1)).toEqual(['A', null]);
  });
  it('a room come back to behind a detour is planned from the way back', async () => {
    queue(get('x', 'A'), go('A', 'D'), go('D', 'A'), get('y', 'A'), go('A', 'B'));
    costs(); await settle();
    expect(doors()).toEqual([['A', null], ['D', 'A>D'], ['A', 'D>A']]);
    expect(costs()).toEqual([GET, MOVE, MOVE, GET, MOVE]);
  });
  it('the door the player really came in by counts for that room, though the entry they are at had its walk from the planned one', async () => {
    H.far = 'C>B';
    queue(go('A', 'B'), go('B', 'C'), go('C', 'B'), go('B', 'D'));
    costs(); await settle();
    expect(costs()).toEqual([MOVE, MOVE, MOVE, MOVE + 3 * TILE]);
    rows[0].begun = rows[1].begun = true;
    expect(costs()[1]).toBe(MOVE);
    rows[1].door = { arrivalKey: 'by C', sourceRegion: 'C', exitName: 'C>B', into: 'B' };
    costs(); await settle();
    expect(costs()).toEqual([MOVE, MOVE + 3 * TILE, MOVE, MOVE + 3 * TILE]);
    const made = planned.length;
    held = 1; // as after something the player took: a walk under way is kept, not planned anew
    expect(costs()[1]).toBe(MOVE + 3 * TILE);
    held = 0;
    expect(planned.length).toBe(made);
    H.loop += 1;
    for (const row of rows) { delete row.begun; delete row.door; }
    costs(); await settle();
    expect(costs()).toEqual([MOVE, MOVE, MOVE, MOVE + 3 * TILE]);
  });
  it('a step between two parts of a level goes on in the same visit', async () => {
    queue(go('A', 'A2'), go('A2', 'B'));
    costs(); await settle();
    expect([costs(), doors()]).toEqual([[MOVE, MOVE], [['A', null]]]);
  });
});

describe('no price of its own', () => {
  it('behind an Explore no entry has the price of another one, whatever was planned before', async () => {
    const shown = [MOVE, GET, null, null, null], withExplore = () => queue(go('A', 'B'), get('x', 'B'), explore('B'), get('y', 'B'), go('B', 'C'));
    queue(go('A', 'B'), get('x', 'B'), get('y', 'B'), go('B', 'C'));
    costs(); await settle();
    expect(costs()).toEqual([MOVE, GET, GET, MOVE]);
    withExplore();
    const { length } = planned;
    expect([costs(), planned.length]).toEqual([shown, length]); // the plan before answers for the first two
    const of = W.ofPath(rows.map((r) => r.entry)); // and for who asks for a path, as the Bot does
    expect(rows.map(({ entry }) => of(entry)?.cost ?? null)).toEqual(shown);
  });
  it('a goal without a walk, an Explore and what follows it in the visit; the next level is planned again', async () => {
    H.no.add('x');
    queue(go('A', 'B'), get('x', 'B'), go('B', 'C'), get('y', 'C'), explore('C'), go('C', 'D'), get('z', 'D'));
    costs(); await settle();
    expect(costs()).toEqual([MOVE, null, null, GET, null, null, GET]);
  });
  it('a block that plays a recording, and a room that is not paid by the step', async () => {
    H.plain.add('C');
    queue(go('A', 'B'), get('x', 'B'), go('B', 'C'), get('y', 'C'));
    for (const r of rows.slice(1, 3)) r.recorded = true;
    costs(); await settle();
    expect([costs(), planned]).toEqual([[MOVE, null, null, null], ['B']]);
  });
});

describe('a location is paid once', () => {
  const met = async () => { costs(); await settle(); return costs(); };
  it('by the first entry that steps on it, its own or on the way; checked: an ordinary step', async () => {
    H.on = { B: ['y'], x: ['y'] };
    queue(go('A', 'B'), get('x', 'B'), get('y', 'B'));
    expect(await met()).toEqual([MOVE + CHECK, GET + TILE, MOVE]);
    H.checked = ['y'];
    expect(costs()).toEqual([MOVE + TILE, GET + TILE, MOVE]);
  });
  it('by an entry before it that has no walk: at its plain price', async () => {
    H.plain.add('A');
    queue(get('x', 'A'), go('A', 'B'), get('x', 'B'));
    expect(await met()).toEqual([null, null, MOVE]);
  });
  it('an entry that is being played or done keeps what it had, until a new loop begins', async () => {
    H.on.x = ['y'];
    queue(go('A', 'B'), get('x', 'B'), get('y', 'B'));
    const was = await met();
    expect(was).toEqual([MOVE, GET + CHECK, MOVE]);
    for (const r of rows.slice(0, 2)) r.begun = true;
    H.checked = ['y']; held = 1;
    expect(await met()).toEqual(was);
    H.checked = ['y', 'x'];
    expect(await met()).toEqual(was);
    H.loop = 1;
    expect(await met()).toEqual([MOVE, 3 * TILE + TILE, MOVE]);
  });
  it('the XP of now counts, and `base` leaves it out', async () => {
    queue(get('x', 'A'));
    await met();
    H.xp = 0.5;
    expect(W.ofQueue()(rows[0].entry)).toEqual({ base: GET, cost: GET / 2 });
  });
});

describe('another path', () => {
  const path = [go('A', 'B'), get('x', 'B'), explore('B')];
  it('no answer until it is planned, then at once, and nothing is told for the queue', async () => {
    expect(W.ofPath(path)).toBe(null);
    const ready = vi.fn();
    W.whenPlanned(path).then(ready);
    await settle();
    expect([ready.mock.calls.length, path.map((e) => W.ofPath(path)(e)?.cost ?? null), onPlanned.mock.calls.length]).toEqual([1, [MOVE, GET, null], 0]);
    // the bot asks for the shorter ones after it
    expect(W.ofPath([path[0], explore('B')])).not.toBe(null);
  });
  it('other rules: who waits for it is told, and asks again', async () => {
    const ready = vi.fn();
    W.whenPlanned(path).then(ready);
    queue(...path.slice(0, 2)); costs();
    W.forget();
    await settle();
    expect([ready.mock.calls.length, W.ofPath(path), onPlanned.mock.calls.length]).toEqual([1, null, 0]);
  });
  it('whatever throws: who waits is told, has the plain prices, and it is said once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), { visitPlan } = hook, asked = [];
    const boom = () => { throw new Error('no'); };
    try {
      // the substrate's answer in a turn, and the making of the plan
      for (const broken of [boom, (visit) => ({ ...visitPlan(visit), plan: boom })]) {
        W.forget(); warn.mockClear();
        const ready = vi.fn();
        W.whenPlanned(path).then(ready);
        hook.visitPlan = (visit) => { asked.push(1); return broken(visit); };
        await settle();
        expect([ready.mock.calls.length, path.map((e) => W.ofPath(path)(e)), warn.mock.calls.length]).toEqual([1, [null, null, null], 1]);
        const before = asked.length;
        await settle();
        expect(asked.length).toBe(before); // no turn goes on
        hook.visitPlan = visitPlan;
      }
    } finally { hook.visitPlan = visitPlan; warn.mockRestore(); }
  });
  it('a reader that throws when the queue is told: the turns go on for who else waits, and for later', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onPlanned.mockImplementationOnce(() => { throw new Error('a reader'); });
    queue(go('A', 'C'));
    costs();
    const ready = vi.fn();
    W.whenPlanned(path).then(ready);
    await settle();
    expect([ready.mock.calls.length, warn.mock.calls.length]).toEqual([1, 1]);
    queue(go('A', 'D'));
    costs(); await settle();
    expect(costs()).toEqual([MOVE]);
    warn.mockRestore();
  });
  it('the queue\'s kept prices are not touched by it', async () => {
    queue(...path.slice(0, 2));
    costs(); await settle();
    rows[1].begun = true;
    H.checked = ['x'];
    W.ofPath(path);
    expect(costs()).toEqual([MOVE, GET]);
  });
});
