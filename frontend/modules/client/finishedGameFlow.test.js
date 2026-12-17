/**
 * Connecting with a finished game on the page (⚖ the maintainer 2026-12-17). The REAL client module runs: index.js, the
 * ApClient on the real archipelago.js, the message handler, the Console panel, the guard and its window. Stood in for:
 * the server (a WebSocket answering as a MultiServer does), the state manager, and the page's elements (the suite runs
 * in node). roomPassword.test.js has the same set-up for the password box.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ raw: null, checked: [], inventory: {} }));
const proxy = vi.hoisted(() => ({
  ensureReady: async () => true,
  getGameName: () => 'APQuest',
  getStaticData: () => {
    const doc = world.raw.rawJsonData;
    const locations = new Map(doc.regions[1].Overworld.locations.map((l) => [l.name, l]));
    return { game_name: 'APQuest', playerId: '1', locations, ...doc };
  },
  getLatestStateSnapshot: () => ({
    checkedLocations: [...world.checked], inventory: { ...world.inventory },
    locationReachability: Object.fromEntries(['A', 'B', 'C'].map((n) => [n, world.checked.includes(n) ? 'checked' : 'reachable'])),
  }),
  getSnapshot: () => ({ locationReachability: {}, inventory: {}, regionReachability: {} }),
  applyRuntimeStateData: (d) => { if (d.serverCheckedLocationNames) world.checked = [...d.serverCheckedLocationNames]; },
  checkLocation: async (name) => { if (!world.checked.includes(name)) world.checked.push(name); },
  pingWorker: async () => true,
}));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: proxy, getLastRawJsonData: () => world.raw }));
vi.mock('../stateManager/stateManagerProxySingleton.js', () => ({ default: proxy }));
vi.mock('./ui/consoleUI.js', () => ({ default: { registerCommands() {} } }));
vi.mock('../commonUI/checksLine.js', () => ({ mountChecksLine: () => ({ dispose() {} }) }));

const HERE = 'ws://localhost:38281';
const THERE = 'ws://localhost:38299';
const IDS = { A: 1001, B: 1002, C: 1003 };
const ASKING = "Not connected: your game on this page is finished. Choose Connect anyway or Don't connect.";
const STAYED = 'Not connected. Your game on this page is unchanged.';
const rules = (seed = 'S1') => ({
  rawJsonData: {
    seed_name: seed, player_names: { 1: 'Ann' }, world: { 1: { game: 'APQuest' } }, items: { 1: {} },
    game_info: { 1: { completion_condition: { type: 'item_check', item: 'Victory' } } },
    regions: { 1: { Overworld: { locations: Object.entries(IDS).map(([name, id]) => ({ name, id, item: { name: 'Sword', player: 1 } })) } } },
  },
  selectedPlayerInfo: { playerId: '1' },
});

let rooms; let opened; let registered; let subscribers; let doc; let app;

function host(url, room = {}) {
  const made = { seed: 'S1', checked: new Set(), received: [], password: null, refuse: null, confirms: true, ...room };
  rooms.set(new URL(url).href, made);
  return made;
}
const sent = (room) => room.received.filter((p) => p.cmd === 'LocationChecks').flatMap((p) => p.locations).sort();
const logins = (room) => room.received.filter((p) => p.cmd === 'Connect');

class ServerSocket {
  constructor(url) {
    this.url = new URL(url).href;
    opened.push(this);
    this.room = rooms.get(this.url);
    setTimeout(() => {
      if (!this.room) return this.onerror?.(new Error('refused'));
      this.onopen?.();
      const v = { major: 0, minor: 6, build: 8 };
      this.answer({ cmd: 'RoomInfo', password: !!this.room.password, games: ['Archipelago', 'APQuest'], seed_name: this.room.seed, version: v, generator_version: v, tags: [], permissions: {}, hint_cost: 10, location_check_points: 1 });
    }, 0);
  }
  answer(...packets) { setTimeout(() => { if (!this.closed) this.onmessage?.({ data: JSON.stringify(packets) }); }, 0); }
  send(text) {
    if (this.closed) return;
    for (const packet of JSON.parse(text)) {
      this.room.received.push(packet);
      if (packet.cmd === 'LocationChecks' && this.room.confirms) {
        packet.locations.forEach((id) => this.room.checked.add(id));
        this.answer({ cmd: 'RoomUpdate', checked_locations: packet.locations });
      }
      if (packet.cmd !== 'Connect') continue;
      if (this.room.refuse) { this.answer({ cmd: 'ConnectionRefused', errors: [this.room.refuse] }); continue; }
      const { name } = packet;
      this.answer({
        cmd: 'Connected', slot: 1, team: 0, players: [{ slot: 1, team: 0, name, alias: name }], hint_points: 0,
        slot_info: { 1: { name, game: 'APQuest', type: 1, group_members: [] } }, slot_data: {},
        missing_locations: Object.values(IDS).filter((id) => !this.room.checked.has(id)), checked_locations: [...this.room.checked],
      }, { cmd: 'ReceivedItems', index: 0, items: [] });
    }
  }
  close() { this.closed = true; }
  drop() { this.closed = true; this.onclose?.(); }
}

class El {
  constructor() { Object.assign(this, { style: {}, value: '', textContent: '', children: [], listeners: {}, attrs: {} }); }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  appendChild(n) { this.append(n); return n; }
  remove() { this.parent.children = this.parent.children.filter((c) => c !== this); }
  replaceChildren(...children) { this.children = children; }
  removeChild() {}
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  fire(type, event = { target: this }) { for (const fn of this.listeners[type] ?? []) fn(event); }
  click() { this.fire('click'); }
  focus() { doc.activeElement = this; }
  getClientRects() { return [{}]; }
  querySelector(selector) {
    this.found ??= {};
    return (this.found[selector] ??= new El());
  }
}

const bus = {
  subscribe(event, fn) { (subscribers[event] ??= []).push(fn); return () => { subscribers[event] = subscribers[event].filter((f) => f !== fn); }; },
  unsubscribe() {},
  publish(event, data) {
    if (/^(client|connection|network|game|ui):/.test(event) && !registered.has(event)) return; // as the app's bus does
    for (const fn of [...(subscribers[event] ?? [])]) fn(data);
  },
};

async function open(search = '') {
  vi.resetModules();
  registered = new Set(); subscribers = {};
  doc = { activeElement: null, head: new El(), body: new El(), contains: () => true, createElement: () => new El(), createTextNode: (t) => ({ textContent: t }) };
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const quiet = () => {};
  const page = {
    WebSocket: ServerSocket, localStorage: storage, sessionStorage: storage, moduleManagerApi: {},
    location: { search, pathname: '/', hostname: 'localhost', href: `http://localhost/${search}` },
    logger: { debug: quiet, info: quiet, warn: quiet, error: quiet },
  };
  for (const [name, value] of Object.entries({ window: page, localStorage: storage, sessionStorage: storage, document: doc, prompt: () => 'Ann', fetch: async () => ({ ok: false, status: 404 }) })) vi.stubGlobal(name, value);
  for (const level of ['log', 'debug', 'info', 'warn', 'error']) vi.spyOn(console, level).mockImplementation(quiet);
  const index = await import('./index.js');
  const { default: client } = await import('./core/apClient.js');
  const { default: handler } = await import('./core/messageHandler.js');
  const { default: Panel } = await import('./ui/mainContentUI.js');
  index.register(new Proxy({}, { get: (_t, name) => (name === 'registerEventBusPublisher' ? (e) => registered.add(e) : () => {}) }));
  await index.initialize('client', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule() {} }), getModuleSettings: async () => ({}) });
  const { initializeMappingsFromDataPackage } = await import('./utils/idMapping.js');
  initializeMappingsFromDataPackage({ games: { APQuest: { item_name_to_id: { Sword: 7 }, location_name_to_id: IDS } } }, 'APQuest');
  const ui = new Panel({ on() {}, off() {}, visible: true, element: new El() }, {});
  ui.initializeElements(new El());
  app = { client, handler, ui };
  await index.postInitialize({ getModuleSettings: async () => ({}) });
}

const settle = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const pressConnect = async (address = HERE) => { app.ui.serverAddressInput.value = address; app.ui.connectButton.click(); await settle(); };
const pressConnectCommand = async (address) => { app.ui.executeCommand(`connect ${address}`); await settle(); };
const windows = () => doc.body.children;
const words = (el = windows()[0]) => [el.textContent, ...el.children.flatMap((c) => words(c))].filter(Boolean);
const find = (label, el = windows()[0]) => (el.textContent === label ? el : el.children.map((c) => find(label, c)).find(Boolean));
const choose = async (label) => { find(label).click(); await settle(); };
const status = () => app.ui.statusIndicator.textContent;
const lines = () => app.ui.consoleHistoryElement.children.map((c) => c.textContent);
const last = () => opened[opened.length - 1];

/** The connection drops, and the app's own reconnect comes round (5 s). */
async function dropAndWait() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  last().drop();
  await vi.advanceTimersByTimeAsync(5200);
  vi.useRealTimers();
  await settle();
}

