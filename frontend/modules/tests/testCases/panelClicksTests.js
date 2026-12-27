// PANEL-CLICKS-1 and -2 (⚖ the maintainer 488d067e, 6cbdbfed): each panel has its own "On click" setting. These rows
// click the real cards and judge by what LANDED (the state manager's checks, the player's region) and by what the panel's
// own strip says. Each sets its world, its settings and the bot, and puts them back.

import { registerTest } from '../testRegistry.js';
import { restoringBotInstant } from '../botInstantRestore.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { QUEUE_ACTIVE } from '../../playbackBot/playbackBotUI.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { evaluateRule } from '../../shared/ruleEngine.js';
import { createSnapshotInterface } from '../../shared/snapshotInterface.js';
import { arrangeShuffledSpiral, buildRulesJson } from '../../procgenPipeline/procgenPipelineEngine.js';
import { openWaysFor } from '../../procgenCore/openWays.js';
import { resolveQueueBlocks } from '../../loops/blockIdentity.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { getPanelInstance as getMazePanel } from '../../mazeRoom/index.js';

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
    const busy = await tc.pollForCondition(() => t.bot.getLog().includes(QUEUE_ACTIVE), 'the click to be refused', WAIT, 25);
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

// ── PANEL-CLICKS-2 (⚖ the maintainer 2026-12-20, 6cbdbfed): the Regions panel's own strip, and the row "In Loop mode" ──

const LIST = { locations: 'location', exits: 'exit', regions: 'location' };
const PANEL_IDS = { locations: 'locationsPanel', exits: 'exitsPanel', regions: 'regionsPanel' };
const keyOf = (panel) => `moduleSettings.${panel}.clickActions`;
const NOTHING_HERE = 'In Loop mode this click does nothing here. Choose "Add it to the Loops queue" under "In Loop mode".';
const ONLY_THE_QUEUE = 'In Loop mode the player only moves with the queue.';
const REBUILD_WORDS = '"Rebuild" clears your Loops queue at every click, starts a new loop and puts a path to the clicked place there. Use it?';

/**
 * A world, Loop mode on or off, the strips at their defaults, an empty queue. `load()` loads the rules. Every check and
 * exit event is recorded with what it carried; the queue, the settings, `confirm` and Loop mode are put back.
 * `ownDiscovery`: Discovery mode stays as Loop mode sets it, and only what the world starts with is known.
 */
