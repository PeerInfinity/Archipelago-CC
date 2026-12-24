import { describe, expect, it } from 'vitest';
import {
  CHECK_ON_ITS_WAY_MS,
  LIVE_PLAY_EVENTS,
  MYSTERY_EVENTS, MYSTERY_REFUSALS, MysteryArchipelagoLogic, SOURCE_MODULE, caseRegionsOfWarehouse, currentMysteryBlock, gameKeyOf, worldFingerprintOf,
  mysteryBlockOf,
  mysteryBlockOfRegion, mysteryStateOf,
} from './mysteryArchipelagoLogic.js';

const staticData = (over = {}) => ({
  playerId: '1',
  seed_name: '777',
  world: {
    1: {
      slot_data: {
        mystery: {
          story: 'custom-house-fire',
          version: 'abc123',
          goal: 'q.who',
          locations: { 'Question 01': 'q.set', 'Question 02': 'q.door', 'Question 03': 'q.who' },
          items: { 'The night watch book': 'watch_book', "The physician's note": 'doctor' },
          ...over,
        },
      },
    },
  },
});

/** A logic instance over a fake bus, with the world and snapshot held in `env`. */
function setup({ data = staticData(), snapshot = { inventory: {}, checkedLocations: [] } } = {}) {
  const env = {
    data, snapshot, connection: { connected: false, slot: null, team: null }, published: [], dispatched: [], handlers: new Map(),
    history: false, cleared: 0, started: 0, framed: 0, botAnswers: false, caseRegions: [], activeRegionId: null, livePlay: null, time: 1000,
  };
  const eventBus = {
    subscribe: (event, handler) => {
      const before = env.handlers.get(event); // every subscriber of an event is called, in order
      env.handlers.set(event, before ? (data) => { before(data); handler(data); } : handler);
    },
    publish: (event, payload) => env.published.push({ event, payload }),
  };
  const dispatcher = { publish: (event, payload, direction) => env.dispatched.push({ event, payload, direction }) };
  const logic = new MysteryArchipelagoLogic({
    eventBus, dispatcher, getStaticData: () => env.data, getSnapshot: () => env.snapshot, getConnection: () => env.connection,
    getCaseRegions: () => env.caseRegions, getActiveRegionId: () => env.activeRegionId, getLivePlay: () => env.livePlay,
    isBotAnswer: () => env.botAnswers, now: () => env.time,
    getHistory: () => env.history, clearHistory: () => { env.cleared += 1; env.history = false; },
    onPageStarted: () => { env.started += 1; }, onFrameAnew: () => { env.framed += 1; },
  });
  logic.initialize();
  env.logic = logic;
  env.fire = (event, payload) => env.handlers.get(event)(payload);
  env.states = () => env.published.filter((p) => p.event === MYSTERY_EVENTS.STATE).map((p) => p.payload);
  env.refusals = () => env.published.filter((p) => p.event === MYSTERY_EVENTS.REFUSED).map((p) => p.payload.reason);
  return env;
}

describe('mysteryBlockOf', () => {
  it('reads the loaded player\'s block and inverts the location map', () => {
    const block = mysteryBlockOf(staticData());
    expect(block.story).toBe('custom-house-fire');
    expect(block.locationOfQuestion.get('q.door')).toBe('Question 02');
    expect(block.seedName).toBe('777');
  });

  it('is null for a world that is not a mystery case', () => {
    expect(mysteryBlockOf(null)).toBeNull();
    expect(mysteryBlockOf({ world: { 1: { slot_data: {} } } })).toBeNull();
    expect(mysteryBlockOf({ world: { 1: { slot_data: { mystery: { story: 'x' } } } } })).toBeNull();
  });

  it('follows playerId, so a slot other than 1 reads its own block', () => {
    const data = { playerId: '2', seed_name: 5, world: { 2: staticData().world[1] } };
    expect(mysteryBlockOf(data).player).toBe('2');
  });
});

