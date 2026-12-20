/** carryStateIntoLoadOf: the state is kept by the load of exactly that document, and by no other. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { StateManagerProxy } from './stateManagerProxy.js';

const originalWorker = globalThis.Worker;
let posted;
let proxy;
beforeAll(() => {
  globalThis.Worker = class {
    postMessage(m) { posted.push(m); }
    terminate() {}
    addEventListener() {}
  };
});
afterAll(() => { globalThis.Worker = originalWorker; });
beforeEach(() => {
  posted = [];
  proxy = new StateManagerProxy({ publish: () => {}, subscribe: () => () => {} });
});

const load = (doc) => proxy.loadRules(doc, { playerId: '1' });
/** Per load sent to the worker: did it ask to keep the state? */
const carried = () => posted.filter((m) => m.command === StateManagerProxy.COMMANDS.LOAD_RULES)
  .map((m) => JSON.stringify(m).includes('"carryState":true'));

describe('carryStateIntoLoadOf', () => {
  it('holds for one load of that document', async () => {
    const doc = { regions: {} };
    proxy.carryStateIntoLoadOf(doc);
    await load(doc);
    await load(doc);
    expect(carried()).toEqual([true, false]);
  });

  it('a file loaded first has its own state, and ends the request', async () => {
    const doc = { regions: {} };
    proxy.carryStateIntoLoadOf(doc);
    await load({ regions: {} }); // equal, not the same
    await load(doc);
    expect(carried()).toEqual([false, false]);
  });

  it('a file that overtakes the carried load has its own state', async () => {
    const doc = { regions: {} };
    proxy.carryStateIntoLoadOf(doc);
    await Promise.all([load(doc), load({ regions: {} })]);
    expect(carried()).toEqual([true, false]);
  });

  it('cancelCarry ends the request', async () => {
    const doc = { regions: {} };
    proxy.carryStateIntoLoadOf(doc);
    proxy.cancelCarry();
    await load(doc);
    expect(carried()).toEqual([false]);
  });
});