async function withStrips(tc, { load, loop, ownDiscovery = false }, body) {
  const ctx = buildContext({ eventBus: tc.eventBus });
  const open = (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
  const loopOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  const loopMode = async (on) => {
    if (loopOn() !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
    tc.reportCondition(`Loop mode is ${on ? 'on' : 'off'}`, await tc.pollForCondition(() => loopOn() === on, `loop mode ${on}`, WAIT, 50));
  };
  const L = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
  const { confirm } = window;
  const asked = [];
  let answer = true;
  window.confirm = (text) => { asked.push(text); return answer; };
  const ignored = [];
  const onIgnored = (d) => ignored.push(d);
  tc.eventBus.subscribe('loops:clickIgnored', onIgnored, 'tests');
  let speed = null;
  try {
    if (loopOn()) await loopMode(false);
    await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
    for (const [panel, list] of Object.entries(LIST)) {
      await ctx.setSetting(keyOf(panel), { enabled: true, [list]: { [list === 'exit' ? 'path.takeExit' : 'path.check']: 'now' } });
    }
    await load();
    for (const id of ['loopsPanel', 'exitsPanel', 'regionsPanel', 'locationsPanel']) open(id);
    await loopMode(loop);
    // Loop mode turns discovery on, and its preset blocks the maps' and the Regions panel's checks.
    if (!ownDiscovery) {
      await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
      await ctx.setSetting('moduleSettings.discovery.disableLocationCheckUI', false);
    }
    speed = L().gameSpeed;
    L().clearQueue();
    // "Add it" on an undiscovered location adds an Explore: this world is known.
    for (const [name, r] of ownDiscovery ? [] : tc.stateManager.getStaticData().regions) {
      discoveryStateSingleton.discoverRegion(name);
      for (const l of r.locations ?? []) discoveryStateSingleton.discoverLocation(l.name);
      for (const e of r.exits ?? []) discoveryStateSingleton.discoverExit(name, e.name);
    }
    const snapshot = () => tc.stateManager.getLatestStateSnapshot();
    const strip = (panel) => document.querySelector(`.click-actions-strip[data-panel-id="${panel}"], [data-panel-id="${panel}"]`);
    const t = {
      ctx, open, loopMode, L, asked, ignored, snapshot, strip,
      answer: (v) => { answer = v; },
      gs: getGameStateSingleton(),
      staticData: () => tc.stateManager.getStaticData(),
      checked: (name) => (snapshot()?.checkedLocations ?? []).includes(name),
      here: () => getGameStateSingleton().getCurrentRegion(),
      queue: () => (L().getActionQueue() ?? []).map((q) => `${q.type}:${q.locationName ?? q.destinationRegion ?? q.actionName}`),
      line: (panel) => strip(panel)?.querySelector('.click-actions-strip-summary')?.textContent ?? '(no strip)',
      /** The strip's own menu, as the player uses it. */
      choose: (panel, id, value) => {
        if (!strip(panel)?.querySelector('select[data-action-id]')) strip(panel)?.querySelector('.click-actions-strip-toggle')?.click();
        const menu = strip(panel)?.querySelector(`select[data-action-id="${id}"]`);
        if (!menu) return null;
        menu.value = value;
        menu.dispatchEvent(new Event('change', { bubbles: true }));
        return strip(panel).querySelector(`select[data-action-id="${id}"]`)?.value ?? null;
      },
      /** Why the panel's last click did nothing; null when it says nothing. */
      refusal: (panel) => {
        const line = strip(panel)?.querySelector('.click-actions-strip-refusal');
        return line && line.style.display !== 'none' ? line.textContent : null;
      },
      row: (panel, id) => !!strip(panel)?.querySelector(`select[data-action-id="${id}"]`),
      card: async (panel, name) => {
        open(PANEL_IDS[panel]);
        const kind = LIST[panel];
        const found = await tc.pollForValue(() => [...document.querySelectorAll(`.${kind}-card[data-${kind}]`)]
          .find((el) => JSON.parse(decodeURIComponent(el.dataset[kind])).name === name), `the card of "${name}"`, WAIT, 50);
        if (!found) tc.reportCondition(`the ${panel} panel shows "${name}"`, false);
        return found;
      },
      /** A location's line in the Regions panel (its region's block open). */
      regionLine: async (name, region) => {
        open('regionsPanel');
        let tries = 0; // a panel that is still loading skips the request: asked again every 20th look
        const found = await tc.pollForValue(() => {
          const shown = [...document.querySelectorAll('.regions-panel-container .location-wrapper')].find((w) => w.textContent.includes(name));
          // 'commonUI' is a registered publisher of it
          if (!shown && tries++ % 20 === 0) tc.eventBus.publish('ui:navigateToLocation', { locationName: name, regionName: region }, 'commonUI');
          return shown;
        }, `"${name}" in the Regions panel`, WAIT, 50);
        if (!found) tc.reportCondition(`the Regions panel shows "${name}"`, false);
        return found;
      },
      reachable: () => [...tc.stateManager.getStaticData().locations.values()]
        .map((l) => ({ name: l.name, region: l.region ?? l.parent_region_name ?? l.parent_region }))
        .filter((l) => !(snapshot().checkedLocations ?? []).includes(l.name) && snapshot().locationReachability?.[l.name] === 'reachable'),
    };
    await tc.pollForCondition(() => t.here() && t.reachable().length > 0 && Object.keys(LIST).every((p) => strip(p)), 'the world and the three strips', WAIT, 50);
    await body(t);
  } catch (error) {
    tc.reportCondition(`error-free: ${error.message}`, false);
  } finally {
    window.confirm = confirm;
    tc.eventBus.unsubscribe('loops:clickIgnored', onIgnored, 'tests');
    if (speed !== null) L()?.setGameSpeed?.(speed);
    L()?.clearQueue?.();
    await ctx.restoreSettings();
    ctx.dispose();
    if (loopOn()) tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await tc.pollForCondition(() => !loopOn(), 'loop mode off again', 5000, 50);
  }
}

/** The Regions panel's own strip, outside Loop mode; the Region Graph's setting does not steer it. */
async function panelClicksRegions(tc) {
  await withStrips(tc, { load: () => tc.loadRulesFromFile(ADVENTURE), loop: false }, async (t) => {
    tc.reportCondition(`the Regions panel has its strip ("${t.line('regions')}")`, t.line('regions') === 'On click: check — exit: go through');
    tc.reportCondition('no "In Loop mode" row outside Loop mode', t.choose('regions', 'path.check', 'now') === 'now' && !t.row('regions', 'loops.queueLocation'));
    // One region with three of them, the path leading there: the path holds no check before the first move.
    const from = t.here();
    const way = [...(t.staticData().regions.get(from)?.exits ?? [])].find((e) => t.reachable().filter((l) => l.region === e.connected_region).length > 2);
    const [a, b, c] = t.reachable().filter((l) => l.region === way?.connected_region);
    tc.reportCondition(`three locations in reach, one exit away (${way?.connected_region})`, !!c);
    if (!c) return;
    t.gs.updatePath(way.connected_region, way.name, from);
    await t.ctx.setSetting('moduleSettings.regionGraph.clickActions', { enabled: true, region: {}, location: { 'path.check': 'addToPath' } });
    (await t.regionLine(a.name, a.region))?.click();
    tc.reportCondition(`the Region Graph on "Add the check to the path": a click on "${a.name}" here still checks it`,
      await tc.pollForCondition(() => t.checked(a.name), `the check of "${a.name}"`, WAIT, 50));

    const before = t.gs.getPath().length;
    tc.assertEqual('the strip takes "Add the check to the path"', 'addToPath', t.choose('regions', 'path.check', 'addToPath'));
    tc.reportCondition(`the line says so ("${t.line('regions')}")`, t.line('regions') === 'On click: add check to path — exit: go through');
    const line = await t.regionLine(b.name, b.region);
    line?.click();
    await quiet(700);
    const added = t.gs.getPath().slice(before);
    tc.reportCondition(`it adds only the check, no route (${JSON.stringify(added.map((p) => p.type))}); nothing is checked, nobody moves`,
      added.length === 1 && added.every((p) => p.type === 'locationCheck' && p.locationName === b.name) && !t.checked(b.name) && t.here() === from);

    const length = t.gs.getPath().length;
    t.strip('regions').querySelector('.click-actions-strip-master').click();
    tc.reportCondition(`paused ("${t.line('regions')}")`, t.line('regions') === 'On click: ⏸ paused');
    (await t.regionLine(c.name, c.region))?.click();
    await quiet(700);
    tc.reportCondition('a paused strip does nothing', !t.checked(c.name) && t.gs.getPath().length === length);
    t.strip('regions').querySelector('.click-actions-strip-master').click();
  });
  return tc.getOverallResult();
}

/** "In Loop mode": each panel's own choice, "Same as above", the question of "Rebuild", a game's own check. */
async function panelClicksLoopMode(tc) {
  await withStrips(tc, { load: () => tc.loadRulesFromFile(ADVENTURE), loop: true }, async (t) => {
    for (const [panel, id] of [['locations', 'loops.queueLocation'], ['exits', 'loops.queueExit'], ['regions', 'loops.queueLocation']]) {
      t.strip(panel).querySelector('.click-actions-strip-toggle').click();
      tc.reportCondition(`the ${panel} strip has the row "In Loop mode"`, t.row(panel, id));
    }
    const start = t.here();
    const exit = [...(t.staticData().regions.get(start)?.exits ?? [])].find((e) => e.connected_region && e.connected_region !== start && t.snapshot().regionReachability?.[e.connected_region] === 'reachable')
      ?? [...(t.staticData().regions.get(start)?.exits ?? [])].find((e) => e.connected_region);

    // Exits: "Add it" puts the move into the queue; nobody moves.
    tc.assertEqual('Exits takes "Add it to the Loops queue"', 'append', t.choose('exits', 'loops.queueExit', 'append'));
    tc.reportCondition(`its line says so ("${t.line('exits')}")`, t.line('exits') === 'On click: add to the Loops queue');
    (await t.card('exits', exit.name))?.click();
    const queued = await tc.pollForCondition(() => t.queue().length === 1, 'the move in the queue', WAIT, 25);
    tc.reportCondition(`the exit went into the queue once ([${t.queue().join(' | ')}]), nobody moved`, queued && t.queue()[0] === `regionMove:${exit.connected_region}` && t.here() === start);

    // Locations still says "Same as above", whatever the Exits panel is set to: no game plays here, so nothing is checked.
    const same = t.reachable();
    (await t.card('locations', same[0].name))?.click();
    await quiet(700);
    tc.reportCondition(`Locations at "Same as above": "${same[0].name}" is not checked, the queue stays, the panel says why ("${t.refusal('locations')}")`,
      !t.checked(same[0].name) && t.queue().length === 1 && t.refusal('locations') === NOTHING_HERE);

    // Regions: "Add it", in the region where the queue ends.
    const inEnd = t.reachable().find((l) => l.region === exit.connected_region);
    tc.assertEqual('Regions takes "Add it to the Loops queue"', 'append', t.choose('regions', 'loops.queueLocation', 'append'));
    if (inEnd) {
      (await t.regionLine(inEnd.name, inEnd.region))?.click();
      const there = await tc.pollForCondition(() => t.queue().length === 2, 'the check in the queue', WAIT, 25);
      tc.reportCondition(`"${inEnd.name}" went into the queue ([${t.queue().join(' | ')}]) and is not checked`, there && t.queue()[1] === `locationCheck:${inEnd.name}` && !t.checked(inEnd.name));
      const label = await t.regionLine(inEnd.name, inEnd.region);
      tc.reportCondition('the Regions panel marks it "Queued"', /Queued/.test(label?.textContent ?? ''));
    } else tc.reportCondition(`a location to check in ${exit.connected_region}`, false);
    const elsewhere = t.reachable().find((l) => l.region !== exit.connected_region);
    if (elsewhere) {
      const n = t.queue().length;
      t.ignored.length = 0;
      (await t.regionLine(elsewhere.name, elsewhere.region))?.click();
      await quiet(700);
      tc.reportCondition(`"${elsewhere.name}", where the queue does not end, is not added and the Loops panel is told (${t.ignored.length})`,
        t.queue().length === n && t.ignored.length === 1 && !t.checked(elsewhere.name));
    }

    // "Rebuild": asked when it is chosen; "no" keeps the old choice.
    t.answer(false);
    tc.assertEqual('"Rebuild", answered no: Locations keeps "Same as above"', '', String(t.choose('locations', 'loops.queueLocation', 'rebuild')));
    tc.assertEqual('… after the question', JSON.stringify([REBUILD_WORDS]), JSON.stringify(t.asked));
    t.answer(true);
    tc.assertEqual('"Rebuild", answered yes', 'rebuild', t.choose('locations', 'loops.queueLocation', 'rebuild'));
    const target = t.reachable()[0];
    (await t.card('locations', target.name))?.click();
    const rebuilt = await tc.pollForCondition(() => t.queue().at(-1) === `locationCheck:${target.name}`, 'the rebuilt queue', WAIT, 25);
    tc.reportCondition(`the queue is a path to "${target.name}" ([${t.queue().join(' | ')}]), nothing checked`,
      rebuilt && t.queue().slice(0, -1).every((q) => q.startsWith('regionMove:')) && !t.checked(target.name));
    tc.reportCondition('no card is left pending', !document.querySelector('.location-card.pending'));
    tc.reportCondition('no click asked again', t.asked.length === 2);

    // A game's own check counts at once, with every panel's row on a queue choice.
    const own = t.reachable().find((l) => l.name !== target.name);
    const n = t.queue().length;
    window.eventDispatcher.publish('tests', 'user:locationCheck', { locationName: own.name, sourceModule: 'tests', reportedByGame: true }, { initialTarget: 'bottom' });
    tc.reportCondition(`a game's own check of "${own.name}" counts at once and is not queued`,
      await tc.pollForCondition(() => t.checked(own.name), 'the game\'s check', WAIT, 25) && t.queue().length === n);

    // Loop mode off: the rows are gone, the click checks again.
    await t.loopMode(false);
    tc.reportCondition(`Loop mode off: the line is the row above again ("${t.line('locations')}")`,
      await tc.pollForCondition(() => t.line('locations') === 'On click: check' && !t.row('locations', 'loops.queueLocation'), 'the rows gone', 5000, 25));
    (await t.card('locations', target.name))?.click();
    tc.reportCondition(`… and a click checks "${target.name}"`, await tc.pollForCondition(() => t.checked(target.name), 'the check', WAIT, 25));
  });
  return tc.getOverallResult();
}

/** "Add it" while a bot walks the queue's maze: the click lands in the queue and the walk goes on. */
/** A generated world of mazes in Loop mode; `load` puts the player in its start room. */
function mazeWorld(tc) {
  const { grid, startCell, stats } = arrangeShuffledSpiral({ regionSize: { width: 9, height: 9 }, itemPool: { victory: 3 }, obstaclePool: {},
    seed: 5, regionParams: {}, growthParams: { substrateQuotas: { maze: 3 }, maxItemsPerRegion: 2, startSubstrate: 'maze' } });
  const rules = buildRulesJson(grid, { startCell, seed: 5, enableLoopMode: true, openWaysFor, regionXpEffect: 'cost', completionConditionItem: 'victory',
    procgenMetadata: { driver: 'panel-clicks-mazes', stop_reason: stats.stopReason } });
  const load = async () => {
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'panelClicksMazes' }, 'tests');
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 3000);
  };
  return load;
}

