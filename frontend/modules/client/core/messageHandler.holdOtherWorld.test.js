/**
 * sdc-frame-cover-input (D, design accepted by planning-11 2026-12-03): a game check made while this slot's rules
 * are pending is held ONLY if it was not made in another world. Measured live at main
 * (the slice sdc-frame-cover-input's live evidence): the Text Adventure, playing Baker2's offline world
 * under the cover, had its pickups held and SENT as Baker1's; a Bounce game reported a pickup by itself, with no
 * input, and it was sent as the other slot's. Refused only on positive evidence:
 *   (a) the loaded game is not the slot's game (the boot placeholder during a build / an overlay);
 *   (b) the loaded document is THIS room's and its loaded player is another slot.
 * Everything else is held as before: the slot's own document; a local document of the game at another seed, or
 * seedless (overlay_local, measured: the BakerWG seed-1 preset "Player1" for the slot BakerWG, held and sent once).
 * And a carried 'lookup' (no build yet), where a check used to be LOST (no slot: "Client slot not defined"), is
 * held or refused by the same rule.
 *
 * Mutants (each red, file restored and `cmp`-checked after): listed in the evidence's mutants.txt.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  send: vi.fn(() => true),
  getPassword: vi.fn(() => null),
  serverAddress: 'ws://localhost:38281',
}));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const stateManagerMock = vi.hoisted(() => ({
  staticData: null,
  getStaticData: vi.fn(() => stateManagerMock.staticData),
  getGameName: vi.fn(() => stateManagerMock.staticData?.game_name ?? null),
  getLatestStateSnapshot: () => null,
}));
vi.mock('../../stateManager/index.js', () => ({
  stateManagerProxySingleton: stateManagerMock,
  getLastRawJsonData: () => null,
}));
vi.mock('./storage.js', () => ({ default: { getItem: () => null, setItem: () => {}, initialize: () => {} } }));

import messageHandlerSingleton, { handleUserLocationCheckForClient, loadedRulesOtherWorld } from './messageHandler.js';
import { setSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';

const ROOM_SEED = '35931773795037525048';
const SEED1 = '14089154938208861744';
const BAKING = 'Baking Adventure';
const BAKING_WG = 'Baking Adventure WorldGen';
const doc = (game, seed, playerId, names) => ({ game_name: game, seed_name: seed, playerId, player_names: names });
const BOOT = doc('Adventure', SEED1, '1', { 1: 'Player1' });
const BAKER2_OF_THIS_ROOM = doc(BAKING, ROOM_SEED, '2', { 1: 'Baker1', 2: 'Baker2' });
const BAKER1_OF_THIS_ROOM = doc(BAKING, ROOM_SEED, '1', { 1: 'Baker1', 2: 'Baker2' });
const BAKERWG_LOCAL_SEED1 = doc(BAKING_WG, SEED1, '1', { 1: 'Player1' });

describe('loadedRulesOtherWorld (pure)', () => {
  const slot = { game: BAKING, slotName: 'Baker1', roomSeed: ROOM_SEED };
  it('(a) another game: refused, naming both', () => {
    expect(loadedRulesOtherWorld(BOOT, slot)).toBe("they are Adventure's, not Baking Adventure's");
  });
  it("(b) this room's document, another slot's player (the live TA shape): refused", () => {
    expect(loadedRulesOtherWorld(BAKER2_OF_THIS_ROOM, slot)).toBe("they are this room's Baker2's, not Baker1's");
  });
  it("(c) this room's document for this slot: held", () => {
    expect(loadedRulesOtherWorld(BAKER1_OF_THIS_ROOM, slot)).toBe(null);
  });
  it('(c) a local document of the game at another seed, another name (overlay_local, measured live): held', () => {
    expect(loadedRulesOtherWorld(BAKERWG_LOCAL_SEED1, { game: BAKING_WG, slotName: 'BakerWG', roomSeed: '77154400581699150319' })).toBe(null);
  });
  it("(c) residue: a local document at another seed played as the other slot's player can't be told apart: held", () => {
    expect(loadedRulesOtherWorld(doc(BAKING, SEED1, '2', { 1: 'Baker1', 2: 'Baker2' }), slot)).toBe(null);
  });
  it('seedless room + seedless document: another slot of the room (its names hold the slot name) is refused; else held', () => {
    const s = { game: BAKING, slotName: 'Baker1', roomSeed: '' };
    expect(loadedRulesOtherWorld(doc(BAKING, '', '2', { 1: 'Baker1', 2: 'Baker2' }), s)).toBe("they are this room's Baker2's, not Baker1's");
    expect(loadedRulesOtherWorld(doc(BAKING, '', '1', { 1: 'Baker1', 2: 'Baker2' }), s)).toBe(null);
    expect(loadedRulesOtherWorld(doc(BAKING, '', '1', { 1: 'Player1' }), s)).toBe(null);
  });
  it('a seeded document is never a seedless room\'s, and the reverse (held when the names differ)', () => {
    expect(loadedRulesOtherWorld(BAKER2_OF_THIS_ROOM, { ...slot, roomSeed: '' })).toBe(null);
    expect(loadedRulesOtherWorld(doc(BAKING, '', '2', { 1: 'Baker1', 2: 'Baker2' }), slot)).toBe(null);
  });
  it('nothing to compare (no document, no name, no game): held', () => {
    expect(loadedRulesOtherWorld(null, slot)).toBe(null);
    expect(loadedRulesOtherWorld(doc(BAKING, ROOM_SEED, '2', {}), slot)).toBe(null);
    expect(loadedRulesOtherWorld(BAKER2_OF_THIS_ROOM, { ...slot, slotName: null })).toBe(null);
    expect(loadedRulesOtherWorld(BOOT, { ...slot, game: null })).toBe(null);
  });
});

describe('a game check while this slot\'s rules are pending (the singleton, handleUserLocationCheckForClient)', () => {
  const h = messageHandlerSingleton;
  let published;
  const text = () => published.filter((p) => p.event === 'ui:printToConsole').map((p) => p.data.message);
  const refused = () => published.filter((p) => p.event === 'client:locationCheckRefused').map((p) => p.data);
  const sends = () => connectionMock.send.mock.calls.flatMap(([packets]) => packets).filter((p) => p?.cmd === 'LocationChecks');
  const gameCheck = (locationName = 'Gather Mixing Bowls') =>
    handleUserLocationCheckForClient({ locationName, originator: 'textAdventureSubstrateWrapper', reportedByGame: true });
  const build = (game = BAKING) => ({ game, connected: null, held: [], timer: null, waiting: true });

  beforeEach(() => {
    published = [];
    h.setEventBus({ publish: (event, data) => published.push({ event, data }), subscribe: () => () => {} });
    h.dispatcher = { publishToNextModule: vi.fn() };
    h._heldGameChecks = [];
    h.roomInfo = { cmd: 'RoomInfo', seed_name: ROOM_SEED, games: ['Archipelago', BAKING] };
    h.clientSlotName = 'Baker1';
    h.clientSlot = 1;
    h.slotInfo = { 1: { name: 'Baker1', game: BAKING }, 2: { name: 'Baker2', game: BAKING } };
    h.chosenGame = null;
    h._serverBuild = build();
    setSlotRulesPending({ game: BAKING, kind: 'wait' });
    connectionMock.send.mockClear();
    for (const m of ['warn', 'error', 'log', 'debug', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
  });
  afterEach(() => {
    h._serverBuild = null;
    h._heldGameChecks = [];
    setSlotRulesPending(null);
    vi.restoreAllMocks();
  });

  it("(b) the live TA shape — Baker2's world of this room loaded, the slot Baker1: refused, not held, nothing sent", async () => {
    stateManagerMock.staticData = BAKER2_OF_THIS_ROOM;
    await gameCheck();
    expect(h._heldGameChecks).toEqual([]);
    expect(sends()).toEqual([]);
    expect(refused()).toEqual([{ locationName: 'Gather Mixing Bowls', reason: 'rules_pending', originator: 'textAdventureSubstrateWrapper' }]);
    expect(text()).toEqual([
      'Not held: "Gather Mixing Bowls" was made in the loaded rules, which are not this slot\'s ' +
        "(they are this room's Baker2's, not Baker1's); nothing was sent.",
    ]);
  });

  it('(a) the boot placeholder loaded during a build: refused', async () => {
    stateManagerMock.staticData = BOOT;
    await gameCheck('Some Adventure Location');
    expect(h._heldGameChecks).toEqual([]);
    expect(text()[0]).toContain("they are Adventure's, not Baking Adventure's");
  });

  it("(c) this slot's own world loaded: held, as before (stamped with the slot)", async () => {
    stateManagerMock.staticData = BAKER1_OF_THIS_ROOM;
    await gameCheck();
    expect(h._heldGameChecks).toHaveLength(1);
    expect(h._heldGameChecks[0]).toMatchObject({ seedName: ROOM_SEED, slotName: 'Baker1', game: BAKING });
    expect(refused()).toEqual([]);
    expect(text()[0]).toMatch(/^Holding "Gather Mixing Bowls"/);
  });

  it('(c) overlay_local — the local BakerWG seed-1 preset ("Player1") overlaid for the slot BakerWG: held', async () => {
    stateManagerMock.staticData = BAKERWG_LOCAL_SEED1;
    h.roomInfo = { cmd: 'RoomInfo', seed_name: '77154400581699150319', games: ['Archipelago', BAKING_WG] };
    h.clientSlotName = 'BakerWG';
    h.clientSlot = null; // before Connected: the Connect's name
    h._serverBuild = { game: BAKING_WG, mode: 'overlay', local: { source: 'userLoadedFile', player: '1' }, connected: null, held: [], timer: null };
    setSlotRulesPending({ game: BAKING_WG, kind: 'overlay' });
    await gameCheck();
    expect(h._heldGameChecks).toHaveLength(1);
    expect(h._heldGameChecks[0]).toMatchObject({ slotName: 'BakerWG', game: BAKING_WG });
  });

  it('a user CLICK (not the game) while pending is refused as before, whatever is loaded', async () => {
    stateManagerMock.staticData = BAKER1_OF_THIS_ROOM;
    await handleUserLocationCheckForClient({ locationName: 'Gather Mixing Bowls', originator: 'locationUI' });
    expect(h._heldGameChecks).toEqual([]);
    expect(text()[0]).toMatch(/^Not checked: "Gather Mixing Bowls"/);
  });

  describe("a carried 'lookup' (no build yet: game null)", () => {
    beforeEach(() => {
      h._serverBuild = null;
      h.clientSlot = null; // connection:open nulls it
      setSlotRulesPending({ game: null, kind: 'lookup' });
    });

    // CHANGED PIN (sdc-seeded-gap-hold): this CONTROL row was "nothing pending: a game check with no slot is sent
    // nowhere and not held — LOST". The not-logged-in gap now holds it (messageHandler.seededGapHold.test.js).
    it('nothing pending, no slot yet (RoomInfo → Connected): held for the login (atLogin), not sent now', async () => {
      setSlotRulesPending(null);
      stateManagerMock.staticData = BAKER1_OF_THIS_ROOM;
      h.serverLocationNameToId = new Map([['Gather Mixing Bowls', 300000001]]);
      await gameCheck();
      expect(h._heldGameChecks.map((x) => [x.eventData.locationName, x.slotName, x.atLogin])).toEqual([['Gather Mixing Bowls', 'Baker1', true]]);
      expect(sends()).toEqual([]);
      h.serverLocationNameToId = null;
    });

    it("this slot's world (the room lists its game): held, stamped with the loaded game the room lists", async () => {
      stateManagerMock.staticData = BAKER1_OF_THIS_ROOM;
      await gameCheck();
      expect(h._heldGameChecks).toHaveLength(1);
      expect(h._heldGameChecks[0]).toMatchObject({ seedName: ROOM_SEED, slotName: 'Baker1', game: BAKING });
      expect(sends()).toEqual([]);
    });

    it("another slot of this room (b): refused", async () => {
      stateManagerMock.staticData = BAKER2_OF_THIS_ROOM;
      await gameCheck();
      expect(h._heldGameChecks).toEqual([]);
      expect(refused()).toHaveLength(1);
    });

    it('a game the room does not have (the boot placeholder): refused', async () => {
      stateManagerMock.staticData = BOOT;
      await gameCheck('Some Adventure Location');
      expect(h._heldGameChecks).toEqual([]);
      expect(text()[0]).toContain("they are Adventure's, a game this room does not have");
    });

    it('the game the player chose decides (a) when set', async () => {
      h.chosenGame = 'Coding Adventure';
      stateManagerMock.staticData = BAKER1_OF_THIS_ROOM;
      await gameCheck();
      expect(h._heldGameChecks).toEqual([]);
      expect(text()[0]).toContain("they are Baking Adventure's, not Coding Adventure's");
    });
  });
});
