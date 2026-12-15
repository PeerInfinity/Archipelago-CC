/**
 * Sticky events + `subscribeWithReplay` (late-panel-setup): a panel created
 * AFTER boot gets the boot signal it missed, once; a panel open at boot gets
 * it once, as before; every other event is untouched.
 */
import { describe, it, expect, vi } from 'vitest';
import { EventBus, STICKY_EVENTS, subscribeWithReplay } from './eventBus.js';

const READY = 'app:readyForUiDataLoad';
const SM_READY = 'stateManager:ready';
const SM_RULES = 'stateManager:rulesLoaded';
const PLAIN = 'ui:somethingPlain';

const flush = () => new Promise((r) => setTimeout(r, 0)); // past every queued microtask

function makeBus() {
  const bus = new EventBus();
  for (const e of [READY, SM_READY, SM_RULES, PLAIN]) bus.registerPublisher(e, 'core');
  return bus;
}

/** The per-module wrapper modules hand their panels (apiFactory.js). */
const moduleBus = (bus, moduleId) => ({
  subscribe: (event, cb) => bus.subscribe(event, cb, moduleId),
  unsubscribe: (event, cb) => bus.unsubscribe(event, cb, moduleId),
});

/** A panel's once-only setup, as the panels write it: the handler unsubscribes itself. */
function panel(bus, moduleId, event = READY) {
  const mb = moduleBus(bus, moduleId);
  const p = { setups: [], };
  const handler = (payload) => {
    p.setups.push(payload);
    mb.unsubscribe(event, handler);
  };
  p.handler = handler;
  subscribeWithReplay(mb, event, handler, bus);
  return p;
}

