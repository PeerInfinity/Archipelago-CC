// May the page ask whether what was saved is to be cleared (newGame.js)?
import { describe, expect, it } from 'vitest';
import { NewGameTracker, SETTLED_ROOMS_KEY, UNKNOWN_LIMIT_MS, realChecks } from './newGame.js';

const memory = (items = {}) => ({ items, getItem: (k) => items[k] ?? null, setItem: (k, v) => { items[k] = v; } });

/** An app: a loaded world, a connection, checks. `join` and `drop` say what the client says, in its order. */
function app(options = {}) {
  const env = { room: null, world: 'w', checks: 0, applied: true, known: 0, frames: 0, timers: [], ready: true, session: memory(), ...options };
  env.tracker = new NewGameTracker({
    gameKey: ({ connected }) => (env.world === null ? null : connected ? env.room : `offline:${env.world}`),
    getConnection: () => ({ connected: env.room !== null }),
    countChecks: () => env.checks,
    worldReady: () => env.ready,
    checksApplied: async () => env.applied,
    offlineChecksComing: () => env.coming ?? 0,
    reloaded: env.reloaded, connectsByItself: env.connectsByItself, session: env.session,
    onKnown: () => { env.known += 1; }, onOtherGame: () => { env.frames += 1; },
    clock: { setTimeout: (fn, ms) => { env.timers.push({ fn, ms }); return env.timers.length; }, clearTimeout: (n) => { if (n) env.timers[n - 1].fn = () => {}; } },
  });
  env.load = (world = 'w') => { env.world = world; env.checks = 0; return env.tracker.worldLoaded(); };
  env.connected = (room) => { env.tracker.connecting(); env.room = room; };
  env.join = async (room, checks = 0) => { env.connected(room); env.checks = checks; await env.tracker.connectedStateApplied(); };
  env.drop = () => { env.room = null; env.tracker.disconnected(); };
  /** The page asks for a state: what it is told, and then it settles. */
  env.page = () => { const a = env.tracker.answer(); env.tracker.told(a); if (a) { env.tracker.settle(); env.tracker.told(env.tracker.answer()); } return a; };
  env.runOut = () => { for (const t of env.timers.splice(0)) t.fn(); };
  return env;
}

describe('with no server', () => {
  it('a loaded world with nothing checked is a new game until the page has settled in it, and again when it is loaded again', () => {
    const env = app();
    env.load();
    expect(env.tracker.answer()).toBe(true);
    expect(env.tracker.answer()).toBe(true); // asking changes nothing: the question may still be open
    env.tracker.settle();
    expect(env.tracker.answer()).toBe(false);
    expect(env.load()).toBe(true);
    expect(env.tracker.answer()).toBe(true);
  });

  it('a check makes it a game in hand, and it stays one', () => {
    const env = app({ checks: 1 });
    expect(env.tracker.answer()).toBe(false);
    env.checks = 0;
    expect(env.tracker.answer()).toBe(false);
  });

  it('counts real locations only: an event says nothing of what the player did', () => {
    const staticData = { locations: new Map([['Question 1', { id: 7 }], ['Knows: x', { id: null }], ['Knows: y', {}]]) };
    expect(realChecks(staticData, { checkedLocations: ['Knows: x', 'Knows: y'] })).toBe(0);
    expect(realChecks(staticData, { checkedLocations: ['Knows: x', 'Question 1'] })).toBe(1);
    expect(realChecks({ locations: { a: { id: 0 } } }, { checkedLocations: ['a'] })).toBe(1);
    expect(realChecks(null, null)).toBe(0);
  });

  it('is not known before the world\'s own history is there', () => {
    const env = app({ ready: false });
    env.load();
    expect(env.tracker.answer()).toBe(null);
    env.ready = true;
    expect(env.tracker.answer()).toBe(true);
  });
});

describe('a page reload', () => {
  it('the first world loaded after it is not asked about; the next one is', () => {
    const env = app({ reloaded: true });
    env.load();
    expect(env.page()).toBe(false);
    env.load();
    expect(env.page()).toBe(true);
  });

  it('the same room is not asked about again; another one is', async () => {
    const session = memory();
    const before = app({ session });
    before.load();
    await before.join('room A');
    expect(before.page()).toBe(true);
    expect(JSON.parse(session.items[SETTLED_ROOMS_KEY])).toEqual(['room A']);

    const same = app({ session, reloaded: true });
    same.load();
    await same.join('room A');
    expect(same.page()).toBe(false);

    const other = app({ session, reloaded: true });
    other.load();
    await other.join('room B');
    expect(other.page()).toBe(true);
  });

  it('a link opened again in the same tab is a new start, whatever rooms the tab was in', async () => {
    const env = app({ session: memory({ [SETTLED_ROOMS_KEY]: '["room A"]' }) });
    env.load();
    await env.join('room A');
    expect(env.page()).toBe(true);
  });
});