async function panelClicksWhileWalked(tc) {
  const load = mazeWorld(tc);
  await withStrips(tc, { load, loop: true }, async (t) => {
    const start = t.here();
    const exits = (r) => (t.staticData().regions.get(r)?.exits ?? []).filter((e) => e.connected_region && e.connected_region !== r);
    // The queue ends where a location is in reach.
    const target = t.reachable().find((l) => l.region !== start);
    const cameBy = new Map([[start, null]]);
    for (const r of cameBy.keys()) for (const e of exits(r)) if (!cameBy.has(e.connected_region)) cameBy.set(e.connected_region, { from: r, e });
    const way = [];
    for (let at = target?.region; cameBy.get(at); at = cameBy.get(at).from) way.unshift(cameBy.get(at));
    tc.reportCondition(`a way of ${way.length} move(s) to "${target?.name}" (in reach: ${t.reachable().map((l) => l.region).join(', ')})`, way.length > 0);
    if (!way.length) return;
    const exit = way[0].e;
    t.open('mazeRoomPanel');
    const maze = await tc.pollForValue(() => getMazePanel(), 'the maze panel', WAIT, 50);
    t.choose('locations', 'loops.queueLocation', 'append');
    for (const { from, e } of way) t.gs.updatePath(e.connected_region, e.name, from);
    for (const v of resolveQueueBlocks(t.L().getActionQueue()).visits) if (v.name === start) t.L().setBlockMode(start, v.instance, 'bot');
    const card = await t.card('locations', target.name);
    const done = [];
    const onDone = (d) => done.push(d?.completed);
    tc.eventBus.subscribe('loops:substrateActionCompleted', onDone, 'tests');
    try {
      t.L().startProcessing();
      const walking = await tc.pollForCondition(() => !!maze?._loopsDrivenAction && !!t.L()._delegatedAction, 'the bot to walk the maze', WAIT, 10);
      const before = { queue: t.queue().length, at: t.here() };
      card?.click();
      const landed = await tc.pollForCondition(() => t.queue().length === before.queue + 1, 'the click in the queue', 5000, 5);
      const still = !!maze?._loopsDrivenAction && t.here() === start && done.length === 0;
      tc.reportCondition(`the bot walks (${walking}); the click went into the queue ([${t.queue().join(' | ')}]) and the walk goes on`,
        walking && landed && still && t.queue().at(-1) === `locationCheck:${target.name}` && !t.checked(target.name));
      tc.reportCondition(`the walk then ends in ${exit.connected_region} (now: ${t.here()})`,
        await tc.pollForCondition(() => done[0] === true && t.here() === exit.connected_region, 'the walk to end', WAIT * 2, 50));
    } finally {
      tc.eventBus.unsubscribe('loops:substrateActionCompleted', onDone, 'tests');
      t.L().stopProcessing();
    }
  });
  return tc.getOverallResult();
}

