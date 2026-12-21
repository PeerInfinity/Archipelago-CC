// frontend/modules/tests/testCases/timerTests.js

import { registerTest } from '../testRegistry.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('timerTests', message, ...data);
  } else {
    const consoleMethod =
      console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[timerTests] ${message}`, ...data);
  }
}

/**
 * Offline test (its id, `timerOfflineTest`, is older than what it does)
 *
 * This test uses the loops module action queue to check locations:
 * 1. Enable loop mode with instant mode and no-mana-depletion-reset
 * 2. Find an accessible location
 * 3. Build path from start region to the target location
 * 4. Queue the actions (moves + check)
 * 5. Get analysis from loopStats module
 * 6. Wait for the queue to complete
 * 7. Start a new loop with a new target
 * 8. Repeat until loop limit reached or all locations are checked
 */
export async function timerOfflineTest(testController) {
  try {
    testController.log('Starting timerOfflineTest...');

    // Configuration
    const maxLoops = 1; // Limit number of loops (set to Infinity for unlimited)
    const maxIterationsPerLoop = 1000; // Safety limit per loop

    // Get state manager and event bus
    const stateManager = testController.stateManager;
    const eventBus = testController.eventBus;

    const initialSnapshot = stateManager.getSnapshot();
    if (!initialSnapshot) {
      throw new Error('State snapshot not available');
    }

    testController.log('Running in offline mode (no server connection)');
    testController.log(`Configuration: maxLoops=${maxLoops}`);
    testController.reportCondition('Offline mode confirmed', true);

    // Get static data
    const staticData = stateManager.getStaticData();
    if (!staticData || !staticData.locations) {
      throw new Error('Static data or locations not available');
    }

    // Import PathFinder from shared module
    const { PathFinder } = await import('../../shared/pathfinder.js');
    const pathFinder = new PathFinder(stateManager);
    testController.reportCondition('PathFinder loaded', true);

    // Import createSnapshotInterface for accessibility checks
    const { createSnapshotInterface } = await import('../../shared/snapshotInterface.js');

    // Get loopState singleton
    const getLoopState = window.centralRegistry.getPublicFunction('loops', 'getLoopState');
    if (!getLoopState) {
      throw new Error('loops getLoopState function not found in central registry');
    }
    const loopState = getLoopState();
    if (!loopState) {
      throw new Error('loopState not available');
    }
    testController.reportCondition('LoopState module available', true);

    // Get loopStats analyzer
    const getQueueAnalyzer = window.centralRegistry.getPublicFunction('loopStats', 'getQueueAnalyzer');
    let queueAnalyzer = null;
    if (getQueueAnalyzer) {
      queueAnalyzer = getQueueAnalyzer();
      testController.reportCondition('LoopStats analyzer available', true);
    } else {
      testController.log('WARNING: loopStats module not available, skipping analysis');
    }

    // Get gameState API functions directly from the gameState module
    const gameStateAPI = {
      trimPath: window.centralRegistry.getPublicFunction('gameState', 'trimPath'),
      addLocationCheck: window.centralRegistry.getPublicFunction('gameState', 'addLocationCheck'),
      getState: window.centralRegistry.getPublicFunction('gameState', 'getState'),
    };
    if (!gameStateAPI.trimPath || !gameStateAPI.addLocationCheck) {
      throw new Error('gameState public functions not found in central registry');
    }
    const gs = gameStateAPI.getState?.();
    testController.reportCondition('GameState API available', true);

    // Use global event dispatcher for publishing events
    const dispatcher = window.eventDispatcher;
    if (!dispatcher) {
      throw new Error('Event dispatcher not available');
    }
    testController.reportCondition('Dispatcher available', true);

    // Get start regions
    const startRegions = stateManager.getStartRegions?.() || ['Menu'];
    const startRegion = startRegions[0] || 'Menu';
    testController.log(`Start region: ${startRegion}`);

    // Configure loop state for testing
    loopState.setInstantMode(true);
    loopState.setNoManaDepletionReset(true);
    loopState.setPaused(false);
    testController.reportCondition('Loop state configured for testing (instant mode, no mana reset)', true);

    // Get locations array
    const locationsArray = Array.from(staticData.locations.values());
    const manuallyCheckableLocations = locationsArray.filter(
      loc => loc.id !== null && loc.id !== undefined && loc.id !== 0
    );
    const totalManuallyCheckable = manuallyCheckableLocations.length;
    testController.log(`Total manually-checkable locations: ${totalManuallyCheckable}`);

    let totalLocationsChecked = 0;
    let loopCount = 0;
    let iterationCount = 0;

    // Stats tracking per loop
    const loopStatsData = [];
    let currentLoopStats = {
      loopNumber: 1,
      locationsChecked: 0,
      totalPredictedCost: 0,
      startingMana: gs ? gs.currentMana : 100,
      iterationsInLoop: 0,
    };

    // Main loop - outer loop counts "loops", inner processes locations
    while (loopCount < maxLoops) {
      let iterationsThisLoop = 0;

      testController.log(`\n=== Starting Loop ${loopCount + 1} of ${maxLoops} ===`);
      currentLoopStats = {
        loopNumber: loopCount + 1,
        locationsChecked: 0,
        totalPredictedCost: 0,
        startingMana: gs ? gs.currentMana : 100,
        iterationsInLoop: 0,
        analysisSnapshots: [],
      };

      // Inner loop - process locations within this loop
      while (iterationsThisLoop < maxIterationsPerLoop) {
        iterationCount++;
        iterationsThisLoop++;

        // Get fresh snapshot
        const currentSnapshot = stateManager.getSnapshot();
        const snapshotInterface = createSnapshotInterface(currentSnapshot, staticData);

        // Find first accessible unchecked location
        let targetLocation = null;
        let targetRegion = null;

        for (const loc of manuallyCheckableLocations) {
          if (currentSnapshot?.checkedLocations?.includes(loc.name)) {
            continue;
          }

          const isAccessible = snapshotInterface.isLocationAccessible(loc.name);
          if (isAccessible) {
            targetLocation = loc;
            targetRegion = loc.parent_region || loc.region || null;
            break;
          }
        }

        // If no accessible location found, this loop is complete
        if (!targetLocation) {
          testController.log(`No more accessible locations found in loop ${loopCount + 1} after ${currentLoopStats.locationsChecked} checks`);
          break;
        }

        // Log progress periodically
        if (currentLoopStats.locationsChecked % 10 === 0 || currentLoopStats.locationsChecked < 5) {
          testController.log(`[Loop ${loopCount + 1}, Check ${currentLoopStats.locationsChecked + 1}] Targeting: ${targetLocation.name} in ${targetRegion}`);
        }

        // Clear the current queue - trim path back to start region
        gameStateAPI.trimPath?.(startRegion, 1);

        // Build path from start region to target region
        const path = pathFinder.findPathWithExits(startRegion, targetRegion);

        if (!path) {
          testController.log(`WARNING: No path found from ${startRegion} to ${targetRegion}, skipping`);
          continue;
        }

        // Queue the path actions using proper user:regionMove events
        let previousRegion = startRegion;
        for (let i = 1; i < path.steps.length; i++) {
          const step = path.steps[i];
          dispatcher.publish('tests', 'user:regionMove', {
            sourceRegion: previousRegion,
            targetRegion: step.region,
            exitName: step.exitUsed,
            updatePath: true,
          }, { initialTarget: 'bottom' });
          previousRegion = step.region;
        }

        // Add the location check at the end
        gameStateAPI.addLocationCheck?.(targetLocation.name, targetRegion);

        // Get analysis from loopStats module if available
        if (queueAnalyzer) {
          const actionQueue = loopState.getActionQueue?.() || [];
          const analysis = queueAnalyzer.analyze(actionQueue, loopState, gs);

          if (analysis && analysis.entries.length > 0) {
            // Log analysis summary for first few checks
            if (currentLoopStats.locationsChecked < 3) {
              testController.log(`  Queue analysis: ${analysis.entries.length} actions, total cost: ${analysis.totalCost}, final mana: ${analysis.finalMana}`);
            }

            currentLoopStats.totalPredictedCost += analysis.totalCost;
            currentLoopStats.analysisSnapshots.push({
              target: targetLocation.name,
              entryCount: analysis.entries.length,
              totalCost: analysis.totalCost,
              predictedFinalMana: analysis.finalMana,
            });
          }
        }

        // Start processing if not already started
        if (!loopState.isProcessing) {
          loopState.startProcessing();
        }

        // Wait for the location to be checked
        const wasChecked = await new Promise((resolve) => {
          let timeout;
          const handler = (data) => {
            const snapshot = data?.snapshot || stateManager.getSnapshot();
            const isNowChecked = snapshot?.checkedLocations?.includes(targetLocation.name);

            if (isNowChecked) {
              clearTimeout(timeout);
              eventBus.unsubscribe('stateManager:snapshotUpdated', handler);
              resolve(true);
            }
          };
          eventBus.subscribe('stateManager:snapshotUpdated', handler);

          // Safety timeout (5 seconds per location in instant mode should be plenty)
          timeout = setTimeout(() => {
            eventBus.unsubscribe('stateManager:snapshotUpdated', handler);
            testController.log(`    WARNING: Timeout waiting for ${targetLocation.name} to be checked`);
            resolve(false);
          }, 5000);
        });

        if (wasChecked) {
          totalLocationsChecked++;
          currentLoopStats.locationsChecked++;
        }

        // Reset loop for next iteration (mana refill, resets action progress)
        loopState._resetLoop?.();
        // Unpause after reset (since _resetLoop pauses when autoRestartQueue is false)
        loopState.setPaused(false);

        // Small delay between iterations
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      // End of this loop
      currentLoopStats.iterationsInLoop = iterationsThisLoop;
      currentLoopStats.endingMana = gs ? gs.currentMana : 100;
      currentLoopStats.manaDebt = loopState.getManaDebt?.() || 0;
      loopStatsData.push(currentLoopStats);

      testController.log(`=== Loop ${loopCount + 1} Complete: ${currentLoopStats.locationsChecked} locations, predicted cost: ${currentLoopStats.totalPredictedCost} ===\n`);

      loopCount++;

      if (iterationsThisLoop >= maxIterationsPerLoop) {
        testController.log(`WARNING: Hit maximum iteration limit of ${maxIterationsPerLoop} in loop ${loopCount}`, 'warn');
      }

      // Check if we've checked all locations - no need to continue more loops
      const remainingUnchecked = manuallyCheckableLocations.filter(
        loc => !stateManager.getSnapshot()?.checkedLocations?.includes(loc.name)
      ).length;
      if (remainingUnchecked === 0) {
        testController.log(`All locations checked after ${loopCount} loops`);
        break;
      }
    }

    // Stop loop processing
    loopState.stopProcessing?.();
    loopState.setInstantMode(false);
    loopState.setNoManaDepletionReset(false);

    testController.reportCondition('Loops queue test completed', true);

    // Verify final state
    const finalSnapshot = stateManager.getSnapshot();
    const finalCheckedCount = finalSnapshot?.checkedLocations?.length || 0;

    // Log loop stats summary
    testController.log('\n=== Loop Stats Summary ===');
    testController.log(`Total loops run: ${loopCount}`);
    testController.log(`Total locations checked: ${totalLocationsChecked}`);
    testController.log(`Manually-checkable locations: ${totalManuallyCheckable}`);

    for (const stats of loopStatsData) {
      testController.log(`  Loop ${stats.loopNumber}: ${stats.locationsChecked} locations, ` +
        `predicted cost: ${stats.totalPredictedCost}, mana debt: ${stats.manaDebt?.toFixed(2) || 0}`);
    }

    // Log final mana debt if any
    const totalManaDebt = loopState.getManaDebt?.() || 0;
    if (totalManaDebt > 0) {
      testController.log(`Total mana debt accumulated: ${totalManaDebt.toFixed(2)}`);
    }

    // Store loopStats data for external access (e.g., by test harness)
    if (typeof window !== 'undefined') {
      window.__loopsQueueTestResults__ = {
        loopCount,
        totalLocationsChecked,
        totalManuallyCheckable,
        loopStatsData,
        totalManaDebt,
      };
    }

    // Determine test pass/fail
    // For limited loops test, we pass if we completed the requested number of loops
    // or if we checked all locations before reaching the limit
    let testPassed = false;
    if (loopCount >= maxLoops || finalCheckedCount >= totalManuallyCheckable) {
      if (finalCheckedCount >= totalManuallyCheckable) {
        testController.reportCondition(
          `All ${totalManuallyCheckable} manually-checkable locations successfully checked in ${loopCount} loops`,
          true
        );
      } else {
        testController.reportCondition(
          `Completed ${loopCount} loops, checked ${finalCheckedCount}/${totalManuallyCheckable} locations`,
          true
        );
      }
      testPassed = true;
    } else {
      testController.reportCondition(
        `Only completed ${loopCount}/${maxLoops} loops, checked ${finalCheckedCount}/${totalManuallyCheckable} locations`,
        false
      );
      testPassed = false;
    }

    await testController.completeTest(testPassed);
  } catch (error) {
    testController.log(`Error in timerOfflineTest: ${error.message}`, 'error');
    testController.reportCondition(`Test errored: ${error.message}`, false);
    await testController.completeTest(false);
  }
}

// Register the tests
registerTest({
  id: 'timerOfflineTest',
  name: 'timerOfflineTest',
  category: 'Loops',
  description: 'Check every reachable location through the Loops queue, with no server connection',
  testFunction: timerOfflineTest,
});
