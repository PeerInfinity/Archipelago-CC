// The send half of the multiplayer test: when it ends, and that an unfinished run is RED and names what is missing.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { checkEveryLocation } from './testCases/multiclientTests.js';

// `rules`: location → the locations that must be checked before it is reachable. `events` are collected by the state
// manager itself, once reachable.
function makeWorld(rules, { events = [], collectsEvents = true } = {}) {
  const locations = new Map(Object.keys(rules).map((name, i) => [name, {
    name, region: 'R', id: events.includes(name) ? null : i + 1, item: { name: events.includes(name) ? `E ${name}` : 'Coin' },
  }]));
  const items = new Map([['Coin', { event: false }], ...events.map((n) => [`E ${n}`, { event: true }])]);
  const checked = new Set();
  const open = (n) => rules[n].every((need) => checked.has(need));
  const world = { sent: [], batches: 0 };
  world.stateManager = {
    getStaticData: () => ({ locations, items }),
    getSnapshot: () => ({
      checkedLocations: [...checked],
      regionReachability: { R: 'reachable' },
      locationReachability: Object.fromEntries([...locations.keys()].map((n) => [n, open(n) ? 'reachable' : 'unreachable'])),
    }),
    pingWorker: () => Promise.resolve(),
    batchCheckLocations: async (names) => {
      world.batches += 1;
      names.forEach((n) => checked.add(n));
      if (collectsEvents) for (const e of events) if (open(e)) checked.add(e);
    },
  };
  world.sendToServer = async (names) => { world.sent.push(...names); };
  world.log = vi.fn();
  return world;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const outcome = async (world) => {
  const result = checkEveryLocation(world).then((count) => ({ count }), (e) => ({ error: e.message }));
  await vi.advanceTimersByTimeAsync(60000);
  return result;
};

describe('checkEveryLocation', () => {
  it('ends as soon as every location is checked, events included, and tells the server of each one once', async () => {
    const world = makeWorld({ a: [], b: [], c: ['a'], ev: ['c'], d: ['ev'] }, { events: ['ev'] });
    expect(await outcome(world)).toEqual({ count: 5 });
    expect(world.sent.sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(world.batches).toBe(3);
  });

  it('a location that never becomes reachable: red, and named', async () => {
    const { error } = await outcome(makeWorld({ a: [], 'Locked chest': ['Locked chest'] }));
    expect(error).toMatch(/no progress for 10 seconds \(1\/2/);
    expect(error).toContain('"Locked chest"');
    expect(error).not.toContain('"a"');
  });

  it('an event nobody collected: red, and named', async () => {
    const { error } = await outcome(makeWorld({ a: [], ev: ['a'] }, { events: ['ev'], collectsEvents: false }));
    expect(error).toContain('"ev" (event');
  });

  it('no locations at all (0/0): red', async () => {
    expect((await outcome(makeWorld({}))).error).toMatch(/0\/0/);
  });
});