/**
 * PANEL-CLICKS-2, point 5 and choice A: a new loop while the queue walks the maze, and where a queue begins. The queue
 * starts in the start room itself (no first hop from the Menu).
 */
async function loopsNewLoopWhileWalked(tc) {
  await withStrips(tc, { load: mazeWorld(tc), loop: true }, async (t) => {
    const start = t.here();
    const exit = (t.staticData().regions.get(start)?.exits ?? []).find((e) => e.connected_region && e.connected_region !== start);
    const room = exit?.connected_region;
    const target = t.reachable().find((l) => l.region !== start);
    tc.reportCondition(`a room next to the start (${room}) and a location in reach ("${target?.name}" in ${target?.region})`, !!room && !!target);
    if (!room || !target) return;
    t.open('mazeRoomPanel');
    const maze = await tc.pollForValue(() => getMazePanel(), 'the maze panel', WAIT, 50);
    t.open('loopsPanel');
    const button = async (sel) => (await tc.pollForValue(() => document.querySelector(sel), sel, WAIT, 50))?.click();
    const done = [];
    const resets = [];
    const onDone = (d) => done.push(d?.completed);
    const onReset = () => resets.push(1);
    tc.eventBus.subscribe('loops:substrateActionCompleted', onDone, 'tests');
    tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
    /** The queue: one move out of the start room, its block on Bot; back once the maze walks it. */
    const walk = async () => {
      t.gs.updatePath(room, exit.name, start);
      for (const v of resolveQueueBlocks(t.L().getActionQueue()).visits) if (v.name === start) t.L().setBlockMode(start, v.instance, 'bot');
      t.L().startProcessing();
      const walks = await tc.pollForCondition(() => !!maze?._loopsDrivenAction && !!t.L()._delegatedAction, 'the queue to walk the maze', WAIT, 5);
      done.length = 0;
      resets.length = 0;
      return walks;
    };
    const stopped = () => !maze._loopsDrivenAction && !maze._visualizer.isRunning() && done.length === 0;
    try {
      // Clear Queue, during the walk.
      let walks = await walk();
      await button('#loop-ui-clear-queue');
      const at = JSON.stringify(maze.state?.player_pos);
      await new Promise((r) => { setTimeout(r, 1200); });
      tc.reportCondition(`Clear Queue during a walk (${walks}): one new loop (${resets.length}), the walk stops and answers nothing, the queue is empty, the player in ${t.here()}`,
        walks && resets.length === 1 && stopped() && t.queue().filter((q) => !q.startsWith('regionMove')).length === 0
        && t.here() === start && JSON.stringify(maze.state?.player_pos) === at);

      // Restart, during the walk: the same queue walks again and ends once.
      walks = await walk();
      t.L().restartFromStart();
      const ended = await tc.pollForCondition(() => done.length > 0 && t.here() === room, 'the restarted walk to end', WAIT * 2, 20);
      tc.reportCondition(`Restart during a walk (${walks}): one new loop (${resets.length}), the queue is walked again, one answer (${JSON.stringify(done)}), the player in ${t.here()}`,
        walks && resets.length === 1 && ended && done.length === 1 && done[0] === true);

      // Restart with the player in the later room: back to the start room, and the queue runs.
      await tc.pollForCondition(() => t.L().getProcessingState() !== 'running', 'the queue to finish', WAIT, 20);
      done.length = 0;
      const from = t.here();
      await button('#loop-ui-toggle-restart');
      const backAt = t.here();
      const again = await tc.pollForCondition(() => done.length > 0 && t.here() === room, 'the second run to end', WAIT * 2, 20);
      tc.reportCondition(`Restart in ${from}: the player is in ${backAt} at once and the queue runs to its end (${JSON.stringify(done)})`,
        from === room && backAt === start && again && done.length === 1 && done[0] === true);

      // "Rebuild" by a click, during the walk.
      t.L().clearQueue();
      t.answer(true);
      t.choose('locations', 'loops.queueLocation', 'rebuild');
      const card = await t.card('locations', target.name);
      walks = await walk();
      card?.click();
      const rebuilt = await tc.pollForCondition(() => t.queue().at(-1) === `locationCheck:${target.name}`, 'the rebuilt queue', WAIT, 10);
      await new Promise((r) => { setTimeout(r, 600); });
      tc.reportCondition(`"Rebuild" during a walk (${walks}): one new loop (${resets.length}), the walk answers nothing (${JSON.stringify(done)}), the queue leads to "${target.name}" ([${t.queue().join(' | ')}])`,
        walks && rebuilt && resets.length === 1 && done.length === 0 && t.here() === start);

      // "Add it" in a later room with an empty queue: refused, with the banner; Start is offered nothing.
      t.L().clearQueue();
      t.choose('locations', 'loops.queueLocation', 'append');
      const banner = document.querySelector('#loop-feedback-banner');
      if (banner) banner.style.display = 'none';
      const empty = t.queue().join(' | ');
      (await t.card('locations', target.name))?.click();
      await tc.pollForCondition(() => banner?.style.display !== 'none', 'the banner', 5000, 20);
      tc.reportCondition(`"Add it" on "${target.name}" with an empty queue is refused, and the Loops banner says so ("${banner?.textContent}")`,
        t.queue().join(' | ') === empty && banner?.style.display !== 'none' && banner.textContent.includes('Rebuild') && !t.checked(target.name));
    } finally {
      tc.eventBus.unsubscribe('loops:substrateActionCompleted', onDone, 'tests');
      tc.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
      t.L().stopProcessing();
    }
  });
  return tc.getOverallResult();
}

