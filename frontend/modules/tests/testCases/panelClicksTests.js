// PANEL-CLICKS-1 (⚖ the maintainer 488d067e): the Locations and Exits panels have their own "On click" setting. These rows
// click the real cards and judge by what LANDED (the state manager's checks, the player's region) and by what the panel's
// own strip says. Each sets its world, its settings and the bot, and puts them back.

import { registerTest } from '../testRegistry.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { evaluateRule } from '../../shared/ruleEngine.js';
import { createSnapshotInterface } from '../../shared/snapshotInterface.js';

const ADVENTURE = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const MAZE = './presets/procgen_topdown/AP_2/AP_2_rules.json';
const WAIT = 15000;
const PANELS = {
  locations: { id: 'locationsPanel', key: 'moduleSettings.locations.clickActions',
    card: 'location', bot: { enabled: true, location: { 'path.check': 'bot' } }, now: { enabled: true, location: { 'path.check': 'now' } } },
  exits: { id: 'exitsPanel', key: 'moduleSettings.exits.clickActions',
    card: 'exit', bot: { enabled: true, exit: { 'path.takeExit': 'bot' } }, now: { enabled: true, exit: { 'path.takeExit': 'now' } } },
};
const quiet = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The world loaded, Loop and discovery mode off, both panels and the bot's open, the bot idle. `body(t)` does the rest. */
async function withPanels(tc, { rules, panels = [] }, body) {
  const ctx = buildContext({ eventBus: tc.eventBus });
  const open = (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
  const loopOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  let bot = null;
  try {
    if (loopOn()) {
      tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
      await tc.pollForCondition(() => !loopOn(), 'loop mode off', 5000, 50);
    }
    await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
    await tc.loadRulesFromFile(rules);
    for (const id of [...panels, PANELS.locations.id, PANELS.exits.id, 'playbackBotPanel']) open(id);
    bot = (await tc.pollForValue(() => getActivePanel(), 'the Playback Bot panel', WAIT, 50))?.getBot?.();
    tc.reportCondition('the bot is there', !!bot);
    if (!bot) return;
    bot.reset();

    const snapshot = () => tc.stateManager.getLatestStateSnapshot();
    const staticData = () => tc.stateManager.getStaticData();
    const checked = (name) => (snapshot()?.checkedLocations ?? []).includes(name);
    const here = () => getGameStateSingleton().getCurrentRegion();
    const strip = (panel, part) => document.querySelector(`[data-panel-id="${panel}"] .click-actions-strip-${part}`);
    const line = (panel) => strip(panel, 'summary')?.textContent ?? '';
    const botLine = (panel) => { const el = strip(panel, 'bot'); return el && el.style.display !== 'none' ? el.textContent : ''; };
    const cards = (kind) => [...document.querySelectorAll(`.${kind}-card[data-${kind}]`)]
      .map((el) => ({ el, data: JSON.parse(decodeURIComponent(el.dataset[kind])) }));
    const click = async (panel, name) => {
      const { card } = PANELS[panel];
      open(PANELS[panel].id);
      const found = await tc.pollForValue(() => cards(card).find((c) => c.data.name === name), `the card of "${name}"`, WAIT, 50);
      found?.el.click();
      if (!found) tc.reportCondition(`the ${panel} panel shows "${name}"`, false);
    };
    const set = async (panel, which, says) => {
      await ctx.setSetting(PANELS[panel].key, PANELS[panel][which]);
      const ok = await tc.pollForCondition(() => line(panel) === says, `the ${panel} strip to say "${says}"`, 5000, 25);
      tc.reportCondition(`the ${panel} strip says "${line(panel)}"`, ok);
    };
    const exits = () => [...(staticData().regions.get(here())?.exits ?? [])].map((exit) => {
      let passes = !exit.access_rule;
      try { passes = passes || evaluateRule(exit.access_rule, createSnapshotInterface(snapshot(), staticData())) === true; } catch { passes = false; }
      return { name: exit.name, to: exit.connected_region, open: passes };
    });
    const locations = (reachable) => [...staticData().locations.values()]
      .map((l) => ({ name: l.name, region: l.region ?? l.parent_region_name ?? l.parent_region }))
      .filter((l) => !checked(l.name) && (snapshot().locationReachability?.[l.name] === 'reachable') === reachable);
    await tc.pollForCondition(() => here() && exits().length > 0 && cards('location').length > 0 && cards('exit').length > 0,
      'the world and both lists', WAIT, 50);
    /** "Check it now" on what is in reach and holds progression, until an exit of this region opens. */
    const openAnExit = async () => {
      const names = [];
      for (let i = 0; i < 12 && !exits().some((e) => e.open); i += 1) {
        const items = new Set([...staticData().locations.values()].filter((l) => l.item?.advancement).map((l) => l.name));
        const next = locations(true).sort((a, b) => items.has(b.name) - items.has(a.name))[0];
        if (!next) break;
        await click('locations', next.name);
        await tc.pollForCondition(() => checked(next.name), `the check of "${next.name}"`, WAIT, 50);
        names.push(next.name);
      }
      return names;
    };
    const landed = (what, ok) => tc.pollForCondition(ok, what, WAIT * 2, 50);
    await body({ ctx, bot, checked, here, line, botLine, click, set, exits, locations, openAnExit, landed, snapshot, staticData });
  } catch (error) {
    tc.reportCondition(`error-free: ${error.message}`, false);
  } finally {
    bot?.reset?.();
    await ctx.restoreSettings();
    ctx.dispose();
  }
}

/** A plain world, without rooms: the bot goes where the click says, over regions and exits, also after a finished run. */
async function panelClicksAdventure(tc) {
  await withPanels(tc, { rules: ADVENTURE }, async (t) => {
    const start = t.here();
    await t.set('locations', 'now', 'On click: check');
    await t.set('exits', 'now', 'On click: go through');
    const now = await t.openAnExit();
    tc.reportCondition(`"Check it now": [${now.join(' | ')}] checked, the player and the bot stay (${t.here()})`,
      now.length > 0 && now.every((n) => t.checked(n)) && t.here() === start && !t.bot.getStatusText());

    await t.set('locations', 'bot', 'On click: send the bot');
    await t.set('exits', 'bot', 'On click: send the bot');

    // An idle click on an open exit.
    const way = t.exits().find((e) => e.open && e.to !== start);
    await t.click('exits', way.name);
    await t.landed(`the bot to go through "${way.name}"`, () => t.here() === way.to);
    tc.reportCondition(`a click on the open exit "${way.name}" sent the bot to ${way.to} (now: ${t.here()})`, t.here() === way.to);

    // An idle click on a location of another region; two clicks in a row.
    const [a] = t.locations(true).filter((l) => l.region !== t.here());
    await t.click('locations', a.name);
    await t.landed(`the bot to check "${a.name}"`, () => t.checked(a.name));
    tc.reportCondition(`a click on "${a.name}" (${a.region}) sent the bot there: checked ${t.checked(a.name)}, now in ${t.here()}`,
      t.checked(a.name) && t.here() === a.region);
    // The newer one in the region we came from: it has the locked exits.
    const rest = t.locations(true).filter((l) => l.name !== a.name).sort((x, y) => (x.region === start) - (y.region === start));
    const [c, d] = [rest[0], rest.at(-1)];
    await t.click('locations', c.name);
    await t.click('locations', d.name);
    await t.landed(`the bot to check "${d.name}"`, () => t.checked(d.name));
    await quiet(1500);
    tc.reportCondition(`two clicks in a row: the newer one counts ("${d.name}" ${t.checked(d.name)}, "${c.name}" ${t.checked(c.name)})`,
      t.checked(d.name) && !t.checked(c.name));

    // Refusals, in the panel's own second line.
    const shut = t.exits().find((e) => !e.open) ?? null;
    tc.log(`exits here: ${JSON.stringify(t.exits())}`);
    const far = t.locations(false)[0];
    const before = t.snapshot().checkedLocations.length;
    const at = t.here();
    for (const [panel, target] of [['exits', shut], ['locations', far]]) {
      if (!target) continue;
      await t.click(panel, target.name);
      const said = await tc.pollForCondition(() => /^Bot: (error: |Out of logic: |the exit ".*" is locked$)/.test(t.botLine(panel)), `the ${panel} panel to say why not`, WAIT, 50);
      tc.reportCondition(`"${target.name}" is refused, the panel says why ("${t.botLine(panel)}")`, said);
    }
    await quiet(1000);
    tc.reportCondition('… and nothing was checked, nobody moved', t.snapshot().checkedLocations.length === before && t.here() === at);

    // Loop mode: not sent, nothing checked, no mana spent.
    const loopMode = (action) => {
      tc.eventBus.publish('loops:setLoopMode', { action, activatePanel: false }, 'tests');
      return tc.pollForCondition(() => (centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true) === (action === 'enable'), `loop mode ${action}d`, WAIT, 50);
    };
    const mana = () => centralRegistry.getPublicFunction('gameState', 'getCurrentMana')?.();
    const inLoopMode = await loopMode('enable');
    tc.reportCondition('Loop mode is on', inLoopMode);
    const checks = t.snapshot().checkedLocations.length;
    const had = mana();
    const LOOP_WORDS = 'Bot: a click does not send the bot in Loop mode';
    for (const [panel, kind] of [['locations', 'location'], ['exits', 'exit']]) {
      document.querySelector(`.${kind}-card[data-${kind}]`)?.click();
      const said = await tc.pollForCondition(() => t.botLine(panel) === LOOP_WORDS, `the ${panel} panel to refuse in Loop mode`, WAIT, 50);
      tc.reportCondition(`in Loop mode a click in the ${panel} panel is refused ("${t.botLine(panel)}")`, said);
    }
    await quiet(1000);
    tc.reportCondition(`… nothing was checked, no mana spent (${had} → ${mana()})`, t.snapshot().checkedLocations.length === checks && mana() === had);
    await loopMode('disable');

    // A whole run; a click while it goes on is refused, and one after it sends the bot.
    const sphereState = getSphereStateSingleton();
    await sphereState.loadSphereLog(ADVENTURE.replace('_rules.json', '_sphere_log.jsonl'));
    t.bot.reset();
    t.bot.refresh();
    const rate = t.bot._rate;
    t.bot.setInstant(false);
    t.bot.play(2);
    await tc.pollForCondition(() => t.bot.isActive(), 'the run to start', WAIT, 25);
    const place = t.locations(true).at(-1);
    await t.click('locations', place.name);
    const busy = await tc.pollForCondition(() => t.bot.getLog().some((l) => l === 'sphere queue is active — stop or reset first'), 'the click to be refused', WAIT, 25);
    tc.reportCondition(`a click on "${place.name}" during the run is refused, the run goes on`, busy && t.bot.isActive());
    t.bot.setRate(rate);
    await t.bot.instant();
    await tc.pollForCondition(() => /^(finished|error|blocked)/.test(t.bot.getStatus() ?? ''), 'the run to end', 60000, 100);
    tc.reportCondition(`the run ended ("${t.bot.getStatus()}")`, /^finished/.test(t.bot.getStatus()));
    const next = t.exits().find((e) => e.open && e.to !== t.here());
    await t.click('exits', next.name);
    await t.landed(`the bot to go through "${next.name}"`, () => t.here() === next.to);
    tc.reportCondition(`after the finished run a click sends the bot again (${next.to}; now ${t.here()})`, t.here() === next.to);
  });
  return tc.getOverallResult();
}

/** A world of mazes: the bot walks them, and a place it could not go to does not stop the next walk. */
async function panelClicksMaze(tc) {
  await withPanels(tc, { rules: MAZE, panels: ['mazeRoomPanel'] }, async (t) => {
    await t.set('locations', 'bot', 'On click: send the bot');
    await t.set('exits', 'bot', 'On click: send the bot');
    t.bot.setRate?.(30);
    const start = t.here();
    const shut = t.exits().find((e) => !e.open);
    tc.reportCondition(`${t.here()} has an exit that is locked ("${shut?.name}")`, !!shut);
    if (!shut) return;
    await t.click('exits', shut.name);
    const said = await tc.pollForCondition(() => t.botLine('exits') === `Bot: the exit "${shut.name}" is locked`, 'the Exits panel to say why not', WAIT, 50);
    tc.reportCondition(`the locked exit is refused, the panel says why ("${t.botLine('exits')}")`, said && t.here() === start);

    // The room itself is told to go there (what a script or a lab does): no way, and the next walk still goes.
    t.bot.walkToExit(shut.name);
    await quiet(1500);
    tc.log(`walkToExit("${shut.name}"): the bot says "${t.bot.getStatus()}"`);
    const spot = t.locations(true).find((l) => l.region === t.here());
    tc.reportCondition(`${t.here()} has a location to walk to ("${spot?.name}")`, !!spot);
    if (!spot) return;
    await t.click('locations', spot.name);
    await t.landed(`the bot to walk to "${spot.name}"`, () => t.checked(spot.name));
    tc.reportCondition(`after it, a click on "${spot.name}" still walks the bot there ("${t.bot.getStatus()}")`, t.checked(spot.name));

    const showChecked = document.querySelector('#show-checked');
    const hidden = showChecked?.checked === false;
    if (hidden) showChecked.click();
    await t.click('locations', spot.name);
    await quiet(1500);
    if (hidden) showChecked.click();
    tc.reportCondition(`a second click on it, now checked: the bot has nothing to do ("${t.bot.getStatus()}")`, t.bot.getStatusText() === null);

    await t.set('locations', 'now', 'On click: check');
    await t.openAnExit();
    const enter = t.exits().find((e) => e.open);
    await t.click('exits', enter.name);
    await t.landed(`the bot to walk out of "${enter.name}"`, () => t.here() === enter.to);
    tc.reportCondition(`a click on the open exit "${enter.name}" walked the bot to ${enter.to} (now: ${t.here()})`, t.here() === enter.to);
  });
  return tc.getOverallResult();
}

for (const [id, name, description, testFunction] of [
  ['panel-clicks-send-bot-adventure', 'Panel clicks: "Send the bot" in the Locations and Exits panels (Adventure)',
    'Adventure, Loop mode off. "Check it now" checks at once; set to "Send the bot", a click on an open exit and on a location of '
    + 'another region sends the bot there, the newer of two clicks counts, a locked exit and a location out of logic are refused in '
    + 'the panel\'s second line, so is a click in Loop mode and during a run, and a click after a finished run sends the bot again.', panelClicksAdventure],
  ['panel-clicks-send-bot-maze', 'Panel clicks: "Send the bot" in a world of mazes',
    'A generated maze world: a locked exit is refused; after a walk with no way, a click on a location in the room '
    + 'still walks the bot there; a second click on it does nothing; a click on an open exit walks the bot through.', panelClicksMaze],
]) {
  registerTest({ id, name, description, testFunction, category: 'Playback Bot', enabled: false });
}
