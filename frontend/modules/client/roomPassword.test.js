/**
 * A room with a password (⚖ the maintainer 2026-12-16: the design fed5202d-0139-404a-99dd-c185e7f07e19, the tab switch,
 * the name question and the notice f83077f9-b558-4a21-ba02-e6f78d8b73b3).
 *
 * The REAL client module runs here: index.js, the ApClient on the real archipelago.js, the message handler and the
 * Console panel. Two things are stood in for:
 *  - the server: a WebSocket answering as a MultiServer does (RoomInfo with `password`, the refusals with their reasons
 *    in either order; measured 2026-12-16 against MultiServer.py). What the client sent is read from what the SERVER
 *    received. Its `url` is normalised, as a browser's is;
 *  - the page: elements looked up by the selectors the panel uses (the suite runs in node).
 * The bus drops a publish the module did not register, as the app's does.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ staticData: null, raw: null, checked: [], reachability: {} }));
vi.mock('../stateManager/index.js', () => {
  const proxy = {
    getStaticData: () => world.staticData,
    getGameName: () => world.staticData?.game_name ?? null,
    getLatestStateSnapshot: () => ({ checkedLocations: world.checked, locationReachability: world.reachability }),
    getSnapshot: () => ({ locationReachability: world.reachability, inventory: {}, regionReachability: {} }),
    applyRuntimeStateData: (d) => { world.checked = [...d.serverCheckedLocationNames ?? []]; },
    pingWorker: async () => true,
  };
  return { stateManagerProxySingleton: proxy, getLastRawJsonData: () => world.raw };
});
vi.mock('../stateManager/stateManagerProxySingleton.js', () => ({
  default: {
    ensureReady: async () => true, getGameName: () => world.staticData?.game_name ?? null,
    getLatestStateSnapshot: () => ({ checkedLocations: world.checked, inventory: {} }),
  },
}));
vi.mock('./ui/consoleUI.js', () => ({ default: { registerCommands() {} } }));
vi.mock('../commonUI/checksLine.js', () => ({ mountChecksLine: () => ({ dispose() {} }) }));

const HERE = 'ws://localhost:38281';
const THERE = 'ws://localhost:38299';
const SEED = '14089154938208861744';
const LOCATIONS = { 'Bottom Left Chest': 1001, 'Top Middle Chest': 1002 };
const NEEDED = 'This room needs a password.';
const WRONG = 'Wrong password.';

let rooms; let opened; let events; let logged; let registered; let subscribers; let store; let prompts; let ensured;
let app;

/** A room at `url`, as its host set it up. `received` is everything it was sent. */
function host(url, room = {}) {
  const made = { password: null, games: ['APQuest'], slots: { Detective: 'APQuest' }, seed: SEED, received: [], reverse: false, ...room };
  rooms.set(new URL(url).href, made);
  return made;
}
const connects = (room) => room.received.filter((p) => p.cmd === 'Connect');

class ServerSocket {
  constructor(url) {
    this.url = new URL(url).href;
    opened.push(this);
    this.room = rooms.get(this.url);
    setTimeout(() => {
      if (!this.room) return this.onerror?.(new Error('refused'));
      this.onopen?.();
      const info = {
        cmd: 'RoomInfo', password: !!this.room.password, games: ['Archipelago', ...this.room.games], seed_name: this.room.seed,
        version: { major: 0, minor: 6, build: 8 }, generator_version: { major: 0, minor: 6, build: 8 }, tags: [],
        permissions: {}, hint_cost: 10, location_check_points: 1,
      };
      if (this.room.noPasswordField) delete info.password;
      this.answer(info);
    }, 0);
  }

  answer(...packets) { setTimeout(() => { if (!this.closed) this.onmessage?.({ data: JSON.stringify(packets) }); }, 0); }

  send(text) {
    if (this.closed) return;
    for (const packet of JSON.parse(text)) {
      this.room.received.push(packet);
      if (packet.cmd === 'Connect') this.login(packet);
    }
  }

  login({ password, name, game }) {
    const errors = [];
    if (this.room.password && password !== this.room.password) errors.push('InvalidPassword');
    if (!this.room.slots[name]) errors.push('InvalidSlot');
    else if (this.room.slots[name] !== game) errors.push('InvalidGame');
    if (errors.length > 0) return this.answer({ cmd: 'ConnectionRefused', errors: this.room.reverse ? errors.reverse() : errors });
    return this.answer({
      cmd: 'Connected', slot: 1, team: 0, players: [{ slot: 1, team: 0, name, alias: name }], hint_points: 0,
      slot_info: { 1: { name, game, type: 1, group_members: [] } }, slot_data: {},
      missing_locations: Object.values(LOCATIONS), checked_locations: [],
    });
  }