describe('with a server', () => {
  it('is not known until the checks are in the snapshot', async () => {
    const env = app();
    env.load();
    env.connected('room A');
    expect(env.tracker.answer()).toBe(null);
    env.checks = 3;
    await env.tracker.connectedStateApplied();
    expect(env.tracker.answer()).toBe(false);
  });

  it('an app that connects by itself is asked once, about the room', async () => {
    const env = app({ connectsByItself: true });
    env.load();
    expect(env.page()).toBe(null);
    env.connected('room A');
    expect(env.page()).toBe(null);
    await env.tracker.connectedStateApplied();
    expect(env.page()).toBe(true);
    expect(env.page()).toBe(false);
    expect(env.frames).toBe(0);
  });

  it('and about the world without a server when the connection fails', () => {
    const env = app({ connectsByItself: true });
    env.load();
    env.tracker.connecting();
    env.tracker.disconnected();
    expect(env.page()).toBe(true);
    env.tracker.connecting(); // the client tries again
    expect(env.page()).toBe(false);
  });

  it('a world played with no server and then a room: another game, framed anew', async () => {
    const env = app();
    env.load();
    env.page();
    await env.join('room A');
    expect(env.frames).toBe(1);
    expect(env.page()).toBe(true);
    await env.join('room B');
    expect(env.frames).toBe(2);
  });

  it('join, drop, reconnect: the page is left alone, and nothing is asked', async () => {
    const env = app();
    env.load();
    await env.join('room A');
    env.page();
    env.drop();
    expect(env.page()).toBe(false);
    env.connected('room A');
    expect(env.load()).toBe(false); // the client may load the room's rules again
    await env.tracker.connectedStateApplied();
    expect(env.page()).toBe(false);
    expect(env.frames).toBe(0);
  });

  it('a page opened during a drop is not asked, and is framed anew when the room is back: it started in the offline save', async () => {
    const env = app();
    env.load();
    await env.join('room A');
    env.drop();
    expect(env.page()).toBe(false);
    await env.join('room A');
    expect(env.frames).toBe(1);
    expect(env.page()).toBe(false);
  });

  it('so is a page that loads itself again during a drop', async () => {
    const env = app();
    env.load();
    await env.join('room A');
    env.page();
    env.drop();
    env.tracker.pageGone();
    env.page();
    await env.join('room A');
    expect(env.frames).toBe(1);
  });

  it('a page on another game is told nothing until it is framed anew', async () => {
    const env = app();
    env.load();
    env.page();
    expect(env.tracker.pageElsewhere()).toBe(false);
    env.connected('room A');
    expect(env.tracker.pageElsewhere()).toBe(true);
    await env.tracker.connectedStateApplied();
    expect([env.frames, env.tracker.pageElsewhere()]).toEqual([1, false]);
    env.page();
    env.drop();
    expect(env.tracker.pageElsewhere()).toBe(false);
  });

  it('and when the room\'s checks never come it is framed anew all the same', () => {
    const env = app();
    env.load();
    env.page();
    env.connected('room A');
    env.tracker.pageElsewhere();
    env.runOut();
    expect(env.frames).toBe(1);
    expect(env.tracker.answer()).toBe(false);
  });

  it('a drop with the question open: the page stays the room\'s', async () => {
    const env = app();
    env.load();
    await env.join('room A');
    env.tracker.told(env.tracker.answer());
    env.drop();
    env.tracker.settle();
    env.tracker.told(env.tracker.answer());
    await env.join('room A');
    expect(env.frames).toBe(0);
    expect(env.page()).toBe(false);
  });

  it('a room of the same name whose checks are gone is another room', async () => {
    const env = app();
    env.load();
    await env.join('room A');
    env.page();
    env.checks = 2;
    env.tracker.checksChanged();
    env.drop();
    await env.join('room A', 0);
    expect(env.frames).toBe(1);
    expect(env.page()).toBe(true);
  });

  it('checks made offline are on their way to the room: not asked, whether the page comes before them or after', async () => {
    for (const arrived of [0, 2]) {
      const env = app({ coming: 2 });
      env.load();
      env.page();
      await env.join('room A');
      expect(env.frames).toBe(1);
      env.checks = arrived;
      env.tracker.checksChanged();
      expect(env.page(), `${arrived} arrived`).toBe(false);
    }
    // None that would be sent: the room is asked about.
    const env = app({ coming: 0 });
    env.load();
    await env.join('room A');
    expect(env.page()).toBe(true);
  });

  it('a bridge made after the connect takes the checks as they are', () => {
    const env = app({ room: 'room A', checks: 1 });
    expect(env.tracker.answer()).toBe(false);
  });
});

describe('"not known" ends', () => {
  const ends = (env) => {
    expect(env.tracker.answer()).toBe(null);
    expect(env.timers.map((t) => t.ms)).toEqual([UNKNOWN_LIMIT_MS]);
    env.runOut();
    expect(env.known).toBe(1);
    expect(env.tracker.answer()).toBe(false);
  };
  it('when the app never connects by itself after all', () => { const env = app({ connectsByItself: true }); env.load(); ends(env); });
  it('when the connect never gets as far as the checks', () => { const env = app(); env.load(); env.connected('room A'); ends(env); });
  it('when the world\'s history never comes', () => { const env = app({ ready: false }); env.load(); ends(env); });

  it('when the state manager does not answer: not asked', async () => {
    const env = app({ applied: false });
    env.load();
    await env.join('room A');
    expect(env.tracker.answer()).toBe(false);
  });

  it('a world loaded by hand while connected: no checks will come, not asked', async () => {
    const env = app();
    env.load();
    await env.join('room A');
    env.room = 'room C';
    env.load('v');
    expect(env.tracker.answer()).toBe(false);
  });

  it('a room joined after the limit is asked about all the same', async () => {
    const env = app({ connectsByItself: true });
    env.load();
    env.tracker.answer();
    env.runOut();
    env.page();
    await env.join('room A');
    expect(env.page()).toBe(true);
  });
});