describe('mysteryStateOf', () => {
  const block = mysteryBlockOf(staticData());

  it('gives the whole set of papers held and questions checked, in the page\'s ids, sorted', () => {
    const snapshot = {
      inventory: { 'The night watch book': 1, "The physician's note": 1, 'Nothing new': 3 },
      checkedLocations: ['Question 03', 'Question 01', 'Some other location'],
    };
    const state = mysteryStateOf(block, snapshot, { connected: true, slot: 2, team: 0 });
    expect(state).toEqual({
      story: 'custom-house-fire', version: 'abc123', game: '777:0:2', connected: true,
      papers: ['doctor', 'watch_book'], solved: ['q.set', 'q.who'], newGame: false, history: false,
    });
  });

  it('leaves out a paper whose count is 0', () => {
    expect(mysteryStateOf(block, { inventory: { 'The night watch book': 0 } }, {}).papers).toEqual([]);
  });

  it('names an offline game apart from a connected one', () => {
    expect(gameKeyOf(block, { connected: false })).toBe(
      block.worldKey ? `offline:777:${block.worldKey}:1` : 'offline:777:1');
    expect(gameKeyOf(block, { connected: true, slot: 1, team: 0 })).toBe('777:0:1');
  });

  it('gives each world its own offline game: a fingerprint of its placement, not the seed name alone', () => {
    const world = (placement, extra = {}) => ({
      seed_name: '', game_name: 'Procgen Maze', ...extra,
      locationItems: new Map(Object.entries(placement).map(([loc, name]) => [loc, { name, player: 1 }])),
    });
    const a = world({ 'Question 01': 'Nothing new', 'Question 02': 'The tide table' });
    const sameAgain = world({ 'Question 02': 'The tide table', 'Question 01': 'Nothing new' }); // another order
    const swapped = world({ 'Question 01': 'The tide table', 'Question 02': 'Nothing new' });
    expect(worldFingerprintOf(a)).toMatch(/^[0-9a-f]{16}$/);
    expect(worldFingerprintOf(sameAgain)).toBe(worldFingerprintOf(a));
    expect(worldFingerprintOf(swapped)).not.toBe(worldFingerprintOf(a));
    expect(worldFingerprintOf(world({ 'Question 01': 'Nothing new', 'Question 02': 'The tide table' }, { game_name: 'Other' })))
      .not.toBe(worldFingerprintOf(a));
    // A plain object as well as a Map; nothing to place: no fingerprint, and the old name.
    expect(worldFingerprintOf({ ...a, locationItems: Object.fromEntries(a.locationItems) })).toBe(worldFingerprintOf(a));
    expect(worldFingerprintOf({ seed_name: '' })).toBe('');
    const keyA = gameKeyOf({ seedName: '', worldKey: worldFingerprintOf(a), player: '1' }, { connected: false });
    const keyB = gameKeyOf({ seedName: '', worldKey: worldFingerprintOf(swapped), player: '1' }, { connected: false });
    expect(keyA).toMatch(/^offline::[0-9a-f]{16}:1$/);
    expect(keyA).not.toBe(keyB);
    expect(gameKeyOf({ seedName: '', worldKey: '', player: '1' }, { connected: false })).toBe('offline::1');
    // Connected: the server's room, unchanged.
    expect(gameKeyOf({ seedName: 'S', worldKey: worldFingerprintOf(a), player: '1' }, { connected: true, slot: 2, team: 0 })).toBe('S:0:2');
  });
});