/** `body` with "Show All Regions" off (ticked, an exit click shows the region instead of moving the player); `load` waits for the costs. */
async function withAdventure(tc, body) {
  const showAll = document.querySelector('#show-all-regions');
  const allShown = !!showAll?.checked;
  const setShowAll = (on) => { if (showAll && showAll.checked !== on) { showAll.checked = on; showAll.dispatchEvent(new Event('change')); } };
  // The load drops the loop costs an earlier row left, after `rulesLoaded`, and leaves Loop mode with them: wait for it.
  const load = async () => {
    let cleared = false;
    const onCleared = () => { cleared = true; };
    tc.eventBus.subscribe('costDataManager:cleared', onCleared, 'tests');
    try {
      await tc.loadRulesFromFile(ADVENTURE);
      tc.reportCondition('the load is through with the loop costs', await tc.pollForCondition(() => cleared, 'the loop costs cleared', WAIT, 25));
    } finally {
      tc.eventBus.unsubscribe('costDataManager:cleared', onCleared, 'tests');
    }
  };
  try {
    await body(load, () => setShowAll(false));
  } finally {
    setShowAll(allShown);
  }
  return tc.getOverallResult();
}

/** An exit of the player's room that is open. */
const openExit = (t) => (t.staticData().regions.get(t.here())?.exits ?? [])
  .find((e) => e.connected_region !== t.here() && t.snapshot().regionReachability?.[e.connected_region] === 'reachable');

