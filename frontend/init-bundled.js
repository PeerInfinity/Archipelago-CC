// init-bundled.js - Entry point for bundled mode
// This file statically imports all modules so they get included in the bundle.
// The original init.js uses dynamic imports which don't work well with bundling.

// Import profiler first to capture page load timing
import { profiler, autoEnableFromConfig } from './modules/shared/profiler.js';

// Auto-enable profiling from URL param or localStorage
autoEnableFromConfig();

// Start page load timing immediately
profiler.start('pageLoad');
profiler.start('pageLoad > coreImports');

// Import logger first and make it globally available before other imports
import logger from './app/core/loggerService.js';

// Configure logger with basic settings early
logger.configure({
  defaultLevel: 'WARN',
  moduleLevels: {},
});

// Make logger globally available
window.logger = logger;

// Import core singletons/managers
import panelManagerInstance from './app/core/panelManager.js';
import eventBus from './app/core/eventBus.js';
import settingsManager from './app/core/settingsManager.js';
import { centralRegistry } from './app/core/centralRegistry.js';
import EventDispatcher from './app/core/eventDispatcher.js';

// Make eventBus and centralRegistry globally available
window.eventBus = eventBus;
window.centralRegistry = centralRegistry;

// Register frontend as publisher for events it publishes
centralRegistry.registerEventBusPublisher('core', 'app:fullModeDataLoadedFromStorage');
centralRegistry.registerEventBusPublisher('core', 'module:stateChanged');
centralRegistry.registerEventBusPublisher('core', 'module:loaded');
centralRegistry.registerEventBusPublisher('core', 'module:loadFailed');
centralRegistry.registerEventBusPublisher('core', 'app:modesJsonLoaded');
centralRegistry.registerEventBusPublisher('core', 'app:readyForUiDataLoad');
centralRegistry.registerEventBusPublisher('core', 'layout:replaced');
centralRegistry.registerEventBusPublisher('core', 'app:activeModeDetermined');
centralRegistry.registerEventBusPublisher('core', 'uiHostRegistry:hostStatusChanged');
centralRegistry.registerEventBusPublisher('core', 'ui:activatePanel');
centralRegistry.registerEventBusPublisher('core', 'settings:changed');
centralRegistry.registerEventBusPublisher('panelManager', 'ui:panelManuallyClosed');
centralRegistry.registerEventBusPublisher('panelManager', 'ui:panelReady');

// Import layout libraries
import { GoldenLayout } from './libs/golden-layout/js/esm/golden-layout.js';
import mobileLayoutManager from './app/core/mobileLayoutManager.js';

// Import the main initialization orchestrator
import { initializeApplication } from './app/initialization/index.js';

// Import file loading UI utilities
import { incrementFileCounter, addFileError } from './app/initialization/fileLoadingUI.js';