describe('MysteryArchipelagoLogic', () => {
  it('sends nothing before the page has asked', () => {
    const env = setup();
    env.fire('stateManager:snapshotUpdated');
    env.fire('game:connected', { slot: 1, team: 0 });
    expect(env.published).toEqual([]);
  });

  it('answers a request with the state', () => {
    const env = setup({ snapshot: { inventory: { 'The night watch book': 1 }, checkedLocations: [] } });
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', version: 'abc123' });
    expect(env.states()).toEqual([{
      story: 'custom-house-fire', version: 'abc123', game: 'offline:777:1', connected: false,
      papers: ['watch_book'], solved: [], newGame: true, history: false,
    }]);
  });

  it('a page asks, may ask the player, settles, and can be driven from then on', () => {
    const env = setup();
    env.history = true;
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    expect(env.states().at(-1)).toMatchObject({ newGame: true, history: true });
    expect([env.logic.pageHasAsked(), env.logic.pageHasStarted(), env.started]).toEqual([true, false, 0]);
    env.fire('stateManager:snapshotUpdated');
    expect(env.logic.pageHasStarted()).toBe(false);
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', settled: true });
    expect(env.states().at(-1).newGame).toBe(false);
    expect([env.logic.pageHasStarted(), env.started]).toEqual([true, 1]);
    // The page loads itself again ("Start over..."): it starts at once.
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    expect(env.states().at(-1).newGame).toBe(false);
    expect(env.started).toBe(2);
  });

  it('a cleared save: the app clears its own, and only then says the state', () => {
    const env = setup();
    env.history = true;
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    env.fire(MYSTERY_EVENTS.CLEAR_SAVED, { story: 'custom-house-fire' });
    expect(env.cleared).toBe(1);
    expect(env.states().map((s) => s.history)).toEqual([true, false]);
    expect(env.dispatched).toEqual([]);
    env.fire(MYSTERY_EVENTS.CLEAR_SAVED, { story: 'garden-room' });
    expect([env.cleared, env.refusals()]).toEqual([1, [MYSTERY_REFUSALS.OTHER_STORY]]);
  });

  it('a world loaded, or a room joined, counts as another page to frame; a check or a drop does not', async () => {
    const env = setup();
    env.fire('stateManager:rulesLoaded');
    expect(env.logic.frameNumber).toBe(1);
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', settled: true });
    env.fire('connection:connecting');
    env.connection = { connected: true, slot: 3, team: 0 };
    env.fire('client:connectedStateApplied');
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect([env.logic.frameNumber, env.framed]).toEqual([2, 1]);
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', settled: true });
    env.fire('stateManager:snapshotUpdated');
    env.connection = { connected: false, slot: null, team: null };
    env.fire('connection:close');
    env.fire('connection:connecting');
    env.fire('stateManager:rulesLoaded');
    env.connection = { connected: true, slot: 3, team: 0 };
    env.fire('client:connectedStateApplied');
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect([env.logic.frameNumber, env.framed]).toEqual([2, 1]);
  });

  it('a page that loads itself again during a drop is framed anew when the room is back', async () => {
    const env = setup();
    const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
    const join = async () => { env.fire('connection:connecting'); env.connection = { connected: true, slot: 3, team: 0 }; env.fire('client:connectedStateApplied'); await settle(); };
    await join();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', settled: true });
    env.connection = { connected: false, slot: null, team: null };
    env.fire('connection:close');
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    await join();
    expect(env.framed).toBe(1);
  });

  it('answers every request, even when nothing changed', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    expect(env.states()).toHaveLength(2);
  });

  it('refuses another story, another version and a world that is no mystery, by name', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'garden-room' });
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', version: 'older' });
    env.data = { playerId: '1', world: { 1: { slot_data: {} } } };
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    expect(env.refusals()).toEqual([
      MYSTERY_REFUSALS.OTHER_STORY, MYSTERY_REFUSALS.OTHER_VERSION, MYSTERY_REFUSALS.NO_MYSTERY_WORLD,
    ]);
    expect(env.states()).toEqual([]);
  });

  it('a refusal carries the story and version the slot has', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire', version: 'older' });
    expect(env.published[0].payload).toEqual({
      reason: MYSTERY_REFUSALS.OTHER_VERSION, story: 'custom-house-fire', version: 'abc123',
    });
  });

  it('after a request, sends again only when the state changed', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    env.fire('stateManager:snapshotUpdated');
    env.fire('game:itemsReceived');
    expect(env.states()).toHaveLength(1);
    env.snapshot = { inventory: { "The physician's note": 1 }, checkedLocations: [] };
    env.fire('stateManager:snapshotUpdated');
    env.fire('stateManager:snapshotUpdated');
    expect(env.states()).toHaveLength(2);
    expect(env.states()[1].papers).toEqual(['doctor']);
  });

  it('connecting and disconnecting change the state: connected, and the game string', async () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    env.connection = { connected: true, slot: 3, team: 0 };
    env.fire('game:connected', { slot: 3, team: 0 });
    env.fire('client:connectedStateApplied');
    for (let i = 0; i < 5; i++) await Promise.resolve();
    // The page in the game with no server is told nothing of the room: it is framed anew, and asks again.
    expect([env.states().length, env.framed]).toEqual([1, 1]);
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    env.connection = { connected: false, slot: null, team: null };
    env.fire('connection:close');
    env.fire('connection:close');
    expect(env.states().map((s) => [s.connected, s.game])).toEqual([
      [false, 'offline:777:1'], [true, '777:0:3'], [false, 'offline:777:1'],
    ]);
  });

  it('enabled after the app connected (no connect event seen), it still says connected', () => {
    const env = setup();
    env.connection = { connected: true, slot: 2, team: 0 };
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'custom-house-fire' });
    expect(env.states().map((s) => [s.connected, s.game])).toEqual([[true, '777:0:2']]);
  });

  it('turns a solved question into a location check the client never logic-gates', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'custom-house-fire', questionId: 'q.door' });
    expect(env.dispatched).toEqual([{
      event: 'user:locationCheck',
      payload: { locationName: 'Question 02', sourceModule: SOURCE_MODULE, reportedByGame: true },
      direction: 'bottom',
    }]);
  });

  it('the goal question is an ordinary check', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'custom-house-fire', questionId: 'q.who' });
    expect(env.dispatched[0].payload.locationName).toBe('Question 03');
  });

  it('offline: sends a question again while it is not checked, and not once it is', () => {
    const env = setup();
    const solved = { story: 'custom-house-fire', questionId: 'q.set' };
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
    expect(env.dispatched).toHaveLength(2);
    env.snapshot = { inventory: {}, checkedLocations: ['Question 01'] };
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
    expect(env.dispatched).toHaveLength(2);
  });

  it('the answer to the bot\'s own request carries `fromBot`; a question the player solved by hand never does', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'custom-house-fire', questionId: 'q.set' });
    env.botAnswers = true;
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'custom-house-fire', questionId: 'q.door' });
    expect(env.dispatched.map((d) => [d.payload.locationName, d.payload.fromBot])).toEqual([['Question 01', undefined], ['Question 02', true]]);
  });

  describe('connected: one check per solved question', () => {
    const solved = { story: 'custom-house-fire', questionId: 'q.set' };
    const online = () => {
      const env = setup();
      env.connection = { connected: true, slot: 2, team: 0 };
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched).toHaveLength(1);
      return env;
    };

    it('the page\'s resend while the server\'s answer is on its way sends nothing; another question is sent', () => {
      const env = online();
      env.time += 200;
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched).toHaveLength(1);
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { ...solved, questionId: 'q.door' });
      expect(env.dispatched.map((d) => d.payload.locationName)).toEqual(['Question 01', 'Question 02']);
    });

    it.each(['connection:close', 'game:connected', 'stateManager:rulesLoaded'])(
      'a check lost on the way is recovered: after %s the resend goes out', (event) => {
        const env = online();
        env.fire(event);
        env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
        expect(env.dispatched).toHaveLength(2);
      });

    it('a hand answer that did go out, then the bot\'s request for the same question: one packet', () => {
      const env = online();
      env.botAnswers = true;
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched).toHaveLength(1);
    });

    it('with no answer for long, the next resend goes out', () => {
      const env = online();
      env.time += CHECK_ON_ITS_WAY_MS - 1;
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched).toHaveLength(1);
      env.time += 1;
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched).toHaveLength(2);
    });
  });

  it('checks nothing for another story or an unknown question', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'garden-room', questionId: 'q.door' });
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'custom-house-fire', questionId: 'q.nope' });
    expect(env.dispatched).toEqual([]);
    expect(env.refusals()).toEqual([MYSTERY_REFUSALS.OTHER_STORY]);
  });
});