/** An exit's line in the Regions panel, in the block of `region`. */
const regionExitLine = (tc, t, region, name) => {
  t.open('regionsPanel');
  return tc.pollForValue(() => [...document.querySelectorAll('.regions-panel-container .region-block')].filter((b) => b.dataset.region === region)
    .flatMap((b) => [...b.querySelectorAll('.exit-wrapper')]).find((w) => w.textContent.includes(name)), `"${name}" in the Regions panel`, WAIT, 50);
};

/**
 * ⚖ the maintainer 2026-12-27 (5f658445), in place of 2026-12-21 (ff307542): in Loop mode, in a room no game plays, a click on
 * an exit goes nowhere, known or not; out of Loop mode it goes through.
 */
async function panelClicksExitInLoopMode(tc) {
  return withAdventure(tc, async (load, hideAll) => {
    await withStrips(tc, { load, loop: true, ownDiscovery: true }, async (t) => {
      hideAll();
      const discoveryOn = () => t.ctx.getSetting('moduleSettings.discovery.enableDiscoveryMode', false);
      tc.reportCondition('Loop mode turned Discovery mode on', await tc.pollForCondition(discoveryOn, 'Discovery mode on', WAIT, 50));
      tc.reportCondition(`the line says so ("${t.line('exits')}")`, t.line('exits') === 'On click: go through (not in Loop mode)');
      const start = t.here();
      const exit = openExit(t);
      tc.reportCondition(`an open exit of ${start} (${exit?.name})`, !!exit);
      if (!exit) return;
      const known = () => discoveryStateSingleton.isExitDiscovered(start, exit.name) === true;
      for (const isKnown of [false, true]) {
        discoveryStateSingleton[isKnown ? 'discoverExit' : 'undiscoverExit'](start, exit.name);
        (await t.card('exits', exit.name))?.click();
        await quiet(700);
        tc.reportCondition(`${isKnown ? 'known' : 'unknown'}: a click does nothing (now: ${t.here()}, queue: [${t.queue().join(' | ')}], known: ${known()}), and the panel says why ("${t.refusal('exits')}")`,
          t.here() === start && t.queue().length === 0 && known() === isKnown && t.refusal('exits') === NOTHING_HERE);
      }

      await t.loopMode(false);
      await t.ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
      tc.reportCondition(`Loop mode off: the line is as before ("${t.line('exits')}"), the sentence is gone`,
        await tc.pollForCondition(() => t.line('exits') === 'On click: go through' && t.refusal('exits') === null, 'the line as before', 5000, 25));
      (await t.card('exits', exit.name))?.click();
      tc.reportCondition(`… and a click goes through (now: ${t.here()})`,
        await tc.pollForCondition(() => t.here() === exit.connected_region, `the move to ${exit.connected_region}`, WAIT, 25));
    });
  });
}