beforeEach(() => {
  rooms = new Map(); opened = [];
  Object.assign(world, { raw: rules(), checked: [], inventory: {} });
});
afterEach(() => { app?.client.disconnect(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('asking before any contact', () => {
  it('finished: no socket, the window, one Console line; Don\'t connect leaves everything as it is', async () => {
    const room = host(HERE);
    world.checked = ['A', 'B', 'C'];
    await open();
    await pressConnect();
    expect(opened).toEqual([]);
    expect(words()).toContain("On this page, Ann's game is finished: every check is done.");
    expect(status()).toBe('Not Connected');
    await choose("Don't connect");
    expect([opened.length, windows().length, status()]).toEqual([0, 0, 'Not Connected']);
    expect(lines().filter((l) => l.startsWith('Not connected'))).toEqual([ASKING, STAYED]);
    expect(world.checked).toEqual(['A', 'B', 'C']);
    expect(room.received).toEqual([]);
    await pressConnect(); // later: asked again
    expect([opened.length, windows().length]).toEqual([0, 1]);
  });

  it('Connect anyway connects once and sends everything', async () => {
    const room = host(HERE);
    world.checked = ['A', 'B', 'C'];
    await open();
    await pressConnect();
    await choose('Connect anyway');
    await settle(200);
    expect(status()).toBe('Connected');
    expect(logins(room)).toHaveLength(1);
    expect(sent(room)).toEqual([1001, 1002, 1003]);
    expect(windows()).toEqual([]);
  });

  it('almost finished: no question', async () => {
    const room = host(HERE);
    world.checked = ['A', 'B'];
    await open();
    await pressConnect();
    expect(windows()).toEqual([]);
    expect(logins(room)).toHaveLength(1);
  });

  it('the goal marked as reached, with checks open', async () => {
    host(HERE);
    world.inventory = { Victory: 1 };
    world.checked = ['A'];
    await open();
    await pressConnect();
    expect(words()).toContain("On this page, Ann's game is finished: the goal is marked as reached.");
    expect(opened).toEqual([]);
  });

  it('the connect command and a link that connects by itself ask too', async () => {
    host(HERE);
    world.checked = ['A', 'B', 'C'];
    await open();
    app.ui.executeCommand(`connect ${HERE}`);
    await settle();
    expect([opened.length, windows().length]).toEqual([0, 1]);
    await open(`?autoConnect=true&server=${HERE}&playerName=Ann`);
    await settle(250);
    expect([opened.length, windows().length]).toEqual([0, 1]);
  });
});

describe('after a drop', () => {
  it('finished online: the app reconnects without a question, and so does Connect after Disconnect', async () => {
    const room = host(HERE, { checked: new Set([1001, 1002]) });
    await open();
    await pressConnect();
    world.checked.push('C'); // checked online: the server confirms it
    room.checked.add(1003);
    last().answer({ cmd: 'RoomUpdate', checked_locations: [1003] });
    await settle();
    await dropAndWait();
    expect([windows().length, logins(room).length, status()]).toEqual([0, 2, 'Connected']);
    app.ui.connectButton.click();
    await settle();
    await pressConnect();
    expect([windows().length, logins(room).length]).toEqual([0, 3]);
  });

  it('a test tool filled the page while connected: asked, not retried, nothing sent', async () => {
    const room = host(HERE);
    await open();
    await pressConnect();
    world.checked = ['A', 'B', 'C'];
    await dropAndWait();
    expect([windows().length, logins(room).length, status()]).toEqual([1, 1, 'Not Connected']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await vi.advanceTimersByTimeAsync(60000);
    vi.useRealTimers();
    expect([windows().length, logins(room).length, sent(room)]).toEqual([1, 1, []]);
    await choose('Connect anyway');
    await settle(200);
    expect(sent(room)).toEqual([1001, 1002, 1003]);
  });

  it('what one server has says nothing about another address', async () => {
    host(HERE, { checked: new Set([1001, 1002, 1003]) });
    const other = host(THERE);
    await open();
    await pressConnect();
    app.ui.connectButton.click();
    await settle();
    expect(world.checked).toEqual(['A', 'B', 'C']);
    await pressConnect(THERE);
    expect([windows().length, logins(other).length]).toEqual([1, 0]);
  });
});

describe('how long "Connect anyway" holds', () => {
  it('a refused login does not ask again; a check added since does', async () => {
    world.raw.rawJsonData.regions[1].Overworld.locations.push({ name: 'D', id: 1004, item: { name: 'Sword', player: 1 } });
    world.inventory = { Victory: 1 };
    const room = host(HERE, { refuse: 'InvalidSlot' });
    world.checked = ['A', 'B'];
    await open();
    await pressConnect();
    await choose('Connect anyway');
    expect(logins(room)).toHaveLength(1);
    await pressConnect();
    expect([windows().length, logins(room).length]).toEqual([0, 2]);
    world.checked.push('C');
    await pressConnect();
    expect([windows().length, logins(room).length]).toEqual([1, 2]);
  });

  it('ends with the login: filled again by a test tool, then a drop, asks again', async () => {
    const room = host(HERE, { confirms: false });
    world.checked = ['A', 'B', 'C'];
    await open();
    await pressConnect();
    await choose('Connect anyway');
    await settle(200);
    expect(logins(room)).toHaveLength(1);
    app.handler._sentLocationIds.clear(); // none of it reached the server
    world.checked = ['A', 'B', 'C'];
    await dropAndWait();
    expect([windows().length, logins(room).length]).toEqual([1, 1]);
  });

  it('the password typed for the room goes with it', async () => {
    const room = host(HERE, { password: 'sesame' });
    world.checked = ['A', 'B', 'C'];
    await open();
    app.client.requestConnect(HERE, 'sesame');
    await choose('Connect anyway');
    expect(logins(room).map((p) => p.password)).toEqual(['sesame']);
  });
});

describe('while the window is open', () => {
  it('Connect again: still one window, and the answer goes to the newest address', async () => {
    const here = host(HERE);
    const there = host(THERE);
    world.checked = ['A', 'B', 'C'];
    await open();
    await pressConnect();
    await pressConnect(THERE);
    expect(windows()).toHaveLength(1);
    expect(lines().filter((l) => l === ASKING)).toHaveLength(1);
    await choose('Connect anyway');
    expect([logins(here).length, logins(there).length]).toEqual([0, 1]);
  });

  it.each([
    ['another file is loaded', () => { world.raw = rules('S2'); bus.publish('stateManager:rulesLoaded', {}); }],
    ['the game is no longer finished', () => { world.checked = ['A']; bus.publish('stateManager:snapshotUpdated', {}); }],
  ])('%s: the window goes away and nothing connects', async (_label, change) => {
    host(HERE);
    world.checked = ['A', 'B', 'C'];
    await open();
    await pressConnect();
    change();
    await settle();
    expect([windows().length, opened.length]).toEqual([0, 0]);
  });

  it('play goes on and the game stays finished: the window stays', async () => {
    host(HERE);
    world.inventory = { Victory: 1 };
    world.checked = ['A'];
    await open();
    await pressConnect();
    world.checked.push('B');
    bus.publish('stateManager:snapshotUpdated', {});
    expect(windows()).toHaveLength(1);
  });

});

describe('asked while connected to another server', () => {
  async function connectedHereAskedForThere() {
    const here = host(HERE);
    const there = host(THERE);
    await open();
    await pressConnect();
    world.checked = ['A', 'B', 'C'];
    app.ui.executeCommand(`connect ${THERE}`);
    await settle();
    return { here, there };
  }

  it("the first connection goes on; Don't connect changes nothing, and nothing reaches the other server", async () => {
    const { here, there } = await connectedHereAskedForThere();
    const [socket] = opened;
    expect([windows().length, app.client.isConnected(), status()]).toEqual([1, true, 'Connected']);
    await choose("Don't connect");
    expect([app.client.isConnected(), status(), app.client.getServerAddress()]).toEqual([true, 'Connected', HERE]);
    expect([opened.length, logins(here).length, there.received]).toEqual([1, 1, []]);
    expect([opened[0] === socket, app.client.client.socket.url === socket.url, !!socket.closed]).toEqual([true, true, false]);
    expect(lines().filter((l) => l.startsWith('Not connected'))).toEqual([]);
    const before = here.received.length;
    app.client.send({ cmd: 'Sync' }); // still the same live connection
    expect(here.received.length).toBe(before + 1);
  });

  it('a second connect command: still one question, nothing contacted, and it answers for the newest', async () => {
    const { there } = await connectedHereAskedForThere();
    const third = host('ws://localhost:38300');
    app.ui.executeCommand('connect ws://localhost:38300');
    await settle();
    expect([windows().length, opened.length, app.client.isConnected()]).toEqual([1, 1, true]);
    await choose('Connect anyway');
    expect([logins(there).length, logins(third).length]).toEqual([0, 1]);
  });

  it('Connect anyway ends it and connects to the other', async () => {
    const { there } = await connectedHereAskedForThere();
    await choose('Connect anyway');
    expect(opened.map((s) => !!s.closed)).toEqual([true, false]);
    expect([logins(there).length, status()]).toEqual([1, 'Connected']);
  });

  it('it drops while the question is open: the app goes back to it by itself, and the question stays', async () => {
    const here = host(HERE, { checked: new Set([1001, 1002, 1003]) });
    const there = host(THERE);
    await open();
    await pressConnect();
    await pressConnectCommand(THERE);
    await dropAndWait();
    expect([logins(here).length, windows().length, status()]).toEqual([2, 1, 'Connected']);
    await choose('Connect anyway');
    expect(logins(there)).toHaveLength(1);
  });

  it('it drops and has something new itself: no second question, and the answer is still for the other', async () => {
    const { here, there } = await connectedHereAskedForThere();
    await dropAndWait();
    expect([windows().length, logins(here).length]).toEqual([1, 1]);
    await choose('Connect anyway');
    expect([logins(here).length, logins(there).length]).toEqual([1, 1]);
  });
});