/** A `mystery` region's payload, as mysterySubstrateLibrary.js writes it. */
const officePayload = (over = {}) => ({
  story: 'custom-house-fire', version: 'abc123', case: 'cases/custom-house-fire', lock: 'actions',
  ap_locations: { 'q.set': 'Question 01', 'q.door': 'Question 02', 'q.who': 'Question 03' },
  papers: { 'The night watch book': 'watch_book', "The physician's note": 'doctor' },
  ...over,
});

describe('a case that is a region of a generated world', () => {
  const request = { story: 'custom-house-fire', version: 'abc123' };
  const inWorld = (over = {}) => {
    const env = setup({ data: { playerId: '1', seed_name: '777', world: { 1: { slot_data: {} } } } });
    env.caseRegions = [{ regionId: 'The case', payload: officePayload(over) }];
    return env;
  };

  it('reads the map off the region\'s payload, both ways', () => {
    const block = mysteryBlockOfRegion('The case', officePayload(), { playerId: '2', seed_name: 9 });
    expect(block.locationOfQuestion.get('q.door')).toBe('Question 02');
    expect(block.questionOfLocation['Question 03']).toBe('q.who');
    expect([block.player, block.seedName, block.regionId, block.lock, block.case]).toEqual(['2', '9', 'The case', 'actions', 'cases/custom-house-fire']);
    expect(mysteryBlockOfRegion('x', { story: 'x' }, {})).toBeNull();
  });

  it('finds the mystery regions of the runtime player\'s warehouse (the real class), and none without one', async () => {
    const { WorldWarehouse } = await import('../procgenPlayer/procgenPlayerEngine.js');
    const warehouse = new WorldWarehouse();
    warehouse.regions.set('The street', { substrate: 'maze', world: {} });
    warehouse.regions.set('The case', { substrate: 'mystery', world: officePayload() });
    expect(caseRegionsOfWarehouse(warehouse, 'mystery')).toEqual([{ regionId: 'The case', payload: officePayload() }]);
    expect(caseRegionsOfWarehouse(null, 'mystery')).toEqual([]);
  });

  it('the region wins over the slot\'s block, and a world with neither has no case', () => {
    const regions = [{ regionId: 'The case', payload: officePayload({ version: 'region' }) }];
    expect(currentMysteryBlock({ staticData: staticData(), caseRegions: regions }).version).toBe('region');
    expect(currentMysteryBlock({ staticData: staticData(), caseRegions: [] }).version).toBe('abc123');
    expect(currentMysteryBlock({ staticData: { world: { 1: {} } } })).toBeNull();
  });

  it('among several cases: the asked story, else the one the player is in, else the first', () => {
    const caseRegions = [
      { regionId: 'A', payload: officePayload({ story: 'a' }) },
      { regionId: 'B', payload: officePayload({ story: 'b' }) },
    ];
    const pick = (over) => currentMysteryBlock({ staticData: {}, caseRegions, ...over }).regionId;
    expect(pick({ story: 'b', activeRegionId: 'A' })).toBe('B');
    expect(pick({ activeRegionId: 'B' })).toBe('B');
    expect(pick({ story: 'zzz' })).toBe('A');
  });

  it('the state says the lock and whether the player is in the office', () => {
    const env = inWorld({ lock: 'new-reading' });
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    expect(env.states()[0]).toMatchObject({ story: 'custom-house-fire', version: 'abc123', lock: 'new-reading', inOffice: false });
  });

  it('a slot\'s case carries neither field', () => {
    const env = setup();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    expect(env.states()[0]).not.toHaveProperty('lock');
    expect(env.states()[0]).not.toHaveProperty('inOffice');
  });

  it('moving in and out of the office sends a new state each time, and only then', () => {
    const env = inWorld();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    env.activeRegionId = 'The case';
    env.fire('procgen:activeSubstrateChanged');
    env.fire('procgen:activeSubstrateChanged');
    env.activeRegionId = 'The street';
    env.fire('procgen:activeSubstrateChanged');
    expect(env.states().map((s) => s.inOffice)).toEqual([false, true, false]);
  });

  it('a question is checked in the office and not away from it, under every lock', () => {
    for (const lock of ['actions', 'new-reading', 'everything']) {
      const env = inWorld({ lock });
      const solved = { story: 'custom-house-fire', questionId: 'q.door' };
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched, lock).toEqual([]);
      env.activeRegionId = 'The case';
      env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
      expect(env.dispatched.map((d) => d.payload.locationName), lock).toEqual(['Question 02']);
    }
  });

  it('in loop mode the office counts only while the queue is parked on it for live play', () => {
    const env = inWorld();
    env.activeRegionId = 'The case';
    env.livePlay = { loopMode: true, region: null };
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    const solved = { story: 'custom-house-fire', questionId: 'q.door' };
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
    expect(env.dispatched).toEqual([]);
    env.livePlay = { loopMode: true, region: 'The street' };
    env.fire('loopState:manualEntered');
    env.livePlay = { loopMode: true, region: 'The case' };
    env.fire('loopState:manualEntered');
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, solved);
    env.livePlay = { loopMode: false, region: null };
    env.fire('gameState:loopModeChanged');
    expect(env.states().map((s) => s.inOffice)).toEqual([false, true]);
    expect(env.dispatched.map((d) => d.payload.locationName)).toEqual(['Question 02']);
  });

  it('while the bot has the page solve a question of the office, the page is in the office whatever the park', () => {
    const env = inWorld();
    env.activeRegionId = 'The case';
    env.livePlay = { loopMode: true, region: null, botRegion: null };
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    env.livePlay = { loopMode: true, region: null, botRegion: 'The case' };
    env.logic.sendStateIfChanged();
    env.fire(MYSTERY_EVENTS.QUESTION_SOLVED, { story: 'custom-house-fire', questionId: 'q.door' });
    env.livePlay = { loopMode: true, region: null, botRegion: null };
    env.logic.sendStateIfChanged();
    expect(env.states().map((s) => s.inOffice)).toEqual([false, true, false]);
    expect(env.dispatched.map((d) => d.payload.locationName)).toEqual(['Question 02']);
    // Not in the region at all: the bot's walk elsewhere changes nothing.
    env.activeRegionId = 'The street';
    env.livePlay = { loopMode: false, region: null, botRegion: 'The case' };
    env.logic.sendStateIfChanged();
    expect(env.states().map((s) => s.inOffice)).toEqual([false, true, false]);
    expect(env.logic.pageHasAsked()).toBe(true);
  });

  it('a page gone: nothing is sent and the bot is told no page is there, until a page asks again (then whole)', () => {
    const env = inWorld();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    expect(env.states()).toHaveLength(1);
    env.logic.pageGone();
    expect(env.logic.pageHasAsked()).toBe(false);
    env.logic.sendStateIfChanged();
    expect(env.states()).toHaveLength(1);
    // The new page asks: the same state as before goes out again, since this page has not had it.
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    expect(env.logic.pageHasAsked()).toBe(true);
    expect(env.states()).toHaveLength(2);
    expect(env.states()[1]).toEqual(env.states()[0]);
  });

  it('every live-play event is listened to', () => {
    const env = inWorld();
    for (const event of LIVE_PLAY_EVENTS) expect(env.handlers.has(event), event).toBe(true);
  });

  it('papers and solved are read through the region\'s maps', () => {
    const env = inWorld();
    env.snapshot = { inventory: { "The physician's note": 1, 'A maze key': 1 }, checkedLocations: ['Question 03', 'A maze chest'] };
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, request);
    expect(env.states()[0]).toMatchObject({ papers: ['doctor'], solved: ['q.who'] });
  });

  it('another story than any case of the world is refused by name', () => {
    const env = inWorld();
    env.fire(MYSTERY_EVENTS.REQUEST_STATE, { story: 'garden-room' });
    expect(env.refusals()).toEqual([MYSTERY_REFUSALS.OTHER_STORY]);
  });
});