// ============================================================================
// STATIC MODULE IMPORTS - These get bundled instead of dynamically loaded
// ============================================================================
import * as modulesModule from './modules/modules/index.js';
import * as quickLaunchModule from './modules/quickLaunch/index.js';
import * as mobileLayoutModule from './modules/mobileLayout/index.js';
import * as miniPanelsModule from './modules/miniPanels/index.js';
import * as checksPanelModule from './modules/checksPanel/index.js';
import * as manaPanelModule from './modules/manaPanel/index.js';
import * as tutorialsModule from './modules/tutorials/index.js';
import * as welcomeModule from './modules/welcome/index.js';
import * as jsonModule from './modules/json/index.js';
import * as storagePanelModule from './modules/storagePanel/index.js';
import * as eventsModule from './modules/events/index.js';
import * as stateManagerModule from './modules/stateManager/index.js';
import * as clientModule from './modules/client/index.js';
import * as inventoryModule from './modules/inventory/index.js';
import * as editorCoreModule from './modules/editorCore/index.js';
import * as editorModule from './modules/editor/index.js';
import * as editorCodeMirror6Module from './modules/editorCodeMirror6/index.js';
import * as settingsModule from './modules/settings/index.js';
import * as optionsPanelModule from './modules/optionsPanel/index.js';
import * as commonUIModule from './modules/commonUI/index.js';
import * as locationsModule from './modules/locations/index.js';
import * as exitsModule from './modules/exits/index.js';
import * as pathAnalyzerModule from './modules/pathAnalyzer/index.js';
import * as pathAnalyzerPanelModule from './modules/pathAnalyzerPanel/index.js';
import * as regionsModule from './modules/regions/index.js';
import * as helpersModule from './modules/helpers/index.js';
import * as dungeonsModule from './modules/dungeons/index.js';
import * as regionGraphModule from './modules/regionGraph/index.js';
import * as regionMapModule from './modules/regionMap/index.js';
import * as discoveryModule from './modules/discovery/index.js';
import * as discoveryPanelModule from './modules/discoveryPanel/index.js';
import * as gameStateModule from './modules/gameState/index.js';
import * as gameStatePanelModule from './modules/gameStatePanel/index.js';
import * as loopsModule from './modules/loops/index.js';
import * as loopStatsModule from './modules/loopStats/index.js';
import * as loopsCostDebuggerModule from './modules/loopsCostDebugger/index.js';
import * as presetsModule from './modules/presets/index.js';
import * as spoilerTestModule from './modules/spoilerTest/index.js';
import * as sphereStateModule from './modules/sphereState/index.js';
import * as spoilerChecklistModule from './modules/spoilerChecklist/index.js';
import * as testsModule from './modules/tests/index.js';
import * as progressBarModule from './modules/progressBar/index.js';
import * as progressBarPanelModule from './modules/progressBarPanel/index.js';
import * as metaGameModule from './modules/metaGame/index.js';
import * as metaGamePanelModule from './modules/metaGamePanel/index.js';
import * as flashPanelModule from './modules/flashPanel/index.js';
import * as swfRecompilerPanelModule from './modules/swfRecompilerPanel/index.js';
import * as tileMapAnalyzerModule from './modules/tileMapAnalyzer/index.js';
import * as regionMarkingToolModule from './modules/regionMarkingTool/index.js';
import * as iframeAdapterModule from './modules/iframeAdapter/index.js';
import * as iframePanelModule from './modules/iframePanel/index.js';
import * as iframeManagerPanelModule from './modules/iframeManagerPanel/index.js';
import * as windowAdapterModule from './modules/windowAdapter/index.js';
import * as windowPanelModule from './modules/windowPanel/index.js';
import * as windowManagerPanelModule from './modules/windowManagerPanel/index.js';
import * as ruleConverterModule from './modules/ruleConverter/index.js';
import * as jtaGameDataPanelModule from './modules/jtaGameDataPanel/index.js';
import * as jtaCostDebuggerModule from './modules/jtaCostDebugger/index.js';
import * as proofQueueModule from './modules/proofQueue/index.js';
import * as proofGraphModule from './modules/proofGraph/index.js';
import * as jtaQueueEngineModule from './modules/jtaQueueEngine/index.js';
import * as jtaActionQueueModule from './modules/jtaActionQueue/index.js';
import * as jtaArchipelagoModule from './modules/jtaArchipelago/index.js';
import * as mysteryArchipelagoModule from './modules/mysteryArchipelago/index.js';
import * as vibeCodingSimModule from './modules/vibeCodingSim/index.js';
import * as apcalcModule from './modules/apcalc/index.js';
import * as apcalcGeneratorModule from './modules/apcalcGenerator/index.js';
import * as apworldEditorModule from './modules/apworldEditor/index.js';
import * as mazeRoomModule from './modules/mazeRoom/index.js';
import * as procgenLabModule from './modules/procgenLab/index.js';
import * as mazeProcgenLabPanelModule from './modules/mazeProcgenLabPanel/index.js';
import * as seedlingProcgenLabPanelModule from './modules/seedlingProcgenLabPanel/index.js';
import * as substrateRegistryPanelModule from './modules/substrateRegistryPanel/index.js';
import * as conceptLibraryPanelModule from './modules/conceptLibraryPanel/index.js';
import * as lorePanelModule from './modules/lorePanel/index.js';
import * as procgenPipelineModule from './modules/procgenPipeline/index.js';
import * as procgenPlayerModule from './modules/procgenPlayer/index.js';
import * as menuPanelModule from './modules/menuPanel/index.js';
import * as resourceChannelsModule from './modules/resourceChannels/index.js';
import * as textAdventureSubstrateWrapperModule from './modules/textAdventureSubstrateWrapper/index.js';
import * as actionNodesModule from './modules/actionNodes/index.js';
import * as jtaSubstrateWrapperModule from './modules/jtaSubstrateWrapper/index.js';
import * as omsiSubstrateWrapperModule from './modules/omsiSubstrateWrapper/index.js';
import * as jtaBalanceModule from './modules/jtaBalance/index.js';
import * as flashSubstrateModule from './modules/flashSubstrate/index.js';
import * as bounceDemoModule from './modules/bounceDemo/index.js';
import * as cloudberryDemoModule from './modules/cloudberryDemo/index.js';
import * as noiz2saSubstrateModule from './modules/noiz2saSubstrate/index.js';
import * as bounceRegionEditorModule from './modules/bounceRegionEditor/index.js';
import * as playbackBotModule from './modules/playbackBot/index.js';