/** The Regions panel's exits in Loop mode: nothing by themselves, into the queue when that is chosen, through out of Loop mode. */
async function clickOptionsRegionsExit(tc) {
  return withAdventure(tc, async (load, hideAll) => {
    await withStrips(tc, { load, loop: true }, async (t) => {
      hideAll();
      const start = t.here();
      const exit = openExit(t);
      const click = async () => {
        const line = await regionExitLine(tc, t, start, exit?.name);
        tc.reportCondition(`the Regions panel shows the exit "${exit?.name}"`, !!line);
        line?.click();
      };
      await click();
      await quiet(700);
      tc.reportCondition(`the exit click does nothing (now: ${t.here()}), and the panel says why ("${t.refusal('regions')}")`,
        t.here() === start && t.queue().length === 0 && t.refusal('regions') === NOTHING_HERE);

      tc.assertEqual('its exits take "Add it to the Loops queue"', 'append', t.choose('regions', 'loops.queueExit', 'append'));
      tc.reportCondition('… and the choice takes the sentence away', t.refusal('regions') === null);
      await click();
      const queued = await tc.pollForCondition(() => t.queue().length === 1, 'the move in the queue', WAIT, 25);
      tc.reportCondition(`the exit went into the queue once ([${t.queue().join(' | ')}]), nobody moved`,
        queued && t.queue()[0] === `regionMove:${exit.connected_region}` && t.here() === start);

      t.L().clearQueue();
      await t.loopMode(false);
      await click();
      tc.reportCondition(`Loop mode off: the click goes through (now: ${t.here()})`,
        await tc.pollForCondition(() => t.here() === exit.connected_region, `the move to ${exit.connected_region}`, WAIT, 25));
    });
  });
}

/** The Region Map in Loop mode, over a world of mazes: "Move the player there" is switched off, "Add it" works on a location. */
async function clickOptionsMap(tc) {
  const { getPanelInstances } = await import('../../regionMap/index.js');
  const { REGION_MAP_CLICK_ACTIONS_KEY } = await import('../../regionMap/regionMapClickActions.js');
  const { default: panelManager } = await import('../../../app/core/panelManager.js');
  const map = () => getPanelInstances()[0];
  const opened = !map();
  try {
    await withStrips(tc, { load: mazeWorld(tc), loop: true, ownDiscovery: true }, async (t) => {
      if (opened) await panelManager.createPanelForComponent('regionMapPanel', 'Region Map', 2);
      t.open('regionMapPanel');
      const ready = await tc.pollForCondition(() => !!map()?.getDebugState?.()?.hasModel && map().frames?.size > 0, 'the Region Map has its model', WAIT, 50);
      tc.reportCondition('the Region Map shows the world', ready);
      if (!ready) return;
      await map().clickActionsReady;
      const start = t.here();
      const target = t.reachable().find((l) => l.region !== start) ?? t.reachable()[0];
      const frameOf = (region) => [...map().frames.values()].find((f) => (map().view?.get()?.displayGroups?.get(f.key)?.members ?? map().model?.cells.get(f.key)?.members ?? []).includes(region));
      const set = async (value) => {
        await t.ctx.setSetting(REGION_MAP_CLICK_ACTIONS_KEY, value);
        await tc.pollForCondition(() => JSON.stringify(map().clickActions?.region?.['path.route']) === JSON.stringify(value.region['path.route'])
          && map().clickActions?.location?.['loops.queueLocation'] === value.location['loops.queueLocation'], 'the Map holds the settings', 3000, 25);
      };
      const said = () => (map().status.style.display === 'none' ? null : map().status.textContent);
      const route = { enabled: true, region: { 'path.route': { from: 'player' } }, location: { 'path.check': 'now', 'loops.queueLocation': 'append' } };
      const other = [...t.staticData().regions.keys()].find((r) => r !== start && t.snapshot().regionReachability?.[r] === 'reachable' && frameOf(r) && frameOf(r) !== frameOf(start));
      tc.reportCondition(`another room in reach on the Map (${other}), and a location (${target?.name})`, !!other && !!target);
      if (!other || !target) return;

      await set(route);
      await map().clickAt(frameOf(other));
      await quiet(700);
      tc.reportCondition(`"Move the player there" moves nobody in Loop mode (now: ${t.here()}), and the Map says why ("${said()}")`,
        t.here() === start && t.queue().length === 0 && said() === ONLY_THE_QUEUE);

      // The queue ends in the location's room, which is known; Loop mode's "Disable Location Check UI" is on.
      tc.reportCondition('Loop mode has turned "Disable Location Check UI" on',
        await tc.pollForCondition(() => t.ctx.getSetting('moduleSettings.discovery.disableLocationCheckUI', false), 'the setting', WAIT, 50));
      discoveryStateSingleton.discoverRegion(target.region);
      discoveryStateSingleton.discoverLocation(target.name);
      const way = tc.stateManager.getStaticData().regions.get(start).exits.find((e) => e.connected_region === target.region);
      if (target.region !== start) t.gs.updatePath(target.region, way?.name ?? null, start);
      const n = t.queue().length;
      await map().clickAt(frameOf(target.region), { location: target.name });
      const queued = await tc.pollForCondition(() => t.queue().length === n + 1, 'the check in the queue', WAIT, 25);
      tc.reportCondition(`"Add it" on the Map puts the check into the queue ([${t.queue().join(' | ')}]), nothing is checked`,
        queued && t.queue().at(-1) === `locationCheck:${target.name}` && !t.checked(target.name));

      t.L().clearQueue();
      await t.loopMode(false);
      await t.ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
      await map().clickAt(frameOf(other));
      tc.reportCondition(`Loop mode off: "Move the player there" moves the player (now: ${t.here()})`,
        await tc.pollForCondition(() => t.here() === other, `the move to ${other}`, WAIT, 25));
    });
  } finally {
    if (opened) await panelManager.destroyPanelByComponentType('regionMapPanel');
  }
  return tc.getOverallResult();
}

