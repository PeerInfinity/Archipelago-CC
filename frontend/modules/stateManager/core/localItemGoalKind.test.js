/**
 * ⛓ sdc-alttp-vanilla-goal — a LOCAL ITEM location honours `event_kind` too (`eventKinds.js`).
 *
 * The state manager files an ID-less location by its ITEM: an event item → `eventLocations` (which always honoured
 * `event_kind`), anything else → `localItemLocations` (DLCQuest's coins, ALTTP's pot keys), auto-collected on reach.
 * ALTTP's goal location "Ganon" holds the Triforce, a real ALTTP item (id 106, no event flag), so it is a local item
 * location. The client marks it the slot's goal (`event_kind: 'goal'`, client/core/upstreamGoal.js) on an
 * exact-seed connect; before this slice the local item pass collected it on reach anyway, so the player's own check
 * never took it from unchecked to checked and no client ever reported an ALTTP goal.
 *
 * Driven on the REAL `StateManager`, over the committed alttp_vanilla seed-1 preset, marked by the client's own
 * derive + mark, holding every item the seed places (as if the server had sent them all).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { deriveUpstreamGoal, markGoalEvent } from '../../client/core/upstreamGoal.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DOC = JSON.parse(readFileSync(
  join(REPO, 'frontend/presets/alttp_vanilla/AP_14089154938208861744/AP_14089154938208861744_rules.json'), 'utf8'));
const P = '1';
const GOAL = 'Ganon';
const TRIFORCE = 'Triforce';
const POT_KEY = 'Desert Palace - Desert Tiles 1 Pot Key'; // an unmarked local item location: still collected on reach

const placedItems = (doc) => Object.values(doc.regions[P]).flatMap((r) => r.locations || [])
  .filter((l) => l.id != null && l.item && String(l.item.player) === P).map((l) => l.item.name);

const marked = () => {
  const doc = structuredClone(DOC);
  const derived = deriveUpstreamGoal(doc, P);
  expect(derived.goal?.location).toBe(GOAL);
  expect(markGoalEvent(doc, P, derived.goal)).toBe(true);
  return doc;
};

const load = async (doc) => {
  const { StateManager } = await import('../stateManager.js');
  const { evaluateRule } = await import('../../shared/ruleEngine.js');
  const { workerLoggerInstance } = await import('../../../app/core/universalLogger.js');
  const sm = new StateManager(evaluateRule, workerLoggerInstance);
  sm.loadFromJSON(doc, P);
  for (const name of placedItems(doc)) sm.addItemToInventory(name);
  sm.computeReachableRegions();
  return sm;
};

/** ReceivedItems index 0 (Connect, /sync): the full reset that re-derives every ID-less location. */
const index0 = (sm, doc) => {
  sm.applyRuntimeState({
    resetInventory: true, startingItemsFromServer: true, rederiveIdlessLocations: true,
    receivedItemsForProcessing: placedItems(doc).map((itemName) => ({ itemName, locationNameToMark: null })),
  });
  sm.computeReachableRegions();
};

describe('ALTTP Ganon: a goal-marked local item location', () => {
  it('the shape: Ganon is ID-less, its Triforce is a real item, so it is a LOCAL ITEM location, not an event', async () => {
    const doc = marked();
    expect(doc.items[P][TRIFORCE].id).toBe(106);
    expect(doc.items[P][TRIFORCE].event).not.toBe(true);
    const sm = await load(doc);
    expect(sm.localItemLocations.has(GOAL)).toBe(true);
    expect(sm.eventLocations.has(GOAL)).toBe(false);
    expect(sm.locations.get(GOAL).event_kind).toBe('goal');
    expect(sm.localItemLocations.has(POT_KEY)).toBe(true);
  });

  it('reaching it does NOT check it: reachable and accessible, unchecked, no Triforce; the pot key still is', async () => {
    const sm = await load(marked());
    const loc = sm.locations.get(GOAL);
    expect(sm.isRegionReachable(loc.region)).toBe(true);
    expect(sm.isLocationAccessible(loc)).toBe(true);
    expect(sm.checkedLocations.has(GOAL)).toBe(false);
    expect(sm.inventory[TRIFORCE] ?? 0).toBe(0);
    expect(sm.checkedLocations.has(POT_KEY)).toBe(true);
  });

  it('the player\'s check (no force) checks it and adds the Triforce once', async () => {
    const sm = await load(marked());
    sm.checkLocation(GOAL);
    sm.computeReachableRegions();
    expect(sm.checkedLocations.has(GOAL)).toBe(true);
    expect(sm.inventory[TRIFORCE]).toBe(1);
  });

  it('the server-goal apply (checkLocation(name, true, true), the status watch on another page) checks it once', async () => {
    const sm = await load(marked());
    sm.checkLocation(GOAL, true, true);
    sm.computeReachableRegions();
    expect(sm.checkedLocations.has(GOAL)).toBe(true);
    expect(sm.inventory[TRIFORCE]).toBe(1);
  });

  it('UNMARKED (offline, another seed): collected on reach, as before', async () => {
    const sm = await load(structuredClone(DOC));
    expect(sm.locations.get(GOAL).event_kind).toBeUndefined();
    expect(sm.checkedLocations.has(GOAL)).toBe(true);
    expect(sm.inventory[TRIFORCE]).toBe(1);
  });

  it('a full reset (index 0, /sync) after the check keeps it checked with ONE Triforce; the pot key is re-collected', async () => {
    const doc = marked();
    const sm = await load(doc);
    sm.checkLocation(GOAL);
    index0(sm, doc);
    expect(sm.checkedLocations.has(GOAL)).toBe(true);
    expect(sm.inventory[TRIFORCE]).toBe(1);
    index0(sm, doc);
    expect(sm.inventory[TRIFORCE]).toBe(1);
    expect(sm.checkedLocations.has(POT_KEY)).toBe(true);
  });

  it('a full reset BEFORE the check leaves it unchecked: the reset does not collect it either', async () => {
    const doc = marked();
    const sm = await load(doc);
    index0(sm, doc);
    expect(sm.checkedLocations.has(GOAL)).toBe(false);
    expect(sm.inventory[TRIFORCE] ?? 0).toBe(0);
  });
});