// ============================================================================
// STATIC TEST CASE IMPORTS - These get bundled and self-register on import.
// The SAME files, in the same order, as TEST_CASE_FILES in
// modules/tests/testDiscovery.js (bundledTestCases.test.js fails on drift).
// ============================================================================
import './modules/tests/testCases/coreTests.js';
import './modules/tests/testCases/locationPanelTests.js';
import './modules/tests/testCases/exitPanelTests.js';
import './modules/tests/testCases/regionPanelTests.js';
import './modules/tests/testCases/regionsWholeLevelsTests.js';
import './modules/tests/testCases/exitClickWalksTests.js';
import './modules/tests/testCases/regionGraphPanelTests.js';
import './modules/tests/testCases/regionMapTests.js';
import './modules/tests/testCases/loopsPanelTests.js';
import './modules/tests/testCases/eventsPanelTests.js';
import './modules/tests/testCases/pathAnalyzerTests.js';
import './modules/tests/testCases/settingsPanelTests.js';
import './modules/tests/testCases/JSONPanelTests.js';
import './modules/tests/testCases/progressBarTests.js';
import './modules/tests/testCases/metaGamePanelTests.js';
import './modules/tests/testCases/iframe-baseTests.js';
import './modules/tests/testCases/window-baseTests.js';
import './modules/tests/testCases/timerTests.js';
import './modules/tests/testCases/multiclientTests.js';
import './modules/tests/testCases/spoilerTestPanelTests.js';
import './modules/tests/testCases/playbackBotTests.js';
import './modules/tests/testCases/panelClicksTests.js';
import './modules/tests/testCases/discoveryModeTests.js';
import './modules/tests/testCases/textAdventureWrapperTests.js';
import './modules/tests/testCases/flashSubstrateTests.js';
import './modules/tests/testCases/cloudberrySubstrateTests.js';
import './modules/tests/testCases/cloudberryLoopModeTests.js';
import './modules/tests/testCases/cloudberryBuildTests.js';
import './modules/tests/testCases/noiz2saSubstrateTests.js';
import './modules/tests/testCases/nesMazePanelTests.js';
import './modules/tests/testCases/nesMazeLoopModeTests.js';
import './modules/tests/testCases/mazeNesRecordingTests.js';
import './modules/tests/testCases/jtaSubstrateWrapperTests.js';
import './modules/tests/testCases/omsiSubstrateWrapperTests.js';
import './modules/tests/testCases/jtaBalanceTests.js';
import './modules/tests/testCases/jtaDatasetTests.js';
import './modules/tests/testCases/jtaScheduleTests.js';
import './modules/tests/testCases/omsiScheduleTests.js';
import './modules/tests/testCases/omsiUnlockTests.js';
import './modules/tests/testCases/omsiRegionSplitTests.js';
import './modules/tests/testCases/mazeConsumableTileTests.js';
import './modules/tests/testCases/newLoopResetsTests.js';
import './modules/tests/testCases/mazeTileArtTests.js';
import './modules/tests/testCases/mazeRoomPanelTests.js';
import './modules/tests/testCases/mazeThingTests.js';
import './modules/tests/testCases/mazeBlockModeTests.js';
import './modules/tests/testCases/manaDepletionFlagTests.js';
import './modules/tests/testCases/seedlingAtlasMazeTests.js';
import './modules/tests/testCases/mazeObstacleEventTests.js';
import './modules/tests/testCases/mazePanelPullTests.js';
import './modules/tests/testCases/mazeWalkStartTests.js';
import './modules/tests/testCases/mazeBlockWalkTests.js';
import './modules/tests/testCases/mazeLeaveEndsWalkTests.js';
import './modules/tests/testCases/mazeRecordLeftByPanelTests.js';
import './modules/tests/testCases/mazePlaybackExitTests.js';
import './modules/tests/testCases/mazeQueueSkipTests.js';
import './modules/tests/testCases/loopsSaysWhyTests.js';
import './modules/tests/testCases/mazeSavedQueuesTests.js';
import './modules/tests/testCases/mazeStepPriceTests.js';
import './modules/tests/testCases/seedlingMazeManaTests.js';
import './modules/tests/testCases/botLoopEventTests.js';
import './modules/tests/testCases/botWayBackTests.js';
import './modules/tests/testCases/botRestartPlainTests.js';
import './modules/tests/testCases/mazeBotMovedByPanelTests.js';
import './modules/tests/testCases/mazeCrossGateTests.js';
import './modules/tests/testCases/mazeQueueExploreTests.js';
import './modules/tests/testCases/repeatExploreEndsTests.js';
import './modules/tests/testCases/mazeWaysBackTests.js';
import './modules/tests/testCases/seedlingJsRuntimeTests.js';
import './modules/tests/testCases/taswBlockModeTests.js';
import './modules/tests/testCases/actionNodesTests.js';
import './modules/tests/testCases/actionNodesPanelTests.js';
import './modules/tests/testCases/actionNodesMysteryTests.js';
import './modules/tests/testCases/apworldEditorTests.js';
import './modules/tests/testCases/substrateRegistryPanelTests.js';
import './modules/tests/testCases/conceptLibraryPanelTests.js';
import './modules/tests/testCases/lorePanelTests.js';
import './modules/tests/testCases/procgenPipelineTests.js';
import './modules/tests/testCases/quickLaunchTests.js';
import './modules/tests/testCases/panelOpenOnDemandTests.js';
import './modules/tests/testCases/welcomeTests.js';
import './modules/tests/testCases/mysteryModeTests.js';
import './modules/tests/testCases/miniPanelsTests.js';
import './modules/tests/testCases/manaStripTests.js';
import './modules/tests/testCases/manaRow2Tests.js';
import './modules/tests/testCases/gameCoverTests.js';
import './modules/tests/testCases/mazePauseTests.js';
import './modules/tests/testCases/queueNumbersTests.js';
import './modules/tests/testCases/queueMayNotFinishTests.js';
import './modules/tests/testCases/loopStatsPanelTests.js';
import './modules/tests/testCases/omsiExitQueueTests.js';
import './modules/tests/testCases/omsiKeepsTheLoopTests.js';
import './modules/tests/testCases/mazeDoorwayRowTests.js';
import './modules/tests/testCases/jtaTravelTests.js';
import './modules/tests/testCases/bouncePlayClockTests.js';
import './modules/tests/testCases/removedWayTests.js';
import './modules/tests/testCases/mapClickLoopTests.js';
import './modules/tests/testCases/namedExitTests.js';
import './modules/tests/testCases/smallRepairsTests.js';
import './modules/tests/testCases/queueGreyTests.js';
import './modules/tests/testCases/giftsKeptTests.js';
import './modules/tests/testCases/tutorialModeTests.js';
import './modules/tests/testCases/phoneMiniTests.js';
import './modules/tests/testCases/regionGraphHiddenTests.js';
import './modules/tests/testCases/loopsTabForWorldTests.js';
import './modules/tests/testCases/tutorialTests.js';
import './modules/tests/testCases/storagePanelTests.js';
import './modules/tests/testCases/ruleConverterTests.js';
import './modules/tests/testCases/mysteryBridgeTests.js';
import './modules/tests/testCases/mysteryPlaybackBotTests.js';
import './modules/tests/testCases/documentLibraryTests.js';
import './modules/tests/testCases/labApworldDoorTests.js';
import './modules/tests/testCases/labLibraryPlayTests.js';
import './modules/tests/testCases/labSetsListTests.js';
import './modules/tests/testCases/labSelfContainedTests.js';
import './modules/tests/testCases/labEditorFoldTests.js';
import './modules/tests/testCases/labMazeLibraryTests.js';
import './modules/tests/testCases/apworldSaveCheckTests.js';
import './modules/tests/testCases/labMazeHandRuleTests.js';
import './modules/tests/testCases/labMazeStrikeTests.js';
import './modules/tests/testCases/labMazeMechanismTests.js';
import './modules/tests/testCases/labMazeHazardTests.js';
import './modules/tests/testCases/labPlacedItemsTests.js';
import './modules/tests/testCases/labMazeMovingHazardTests.js';
import './modules/tests/testCases/labNesChangedRoomsTests.js';
import './modules/tests/testCases/nesMazeMixedWorldTests.js';
import './modules/tests/testCases/labMazeErasedTests.js';
import './modules/tests/testCases/labMazeOwnWorkTests.js';
import './modules/tests/testCases/labMazeWorldReloadTests.js';
import './modules/tests/testCases/labMazeWrongRoomTests.js';
import './modules/tests/testCases/labMazeLastGapsTests.js';
import './modules/tests/testCases/labMazeExportWorkerTests.js';
import './modules/tests/testCases/labEditPlayItTests.js';
import './modules/tests/testCases/labEditVersionLineageTests.js';
import './modules/tests/testCases/labEditLevelPickerTests.js';
import './modules/tests/testCases/labSeedlingKeepWorkTests.js';
import './modules/tests/testCases/labSeedlingLastGapsTests.js';
import './modules/tests/testCases/labOpenRoomStaysTests.js';
import './modules/tests/testCases/labMazeWorldRoomTests.js';
import './modules/tests/testCases/labMazeRoomPageThingsTests.js';
import './modules/tests/testCases/labMazeRuleLockTests.js';
import './modules/tests/testCases/solverRouteTilesTests.js';

