/**
 * sdc-room-rules-first. ⚖ the maintainer, 2026-12-08: "the room data should take precedence over the preset, if the room
 * has the rules." This supersedes 2026-11-06 (c), "exact preset first". Rules matched to the room by its exact seed
 * (a committed preset, or rules already loaded) are still loaded before Connect, as before. At Connected, a room that
 * sends its own world (slot_data.worldgen_rules, readable, passing the ID check) that is NOT the same world
 * (roomRulesIdentity.js) gets ONE console warning naming the stale rules, and its own document is loaded in their
 * place. The same world, no worldgen_rules, worldgen_rules_omitted, or a refused document: today's path.
 *
 * The rooms are built from the committed presets on disk (the real preset_files.json) and the rules the package
 * ships (worlds/<pkg>/_worldgen_rules.json: what its fill_slot_data sends).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { answerGets } from './fixtures/answerGets.js';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: vi.fn(() => null),
  serverAddress: 'ws://localhost:38281',
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const calls = vi.hoisted(() => []);
const stateManagerMock = vi.hoisted(() => ({
  staticData: null,
  rawPayload: null,
  getStaticData: vi.fn(() => stateManagerMock.staticData),
  getGameName: vi.fn(() => stateManagerMock.staticData?.game_name ?? null),
  getLatestStateSnapshot: () => null,
  applyRuntimeStateData: vi.fn((payload) => calls.push(['applyRuntimeStateData', payload])),
  beginBatchUpdate: vi.fn(async () => {}),
  commitBatchUpdate: vi.fn(async () => {}),
  addItemToInventory: vi.fn(async (name) => calls.push(['addItemToInventory', name])),
}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManagerMock,
  getLastRawJsonData: () => stateManagerMock.rawPayload ?? null,
}));

vi.mock('./storage.js', () => ({
  default: { getItem: () => null, setItem: () => {}, initialize: () => {} },
}));

import { MessageHandler } from './messageHandler.js';
import { WORLDGEN_RULES_KEY, WORLDGEN_RULES_OMITTED_KEY } from './localRulesOverlay.js';
import { worldIdentity, worldIdentityDifference } from './roomRulesIdentity.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..', '..');
const FRONTEND = join(ROOT, 'frontend');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const PRESET_INDEX = readJson(join(FRONTEND, 'presets', 'preset_files.json'));
const SEED1 = '14089154938208861744';
const SEED4 = '05594871498841892311';

const CLOUDBERRY = {
  game: 'Cloudberry Sphere WorldGen',
  seed: SEED1,
  presetPath: `./presets/cloudberry_sphere_worldgen/AP_${SEED1}/AP_${SEED1}_rules.json`,
  envelope: () => readJson(join(ROOT, 'worlds', 'cloudberry_sphere_worldgen', '_worldgen_rules.json')),
};
const STALE_LINE = /is not this room's world \(.+\); using the rules the server sent\.$/;

const preset = (path) => readJson(join(FRONTEND, path.replace(/^\.\//, '')));

/** The preset with one exit renamed: a re-record in place (a renamed exit), as the room would not know it. */
function renamedExit(doc, player = '1') {
  const copy = structuredClone(doc);
  const region = Object.values(copy.regions[player]).find((r) => (r.exits || []).length > 0);
  region.exits[0].name = `${region.exits[0].name}__renamed`;
  return { copy, region: region.name };
}

/**
 * A room made from preset document `doc` for `slot`: its DataPackage, Connected and LocationInfo. `whole` is the
 * folder's combined document when `doc` is one player's slice (a multiworld's other games' items and names).
 */