for (const [id, name, description, testFunction, category = 'Playback Bot'] of [
  ['panel-clicks-send-bot-adventure', 'Panel clicks: "Send the bot" in the Locations and Exits panels (Adventure)',
    'Adventure, Loop mode off. "Check it now" checks at once; set to "Send the bot", a click on an open exit and on a location of '
    + 'another region sends the bot there, the newer of two clicks counts, a locked exit and a location out of logic are refused in '
    + 'the panel\'s second line, so is a click in Loop mode and during a run, and a click after a finished run sends the bot again.', restoringBotInstant(panelClicksAdventure)],
  ['panel-clicks-send-bot-maze', 'Panel clicks: "Send the bot" in a world of mazes',
    'A generated maze world: a locked exit is refused; after a walk with no way, a click on a location in the room '
    + 'still walks the bot there; a second click on it does nothing; a click on an open exit walks the bot through.', panelClicksMaze],
  ['panel-clicks-regions', 'Panel clicks: the Regions panel\'s own "On click" strip',
    'Adventure, Loop mode off. A click on a location checks it, also with the Region Graph on "Add the check to the path"; the '
    + 'panel\'s own "Add the check to the path" adds only the check; a paused strip does nothing.', panelClicksRegions],
  ['panel-clicks-loop-mode', 'Panel clicks: "In Loop mode" in the Locations, Exits and Regions panels',
    'Adventure, Loop mode on. "Add it" puts an exit and a location into the queue once and checks nothing; another panel at "Same as '
    + 'above" does nothing and says so; "Rebuild" asks when it is chosen, "no" keeps the old choice, "yes" makes the queue a path; a game\'s '
    + 'own check counts at once; with Loop mode off the rows are gone.', panelClicksLoopMode],
  ['panel-clicks-exit-in-loop-mode', 'Panel clicks: an exit in the Exits panel in Loop mode',
    'Adventure, Loop mode on, Discovery mode as Loop mode sets it. No game plays the rooms: a click on an open exit, known '
    + 'or not, does nothing and the panel says so. With Loop mode off a click goes through.', panelClicksExitInLoopMode],
  ['click-options-regions-exit', 'Click options in Loop mode: an exit in the Regions panel',
    'Adventure, Loop mode on. A click on an exit does nothing and the panel says so; with "Add it to the Loops queue" it goes into the '
    + 'queue; with Loop mode off it goes through.', clickOptionsRegionsExit, 'Click options in Loop mode'],
  ['click-options-map', 'Click options in Loop mode: the Region Map',
    'A generated maze world, Loop mode on. "Move the player there" moves nobody and the Map says so; "Add it to the Loops queue" puts a '
    + 'location into the queue; with Loop mode off "Move the player there" moves the player.', clickOptionsMap, 'Click options in Loop mode'],
  ['panel-clicks-while-walked', 'Panel clicks: "Add it to the Loops queue" while a bot walks the queue\'s maze',
    'A generated maze world in Loop mode, its first block on Bot: during the walk a click on a location card goes into the queue '
    + 'once, nothing is checked, and the walk ends as it would.', panelClicksWhileWalked],
  ['loops-new-loop-while-walked', 'Loops: Clear Queue, Restart and "Rebuild" while the queue walks a maze',
    'A generated maze world in Loop mode, its queue starting in the start room. Clear Queue, Restart and "Rebuild" each begin one new '
    + 'loop, stop the walk without an answer and take the player to the start room; "Add it" in a later room with an empty queue is '
    + 'refused with the Loops banner.', loopsNewLoopWhileWalked],
]) {
  registerTest({ id, name, description, testFunction, category, enabled: false });
}