  close() { this.closed = true; }

  drop() { this.closed = true; this.onclose?.(); }
}

class El {
  constructor() { Object.assign(this, { style: {}, value: '', textContent: '', title: '', children: [], listeners: {}, focused: 0, onScreen: true }); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  fire(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
  click() { this.fire('click'); }
  focus() { this.focused += 1; }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; }
  getClientRects() { return this.onScreen && this.row?.style.display !== 'none' ? [{}] : []; }
  querySelector(selector) {
    this.found ??= {};
    if (!this.found[selector]) {
      const known = this.innerHTML === undefined || (selector[0] === '#' ? this.innerHTML.includes(`id="${selector.slice(1)}"`) : this.innerHTML.includes(`class="${selector.slice(1)}"`));
      if (!known) return null;
      this.found[selector] = new El();
    }
    return this.found[selector];
  }
}

const bus = {
  subscribe(event, fn) { (subscribers[event] ??= []).push(fn); return () => { subscribers[event] = subscribers[event].filter((f) => f !== fn); }; },
  unsubscribe() {},
  publish(event, data) {
    if (/^(client|connection|network|game|ui):/.test(event) && !registered.has(event)) return; // as the app's bus does
    events.push({ event, data });
    for (const fn of [...(subscribers[event] ?? [])]) fn(data);
  },
};

/** The page is opened: the module boots and the Console panel is built. */
async function open(search = '', { panel = true } = {}) {
  vi.resetModules();
  registered = new Set(); subscribers = {}; events = [];
  const record = (level) => (...args) => logged.push([level, ...args.map((a) => { try { return typeof a === 'string' ? a : JSON.stringify(a); } catch { return String(a); } })].join(' '));
  const storage = (map) => ({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) });
  const page = {
    WebSocket: ServerSocket, localStorage: storage(store.local), sessionStorage: storage(store.session), moduleManagerApi: {},
    location: { search, pathname: '/', hostname: 'localhost', href: `http://localhost/${search}` }, logger: Object.fromEntries(['debug', 'info', 'warn', 'error'].map((l) => [l, record(l)])),
  };
  vi.stubGlobal('window', page);
  vi.stubGlobal('sessionStorage', page.sessionStorage);
  vi.stubGlobal('localStorage', page.localStorage);
  vi.stubGlobal('document', { createElement: () => new El(), createTextNode: (t) => ({ textContent: t }), head: new El() });
  vi.stubGlobal('prompt', (_question, proposed) => { prompts.asked.push(proposed); return prompts.answer ?? proposed; });
  vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
  for (const level of ['log', 'debug', 'info', 'warn', 'error']) vi.spyOn(console, level).mockImplementation(record(level));

  const index = await import('./index.js');
  const { setPanelOpener } = await import('../../app/core/panelOpener.js');
  const { default: client } = await import('./core/apClient.js');
  const { default: handler } = await import('./core/messageHandler.js');
  const { default: Panel } = await import('./ui/mainContentUI.js');
  index.register(new Proxy({}, { get: (_t, name) => (name === 'registerEventBusPublisher' ? (e) => registered.add(e) : () => {}) }));
  registered.add('app:readyForUiDataLoad');
  await index.initialize('client', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule() {} }), getModuleSettings: async () => ({}) });
  app = { index, client, handler, ui: null };
  app.buildPanel = () => {
    app.ui = new Panel({ on() {}, off() {}, visible: true, element: new El() }, {});
    app.ui.initializeElements(Object.assign(new El(), { removeChild() {} }));
    app.ui.passwordInput.row = app.ui.passwordRow;
  };
  if (panel) app.buildPanel();
  setPanelOpener({ ensurePanel: async (id) => { ensured.push(id); if (!app.ui) app.buildPanel(); app.ui.passwordInput.onScreen = true; } });
  await index.postInitialize({ getModuleSettings: async () => ({}) });
}

