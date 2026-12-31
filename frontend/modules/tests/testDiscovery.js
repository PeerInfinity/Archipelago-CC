/**
 * Automatic test discovery system
 * Dynamically imports all test case files to trigger self-registration
 */

import {
  getAllRegisteredTests,
  getAllRegisteredCategories,
  getAllTestFunctions,
  getTestFunction,
  getRegistryStats,
} from './testRegistry.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('testDiscovery', message, ...data);
  } else {
    const consoleMethod =
      console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[testDiscovery] ${message}`, ...data);
  }
}

// List of test case files to import (this is the only manual part)
// Exported for the bundled-list check (scripts/build/bundledTestCases.js):
// init-bundled.js must import every one of these statically, or a bundled
// run silently lacks their rows.
export const TEST_CASE_FILES = [
  './testCases/coreTests.js',
  './testCases/locationPanelTests.js',
  './testCases/exitPanelTests.js',
  './testCases/regionPanelTests.js',
  './testCases/regionsWholeLevelsTests.js',
  './testCases/exitClickWalksTests.js',
  './testCases/regionGraphPanelTests.js',
  './testCases/regionMapTests.js',
  './testCases/loopsPanelTests.js',
  './testCases/eventsPanelTests.js',
  './testCases/pathAnalyzerTests.js',
  //'./testCases/gameStatePanelTests.js',
  './testCases/settingsPanelTests.js',
  './testCases/JSONPanelTests.js',
  './testCases/progressBarTests.js',
  './testCases/metaGamePanelTests.js',
  './testCases/iframe-baseTests.js',
  './testCases/window-baseTests.js',
  './testCases/timerTests.js',
  './testCases/multiclientTests.js',
  './testCases/spoilerTestPanelTests.js',
  './testCases/playbackBotTests.js',
  './testCases/panelClicksTests.js',
  './testCases/discoveryModeTests.js',
  './testCases/textAdventureWrapperTests.js',
  './testCases/flashSubstrateTests.js',
  './testCases/cloudberrySubstrateTests.js',
  './testCases/cloudberryLoopModeTests.js',
  './testCases/cloudberryBuildTests.js',
  './testCases/noiz2saSubstrateTests.js',
  './testCases/nesMazePanelTests.js',
  './testCases/nesMazeLoopModeTests.js',
  './testCases/mazeNesRecordingTests.js',
  './testCases/jtaSubstrateWrapperTests.js',
  './testCases/omsiSubstrateWrapperTests.js',
  './testCases/jtaBalanceTests.js',
  './testCases/jtaDatasetTests.js',
  './testCases/jtaScheduleTests.js',
  './testCases/omsiScheduleTests.js',
  './testCases/omsiUnlockTests.js',
  './testCases/omsiRegionSplitTests.js',
  './testCases/mazeConsumableTileTests.js',
  './testCases/newLoopResetsTests.js',
  './testCases/mazeTileArtTests.js',
  './testCases/mazeRoomPanelTests.js',
  './testCases/mazeThingTests.js',
  './testCases/mazeBlockModeTests.js',
  './testCases/manaDepletionFlagTests.js',
  './testCases/seedlingAtlasMazeTests.js',
  './testCases/mazeObstacleEventTests.js',
  './testCases/mazePanelPullTests.js',
  './testCases/mazeWalkStartTests.js',
  './testCases/mazeBlockWalkTests.js',
  './testCases/mazeLeaveEndsWalkTests.js',
  './testCases/mazeRecordLeftByPanelTests.js',
  './testCases/mazePlaybackExitTests.js',
  './testCases/mazeQueueSkipTests.js',
  './testCases/loopsSaysWhyTests.js',
  './testCases/mazeSavedQueuesTests.js',
  './testCases/mazeStepPriceTests.js',
  './testCases/seedlingMazeManaTests.js',
  './testCases/botLoopEventTests.js',
  './testCases/botWayBackTests.js',
  './testCases/botRestartPlainTests.js',
  './testCases/mazeBotMovedByPanelTests.js',
  './testCases/mazeCrossGateTests.js',
  './testCases/mazeQueueExploreTests.js',
  './testCases/repeatExploreEndsTests.js',
  './testCases/mazeWaysBackTests.js',
  './testCases/seedlingJsRuntimeTests.js',
  './testCases/taswBlockModeTests.js',
  './testCases/actionNodesTests.js',
  './testCases/actionNodesPanelTests.js',
  './testCases/actionNodesMysteryTests.js',
  './testCases/apworldEditorTests.js',
  './testCases/substrateRegistryPanelTests.js',
  './testCases/conceptLibraryPanelTests.js',
  './testCases/lorePanelTests.js',
  './testCases/procgenPipelineTests.js',
  './testCases/quickLaunchTests.js',
  // ⛓ S1 open-on-demand: after Quick Launch (both close and reopen panels, and put the layout back).
  './testCases/panelOpenOnDemandTests.js',
  // S3 welcome card: after open-on-demand (its buttons open panels the same way).
  './testCases/welcomeTests.js',
  // MYSTERY-MODE-1: child-app rows like open-on-demand's (they boot ?mode=mystery in iframes, host untouched).
  './testCases/mysteryModeTests.js',
  './testCases/miniPanelsTests.js',
  './testCases/manaStripTests.js',
  './testCases/manaRow2Tests.js',
  './testCases/gameCoverTests.js',
  './testCases/mazePauseTests.js',
  './testCases/queueNumbersTests.js',
  './testCases/queueMayNotFinishTests.js',
  './testCases/loopStatsPanelTests.js',
  './testCases/omsiExitQueueTests.js',
  './testCases/omsiKeepsTheLoopTests.js',
  './testCases/mazeDoorwayRowTests.js',
  './testCases/jtaTravelTests.js',
  './testCases/bouncePlayClockTests.js',
  './testCases/removedWayTests.js',
  './testCases/mapClickLoopTests.js',
  './testCases/namedExitTests.js',
  './testCases/smallRepairsTests.js',
  './testCases/queueGreyTests.js',
  './testCases/giftsKeptTests.js',
  './testCases/tutorialModeTests.js',
  './testCases/phoneMiniTests.js',
  './testCases/regionGraphHiddenTests.js',
  './testCases/loopsTabForWorldTests.js',
  './testCases/tutorialTests.js',
  './testCases/storagePanelTests.js',
  './testCases/ruleConverterTests.js',
  './testCases/mysteryBridgeTests.js',
  './testCases/mysteryPlaybackBotTests.js',
  './testCases/documentLibraryTests.js',
  // ⛓ lab-apworld-door-map: LAST on purpose. Its play rows leave a Flash game running (the held set), and a row
  // registered after them inherited that panel (CI 44950948937: seedling-js-runtime-generated-room). Last in the list
  // = last in every batch it shares, so it cannot change the state an existing row starts from.
  './testCases/labApworldDoorTests.js',
  // ⛓ document library B5: after the door rows, LAST for the same reason (its rows start games, and close them, J4).
  './testCases/labLibraryPlayTests.js',
  // ⛓ document library B6: the Lab sets list row, after B5's, LAST for the same reason (it starts a game and closes it, J4).
  './testCases/labSetsListTests.js',
  // ⛓ SC (the self-contained lab set): one lab rules.json alone plays, after B6's for the same reason (it starts a game and closes it, J4),
  //   and BEFORE the playthrough routes row, which stays LAST (it leaves a JS page on the vanilla map).
  './testCases/labSelfContainedTests.js',
  // ⛓ lab-editor-fold-documents: the Editor opens a lab rules.json folded (no game started), before the routes row.
  './testCases/labEditorFoldTests.js',
  // document library B4: the maze lab's writer, through the app's Lab sets list (after the lab door-set rows)
  './testCases/labMazeLibraryTests.js',
  './testCases/apworldSaveCheckTests.js',
  // ⛓ F7 lab-maze-hand-rules: the maze lab's Hand rule tool on its own database, after the lab door-set rows, before the routes row.
  './testCases/labMazeHandRuleTests.js',
  // ⛓ F4 lab-maze-strike-family: the maze lab's strike tools on their own database, after the hand-rule row, before the routes row.
  './testCases/labMazeStrikeTests.js',
  './testCases/labMazeMechanismTests.js',
  // ⛓ F6 lab-maze-hazards: the maze lab's tool for places where blocks sink, on its own database, after the mechanism rows.
  './testCases/labMazeHazardTests.js',
  // ⛓ lab-placed-items: a loaded room edited in the lab and then played, on its own database.
  './testCases/labPlacedItemsTests.js',
  './testCases/labMazeMovingHazardTests.js',
  './testCases/labNesChangedRoomsTests.js',
  './testCases/nesMazeMixedWorldTests.js',
  './testCases/labMazeErasedTests.js',
  './testCases/labMazeOwnWorkTests.js',
  './testCases/labMazeWorldReloadTests.js',
  './testCases/labMazeWrongRoomTests.js',
  './testCases/labMazeLastGapsTests.js',
  // ⛓ lab-maze-export-worker: the maze lab's export in its worker (REPORT pending → finished, Cancel), after the hand-rule row, before the routes row.
  './testCases/labMazeExportWorkerTests.js',
  // ⛓ document library B7: Edit ▸ close → "Play it" (starts a game and closes it, J4), before the routes row.
  './testCases/labEditPlayItTests.js',
  // ⛓ F3 lab-edit-version-lineage: Edit ▸ of a Lab sets version continues its lineage (after B7's row, before the routes row).
  './testCases/labEditVersionLineageTests.js',
  // ⛓ lab-edit-level-picker: the EDIT arm's level box (no game started), after F3's row, before the routes row.
  './testCases/labEditLevelPickerTests.js',
  './testCases/labSeedlingKeepWorkTests.js',
  './testCases/labSeedlingLastGapsTests.js',
  './testCases/labOpenRoomStaysTests.js',
  './testCases/labMazeWorldRoomTests.js',
  './testCases/labMazeRoomPageThingsTests.js',
  './testCases/labMazeRuleLockTests.js',
  // ⛓ region-tiles-solver-path: the playthrough routes row, LAST (it leaves a JS page on the vanilla map; see the file).
  './testCases/solverRouteTilesTests.js',
  //'./testCases/manualTests.js',
];

let discoveryComplete = false;
let discoveryPromise = null;

// Test files whose import threw ({ file, error }). A file that fails to import
// registers none of its rows, so the roster simply lacks them and every other
// signal stays green; testLogic publishes this list in
// __playwrightTestResults__.importFailures and app.spec.js fails the run on it.
let importFailures = [];

function recordImportFailure(file, error) {
  importFailures.push({
    file,
    error: `${error?.name || 'Error'}: ${error?.message ?? String(error)}`,
  });
}

/**
 * Test files that failed to import in this discovery (a copy).
 * @returns {Array<{file: string, error: string}>}
 */
export function getImportFailures() {
  return importFailures.map((failure) => ({ ...failure }));
}

/**
 * Discover and import all test files
 * This triggers their self-registration
 * @returns {Promise<void>}
 */
export async function discoverTests() {
  if (discoveryComplete) {
    log('info', '[TestDiscovery] Tests already discovered');
    return;
  }

  if (discoveryPromise) {
    log('info', '[TestDiscovery] Discovery already in progress, waiting...');
    return discoveryPromise;
  }

  // In bundled mode, test cases are pre-imported and self-registered
  // Just mark discovery complete without dynamic imports
  const hasBundledTests = typeof window !== 'undefined' && window.__BUNDLED_TEST_CASES__;
  if (hasBundledTests) {
    log('info', '[TestDiscovery] Using pre-bundled test cases (already registered)');
    discoveryComplete = true;

    // Log stats from registry
    const stats = getRegistryStats();
    log('info', `[TestDiscovery] Pre-bundled tests: ${stats.testCount} tests in ${stats.categoryCount} categories`);
    return;
  }

  log('info', '[TestDiscovery] Starting test discovery (dynamic imports)...');

  discoveryPromise = (async () => {
    // Import files sequentially to maintain order from TEST_CASE_FILES array
    for (const file of TEST_CASE_FILES) {
      try {
        log('info', `[TestDiscovery] Importing ${file}...`);
        await import(file);
        log('info', `[TestDiscovery] Successfully imported ${file}`);
      } catch (error) {
        log('error', `[TestDiscovery] Failed to import ${file}:`, error);
        recordImportFailure(file, error);
      }
    }

    discoveryComplete = true;

    const stats = getRegistryStats();
    log('info', '[TestDiscovery] Test discovery complete:', stats);

    return stats;
  })();

  return discoveryPromise;
}

/**
 * Get all discovered tests (after discovery is complete)
 * @returns {Array} Array of test definitions
 */
export function getDiscoveredTests() {
  if (!discoveryComplete) {
    log(
      'warn',
      '[TestDiscovery] Tests not yet discovered. Call discoverTests() first.'
    );
    return [];
  }

  return getAllRegisteredTests();
}

/**
 * Get all discovered categories (after discovery is complete)
 * @returns {Object} Categories object
 */
export function getDiscoveredCategories() {
  if (!discoveryComplete) {
    log(
      'warn',
      '[TestDiscovery] Tests not yet discovered. Call discoverTests() first.'
    );
    return {};
  }

  return getAllRegisteredCategories();
}

/**
 * Get all test functions (after discovery is complete)
 * @returns {Object} Object with functionName as key and function as value
 *
 * ⚠ Keyed by JS FUNCTION NAME — two test files defining same-named
 * functions collide in this map (the later registration wins both
 * slots). Prefer getDiscoveredTestFunctionById for running a test.
 */
export function getDiscoveredTestFunctions() {
  if (!discoveryComplete) {
    log(
      'warn',
      '[TestDiscovery] Tests not yet discovered. Call discoverTests() first.'
    );
    return {};
  }

  return getAllTestFunctions();
}

/**
 * Get one test's function by its registered id — the collision-proof
 * resolution path the runner uses. Returns null when the id is unknown
 * (or discovery hasn't run).
 */
export function getDiscoveredTestFunctionById(testId) {
  if (!discoveryComplete) {
    log(
      'warn',
      '[TestDiscovery] Tests not yet discovered. Call discoverTests() first.'
    );
    return null;
  }
  return getTestFunction(testId);
}

/**
 * Check if discovery is complete
 * @returns {boolean}
 */
export function isDiscoveryComplete() {
  return discoveryComplete;
}

/**
 * Force rediscovery (mainly for development/testing)
 */
export function forceRediscovery() {
  discoveryComplete = false;
  discoveryPromise = null;
  importFailures = [];
  log(
    'info',
    '[TestDiscovery] Forced rediscovery - next discoverTests() call will reimport files'
  );
}

/**
 * Manual test file registration
 * Allows adding test files without modifying this file
 * @param {string} filePath - Relative path to test file
 */
export async function registerTestFile(filePath) {
  try {
    log('info', `[TestDiscovery] Manually importing ${filePath}...`);
    await import(filePath);
    log('info', `[TestDiscovery] Successfully imported ${filePath}`);
  } catch (error) {
    log('error', `[TestDiscovery] Failed to import ${filePath}:`, error);
    recordImportFailure(filePath, error);
    throw error;
  }
}