function roomOf(doc, slot, game, whole = doc) {
  const p = String(slot);
  const games = {};
  for (const [pid, world] of Object.entries(whole.world)) {
    const tables = (games[world.game] ??= { item_name_to_id: {}, location_name_to_id: {} });
    for (const item of Object.values(whole.items?.[pid] || {})) {
      if (item.id !== null && item.id !== undefined) tables.item_name_to_id[item.name] = item.id;
    }
    for (const region of Object.values(whole.regions?.[pid] || {})) {
      for (const l of region.locations || []) if (l.id !== null && l.id !== undefined) tables.location_name_to_id[l.name] = l.id;
    }
  }
  const own = Object.values(doc.regions[p]).flatMap((r) => r.locations || []).filter((l) => l.id !== null && l.id !== undefined);
  const slotInfo = {};
  const players = [];
  for (const [pid, world] of Object.entries(whole.world)) {
    const name = whole.player_names?.[pid] ?? `Player${pid}`;
    slotInfo[pid] = { name, game: world.game, type: 1, group_members: [] };
    players.push({ team: 0, slot: Number(pid), alias: name, name });
  }
  const itemId = (item) => {
    const owner = whole.world[String(item?.player ?? slot)]?.game ?? game;
    return games[owner]?.item_name_to_id?.[item?.name] ?? 0;
  };
  return {
    dataPackage: { games },
    connected: (slotData) => ({
      cmd: 'Connected', slot: Number(slot), team: 0, players,
      missing_locations: own.map((l) => l.id), checked_locations: [],
      slot_data: slotData, slot_info: slotInfo,
    }),
    locationInfo: {
      cmd: 'LocationInfo',
      locations: own.map((l) => ({ item: itemId(l.item), location: l.id, player: l.item?.player ?? Number(slot), flags: 0 })),
    },
    slotName: slotInfo[p].name,
  };
}

function makeBus() {
  const subscribers = new Map();
  const published = [];
  const bus = {
    published,
    subscribe: vi.fn((event, cb) => {
      if (!subscribers.has(event)) subscribers.set(event, new Set());
      subscribers.get(event).add(cb);
      return () => subscribers.get(event)?.delete(cb);
    }),
    publish: vi.fn((event, data) => {
      published.push({ event, data });
      if (event === 'files:jsonLoaded') calls.push(['files:jsonLoaded', data]);
      for (const cb of [...(subscribers.get(event) || [])]) cb(data);
      if (event === 'files:jsonLoaded') {
        setTimeout(() => bus.publish('stateManager:rulesLoaded', { source: data.sourceName }), 0);
      }
    }),
  };
  return bus;
}

const flush = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const consoleLines = (bus) => bus.published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);
const staleLines = (bus) => consoleLines(bus).filter((m) => STALE_LINE.test(m));
const loads = (bus) => bus.published.filter((p) => p.event === 'files:jsonLoaded');
const sent = (cmd) =>
  connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((packet) => packet?.cmd === cmd);

/** fetch serves the committed presets from disk; `overrides` (path → doc) stand in for an edited copy. */
function stubFetch(overrides = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const key = String(url);
      if (key === './presets/preset_files.json') return { ok: true, json: async () => structuredClone(PRESET_INDEX) };
      if (key in overrides) return { ok: true, json: async () => structuredClone(overrides[key]) };
      const file = join(FRONTEND, key.replace(/^\.\//, ''));
      if (!existsSync(file)) return { ok: false, status: 404 };
      return { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) };
    })
  );
}