describe('sticky events', () => {
  it('the sticky list is the boot signals the late panels missed', () => {
    expect([...STICKY_EVENTS].sort()).toEqual(
      ['app:readyForUiDataLoad', 'stateManager:ready', 'stateManager:rulesLoaded'].sort());
  });

  it('a panel created after the event fired gets its payload once', async () => {
    const bus = makeBus();
    bus.publish(READY, { n: 1 }, 'core');
    const late = panel(bus, 'regions');
    // SYNCHRONOUSLY, inside the subscribe (the panel's constructor): afterPanelOpen's navigate follows at once.
    expect(late.setups).toEqual([{ n: 1 }]);
    await flush();
    expect(late.setups).toHaveLength(1);
    expect(bus.stickyReplays).toEqual([{ event: READY, moduleName: 'regions' }]);
  });

  it('a panel open at boot (subscribed before the publish) gets it once, not twice', async () => {
    const bus = makeBus();
    const early = panel(bus, 'regions');
    await flush();
    expect(early.setups).toEqual([]); // nothing to replay yet
    bus.publish(READY, { n: 1 }, 'core');
    await flush();
    expect(early.setups).toEqual([{ n: 1 }]);
    bus.publish(READY, { n: 2 }, 'core'); // a layout reload re-publishes it
    await flush();
    expect(early.setups).toHaveLength(1); // the handler unsubscribed itself
    expect(bus.stickyReplays).toEqual([]); // boot: nothing replayed
  });

  it.each([SM_READY, SM_RULES])('%s published twice before the late subscribe: ONE replay, with the second payload', async (event) => {
    const bus = makeBus();
    bus.publish(event, { gameName: 'first' }, 'core');
    bus.publish(event, { gameName: 'second' }, 'core');
    const late = panel(bus, 'helpers', event);
    await flush();
    expect(late.setups).toEqual([{ gameName: 'second' }]);
    await flush();
    expect(late.setups).toHaveLength(1);
  });

  it('a persistent late handler: the replay, then each later publish, once each', () => {
    const bus = makeBus();
    bus.publish(READY, { n: 1 }, 'core');
    const calls = [];
    subscribeWithReplay(moduleBus(bus, 'events'), READY, (p) => calls.push(p), bus); // the Events panel's
    bus.publish(READY, { n: 2 }, 'core'); // a layout reload
    expect(calls).toEqual([{ n: 1 }, { n: 2 }]);
  });

  /**
   * A setup that subscribes to the NEXT boot signal (Regions: readyForUiDataLoad's setup subscribes
   * stateManager:ready and rulesLoaded): those replays are queued until the outer setup returns, in order.
   */
  it('a replay asked for inside a replayed setup runs after that setup returns, in order', () => {
    const bus = makeBus();
    bus.publish(SM_RULES, { r: 1 }, 'core');
    bus.publish(SM_READY, { s: 1 }, 'core');
    bus.publish(READY, { n: 1 }, 'core');
    const order = [];
    const mb = moduleBus(bus, 'regions');
    const setup = () => {
      order.push('setup start');
      subscribeWithReplay(mb, SM_READY, () => order.push('ready'), bus);
      subscribeWithReplay(mb, SM_RULES, () => order.push('rulesLoaded'), bus);
      order.push('setup end');
    };
    subscribeWithReplay(mb, READY, setup, bus);
    order.push('constructor end');
    expect(order).toEqual(['setup start', 'setup end', 'ready', 'rulesLoaded', 'constructor end']);
  });

  it('a queued replay is skipped when a real publish delivered the event first (seq guard)', () => {
    const bus = makeBus();
    bus.publish(SM_READY, { s: 1 }, 'core');
    bus.publish(READY, { n: 1 }, 'core');
    const calls = [];
    const mb = moduleBus(bus, 'regions');
    subscribeWithReplay(mb, READY, () => {
      subscribeWithReplay(mb, SM_READY, (p) => calls.push(p), bus); // queued
      bus.publish(SM_READY, { s: 2 }, 'core'); // delivered now, before the queued replay
    }, bus);
    expect(calls).toEqual([{ s: 2 }]);
  });

  it('a queued replay is skipped when its handler unsubscribed first (a panel closed at once)', () => {
    const bus = makeBus();
    bus.publish(SM_READY, { s: 1 }, 'core');
    bus.publish(READY, { n: 1 }, 'core');
    const calls = [];
    const h = (p) => calls.push(p);
    const mb = moduleBus(bus, 'regions');
    subscribeWithReplay(mb, READY, () => {
      subscribeWithReplay(mb, SM_READY, h, bus);
      mb.unsubscribe(SM_READY, h);
    }, bus);
    expect(calls).toEqual([]);
  });

  it('a queued replay is skipped for a subscriber switched off in the Events panel', () => {
    const bus = makeBus();
    bus.publish(SM_READY, { s: 1 }, 'core');
    bus.publish(READY, { n: 1 }, 'core');
    const calls = [];
    const mb = moduleBus(bus, 'regions');
    subscribeWithReplay(mb, READY, () => {
      subscribeWithReplay(mb, SM_READY, (p) => calls.push(p), bus);
      bus.setSubscriberEnabled(SM_READY, 'regions', false);
    }, bus);
    expect(calls).toEqual([]);
  });

  it('a reopened panel: each instance is set up once, the old one is not called again', async () => {
    const bus = makeBus();
    const boot = panel(bus, 'regions');
    bus.publish(READY, { n: 1 }, 'core');
    const reopened = panel(bus, 'regions');
    const again = panel(bus, 'regions');
    await flush();
    expect([boot.setups.length, reopened.setups.length, again.setups.length]).toEqual([1, 1, 1]);
    expect(bus.getAllSubscribers()[READY]).toBeUndefined(); // all self-unsubscribed: no leftover
  });

  it('the subscription is listed under the panel\'s module (Events panel unchanged)', () => {
    const bus = makeBus();
    subscribeWithReplay(moduleBus(bus, 'spoilerChecklist'), READY, () => {}, bus);
    expect(bus.getAllSubscribers()[READY]).toEqual([{ moduleName: 'spoilerChecklist', enabled: true }]);
  });

  it('a replayed handler that throws is counted like a published one', async () => {
    const bus = makeBus();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    bus.publish(READY, {}, 'core');
    subscribeWithReplay(moduleBus(bus, 'regions'), READY, () => { throw new Error('boom'); }, bus);
    await flush();
    expect(bus.handlerErrorCount).toBe(1);
    spy.mockRestore();
  });

  it('a replayed handler that throws: reported as on a publish; the constructor and the queue go on', () => {
    const bus = makeBus();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    bus.publish(SM_READY, { s: 1 }, 'core');
    bus.publish(SM_RULES, { r: 1 }, 'core');
    bus.publish(READY, { n: 1 }, 'core');
    const order = [];
    const mb = moduleBus(bus, 'regions');
    expect(() => {
      subscribeWithReplay(mb, READY, () => {
        subscribeWithReplay(mb, SM_READY, () => { throw new Error('ready boom'); }, bus);
        subscribeWithReplay(mb, SM_RULES, () => order.push('rulesLoaded'), bus);
        throw new Error('setup boom');
      }, bus);
      order.push('constructor goes on');
    }).not.toThrow();
    expect(order).toEqual(['rulesLoaded', 'constructor goes on']);
    expect(bus.handlerErrorCount).toBe(2);
    expect(spy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('regions'))).toHaveLength(2);
    spy.mockRestore();
  });

  it('a non-sticky event is not recorded and not replayed', async () => {
    const bus = makeBus();
    bus.publish(PLAIN, { big: 'payload' }, 'core');
    const sub = vi.fn();
    bus.subscribe(PLAIN, () => {}, 'x'); // so a publish reaches the record code
    bus.publish(PLAIN, { big: 'payload' }, 'core');
    subscribeWithReplay(moduleBus(bus, 'regions'), PLAIN, sub, bus);
    await flush();
    expect(sub).not.toHaveBeenCalled();
    expect(bus.getStickyRecord(PLAIN)).toBeNull();
    expect(bus.replaySticky(PLAIN, sub)).toBe(false);
  });

  it('a sticky event with no subscribers is recorded; its publish count is unchanged (as before)', () => {
    const bus = makeBus();
    bus.publish(READY, { n: 1 }, 'core');
    expect(bus.getStickyRecord(READY)).toEqual({ data: { n: 1 }, seq: 1 });
    expect(bus.getAllPublishCounts()[READY].get('core')).toBe(0);
  });

  it('an unregistered or disabled publisher records nothing', () => {
    const bus = makeBus();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    bus.publish(READY, { n: 1 }, 'nobody');
    expect(bus.getStickyRecord(READY)).toBeNull();
    bus.setPublisherEnabled(READY, 'core', false);
    bus.publish(READY, { n: 2 }, 'core');
    expect(bus.getStickyRecord(READY)).toBeNull();
    warn.mockRestore();
  });
});
