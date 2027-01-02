// Scenario tests for the playback bot. See ../README.md for the discipline.
//
// Calibration target: prove the in-app harness can drive the playback bot
// end-to-end against a real preset. If these pass, the same pattern extends
// to scenario tests for maze / text-adventure / jta substrate behaviour
// (with the bot as the deterministic driver).

import { registerTest } from '../testRegistry.js';
import { startAppBotTestSpeed } from '../botTestSpeed.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { restoringBotInstant } from '../botInstantRestore.js';
import { isAutoCollectedEvent } from '../../playbackBot/reachableTargets.js';
import { WALK_ORDERS } from '../../playbackBot/walkOrder.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { _testOnly_getWarehouse } from '../../procgenPlayer/index.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { arrangeShuffledSpiral, buildRulesJson } from '../../procgenPipeline/procgenPipelineEngine.js';
import { openWaysFor } from '../../procgenCore/openWays.js';
import { getPanelInstance as getMazePanel } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { getPanelOpener } from '../../../app/core/panelOpener.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { getJtaEmitZoneLocations, setJtaEmitZoneLocations } from '../../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js';

const APCALC_RULES = './presets/apcalc/AP_14089154938208861744/AP_14089154938208861744_rules.json';
// The smallest procgen_maze tier — picked specifically because (a) it uses
// the maze substrate so the bot has a controller to dispatch to and (b) it's
// small enough to drain to completion fast. It carries its sphere log
// EMBEDDED (`sphere_log`), not as a `_sphere_log.jsonl` beside it. (Until
// APWORLD SUBSTRATE CHANGE PM1 this pointed at procgen_maze_worldgen's
// Generate.py export of the same three payloads — deleted in ccfc5bad02.)
const PROCGEN_MAZE_RULES = './presets/procgen_maze/AP_1/AP_1_rules.json';
// Mazes in a row, all open from the start: region_1_2 – region_2_2 (where the player starts) – region_3_2 – region_3_3.
const MAZE_ROW_RULES = './presets/procgen_maze/AP_3/AP_3_rules.json';
// A plain (non-procgen) rules.json: no sidecars, no substrate, no controller — the bot plays it DIRECTLY.
const ADVENTURE_RULES = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
// A top-down A Link to the Past world in maze rooms, whose boss rules ask about "this location".
const TOPDOWN_ALTTP_RULES = './presets/procgen_topdown/AP_7/AP_7_rules.json';

/**
 * Smoke test: load apcalc, activate the playback bot panel, verify the bot
 * instance is reachable and the sphere data is non-empty. No playback is
 * driven — this is purely a calibration of the harness pattern.
 */
async function playbackBotSmokeTest(testController) {
  testController.log('Loading apcalc rules...');
  await testController.loadRulesFromFile(APCALC_RULES);
  testController.reportCondition('apcalc rules loaded', true);

  // The sphere log is a separate file from the rules; the convention is to
  // derive it by swapping the suffix. loadRulesFromFile doesn't load it
  // automatically — the Presets module does that when loading via the UI.
  const sphereLogPath = APCALC_RULES.replace('_rules.json', '_sphere_log.jsonl');
  const sphereState = getSphereStateSingleton();
  await sphereState.loadSphereLog(sphereLogPath);
  const sphereData = sphereState.getSphereData();
  testController.reportCondition(
    'sphere data is an array',
    Array.isArray(sphereData)
  );
  testController.reportCondition(
    'sphere data is non-empty',
    Array.isArray(sphereData) && sphereData.length > 0
  );

  // Activate the playback bot panel so its constructor runs setActivePanel().
  testController.eventBus.publish('ui:activatePanel', {
    panelId: 'playbackBotPanel',
  });

  // The panel may already be mounted (it's in the default layout) — poll
  // until getActivePanel() resolves, then read the bot off it.
  const panel = await testController.pollForValue(
    () => getActivePanel(),
    'playback bot panel instance',
    5000,
    100
  );
  testController.reportCondition('playback bot panel mounted', !!panel);

  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable via panel.getBot()', !!bot);
  testController.assertEqual('bot initial status', 'idle', bot?.getStatus?.());

  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-smoke',
  name: 'Playback Bot: smoke',
  description:
    'Loads apcalc, activates the playback bot panel, verifies the bot '
    + 'instance is reachable and sphere data is parsed. No playback driven.',
  testFunction: playbackBotSmokeTest,
  category: 'Playback Bot',
  enabled: false,
});

/**
 * End-to-end: drive the bot through a tiny procgen+maze preset at instant
 * speed and verify it reaches the "finished" status. Three sphere entries
 * across two regions, so this exercises the full chain:
 *   sphere queue → bot.instant() → maze controller → exit cross →
 *   procgenPlayer → maze:loadRegion → next leg.
 *
 * Each reportCondition is a semantic checkpoint — when a future regression
 * stalls the bot, the failing assertion narrows where to look (e.g. a
 * failed "procgenPlayer built a warehouse" points at the warehouse builder
 * or the rawJsonDataLoaded plumbing, not the visualizer).
 */
