import { registerTest } from '../testRegistry.js';
import panelManager from '../../../app/core/panelManager.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { buildContext } from '../../tutorials/tutorialContext.js';

// Constants for test configuration
const PANEL_ID = 'exitsPanel';
const MAX_WAIT_TIME = 10000; // 10 seconds

/**
 * Test case for verifying the Library exit shows correct accessibility.
 * This test specifically checks the bug where regions and locations with the same name
 * would conflict in reachability data.
 * @param {object} testController - The test controller object provided by the test runner.
 * @returns {Promise<boolean>} - True if the test passed, false otherwise.
 */
export async function testLibraryExitAccessibility(testController) {
  let overallResult = true;
  const testRunId = `library-exit-test-${Date.now()}`;

  try {
    testController.log(`[${testRunId}] Starting Library exit accessibility test...`);
    testController.reportCondition('Test started', true);

    // 0. Load ALTTP rules to ensure game state is initialized
    testController.log(`[${testRunId}] Loading ALTTP rules to ensure exits are loaded...`);
    await testController.loadALTTPRules();
    testController.log(`[${testRunId}] ALTTP rules loaded successfully`);

    // 1. Activate the Exits panel
    testController.log(`[${testRunId}] Activating ${PANEL_ID} panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: PANEL_ID });

    // 2. Wait for the exits panel to appear in DOM
    const exitsPanelElement = await testController.pollForValue(
      () => document.querySelector('.exits-panel-container'),
      'Exits panel found in DOM',
      5000,
      50
    );
    if (!exitsPanelElement) {
      throw new Error('Exits panel not found in DOM');
    }
    testController.reportCondition('Exits panel found in DOM', true);

    // 3. Wait for exits to be loaded and displayed
    let exitsGrid = null;
    if (
      !(await testController.pollForCondition(
        () => {
          exitsGrid = exitsPanelElement.querySelector('#exits-grid');
          return exitsGrid !== null && exitsGrid.children.length > 0;
        },
        'Exits grid populated with exits',
        MAX_WAIT_TIME,
        50
      ))
    ) {
      throw new Error('Exits grid not populated with exits');
    }
    testController.reportCondition('Exits grid populated', true);

    // 4. Look for the Library exit specifically
    let libraryExitCard = null;
    if (
      !(await testController.pollForCondition(
        () => {
          const exitCards = exitsGrid.querySelectorAll('.exit-card');
          for (const card of exitCards) {
            const exitNameSpan = card.querySelector('.exit-name');
            if (exitNameSpan && exitNameSpan.textContent.trim() === 'Library') {
              libraryExitCard = card;
              return true;
            }
          }
          return false;
        },
        'Library exit card found',
        MAX_WAIT_TIME,
        50
      ))
    ) {
      throw new Error('Library exit card not found');
    }
    testController.reportCondition('Library exit card found', true);

    // 5. Get the current state snapshot to check region accessibility
    const stateManager = testController.stateManager;
    const snapshot = stateManager.getSnapshot();
    
    testController.log(`[${testRunId}] Checking snapshot data for Library region...`);
    
    // Check if Library region is reachable in the snapshot
    const libraryRegionStatus = snapshot.regionReachability?.['Library'];
    const isLibraryRegionReachable = 
      libraryRegionStatus === true || 
      libraryRegionStatus === 'reachable' || 
      libraryRegionStatus === 'checked';
      
    testController.log(`[${testRunId}] Library region status: ${libraryRegionStatus}, reachable: ${isLibraryRegionReachable}`);
    
    if (!isLibraryRegionReachable) {
      testController.log(`[${testRunId}] WARNING: Library region is not reachable in snapshot. This may affect the test.`);
    }

    // 6. Check the visual state of the Library exit card
    const hasTraversableClass = libraryExitCard.classList.contains('traversable');
    const hasNonTraversableClass = libraryExitCard.classList.contains('non-traversable-locked');
    const hasUnknownClass = libraryExitCard.classList.contains('unknown-accessibility');

    testController.log(`[${testRunId}] Library exit card classes: traversable=${hasTraversableClass}, non-traversable=${hasNonTraversableClass}, unknown=${hasUnknownClass}`);

    // 7. Get the status text from the exit card
    let statusText = 'unknown';
    const statusElements = libraryExitCard.querySelectorAll('div');
    for (const div of statusElements) {
      if (div.textContent.includes('Status:')) {
        statusText = div.textContent.replace('Status:', '').trim();
        break;
      }
    }
    testController.log(`[${testRunId}] Library exit status text: "${statusText}"`);

    // 8. Verify that if Library region is reachable, the exit should be traversable
    if (isLibraryRegionReachable) {
      if (hasTraversableClass || statusText === 'Traversable') {
        testController.reportCondition('Library exit shows as traversable when region is reachable', true);
        testController.log(`[${testRunId}] ✅ Library exit correctly shows as traversable`);
      } else {
        testController.reportCondition('Library exit shows as traversable when region is reachable', false);
        testController.log(`[${testRunId}] ❌ Library exit incorrectly shows as non-traversable despite region being reachable`);
        testController.log(`[${testRunId}] Expected: traversable, Got: ${statusText}`);
        overallResult = false;
      }
    } else {
      testController.log(`[${testRunId}] Library region is not reachable, so exit accessibility may vary`);
      testController.reportCondition('Library region accessibility noted', true);
    }

    // 9. Check for the specific bug pattern: "To Locked Region" when region is actually reachable
    if (isLibraryRegionReachable && statusText === 'To Locked Region') {
      testController.reportCondition('Library exit does not show "To Locked Region" when region is reachable', false);
      testController.log(`[${testRunId}] ❌ BUG DETECTED: Library exit shows "To Locked Region" but Library region is reachable!`);
      overallResult = false;
    } else if (isLibraryRegionReachable) {
      testController.reportCondition('Library exit does not show "To Locked Region" when region is reachable', true);
      testController.log(`[${testRunId}] ✅ Library exit does not incorrectly show "To Locked Region"`);
    }

    // 10. Additional diagnostic information
    testController.log(`[${testRunId}] Additional diagnostic info:`);
    testController.log(`[${testRunId}] - regionReachability exists: ${!!snapshot.regionReachability}`);
    testController.log(`[${testRunId}] - regionReachability entries: ${snapshot.regionReachability ? Object.keys(snapshot.regionReachability).length : 0}`);

    testController.reportCondition('Library exit accessibility test completed', overallResult);
    testController.log(`[${testRunId}] Library exit accessibility test ${overallResult ? 'PASSED' : 'FAILED'}`);

  } catch (error) {
    testController.log(`[${testRunId}] ERROR: ${error.message}`);
    testController.reportCondition('Library exit accessibility test error-free', false);
    overallResult = false;
  }

  return overallResult;
}

/**
 * Test case for verifying exit panel basic functionality.
 * @param {object} testController - The test controller object provided by the test runner.
 * @returns {Promise<boolean>} - True if the test passed, false otherwise.
 */
export async function testExitPanelBasicFunctionality(testController) {
  let overallResult = true;
  const testRunId = `exit-panel-basic-${Date.now()}`;

  try {
    testController.log(`[${testRunId}] Starting exit panel basic functionality test...`);
    testController.reportCondition('Test started', true);

    // 1. Activate the Exits panel
    testController.eventBus.publish('ui:activatePanel', { panelId: PANEL_ID });

    // 2. Wait for panel to appear and check it exists
    const exitsPanelElement = await testController.pollForValue(
      () => document.querySelector('.exits-panel-container'),
      'Exits panel exists in DOM',
      5000,
      50
    );
    if (!exitsPanelElement) {
      throw new Error('Exits panel not found in DOM');
    }
    testController.reportCondition('Exits panel exists in DOM', true);

    // 3. Check for required UI elements
    const searchInput = exitsPanelElement.querySelector('#exit-search');
    const sortSelect = exitsPanelElement.querySelector('#exit-sort-select');
    const exitsGrid = exitsPanelElement.querySelector('#exits-grid');

    testController.reportCondition('Search input exists', !!searchInput);
    testController.reportCondition('Sort select exists', !!sortSelect);
    testController.reportCondition('Exits grid exists', !!exitsGrid);

    if (!searchInput || !sortSelect || !exitsGrid) {
      overallResult = false;
    }

    // 4. Wait for exits to be loaded
    const hasExits = await testController.pollForCondition(
      () => {
        const exitCards = exitsGrid.querySelectorAll('.exit-card');
        return exitCards.length > 0;
      },
      'Exits are loaded',
      MAX_WAIT_TIME,
      50
    );
    
    testController.reportCondition('Exits are loaded', hasExits);
    const exitCards = exitsGrid.querySelectorAll('.exit-card');
    testController.log(`[${testRunId}] Found ${exitCards.length} exit cards`);

    if (!hasExits) {
      overallResult = false;
    }

    testController.reportCondition('Exit panel basic functionality test completed', overallResult);
    testController.log(`[${testRunId}] Exit panel basic functionality test ${overallResult ? 'PASSED' : 'FAILED'}`);

  } catch (error) {
    testController.log(`[${testRunId}] ERROR: ${error.message}`);
    testController.reportCondition('Exit panel basic functionality test error-free', false);
    overallResult = false;
  }

  return overallResult;
}

const SHARED_NAMES_WORLD = './presets/procgen_maze/AP_3/AP_3_rules.json';

/**
 * Rooms that share an exit name each have their own card (exits-every-exit, ⚖ the maintainer 2026-12-25), and a click on
 * one goes through THAT room's exit. The card clicked is one the panel did not have while it listed exits by name: a later
 * room has an exit of the same name.
 */
export async function testExitPanelSharedExitNames(tc) {
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const gameState = getGameStateSingleton();
  const loopOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
  const restore = [];
  /** A control of a panel at `value` for this row, through its own event. */
  const control = (selector, key, value, event = 'change') => {
    const el = document.querySelector(selector);
    if (!el || el[key] === value) return;
    const old = el[key];
    const put = (v) => { el[key] = v; el.dispatchEvent(new Event(event, { bubbles: true })); };
    put(value);
    restore.push(() => put(old));
  };
  try {
    if (loopOn()) {
      tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
      tc.reportCondition('Loop mode is off', await tc.pollForCondition(() => !loopOn(), 'Loop mode off', MAX_WAIT_TIME, 50));
    }
    await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
    await ctx.setSetting('moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': 'now' } });
    await panelManager.ensurePanel(PANEL_ID);
    await tc.loadRulesFromFile(SHARED_NAMES_WORLD);
    control('#exit-search', 'value', '', 'input');
    control('#exit-sort-select', 'value', 'original');
    control('#exit-show-traversable', 'checked', true);
    control('#exit-show-non-traversable', 'checked', true);
    control('#show-all-regions', 'checked', false); // ticked, a click shows the region behind the exit

    const rules = await (await fetch(SHARED_NAMES_WORLD)).json();
    const exits = Object.entries(rules.regions['1']).flatMap(([room, region]) => (region.exits ?? [])
      .map((exit) => ({ room, name: exit.name, to: exit.connected_region })));
    const key = (e) => `${e.room} | ${e.name} | ${e.to}`;
    const cards = () => [...document.querySelectorAll('.exits-panel-container .exit-card[data-exit]')].map((el) => {
      const exit = JSON.parse(decodeURIComponent(el.dataset.exit));
      return { el, room: exit.parentRegion, name: exit.name, to: exit.connectedRegion, open: el.classList.contains('traversable') };
    });
    const wanted = exits.map(key).join('\n');
    await tc.pollForCondition(() => cards().map(key).join('\n') === wanted, 'a card for every exit', MAX_WAIT_TIME, 50);
    tc.assertEqual('the cards are the exits of the rules file, room by room', wanted, cards().map(key).join('\n'));

    const here = () => gameState.getCurrentRegion();
    const lost = (card) => exits.findLastIndex((e) => e.name === card.name) > exits.findIndex((e) => key(e) === key(card));
    const pick = () => cards().find((c) => c.open && lost(c) && c.to !== here());
    const card = await tc.pollForValue(pick, 'an open exit whose name a later room has too', MAX_WAIT_TIME, 50);
    tc.reportCondition(`an open exit whose name a later room has too (${card ? key(card) : 'none'})`, !!card);
    if (!card) return tc.getOverallResult();
    tc.reportCondition('another room\'s card of that name says something else', cards().some((c) => c.name === card.name && c.room !== card.room && c.to !== card.to));
    pick().el.click();
    await tc.pollForCondition(() => here() === card.to, `the move to ${card.to}`, MAX_WAIT_TIME, 50);
    tc.assertEqual('the click takes the player to that card\'s target', card.to, here());
  } catch (error) {
    tc.reportCondition(`error-free: ${error.message}`, false);
  } finally {
    for (const put of restore) put();
    await ctx.restoreSettings();
    if (typeof before === 'string' && before.startsWith('./presets/')) {
      try { await ctx.loadRulesPath(before); } catch (e) { tc.log(`could not reload ${before}: ${e.message}`); }
    }
    ctx.dispose();
  }
  return tc.getOverallResult();
}

// Register the tests
registerTest({
  id: 'test_library_exit_accessibility',
  name: 'Library Exit Accessibility Test',
  category: 'Exit Panel',
  testFunction: testLibraryExitAccessibility,
  //enabled: false,
  description: 'Verifies that the Library exit shows correct accessibility status, specifically testing the fix for region/location name conflicts.'
});

registerTest({
  id: 'test_exit_panel_basic',
  name: 'Exit Panel Basic Functionality',
  category: 'Exit Panel',
  testFunction: testExitPanelBasicFunctionality,
  //enabled: false,
  description: 'Tests basic functionality of the Exit Panel including UI elements and data loading.'
});

registerTest({
  id: 'exits-panel-shared-names',
  name: 'Exits panel: every exit of rooms that share an exit name',
  category: 'Exit Panel',
  testFunction: testExitPanelSharedExitNames,
  enabled: false,
  description: 'A generated maze world whose rooms share exit names: the panel has a card for every exit of the rules file, room by room, '
    + 'and a click on an open one whose name another room has too takes the player to its own target.'
});