const settle = async (ms = 60) => { await new Promise((r) => setTimeout(r, ms)); };
const status = () => app.ui.statusIndicator.textContent;
const button = () => app.ui.connectButton.textContent;
const boxShown = () => app.ui.passwordRow.style.display === 'flex';
const consoleLines = () => app.ui.consoleHistoryElement.children.map((c) => c.textContent);
const address = () => app.ui.serverAddressInput;
const pressConnect = async () => { app.ui.connectButton.click(); await settle(); };
const type = (text) => { app.ui.passwordInput.value = text; };
const loadRules = (game = 'APQuest', name = 'Detective') => {
  world.staticData = { game_name: game, seed_name: SEED, playerId: '1', player_names: { 1: name }, world: { 1: { game } } };
};

beforeEach(() => {
  rooms = new Map(); opened = []; logged = []; ensured = [];
  store = { local: new Map(), session: new Map() };
  prompts = { asked: [], answer: 'Detective' };
  Object.assign(world, { staticData: null, raw: null, checked: [], reachability: {} });
  loadRules();
});
afterEach(() => { app?.client.disconnect(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the four approved texts (⚖ fed5202d-0139-404a-99dd-c185e7f07e19)', () => {
  it('the label and the two status lines', async () => {
    host(HERE, { password: 'sesame' });
    await open();
    expect(app.ui.rootElement.innerHTML).toContain('<label for="client-password">Room password:</label>');
    address().value = HERE;
    await pressConnect();
    expect(status()).toBe('This room needs a password.');
    type('nope');
    await pressConnect();
    expect(status()).toBe('Wrong password.');
  });

  // A text box without the dots style would show the password; type="password" where CSS dots work makes Chrome offer to save it.
  it.each([
    ['CSS dots where the browser has them, so that it does not offer to save the password', true, 'text'],
    ['a password box where it does not', false, 'password'],
    ['a password box where it cannot be asked', undefined, 'password'],
  ])('what is typed shows as dots: %s', async (_label, supported, expected) => {
    const supports = vi.fn((property, value) => supported && property === '-webkit-text-security' && value === 'disc');
    vi.stubGlobal('CSS', supported === undefined ? undefined : { supports });
    await open();
    const [box] = app.ui.rootElement.innerHTML.match(/<input id="client-password"[^>]*>/);
    expect(box).toContain(` type="${expected}" `);
    expect(/ style="-webkit-text-security: disc; /.test(box), 'the dots style').toBe(expected === 'text');
    for (const off of ['autocomplete="off"', 'autocapitalize="off"', 'autocorrect="off"', 'spellcheck="false"', 'data-1p-ignore', 'data-bwignore', 'data-lpignore="true"']) {
      expect(box).toContain(off);
    }
    expect(box).not.toMatch(/ name=/);
    expect(app.ui.rootElement.innerHTML).not.toContain('<form');
    expect(app.ui.passwordInput.value).toBe('');
  });

  it("the guide's line", () => {
    const guide = readFileSync(new URL('../../../docs/json/user/mystery-multiworld.md', import.meta.url), 'utf8');
    expect(guide).toContain('\nIf you set a room password, give it to the detective. The Console panel asks for it.\n');
    expect(guide).not.toMatch(/Do not set a room password/);
  });
});

describe('joining', () => {
  it('asked before anything is sent; wrong, then right', async () => {
    const room = host(HERE, { password: 'sesame' });
    await open();
    address().value = HERE;
    expect(boxShown()).toBe(false);
    await pressConnect();
    expect([status(), button(), boxShown()]).toEqual([NEEDED, 'Connect', true]);
    expect(room.received).toEqual([]);
    expect(app.ui.passwordInput.focused).toBeGreaterThan(0);

    type('nope');
    await pressConnect();
    expect([status(), button(), boxShown(), app.ui.passwordInput.value]).toEqual([WRONG, 'Connect', true, '']);
    type('sesame');
    await pressConnect();
    expect([status(), button(), boxShown()]).toEqual(['Connected', 'Disconnect', false]);
    expect(connects(room).map((p) => p.password)).toEqual(['nope', 'sesame']);
    expect(consoleLines().filter((l) => /password|refused/i.test(l))).toEqual([NEEDED, WRONG]);
  });

  it('the password is sent exactly as typed, spaces too', async () => {
    const room = host(HERE, { password: ' two words ' });
    await open();
    await pressConnect();
    type(' two words ');
    await pressConnect();
    expect(status()).toBe('Connected');
    expect(connects(room)).toHaveLength(1);
  });

  it.each([['says it has none', {}], ['does not say (no password field)', { noPasswordField: true }]])('a room that %s: no box, null is sent', async (_label, extra) => {
    const room = host(HERE, extra);
    await open();
    await pressConnect();
    expect([status(), boxShown()]).toEqual(['Connected', false]);
    expect(connects(room).map((p) => p.password)).toEqual([null]);
    expect(events.filter((e) => e.event === 'client:passwordRequest')).toEqual([]);
  });

  it('an empty box asks again and sends nothing', async () => {
    const room = host(HERE, { password: 'sesame' });
    await open();
    await pressConnect();
    await pressConnect();
    expect([status(), boxShown()]).toEqual([NEEDED, true]);
    expect(room.received).toEqual([]);
  });

  it('Enter in the box connects; while connecting it does not cancel', async () => {
    const room = host(HERE, { password: 'sesame' });
    await open();
    await pressConnect();
    type('sesame');
    app.ui.passwordInput.fire('keydown', { key: 'Enter' });
    app.ui.passwordInput.fire('keydown', { key: 'Enter' });
    await settle();
    expect(status()).toBe('Connected');
    expect(connects(room)).toHaveLength(1);
  });

  it('a link: the address that asked is filled in, and the next Connect goes there', async () => {
    const room = host(THERE, { password: 'sesame' });
    const other = host(HERE, { password: 'other' });
    await open(`?autoConnect=true&server=${THERE}&playerName=Detective`);
    await settle(250);
    expect([status(), boxShown(), address().value]).toEqual([NEEDED, true, THERE]);
    type('sesame');
    await pressConnect();
    expect(status()).toBe('Connected');
    expect(connects(room).map((p) => p.password)).toEqual(['sesame']);
    expect(other.received).toEqual([]);
  });

  it('the connect command asks the same way', async () => {
    const room = host(THERE, { password: 'sesame' });
    await open();
    app.ui.executeCommand(`connect ${THERE}`);
    await settle();
    expect([status(), address().value]).toEqual([NEEDED, THERE]);
    type('sesame');
    app.ui.executeCommand(`connect ${THERE}`);
    await settle();
    expect(status()).toBe('Connected');
    expect(connects(room).map((p) => p.password)).toEqual(['sesame']);
  });

  it.each([[false], [true]])('a room of several games, the reasons in either order (reversed: %s): a wrong password is not a wrong game', async (reverse) => {
    const room = host(HERE, { password: 'sesame', games: ['APQuest', 'A Short Hike', 'ChecksFinder'], slots: { Detective: 'ChecksFinder' }, reverse });
    loadRules('Adventure');
    await open();
    await pressConnect();
    expect(room.received).toEqual([]);
    type('nope');
    await pressConnect();
    expect(status()).toBe(WRONG);
    expect(connects(room)).toHaveLength(1);
    type('sesame');
    await pressConnect();
    expect(connects(room).slice(1).map((p) => [p.game, p.password])).toEqual(
      [['APQuest', 'sesame'], ['A Short Hike', 'sesame'], ['ChecksFinder', 'sesame']]);
    expect(boxShown()).toBe(false); // logged in, though its rules are still looked for
    expect(events.some((e) => e.event === 'client:gameChoiceNeeded')).toBe(false);
  });

  it('a Console built after the question shows it', async () => {
    host(HERE, { password: 'sesame' });
    await open('', { panel: false });
    app.client.requestConnect(HERE);
    app.handler.clientSlotName = 'Detective';
    await settle();
    expect(ensured).toEqual(['clientPanel']);
    expect([status(), button(), boxShown(), address().value]).toEqual([NEEDED, 'Connect', true, HERE]);
  });
});

describe('how long it is kept', () => {
  const join = async (room = { password: 'sesame' }) => {
    const made = host(HERE, room);
    await open();
    await pressConnect();
    type('sesame');
    await pressConnect();
    expect(status()).toBe('Connected');
    return made;
  };

  it("the app's own reconnect uses it, without the box", async () => {
    const room = await join();
    vi.useFakeTimers();
    opened.at(-1).drop();
    expect(status()).toBe('Not Connected');
    await vi.advanceTimersByTimeAsync(5200);
    expect([status(), boxShown()]).toEqual(['Connected', false]);
    expect(connects(room).map((p) => p.password)).toEqual(['sesame', 'sesame']);
  });

  it('the host changed it meanwhile: wrong, and the box', async () => {
    const room = await join();
    room.password = 'changed';
    vi.useFakeTimers();
    opened.at(-1).drop();
    await vi.advanceTimersByTimeAsync(5200);
    expect([status(), boxShown()]).toEqual([WRONG, true]);
  });

  it('Disconnect, then Connect to the same address: not typed again', async () => {
    const room = await join();
    await pressConnect();
    expect(status()).toBe('Not Connected');
    await pressConnect();
    expect(status()).toBe('Connected');
    expect(connects(room).map((p) => p.password)).toEqual(['sesame', 'sesame']);
  });

  it('a reload forgets it', async () => {
    await join();
    await open();
    await pressConnect();
    expect(status()).toBe(NEEDED);
  });

  it('another address never gets it, and it is forgotten for the first one too', async () => {
    const room = await join();
    const other = host(THERE, { password: 'other' });
    await pressConnect(); // Disconnect
    address().value = THERE;
    await pressConnect();
    expect(status()).toBe(NEEDED);
    expect(other.received).toEqual([]);
    address().value = HERE;
    await pressConnect();
    expect(status()).toBe(NEEDED);
    expect(connects(room)).toHaveLength(1);
  });

  it('forgotten by connecting to another address, a room without a password too', async () => {
    const room = await join();
    host(THERE);
    await pressConnect(); // Disconnect
    address().value = THERE;
    await pressConnect();
    expect(status()).toBe('Connected');
    await pressConnect();
    address().value = HERE;
    await pressConnect();
    expect(status()).toBe(NEEDED);
    expect(connects(room)).toHaveLength(1);
  });

  it('typed, then the address edited: it goes nowhere, and the box is gone for a room without one', async () => {
    const first = host(HERE, { password: 'sesame' });
    const other = host(THERE);
    await open();
    await pressConnect();
    type('sesame');
    address().value = THERE;
    await pressConnect();
    expect([status(), boxShown(), app.ui.passwordInput.value]).toEqual(['Connected', false, '']);
    expect(connects(other).map((p) => p.password)).toEqual([null]);
    expect(first.received).toEqual([]);
  });

  it('the same address, now a room without one: null is sent', async () => {
    const room = await join();
    await pressConnect();
    room.password = null;
    await pressConnect();
    expect(connects(room).map((p) => p.password)).toEqual(['sesame', null]);
  });

  it('a server that cannot be reached: the text stays in the box', async () => {
    host(HERE, { password: 'sesame' });
    await open();
    await pressConnect();
    rooms.clear();
    type('sesame');
    await pressConnect();
    expect([boxShown(), app.ui.passwordInput.value]).toEqual([true, 'sesame']);
  });

  it('a socket opened at another URL than the one asked for gets null (a host name that starts with "ö" ends at a host named "wss")', async () => {
    const stray = host('ws://wss:38281//%C3%B6mer.example:38281', { password: 'sesame' });
    await open();
    app.handler.clientSlotName = 'Detective';
    await app.client.connect('ömer.example:38281', 'sesame');
    await settle();
    expect(opened.at(-1).url).toBe('ws://wss:38281//%C3%B6mer.example:38281');
    expect(stray.received).toEqual([]);
    expect(app.client.getPassword()).toBeNull();
  });

  it.each(['ws://[::1]:38281', 'wss://example.org:443', 'ws://example.org:80'])('%s gets the password typed for it', async (typed) => {
    const room = host(typed, { password: 'sesame' });
    await open();
    address().value = typed;
    await pressConnect();
    expect(boxShown()).toBe(true);
    type('sesame');
    await pressConnect();
    expect([status(), connects(room).map((p) => p.password)]).toEqual(['Connected', ['sesame']]);
  });

  // Two rooms on one machine: the address without a port is 38281, the other one is 443.
  it.each([
    ['wss://example.org', 'wss://example.org:443'],
    ['wss://example.org:443', 'wss://example.org'],
  ])('the password typed for %s does not go to %s', async (first, second) => {
    const url = { 'wss://example.org': 'wss://example.org:38281', 'wss://example.org:443': 'wss://example.org:443' };
    const one = host(url[first], { password: 'sesame' });
    const other = host(url[second], { password: 'other' });
    await open();
    address().value = first;
    await pressConnect();
    type('sesame');
    await pressConnect();
    expect(connects(one).map((p) => p.password)).toEqual(['sesame']);
    await pressConnect(); // Disconnect
    address().value = second;
    await pressConnect();
    expect([status(), boxShown(), app.ui.passwordInput.value]).toEqual([NEEDED, true, '']);
    expect(other.received.filter((p) => JSON.stringify(p).includes('sesame'))).toEqual([]);
    type('other');
    await pressConnect();
    expect(connects(other).map((p) => p.password)).toEqual(['other']);
    expect(connects(one)).toHaveLength(1);
  });

  it('a capital in the host is the same URL', async () => {
    const room = host('ws://localhost:38281', { password: 'sesame' });
    await open();
    address().value = 'ws://LocalHost:38281';
    await pressConnect();
    type('sesame');
    await pressConnect();
    expect(connects(room).map((p) => p.password)).toEqual(['sesame']);
  });
});

describe('the name question (⚖ f83077f9-b558-4a21-ba02-e6f78d8b73b3)', () => {
  it('skipped when only the password was missing or wrong at this address', async () => {
    host(HERE, { password: 'sesame' });
    await open();
    await pressConnect();
    expect(prompts.asked).toHaveLength(1);
    type('nope');
    await pressConnect();
    type('sesame');
    await pressConnect();
    expect(status()).toBe('Connected');
    expect(prompts.asked).toHaveLength(1);
  });

  it('asked for another address', async () => {
    host(HERE, { password: 'sesame' });
    host(THERE, { password: 'sesame' });
    await open();
    await pressConnect();
    address().value = THERE;
    await pressConnect();
    expect(prompts.asked).toHaveLength(2);
  });

  it('asked after a wrong slot name; the password, which was right, is not', async () => {
    const room = host(HERE, { password: 'sesame' });
    prompts.answer = 'Nobody';
    await open();
    await pressConnect();
    type('sesame');
    await pressConnect();
    expect([status(), boxShown()]).toEqual(['Connection refused: InvalidSlot', false]);
    prompts.answer = 'Detective';
    await pressConnect();
    expect(status()).toBe('Connected');
    expect(prompts.asked).toHaveLength(2);
    expect(connects(room).map((p) => p.password)).toEqual(['sesame', 'sesame']);
  });

  it.each([[false], [true]])('asked when the server refused the name together with the password; only the password is named (reversed: %s)', async (reverse) => {
    host(HERE, { password: 'sesame', reverse });
    prompts.answer = 'Nobody';
    await open();
    await pressConnect();
    type('nope');
    await pressConnect();
    expect(status()).toBe(WRONG);
    await pressConnect();
    expect(prompts.asked).toHaveLength(2);
  });

  it('asked after a link that named nobody', async () => {
    host(THERE, { password: 'sesame' });
    await open(`?autoConnect=true&server=${THERE}`);
    await settle(250);
    await pressConnect();
    expect(prompts.asked).toHaveLength(1);
  });
});

describe('the Console tab (⚖ f83077f9-b558-4a21-ba02-e6f78d8b73b3)', () => {
  it('hidden: it comes to the front, and the box has the focus', async () => {
    host(THERE, { password: 'sesame' });
    await open(`?autoConnect=true&server=${THERE}&playerName=Detective`);
    app.ui.passwordInput.onScreen = false;
    await settle(250);
    expect(ensured).toEqual(['clientPanel']);
    expect(app.ui.passwordInput.focused).toBeGreaterThan(1);
  });

  it('visible: nothing moves; nor for a room without a password', async () => {
    const room = host(HERE, { password: 'sesame' });
    await open();
    await pressConnect();
    expect(ensured).toEqual([]);
    room.password = null;
    app.ui.passwordInput.onScreen = false;
    await pressConnect();
    expect(status()).toBe('Connected');
    expect(ensured).toEqual([]);
  });
});

describe('the "rules not loaded yet" notice ends with any refusal (⚖ f83077f9-b558-4a21-ba02-e6f78d8b73b3)', () => {
  it.each([
    ['a wrong password', { password: 'sesame' }, 'Detective', WRONG],
    ['a wrong slot name', {}, 'Nobody', 'Connection refused: InvalidSlot'],
    ['a wrong game', { slots: { Detective: 'ChecksFinder' } }, 'Detective', 'Connection refused: InvalidGame'],
  ])('%s', async (_label, room, name, shown) => {
    host(HERE, room);
    loadRules('Adventure'); // not this room's: its rules wait for the server's
    prompts.answer = name;
    await open();
    await pressConnect();
    if (room.password) { type('nope'); await pressConnect(); }
    const { getSlotRulesPending } = await import('../commonUI/rulesPendingNotice.js');
    expect(status()).toBe(shown);
    expect(events.some((e) => e.event === 'client:slotRulesPending')).toBe(true);
    expect(getSlotRulesPending()).toBeNull();
    expect(events.filter((e) => /^client:slotRulesPending/.test(e.event)).at(-1).event).toBe('client:slotRulesPendingCleared');
  });

  it('a lookup still running when the next room asks for its password does not go on', async () => {
    host(HERE);
    host(THERE, { password: 'sesame' });
    loadRules('Adventure');
    await open();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const fetched = vi.fn(async () => { await gate; return { ok: false, status: 404 }; });
    vi.stubGlobal('fetch', fetched);
    await pressConnect();
    app.ui.executeCommand(`connect ${THERE}`);
    await settle();
    expect(fetched).toHaveBeenCalled(); // the first room's lookup waits here
    release();
    await settle();
    const { getSlotRulesPending } = await import('../commonUI/rulesPendingNotice.js');
    expect([status(), getSlotRulesPending()]).toEqual([NEEDED, null]);
  });
});

describe('never saved, never shown', () => {
  it('not in storage, a log line at any level, an event, the Console or the URL', async () => {
    const [bad, good] = ['hunter2-wrong', 'correct horse battery'];
    store.local.set('clientSettings', JSON.stringify({ playerName: 'Detective' }));
    const room = host(HERE, { password: good });
    await open();
    await pressConnect();
    type(bad);
    await pressConnect();
    type(good);
    await pressConnect();
    await pressConnect();
    await pressConnect();
    expect(connects(room).map((p) => p.password)).toEqual([bad, good, good]); // it was there to be leaked
    const places = {
      local: [...store.local], session: [...store.session], logged, events, console: consoleLines(),
      status: [status(), app.ui.statusIndicator.title], url: window.location, request: app.handler.getPasswordRequest(),
    };
    expect(logged.length).toBeGreaterThan(50);
    for (const [place, what] of Object.entries(places)) {
      for (const secret of [bad, good]) expect(JSON.stringify(what), `${place} holds the password`).not.toContain(secret);
    }
  });

  it('a password found in the saved settings is not read', async () => {
    store.local.set('clientSettings', JSON.stringify({ playerName: 'Detective', connection: { serverAddress: HERE, password: 'sesame' } }));
    const room = host(HERE, { password: 'sesame' });
    await open();
    app.client.requestConnect();
    await settle();
    expect(status()).toBe(NEEDED);
    expect(room.received).toEqual([]);
  });
});

describe('checks made offline', () => {
  const doc = {
    seed_name: SEED, player_names: { 1: 'Detective' }, world: { 1: { game: 'APQuest' } },
    regions: { 1: { Overworld: { locations: Object.entries(LOCATIONS).map(([name, id]) => ({ name, id, item: { name: 'Sword', player: 1 } })).concat({ name: 'Left Open', id: 1003 }) } } }, // never checked: an unfinished game
    items: { 1: { Sword: { name: 'Sword', id: 7 } } }, game_info: { 1: {} },
  };

  it.each([['straight away', []], ['after a wrong one', ['nope']]])('kept while the room asks, and sent once when the password is right %s', async (_label, wrong) => {
    const room = host(HERE, { password: 'sesame' });
    world.raw = { rawJsonData: doc, selectedPlayerInfo: { playerId: '1' } };
    world.staticData = { ...world.staticData, locations: new Map(doc.regions[1].Overworld.locations.map((l) => [l.name, l])) };
    world.checked = ['Bottom Left Chest'];
    world.reachability = { 'Bottom Left Chest': 'reachable', 'Top Middle Chest': 'reachable' };
    await open();
    const { initializeMappingsFromDataPackage } = await import('./utils/idMapping.js');
    initializeMappingsFromDataPackage({ games: { APQuest: { item_name_to_id: { Sword: 7 }, location_name_to_id: LOCATIONS } } }, 'APQuest');
    await pressConnect();
    world.checked = [...world.checked, 'Top Middle Chest']; // one more while the box waits
    for (const text of [...wrong, 'sesame']) { type(text); await pressConnect(); }
    expect(status()).toBe('Connected');
    await settle(200);
    const sent = room.received.filter((p) => p.cmd === 'LocationChecks').flatMap((p) => p.locations);
    expect(sent.sort()).toEqual(Object.values(LOCATIONS));
  });
});