// Signal that test cases have been pre-imported
window.__BUNDLED_TEST_CASES__ = true;

// Map of pre-imported modules for the bundled loader
const BUNDLED_MODULES = {
  modules: modulesModule,
  quickLaunch: quickLaunchModule,
  mobileLayout: mobileLayoutModule,
  miniPanels: miniPanelsModule,
  checksPanel: checksPanelModule,
  manaPanel: manaPanelModule,
  tutorials: tutorialsModule,
  welcome: welcomeModule,
  json: jsonModule,
  storagePanel: storagePanelModule,
  events: eventsModule,
  stateManager: stateManagerModule,
  client: clientModule,
  inventory: inventoryModule,
  editorCore: editorCoreModule,
  editor: editorModule,
  editorCodeMirror6: editorCodeMirror6Module,
  settings: settingsModule,
  optionsPanel: optionsPanelModule,
  commonUI: commonUIModule,
  locations: locationsModule,
  exits: exitsModule,
  pathAnalyzer: pathAnalyzerModule,
  pathAnalyzerPanel: pathAnalyzerPanelModule,
  regions: regionsModule,
  helpers: helpersModule,
  dungeons: dungeonsModule,
  regionGraph: regionGraphModule,
  regionMap: regionMapModule,
  discovery: discoveryModule,
  discoveryPanel: discoveryPanelModule,
  gameState: gameStateModule,
  gameStatePanel: gameStatePanelModule,
  loops: loopsModule,
  loopStats: loopStatsModule,
  loopsCostDebugger: loopsCostDebuggerModule,
  presets: presetsModule,
  spoilerTest: spoilerTestModule,
  sphereState: sphereStateModule,
  spoilerChecklist: spoilerChecklistModule,
  tests: testsModule,
  progressBar: progressBarModule,
  progressBarPanel: progressBarPanelModule,
  metaGame: metaGameModule,
  metaGamePanel: metaGamePanelModule,
  flashPanel: flashPanelModule,
  swfRecompilerPanel: swfRecompilerPanelModule,
  tileMapAnalyzer: tileMapAnalyzerModule,
  regionMarkingTool: regionMarkingToolModule,
  iframeAdapter: iframeAdapterModule,
  iframePanel: iframePanelModule,
  iframeManagerPanel: iframeManagerPanelModule,
  windowAdapter: windowAdapterModule,
  windowPanel: windowPanelModule,
  windowManagerPanel: windowManagerPanelModule,
  ruleConverter: ruleConverterModule,
  jtaGameDataPanel: jtaGameDataPanelModule,
  jtaCostDebugger: jtaCostDebuggerModule,
  proofQueue: proofQueueModule,
  proofGraph: proofGraphModule,
  jtaQueueEngine: jtaQueueEngineModule,
  jtaActionQueue: jtaActionQueueModule,
  jtaArchipelago: jtaArchipelagoModule,
  mysteryArchipelago: mysteryArchipelagoModule,
  vibeCodingSim: vibeCodingSimModule,
  apcalc: apcalcModule,
  apcalcGenerator: apcalcGeneratorModule,
  apworldEditor: apworldEditorModule,
  mazeRoom: mazeRoomModule,
  procgenLab: procgenLabModule,
  mazeProcgenLabPanel: mazeProcgenLabPanelModule,
  seedlingProcgenLabPanel: seedlingProcgenLabPanelModule,
  substrateRegistryPanel: substrateRegistryPanelModule,
  conceptLibraryPanel: conceptLibraryPanelModule,
  lorePanel: lorePanelModule,
  procgenPipeline: procgenPipelineModule,
  procgenPlayer: procgenPlayerModule,
  menuPanel: menuPanelModule,
  resourceChannels: resourceChannelsModule,
  textAdventureSubstrateWrapper: textAdventureSubstrateWrapperModule,
  actionNodes: actionNodesModule,
  jtaSubstrateWrapper: jtaSubstrateWrapperModule,
  omsiSubstrateWrapper: omsiSubstrateWrapperModule,
  jtaBalance: jtaBalanceModule,
  flashSubstrate: flashSubstrateModule,
  bounceDemo: bounceDemoModule,
  cloudberryDemo: cloudberryDemoModule,
  noiz2saSubstrate: noiz2saSubstrateModule,
  bounceRegionEditor: bounceRegionEditorModule,
  playbackBot: playbackBotModule,
};