async function playbackBotInstantPlaybackTest(testController) {
  // Activate the bot panel BEFORE loading rules. procgenPlayer publishes
  // a synthetic user:regionMove on stateManager:rulesLoaded; the bot's
  // _currentRegion only updates if its onRegionMove handler exists when
  // that event fires (which means the panel — and its bot instance —
  // must already be mounted). If we activate after loading rules, the
  // bot never learns its starting region and gets stuck "waiting for
  // region" forever.
  testController.eventBus.publish('ui:activatePanel', {
    panelId: 'playbackBotPanel',
  });
  const panel = await testController.pollForValue(
    () => getActivePanel(),
    'playback bot panel instance',
    5000,
    100
  );
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();

  testController.log('Loading procgen_maze AP_1 rules + its embedded sphere log...');
  await testController.loadRulesFromFile(PROCGEN_MAZE_RULES);
  const sphereState = getSphereStateSingleton();
  // The embedded log goes in as JSONL text, the shape the Presets module's
  // embedded path hands loadSphereLog.
  const rulesDoc = await (await fetch(PROCGEN_MAZE_RULES)).json();
  await sphereState.loadSphereLog(
    `embedded:${PROCGEN_MAZE_RULES}`,
    (rulesDoc.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'),
  );
  testController.reportCondition(
    'sphere data non-empty',
    (sphereState.getSphereData()?.length ?? 0) > 0,
  );

  // procgenPlayer's warehouse is built from preset_sidecars during
  // handleRawJsonLoaded. If this fails: loadRulesFromFile isn't getting
  // rawJsonDataLoaded to procgenPlayer, the sidecars aren't where the
  // builder expects them, or the substrate registry didn't load.
  const warehouse = _testOnly_getWarehouse();
  testController.reportCondition(
    'procgenPlayer built a warehouse',
    !!warehouse && warehouse.size() > 0,
  );

  // procgenPlayer publishes its synthetic initial user:regionMove via the
  // dispatcher; the bot's dispatcher receiver records every inbound event.
  // These two probes narrow whether a future regression broke the publish,
  // the dispatcher chain, or the bot's onRegionMove handler.
  const sawRegionMove = (bot.getDispatcherLog?.() ?? [])
    .some((e) => e.eventName === 'user:regionMove');
  testController.reportCondition('bot dispatcher receiver saw user:regionMove', sawRegionMove);
  testController.reportCondition(
    'bot picked up starting region from procgenPlayer',
    !!bot.getCurrentRegion(),
  );

  // refresh() picks up the newly-loaded sphere data so the bot's status
  // line reflects the queue (helpful for diagnostic logs on failure).
  bot.refresh();

  await bot.instant();

  // Poll until the bot reaches a terminal state. "finished — N location(s)
  // visited" is the success signal (set in playbackBotUI.js around line 618).
  // 40s is generous — the bot drives instant() synchronously as far as it
  // can, then falls back to the 4Hz clock for cross-region legs (the bot's
  // pingWorker await yields out of the synchronous loop).
  const finished = await testController.pollForCondition(
    () => (bot.getStatus() || '').startsWith('finished'),
    'bot reaches finished status',
    40000,
    250,
  );
  testController.reportCondition('bot drained queue to completion', finished);
  if (!finished) {
    testController.log(`Bot final status: "${bot.getStatus()}"`);
    testController.log(`Bot transition log (tail): ${JSON.stringify(bot.getLog?.().slice(-12) ?? [])}`);
    testController.log(`Bot dispatcher log: ${JSON.stringify(
      (bot.getDispatcherLog?.() ?? []).map((e) => ({ ev: e.eventName, tgt: e.target, disp: e.disposition }))
    )}`);
  }

  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-instant-completion',
  name: 'Playback Bot: instant-mode completion',
  description:
    'Drives the bot at instant speed through procgen_maze AP_1 (the '
    + 'smallest tier) and asserts it reaches the "finished" status. '
    + 'Exercises the bot → substrate-controller dispatch chain.',
  testFunction: restoringBotInstant(playbackBotInstantPlaybackTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ DIRECT PLAY (loop-mode-bot S1): the Adventure preset, loop mode OFF, no Maze panel — no region has a substrate
 * or a controller, so the bot publishes its own user:locationCheck / user:regionMove, one per tick, and counts only
 * what LANDED (the snapshot's checks, gameState's region). Done = every sphere-log location checked.
 */
async function playbackBotDirectPlayAdventureTest(testController) {
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.reportCondition('loop mode is off', !loopModeOn());

  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  bot.reset();

  await testController.loadRulesFromFile(ADVENTURE_RULES);
  const sphereState = getSphereStateSingleton();
  await sphereState.loadSphereLog(ADVENTURE_RULES.replace('_rules.json', '_sphere_log.jsonl'));
  const sphereLocations = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
  testController.reportCondition('sphere log has locations', sphereLocations.length > 0);
  bot.refresh();

  await bot.instant();
  const finished = await testController.pollForCondition(
    () => (bot.getStatus() || '').startsWith('finished') || /^(error|blocked)/.test(bot.getStatus() || ''),
    'bot reaches a terminal status',
    60000,
    250,
  );
  testController.reportCondition(`bot finished (status: "${bot.getStatus()}")`,
    finished && (bot.getStatus() || '').startsWith('finished'));
  const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
  const missing = sphereLocations.filter((n) => !checked.has(n));
  testController.reportCondition(`every sphere-log location checked (missing: ${missing.slice(0, 5).join(', ') || 'none'})`,
    missing.length === 0);
  if (missing.length) {
    testController.log(`Bot transition log (tail): ${JSON.stringify(bot.getLog?.().slice(-12) ?? [])}`);
  }
  bot.stop();
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-direct-play-adventure',
  name: 'Playback Bot: direct play (Adventure, loop mode off)',
  description:
    'Loads the Adventure preset (no procgen, no substrate) with loop mode off and drives the bot at instant speed: '
    + 'it checks locations and moves through exits itself, and every sphere-log location ends checked.',
  testFunction: restoringBotInstant(playbackBotDirectPlayAdventureTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ ANY REACHABLE LOCATION outside Loop mode: Adventure, no sphere log read by the bot. First one at a time at a set
 * Speed (the checks must come singly), then Instant ticked mid-run, which checks the rest in batches.
 */
async function playbackBotDirectReachableTest(testController) {
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.reportCondition('loop mode is off', !loopModeOn());

  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  bot.reset();
  await testController.loadRulesFromFile(ADVENTURE_RULES);

  const sourceBefore = bot.getTargetSource();
  const itemData = testController.stateManager.getStaticData()?.items;
  const manual = [...(testController.stateManager.getStaticData()?.locations?.values?.() ?? [])]
    .filter((l) => !isAutoCollectedEvent(l, itemData)).map((l) => l.name);
  const snapshot = () => testController.stateManager.getLatestStateSnapshot();
  const checkedOf = () => manual.filter((n) => (snapshot()?.checkedLocations ?? []).includes(n));
  const openAtStart = manual.filter((n) => snapshot()?.locationReachability?.[n] === 'reachable').length;
  try {
    bot.setTargetSource('reachable');
    bot.setInstant(false);
    bot.setRate(4);
    await bot.play(4);
    await testController.pollForCondition(() => checkedOf().length >= 2, 'two locations checked', 15000, 25);
    const early = checkedOf().length;
    // A batch would take every location open at the start in one go.
    testController.reportCondition(`without Instant the checks come singly (${early} checked, ${openAtStart} were open at the start)`,
      early >= 2 && early < openAtStart);

    bot.setInstant(true);
    const finished = await testController.pollForCondition(() => bot.getStatus().startsWith('finished'),
      'the bot finishes', 30000, 100);
    testController.reportCondition(`bot finished (status: "${bot.getStatus()}")`, finished);
    const checked = new Set(checkedOf());
    const missing = manual.filter((n) => !checked.has(n));
    testController.reportCondition(`every location checked (${manual.length} in all; missing: ${missing.slice(0, 5).join(', ') || 'none'})`,
      manual.length > 0 && missing.length === 0);
  } finally {
    bot.stop();
    bot.setTargetSource(sourceBefore);
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-direct-reachable',
  name: 'Playback Bot: any reachable location (Adventure, loop mode off)',
  description:
    'Loads the Adventure preset with loop mode off and sets Check next to any reachable location: the bot checks one '
    + 'location at a time at its Speed, then all at once when Instant is ticked, and every location ends checked.',
  testFunction: restoringBotInstant(playbackBotDirectReachableTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ DISCOVERY SOURCE (slice bot-discovery-mode; ⚖ the user 2026-11-30T02:26:21Z): Adventure in direct play, loop
 * mode off, discovery mode ON with the walk-to-reveal settings (entering a region reveals its locations and exits),
 * set as SESSION overrides by the row itself and cleared after. The bot's target source is "discovery": it checks
 * what it has found, then takes exits it has not taken yet, until nothing reachable is left. Done = the bot's stop
 * status, every location of the world checked (Adventure seed 1: all 25 are reachable), every region found, and
 * zero sphere-log reads from the bot (the sphere state's getSphereData is wrapped and counts calls from the bot).
 */
async function playbackBotDiscoveryAdventureTest(testController) {
  const PREFIX = 'moduleSettings.discovery.';
  const WALK_TO_REVEAL = {
    enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: true, autoDiscoverExits: true,
  };
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.reportCondition('loop mode is off', !loopModeOn());

  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  const previousSource = bot.getTargetSource();

  const sphereState = getSphereStateSingleton();
  const ownGetSphereData = Object.prototype.hasOwnProperty.call(sphereState, 'getSphereData');
  const realGetSphereData = sphereState.getSphereData;
  let botSphereReads = 0;
  sphereState.getSphereData = function countedGetSphereData(...args) {
    if (/playbackBotUI/.test(new Error().stack ?? '') && bot.getTargetSource() === 'discovery') botSphereReads += 1;
    return realGetSphereData.apply(this, args);
  };
  try {
    for (const [key, value] of Object.entries(WALK_TO_REVEAL)) {
      await settingsManager.updateSetting(`${PREFIX}${key}`, value, { persist: false });
    }
    bot.setTargetSource('discovery');
    bot.reset();
    testController.reportCondition('target source is "discovery"', bot.getTargetSource() === 'discovery');

    await testController.loadRulesFromFile(ADVENTURE_RULES);
    await testController.pollForCondition(() => discoveryStateSingleton.isRegionDiscovered('Menu'),
      'the start region is discovered', 5000, 100);
    const staticData = testController.stateManager.getStaticData();
    const allLocations = [...staticData.regions.values()].flatMap((r) => (r.locations ?? []).map((l) => l.name));
    const allRegions = [...staticData.regions.keys()];
    testController.reportCondition(`Adventure loaded (${allRegions.length} regions, ${allLocations.length} locations)`,
      allLocations.length > 0);
    await testController.pollForCondition(() => /^Discovery: Play/.test(
      bot.getElement()?.querySelector?.('.playback-bot-status')?.textContent ?? ''), 'the idle line names the source', 5000, 100);
    const hintEl = bot.getElement()?.querySelector?.('.playback-bot-discovery-hint');
    testController.reportCondition('no settings hint (walk-to-reveal is on)', !!hintEl && !hintEl.textContent);

    await bot.instant();
    const done = await testController.pollForCondition(
      () => /^(finished|error|blocked|stopped|discovery mode is off)/.test(bot.getStatus() || ''),
      'bot reaches a terminal status', 60000, 250);
    const status = bot.getStatus() || '';
    testController.reportCondition(`bot stopped on its own (status: "${status}")`,
      done && /^finished — nothing reachable left in the discovered area:/.test(status));
    const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
    const missing = allLocations.filter((n) => !checked.has(n));
    testController.reportCondition(`every location checked (missing: ${missing.slice(0, 5).join(', ') || 'none'})`,
      missing.length === 0);
    const unfound = allRegions.filter((r) => !discoveryStateSingleton.isRegionDiscovered(r));
    testController.reportCondition(`every region found (unfound: ${unfound.join(', ') || 'none'})`, unfound.length === 0);
    const goals = bot.getDiscoveryGoals();
    testController.log(`Discovery goals (${goals.length}): ${goals.map((g) => (g.kind === 'location' ? g.location
      : g.kind === 'exit' ? `>${g.exit}` : 'stop')).join(' | ')}`);
    testController.reportCondition(`the goal list ends in the stop (${goals.length} goals)`,
      goals.length > 1 && goals[goals.length - 1].kind === 'stop');
    testController.reportCondition(`the bot read the sphere log 0 times (read ${botSphereReads})`, botSphereReads === 0);
    if (missing.length || unfound.length) {
      testController.log(`Bot transition log (tail): ${JSON.stringify(bot.getLog?.().slice(-12) ?? [])}`);
    }
  } finally {
    bot.stop();
    if (ownGetSphereData) sphereState.getSphereData = realGetSphereData;
    else delete sphereState.getSphereData;
    bot.setTargetSource(previousSource === 'discovery' ? 'sphere' : previousSource);
    for (const key of Object.keys(WALK_TO_REVEAL)) await settingsManager.clearOverride(`${PREFIX}${key}`);
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-discovery-adventure',
  name: 'Playback Bot: discovery source (Adventure, only what it has found)',
  description:
    'Adventure with discovery mode on (walk-to-reveal) and the bot\'s target source "discovery": it checks what it has '
    + 'found and takes exits it has not taken, never reading the sphere log, until nothing reachable is left; every '
    + 'location ends checked and every region found.',
  testFunction: restoringBotInstant(playbackBotDiscoveryAdventureTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ DISCOVERY SOURCE and a place whose rule asks about "this location" (⚖ the maintainer 2026-12-23, "A: repair the Bot
 * too"): a top-down A Link to the Past world, the player put into a boss's maze room with every item held and only the
 * room discovered. The bot stops there with nothing to do; once the boss's place is discovered too, it walks onto it
 * (its lock is open), the check is made, and only then it says nothing reachable is left.
 */
async function playbackBotDiscoveryBossTest(testController) {
  const PREFIX = 'moduleSettings.discovery.';
  const NO_REVEAL = {
    enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: false, autoDiscoverExits: false,
  };
  const FINISHED = /^finished — nothing reachable left in the discovered area:/;
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
  const bot = (await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100))?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  const previousSource = bot.getTargetSource();
  const checkedNow = () => testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? [];
  const playToTheEnd = async (label) => {
    await bot.instant();
    await testController.pollForCondition(() => !bot._isActive && FINISHED.test(bot.getStatus() || ''), label, 20000, 100);
    testController.reportCondition(`${label} (status: "${bot.getStatus()}")`, FINISHED.test(bot.getStatus() || ''));
  };
  try {
    for (const [key, value] of Object.entries(NO_REVEAL)) {
      await settingsManager.updateSetting(`${PREFIX}${key}`, value, { persist: false });
    }
    bot.setTargetSource('discovery');
    bot.reset();
    await testController.loadRulesFromFile(TOPDOWN_ALTTP_RULES);
    const staticData = testController.stateManager.getStaticData();
    const rooms = [...staticData.regions.entries()].map(([region, r]) => ({ region, locations: r.locations ?? [] }));
    const asksForPlace = (l) => /"type":"name","name":"location"/.test(JSON.stringify(l.access_rule ?? null));
    const target = rooms.flatMap((r) => r.locations.filter((l) => l.id && asksForPlace(l)).map((l) => ({ ...r, name: l.name })))
      .sort((a, b) => a.locations.length - b.locations.length)[0];
    testController.reportCondition(`the world has a boss whose rule asks for its place (${target?.name} in ${target?.region})`, !!target);
    if (!target) return testController.getOverallResult();

    const counts = new Map();
    for (const l of rooms.flatMap((r) => r.locations)) if (l.item?.name) counts.set(l.item.name, (counts.get(l.item.name) ?? 0) + 1);
    for (const [name, count] of counts) await testController.stateManager.addItemToInventory(name, count);
    await testController.stateManager.pingWorker('every item held', 10000);
    testController.assertEqual('logic calls the boss reachable', 'reachable',
      testController.stateManager.getLatestStateSnapshot()?.locationReachability?.[target.name] ?? null);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'tests');
    window.eventDispatcher?.publish('tests', 'user:regionMove', {
      sourceRegion: centralRegistry.getPublicFunction('gameState', 'getCurrentRegion')?.() ?? null, targetRegion: target.region, exitName: null,
    }, { initialTarget: 'bottom' });
    await testController.pollForCondition(() => getMazePanel()?.currentRegionId === target.region
      && bot._currentRegion === target.region, `the player and the bot stand in ${target.region}`, 10000, 100);
    testController.assertEqual(`the maze shows ${target.region}`, target.region, getMazePanel()?.currentRegionId ?? null);
    testController.reportCondition('the boss is not discovered yet', !discoveryStateSingleton.isLocationDiscovered(target.name));

    await playToTheEnd('undiscovered: the bot has nothing to do');
    testController.reportCondition('and leaves the boss unchecked', !checkedNow().includes(target.name));

    discoveryStateSingleton.discoverLocation(target.name);
    const goalsBefore = bot.getDiscoveryGoals().length;
    await playToTheEnd('discovered: the bot ends with nothing reachable left');
    testController.reportCondition(`the boss is checked (${target.name})`, checkedNow().includes(target.name));
    const cell = [...(getMazePanel()?.world?.itemLocationNames ?? [])].find(([, name]) => name === target.name)?.[0];
    const pos = getMazePanel()?._visualizer?.getState?.()?.player_pos;
    testController.assertEqual('the bot stands on the boss\'s tile', cell ?? 'none', pos ? `${pos.x},${pos.y}` : null);
    const goals = bot.getDiscoveryGoals();
    testController.log(`Discovery goals: ${JSON.stringify(goals)} (${goalsBefore} before the boss was discovered)`);
    testController.reportCondition('its goals end in the boss, then the stop',
      goals.length > 1 && goals[goals.length - 2].location === target.name && goals[goals.length - 1].kind === 'stop');
  } finally {
    bot.stop();
    bot.setTargetSource(previousSource === 'discovery' ? 'sphere' : previousSource);
    for (const key of Object.keys(NO_REVEAL)) await settingsManager.clearOverride(`${PREFIX}${key}`);
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-discovery-boss',
  name: 'Playback Bot: discovery source walks to a boss once it is found',
  description:
    'A top-down A Link to the Past world with every item held: the discovery source passes a boss\'s place by until it is '
    + 'discovered, then walks onto it, the check is made, and only then nothing reachable is left.',
  testFunction: restoringBotInstant(playbackBotDiscoveryBossTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ BOT PLAN (slice bot-plan-path; ⚖ the user 2026-11-30T02:26:21.441Z: "mark the planned path on the region graph … also
 * … outside of Loop mode"): Adventure in direct play, loop mode OFF, discovery mode on (walk-to-reveal, session
 * overrides), the bot's target source "discovery", the Region Graph on screen. The bot is STEPPED part-way: on every
 * `playbackBot:planUpdated`, the graph's magenta marks are exactly the plan's (its regions, its hops' edges, the goal
 * ◎, an unknown destination as `→ ???` on the region it leaves and nothing beyond). Stop → no mark left. The toggle
 * (`moduleSettings.regionGraph.showBotPlan`, a session override) off → a plan is held but nothing is drawn.
 */
const BOT_PLAN_CLASSES = ['bot-plan', 'bot-plan-goal', 'bot-plan-unknown'];
const botPlanCy = () => document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null;
/** The graph's bot-plan marks: node id / "a|b" edge key (sorted ends) → its bot-plan classes, sorted. */
function botPlanMarksOnGraph(cy) {
  const out = {};
  cy?.elements().forEach((e) => {
    const cls = [...e.classes()].filter((c) => BOT_PLAN_CLASSES.includes(c)).sort();
    if (!cls.length) return;
    // A location node (drawn only on hover / zoom) and its edge are left out: the row compares the region marks.
    if (e.isNode() ? e.id().startsWith('loc_') : (e.source().id().startsWith('loc_') || e.target().id().startsWith('loc_'))) return;
    out[e.isEdge() ? [e.source().id(), e.target().id()].sort().join('|') : e.id()] = cls.join(' ');
  });
  return out;
}
/** What a plan should mark (Adventure draws every region as its own node). Mirrors the ruling, not the code. */
function expectedBotPlanMarks(plan) {
  const out = {};
  const add = (id, c) => { const set = new Set((out[id] ?? '').split(' ').filter(Boolean)); set.add(c); out[id] = [...set].sort().join(' '); };
  if (!plan?.goal) return out;
  add(plan.currentRegion, 'bot-plan');
  for (const e of plan.path) {
    if (e.type !== 'regionMove') continue;
    add(e.sourceRegion, 'bot-plan');
    if (!e.destinationRegion) { add(e.sourceRegion, 'bot-plan-unknown'); if (e.goal) add(e.sourceRegion, 'bot-plan-goal'); continue; }
    add(e.destinationRegion, 'bot-plan');
    if (e.goal) add(e.destinationRegion, 'bot-plan-goal');
    const key = [e.sourceRegion, e.destinationRegion].sort().join('|');
    add(key, 'bot-plan');
    if (e.goal) add(key, 'bot-plan-goal');
  }
  if (plan.goal.kind === 'location') { add(plan.goal.region, 'bot-plan'); add(plan.goal.region, 'bot-plan-goal'); }
  return out;
}

async function playbackBotPlanPathAdventureTest(testController) {
  const DISCOVERY = 'moduleSettings.discovery.';
  const WALK_TO_REVEAL = {
    enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: true, autoDiscoverExits: true,
  };
  const SHOW = 'moduleSettings.regionGraph.showBotPlan';
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.reportCondition('loop mode is off', !loopModeOn());

  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  const previousSource = bot.getTargetSource();
  const events = [];
  let unsubscribe = null;
  try {
    for (const [key, value] of Object.entries(WALK_TO_REVEAL)) {
      await settingsManager.updateSetting(`${DISCOVERY}${key}`, value, { persist: false });
    }
    await settingsManager.updateSetting(SHOW, true, { persist: false });
    bot.setTargetSource('discovery');
    bot.reset();
    await testController.loadRulesFromFile(ADVENTURE_RULES);
    await testController.pollForCondition(() => discoveryStateSingleton.isRegionDiscovered('Menu'),
      'the start region is discovered', 5000, 100);

    // The Region Graph on screen, showing Adventure.
    testController.eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' });
    const regions = testController.stateManager.getStaticData()?.regions;
    const shown = await testController.pollForCondition(() => {
      const cy = botPlanCy();
      const r = cy?.container?.()?.getBoundingClientRect?.();
      return !!cy && !!r && r.width > 0 && regions?.size > 0 && [...regions.keys()].every((id) => cy.getElementById(id).length > 0);
    }, 'the Region Graph shows Adventure', 15000, 100);
    testController.reportCondition('the Region Graph is on screen with every Adventure region', shown);
    const cy = botPlanCy();
    testController.reportCondition('no plan marks before the bot plays', Object.keys(botPlanMarksOnGraph(cy)).length === 0);

    // Every plan the bot publishes, with the graph's marks AFTER the graph handled it (it subscribed first).
    const onPlan = (payload) => events.push({ plan: JSON.parse(JSON.stringify(payload)), marks: botPlanMarksOnGraph(botPlanCy()) });
    testController.eventBus.subscribe('playbackBot:planUpdated', onPlan, 'tests');
    unsubscribe = () => testController.eventBus.unsubscribe('playbackBot:planUpdated', onPlan, 'tests');

    // Step until the run has shown an unknown destination and a 2+-hop plan, and the bot is MID-ROUTE (it holds a
    // plan with a hop still to take). Adventure's start has ten checks before the first exit: a cap of 80 steps.
    const hasHops = (p) => !!p?.goal && p.path.some((m) => m.type === 'regionMove');
    const seen = () => events.some((e) => e.plan.path?.some((m) => m.destinationKnown === false))
      && events.some((e) => (e.plan.path ?? []).filter((m) => m.type === 'regionMove').length >= 2);
    for (let i = 0; i < 80 && !(seen() && hasHops(bot.getPlan())); i += 1) {
      const before = events.length;
      await bot.step();
      await testController.pollForCondition(() => events.length > before || /^(finished|error|blocked)/.test(bot.getStatus() || ''),
        `step ${i + 1} published a plan`, 5000, 25);
    }
    const withGoal = events.filter((e) => e.plan.goal);
    testController.reportCondition(`the bot published plans part-way (${events.length} events, ${withGoal.length} with a goal)`,
      withGoal.length >= 4);
    const unknown = withGoal.filter((e) => e.plan.path.some((m) => m.destinationKnown === false));
    const multi = withGoal.filter((e) => e.plan.path.filter((m) => m.type === 'regionMove').length >= 2);
    testController.reportCondition(`plans with an unknown destination (${unknown.length}) and with 2+ hops (${multi.length})`,
      unknown.length > 0 && multi.length > 0);
    const sorted = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))));
    const mismatches = events.filter((e) => sorted(e.marks) !== sorted(expectedBotPlanMarks(e.plan)));
    testController.reportCondition(`the graph's marks equal the plan at every event (mismatches: ${mismatches.length}${
      mismatches[0] ? `; first: plan ${JSON.stringify(mismatches[0].plan.path)} marks ${JSON.stringify(mismatches[0].marks)}` : ''})`,
    mismatches.length === 0);
    // ⛔ No peeking: an unknown destination's real region is never marked.
    const peeked = unknown.filter((e) => e.plan.path.some((m) => m.destinationKnown === false && (() => {
      const exit = (regions.get(m.sourceRegion)?.exits ?? []).find((x) => x.name === m.exitUsed);
      return exit && e.marks[exit.connected_region] && !e.plan.path.some((o) => o.destinationRegion === exit.connected_region || o.sourceRegion === exit.connected_region)
        && e.plan.currentRegion !== exit.connected_region;
    })()));
    testController.reportCondition(`no unknown destination is marked (${peeked.length} peeks)`, peeked.length === 0);
    const live = bot.getPlan();
    testController.reportCondition(`the bot holds a plan part-way (goal: ${JSON.stringify(live?.goal ?? null)})`, !!live?.goal);
    testController.reportCondition('the graph shows it now',
      sorted(botPlanMarksOnGraph(cy)) === sorted(expectedBotPlanMarks(live)) && Object.keys(botPlanMarksOnGraph(cy)).length > 0);
    testController.log(`Plan events: ${withGoal.map((e) => `${e.plan.goal.kind === 'exit' ? `>${e.plan.goal.exit}` : e.plan.goal.location}`
      + `[${e.plan.path.filter((m) => m.type === 'regionMove').length}]`).join(' | ')}`);

    // Stop: nothing left on the graph.
    bot.stop();
    testController.reportCondition('stop: the bot holds no plan', bot.getPlan() === null);
    testController.reportCondition('stop: no plan mark left on the graph', Object.keys(botPlanMarksOnGraph(cy)).length === 0);

    // The toggle off: the bot plans, the graph draws nothing; back on: drawn again.
    await settingsManager.updateSetting(SHOW, false, { persist: false });
    await bot.step();
    await testController.pollForCondition(() => !!bot.getPlan()?.goal, 'a plan while the toggle is off', 5000, 25);
    testController.reportCondition(`toggle off: a plan is held (${JSON.stringify(bot.getPlan()?.goal ?? null)}) and nothing is drawn`,
      !!bot.getPlan()?.goal && Object.keys(botPlanMarksOnGraph(cy)).length === 0);
    await settingsManager.updateSetting(SHOW, true, { persist: false });
    const back = await testController.pollForCondition(() => Object.keys(botPlanMarksOnGraph(cy)).length > 0,
      'toggle on: the plan is drawn again', 5000, 25);
    testController.reportCondition('toggle on: the held plan is drawn again', back
      && sorted(botPlanMarksOnGraph(cy)) === sorted(expectedBotPlanMarks(bot.getPlan())));
  } finally {
    unsubscribe?.();
    bot.stop();
    bot.setTargetSource(previousSource === 'discovery' ? 'sphere' : previousSource);
    await settingsManager.clearOverride(SHOW);
    for (const key of Object.keys(WALK_TO_REVEAL)) await settingsManager.clearOverride(`${DISCOVERY}${key}`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-plan-path-adventure',
  name: 'Playback Bot: the planned path on the Region Graph (Adventure, discovery source)',
  description:
    'Adventure in direct play with discovery mode on and the bot\'s target source "discovery", the Region Graph on '
    + 'screen: stepped part-way, the graph marks exactly the bot\'s plan at every plan event (an unknown destination '
    + 'as → ??? and nothing beyond), nothing after stop, and nothing with the toggle off.',
  testFunction: playbackBotPlanPathAdventureTest,
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ CONTENT SETS GEN-2 — THE "RANDOMLY PLACED TILES" DEMO, PLAYED TO THE END. The committed `tile_kinds_demo` preset
 * (top-down over Adventure, every region a maze room, the `furniture` pack's rugs and pillars and (GEN-5) the `ledges`
 * pack's one-way ledges placed in the `scattered` rooms of a scattered 2 : classic 1 mix), loop mode off: the bot
 * drives the maze controller through every room at instant speed, around the pillars and the shut sides of the ledges,
 * until every location of the preset's embedded sphere log is checked, and (⛓ CROSS-1) steps onto at least one ledge on
 * the way, since the generator places them on the rooms' routes. The Maze Room panel, watched through the run,
 * must load every one of the world's recorded "what exists" packs into its art stack (the placed kinds draw from their
 * packs, not their bases).
 */
const TILE_KINDS_DEMO_RULES = './presets/tile_kinds_demo/AP_1/AP_1_rules.json';

async function playbackBotTileKindsDemoTest(testController) {
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.reportCondition('loop mode is off', !loopModeOn());
  // The bot panel BEFORE the rules (it must hear procgenPlayer's synthetic initial user:regionMove).
  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  bot.reset();

  await testController.loadRulesFromFile(TILE_KINDS_DEMO_RULES);
  const rulesDoc = await (await fetch(TILE_KINDS_DEMO_RULES)).json();
  const sidecars = rulesDoc.preset_sidecars?.['1'] ?? {};
  const furnished = Object.entries(sidecars).filter(([, s]) => (s.playable_payload?.tileKinds ?? []).length > 0);
  const kinds = furnished.flatMap(([, s]) => s.playable_payload.tileKinds);
  const passCount = (pass) => kinds.filter((k) => (k.pass ?? 'walkable') === pass).length;
  testController.reportCondition(
    `the preset places every pass (${furnished.length} furnished rooms; ${passCount('blocked')} blocked, `
      + `${passCount('walkable')} walkable, ${passCount('one-way')} one-way)`,
    ['blocked', 'walkable', 'one-way'].every((pass) => passCount(pass) > 0));
  const existsPacks = rulesDoc.procgen_metadata?.['1']?.exists ?? [];
  testController.reportCondition(`the preset records its exists packs (${JSON.stringify(existsPacks)})`, existsPacks.length > 0);
  const sphereState = getSphereStateSingleton();
  await sphereState.loadSphereLog(`embedded:${TILE_KINDS_DEMO_RULES}`,
    (rulesDoc.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'));
  const sphereLocations = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
  testController.reportCondition(`sphere log has locations (${sphereLocations.length})`, sphereLocations.length > 0);
  const warehouse = _testOnly_getWarehouse();
  testController.reportCondition('procgenPlayer built a warehouse', !!warehouse && warehouse.size() > 0);

  // Watch the Maze Room panel: its art stack is the world's (the maze pack, then the recorded exists packs).
  testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
  const maze = await testController.pollForValue(() => getMazePanel(), 'maze panel instance', 5000, 100);
  const artReady = await testController.pollForCondition(() => {
    const st = maze?.getTileArtStatus?.();
    return st?.status === 'ready' && existsPacks.every((id) => st.stack.includes(id));
  }, 'maze panel art stack ready with the exists packs', 10000, 100);
  testController.reportCondition(
    `the maze panel's art stack takes the recorded exists packs (${JSON.stringify(maze?.getTileArtStatus?.() ?? null)})`, artReady);
  bot.refresh();

  // ⛓ CROSS-1 — THE BOT STEPS ONTO LEDGES. The visualizer publishes `playback:snapshotUpdated` once per step, before
  // the panel mirrors that step's position; so at each publish the panel's `state.player_pos` is where the bot stood
  // BEFORE the step. A one-way cell (one with a `gate: null` entry) seen there is one the bot entered: a leg never
  // starts or ends on one (its ends are the entrance, exits and items), and entering is the only way onto it.
  // ⚠ It UNDER-counts by design: a ledge entered on the step just before an exit is never seen, because that exit's
  // crossing swaps the panel's world before the next publish. Measured at CROSS-1: 5 seen of the 7 the bot makes (the
  // Vault's (15,5) and FarSide's (4,1) sit one step before their exits). Enough for "at least one".
  // A stand is counted once: two publishes that see the same cell (a wait on it) are one entry.
  let ledgeEntries = 0;
  let lastSeen = null;
  const onSnapshot = () => {
    const pos = maze?.state?.player_pos;
    const gates = maze?.world?.entryGates;
    const key = pos ? `${pos.x},${pos.y}` : null;
    if (key === lastSeen) return;
    lastSeen = key;
    if (!pos || !gates?.size) return;
    if (['N', 'E', 'S', 'W'].some((d) => gates.has(`${key},${d}`) && gates.get(`${key},${d}`) === null)) ledgeEntries++;
  };
  testController.eventBus.subscribe('playback:snapshotUpdated', onSnapshot, 'tests');
  const restoreSpeed = await startAppBotTestSpeed();
  try {
    await bot.instant();
    const finished = await testController.pollForCondition(
      () => (bot.getStatus() || '').startsWith('finished') || /^(error|blocked)/.test(bot.getStatus() || ''),
      // MEASURED 2026-11-22 on the box: 25 legs (9 checks + 16 routing hops) in 71–72 s, ~2.9 s a leg, with the maze
      // panel focused or not (its visualizer's instant() is instant: the time is per leg, not per step). 2.5× that.
      'bot reaches a terminal status', 180000, 250);
    testController.reportCondition(`bot finished (status: "${bot.getStatus()}")`,
      finished && (bot.getStatus() || '').startsWith('finished'));
    // ⚖ the maintainer 2026-12-02 "Ledges on the bot's routes": measured at CROSS-1, 7 entries on 4 of the 24 legs (5 seen here).
    testController.reportCondition(`the bot stepped onto a one-way ledge (${ledgeEntries} entries)`, ledgeEntries >= 1);
    const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
    const missing = sphereLocations.filter((n) => !checked.has(n));
    testController.reportCondition(
      `every sphere-log location checked (missing: ${missing.slice(0, 5).join(', ') || 'none'})`, missing.length === 0);
    if (missing.length || !finished) testController.log(`Bot transition log: ${JSON.stringify(bot.getLog?.() ?? [])}`);
  } finally {
    testController.eventBus.unsubscribe('playback:snapshotUpdated', onSnapshot, 'tests');
    bot.stop();
    await restoreSpeed();
    testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-tile-kinds-demo',
  name: 'Playback Bot: the "Randomly placed tiles" demo preset (tile_kinds_demo) to the end',
  description:
    'Loads the committed tile_kinds_demo preset (top-down over Adventure, rugs and pillars from the furniture pack and '
    + 'one-way ledges from the ledges pack in the scattered rooms), loop mode off, and drives the bot at instant speed '
    + 'through the maze rooms until every sphere-log location is checked, stepping onto at least one ledge on the way; '
    + 'the Maze Room panel loads the world\'s exists packs into its art stack.',
  testFunction: restoringBotInstant(playbackBotTileKindsDemoTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ WALK ORDER (bot-route-chooser) — the bot's walk orders on a plain world where the order matters: Adventure's
 * seed 84719271504320872445 (no substrate, loop mode off, direct play), played to the end three times — the listed
 * order, then `reachable-cheapest`, then `sphere-cheapest`. Each must finish with every sphere-log location checked;
 * `reachable-cheapest` must walk FEWER region transitions than the listed order and `sphere-cheapest` no more
 * (offline, `measure-bot-route-orders.mjs --preset=adventure`: 7 → 5 and 7). ⚠ Not Coding Adventure, where the
 * cheapest orders gain most: its graph is bidirectional and direct play cannot cross a synthesized reverse exit
 * ("ServerPath has no exit "ToServerPath" in the static data", in the listed order too). The row sets its own walk
 * order and puts the viewer's back.
 *
 * bot-route-chooser-2a adds the opt-in modifiers: `sphere-cheapest+sweep+grab` must walk FEWER transitions than
 * `sphere-cheapest` (offline 5 < 7: the row the sphere's pick passes is grabbed), and the two `+pocket-item` orders no
 * more than the listed order (offline 5 and 5; Adventure has no `return_to_menu`, so no row is priced as a pocket —
 * the pocket query itself is validated on Seedling, `probe-seedling-walk-order.mjs`).
 *
 * bot-route-chooser-2b adds `reachable-cheapest+lookahead`: no more transitions than the listed order (offline 5,
 * the same as plain `reachable-cheapest` on this seed), and the lookahead's hypothetical step must actually run
 * (`getChoiceTimings().hypotheticals` > 0) — on Adventure it is the only proof the second step was priced.
 */
const WALK_ORDER_RULES = './presets/adventure/AP_84719271504320872445/AP_84719271504320872445_rules.json';

async function playbackBotWalkOrderTest(testController) {
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  const orderBefore = bot.getWalkOrder();
  const sourceBefore = bot.getTargetSource();
  bot.setTargetSource('sphere');
  const runs = {};
  try {
    for (const order of ['sphere-in-order', 'reachable-cheapest', 'sphere-cheapest', 'sphere-cheapest+sweep+grab',
      'reachable-cheapest+pocket-item', 'reachable-cheapest+pocket-item+grab', 'reachable-cheapest+lookahead']) {
      bot.reset();
      bot.setWalkOrder(order);
      await testController.loadRulesFromFile(WALK_ORDER_RULES);
      const sphereState = getSphereStateSingleton();
      await sphereState.loadSphereLog(WALK_ORDER_RULES.replace('_rules.json', '_sphere_log.jsonl'));
      const sphereLocations = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
      bot.refresh();
      await bot.instant();
      const finished = await testController.pollForCondition(
        () => (bot.getStatus() || '').startsWith('finished') || /^(error|blocked)/.test(bot.getStatus() || ''),
        `${order}: bot reaches a terminal status`, 120000, 250);
      const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
      const missing = sphereLocations.filter((n) => !checked.has(n));
      runs[order] = { ...bot.getRouteStats(), hypotheticals: bot.getChoiceTimings().hypotheticals };
      testController.reportCondition(`${order}: finished with every sphere-log location checked (status "${bot.getStatus()}", `
        + `missing: ${missing.slice(0, 5).join(', ') || 'none'}; ${JSON.stringify(runs[order])})`,
        finished && (bot.getStatus() || '').startsWith('finished') && missing.length === 0 && sphereLocations.length > 0);
      bot.stop();
    }
    const listed = runs['sphere-in-order']?.transitions ?? -Infinity;
    testController.reportCondition('reachable-cheapest walks fewer region transitions than the listed order '
      + `(${runs['reachable-cheapest']?.transitions} < ${listed})`, (runs['reachable-cheapest']?.transitions ?? Infinity) < listed);
    testController.reportCondition('sphere-cheapest walks no more region transitions than the listed order '
      + `(${runs['sphere-cheapest']?.transitions} ≤ ${listed})`, (runs['sphere-cheapest']?.transitions ?? Infinity) <= listed);
    const sphere = runs['sphere-cheapest']?.transitions ?? -Infinity;
    testController.reportCondition('sphere-cheapest+sweep+grab walks fewer region transitions than sphere-cheapest '
      + `(${runs['sphere-cheapest+sweep+grab']?.transitions} < ${sphere})`,
      (runs['sphere-cheapest+sweep+grab']?.transitions ?? Infinity) < sphere);
    for (const order of ['reachable-cheapest+pocket-item', 'reachable-cheapest+pocket-item+grab', 'reachable-cheapest+lookahead']) {
      testController.reportCondition(`${order} walks no more region transitions than the listed order `
        + `(${runs[order]?.transitions} ≤ ${listed})`, (runs[order]?.transitions ?? Infinity) <= listed);
    }
    testController.reportCondition('reachable-cheapest+lookahead priced its second step over hypothetical states '
      + `(${runs['reachable-cheapest+lookahead']?.hypotheticals} > 0)`, (runs['reachable-cheapest+lookahead']?.hypotheticals ?? 0) > 0);
  } finally {
    bot.stop();
    bot.setWalkOrder(orderBefore);
    bot.setTargetSource(sourceBefore);
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-walk-order',
  name: 'Playback Bot: walk orders (Adventure, direct play)',
  description:
    'Plays an Adventure seed to the end once per walk order — listed, cheapest reachable, cheapest in the sphere, and '
    + 'the opt-in grab / pocket-item / lookahead modifiers — and asserts each finishes with every location checked, cheapest '
    + 'reachable and the grab in fewer region transitions.',
  testFunction: restoringBotInstant(playbackBotWalkOrderTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ AVOID THE MENU (walk-order-no-menu1) — the order that plans the whole game ahead, in the page: a maze world with rooms, to the end
 * without a Restart. What only the page has is in it: its own rules document, its two-way setting and the worker's snapshots. With any
 * of them read wrongly every plan is dropped (the bot stands still) or made again at each place.
 */
async function playbackBotAvoidMenuTest(testController) {
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  const orderBefore = bot.getWalkOrder();
  const sourceBefore = bot.getTargetSource();
  try {
    bot.reset();
    bot.setTargetSource('sphere');
    bot.setWalkOrder(WALK_ORDERS.avoidMenu);
    await testController.loadRulesFromFile(PROCGEN_MAZE_RULES);
    const sphereState = getSphereStateSingleton();
    const rulesDoc = await (await fetch(PROCGEN_MAZE_RULES)).json();
    await sphereState.loadSphereLog(`embedded:${PROCGEN_MAZE_RULES}`, (rulesDoc.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'));
    const places = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
    bot.refresh();
    await bot.instant();
    const ended = await testController.pollForCondition(() => /^(finished|error|blocked)/.test(bot.getStatus() || ''),
      'the bot reaches a terminal status', 40000, 250);
    const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
    const missing = places.filter((n) => !checked.has(n));
    const { plans, spared } = bot.getPlanTimings();
    const { restarts } = bot.getRouteStats();
    testController.reportCondition(`finished with every place of the sphere log checked (status "${bot.getStatus()}", missing: ${missing.join(', ') || 'none'})`,
      ended && (bot.getStatus() || '').startsWith('finished') && places.length > 1 && missing.length === 0);
    testController.reportCondition(`no Restart (${restarts})`, restarts === 0);
    testController.reportCondition(`planned, and not anew at each place (${plans} plans, ${places.length} places; left out: ${spared.join(', ') || 'none'})`,
      plans >= 1 && plans < places.length && spared.length === 0);
    if (!ended) testController.log(`Bot log (tail): ${JSON.stringify(bot.getLog().slice(-12))}`);
  } finally {
    bot.stop();
    bot.setWalkOrder(orderBefore);
    bot.setTargetSource(sourceBefore);
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-avoid-menu',
  name: 'Playback Bot: the order planned ahead (maze)',
  description: 'Plays a small maze world to the end in the walk order that plans the whole game ahead, and asserts that every location is checked, without a Restart, by a plan that holds.',
  testFunction: restoringBotInstant(playbackBotAvoidMenuTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ THE GAME'S PANEL (bot-opens-panel1) — a world of text adventure and maze rooms, both panels closed: the bot opens each at the
 * first room of its kind and plays to the end, with Instant (the text adventure's page is up later than the walk sent to it).
 * The panel in front of each new one stays in front. A player who closed a panel keeps it closed, so the row forgets its own closing.
 * Then the world once more at walking pace, the text adventure closed in the middle of a walk: the bot says that it waits, opens
 * nothing, and goes on to the end once the panel is open again.
 */
const MIXED_ROOMS_RULES = './presets/procgen_topdown/AP_11/AP_11_rules.json';
async function playbackBotOpensPanelsTest(testController) {
  const types = ['textAdventureSubstrateWrapperPanel', 'mazeRoomPanel'];
  const loopModeOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off', 5000, 100);
  }
  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  const opener = getPanelOpener();
  const openBefore = types.filter((type) => opener.hasPanel(type));
  const orderBefore = bot.getWalkOrder();
  const sourceBefore = bot.getTargetSource();
  try {
    bot.reset();
    bot.setTargetSource('sphere');
    bot.setWalkOrder(WALK_ORDERS.inOrder);
    for (const type of types) await opener.closePanel(type);
    const sphereState = getSphereStateSingleton();
    const loadWorld = async () => {
      await testController.loadRulesFromFile(MIXED_ROOMS_RULES);
      const rulesDoc = await (await fetch(MIXED_ROOMS_RULES)).json();
      await sphereState.loadSphereLog(`embedded:${MIXED_ROOMS_RULES}`, (rulesDoc.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'));
      bot.refresh();
    };
    await loadWorld();
    const places = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
    bot._panelFirst._closed.clear();
    testController.assertEqual('no panel of a game is open before Play', '', types.filter((type) => opener.hasPanel(type)).join());
    // A maze a row before this one has shown plays on without its panel, and the bot opens none then.
    const opens = types.filter((_, i) => { const c = substrateRegistry.get(['text_adventure', 'maze'][i])?.getPlaybackController?.(); return !c || c.needsPanel?.(); });
    await bot.instant();
    const ended = await testController.pollForCondition(() => /^(finished|error|blocked)/.test(bot.getStatus() || ''),
      'the bot reaches a terminal status', 40000, 100);
    const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
    const missing = places.filter((n) => !checked.has(n));
    testController.reportCondition(`every location checked (${places.length - missing.length} of ${places.length}; ${bot.getStatus()})`,
      ended && (bot.getStatus() || '').startsWith('finished') && places.length > 1 && missing.length === 0);
    testController.assertEqual('the bot opened the panels its games need', opens.join(), types.filter((type) => opener.hasPanel(type)).join());
    // A panel alone in its column has nothing in front of it.
    const alone = (type) => (window.goldenLayoutInstance?.getAllContentItems?.() ?? []).find((i) => i.isComponent && i.componentType === type)?.parent?.contentItems?.length === 1;
    testController.assertEqual('none came to the front', '', opens.filter((type) => !opener.isPanelBehind(type) && !alone(type)).join());
    if (!ended) testController.log(`Bot log (tail): ${JSON.stringify(bot.getLog().slice(-12))}`);

    bot.stop();
    await loadWorld();
    bot.setInstant(false);
    const [text] = types;
    const walksInText = () => bot._gamePanelType(bot._currentRegion) === text && /walking to|routing via/.test(bot.getStatus() || '');
    void bot.play();
    testController.reportCondition('the bot walks in a text adventure room',
      await testController.pollForCondition(walksInText, 'a walk in a text adventure room', 20000, 20));
    testController.log(`Closing in ${bot._currentRegion}: ${bot.getStatus()}`);
    await opener.closePanel(text);
    const waits = () => (bot.getStatus() || '').startsWith('waiting: open the "');
    testController.reportCondition('panel closed: the bot says that it waits', await testController.pollForCondition(waits, 'the waiting words', 2000, 20));
    await new Promise((resolve) => setTimeout(resolve, 1500));
    testController.reportCondition('it goes on waiting, and the panel stays closed', waits() && !opener.hasPanel(text));
    await opener.ensurePanel(text, { focus: false });
    testController.reportCondition('panel open: the words are gone', await testController.pollForCondition(() => !waits(), 'no waiting words', 5000, 20));
    testController.reportCondition('the bot plays on to the end',
      await testController.pollForCondition(() => /^(finished|error|blocked)/.test(bot.getStatus() || ''), 'the bot reaches a terminal status', 40000, 100)
        && (bot.getStatus() || '').startsWith('finished'));
  } finally {
    bot.stop();
    bot.setWalkOrder(orderBefore);
    bot.setTargetSource(sourceBefore);
    for (const type of types) {
      if (openBefore.includes(type)) await opener.ensurePanel(type, { focus: false });
      else await opener.closePanel(type);
    }
    bot._panelFirst._closed.clear();
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-opens-panels',
  name: 'Playback Bot: opens the panels of the rooms\' games itself',
  description: 'Plays a world of text adventure and maze rooms to the end with both panels closed at Play, and asserts that the bot opens those its games need, that none comes to the front, and that every location is checked. Then closes the text adventure during a walk: the bot waits, says so, and plays on once the panel is open.',
  testFunction: restoringBotInstant(playbackBotOpensPanelsTest),
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ LOOP MODE (loop-mode-bot S3) — ⚖ the first target: the Adventure preset in Loop mode, no procgen features. The
 * row presses the Loops panel's Generate Costs (which enters Loop mode), sets the Loops queue to Instant (⚖ tests
 * may), and presses the bot's Play: the bot plays loop after loop by writing the Loops queue itself — explore loops
 * until its target is found, then a check loop — until every sphere-log location is checked.
 */
async function playbackBotLoopModeAdventureTest(testController) {
  return playbackBotLoopModeAdventure(testController, { source: 'sphere' });
}

/**
 * ⛓ ANY REACHABLE LOCATION IN LOOP MODE (timer-future step 1) — the same run with the bot's `reachable` source: each loop
 * goes for the nearest location reachable then, so it ends with EVERY location checked, not only the sphere log's.
 */
async function playbackBotLoopModeReachableTest(testController) {
  return playbackBotLoopModeAdventure(testController, { source: 'reachable' });
}

async function playbackBotLoopModeAdventure(testController, { source }) {
  const api = (mod, fn) => centralRegistry.getPublicFunction(mod, fn);
  const loopModeOn = () => api('loops', 'isLoopModeActive')?.() === true;
  if (loopModeOn()) {
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off before loading', 5000, 100);
  }

  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  bot.reset();

  await testController.loadRulesFromFile(ADVENTURE_RULES);
  const sphereState = getSphereStateSingleton();
  await sphereState.loadSphereLog(ADVENTURE_RULES.replace('_rules.json', '_sphere_log.jsonl'));
  const sphereLocations = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
  testController.reportCondition('sphere log has locations', sphereLocations.length > 0);
  bot.refresh();

  // Generate Costs, the Loops panel's own button (it enters Loop mode when it is done).
  testController.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' });
  const generate = await testController.pollForValue(
    () => document.querySelector('#loop-ui-generate-costs-inline'), 'Generate Costs button', 10000, 100);
  generate?.click();
  const loopState = api('loops', 'getLoopState')?.();
  const ready = await testController.pollForCondition(
    () => loopModeOn() && loopState?.costDataManager?.isLoaded?.() === true,
    'costs generated and loop mode on', 60000, 200);
  testController.reportCondition('Generate Costs entered loop mode with costs', ready);
  if (!ready) return testController.getOverallResult();

  const instantBefore = !!loopState.instantMode;
  const sourceBefore = bot.getTargetSource();
  loopState.setInstantMode(true);
  try {
    bot.setTargetSource(source);
    testController.assertEqual('the bot\'s source', source, bot.getTargetSource());
    testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
    await bot.play();
    const finished = await testController.pollForCondition(
      () => (bot.getStatus() || '').startsWith('finished'),
      'bot finishes in loop mode', 240000, 500);
    const runner = bot.getLoopRunner?.();
    testController.reportCondition(
      `bot finished in loop mode (status: "${bot.getStatus()}", loops: ${runner?.getLoopCount?.() ?? '?'})`, finished);
    const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
    const wanted = source === 'sphere' ? sphereLocations
      : [...(testController.stateManager.getStaticData()?.locations?.keys?.() ?? [])];
    const missing = wanted.filter((n) => !checked.has(n));
    testController.reportCondition(
      `every ${source === 'sphere' ? 'sphere-log ' : ''}location checked (missing: ${missing.slice(0, 5).join(', ') || 'none'})`, missing.length === 0);
    testController.reportCondition('the bot played more than one loop', (runner?.getLoopCount?.() ?? 0) > 1);
    // The loops the bot planned, for the record (each line is one loop's plan).
    testController.log(`Bot loop log: ${JSON.stringify((bot.getLog?.() ?? []).map((e) => e.text ?? e).slice(-40))}`);
    const gameState = api('gameState', 'getState')?.();
    // Mana spent through the queue earns region XP (1 per mana): the loops were played, not bypassed.
    const xpEarned = [...(gameState?.regionXP?.values?.() ?? [])].some((x) => (x?.xp ?? 0) > 0 || (x?.level ?? 0) > 0);
    testController.reportCondition('the queue spent mana (region XP earned)', xpEarned);
  } finally {
    bot.stop();
    bot.setTargetSource(sourceBefore);
    loopState.setInstantMode(instantBefore);
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-loop-mode-adventure',
  name: 'Playback Bot: Loop mode (Adventure, Generate Costs, Instant)',
  description:
    'Loads Adventure, presses Generate Costs (enters Loop mode), sets the Loops queue to Instant and presses the '
    + 'bot\'s Play: the bot writes the Loops queue one loop at a time until every sphere-log location is checked.',
  testFunction: playbackBotLoopModeAdventureTest,
  category: 'Playback Bot',
  enabled: false,
});

registerTest({
  id: 'playback-bot-loop-mode-reachable',
  name: 'Playback Bot: Loop mode, any reachable location (Adventure, Instant)',
  description:
    'Loads Adventure, presses Generate Costs (enters Loop mode), sets the Loops queue to Instant, chooses "Any reachable '
    + 'location" and presses the bot\'s Play: each loop goes for the nearest reachable location until all are checked.',
  testFunction: playbackBotLoopModeReachableTest,
  category: 'Playback Bot',
  enabled: false,
});

/** A made-up world: Start → Cave is locked by a Key that lies in Cave, so the only way there is Start → Hill → Lake → Cave. */
function lockedShortWayWorld() {
  const has = (item_name) => ({ rule: 'Has', args: { item_name } });
  const exit = (name, connected_region, access_rule = null) => ({ name, connected_region, access_rule });
  const chest = (name, id, item, access_rule = null) => ({ name, id, item: { name: item, player: 1 }, access_rule });
  const rules = {
    schema_version: 3, seed_name: 'locked-short-way', game_name: 'Locked short way', player_names: { 1: 'Player1' },
    world: { 1: { game: 'Locked short way' } }, game_info: { 1: {} }, start_regions: { 1: ['Start'] }, starting_items: { 1: [] },
    items: { 1: Object.fromEntries(['Key', 'Lamp'].map((name, i) => [name, { name, id: 100 + i, advancement: true }])) },
    regions: { 1: {
      Start: { name: 'Start', exits: [exit('short', 'Cave', has('Key')), exit('up', 'Hill')], locations: [] },
      Hill: { name: 'Hill', exits: [exit('down', 'Lake')], locations: [] },
      Lake: { name: 'Lake', exits: [exit('in', 'Cave')], locations: [] },
      Cave: { name: 'Cave', exits: [], locations: [chest('Cave Chest', 1, 'Key'), chest('Cave Shelf', 2, 'Lamp', has('Key'))] },
    } },
  };
  const sphere = (sphere_index, location, item) => ({ type: 'state_update', sphere_index, player_data: { 1: {
    sphere_locations: [location], new_accessible_regions: [], new_inventory_details: { base_items: { [item]: 1 } } } } });
  return { rules, sphereLog: [sphere(0.1, 'Cave Chest', 'Key'), sphere(0.2, 'Cave Shelf', 'Lamp')] };
}

/**
 * ⛓ GENERATE COSTS PLANS ALONG OPEN WAYS (⚖ the maintainer 2026-12-24) — the Loops panel's own button in a world whose
 * short way is still locked: the first trip has to go the long way, so its regions are priced to fit the mana the player
 * starts with. Planned through the lock, Hill and Lake keep the default price and the trip costs twice that mana.
 */
async function generateCostsOpenWaysTest(testController) {
  const api = (mod, fn) => centralRegistry.getPublicFunction(mod, fn);
  const loopModeOn = () => api('loops', 'isLoopModeActive')?.() === true;
  const loopModeOff = () => testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
  if (loopModeOn()) {
    loopModeOff();
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off before loading', 5000, 100);
  }
  const { rules, sphereLog } = lockedShortWayWorld();
  const loaded = testController.waitForEvent('stateManager:rulesLoaded', 8000);
  testController.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'generateCostsOpenWays' });
  await loaded;
  await testController.stateManager.pingWorker('after-rules-load', 3000);
  await getSphereStateSingleton().loadSphereLog('embedded:generateCostsOpenWays', sphereLog.map((e) => JSON.stringify(e)).join('\n'));

  testController.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' });
  const generate = await testController.pollForValue(
    () => document.querySelector('#loop-ui-generate-costs-inline'), 'Generate Costs button', 10000, 100);
  generate?.click();
  const costs = api('loops', 'getLoopState')?.()?.costDataManager;
  try {
    const ready = await testController.pollForCondition(
      () => loopModeOn() && costs?.isLoaded?.() === true, 'costs generated and loop mode on', 30000, 100);
    testController.reportCondition('Generate Costs entered loop mode with costs', ready);
    if (!ready) return testController.getOverallResult();
    // A move is charged by the region it leaves, and the start is free; then the check itself.
    const parts = [['Hill', costs.getRegionCost('Hill')], ['Lake', costs.getRegionCost('Lake')], ['Cave Chest', costs.getLocationCost('Cave Chest')]];
    const total = parts.reduce((sum, [, cost]) => sum + cost, 0);
    const mana = api('gameState', 'getState')?.()?.getMaxMana?.() ?? 0;
    testController.reportCondition(`the open way and its check fit the starting mana (${parts.map((p) => p.join(' ')).join(', ')}: ${total} of ${mana})`,
      mana > 0 && total > 0 && total <= mana);
  } finally {
    loopModeOff();
    await testController.pollForCondition(() => !loopModeOn(), 'loop mode off again', 5000, 100);
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'generate-costs-open-ways',
  name: 'Loops: Generate Costs plans along open ways',
  description:
    'Loads a made-up world whose short way is locked by an item at its far end, presses Generate Costs, and asserts that '
    + 'the long way, the only open one, is priced to fit the starting mana.',
  testFunction: generateCostsOpenWaysTest,
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ SUBSTRATE REGIONS IN LOOP MODE (loop-mode-bot S4) — ⚖ first target: a procgen MAZE world in Loop mode. The row
 * generates a small all-open maze-only world with loop mode ON (loop_costs + manaEnabled → maze delegation), loads
 * its embedded sphere log, sets the Loops queue to Instant and presses the bot's Play. The runner sets each maze
 * block to Bot, so Loops' own maze delegation plays the queue's entries; done = every sphere-log location checked.
 */
async function playbackBotLoopModeMazeTest(testController) {
  return playbackBotLoopModeWorld(testController, {
    quotas: { maze: 4 }, start: 'maze', seed: 7, solvers: ['delegation'], watchPanel: 'mazeRoomPanel',
    itemPool: { victory: 1, key_red: 1, key_green: 1 },
  });
}

/**
 * ⛓ loop-mode-bot S5 — a MIXED world in Loop mode: maze (Bot / delegation), text adventure (Bot / walkTo since ta-loop-bot) and
 * bounce (Bot / walkTo). Same contract as the maze row: every sphere-log location checked by the queue.
 */
async function playbackBotLoopModeMixedTest(testController) {
  return playbackBotLoopModeWorld(testController, {
    quotas: { maze: 2, text_adventure: 2, bounce: 1 }, start: 'maze', seed: 11, solvers: null, watchPanel: null,
    itemPool: { victory: 1, key_red: 1, key_green: 1, key_blue: 1 },
  });
}

/**
 * ⛓ ta-loop-bot (⚖ user 2026-10-18: "walkTo solver") — a TEXT-ADVENTURE-only world in Loop mode, played to Victory
 * by Bot blocks: the runner gives every block Bot (the walkTo solver wins over the coarse shape), and Loops hands
 * each queued move, check and explore to the text adventure's `perform`. Every region must resolve the walkTo solver,
 * and the per-action Bot times are logged (the chart's L7 measurement).
 */
async function playbackBotLoopModeTextAdventureTest(testController) {
  return playbackBotLoopModeWorld(testController, {
    quotas: { text_adventure: 4 }, start: 'text_adventure', seed: 13, solvers: ['walkTo'],
    watchPanel: 'textAdventureSubstrateWrapperPanel', itemPool: { victory: 1, key_red: 1, key_green: 1 },
    expectVictory: true, timeBotActions: true, performEvent: 'textAdventureSubstrateWrapper:control',
  });
}

/**
 * ⛓ loop-mode-bot S6 — JtA zones in Loop mode. JtA's queue takes moves only, so a target there is a PASS (⚖ the
 * zone's own automation takes the check on the way). The row turns JtA zone locations ON for its world and back.
 */
async function playbackBotLoopModeJtaTest(testController) {
  const before = getJtaEmitZoneLocations();
  setJtaEmitZoneLocations(true);
  try {
    return await playbackBotLoopModeWorld(testController, {
      quotas: { jta: 2, maze: 1 }, start: 'maze', seed: 5, solvers: null, watchPanel: null,
      itemPool: { victory: 1, key_red: 1 },
    });
  } finally {
    setJtaEmitZoneLocations(before);
  }
}

/**
 * ⛓ jta-loop-mode — a JtA-only world whose loops START in a JtA zone (the tutorial's shape): three zones, so a hidden
 * task a Boss unlocks (zone 2's Save the Village) is among the targets. Each loop's walk starts in the region already loaded (no loadRegion
 * resumes the clock), a loop that ends with its queue resets the run, and a task unlocked mid-game joins the zone's
 * automation priorities — without any one of them the bot never finishes (jta-loop-mode A–C, 2026-10-12).
 */
async function playbackBotLoopModeJtaStartTest(testController) {
  const before = getJtaEmitZoneLocations();
  setJtaEmitZoneLocations(true);
  try {
    return await playbackBotLoopModeWorld(testController, {
      quotas: { jta: 3 }, start: 'jta', seed: 3, solvers: null, watchPanel: null,
      itemPool: { victory: 1 }, budgetMs: 180000,
    });
  } finally {
    setJtaEmitZoneLocations(before);
  }
}

/** `goalItem`: the goal's item as the rules name it. */
export async function playbackBotLoopModeWorld(testController, {
  quotas, start, seed, solvers, watchPanel, itemPool, budgetMs = 120000, expectVictory = false, timeBotActions = false,
  performEvent = null, goalItem = 'victory',
}) {
  const api = (mod, fn) => centralRegistry.getPublicFunction(mod, fn);
  const loopModeOn = () => api('loops', 'isLoopModeActive')?.() === true;
  testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
  const panel = await testController.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
  const bot = panel?.getBot?.();
  testController.reportCondition('bot reachable', !!bot);
  if (!bot) return testController.getOverallResult();
  bot.reset();

  const { grid, startCell, stats } = arrangeShuffledSpiral({
    regionSize: { width: 7, height: 7 },
    itemPool,
    obstaclePool: {},
    seed,
    regionParams: {},
    growthParams: { substrateQuotas: quotas, maxItemsPerRegion: 2, startSubstrate: start },
  });
  const rulesJson = buildRulesJson(grid, {
    startCell, seed, enableLoopMode: true, openWaysFor, regionXpEffect: 'cost', completionConditionItem: goalItem,
    procgenMetadata: { driver: 'playback-bot-loop-mode-maze', stop_reason: stats.stopReason },
  });
  const loaded = testController.waitForEvent('stateManager:rulesLoaded', 8000);
  testController.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: 'playbackBotLoopModeMaze' });
  await loaded;
  await testController.stateManager.pingWorker('after-rules-load', 3000);
  const sphereState = getSphereStateSingleton();
  await sphereState.loadSphereLog('embedded:playbackBotLoopModeMaze',
    (rulesJson.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'));
  const sphereLocations = (sphereState.getSphereData() ?? []).flatMap((e) => e?.locations ?? []);
  testController.reportCondition(`sphere log has locations (${sphereLocations.length})`, sphereLocations.length > 0);
  const on = await testController.pollForCondition(loopModeOn, 'loop mode on (auto-enabled by loop_costs)', 8000, 100);
  testController.reportCondition('loop mode on (auto-enabled by loop_costs)', on);
  const loopState = api('loops', 'getLoopState')?.();
  const regions = Object.keys(rulesJson.preset_sidecars?.['1'] ?? {});
  const how = regions.map((r) => `${r}:${rulesJson.preset_sidecars['1'][r].substrate}/${loopState?.getRegionCaptureShape?.(r)}/${loopState?.regionSolver?.(r)}`);
  testController.log(`regions: ${how.join(', ')}`);
  if (solvers) {
    testController.reportCondition(`every region has a ${solvers.join('/')} Bot solver (${how.join(', ')})`,
      regions.length > 0 && regions.every((r) => solvers.includes(loopState?.regionSolver?.(r))));
  }
  if (!on || !loopState) return testController.getOverallResult();
  bot.refresh();

  const instantBefore = !!loopState.instantMode;
  loopState.setInstantMode(true);
  // The global flag above completes the timer-run entries; the Bot walks take their block's own Instant flag.
  const restoreSpeed = await startAppBotTestSpeed();
  try {
    if (watchPanel) testController.eventBus.publish('ui:activatePanel', { panelId: watchPanel });
    testController.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
    const trace = [];
    const onRC = (d) => trace.push(`RC ${d?.oldRegion}->${d?.newRegion}${d?.fromReset ? ' reset' : ''}${d?.exitName ? ` via ${d.exitName}` : ''}`);
    // Per-action wall time of the Bot's actions: from the frame the Bot dispatched it to its completion.
    const botTimes = [];
    let lastAt = null;
    const onAC = (d) => {
      trace.push(`AC ${d?.action?.type}${d?.action?.actionName ? `:${d.action.actionName}` : ''} ${d?.action?.sourceRegion}${d?.action?.destinationRegion ? `->${d.action.destinationRegion}` : ''}`);
      const now = performance.now();
      const a = d?.action;
      if (timeBotActions && lastAt !== null && loopState.getBlockMode?.(a?.sourceRegion, a?.instanceNumber) === 'bot') {
        botTimes.push(now - lastAt);
      }
      lastAt = now;
    };
    testController.eventBus.subscribe('gameState:regionChanged', onRC, 'tests');
    testController.eventBus.subscribe('loopState:actionCompleted', onAC, 'tests');
    // The controller methods the substrate was sent (a `perform` substrate's proof that the Bot drove it).
    const sent = {};
    const onControl = (d) => { sent[d?.method] = (sent[d?.method] ?? 0) + 1; };
    if (performEvent) testController.eventBus.subscribe(performEvent, onControl, 'tests');
    trace.push(`start=${api('loops', 'getLoopStartRegion')?.()} here=${api('gameState', 'getCurrentRegion')?.()}`);
    await bot.play();
    const finished = await testController.pollForCondition(
      () => (bot.getStatus() || '').startsWith('finished'), 'bot finishes the world in loop mode', budgetMs, 500);
    testController.eventBus.unsubscribe('gameState:regionChanged', onRC, 'tests');
    testController.eventBus.unsubscribe('loopState:actionCompleted', onAC, 'tests');
    if (performEvent) {
      testController.eventBus.unsubscribe(performEvent, onControl, 'tests');
      testController.reportCondition(`the Bot drove the substrate by perform (sent: ${JSON.stringify(sent)})`,
        (sent.perform ?? 0) > 0 && !sent.walkTo);
    }
    if (!finished) testController.log(`TRACE ${JSON.stringify(trace.slice(0, 60))}`);
    if (!finished) {
      const maze = getMazePanel();
      const cur = loopState.currentAction;
      testController.log(`DIAG maze panel: ${maze ? 'mounted' : 'none'} region=${maze?.currentRegionId ?? '-'} `
        + `loopsDriven=${JSON.stringify(maze?._loopsDrivenAction ?? null)}; loops: processing=${loopState.isProcessing} `
        + `paused=${loopState.isPaused} index=${loopState.currentActionIndex} current=${JSON.stringify(cur ? { type: cur.type, actionName: cur.actionName, region: cur.sourceRegion } : null)} `
        + `delegated=${!!loopState._delegatedAction} bot=${!!loopState._botExecutedAction} manual=${!!loopState._manualActionEntered} `
        + `mana=${api('gameState', 'getCurrentMana')?.()} here=${api('gameState', 'getCurrentRegion')?.()} `
        + `mode=${loopState.getBlockMode?.(cur?.sourceRegion, cur?.instanceNumber)}`);
    }
    if (!finished) {
      try {
        const { getJtaIframe } = await import('../../jtaSubstrateWrapper/test-helpers.js');
        const w = getJtaIframe()?.contentWindow;
        const fs = w?.getFullState?.();
        const qc = w?.getQueueConfigs?.();
        testController.log(`DIAG jta: paused=${w?.isGameLoopPaused?.()} auto=${w?.getAutomationMode?.()} instant=${w?.isInstantMode?.()} `
          + `energy=${fs?.currentEnergy}/${fs?.maxEnergy} latch=${fs?.isInEnergyReset} resets=${fs?.energyResetCount} zone=${fs?.currentZone} `
          + `active=${fs?.activeTaskId} perks=${JSON.stringify(fs?.perks)} tasks=${JSON.stringify(fs?.tasks)} `
          + `prios=${JSON.stringify(qc)?.slice(0, 1500)}`);
      } catch (e) { testController.log(`DIAG jta failed: ${e}`); }
    }
    const runner = bot.getLoopRunner?.();
    testController.reportCondition(
      `bot finished (status: "${bot.getStatus()}", loops: ${runner?.getLoopCount?.() ?? '?'})`, finished);
    const checked = new Set(testController.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []);
    const missing = sphereLocations.filter((n) => !checked.has(n));
    testController.reportCondition(
      `every sphere-log location checked (missing: ${missing.slice(0, 5).join(', ') || 'none'})`, missing.length === 0);
    testController.log(`Bot loop log: ${JSON.stringify((bot.getLog?.() ?? []).map((e) => e.text ?? e).slice(-40))}`);
    if (timeBotActions) {
      const sorted = [...botTimes].sort((x, y) => x - y);
      const at = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))].toFixed(1) : '-');
      testController.log(`BOT ACTION TIMES (ms, n=${sorted.length}): median ${at(0.5)} p90 ${at(0.9)} max ${at(1)}`);
    }
    if (expectVictory) {
      const inv = testController.stateManager.getLatestStateSnapshot()?.inventory ?? {};
      const won = Object.entries(inv).some(([name, n]) => /victory/i.test(name) && Number(n) > 0);
      testController.reportCondition(`Victory collected (inventory: ${JSON.stringify(inv)})`, won);
    }
    if (missing.length) {
      const disc = (await import('../../discovery/singleton.js')).default;
      testController.log(`DIAG discovery: locations ${JSON.stringify([...(disc.getDiscoveredLocations?.() ?? [])])} `
        + `exits ${JSON.stringify([...(disc.getDiscoveredExits?.() ?? [])].map((e) => (Array.isArray(e) ? [e[0], [...e[1]]] : e)))}`);
    }
  } finally {
    bot.stop();
    await restoreSpeed();
    try {
      const { getJtaIframe } = await import('../../jtaSubstrateWrapper/test-helpers.js');
      // The restore's instant(false) reaches the game by postMessage, so this read is a round trip in the TEST, not a
      // race a player meets: read once the game has had the message. An immediate read races the delivery (measured
      // on the bundled boot: still instant right after the restore); the unbundled boot hid it behind the network
      // fetch of test-helpers.js above.
      const notInstant = () => getJtaIframe()?.contentWindow?.isInstantMode?.() !== true;
      testController.log(`JtA instant mode right after the restore: ${!notInstant()}`);
      testController.reportCondition('the JtA game is not left in instant mode',
        await testController.pollForCondition(notInstant, 'the JtA game leaves instant mode', 3000, 50));
    } catch (e) { testController.log(`instant check failed: ${e}`); }
    loopState.setInstantMode(instantBefore);
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'playback-bot-loop-mode-maze',
  name: 'Playback Bot: Loop mode on a procgen maze world (Bot blocks)',
  description:
    'Generates a small maze-only world with loop mode on, sets the Loops queue to Instant and presses the bot\'s '
    + 'Play: the runner sets each maze block to Bot and Loops\' maze delegation plays the queue until every '
    + 'sphere-log location is checked.',
  testFunction: playbackBotLoopModeMazeTest,
  category: 'Playback Bot',
  enabled: false,
});

registerTest({
  id: 'playback-bot-loop-mode-mixed',
  name: 'Playback Bot: Loop mode on a mixed procgen world (maze, text adventure, bounce)',
  description:
    'Generates a small loop-mode world of maze, text adventure and bounce regions and presses the bot\'s Play: '
    + 'the runner gives each block the mode that lets the queue play it, until every sphere-log location is checked.',
  testFunction: playbackBotLoopModeMixedTest,
  category: 'Playback Bot',
  enabled: false,
});

registerTest({
  id: 'playback-bot-loop-mode-text-adventure',
  name: 'Playback Bot: Loop mode on a text adventure world (Bot blocks, to Victory)',
  description:
    'Generates a small text-adventure-only world with loop mode on and presses the bot\'s Play: every block runs '
    + 'as Bot, so the text adventure performs each queued move, check and explore, until Victory is collected.',
  testFunction: playbackBotLoopModeTextAdventureTest,
  category: 'Playback Bot',
  enabled: false,
});

registerTest({
  id: 'playback-bot-loop-mode-jta',
  name: 'Playback Bot: Loop mode with JtA zones (pass-through loops)',
  description:
    'Generates a small loop-mode world with JtA zones (locations on) and a maze region and presses the bot\'s Play: '
    + 'a target in a JtA zone is a pass-through loop whose Bot walk lets the zone\'s automation take the check.',
  testFunction: playbackBotLoopModeJtaTest,
  category: 'Playback Bot',
  enabled: false,
});

registerTest({
  id: 'playback-bot-loop-mode-jta-start',
  name: 'Playback Bot: Loop mode in a JtA-only world that starts in a JtA zone',
  description:
    'Generates a three-zone JtA world whose loops start in a JtA zone and presses the bot\'s Play: each loop is a '
    + 'pass-through whose Bot walk plays the zone, until every sphere-log location is checked.',
  testFunction: playbackBotLoopModeJtaStartTest,
  category: 'Playback Bot',
  enabled: false,
});

/**
 * ⛓ MANUAL WALK-TO (⚖ the maintainer 2026-12-26, 77c8ce18) — the panel's own buttons, in a world of mazes: Go sends the bot two rooms on;
 * its Stop can be pressed on the way and ends the walk for good, and Play takes over from it.
 */
async function playbackBotManualWalkEndsTest(tc) {
  const gs = getGameStateSingleton(), ctx = buildContext({ eventBus: tc.eventBus });
  const here = () => gs.getCurrentRegion(), maze = () => getMazePanel(), walks = () => maze()?._visualizer?.isRunning() === true;
  const until = async (what, cond, ms = 15000) => {
    const ok = await tc.pollForCondition(cond, what, ms, 20);
    tc.reportCondition(what, !!ok);
    return !!ok;
  };
  const loopModeOff = () => {
    if (gs.isLoopModeActive) tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    return until('Loop mode off', () => !gs.isLoopModeActive);
  };
  const rooms = [];
  const onRegion = (d) => { if (d?.newRegion && d.resync !== true) rooms.push(d.newRegion); };
  tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
  let bot = null, was = null;
  try {
    await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
    if (!await loopModeOff()) return tc.getOverallResult();
    // Loops ends its rules cycle late: until its last step it can still change Loop mode, and that ends a walk.
    let settled = false;
    const onReset = (d) => { if (d?.paused === true) settled = true; };
    const rules = await (await fetch(MAZE_ROW_RULES, { cache: 'no-store' })).json();
    tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
    try {
      const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
      tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: MAZE_ROW_RULES }, 'tests');
      await loaded;
      if (!await until('Loops is through with the new rules', () => settled)) return tc.getOverallResult();
    } finally {
      tc.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
    }
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    await getSphereStateSingleton().loadSphereLog('embedded:manualWalkEnds', rules.sphere_log.map((e) => JSON.stringify(e)).join('\n'));
    if (!await loopModeOff()) return tc.getOverallResult();
    await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
    for (const panelId of ['mazeRoomPanel', 'playbackBotPanel']) tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
    bot = await tc.pollForValue(() => getActivePanel()?.getBot?.() ?? null, 'the Playback Bot', 10000, 50);
    if (!bot) { tc.reportCondition('the Playback Bot is there', false); return tc.getOverallResult(); }
    was = { source: bot.getTargetSource(), order: bot.getWalkOrder(), instant: bot.isInstant(), rate: bot._rate };
    bot.stop();
    bot.setInstant(false);
    bot.setTargetSource('sphere');
    bot.setWalkOrder(WALK_ORDERS.inOrder);
    const start = 'region_2_2', next = 'region_3_2', far = 'region_3_3', other = 'region_1_2';
    if (!await until(`the maze is up in ${start}, and the bot knows`,
      () => here() === start && maze()?.currentRegionId === start && !!maze().state && bot.getCurrentRegion() === start)) return tc.getOverallResult();

    const el = (cls) => bot.getElement().querySelector(`.${cls}`);
    const button = (name) => el(`playback-control-bar-button-${name}`);
    const press = (b, what) => { tc.reportCondition(`${what} can be pressed`, !!b && !b.disabled); b?.click(); };
    const go = async () => {
      bot.setRate(2);
      const select = el('playback-bot-manual-walkto-region');
      select.value = far;
      el('playback-bot-manual-walkto-x').value = '1';
      el('playback-bot-manual-walkto-y').value = '4';
      tc.assertEqual('the list has the far room', far, select.value);
      press(el('playback-bot-manual-walkto-go'), 'Go');
      return until(`the bot walks towards ${far}, still in ${start}`, () => walks() && here() === start);
    };
    const byHand = async (to) => {
      loopStateSingleton.dispatcher.publish('user:regionMove', { sourceRegion: here(), targetRegion: to, exitName: null, fromReset: true, updatePath: false }, { initialTarget: 'bottom' });
      await until(`the player is taken to ${to}`, () => here() === to && maze().currentRegionId === to && bot.getCurrentRegion() === to);
      // the bot plans after one answer of the state manager: two later ones come after that
      for (const n of [1, 2]) await tc.stateManager.pingWorker(`moved-${n}`, 5000);
    };

    tc.reportCondition('Stop is grey while the bot is idle', button('stop').disabled);
    if (!await go()) return tc.getOverallResult();
    press(button('stop'), 'Stop, during the walk,');
    tc.reportCondition('the walk in the room has ended, and Stop is grey again', !walks() && button('stop').disabled && here() === start);
    const said = bot.getLog().length;
    await byHand(next);
    tc.assertEqual('in the next room the bot sets off to nowhere', '; false', `${bot.getLog().slice(said).join(' | ')}; ${walks()}`);
    await byHand(start);

    if (!await go()) return tc.getOverallResult();
    rooms.length = 0;
    press(button('play'), 'Play, during the walk,');
    bot.setRate(20);
    const goal = bot._queue.find((q) => q.regionName === other).locationName;
    const isChecked = () => tc.stateManager.getLatestStateSnapshot().checkedLocations.includes(goal);
    await until(`the bot goes for its own location, ${goal}`, isChecked);
    bot.stop();
    tc.assertEqual('straight there, not by way of the spot', other, rooms.slice(0, rooms.indexOf(other) + 1).join(' > '));
    tc.reportCondition(`and it did not turn round (${rooms.join(' > ')})`, !rooms.includes(next) && !rooms.includes(far));
  } catch (error) {
    tc.reportCondition(`error-free: ${error.message}`, false);
  } finally {
    bot?.stop();
    if (was) { bot.setTargetSource(was.source); bot.setWalkOrder(was.order); bot.setInstant(was.instant); bot.setRate(was.rate); }
    tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
    await ctx.restoreSettings();
    ctx.dispose();
  }
  return tc.getOverallResult();
}

registerTest({
  id: 'playback-bot-manual-walk-ends',
  name: 'Playback Bot: Stop and Play end a Manual walk-to',
  description:
    'A world of mazes, Loop mode off. Go sends the bot two rooms on; Stop can be pressed on the way and halts it, and a room change '
    + 'by hand does not set it off again. On a second walk Play takes over: the bot goes straight for its own location.',
  testFunction: playbackBotManualWalkEndsTest,
  category: 'Playback Bot',
  enabled: false,
});