describe('roomRulesIdentity: the same world, measured on the committed presets', () => {
  // Every world_generator package that ships its rules and has a committed seed-1 preset: the shipped document
  // (what the room sends) is the preset's world, though the two differ in form (groups, helpers, rule shapes).
  const packages = ['alttp_worldgen', 'bakingadventure_worldgen', 'bounce_worldgen', 'cloudberry_sphere_worldgen',
    'cloudberry_maze_mix_worldgen', 'codingadventure_worldgen', 'depgraph_worldgen', 'metamath_worldgen',
    'mystery_custom_house_fire', 'seedling_playthrough', 'toem_rule_builder_worldgen'];
  it.each(packages)('%s: the package document is the seed-1 preset\'s world', (pkg) => {
    const envelope = readJson(join(ROOT, 'worlds', pkg, '_worldgen_rules.json'));
    const doc = preset(`./presets/${pkg}/AP_${SEED1}/AP_${SEED1}_rules.json`);
    expect(worldIdentityDifference(worldIdentity(doc, '1'), worldIdentity(envelope.doc, envelope.player))).toBe(null);
  });

  it('names what differs: a renamed exit, a location id, an item id, a region, the game, the atlas', () => {
    const doc = preset(CLOUDBERRY.presetPath);
    const base = worldIdentity(doc, '1');
    const { copy, region } = renamedExit(doc);
    expect(worldIdentityDifference(base, worldIdentity(copy, '1'))).toMatch(new RegExp(`^the exits of ${region} differ`));
    const loc = structuredClone(doc);
    const withLoc = Object.values(loc.regions['1']).find((r) => (r.locations || []).some((l) => l.id !== null));
    withLoc.locations.find((l) => l.id !== null).id += 100000;
    expect(worldIdentityDifference(base, worldIdentity(loc, '1'))).toMatch(new RegExp(`^the locations of ${withLoc.name} differ`));
    const item = structuredClone(doc);
    Object.values(item.items['1']).find((i) => i.id !== null).id += 100000;
    expect(worldIdentityDifference(base, worldIdentity(item, '1'))).toMatch(/^the items differ/);
    const region2 = structuredClone(doc);
    region2.regions['1'].Extra = { name: 'Extra', exits: [], locations: [] };
    expect(worldIdentityDifference(base, worldIdentity(region2, '1'))).toMatch(/^1 region\(s\) differ, e\.g\. Extra/);
    const game = structuredClone(doc);
    game.world['1'].game = 'Other';
    expect(worldIdentityDifference(base, worldIdentity(game, '1'))).toMatch(/^the game is/);
    const atlas = structuredClone(doc);
    atlas.region_atlas = { 1: { atlas_id: 'seedling-x' } };
    expect(worldIdentityDifference(base, worldIdentity(atlas, '1'))).toMatch(/^the region atlas is missing, not seedling-x/);
    expect(worldIdentityDifference(base, null)).toMatch(/no world/);
  });

  it('ignores what differs only in form (groups, rule shapes, placements)', () => {
    const doc = preset(CLOUDBERRY.presetPath);
    const form = structuredClone(doc);
    for (const item of Object.values(form.items['1'])) item.groups = [];
    for (const r of Object.values(form.regions['1'])) {
      for (const l of r.locations || []) { delete l.item; l.access_rule = { rule: 'True_' }; }
      for (const e of r.exits || []) e.access_rule = { rule: 'True_' };
    }
    expect(worldIdentityDifference(worldIdentity(doc, '1'), worldIdentity(form, '1'))).toBe(null);
  });
});