// Make bundled modules available globally for the module loader
window.__BUNDLED_MODULES__ = BUNDLED_MODULES;

// End core imports timing
profiler.end('coreImports');

// Helper function for logging with fallback
function log(level, message, ...data) {
  const prefix = `[Init - ${level.toUpperCase()}]`;
  switch (level) {
    case 'error':
      console.error(prefix, message, ...data);
      break;
    case 'warn':
      console.warn(prefix, message, ...data);
      break;
    case 'info':
      console.info(prefix, message, ...data);
      break;
    case 'debug':
    case 'verbose':
      console.debug(prefix, message, ...data);
      break;
    default:
      console.log(prefix, message, ...data);
  }
}

/**
 * Fetches JSON from a URL and tracks file loading
 */
async function fetchJson(url, errorMessage) {
  const fileName = url.split('/').pop() || url;

  try {
    // Use cache: 'reload' to validate with server (allows 304 Not Modified)
    // Use cache: 'no-store' when ?nocache=1 is in URL (completely bypasses cache for testing)
    const noCache = new URLSearchParams(window.location.search).has('nocache');
    const response = await fetch(url, { cache: noCache ? 'no-store' : 'reload' });
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const result = await response.json();
    incrementFileCounter(fileName, logger);
    return result;
  } catch (error) {
    logger.error('init', `${errorMessage}: ${url}`, error);
    addFileError(fileName, logger);
    return null;
  }
}

// Start the initialization process
profiler.start('pageLoad > initializeApplication');
initializeApplication({
  logger,
  eventBus,
  settingsManager,
  centralRegistry,
  EventDispatcher,
  panelManagerInstance,
  mobileLayoutManager,
  GoldenLayout,
  fetchJson,
  log,
  profiler,
  bundledModules: BUNDLED_MODULES, // Pass pre-imported modules
}).then(() => {
  profiler.end('initializeApplication');
  profiler.end('pageLoad');
  if (profiler.enabled) {
    console.log(profiler.report());
  }
}).catch((error) => {
  console.error('[Init] CRITICAL: Application initialization failed:', error);
  log('error', 'Application initialization failed. Check console for details.', error);

  // Try to show error in loading screen
  const loadingScreen = document.getElementById('loading-screen');
  if (loadingScreen) {
    const errorDiv = document.createElement('div');
    errorDiv.style.cssText = 'color: red; padding: 20px; text-align: center;';
    errorDiv.innerHTML = `
      <h2>Initialization Failed</h2>
      <p>${error.message || 'Unknown error'}</p>
      <p>Check the console for more details.</p>
    `;
    loadingScreen.appendChild(errorDiv);
  }
});
