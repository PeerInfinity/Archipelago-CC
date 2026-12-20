// frontend/modules/tests/testCases/multiclientTests.js

import { registerTest } from '../testRegistry.js';
import { ReachableChecker } from '../../playbackBot/reachableChecker.js';
import { checkInOneBatch, reachableView } from '../../playbackBot/reachableTargets.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('multiclientTests', message, ...data);
  } else {
    const consoleMethod =
      console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[multiclientTests] ${message}`, ...data);
  }
}

/**
 * The locations a client has not seen checked, each as `"name" (id N | event[, kind K]; region R: status)`,
 * so a stalled receive names what is missing instead of a bare count.
 */
export function describeMissingLocations(locations, checkedNames, snapshot) {
  const regions = snapshot?.regionReachability || {};
  const statuses = snapshot?.locationReachability || {};
  return locations
    .filter((loc) => !checkedNames.has(loc.name))
    .map((loc) => {
      const kind = loc.id === null || loc.id === undefined || loc.id === 0
        ? `event${loc.event_kind ? `, kind ${loc.event_kind}` : ''}`
        : `id ${loc.id}`;
      const status = statuses[loc.name] ?? 'unknown';
      return `"${loc.name}" (${kind}; region ${loc.region}: ${regions[loc.region] ?? 'unknown'}; location: ${status})`;
    });
}

/**
 * Check every location this page can reach, in batches (one at a time is far too slow for a game with over 1000
 * locations), with the Playback Bot's checker. Connected, the checker waits for items for ever, so the end is decided
 * here: every location is checked, events included, or nothing new was checked for `stallMs`. The second one THROWS and
 * names what is missing.
 *
 * @param {Object} args
 * @param {Object} args.stateManager                        the state manager proxy
 * @param {(names: string[]) => Promise} args.sendToServer  the client's `sendBatchLocationChecks`
 * @param {(text: string, level?: string) => void} args.log
 * @returns {Promise<number>} how many locations are checked
 */
export async function checkEveryLocation({ stateManager, sendToServer, log, stallMs = 10000, pollMs = 100 }) {
  const staticData = stateManager.getStaticData();
  const locations = [...(staticData?.locations?.values?.() ?? [])];
  if (locations.length === 0) throw new Error('The loaded rules have no locations (0/0)');

  const checker = new ReachableChecker({
    view: () => reachableView(staticData, stateManager.getSnapshot()),
    checkAll: (names) => checkInOneBatch(names, { stateManager, sendToServer }),
    checkOne: () => { throw new Error('this test checks in batches only'); },
    flush: () => stateManager.pingWorker('multiclientTest:flush').catch(() => { /* a slow worker: look again */ }),
    isConnected: () => true,
    onStatus: (text) => log(`Checker: ${text}`),
  });
  const checkedNow = () => {
    const names = new Set(stateManager.getSnapshot()?.checkedLocations ?? []);
    return { names, count: locations.filter((loc) => names.has(loc.name)).length };
  };

  let best = 0;
  let lastProgress = Date.now();
  checker.start({ batch: () => true });
  try {
    for (;;) {
      const { names, count } = checkedNow();
      if (count === locations.length) {
        log(`Checking ended: every location is checked (${count})`);
        return count;
      }
      if (count > best) {
        best = count;
        lastProgress = Date.now();
        log(`Progress: ${count}/${locations.length} locations checked`);
      } else if (Date.now() - lastProgress > stallMs) {
        const missing = describeMissingLocations(locations, names, stateManager.getSnapshot());
        log(`Checking ended: no progress for ${stallMs / 1000} seconds (${count}/${locations.length})`, 'error');
        throw new Error(`no progress for ${stallMs / 1000} seconds (${count}/${locations.length} locations checked; `
          + `missing: ${missing.join('; ')})`);
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  } finally {
    checker.stop();
  }
}

/**
 * Send Test - Client 1
 *
 * Connects to an Archipelago server and checks every location in batches (`checkEveryLocation`).
 *
 * The test passes if it connects to the server and every location, events included, ends checked.
 */
export async function timerSendTest(testController) {
  try {
    testController.log('Starting timerSendTest...');
    testController.reportCondition('Test started', true);

    // Check if we're running in single client mode
    const urlParams = new URLSearchParams(window.location.search);
    const runningSingleClientTest = urlParams.get('runningSingleClientTest') === 'true';

    if (runningSingleClientTest) {
      testController.log('Running in single client mode - will not wait for second client');
    }

    // Subscribe to game:playerJoined EARLY, before connection completes
    // This ensures we don't miss the event if another player is already connected
    let secondClientConnected = false;
    const secondClientHandler = (eventData) => {
      testController.log('Detected player joined:', eventData.player);
      secondClientConnected = true;
    };
    const unsubSecondClient = testController.eventBus.subscribe('game:playerJoined', secondClientHandler);

    // Give autoConnect time to establish connection (it runs 500ms after postInit)
    // Poll for connection status instead of waiting for event to avoid race conditions
    testController.log('Waiting for server connection to complete...');

    // Get connection status check function from central registry
    const isHandshakeComplete = window.centralRegistry.getPublicFunction('client', 'isHandshakeComplete');
    const getConnectionInfo = window.centralRegistry.getPublicFunction('client', 'getConnectionInfo');

    if (!isHandshakeComplete) {
      throw new Error('Connection status functions not found in central registry');
    }

    // Wait up to 10 seconds for handshake to complete
    const startTime = Date.now();
    let handshakeComplete = false;
    while (!handshakeComplete && (Date.now() - startTime) < 10000) {
      handshakeComplete = isHandshakeComplete();
      if (!handshakeComplete) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    if (!handshakeComplete) {
      const connInfo = getConnectionInfo ? getConnectionInfo() : null;
      testController.log('Connection info at timeout:', connInfo);
      throw new Error('Failed to connect to server within timeout period');
    }

    const connInfo = getConnectionInfo ? getConnectionInfo() : null;
    testController.log('Connection established:', connInfo);
    testController.reportCondition('Connected to server and ready', true);

    // Wait for rules to be loaded (or check if already loaded)
    testController.log('Waiting for rules to load...');
    const stateManager = testController.stateManager;
    let staticData = stateManager.getStaticData();

    if (!staticData || !staticData.locations) {
      // Rules not yet loaded, wait for the event
      await testController.waitForEvent('stateManager:rulesLoaded', 10000);
      // Retrieve static data after the event
      staticData = stateManager.getStaticData();
    } else {
      testController.log('Rules already loaded');
    }
    testController.reportCondition('Rules loaded', true);
    if (!staticData || !staticData.locations) {
      throw new Error('Static data or locations not available');
    }

    // Use Bounce messages to synchronize with Client 2
    // Get ready message functions from central registry
    const sendReadyMessage = window.centralRegistry.getPublicFunction('client', 'sendReadyMessage');
    const waitForReadyMessage = window.centralRegistry.getPublicFunction('client', 'waitForReadyMessage');

    if (!sendReadyMessage || !waitForReadyMessage) {
      throw new Error('Ready message functions not found in central registry');
    }

    // Get the game name from staticData to target the Bounce message
    const gameName = staticData.game_name;
    testController.log(`Using game name for Bounce targeting: ${gameName}`);

    // Only wait for Client 2 if we're not in single client mode
    if (!runningSingleClientTest) {
      // Send "CLIENT1_READY" message to let Client 2 know we're ready
      // Use retry logic since Client 2 might not be connected yet
      testController.log('Sending CLIENT1_READY message with retry...');

      let client2Ready = false;
      const readyPromise = waitForReadyMessage('CLIENT2', 15000); // 15 second total timeout

      // Set up retry interval - send every 2 seconds
      const retryInterval = setInterval(() => {
        if (!client2Ready) {
          testController.log('Sending/retrying CLIENT1_READY message...');
          sendReadyMessage('CLIENT1', { games: [gameName] });
        }
      }, 2000);

      // Send first message immediately
      sendReadyMessage('CLIENT1', { games: [gameName] });
      testController.reportCondition('Sent ready message', true);

      // Wait for Client 2's ready message
      testController.log('Waiting for CLIENT2_READY message...');
      try {
        const bounceData = await readyPromise;
        client2Ready = true;
        clearInterval(retryInterval);
        testController.log('Received CLIENT2_READY message:', bounceData);
        testController.reportCondition('Received ready message from Client 2', true);
      } catch (error) {
        clearInterval(retryInterval);
        testController.log('Timeout waiting for CLIENT2_READY message', 'error');
        testController.reportCondition('Failed to receive Client 2 confirmation', false);
        throw error; // Fail the test
      }
    } else {
      testController.log('Skipping Client 2 synchronization in single client mode');
      testController.reportCondition('Single client mode - skipping Client 2 wait', true);
    }

    // Clean up the playerJoined subscription we no longer need
    unsubSecondClient();

    const sendToServer = window.centralRegistry.getPublicFunction('client', 'sendBatchLocationChecks');
    if (!sendToServer) {
      throw new Error('sendBatchLocationChecks not found in central registry');
    }

    const total = await checkEveryLocation({
      stateManager,
      sendToServer,
      log: (text, level) => testController.log(text, level),
    });
    testController.log(`Checked ${total} locations`);

    // Verify that locations were actually checked
    const finalSnapshot = stateManager.getSnapshot();

    if (!finalSnapshot) {
      throw new Error('Could not get final snapshot');
    }

    const checkedCount = finalSnapshot.checkedLocations?.length || 0;

    // staticData was already loaded at the start of the test
    if (staticData && staticData.locations) {
      // staticData.locations is always a Map after initialization
      const locationsArray = Array.from(staticData.locations.values());

      // Count total locations
      const totalLocations = locationsArray.length;

      // Count manually-checkable locations (those with IDs > 0)
      // Locations with id=null are events that get checked automatically
      const manuallyCheckableLocations = locationsArray.filter(
        loc => loc.id !== null && loc.id !== undefined && loc.id !== 0
      );
      const totalManuallyCheckable = manuallyCheckableLocations.length;

      // Get event locations from staticData (pre-computed Map for efficiency)
      const eventLocations = staticData.eventLocations
        ? Object.values(staticData.eventLocations)
        : [];
      const totalEventLocations = eventLocations.length;

      // Count how many of each type were checked
      const checkedSet = new Set(finalSnapshot.checkedLocations || []);
      const checkedManualLocations = manuallyCheckableLocations.filter(
        loc => checkedSet.has(loc.name)
      ).length;
      const checkedEventLocations = eventLocations.filter(
        loc => checkedSet.has(loc.name)
      ).length;

      testController.log(`Final result: ${checkedCount} locations checked`);
      testController.log(`Total locations: ${totalLocations}`);
      testController.log(`Manually-checkable locations: ${totalManuallyCheckable}`);
      testController.log(`Manually-checkable locations checked: ${checkedManualLocations}`);
      testController.log(`Event locations: ${totalEventLocations}`);
      testController.log(`Event locations checked: ${checkedEventLocations}`);

      // Diagnostic: Log unchecked event locations
      const uncheckedEvents = eventLocations.filter(loc => !checkedSet.has(loc.name));

      if (uncheckedEvents.length > 0) {
        testController.log(`Unchecked event locations: ${uncheckedEvents.length}`);

        // Group by region to understand accessibility patterns
        const byRegion = {};
        for (const loc of uncheckedEvents) {
          const region = loc.region || 'unknown';
          if (!byRegion[region]) byRegion[region] = [];
          byRegion[region].push(loc);
        }

        // Log region summary
        const regionSummary = Object.entries(byRegion)
          .map(([region, locs]) => `${region}(${locs.length})`)
          .join(', ');
        testController.log(`Unchecked by region: ${regionSummary}`);

        // Log first 20 unchecked events with their access rules
        testController.log('Sample unchecked events:');
        for (let i = 0; i < Math.min(20, uncheckedEvents.length); i++) {
          const loc = uncheckedEvents[i];
          const ruleType = loc.access_rule?.type || 'none';
          const ruleStr = JSON.stringify(loc.access_rule || {}).slice(0, 100);
          testController.log(`  ${loc.name} (region: ${loc.region}, rule: ${ruleType}) - ${ruleStr}`);
        }

        // Check if all manually-checkable locations were checked
        const manualLocs = locationsArray.filter(loc => loc.id !== null && loc.id !== undefined);
        const uncheckedManual = manualLocs.filter(loc => !checkedSet.has(loc.name));
        if (uncheckedManual.length > 0) {
          // Log diagnostic info when test is failing
          testController.log(`UNCHECKED MANUAL LOCATIONS: ${uncheckedManual.length}`);
          for (let i = 0; i < Math.min(10, uncheckedManual.length); i++) {
            const loc = uncheckedManual[i];
            testController.log(`  ${loc.name} (region: ${loc.region}, item: ${loc.item?.name})`);
          }
        }
      }

      // Test passes if ALL locations were checked (including auto-checked events)
      if (checkedCount >= totalLocations) {
        testController.reportCondition(
          `All ${totalLocations} locations successfully checked (${totalManuallyCheckable} manual + ${totalLocations - totalManuallyCheckable} events)`,
          true
        );
      } else if (checkedCount >= totalManuallyCheckable) {
        testController.reportCondition(
          `Only ${checkedCount}/${totalLocations} locations checked - ${totalLocations - checkedCount} event locations missing - TEST FAILED`,
          false
        );
      } else {
        testController.reportCondition(
          `Only ${checkedCount}/${totalManuallyCheckable} manually-checkable locations were checked - TEST FAILED`,
          false
        );
      }
    } else {
      testController.reportCondition(`${checkedCount} locations checked (no static data to verify)`, true);
    }

    await testController.completeTest(true);
  } catch (error) {
    testController.log(`Error in timerSendTest: ${error.message}`, 'error');
    testController.reportCondition(`Test errored: ${error.message}`, false);
    await testController.completeTest(false);
  }
}

/**
 * Receive Test - Client 2
 *
 * This test connects to an Archipelago server and monitors for location
 * check messages triggered by another client (running timerSendTest).
 *
 * The test passes if:
 * - Successfully connects to the server
 * - Receives location check messages from the other client
 * - All locations end up being checked
 */
export async function timerReceiveTest(testController) {
  try {
    testController.log('Starting timerReceiveTest...');
    testController.reportCondition('Test started', true);

    // Wait for connection to be established (autoConnect via URL params)
    // Poll for connection status instead of waiting for event to avoid race conditions
    testController.log('Waiting for autoConnect to establish connection...');

    // Get connection status check function from central registry
    const isHandshakeComplete = window.centralRegistry.getPublicFunction('client', 'isHandshakeComplete');
    const getConnectionInfo = window.centralRegistry.getPublicFunction('client', 'getConnectionInfo');

    if (!isHandshakeComplete) {
      throw new Error('Connection status functions not found in central registry');
    }

    // Wait up to 10 seconds for handshake to complete
    const startTime = Date.now();
    let handshakeComplete = false;
    while (!handshakeComplete && (Date.now() - startTime) < 10000) {
      handshakeComplete = isHandshakeComplete();
      if (!handshakeComplete) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    if (!handshakeComplete) {
      const connInfo = getConnectionInfo ? getConnectionInfo() : null;
      testController.log('Connection info at timeout:', connInfo);
      throw new Error('Failed to connect to server within timeout period');
    }

    const connInfo = getConnectionInfo ? getConnectionInfo() : null;
    testController.log('Connection established:', connInfo);
    testController.reportCondition('Connected to server', true);

    // Wait for rules to be loaded (or check if already loaded)
    testController.log('Waiting for rules to load...');
    const stateManager = testController.stateManager;
    let staticData = stateManager.getStaticData();

    if (!staticData || !staticData.locations) {
      // Rules not yet loaded, wait for the event
      await testController.waitForEvent('stateManager:rulesLoaded', 10000);
      // Retrieve static data after the event
      staticData = stateManager.getStaticData();
    } else {
      testController.log('Rules already loaded');
    }
    testController.reportCondition('Rules loaded', true);
    if (!staticData || !staticData.locations) {
      throw new Error('Static data or locations not available');
    }

    // staticData.locations is always a Map after initialization
    const locationsArray = Array.from(staticData.locations.values());

    // Count ALL locations (Client 2 receives ALL checks from Client 1, including auto-checked events)
    const totalCheckable = locationsArray.length;

    testController.log(`Expecting to receive checks for ${totalCheckable} locations (includes all events)`);
    testController.reportCondition('Location data loaded', true);

    // Use Bounce messages to synchronize with Client 1
    // Get ready message functions from central registry
    const sendReadyMessage = window.centralRegistry.getPublicFunction('client', 'sendReadyMessage');
    const waitForReadyMessage = window.centralRegistry.getPublicFunction('client', 'waitForReadyMessage');

    if (!sendReadyMessage || !waitForReadyMessage) {
      throw new Error('Ready message functions not found in central registry');
    }

    // Get the game name from staticData to target the Bounce message
    const gameName = staticData.game_name;
    testController.log(`Using game name for Bounce targeting: ${gameName}`);

    // Wait for Client 1's ready message first
    testController.log('Waiting for CLIENT1_READY message...');
    try {
      const bounceData = await waitForReadyMessage('CLIENT1', 10000); // 10 second timeout
      testController.log('Received CLIENT1_READY message:', bounceData);
      testController.reportCondition('Received ready message from Client 1', true);
    } catch (error) {
      testController.log('Timeout waiting for CLIENT1_READY message', 'error');
      testController.reportCondition('Failed to receive Client 1 confirmation', false);
      throw error; // Fail the test
    }

    // Send our own ready message
    testController.log('Sending CLIENT2_READY message...');
    sendReadyMessage('CLIENT2', { games: [gameName] });
    testController.reportCondition('Sent ready message', true);

    // Track received location checks
    let receivedChecks = 0;
    const checkedLocations = new Set();

    // Subscribe to snapshot updates to monitor incoming location checks
    const snapshotHandler = (eventData) => {
      if (eventData && eventData.snapshot && eventData.snapshot.checkedLocations) {
        const newCheckedCount = eventData.snapshot.checkedLocations.length;

        // Check for new locations
        eventData.snapshot.checkedLocations.forEach(locName => {
          if (!checkedLocations.has(locName)) {
            checkedLocations.add(locName);
            receivedChecks++;

            // Log every few checks to avoid spam
            if (receivedChecks % 5 === 0 || receivedChecks === totalCheckable) {
              testController.log(`Received ${receivedChecks}/${totalCheckable} location checks`);
            }
          }
        });
      }
    };

    const unsubSnapshot = testController.eventBus.subscribe(
      'stateManager:snapshotUpdated',
      snapshotHandler
    );

    // Wait for all locations to be checked
    testController.log('Waiting to receive all location checks...');

    // Use a longer stall timeout for the receive test because:
    // 1. Location syncing via RoomUpdate is sequential (each checkLocation is an async round-trip)
    // 2. Event locations need multiple reachability cycles to auto-collect after items arrive
    // 3. ReceivedItems processing adds items that unlock new events over multiple cycles
    const maxStallTime = 10000; // 10 seconds without progress = stalled
    const progressStartTime = Date.now();
    let lastReceivedCount = 0;
    let lastProgressTime = Date.now();

    while (receivedChecks < totalCheckable) {
      await new Promise(resolve => setTimeout(resolve, 1000)); // Check every second

      // Check if progress has stalled
      if (receivedChecks > lastReceivedCount) {
        lastReceivedCount = receivedChecks;
        lastProgressTime = Date.now();
      } else {
        const timeSinceProgress = Date.now() - lastProgressTime;
        if (timeSinceProgress > maxStallTime) {
          // Before declaring stall, try to trigger event propagation
          // Events may not have auto-collected because reachability wasn't recomputed
          // after all ReceivedItems were processed
          testController.log(`Stall detected at ${receivedChecks}/${totalCheckable}. Triggering reachability refresh...`);

          // Force reachability recomputation by adding/removing a dummy item
          // This triggers the worker to recompute reachability, which auto-collects events
          try {
            await stateManager.addItemToInventory('__reachability_trigger__', 1);
            await stateManager.removeItemFromInventory('__reachability_trigger__', 1);
          } catch (e) {
            // Ignore errors from dummy item operations
          }

          // Wait for event propagation
          await new Promise(resolve => setTimeout(resolve, 5000));

          // Check if any progress was made
          if (receivedChecks > lastReceivedCount) {
            lastReceivedCount = receivedChecks;
            lastProgressTime = Date.now();
            testController.log(`Event propagation helped: now at ${receivedChecks}/${totalCheckable}`);
            continue; // Keep waiting
          }

          const missing = describeMissingLocations(locationsArray, checkedLocations, stateManager.getSnapshot());
          testController.log(`Missing ${missing.length} location(s): ${missing.join('; ')}`, 'error');
          throw new Error(
            `Test appears to be stalled - no progress for ${Math.floor(timeSinceProgress / 1000)} seconds ` +
            `(${receivedChecks}/${totalCheckable} location checks received; missing: ${missing.join('; ')})`
          );
        }
      }

      // Log progress periodically
      if ((Date.now() - progressStartTime) % 15000 < 1000) { // Every 15 seconds
        testController.log(`Progress: received ${receivedChecks}/${totalCheckable} checks`);
      }
    }

    unsubSnapshot();

    if (receivedChecks < totalCheckable) {
      testController.log(
        `Warning: Only received ${receivedChecks}/${totalCheckable} checks within timeout`,
        'warn'
      );
      testController.reportCondition(
        `Received ${receivedChecks}/${totalCheckable} location checks (timeout)`,
        receivedChecks > 0 // Pass if we received at least some checks
      );
    } else {
      testController.reportCondition(
        `All ${totalCheckable} location checks received`,
        true
      );
    }

    // Verify final state
    const finalSnapshot = stateManager.getSnapshot();
    const finalCheckedCount = finalSnapshot?.checkedLocations?.length || 0;

    testController.log(`Final state: ${finalCheckedCount} locations marked as checked`);
    testController.reportCondition('Final state verified', finalCheckedCount === totalCheckable);

    await testController.completeTest(receivedChecks >= totalCheckable);
  } catch (error) {
    testController.log(`Error in timerReceiveTest: ${error.message}`, 'error');
    testController.reportCondition(`Test errored: ${error.message}`, false);
    await testController.completeTest(false);
  }
}

// Register the tests
registerTest({
  id: 'timerSendTest',
  name: 'timerSendTest',
  category: 'Multiplayer',
  description: 'Connect to server, check every location and send the checks (Client 1)',
  testFunction: timerSendTest,
});

registerTest({
  id: 'timerReceiveTest',
  name: 'timerReceiveTest',
  category: 'Multiplayer',
  description: 'Connect to server and receive location checks from other client (Client 2)',
  testFunction: timerReceiveTest,
});