describe('MessageHandler: the room\'s own rules win over exact-seed rules of another world (⚖ 2026-12-08)', () => {
  let handler;
  let bus;

  beforeEach(() => {
    connectionMock.send.mockClear();
    answerGets(connectionMock, () => handler);
    calls.length = 0;
    stateManagerMock.staticData = { game_name: 'Adventure', playerId: '1', world: { 1: { game: 'Adventure' } } };
    stateManagerMock.rawPayload = null;
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
    handler = new MessageHandler();
    bus = makeBus();
    handler.setEventBus(bus);
    handler._requestDataPackage = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** RoomInfo → (preset load) → Connect → Connected (+ ReceivedItems in the same batch) → LocationInfo. */
  async function play({ room, seed, game, slotData, roomGames = [game] }) {
    handler.clientSlotName = room.slotName;
    handler.processMessage({ cmd: 'RoomInfo', games: ['Archipelago', ...roomGames], seed_name: seed });
    handler.processMessage({ cmd: 'DataPackage', data: room.dataPackage });
    await flush(10);
    const loadsBeforeConnected = loads(bus).length;
    handler.processMessage(room.connected(slotData));
    handler.processMessage({ cmd: 'ReceivedItems', index: 0, items: [] });
    await flush();
    handler.processMessage(room.locationInfo);
    await flush(10);
    return { loadsBeforeConnected };
  }

  const cloudberryRoom = (doc = preset(CLOUDBERRY.presetPath)) => roomOf(doc, 1, CLOUDBERRY.game);

  it('room doc + no preset (another seed): the room doc is loaded once, no stale line', async () => {
    stubFetch();
    const { loadsBeforeConnected } = await play({
      room: cloudberryRoom(), seed: '99999999999999999999', game: CLOUDBERRY.game,
      slotData: { [WORLDGEN_RULES_KEY]: CLOUDBERRY.envelope() },
    });
    expect(loadsBeforeConnected).toBe(0);
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.sourceName).toMatch(/^server:/);
    expect(staleLines(bus)).toEqual([]);
  });

  it('room doc + the SAME world\'s exact preset: the preset stays (by its path, so its sphere log loads), no line', async () => {
    stubFetch();
    const { loadsBeforeConnected } = await play({
      room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game,
      slotData: { [WORLDGEN_RULES_KEY]: CLOUDBERRY.envelope() },
    });
    expect(loadsBeforeConnected).toBe(1);
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.sourceName).toBe(CLOUDBERRY.presetPath);
    expect(staleLines(bus)).toEqual([]);
    expect(handler._serverBuild).toBe(null);
    expect(calls.some(([kind]) => kind === 'applyRuntimeStateData')).toBe(true);
  });

  it('room doc + a DIFFERENT exact preset (re-recorded in place): ONE stale line, the room doc is loaded in its place', async () => {
    const { copy, region } = renamedExit(preset(CLOUDBERRY.presetPath));
    stubFetch({ [CLOUDBERRY.presetPath]: copy });
    const { loadsBeforeConnected } = await play({
      room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game,
      slotData: { [WORLDGEN_RULES_KEY]: CLOUDBERRY.envelope() },
    });
    expect(loadsBeforeConnected).toBe(1);
    expect(staleLines(bus)).toEqual([
      expect.stringMatching(new RegExp(
        `^The committed preset ${CLOUDBERRY.presetPath.replace(/\./g, '\\.')} is not this room's world \\(the exits of ${region} differ`
      )),
    ]);
    expect(loads(bus)).toHaveLength(2);
    const roomDoc = loads(bus)[1].data;
    expect(roomDoc.sourceName).toBe(`server:${SEED1}:P1`);
    const exits = Object.values(roomDoc.jsonData.regions['1']).flatMap((r) => (r.exits || []).map((e) => e.name));
    expect(exits.some((n) => n.endsWith('__renamed'))).toBe(false);
    expect(consoleLines(bus).some((m) => /^Loaded the server-sent Cloudberry Sphere WorldGen rules/.test(m))).toBe(true);
    // The Connected and the ReceivedItems were held for the room doc: applied after it loaded, once.
    const order = calls.map(([kind, d]) => (kind === 'files:jsonLoaded' ? d.sourceName : kind));
    expect(order.indexOf(`server:${SEED1}:P1`)).toBeLessThan(order.indexOf('applyRuntimeStateData'));
    expect(handler._serverBuild).toBe(null);
    expect(handler.getAwaitedRulesGame()).toBe(null);
  });

  it('NO room doc + a different exact preset: unchanged (the preset, no line)', async () => {
    const { copy } = renamedExit(preset(CLOUDBERRY.presetPath));
    stubFetch({ [CLOUDBERRY.presetPath]: copy });
    await play({ room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game, slotData: {} });
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.sourceName).toBe(CLOUDBERRY.presetPath);
    expect(staleLines(bus)).toEqual([]);
    expect(handler._serverBuild).toBe(null);
  });

  it('an omitted (over-cap) room doc + a different exact preset: unchanged (the preset, no line)', async () => {
    const { copy } = renamedExit(preset(CLOUDBERRY.presetPath));
    stubFetch({ [CLOUDBERRY.presetPath]: copy });
    await play({
      room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game,
      slotData: { [WORLDGEN_RULES_OMITTED_KEY]: { size_kb: 9, cap_kb: 4, reason: 'over_cap' } },
    });
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.sourceName).toBe(CLOUDBERRY.presetPath);
    expect(staleLines(bus)).toEqual([]);
  });

  it.each([
    ['an older format', (e) => ({ ...e, format: 0 })],
    ['a doc that fails the ID check', (e) => ({ ...e, doc: { ...e.doc, world: { 1: { ...e.doc.world['1'], game: 'Other' } } } })],
  ])('a refused room doc (%s) + a different exact preset: unchanged (the preset, no line)', async (_label, edit) => {
    const { copy } = renamedExit(preset(CLOUDBERRY.presetPath));
    stubFetch({ [CLOUDBERRY.presetPath]: copy });
    await play({
      room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game,
      slotData: { [WORLDGEN_RULES_KEY]: edit(CLOUDBERRY.envelope()) },
    });
    expect(loads(bus)).toHaveLength(1);
    expect(staleLines(bus)).toEqual([]);
    expect(handler._serverBuild).toBe(null);
  });

  it('a builder game (APCalc) with its exact preset and no room doc: unchanged (the preset, no line)', async () => {
    const path = `./presets/apcalc/AP_${SEED1}/AP_${SEED1}_rules.json`;
    stubFetch();
    const doc = preset(path);
    await play({ room: roomOf(doc, 1, 'APCalc'), seed: SEED1, game: 'APCalc', slotData: {} });
    expect(loads(bus)).toHaveLength(1);
    expect(loads(bus)[0].data.sourceName).toBe(path);
    expect(staleLines(bus)).toEqual([]);
  });

  describe('rules already loaded at the exact seed (the Presets panel, the boot preset, a file): the same rule', () => {
    const loadInApp = (doc, source = 'userLoadedFile') => {
      stateManagerMock.staticData = {
        game_name: doc.game_name, seed_name: doc.seed_name, playerId: '1', world: doc.world, player_names: doc.player_names,
      };
      stateManagerMock.rawPayload = { source, rawJsonData: doc, selectedPlayerInfo: { playerId: '1' } };
    };

    it('the same world: kept as loaded, no line', async () => {
      stubFetch();
      loadInApp(preset(CLOUDBERRY.presetPath));
      await play({
        room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game,
        slotData: { [WORLDGEN_RULES_KEY]: CLOUDBERRY.envelope() },
      });
      expect(loads(bus).filter((l) => /^server:/.test(l.data.sourceName))).toEqual([]);
      expect(staleLines(bus)).toEqual([]);
      expect(handler._serverBuild).toBe(null);
    });

    it('another world: ONE stale line naming the loaded rules, the room doc is loaded', async () => {
      stubFetch();
      const { copy, region } = renamedExit(preset(CLOUDBERRY.presetPath));
      loadInApp(copy, 'my-file.json');
      await play({
        room: cloudberryRoom(), seed: SEED1, game: CLOUDBERRY.game,
        slotData: { [WORLDGEN_RULES_KEY]: CLOUDBERRY.envelope() },
      });
      expect(staleLines(bus)).toEqual([
        expect.stringMatching(new RegExp(
          `^The loaded Cloudberry Sphere WorldGen rules \\(my-file\\.json\\) is not this room's world \\(the exits of ${region} differ`
        )),
      ]);
      const server = loads(bus).filter((l) => /^server:/.test(l.data.sourceName));
      expect(server).toHaveLength(1);
    });
  });

  // FLIPPED by sdc-worldgen-exit-names (⚖ the maintainer 2026-12-08, Q3 "Accept + fix the generator"). These rows pinned a
  // known defect: the procgen_maze_worldgen package shipped a document whose two exits were named `exit_1`, while its
  // Regions.py and the committed multiworld seed-4 preset name them `region_1_0__exit_1` / `region_1_1__exit_1`, so a
  // seed-4 room at slot 1 or 2 loaded the room's document with a stale line blaming a correct preset. world_generator
  // now names the document's exits as the built world does (_embedded_rules.name_built_exits), so they are the same
  // world: the committed preset stays, no line.
  it.each([1, 2])('multiworld seed 4, slot %i (Procgen Maze WorldGen): the same world — the preset stays, no line', async (slot) => {
    stubFetch();
    const envelope = readJson(join(ROOT, 'worlds', 'procgen_maze_worldgen', '_worldgen_rules.json'));
    const doc = preset(`./presets/multiworld/AP_${SEED4}/AP_${SEED4}_P${slot}_rules.json`);
    const whole = preset(`./presets/multiworld/AP_${SEED4}/AP_${SEED4}_rules.json`);
    expect(worldIdentityDifference(worldIdentity(doc, String(slot)), worldIdentity(envelope.doc, envelope.player))).toBe(null);
    await play({
      room: roomOf(doc, slot, 'Procgen Maze WorldGen', whole), seed: SEED4, game: 'Procgen Maze WorldGen',
      roomGames: ['Procgen Maze WorldGen', 'Bounce Demo WorldGen'],
      slotData: { [WORLDGEN_RULES_KEY]: envelope },
    });
    expect(staleLines(bus)).toEqual([]);
    expect(loads(bus).filter((l) => /^server:/.test(l.data.sourceName))).toEqual([]);
    expect(loads(bus).at(-1).data.sourceName).toMatch(new RegExp(`^\\./presets/multiworld/AP_${SEED4}/`));
    expect(sent('Connect')[0]).toMatchObject({ name: `Player${slot}`, game: 'Procgen Maze WorldGen' });
  });
});
