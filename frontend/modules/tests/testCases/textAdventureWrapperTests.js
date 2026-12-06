/**
 * End-to-end tests for the textAdventureSubstrateWrapper. Each test
 * drives a real load + interaction and asserts on stateManager
 * snapshot state, mirroring the patterns in the README.
 *
 * Current focus: the "click a location, nothing happens" bug. The
 * tests below isolate where the chain breaks by exercising each leg
 * independently:
 *
 *   1. Direct host-side dispatcher publish — verifies the
 *      `user:locationCheck` chain runs end-to-end when the wrapper
 *      is bypassed entirely. If this fails, the bug is in the
 *      host-side handling (stateManager / locationName lookup /
 *      etc.); if it passes, the wrapper's iframe→host pipe is at
 *      fault.
 *
 *   2. Iframe-driven publish — simulates the bridge's actual
 *      publishEventDispatcher call by getting the iframe's
 *      IframeClient and invoking it directly. Verifies the
 *      iframeAdapter relay actually reaches the dispatcher chain.
 */

import { registerTest } from '../testRegistry.js';
import {
    arrangeShuffledSpiral,
    buildRulesJson,
} from '../../procgenPipeline/procgenPipelineEngine.js';
import {
    DEFAULT_ITEMS,
    DEFAULT_OBSTACLES,
} from '../../shared/procgen/library.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { exitLabel, processMessageTemplate, thingLines } from '../../textAdventureSubstrateWrapper/templating.js';
import { presentedProse } from '../../textAdventureSubstrateWrapper/textAdventureRoom.js';
import { defaultContentSetOf } from '../../procgenPipeline/worldContent.js';
import appEventBus from '../../../app/core/eventBus.js';
import { createMessage, MessageTypes } from '../../shared/communicationProtocol.js';

const PROCGEN_RULES_PATH = './presets/procgen_maze/AP_1/AP_1_rules.json';

/**
 * The fresh shuffled-spiral scenario (6 text_adventure + 3 maze, text_adventure
 * start) — shared by the fresh-procgen location row and the compass row, so the
 * two drive the same generated world.
 */
const TASW_SPIRAL = Object.freeze({
    itemPool: Object.freeze({ victory: 1, key_red: 1, key_green: 1, key_blue: 1 }),
    obstaclePool: Object.freeze({ door_red: 1, door_green: 1, door_blue: 1 }),
    substrateQuotas: Object.freeze({ text_adventure: 6, maze: 3 }),
    seed: 'tasw-test-1',
});

/** Generate + build the TASW_SPIRAL world: `{grid, startCell, stats, rulesJson}`. */
function buildTaswSpiralRules(driver) {
    const { grid, startCell, stats } = arrangeShuffledSpiral({
        regionSize: { width: 7, height: 7 },
        itemPool: { ...TASW_SPIRAL.itemPool },
        obstaclePool: { ...TASW_SPIRAL.obstaclePool },
        seed: TASW_SPIRAL.seed,
        regionParams: {},
        growthParams: {
            substrateQuotas: { ...TASW_SPIRAL.substrateQuotas },
            maxItemsPerRegion: 2,
            startSubstrate: 'text_adventure',
        },
        hazardOpts: {},
    });
    const rulesJson = buildRulesJson(grid, {
        startCell,
        seed: TASW_SPIRAL.seed,
        enableLoopMode: false,
        regionXpEffect: 'cost',
        completionConditionItem: 'victory',
        procgenMetadata: { driver, stop_reason: stats.stopReason },
    });
    return { grid, startCell, stats, rulesJson };
}

/**
 * Find any uncollected location in the loaded rules and return
 * { locationName, regionName } so the test doesn't hard-code names
 * that might change between presets.
 */
function pickAnyLocation(staticData) {
    if (!staticData?.regions) return null;
    for (const [regionName, regionData] of staticData.regions.entries()) {
        const locs = regionData?.locations ?? [];
        if (locs.length > 0) {
            return { locationName: locs[0].name, regionName };
        }
    }
    return null;
}

async function locationCheckDirectDispatch(testController) {
    testController.log('Loading procgen_maze preset…');
    await testController.loadRulesFromFile(PROCGEN_RULES_PATH);
    testController.reportCondition('rules loaded', true);

    await testController.stateManager.pingWorker('after-rules-load', 3000);

    const staticData = testController.stateManager.getStaticData?.();
    const pick = pickAnyLocation(staticData);
    if (!pick) {
        testController.reportCondition('found a location to check', false);
        return testController.getOverallResult();
    }
    const { locationName, regionName } = pick;
    testController.log(`Selected location: ${locationName} in region ${regionName}`);
    testController.reportCondition('selected location', true);

    const before = testController.stateManager.getSnapshot();
    const beforeCount = (before?.checkedLocations instanceof Set
        ? before.checkedLocations.size
        : (before?.checkedLocations?.length ?? 0));
    const beforeHas = (before?.checkedLocations instanceof Set
        ? before.checkedLocations.has(locationName)
        : (Array.isArray(before?.checkedLocations) && before.checkedLocations.includes(locationName)));
    testController.assertEqual('location not yet checked before publish', false, beforeHas);
    testController.log(`Initial checkedLocations count: ${beforeCount}`);

    // Subscribe to snapshot updates so we can wait for the worker to
    // confirm the check landed.
    const snapshotPromise = testController.waitForEvent('stateManager:snapshotUpdated', 5000)
        .catch(() => null);

    // Publish via the host's dispatcher directly (same shape the
    // wrapper bridge sends, minus the iframe transport). The raw
    // dispatcher has a 4-arg signature: (originModuleId, eventName,
    // data, options). The iframeAdapter passes 'iframeAdapter' as
    // origin when forwarding from the iframe — match that here so
    // the dispatch path is identical.
    const dispatcher = window.eventDispatcher;
    if (!dispatcher) {
        testController.reportCondition('window.eventDispatcher available', false);
        return testController.getOverallResult();
    }
    dispatcher.publish(
        'iframeAdapter',
        'user:locationCheck',
        {
            locationName,
            regionName,
            originator: 'textAdventureSubstrateWrapper-test',
        },
        { initialTarget: 'bottom' },
    );

    await snapshotPromise;
    await testController.stateManager.pingWorker('after-locationCheck', 3000);

    const after = testController.stateManager.getSnapshot();
    const afterHas = (after?.checkedLocations instanceof Set
        ? after.checkedLocations.has(locationName)
        : (Array.isArray(after?.checkedLocations) && after.checkedLocations.includes(locationName)));
    testController.assertEqual(
        `location ${locationName} appears in checkedLocations after publish`,
        true,
        afterHas,
    );

    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-location-check-direct-dispatch',
    name: 'Wrapper: user:locationCheck via host dispatcher updates checkedLocations',
    description: 'Loads a procgen preset, picks an arbitrary location, '
               + 'publishes user:locationCheck via the host dispatcher (bypassing '
               + 'the iframe), and asserts the snapshot now lists it as checked. '
               + 'Isolates the host-side chain from the iframe transport so we '
               + 'can tell which side the "click does nothing" bug lives on.',
    testFunction: locationCheckDirectDispatch,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


/**
 * Same payload, same chain — but published from inside the wrapper's
 * iframe via the bridge's actual IframeClient. If the direct-dispatch
 * test above passes but this one fails, the bug is in the iframe→host
 * transport for user:locationCheck specifically (user:regionMove works
 * via the same transport, so it has to be event-name specific).
 */
async function locationCheckIframeDispatch(testController) {
    testController.log('Loading procgen_maze preset…');
    await testController.loadRulesFromFile(PROCGEN_RULES_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded', true);

    // Activate the wrapper panel so its iframe mounts.
    testController.eventBus.publish('ui:activatePanel', {
        panelId: 'textAdventureSubstrateWrapperPanel',
    });

    // Wait for the iframe to mount and its bridge to connect. The
    // bridge sets up its IframeClient and publishes loadRegion-style
    // events once connected; we poll for the iframe element + a
    // contentWindow that has the bridge's globals.
    const iframeFound = await testController.pollForCondition(
        () => {
            const iframe = document.querySelector('iframe.tasw-iframe');
            return !!iframe?.contentWindow;
        },
        'wrapper iframe mounted',
        10000,
        200,
    );
    if (!iframeFound) {
        testController.reportCondition('wrapper iframe mounted', false);
        return testController.getOverallResult();
    }

    const iframe = document.querySelector('iframe.tasw-iframe');
    const iframeWin = iframe.contentWindow;

    // The bridge module doesn't expose its IframeClient on window by
    // default. Wait for it to register (the bridge has to call
    // notifyAppReady before forwarding events work), then dispatch
    // via a postMessage that mirrors what client.publishEventDispatcher
    // sends. We build the message manually so we don't need bridge
    // internals.
    const pick = pickAnyLocation(testController.stateManager.getStaticData?.());
    if (!pick) {
        testController.reportCondition('found a location to check', false);
        return testController.getOverallResult();
    }
    const { locationName, regionName } = pick;
    testController.log(`Selected location: ${locationName} in region ${regionName}`);

    const beforeSnap = testController.stateManager.getSnapshot();
    const beforeChecked = (beforeSnap?.checkedLocations instanceof Set
        ? beforeSnap.checkedLocations.has(locationName)
        : (Array.isArray(beforeSnap?.checkedLocations) && beforeSnap.checkedLocations.includes(locationName)));
    testController.assertEqual('location not yet checked before publish', false, beforeChecked);

    // Give the iframe a moment to register with the iframeAdapter
    // before we send the publish (otherwise the adapter would reject
    // it as "iframe not registered").
    await new Promise(r => setTimeout(r, 1000));

    const snapshotPromise = testController.waitForEvent('stateManager:snapshotUpdated', 5000)
        .catch(() => null);

    // Send the exact postMessage shape the bridge's
    // client.publishEventDispatcher produces, including the timestamp
    // that validateMessage requires. The host's iframeAdapter
    // recognises the type and forwards to dispatcher.publish.
    iframeWin.postMessage({
        type: 'PUBLISH_EVENT_DISPATCHER',
        clientId: 'textAdventureSubstrateWrapper',
        iframeId: 'textAdventureSubstrateWrapper',
        windowId: 'textAdventureSubstrateWrapper',
        timestamp: Date.now(),
        data: {
            eventName: 'user:locationCheck',
            eventData: {
                locationName,
                regionName,
                originator: 'textAdventureSubstrateWrapper',
            },
            target: undefined,
        },
    }, '*');
    // The iframeAdapter receives via window.postMessage on the parent.
    // Re-post from the iframe so origin checks line up with how the
    // bridge's client.sendToParent() reaches the adapter.
    window.postMessage({
        type: 'PUBLISH_EVENT_DISPATCHER',
        clientId: 'textAdventureSubstrateWrapper',
        iframeId: 'textAdventureSubstrateWrapper',
        windowId: 'textAdventureSubstrateWrapper',
        timestamp: Date.now(),
        data: {
            eventName: 'user:locationCheck',
            eventData: {
                locationName,
                regionName,
                originator: 'textAdventureSubstrateWrapper',
            },
            target: undefined,
        },
    }, '*');

    await snapshotPromise;
    await testController.stateManager.pingWorker('after-iframe-locationCheck', 3000);

    const afterSnap = testController.stateManager.getSnapshot();
    const afterChecked = (afterSnap?.checkedLocations instanceof Set
        ? afterSnap.checkedLocations.has(locationName)
        : (Array.isArray(afterSnap?.checkedLocations) && afterSnap.checkedLocations.includes(locationName)));
    testController.assertEqual(
        `location ${locationName} appears in checkedLocations after iframe publish`,
        true,
        afterChecked,
    );

    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-location-check-iframe-dispatch',
    name: 'Wrapper: user:locationCheck via iframe postMessage updates checkedLocations',
    description: 'Mounts the wrapper iframe, then dispatches user:locationCheck '
               + 'from inside the iframe via the same postMessage shape the bridge '
               + 'uses. If this fails while the direct-dispatch test passes, the '
               + 'bug lives in the iframe→host transport for this event.',
    testFunction: locationCheckIframeDispatch,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


/**
 * The real bug-repro: actually click a rendered location link inside
 * the engine. Exercises the engine's click handler → command:examine
 * event → bridge subscriber → IframeClient.publishEventDispatcher
 * → postMessage → iframeAdapter → dispatcher → stateManager. The
 * test the user has been hitting manually, automated.
 */
async function locationCheckRealClick(testController) {
    testController.log('Loading procgen_maze preset…');
    await testController.loadRulesFromFile(PROCGEN_RULES_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded', true);

    testController.eventBus.publish('ui:activatePanel', {
        panelId: 'textAdventureSubstrateWrapperPanel',
    });

    // The procgen_maze preset starts the player in a region with no
    // locations. Move to one that does (the first region in staticData
    // with locations) so the engine has something to render and click.
    const pickStart = pickAnyLocation(testController.stateManager.getStaticData?.());
    if (!pickStart) {
        testController.reportCondition('found a region with locations', false);
        return testController.getOverallResult();
    }
    const targetRegion = pickStart.regionName;
    testController.log(`Navigating to region with locations: ${targetRegion}`);
    // Move there via the dispatcher to mirror how a real click would.
    window.eventDispatcher?.publish('test', 'user:regionMove', {
        sourceRegion: null,
        targetRegion,
        exitName: null,
    }, { initialTarget: 'bottom' });
    await testController.stateManager.pingWorker('after-region-move', 3000);

    // Wait for the iframe to mount and the engine to render at least
    // one clickable item. The engine renders a `[data-item-id]` span
    // for any uncollected, discovered location in the current room.
    let iframeWin = null;
    let targetSpan = null;
    const ready = await testController.pollForCondition(
        () => {
            const iframe = document.querySelector('iframe.tasw-iframe');
            if (!iframe?.contentDocument) return false;
            iframeWin = iframe.contentWindow;
            targetSpan = iframe.contentDocument.querySelector('[data-item-id]');
            return targetSpan !== null;
        },
        'wrapper iframe rendered a clickable location',
        15000,
        300,
    );
    if (!ready) {
        testController.reportCondition('wrapper iframe rendered a clickable location', false);
        return testController.getOverallResult();
    }

    const locationName = targetSpan.dataset.itemId;
    const regionName = targetSpan.dataset.roomId;
    testController.log(`Clicking rendered location: ${locationName} in ${regionName}`);

    const beforeSnap = testController.stateManager.getSnapshot();
    const beforeChecked = (beforeSnap?.checkedLocations instanceof Set
        ? beforeSnap.checkedLocations.has(locationName)
        : (Array.isArray(beforeSnap?.checkedLocations) && beforeSnap.checkedLocations.includes(locationName)));
    testController.assertEqual('location not yet checked before click', false, beforeChecked);

    // Subscribe BEFORE the click so we don't race the worker.
    const snapshotPromise = testController.waitForEvent('stateManager:snapshotUpdated', 5000)
        .catch(() => null);

    // Synthesize a real click — same MouseEvent the engine's
    // delegated handler listens for.
    const evt = new iframeWin.MouseEvent('click', { bubbles: true, cancelable: true });
    targetSpan.dispatchEvent(evt);

    await snapshotPromise;
    await testController.stateManager.pingWorker('after-real-click', 3000);

    const afterSnap = testController.stateManager.getSnapshot();
    const afterChecked = (afterSnap?.checkedLocations instanceof Set
        ? afterSnap.checkedLocations.has(locationName)
        : (Array.isArray(afterSnap?.checkedLocations) && afterSnap.checkedLocations.includes(locationName)));
    testController.assertEqual(
        `location ${locationName} appears in checkedLocations after real click`,
        true,
        afterChecked,
    );

    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-location-check-real-click',
    name: 'Wrapper: clicking a rendered location updates checkedLocations',
    description: 'Mounts the wrapper iframe, waits for the engine to render a '
               + 'clickable location, dispatches a synthetic click on it, and '
               + 'asserts the location ends up in checkedLocations. Reproduces '
               + 'the user-reported bug end-to-end through the real bridge.',
    testFunction: locationCheckRealClick,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


/**
 * The actual bug repro: a freshly-generated shuffled-spiral world with
 * text_adventure regions. Mirrors the user's manual flow:
 *
 *   1. Set up scenario (6 text_adventure + 3 maze, text_adventure
 *      start, shuffled spiral).
 *   2. Generate rules via arrangeShuffledSpiral + buildRulesJson —
 *      the same calls the procgenPipeline panel's Generate button
 *      makes.
 *   3. Publish files:jsonLoaded — the same event the Load-into-
 *      frontend button publishes.
 *   4. Wait for the wrapper iframe + bridge to settle.
 *   5. Click [x] explore until at least one [data-item-id] is
 *      rendered (discovery mode is on by default in fresh worlds).
 *   6. Click the rendered location and assert checkedLocations
 *      updates in the snapshot.
 *
 * If this reproduces the bug, we know it's the procgen-generated
 * rules.json + wrapper combination, not procgen_maze loaded from
 * disk. From there we can diff the two rules.json shapes to find
 * what's different.
 */
async function locationCheckFreshProcgen(testController) {
    testController.log('Generating fresh shuffled-spiral rules…');

    let stats, rulesJson;
    try {
        ({ stats, rulesJson } = buildTaswSpiralRules('shuffled-spiral-test'));
    } catch (e) {
        testController.log(`arrangeShuffledSpiral threw: ${e.message}`, 'error');
        testController.reportCondition('generated shuffled-spiral grid', false);
        return testController.getOverallResult();
    }
    testController.log(`Generated grid: ${stats.regionsPlaced} regions, stop=${stats.stopReason}`);
    testController.reportCondition('generated shuffled-spiral grid', true);

    testController.reportCondition('built rules.json', !!rulesJson);

    // Mirror the Load-into-frontend button flow.
    const rulesLoadedPromise = testController.waitForEvent('stateManager:rulesLoaded', 8000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: rulesJson,
        selectedPlayerId: '1',
        sourceName: 'procgenPipeline-test',
    });
    await rulesLoadedPromise;
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded into frontend', true);

    // Probe loops state pre-disable. Loops auto-enters loop mode when
    // rules.json has loop_costs (procgen "Enable loop mode" toggle).
    // In loop mode, handleUserLocationCheckForLoops INTERCEPTS the
    // user:locationCheck and tries to queue it (or silently swallows
    // it when pathfinding fails). That's the user's bug — fresh
    // procgen worlds with loop_costs have this behavior.
    const { centralRegistry: cr0 } = await import('../../../app/core/centralRegistry.js');
    const loopUI0 = cr0.getPublicFunction?.('loops', 'getLoopState')?.();
    testController.log(`loops state post-load: ${JSON.stringify(loopUI0)}`);

    testController.log('Disabling loop mode to test hypothesis…');
    // loops:setLoopMode → loopUI.toggleLoopMode → gameState.setLoopModeActive
    // → gameState:loopModeChanged, which mana.js subscribes to. (Previously
    // this test also manually published loopUI:modeChanged; that event no
    // longer exists and the manual publish is now redundant.)
    testController.eventBus.publish('loops:setLoopMode', { action: 'disable' });
    await new Promise(r => setTimeout(r, 400));
    const loopUI1 = cr0.getPublicFunction?.('loops', 'getLoopState')?.();
    testController.log(`loops state post-disable: ${JSON.stringify(loopUI1)}`);

    // Make the wrapper panel active so its iframe mounts.
    testController.eventBus.publish('ui:activatePanel', {
        panelId: 'textAdventureSubstrateWrapperPanel',
    });

    // Wait for the iframe to render its current room. The fresh
    // procgen world starts the player in a text_adventure region;
    // the engine will paint exits and maybe an explore link.
    let iframeWin = null;
    const mounted = await testController.pollForCondition(
        () => {
            const iframe = document.querySelector('iframe.tasw-iframe');
            if (!iframe?.contentDocument) return false;
            iframeWin = iframe.contentWindow;
            // "tae-actions" div exists once the engine has rendered a
            // room (even with no items). Use that as the readiness
            // signal — not [data-item-id] (which may not exist if
            // discovery mode hides everything).
            return iframe.contentDocument.querySelector('.tae-actions') !== null;
        },
        'wrapper iframe rendered a room',
        15000,
        300,
    );
    if (!mounted) {
        testController.reportCondition('wrapper iframe rendered a room', false);
        return testController.getOverallResult();
    }
    const iframe = document.querySelector('iframe.tasw-iframe');
    testController.log(`Initial room state: ${iframe.contentDocument.querySelector('.tae-actions-title')?.textContent}`);

    // Click [x] explore repeatedly until at least one location link
    // appears. Mirrors the user's "click Explore until everything
    // revealed" step. Cap iterations so a broken explore can't loop
    // forever.
    let foundItem = false;
    for (let i = 0; i < 20; i++) {
        const item = iframe.contentDocument.querySelector('[data-item-id]');
        if (item) { foundItem = true; break; }
        const explore = iframe.contentDocument.querySelector('[data-action="explore"]');
        if (!explore) break;
        const evt = new iframeWin.MouseEvent('click', { bubbles: true, cancelable: true });
        explore.dispatchEvent(evt);
        await new Promise(r => setTimeout(r, 200));
    }
    if (!foundItem) {
        const explore = iframe.contentDocument.querySelector('[data-action="explore"]');
        const itemCount = iframe.contentDocument.querySelectorAll('[data-item-id]').length;
        const actionCount = iframe.contentDocument.querySelectorAll('[data-action]').length;
        testController.log(`After explore loop: items=${itemCount}, actions=${actionCount}, explore-present=${!!explore}`);
        testController.reportCondition('found a clickable location after explore', false);
        return testController.getOverallResult();
    }
    testController.reportCondition('found a clickable location after explore', true);

    const targetSpan = iframe.contentDocument.querySelector('[data-item-id]');
    const locationName = targetSpan.dataset.itemId;
    const regionName = targetSpan.dataset.roomId;
    testController.log(`Clicking location: ${locationName} in ${regionName}`);

    // Verify the location IS known to stateManager before clicking
    // — if this fails, we've isolated the bug to the rules.json /
    // stateManager mismatch.
    const staticData = testController.stateManager.getStaticData?.();
    const regionData = staticData?.regions?.get?.(regionName);
    const knownInRegion = regionData?.locations?.some?.(l => l.name === locationName);
    testController.assertEqual(
        `location ${locationName} is in staticData.regions[${regionName}].locations`,
        true,
        !!knownInRegion,
    );
    // Also check staticData.locations (the worker's lookup map).
    const knownInLocations = staticData?.locations?.has?.(locationName);
    testController.assertEqual(
        `location ${locationName} is in staticData.locations`,
        true,
        !!knownInLocations,
    );

    const beforeSnap = testController.stateManager.getSnapshot();
    const beforeChecked = (beforeSnap?.checkedLocations instanceof Set
        ? beforeSnap.checkedLocations.has(locationName)
        : (Array.isArray(beforeSnap?.checkedLocations) && beforeSnap.checkedLocations.includes(locationName)));
    testController.assertEqual('location not yet checked before click', false, beforeChecked);

    const snapshotPromise = testController.waitForEvent('stateManager:snapshotUpdated', 5000)
        .catch(() => null);

    const evt = new iframeWin.MouseEvent('click', { bubbles: true, cancelable: true });
    targetSpan.dispatchEvent(evt);

    await snapshotPromise;
    await testController.stateManager.pingWorker('after-fresh-click', 3000);

    const afterSnap = testController.stateManager.getSnapshot();
    const afterChecked = (afterSnap?.checkedLocations instanceof Set
        ? afterSnap.checkedLocations.has(locationName)
        : (Array.isArray(afterSnap?.checkedLocations) && afterSnap.checkedLocations.includes(locationName)));
    testController.assertEqual(
        `location ${locationName} appears in checkedLocations after fresh click`,
        true,
        afterChecked,
    );

    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-location-check-fresh-procgen',
    name: 'Wrapper: clicking a location in a freshly-generated procgen world',
    description: 'Generates a shuffled-spiral world with text_adventure regions, '
               + 'loads it via files:jsonLoaded, mounts the wrapper, clicks Explore '
               + 'until a location is revealed, clicks the location, and asserts '
               + 'it ends up in checkedLocations. The bug-repro for the user-reported '
               + '"click does nothing" issue against fresh procgen worlds.',
    testFunction: locationCheckFreshProcgen,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * M3b strict-action-gate contract (session 66b rulings; rewritten from
 * the pre-M3b "pass-through" regression): with LOOP MODE ACTIVE, a
 * substrate location check is BLOCKED unless the queue is parked on a
 * matching Manual/Record block.
 *
 * Historically this test asserted the opposite (the 2026-06 rework's
 * clickToQueue=off pass-through: any loop-mode click checked
 * immediately). Under M3b that default is retired — free play would
 * bypass the loop economy and corrupt parked blocks — so the same flow
 * now asserts both halves of the new contract:
 *   1. Not parked (queue not running) → the check does NOT happen and
 *      loops:clickIgnored feedback fires.
 *   2. Parked on a Manual block in the region → the same check
 *      performs for real.
 */
async function locationCheckLoopModePassThrough(testController) {
    testController.log('Generating fresh shuffled-spiral rules (loop mode ON)…');

    let grid, startCell, stats;
    try {
        const result = arrangeShuffledSpiral({
            regionSize: { width: 7, height: 7 },
            itemPool: { victory: 1, key_red: 1, key_green: 1, key_blue: 1 },
            obstaclePool: {},
            seed: 'tasw-loop-test-1',
            regionParams: {},
            growthParams: {
                substrateQuotas: { text_adventure: 6, maze: 3 },
                maxItemsPerRegion: 2,
                startSubstrate: 'text_adventure',
            },
            hazardOpts: {},
        });
        grid = result.grid; startCell = result.startCell; stats = result.stats;
    } catch (e) {
        testController.log(`arrangeShuffledSpiral threw: ${e.message}`, 'error');
        testController.reportCondition('generated shuffled-spiral grid', false);
        return testController.getOverallResult();
    }
    testController.reportCondition('generated shuffled-spiral grid', true);

    const rulesJson = buildRulesJson(grid, {
        startCell,
        seed: 'tasw-loop-test-1',
        enableLoopMode: true,
        regionXpEffect: 'cost',
        completionConditionItem: 'victory',
        procgenMetadata: { driver: 'shuffled-spiral-test', stop_reason: stats.stopReason },
    });
    testController.reportCondition('built rules.json with loop_costs', !!rulesJson?.loop_costs?.['1']);

    const rulesLoadedPromise = testController.waitForEvent('stateManager:rulesLoaded', 8000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: rulesJson,
        selectedPlayerId: '1',
        sourceName: 'procgenPipeline-test',
    });
    await rulesLoadedPromise;
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded into frontend', true);

    // Poll the gameState flag (a prior test may have left loop mode
    // active, in which case no transition event fires).
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const loopOn = await testController.pollForCondition(
        () => getGameStateSingleton()?.isLoopModeActive === true,
        'loop mode active (auto-enabled by loop_costs)',
        5000, 100,
    );
    testController.assertEqual('loop mode auto-enabled by loop_costs', true, !!loopOn);
    if (!loopOn) return testController.getOverallResult();

    // Make the wrapper panel active so its iframe mounts.
    testController.eventBus.publish('ui:activatePanel', {
        panelId: 'textAdventureSubstrateWrapperPanel',
    });
    const mounted = await testController.pollForCondition(
        () => {
            const iframe = document.querySelector('iframe.tasw-iframe');
            return !!iframe?.contentDocument?.querySelector('.tae-actions');
        },
        'wrapper iframe rendered a room',
        15000,
        300,
    );
    testController.reportCondition('wrapper iframe rendered a room', !!mounted);
    if (!mounted) return testController.getOverallResult();

    const gs = getGameStateSingleton();
    const region = gs.getCurrentRegion();
    const staticData = testController.stateManager.getStaticData?.();
    const regionLocations = staticData?.regions?.get(region)?.locations ?? [];
    testController.assertEqual(`region ${region} has a checkable location`, true, regionLocations.length > 0);
    if (regionLocations.length === 0) return testController.getOverallResult();
    const locationName = regionLocations[0].name;

    const isChecked = () => {
        const snap = testController.stateManager.getSnapshot();
        const set = snap?.checkedLocations;
        return set instanceof Set ? set.has(locationName)
            : Array.isArray(set) && set.includes(locationName);
    };
    const dispatchCheck = () => {
        window.eventDispatcher.publish(
            'iframeAdapter', 'user:locationCheck',
            { locationName, regionName: region, originator: 'textAdventureWrapperTests' },
            { initialTarget: 'bottom' },
        );
    };

    // ── Half 1: NOT parked → blocked with feedback ────────────────
    testController.assertEqual('location not yet checked before the blocked click', false, isChecked());
    let ignoredPayload = null;
    const unsubscribe = testController.eventBus.subscribe('loops:clickIgnored', (data) => {
        if (!ignoredPayload) ignoredPayload = data;
    });
    testController.log(`Dispatching check for '${locationName}' with the queue NOT running (must be blocked)`);
    dispatchCheck();
    await new Promise(r => setTimeout(r, 1500));
    await testController.stateManager.pingWorker('after-blocked-click', 3000);
    testController.assertEqual(
        `blocked: '${locationName}' was NOT checked while no Manual/Record block is parked`,
        false, isChecked());
    testController.assertEqual(
        'loops:clickIgnored feedback fired for the blocked click',
        true, !!ignoredPayload);
    if (ignoredPayload) {
        testController.log(`blocked-click feedback: kind=${ignoredPayload.kind}, reason=${ignoredPayload.reason}`);
    }
    try { unsubscribe?.(); } catch { /* ignore */ }

    // ── Half 2: parked Manual block → the same check performs ─────
    const exits = staticData?.regions?.get(region)?.exits ?? [];
    const exit = exits.find(e => e.connected_region);
    testController.assertEqual('an exit was resolvable from staticData', true, !!exit);
    if (!exit) return testController.getOverallResult();

    const loopStateSingleton = (await import('../../loops/loopStateSingleton.js')).default;
    const { resolveQueueBlocks } = await import('../../loops/blockIdentity.js');
    const savedNoReset = gs.noManaDepletionReset;
    try {
        gs.noManaDepletionReset = true;
        gs.updatePath(exit.connected_region, exit.name, region);
        const { visits } = resolveQueueBlocks(loopStateSingleton.getActionQueue());
        const visit = [...visits].reverse().find(v => v.name === region);
        testController.assertEqual(`resolved a queue block for ${region}`, true, !!visit);
        if (!visit) return testController.getOverallResult();
        loopStateSingleton.setBlockMode(region, visit.instance, 'manual');
        loopStateSingleton.startProcessing();
        const parked = await testController.pollForCondition(
            () => loopStateSingleton._manualActionEntered === true,
            'queue parked on the Manual block',
            8000, 100,
        );
        testController.assertEqual('queue parked on the Manual block', true, !!parked);
        if (!parked) return testController.getOverallResult();

        testController.log(`Dispatching the same check while PARKED (must perform)`);
        const snapshotPromise = testController.waitForEvent('stateManager:snapshotUpdated', 5000)
            .catch(() => null);
        dispatchCheck();
        await snapshotPromise;
        await testController.stateManager.pingWorker('after-parked-click', 3000);
        testController.assertEqual(
            `allowed: '${locationName}' checked while parked on a matching Manual block`,
            true, isChecked());
    } finally {
        gs.noManaDepletionReset = savedNoReset;
        // Leave loop mode OFF: nothing auto-disables it on preset switch,
        // and a leaked active flag turns the strict gate loose on later
        // tests' (non-loop) worlds.
        gs.setLoopModeActive(false);
    }

    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-location-check-loop-mode-passthrough',
    name: 'Wrapper: loop-mode checks are gated — blocked unparked, allowed while parked',
    description: 'M3b strict action gate: with loop mode active, a location check is '
               + 'blocked (with loops:clickIgnored feedback) while no Manual/Record '
               + 'block is parked, and the same check performs for real once the '
               + 'queue parks on a Manual block in the region. Rewritten from the '
               + 'pre-M3b pass-through regression, which asserted the retired '
               + 'free-play default.',
    testFunction: locationCheckLoopModePassThrough,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓ PRESET SIDECARS G2a — **THE COMPASS GRID RENDERS A PROCGEN ROOM'S SIDES.**
 *
 * The bridge's primary world is built from `staticData.regions`, which carries
 * no side; a procgen room's sides live only in its sidecar payload, and the
 * bridge re-applies them on `textAdventure:loadRegion`. That event carries the
 * DESERIALIZED world (`exits: Map`) — and until G2a the bridge's read guarded
 * `Array.isArray(world.exits)`, so it returned early on every region, no exit
 * carried a side, and the engine fell back to its flat list (`useCompass`
 * false). This row generates the TASW_SPIRAL world, mounts the wrapper, and
 * asserts, against the payload the document itself carries:
 *   1. the engine rendered the compass grid (`.tae-exits-grid`);
 *   2. every exit link of the current room sits in the cell of its payload
 *      `side` — none in the centre cell, none missing;
 *   3. a click on a sided, accessible exit moves the player to that exit's
 *      `targetRegion`.
 */
async function compassGridRendersProcgenSides(testController) {
    let rulesJson;
    try {
        ({ rulesJson } = buildTaswSpiralRules('shuffled-spiral-compass-test'));
    } catch (e) {
        testController.log(`building the spiral threw: ${e.message}`, 'error');
        testController.reportCondition('generated shuffled-spiral rules', false);
        return testController.getOverallResult();
    }
    testController.reportCondition('generated shuffled-spiral rules', true);
    const sidecars = rulesJson.preset_sidecars?.['1'] ?? {};

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    // A prior row may have left loop mode on, which intercepts region moves.
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);

    const rulesLoadedPromise = testController.waitForEvent('stateManager:rulesLoaded', 8000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: rulesJson,
        selectedPlayerId: '1',
        sourceName: 'procgenPipeline-test',
    });
    await rulesLoadedPromise;
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded into frontend', true);

    testController.eventBus.publish('ui:activatePanel', {
        panelId: 'textAdventureSubstrateWrapperPanel',
    });

    const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
    const currentRoom = () => {
        const region = gs.getCurrentRegion();
        return sidecars[region]?.substrate === 'text_adventure' ? region : null;
    };
    const inRoom = await testController.pollForCondition(
        () => currentRoom() !== null && iframeDoc()?.querySelector('.tae-actions') !== null,
        'the wrapper rendered a text-adventure room of the generated world',
        15000, 300,
    );
    testController.reportCondition('the wrapper rendered a text-adventure room of the generated world', !!inRoom);
    if (!inRoom) return testController.getOverallResult();
    const region = currentRoom();
    const payloadExits = sidecars[region].playable_payload.exits;
    const sideOf = new Map(payloadExits.map((e) => [e.exitName ?? e.exit_id, e.side]));
    testController.log(`room ${region}: payload sides ${JSON.stringify([...sideOf])}`);

    const grid = await testController.pollForCondition(
        () => iframeDoc()?.querySelector('.tae-exits-grid') !== null,
        'the engine rendered the compass grid (useCompass)',
        8000, 200,
    );
    testController.reportCondition('the engine rendered the compass grid (useCompass)', !!grid);
    if (!grid) return testController.getOverallResult();

    // Discovery mode hides an exit until explored; explore until every exit
    // of the room is a real link.
    const exitLinks = () => [...iframeDoc().querySelectorAll('.tae-exits-grid [data-exit-id]')];
    for (let i = 0; i < 20 && exitLinks().length < payloadExits.length; i++) {
        const explore = iframeDoc().querySelector('[data-action="explore"]');
        if (!explore) break;
        explore.dispatchEvent(new explore.ownerDocument.defaultView.MouseEvent('click', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 200));
    }
    const links = exitLinks();
    testController.assertEqual(`every exit of ${region} is a link in the grid`, payloadExits.length, links.length);

    const misplaced = [];
    for (const link of links) {
        const cell = link.closest('.tae-exits-cell');
        const cellSide = [...(cell?.classList ?? [])]
            .map((c) => c.match(/^tae-exits-cell-([a-z])$/)?.[1]?.toUpperCase())
            .find(Boolean);
        const want = sideOf.get(link.dataset.exitId);
        if (!want || cellSide !== want) misplaced.push(`${link.dataset.exitId}: cell ${cellSide} ≠ payload ${want}`);
    }
    testController.assertEqual(`every exit link of ${region} sits in its payload side's cell`, '', misplaced.join('; '));

    const target = links.find((l) => l.classList.contains('tae-link-accessible')
        && sidecars[region].playable_payload.exits.some((e) => (e.exitName ?? e.exit_id) === l.dataset.exitId));
    testController.reportCondition('a sided accessible exit to click', !!target);
    if (!target) return testController.getOverallResult();
    const targetRegion = payloadExits.find((e) => (e.exitName ?? e.exit_id) === target.dataset.exitId).targetRegion;
    testController.log(`clicking ${target.dataset.exitId} (${sideOf.get(target.dataset.exitId)}) → ${targetRegion}`);
    target.dispatchEvent(new target.ownerDocument.defaultView.MouseEvent('click', { bubbles: true, cancelable: true }));
    const moved = await testController.pollForCondition(
        () => gs.getCurrentRegion() === targetRegion,
        `the click moved the player to ${targetRegion}`,
        8000, 200,
    );
    testController.assertEqual(`the click on a sided exit moved the player to ${targetRegion}`, true, !!moved);

    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-compass-grid-renders-procgen-sides',
    name: 'Wrapper: a generated text-adventure room renders its exits on the compass grid by side',
    description: 'Generates the shuffled-spiral world, mounts the wrapper, and asserts the engine '
               + 'rendered the compass grid with every exit of the current room in the cell of its '
               + 'sidecar payload side, then clicks a sided exit and asserts the move. Proves the '
               + 'bridge reads the deserialized world\'s exit Map (G2a).',
    testFunction: compassGridRendersProcgenSides,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ PRESET SIDECARS G2b-1 — **A DOCUMENT'S GATE HOLDS AT PLAY.**
 *
 * The ten rows above generate the shuffled SPIRAL, whose text-adventure rooms
 * are ungated (`True_` everywhere — a room places no obstacle), so none of them
 * can see a gate. This row loads the committed gated top-down fixture
 * (`procgen_topdown/AP_11`) and asserts, with every name READ OFF THE DOCUMENT:
 *   1. in the first text-adventure room reached from the start region, every
 *      gated exit link is `tae-link-inaccessible` and a click on each does NOT
 *      move the player (the negative is held for `GATE_SETTLE_MS`, and that
 *      budget is then compared with the measured latency of a real move);
 *   2. granting the items the first gated `Has` exit names makes it
 *      accessible, and a click moves the player to its target;
 *   3. back in that room, a gated location is inaccessible and a click checks
 *      nothing, until every item its rule names is granted — then a click
 *      checks it.
 * ⚠ It proves the DOCUMENT's rule holds at play; the payload's gates equal the
 * document's by the corpus control (`check-sidecar-fields`' rule-agreement
 * layer), not by this row.
 */
const GATED_TA_PRESET_PATH = './presets/procgen_topdown/AP_11/AP_11_rules.json';
/**
 * ⛓ How long a click on an inaccessible link is watched for a move that must
 * not happen. ⛔ A margin is MEASURED: the row times the real move of step 2
 * and reports the ratio, so a budget shorter than the app's own move latency
 * reds instead of passing vacuously.
 */
const GATE_SETTLE_MS = 2000;
const GATE_SETTLE_MIN_RATIO = 4;

/** The item names a `Has` / `HasAll` rule requires, read off the rule; null for any other shape. */
function itemsOfRule(rule) {
    if (rule?.rule === 'Has' && typeof rule.args?.item_name === 'string') return [rule.args.item_name];
    if (rule?.rule === 'HasAll' && Array.isArray(rule.args?.item_names)) return [...rule.args.item_names];
    return null;
}

async function gateHoldsInPlay(testController) {
    const doc = await (await fetch(GATED_TA_PRESET_PATH)).json();
    const slot = '1';
    const regions = doc.regions[slot];
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const isRoom = (name) => sidecars[name]?.substrate === 'text_adventure';
    const gated = (r) => !!r && r.rule !== 'True_';

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);

    const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: doc, selectedPlayerId: slot, sourceName: 'tasw-gate-holds-in-play',
    });
    await rulesLoaded;
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    // ⛔ IDENTITY, not existence (trap 1302): the app may be loading its own default.
    const docRegions = JSON.stringify(Object.keys(regions).sort());
    const loaded = await testController.pollForCondition(() => {
        const sd = testController.stateManager.getStaticData?.();
        return testController.stateManager.getGameName?.() === doc.game_name
            && !!sd?.regions && JSON.stringify([...sd.regions.keys()].sort()) === docRegions;
    }, `the loaded document is ${GATED_TA_PRESET_PATH} (game + region set)`, 10000, 100);
    testController.reportCondition(`the loaded document is ${GATED_TA_PRESET_PATH} (game "${doc.game_name}", `
        + `${Object.keys(regions).length} regions)`, !!loaded);
    if (!loaded) return testController.getOverallResult();

    // ⛓ The room: the first text-adventure region an UNGATED exit of a start region reaches,
    //   holding a gated exit and a gated location.
    const starts = doc.start_regions?.[slot]?.default ?? doc.start_regions?.[slot] ?? [];
    let start = null;
    let entry = null;
    for (const s of [...(Array.isArray(starts) ? starts : []), ...Object.keys(regions)]) {
        const e = (regions[s]?.exits ?? []).find((x) => !gated(x.access_rule) && isRoom(x.connected_region)
            && (regions[x.connected_region].exits ?? []).some((y) => itemsOfRule(y.access_rule)?.length)
            && (regions[x.connected_region].locations ?? []).some((l) => itemsOfRule(l.access_rule)?.length));
        if (e) { start = s; entry = e; break; }
    }
    testController.reportCondition('⛓ premise: the document has a gated text-adventure room behind an open exit',
        !!entry);
    if (!entry) return testController.getOverallResult();
    const room = entry.connected_region;
    const roomExits = regions[room].exits;
    const gatedExits = roomExits.filter((x) => gated(x.access_rule));
    const opener = gatedExits.find((x) => itemsOfRule(x.access_rule)?.length);
    const gatedLocation = regions[room].locations.find((l) => itemsOfRule(l.access_rule)?.length);
    const held = () => {
        const inv = testController.stateManager.getSnapshot()?.inventory ?? {};
        return (name) => (inv[name] ?? 0) > 0;
    };
    const needed = [...new Set([...itemsOfRule(opener.access_rule), ...itemsOfRule(gatedLocation.access_rule)])];
    testController.reportCondition(`⛓ premise: none of the gate items is held at load (${needed.join(', ')})`,
        needed.every((n) => !held()(n)));
    testController.log(`start ${start} --${entry.name}--> ${room}; gated exits ${gatedExits.map((x) => x.name)}; `
        + `opener ${opener.name} → ${opener.connected_region}; gated location "${gatedLocation.name}"`);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
    const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
    const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
        { bubbles: true, cancelable: true }));
    const linkFor = (attr, id) => [...(iframeDoc()?.querySelectorAll(`[${attr}]`) ?? [])]
        .find((l) => l.getAttribute(attr) === id) ?? null;
    const exploreUntil = async (done) => {
        for (let i = 0; i < 20 && !done(); i++) {
            const explore = iframeDoc()?.querySelector('[data-action="explore"]');
            if (!explore) break;
            click(explore);
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 200));
        }
        return done();
    };
    /** Hold a NEGATIVE: the region must still be `region` at every poll for `GATE_SETTLE_MS`. */
    const staysIn = async (region) => {
        const until = Date.now() + GATE_SETTLE_MS;
        while (Date.now() < until) {
            if (gs.getCurrentRegion() !== region) return false;
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 100));
        }
        return gs.getCurrentRegion() === region;
    };

    // ⛓ Into the room. MEASURED (G2b-1): on load the app itself moves the player
    //   through the start region's lone open exit, so the wrapper may already be
    //   in the room; when it is still at the start, the exit is clicked as a player would.
    const mounted = await testController.pollForCondition(
        () => [start, room].includes(gs.getCurrentRegion()) && iframeDoc()?.querySelector('.tae-actions') !== null,
        `the wrapper rendered ${start} or ${room}`, 15000, 300);
    testController.reportCondition(`the wrapper rendered ${start} or ${room}`, !!mounted);
    if (!mounted) {
        testController.log(`current region ${JSON.stringify(gs.getCurrentRegion())}; iframe `
            + `${document.querySelector('iframe.tasw-iframe') ? 'present' : 'absent'}`, 'error');
        return testController.getOverallResult();
    }
    if (gs.getCurrentRegion() === start) {
        const atStart = await exploreUntil(() => !!linkFor('data-exit-id', entry.name));
        testController.reportCondition(`the wrapper rendered ${start}'s exit ${entry.name}`, !!atStart);
        if (!atStart) return testController.getOverallResult();
        click(linkFor('data-exit-id', entry.name));
    } else {
        testController.log(`the app entered ${room} from ${start} on load (${entry.name} is open)`);
    }
    const inRoom = await testController.pollForCondition(() => gs.getCurrentRegion() === room,
        `the player is in ${room}`, 8000, 100);
    testController.reportCondition(`the player is in ${room}`, !!inRoom);
    if (!inRoom) return testController.getOverallResult();

    const allRendered = () => roomExits.every((x) => !!linkFor('data-exit-id', x.name))
        && !!linkFor('data-item-id', gatedLocation.name);
    testController.reportCondition(`every exit of ${room} and "${gatedLocation.name}" rendered as a link`,
        await exploreUntil(allRendered));

    // (1) every gated exit: inaccessible, and a click does not move.
    for (const x of gatedExits) {
        const link = linkFor('data-exit-id', x.name);
        testController.reportCondition(`${room}: gated exit ${x.name} is tae-link-inaccessible`,
            !!link && link.classList.contains('tae-link-inaccessible'));
        if (link) click(link);
        testController.reportCondition(`${room}: a click on gated ${x.name} leaves the player in ${room} `
            + `for ${GATE_SETTLE_MS} ms`, await staysIn(room));
    }

    // (2) grant the opener's items → accessible → a click moves.
    for (const n of itemsOfRule(opener.access_rule)) {
        // eslint-disable-next-line no-await-in-loop
        await testController.stateManager.addItemToInventory(n, 1);
    }
    await testController.stateManager.pingWorker('after-opener-items', 3000);
    const opened = await testController.pollForCondition(
        () => linkFor('data-exit-id', opener.name)?.classList.contains('tae-link-accessible'),
        `${opener.name} becomes accessible once ${itemsOfRule(opener.access_rule).join(', ')} is held`, 8000, 100);
    testController.reportCondition(`${opener.name} becomes tae-link-accessible once `
        + `${itemsOfRule(opener.access_rule).join(', ')} is held`, !!opened);
    if (!opened) return testController.getOverallResult();
    const t0 = Date.now();
    click(linkFor('data-exit-id', opener.name));
    const moved = await testController.pollForCondition(() => gs.getCurrentRegion() === opener.connected_region,
        `the click on ${opener.name} moved the player to ${opener.connected_region}`, 8000, 50);
    const moveMs = Date.now() - t0;
    testController.reportCondition(`the click on ${opener.name} moved the player to ${opener.connected_region}`,
        !!moved);
    testController.reportCondition(`⛓ the negative settle (${GATE_SETTLE_MS} ms) is ≥ ${GATE_SETTLE_MIN_RATIO}× `
        + `the measured move latency (${moveMs} ms)`, !!moved && GATE_SETTLE_MS >= GATE_SETTLE_MIN_RATIO * moveMs);
    if (!moved) return testController.getOverallResult();

    // (3) back in the room: the gated location refuses, until its items are held.
    window.eventDispatcher?.publish('test', 'user:regionMove', {
        sourceRegion: opener.connected_region, targetRegion: room, exitName: null,
    }, { initialTarget: 'bottom' });
    const back = await testController.pollForCondition(() => gs.getCurrentRegion() === room
        && !!linkFor('data-item-id', gatedLocation.name), `back in ${room} with "${gatedLocation.name}" rendered`,
    8000, 100) || await exploreUntil(() => gs.getCurrentRegion() === room && !!linkFor('data-item-id', gatedLocation.name));
    testController.reportCondition(`back in ${room} with "${gatedLocation.name}" rendered`, !!back);
    if (!back) return testController.getOverallResult();
    const checked = () => {
        const set = testController.stateManager.getSnapshot()?.checkedLocations;
        return set instanceof Set ? set.has(gatedLocation.name) : (Array.isArray(set) && set.includes(gatedLocation.name));
    };
    const locItems = itemsOfRule(gatedLocation.access_rule);
    const missing = locItems.filter((n) => !held()(n));
    testController.reportCondition(`⛓ premise: "${gatedLocation.name}" still lacks ${missing.join(', ')}`,
        missing.length > 0);
    const locLink = linkFor('data-item-id', gatedLocation.name);
    testController.reportCondition(`"${gatedLocation.name}" is tae-link-inaccessible without ${missing.join(', ')}`,
        !!locLink && locLink.classList.contains('tae-link-inaccessible'));
    if (locLink) click(locLink);
    await new Promise((r) => setTimeout(r, GATE_SETTLE_MS));
    await testController.stateManager.pingWorker('after-blocked-check', 3000);
    testController.reportCondition(`a click on inaccessible "${gatedLocation.name}" checks nothing for `
        + `${GATE_SETTLE_MS} ms`, !checked());
    for (const n of missing) {
        // eslint-disable-next-line no-await-in-loop
        await testController.stateManager.addItemToInventory(n, 1);
    }
    await testController.stateManager.pingWorker('after-location-items', 3000);
    const locOpen = await testController.pollForCondition(
        () => linkFor('data-item-id', gatedLocation.name)?.classList.contains('tae-link-accessible'),
        `"${gatedLocation.name}" becomes accessible once ${locItems.join(', ')} are held`, 8000, 100);
    testController.reportCondition(`"${gatedLocation.name}" becomes tae-link-accessible once `
        + `${locItems.join(', ')} are held`, !!locOpen);
    if (!locOpen) return testController.getOverallResult();
    click(linkFor('data-item-id', gatedLocation.name));
    const didCheck = await testController.pollForCondition(checked,
        `the click checks "${gatedLocation.name}"`, 8000, 100);
    testController.reportCondition(`the click checks "${gatedLocation.name}"`, !!didCheck);
    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-gate-holds-in-play',
    name: 'Wrapper: a committed document\'s exit and location gates hold at play in a text-adventure room',
    description: 'Loads procgen_topdown/AP_11 (identity wait), enters its gated text-adventure room by a click, '
               + 'asserts every gated exit is inaccessible and a click does not move, grants the items the '
               + 'first gated exit names and asserts it opens and moves, then asserts a gated location '
               + 'refuses until its items are held. Every name is read off the document (G2b-1).',
    testFunction: gateHoldsInPlay,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ CONCEPT LIBRARY T2, D4 — **A CONCEPT'S PROSE IS WHAT THE PLAYER READS.**
 *
 * The world is the committed gated fixture `procgen_topdown/AP_11`, loaded
 * as `tasw-gate-holds-in-play` loads it, with ONE exit re-gated IN THE TEST:
 * the first `Has`-gated exit of the first text-adventure room behind an open
 * exit becomes `Has(Progressive Sword)` in the document, `Progressive Sword`
 * joins the item table, and the room's payload is REWRITTEN THROUGH THE
 * ENTRY'S OWN HOOKS (`deserializeWorld` → `placeFromRules` with
 * `params.concepts: ['guardian', 'sword']` → `extractPathsAndObstacles` →
 * `serializeWorld`), so the `prose` it carries is the one `placeFromRules`
 * selected. ⚠ Not built through the pipeline: the seam that hands
 * `params.concepts` to `placeFromRules` is T1's. Asserts:
 *   1. without the sword the exit is inaccessible, a click does not move, and
 *      the line the engine displayed is the guardian's `blocked` prose (not
 *      the generic "You can't go that way");
 *   2. with the sword the exit opens, a click moves the player, and the line
 *      displayed is the guardian's `passedWith` prose.
 * The fetched document is mutated in memory only; the sword is removed after.
 */
const CONCEPT_SWORD = 'Progressive Sword';

async function conceptProseInPlay(testController) {
    const doc = await (await fetch(GATED_TA_PRESET_PATH)).json();
    const slot = '1';
    const regions = doc.regions[slot];
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const isRoom = (name) => sidecars[name]?.substrate === 'text_adventure';
    const gated = (r) => !!r && r.rule !== 'True_';
    const entryTA = substrateRegistry.get('text_adventure');
    testController.reportCondition('⛓ premise: the text_adventure entry declares conceptRealisations and a default content pack',
        !!entryTA?.conceptRealisations?.guardian && !!entryTA?.defaultContentPack);
    if (!entryTA?.conceptRealisations?.guardian || !entryTA?.defaultContentPack) return testController.getOverallResult();
    // ⛓ CONTENT SETS R1 — the words are the default pack's, which the app's boot preloaded.
    const contentSet = defaultContentSetOf([entryTA.defaultContentPack]);
    const G = presentedProse(contentSet, 'gate', 'guardian');

    // ⛓ The room and its exit: as tasw-gate-holds-in-play finds them, read off the document.
    const starts = doc.start_regions?.[slot]?.default ?? [];
    let start = null;
    let entry = null;
    for (const s of [...(Array.isArray(starts) ? starts : []), ...Object.keys(regions)]) {
        const e = (regions[s]?.exits ?? []).find((x) => !gated(x.access_rule) && isRoom(x.connected_region)
            && (regions[x.connected_region].exits ?? []).some((y) => itemsOfRule(y.access_rule)?.length === 1));
        if (e) { start = s; entry = e; break; }
    }
    testController.reportCondition('⛓ premise: the document has a Has-gated text-adventure exit behind an open exit',
        !!entry);
    if (!entry) return testController.getOverallResult();
    const room = entry.connected_region;
    const guarded = regions[room].exits.find((x) => itemsOfRule(x.access_rule)?.length === 1);
    const target = guarded.connected_region;
    const SWORD_RULE = { rule: 'Has', args: { item_name: CONCEPT_SWORD } };

    // ⛓ Re-gate it with the sword: the document's rule, the item table, and the payload through the entry.
    guarded.access_rule = structuredClone(SWORD_RULE);
    doc.items[slot][CONCEPT_SWORD] = {
        name: CONCEPT_SWORD, id: 9001, classification: 'progression', groups: ['Everything'],
    };
    const payload = sidecars[room].playable_payload;
    testController.reportCondition(`⛓ premise: ${room}'s payload lists exit ${guarded.name} by its exit_id`,
        payload.exits.some((e) => e.exit_id === guarded.name));
    const world = entryTA.deserializeWorld(payload);
    entryTA.placeFromRules(world, {
        exit_rules: { [guarded.name]: SWORD_RULE }, params: { concepts: ['guardian', 'sword'], contentSet },
    });
    const rewritten = entryTA.serializeWorld(world, entryTA.extractPathsAndObstacles(world, { regionId: room }));
    sidecars[room].playable_payload = {
        ...rewritten,
        ...('fogEnabled' in payload ? { fogEnabled: payload.fogEnabled } : {}),
        ...('manaEnabled' in payload ? { manaEnabled: payload.manaEnabled } : {}),
    };
    const written = rewritten.prose?.exits?.[guarded.name];
    testController.assertEqual(`placeFromRules wrote the guardian's two messages on ${guarded.name}`,
        JSON.stringify([G.blocked, G.passedWith]),
        JSON.stringify([written?.inaccessibleMessage, written?.moveMessage]));
    testController.assertEqual(`the payload's gate on ${guarded.name} is the sword rule`,
        JSON.stringify(SWORD_RULE), JSON.stringify(rewritten.exitGates?.[guarded.name]));
    if (!written) return testController.getOverallResult();
    const wantBlocked = processMessageTemplate(G.blocked, { exitName: guarded.name, destinationRegion: target });
    const wantPassed = processMessageTemplate(G.passedWith, { exitName: guarded.name, destinationRegion: target });

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    let swordGranted = false;
    try {
        const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
        testController.eventBus.publish('files:jsonLoaded', {
            jsonData: doc, selectedPlayerId: slot, sourceName: 'tasw-concept-prose-in-play',
        });
        await rulesLoaded;
        await testController.stateManager.pingWorker('after-rules-load', 3000);
        // ⛔ IDENTITY, not existence (trap 1302): the rewritten rule is what the worker holds.
        const loaded = await testController.pollForCondition(() => {
            const sd = testController.stateManager.getStaticData?.();
            const ex = sd?.regions?.get?.(room)?.exits?.find((x) => x.name === guarded.name);
            return testController.stateManager.getGameName?.() === doc.game_name
                && JSON.stringify(ex?.access_rule) === JSON.stringify(SWORD_RULE);
        }, `the loaded document is AP_11 with ${guarded.name} gated on ${CONCEPT_SWORD}`, 10000, 100);
        testController.reportCondition(`the loaded document is AP_11 with ${guarded.name} gated on ${CONCEPT_SWORD}`,
            !!loaded);
        if (!loaded) return testController.getOverallResult();
        testController.log(`start ${start} --${entry.name}--> ${room}; guarded ${guarded.name} → ${target}`);

        testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
        const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
        const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
            { bubbles: true, cancelable: true }));
        const linkFor = (id) => [...(iframeDoc()?.querySelectorAll('[data-exit-id]') ?? [])]
            .find((l) => l.getAttribute('data-exit-id') === id) ?? null;
        const messages = () => [...(iframeDoc()?.querySelectorAll('.tae-msg') ?? [])].map((m) => m.textContent);
        const exploreUntil = async (done) => {
            for (let i = 0; i < 20 && !done(); i++) {
                const explore = iframeDoc()?.querySelector('[data-action="explore"]');
                if (!explore) break;
                click(explore);
                // eslint-disable-next-line no-await-in-loop
                await new Promise((r) => setTimeout(r, 200));
            }
            return done();
        };

        const mounted = await testController.pollForCondition(
            () => [start, room].includes(gs.getCurrentRegion()) && iframeDoc()?.querySelector('.tae-actions') !== null,
            `the wrapper rendered ${start} or ${room}`, 15000, 300);
        testController.reportCondition(`the wrapper rendered ${start} or ${room}`, !!mounted);
        if (!mounted) return testController.getOverallResult();
        if (gs.getCurrentRegion() === start) {
            const atStart = await exploreUntil(() => !!linkFor(entry.name));
            testController.reportCondition(`the wrapper rendered ${start}'s exit ${entry.name}`, !!atStart);
            if (!atStart) return testController.getOverallResult();
            click(linkFor(entry.name));
        }
        const inRoom = await testController.pollForCondition(() => gs.getCurrentRegion() === room,
            `the player is in ${room}`, 8000, 100);
        testController.reportCondition(`the player is in ${room}`, !!inRoom);
        if (!inRoom) return testController.getOverallResult();
        testController.reportCondition(`${guarded.name} rendered as a link`, await exploreUntil(() => !!linkFor(guarded.name)));

        // (1) without the sword: refused, and the blocked prose is what the engine displayed.
        testController.reportCondition(`⛓ premise: ${CONCEPT_SWORD} is not held`,
            !((testController.stateManager.getSnapshot()?.inventory ?? {})[CONCEPT_SWORD] > 0));
        const link = linkFor(guarded.name);
        testController.reportCondition(`${guarded.name} is tae-link-inaccessible without the sword`,
            !!link && link.classList.contains('tae-link-inaccessible'));
        const before = messages().length;
        if (link) click(link);
        const saidBlocked = await testController.pollForCondition(
            () => messages().slice(before).includes(wantBlocked),
            `the engine displayed the guardian's blocked prose for ${guarded.name}`, 5000, 100);
        testController.reportCondition(`the engine displayed the guardian's blocked prose for ${guarded.name}`,
            !!saidBlocked);
        testController.reportCondition('…and not the generic line',
            !messages().slice(before).some((m) => m.startsWith("You can't go that way")));
        const until = Date.now() + GATE_SETTLE_MS;
        let stayed = true;
        while (Date.now() < until) {
            if (gs.getCurrentRegion() !== room) { stayed = false; break; }
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 100));
        }
        testController.reportCondition(`the click on guarded ${guarded.name} leaves the player in ${room} `
            + `for ${GATE_SETTLE_MS} ms`, stayed);

        // (2) with the sword: the move succeeds, and the passedWith prose is what the engine displayed.
        await testController.stateManager.addItemToInventory(CONCEPT_SWORD, 1);
        swordGranted = true;
        await testController.stateManager.pingWorker('after-sword', 3000);
        const opened = await testController.pollForCondition(
            () => linkFor(guarded.name)?.classList.contains('tae-link-accessible'),
            `${guarded.name} becomes accessible once ${CONCEPT_SWORD} is held`, 8000, 100);
        testController.reportCondition(`${guarded.name} becomes tae-link-accessible once ${CONCEPT_SWORD} is held`,
            !!opened);
        if (!opened) return testController.getOverallResult();
        const beforeMove = messages().length;
        let saidPassed = false;
        click(linkFor(guarded.name));
        const moved = await testController.pollForCondition(() => {
            saidPassed ||= messages().slice(beforeMove).includes(wantPassed);
            return gs.getCurrentRegion() === target;
        }, `the click on ${guarded.name} moved the player to ${target}`, 8000, 50);
        saidPassed ||= messages().slice(beforeMove).includes(wantPassed);
        testController.reportCondition(`the click on ${guarded.name} moved the player to ${target}`, !!moved);
        testController.reportCondition(`the engine displayed the guardian's passedWith prose for ${guarded.name}`,
            saidPassed);
        return testController.getOverallResult();
    } finally {
        if (swordGranted) await testController.stateManager.removeItemFromInventory(CONCEPT_SWORD, 1);
    }
}

registerTest({
    id: 'tasw-concept-prose-in-play',
    name: 'Wrapper: a guardian-gated exit speaks the concept\'s prose — blocked without the sword, passed with it',
    description: 'Loads procgen_topdown/AP_11 with one text-adventure exit re-gated on Progressive Sword and its '
               + 'room payload rewritten through the entry\'s own hooks with params.concepts [guardian, sword]; '
               + 'asserts the move is refused and the guardian\'s blocked prose is displayed, then grants the '
               + 'sword and asserts the move succeeds with the passedWith prose displayed (concept library T2).',
    testFunction: conceptProseInPlay,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ CONTENT SETS R1 — **A ROOM'S PLACE IS WHAT THE PLAYER SEES.** A theme's
 * `place` concept is baked into a room's payload `prose` as `name` and
 * `description` (pinned in node: `textAdventureContent.test.js`); this row holds
 * the bridge's half. The world is `procgen_topdown/AP_11` with ONE text-adventure
 * room behind an open exit given a place IN THE TEST (its payload's `prose`
 * gains `name` and `description`; the document is mutated in memory only).
 * Asserts, on entering that room: the arrival line the engine displayed is the
 * place's description (its `{regionName}` filled), not "You are in …", and the
 * room's title is the place's name.
 */
const PLACE_IN_PLAY = Object.freeze({
    name: 'The Waiting Room',
    description: 'A plain room that knows it is {regionName}. The exits are where the generator left them.',
});

async function roomPlaceInPlay(testController) {
    const doc = await (await fetch(GATED_TA_PRESET_PATH)).json();
    const slot = '1';
    const regions = doc.regions[slot];
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const isRoom = (name) => sidecars[name]?.substrate === 'text_adventure';
    const gated = (r) => !!r && r.rule !== 'True_';
    const starts = doc.start_regions?.[slot]?.default ?? [];
    let start = null;
    let entry = null;
    for (const s of [...(Array.isArray(starts) ? starts : []), ...Object.keys(regions)]) {
        const e = (regions[s]?.exits ?? []).find((x) => !gated(x.access_rule) && isRoom(x.connected_region)
            && x.connected_region !== s);
        if (e) { start = s; entry = e; break; }
    }
    testController.reportCondition('⛓ premise: the document has a text-adventure room behind an open exit', !!entry);
    if (!entry) return testController.getOverallResult();
    const room = entry.connected_region;
    const payload = sidecars[room].playable_payload;
    payload.prose = { ...PLACE_IN_PLAY, exits: { ...(payload.prose?.exits ?? {}) }, locations: { ...(payload.prose?.locations ?? {}) } };
    const wantLine = processMessageTemplate(PLACE_IN_PLAY.description, { regionName: room });

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: doc, selectedPlayerId: slot, sourceName: 'tasw-room-place-in-play',
    });
    await rulesLoaded;
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.log(`start ${start} --${entry.name}--> ${room} (given the place "${PLACE_IN_PLAY.name}")`);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
    const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
    const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
        { bubbles: true, cancelable: true }));
    const linkFor = (id) => [...(iframeDoc()?.querySelectorAll('[data-exit-id]') ?? [])]
        .find((l) => l.getAttribute('data-exit-id') === id) ?? null;
    const messages = () => [...(iframeDoc()?.querySelectorAll('.tae-msg') ?? [])].map((m) => m.textContent);
    const title = () => iframeDoc()?.querySelector('.tae-actions-title')?.textContent ?? null;

    const mounted = await testController.pollForCondition(
        () => [start, room].includes(gs.getCurrentRegion()) && iframeDoc()?.querySelector('.tae-actions') !== null,
        `the wrapper rendered ${start} or ${room}`, 15000, 300);
    testController.reportCondition(`the wrapper rendered ${start} or ${room}`, !!mounted);
    if (!mounted) return testController.getOverallResult();
    const before = messages().length;
    if (gs.getCurrentRegion() === start) {
        for (let i = 0; i < 20 && !linkFor(entry.name); i++) {
            const explore = iframeDoc()?.querySelector('[data-action="explore"]');
            if (!explore) break;
            click(explore);
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 200));
        }
        testController.reportCondition(`the wrapper rendered ${start}'s exit ${entry.name}`, !!linkFor(entry.name));
        if (!linkFor(entry.name)) return testController.getOverallResult();
        click(linkFor(entry.name));
    }
    const inRoom = await testController.pollForCondition(() => gs.getCurrentRegion() === room,
        `the player is in ${room}`, 8000, 100);
    testController.reportCondition(`the player is in ${room}`, !!inRoom);
    if (!inRoom) return testController.getOverallResult();
    const said = await testController.pollForCondition(() => messages().includes(wantLine),
        `the engine displayed ${room}'s place description on arrival`, 5000, 100);
    testController.reportCondition(`the engine displayed ${room}'s place description on arrival`, !!said);
    testController.reportCondition(`…and not the generic "You are in ${room}." line`,
        !messages().slice(before).includes(`You are in ${room}.`));
    const titled = await testController.pollForCondition(() => title() === PLACE_IN_PLAY.name,
        `${room}'s title is the place's name`, 5000, 100);
    testController.reportCondition(`${room}'s title is the place's name (it read "${title()}")`, !!titled);
    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-room-place-in-play',
    name: 'Wrapper: a room whose payload carries a place shows its name as the title and its description on arrival',
    description: 'Loads procgen_topdown/AP_11 with one text-adventure room\'s payload prose given a name and a '
               + 'description (a theme\'s place concept, content sets R1); enters the room and asserts the arrival '
               + 'line is the description and the title is the name.',
    testFunction: roomPlaceInPlay,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ CONCEPT LIBRARY T4, D4 — **THE JOINED WORLD SPEAKS ITS CONCEPTS IN PLAY.**
 *
 * The world is the committed `concept_trial` preset (`CONCEPT_TRIAL_STATE`),
 * loaded as a document is loaded and never changed: a text-adventure START
 * whose sword-gated exit carries the GUARDIAN's prose, and a maze whose
 * swim-gated exit is the painted `water_gate_0`. Every name is read off the
 * document. Asserts:
 *   1. the maze region's deserialized world (procgenPlayer's warehouse, what the
 *      maze panel is handed) holds the concept gate's definition — `concept:
 *      'water'`, its colour — and the concept items in the table's colours;
 *   2. without the sword the START's exit is inaccessible, a click does not
 *      move, and the engine displays the guardian's `blocked` prose;
 *   3. with the sword (granted through the state manager, as T2's row grants
 *      it) the exit opens, a click moves the player into the maze, and the
 *      engine displayed the guardian's `passedWith` prose.
 * The sword is removed after. Every line the engine displays is recorded as it
 * is added (a MutationObserver in the iframe): the log is re-rendered on each
 * state change and emptied on a room change (measured, `check-concept-trial-play.mjs`).
 */
const CONCEPT_TRIAL_PRESET_PATH = './presets/concept_trial/AP_1/AP_1_rules.json';

async function conceptTrialPlays(testController) {
    const doc = await (await fetch(CONCEPT_TRIAL_PRESET_PATH)).json();
    const slot = '1';
    const regions = doc.regions[slot];
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const start = regions.Menu.exits[0].connected_region;
    const room = sidecars[start]?.playable_payload;
    const guarded = Object.keys(room?.prose?.exits ?? {})[0] ?? null;
    const guardedExit = room?.exits?.find((e) => e.exit_id === guarded) ?? null;
    const target = guardedExit?.targetRegion ?? null;
    const rule = regions[start]?.exits?.find((x) => x.connected_region === target)?.access_rule ?? null;
    const sword = itemsOfRule(rule)?.[0] ?? null;
    const maze = sidecars[target]?.playable_payload ?? null;
    const [gateId, gate] = Object.entries(maze?.obstacleLib ?? {}).find(([, d]) => typeof d.concept === 'string') ?? [];
    testController.reportCondition(`⛓ premise: ${CONCEPT_TRIAL_PRESET_PATH}'s START ${start} is a text-adventure room whose `
        + `exit ${guarded} → ${target} is gated on ${sword} and carries prose; ${target} is a maze with a concept gate`,
    sidecars[start]?.substrate === 'text_adventure' && !!guarded && !!sword
        && sidecars[target]?.substrate === 'maze' && !!gateId);
    if (!guarded || !sword || !gateId) return testController.getOverallResult();
    const wantBlocked = processMessageTemplate(room.prose.exits[guarded].inaccessibleMessage,
        { exitName: guarded, destinationRegion: target });
    const wantPassed = processMessageTemplate(room.prose.exits[guarded].moveMessage,
        { exitName: guarded, destinationRegion: target });

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    let swordGranted = false;
    let observer = null;
    try {
        const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
        testController.eventBus.publish('files:jsonLoaded', {
            jsonData: doc, selectedPlayerId: slot, sourceName: 'concept-trial-plays',
        });
        await rulesLoaded;
        await testController.stateManager.pingWorker('after-rules-load', 3000);
        // ⛔ IDENTITY, not existence (trap 1302): the app may be loading its own default.
        const docRegions = JSON.stringify(Object.keys(regions).sort());
        const loaded = await testController.pollForCondition(() => {
            const sd = testController.stateManager.getStaticData?.();
            return testController.stateManager.getGameName?.() === doc.game_name
                && !!sd?.regions && JSON.stringify([...sd.regions.keys()].sort()) === docRegions;
        }, `the loaded document is ${CONCEPT_TRIAL_PRESET_PATH} (game + region set)`, 10000, 100);
        testController.reportCondition(`the loaded document is ${CONCEPT_TRIAL_PRESET_PATH}`, !!loaded);
        if (!loaded) return testController.getOverallResult();

        // (1) the maze region's world, as the maze panel is handed it.
        // ⛔ IDENTITY, not existence (trap 1302): the previous document's warehouse can
        //   hold a `region_2_3` too. ⚠ `pollForCondition` answers a boolean, not the
        //   value polled for (measured on this row's first run), so the world is read after.
        const docSidecars = JSON.stringify(Object.keys(sidecars).sort());
        const getWarehouse = () => window.centralRegistry?.getPublicFunction('procgenPlayer', 'getWarehouse')?.();
        const ours = await testController.pollForCondition(() => {
            const w = getWarehouse();
            return !!w?.regions && JSON.stringify([...w.regions.keys()].sort()) === docSidecars
                && !!w.regions.get(target)?.world?.obstacleLib?.[gateId];
        }, `procgenPlayer's warehouse is this document's (its regions) and ${target} holds ${gateId}`, 10000, 100);
        testController.reportCondition(`procgenPlayer's warehouse is this document's and ${target}'s world holds ${gateId}`,
            !!ours);
        const mazeWorld = ours ? getWarehouse()?.regions?.get(target)?.world ?? null : null;
        const def = mazeWorld?.obstacleLib?.[gateId];
        testController.assertEqual(`${target}'s world holds ${gateId} as a concept gate (concept, colour, symbol)`,
            JSON.stringify({ concept: gate.concept, color: gate.color, symbol: gate.symbol, clear_rule: gate.clear_rule }),
            JSON.stringify({ concept: def?.concept, color: def?.color, symbol: def?.symbol, clear_rule: def?.clear_rule }));
        testController.reportCondition(`${gateId} stands in ${target}'s world`,
            [...(mazeWorld?.obstacles?.values?.() ?? [])].includes(gateId));
        const colours = Object.fromEntries(Object.entries(mazeWorld?.itemLib ?? {})
            .filter(([, r]) => r?.concept).map(([k, r]) => [k, r.color]));
        testController.assertEqual(`${target}'s world carries the concept items in the table's colours`,
            JSON.stringify({ 'Progressive Sword': '#c0a040', 'Progressive Swim': '#40b0c0' }), JSON.stringify(colours));

        // (2) the START, without the sword.
        testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
        const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
        const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
            { bubbles: true, cancelable: true }));
        const linkFor = (id) => [...(iframeDoc()?.querySelectorAll('[data-exit-id]') ?? [])]
            .find((l) => l.getAttribute('data-exit-id') === id) ?? null;
        const exploreUntil = async (done) => {
            for (let i = 0; i < 20 && !done(); i++) {
                const explore = iframeDoc()?.querySelector('[data-action="explore"]');
                if (!explore) break;
                click(explore);
                // eslint-disable-next-line no-await-in-loop
                await new Promise((r) => setTimeout(r, 200));
            }
            return done();
        };
        // ⛓ MEASURED (this row inside the fast batch): after the earlier wrapper rows
        //   the room renders with no exit link until it is explored — as T2's rows do.
        const inStart = await testController.pollForCondition(
            () => gs.getCurrentRegion() === start && iframeDoc()?.querySelector('.tae-actions') !== null,
            `the wrapper rendered ${start}`, 15000, 200);
        const mounted = inStart && await exploreUntil(() => !!linkFor(guarded));
        testController.reportCondition(`the player is in ${start} and the wrapper rendered its exit ${guarded}`, !!mounted);
        if (!mounted) {
            testController.log(`current region ${JSON.stringify(gs.getCurrentRegion())}; iframe `
                + `${document.querySelector('iframe.tasw-iframe') ? 'present' : 'absent'}; exit links `
                + `${JSON.stringify([...(iframeDoc()?.querySelectorAll('[data-exit-id]') ?? [])].map((l) => l.getAttribute('data-exit-id')))}`,
            'error');
            return testController.getOverallResult();
        }
        const seen = [];
        const take = (n) => {
            if (n.nodeType !== 1) return;
            if (n.matches?.('.tae-msg')) seen.push(n.textContent);
            for (const m of n.querySelectorAll?.('.tae-msg') ?? []) seen.push(m.textContent);
        };
        observer = new (iframeDoc().defaultView.MutationObserver)((recs) => recs.forEach((r) => r.addedNodes.forEach(take)));
        observer.observe(iframeDoc().body, { childList: true, subtree: true });

        testController.reportCondition(`⛓ premise: ${sword} is not held`,
            !((testController.stateManager.getSnapshot()?.inventory ?? {})[sword] > 0));
        const link = linkFor(guarded);
        testController.reportCondition(`${guarded} is tae-link-inaccessible without ${sword}`,
            !!link && link.classList.contains('tae-link-inaccessible'));
        const before = seen.length;
        if (link) click(link);
        const saidBlocked = await testController.pollForCondition(() => seen.slice(before).includes(wantBlocked),
            `the engine displayed the guardian's blocked prose for ${guarded}`, 5000, 100);
        testController.reportCondition(`the engine displayed the guardian's blocked prose for ${guarded}`, !!saidBlocked);
        testController.reportCondition('…and not the generic line',
            !seen.slice(before).some((m) => m.startsWith("You can't go that way")));
        const until = Date.now() + GATE_SETTLE_MS;
        let stayed = true;
        while (Date.now() < until) {
            if (gs.getCurrentRegion() !== start) { stayed = false; break; }
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 100));
        }
        testController.reportCondition(`the click on ${guarded} leaves the player in ${start} for ${GATE_SETTLE_MS} ms`, stayed);

        // (3) with the sword.
        await testController.stateManager.addItemToInventory(sword, 1);
        swordGranted = true;
        await testController.stateManager.pingWorker('after-sword', 3000);
        const opened = await testController.pollForCondition(
            () => linkFor(guarded)?.classList.contains('tae-link-accessible'),
            `${guarded} becomes accessible once ${sword} is held`, 8000, 100);
        testController.reportCondition(`${guarded} becomes tae-link-accessible once ${sword} is held`, !!opened);
        if (!opened) return testController.getOverallResult();
        const beforeMove = seen.length;
        click(linkFor(guarded));
        const moved = await testController.pollForCondition(() => gs.getCurrentRegion() === target,
            `the click on ${guarded} moved the player to ${target}`, 8000, 50);
        testController.reportCondition(`the click on ${guarded} moved the player into the maze ${target}`, !!moved);
        testController.reportCondition(`the engine displayed the guardian's passedWith prose for ${guarded}`,
            seen.slice(beforeMove).includes(wantPassed));
        return testController.getOverallResult();
    } finally {
        observer?.disconnect();
        if (swordGranted) await testController.stateManager.removeItemFromInventory(sword, 1);
    }
}

registerTest({
    id: 'concept-trial-plays',
    name: 'Concept trial: the joined world\'s maze holds the painted water gate and its text adventure speaks the guardian',
    description: 'Loads the committed concept_trial preset (concept library T4); asserts the maze region\'s world holds '
               + 'water_gate_0 with its concept and colour and the concept items in the table\'s colours, that the '
               + 'text-adventure START\'s sword-gated exit is refused with the guardian\'s blocked prose, and that with '
               + 'the sword granted it opens and moves the player with the passedWith prose. The sword is removed after.',
    testFunction: conceptTrialPlays,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ CONTENT SETS R3 — **THE THEME `meta` IN PLAY.**
 *
 * The world is the committed `meta_trial` preset (`META_TRIAL_STATE`: the
 * concept trial with `content: ['meta']`), loaded as a document is loaded and
 * never changed. Every expected word is read from the theme pack the document
 * records (`procgen_metadata[slot].content`, ⚠ a per-player map), fetched from
 * `packs/`, never spelled here. Asserts:
 *   1. the START (a text-adventure room) shows a theme place: its title is a
 *      `place` concept's name and the arrival line is its description;
 *   2. the sword-gated exit is refused with the Gate's `blocked` line, and with
 *      the sword granted it opens and moves the player with its `passedWith` line;
 *   3. the maze's water gate (the theme presents no water) is drawn from the
 *      maze's DEFAULT pack: its name, colour and symbol in the deserialized world
 *      equal the maze pack's water concept and the concept_trial preset's row.
 * ⚠ In this world the guardian is the text adventure's gate, so the Gate's MAZE
 * look is not on screen here; `procgenPipeline/metaTrialWorld.test.js` pins it on
 * a maze world. The sword is removed after.
 */
const META_TRIAL_PRESET_PATH = './presets/meta_trial/AP_1/AP_1_rules.json';

async function packLayers(id) {
    const pack = await (await fetch(`./packs/${id}/pack.json`, { cache: 'no-store' })).json();
    const read = async (layer) => (pack.layers?.[layer]
        ? (await fetch(`./packs/${id}/${pack.layers[layer]}`, { cache: 'no-store' })).json() : null);
    return { concepts: (await read('concepts'))?.concepts ?? {}, strings: (await read('text'))?.strings ?? {} };
}

async function metaTrialPlays(testController) {
    const doc = await (await fetch(META_TRIAL_PRESET_PATH, { cache: 'no-store' })).json();
    const slot = '1';
    const theme = doc.procgen_metadata?.[slot]?.content?.[0] ?? null;
    testController.reportCondition(`⛓ premise: ${META_TRIAL_PRESET_PATH} records a content set for player ${slot} (${theme})`, !!theme);
    if (!theme) return testController.getOverallResult();
    const meta = await packLayers(theme);
    const mazePack = await packLayers(substrateRegistry.get('maze').defaultContentPack);
    const presenter = (layers, mechanic) => Object.values(layers.concepts).find((c) => c.presents === mechanic) ?? null;
    const gateConcept = presenter(meta, 'guardian');
    const places = Object.values(meta.concepts).filter((c) => c.kind === 'place');
    testController.reportCondition(`⛓ premise: the pack "${theme}" presents the guardian with both lines, offers places, and presents no water`,
        !!gateConcept?.text?.blocked && !!gateConcept?.text?.passedWith && places.length > 0 && !presenter(meta, 'water'));
    if (!gateConcept || !places.length) return testController.getOverallResult();

    const regions = doc.regions[slot];
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const start = regions.Menu.exits[0].connected_region;
    const room = sidecars[start]?.playable_payload;
    const guarded = Object.keys(room?.prose?.exits ?? {})[0] ?? null;
    const target = room?.exits?.find((e) => e.exit_id === guarded)?.targetRegion ?? null;
    const rule = regions[start]?.exits?.find((x) => x.connected_region === target)?.access_rule ?? null;
    const sword = itemsOfRule(rule)?.[0] ?? null;
    const place = places.find((p) => p.name === room?.prose?.name) ?? null;
    const waterRegion = Object.entries(sidecars).find(([, s]) => s.substrate === 'maze'
        && Object.values(s.playable_payload?.obstacleLib ?? {}).some((d) => d.concept === 'water'))?.[0] ?? null;
    const [waterId] = Object.entries(sidecars[waterRegion]?.playable_payload?.obstacleLib ?? {})
        .find(([, d]) => d.concept === 'water') ?? [];
    testController.reportCondition(`⛓ premise: START ${start} is a text-adventure room with a "${theme}" place and a gated exit `
        + `${guarded} → ${target} on ${sword}; ${waterRegion} is a maze with the water gate ${waterId}`,
    sidecars[start]?.substrate === 'text_adventure' && !!place && !!guarded && !!sword && !!waterId);
    if (!place || !guarded || !sword || !waterId) return testController.getOverallResult();
    // ⛓ S1: the Gate's `{item}` was filled at GENERATION with the item its rule asks for (the rule's own item here)
    const vars = { exitName: guarded, destinationRegion: target, item: sword };
    const wantBlocked = processMessageTemplate(meta.strings[gateConcept.text.blocked], vars);
    const wantPassed = processMessageTemplate(meta.strings[gateConcept.text.passedWith], vars);
    const wantArrival = processMessageTemplate(place.description, { regionName: start });

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    let swordGranted = false;
    let observer = null;
    try {
        const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
        testController.eventBus.publish('files:jsonLoaded', {
            jsonData: doc, selectedPlayerId: slot, sourceName: 'meta-trial-plays',
        });
        await rulesLoaded;
        await testController.stateManager.pingWorker('after-rules-load', 3000);
        // ⛔ IDENTITY (trap 1302): the warehouse is matched on game name and region set. ⚠ concept_trial has the
        //   same game name and region set, and its maze payloads are this world's byte for byte (asserted below
        //   from the two documents), so the maze half cannot tell the two apart; the text-adventure half (the
        //   place's title and arrival line, the Gate's words) is what only THIS document carries.
        const getWarehouse = () => window.centralRegistry?.getPublicFunction('procgenPlayer', 'getWarehouse')?.();
        const ours = await testController.pollForCondition(() => {
            const w = getWarehouse();
            return testController.stateManager.getGameName?.() === doc.game_name
                && !!w?.regions?.get(waterRegion)?.world?.obstacleLib?.[waterId]
                && JSON.stringify(Object.keys(sidecars).sort()) === JSON.stringify([...(w.regions.keys())].sort());
        }, `the loaded document is ${META_TRIAL_PRESET_PATH} and ${waterRegion}'s world holds ${waterId}`, 10000, 100);
        testController.reportCondition(`the loaded document is ${META_TRIAL_PRESET_PATH} and ${waterRegion}'s world holds ${waterId}`, !!ours);
        if (!ours) return testController.getOverallResult();

        // (3) the fall-through: the water gate is the maze default pack's, and the concept trial's.
        const def = getWarehouse()?.regions?.get(waterRegion)?.world?.obstacleLib?.[waterId] ?? {};
        const mazeWater = presenter(mazePack, 'water');
        testController.assertEqual(`${waterId} is drawn with the maze default pack's water (name, colour, symbol)`,
            JSON.stringify({ name: mazeWater?.name, color: mazeWater?.look?.color, symbol: mazeWater?.look?.symbol }),
            JSON.stringify({ name: def.name, color: def.color, symbol: def.symbol }));
        const control = await (await fetch(CONCEPT_TRIAL_PRESET_PATH, { cache: 'no-store' })).json();
        testController.assertEqual(`${waterId}'s row is the concept_trial preset's, byte for byte`,
            JSON.stringify(control.preset_sidecars?.[slot]?.[waterRegion]?.playable_payload?.obstacleLib?.[waterId] ?? null),
            JSON.stringify(sidecars[waterRegion].playable_payload.obstacleLib[waterId]));

        // (1) the START shows its place.
        testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
        const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
        const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
            { bubbles: true, cancelable: true }));
        const linkFor = (id) => [...(iframeDoc()?.querySelectorAll('[data-exit-id]') ?? [])]
            .find((l) => l.getAttribute('data-exit-id') === id) ?? null;
        const messages = () => [...(iframeDoc()?.querySelectorAll('.tae-msg') ?? [])].map((m) => m.textContent);
        const title = () => iframeDoc()?.querySelector('.tae-actions-title')?.textContent ?? null;
        const inStart = await testController.pollForCondition(
            () => gs.getCurrentRegion() === start && iframeDoc()?.querySelector('.tae-actions') !== null,
            `the wrapper rendered ${start}`, 15000, 200);
        testController.reportCondition(`the wrapper rendered ${start}`, !!inStart);
        if (!inStart) return testController.getOverallResult();
        const titled = await testController.pollForCondition(() => title() === place.name,
            `${start}'s title is the place's name`, 5000, 100);
        testController.reportCondition(`${start}'s title is the "${theme}" place's name "${place.name}" (it read "${title()}")`, !!titled);
        const described = await testController.pollForCondition(() => messages().includes(wantArrival),
            `${start}'s arrival line is the place's description`, 5000, 100);
        testController.reportCondition(`${start}'s arrival line is the place's description`, !!described);
        if (!described) testController.log(`messages: ${JSON.stringify(messages())}`, 'error');
        // ⛓ S1 — the START lists each of its things, by name, drawn with its kind's class (not as a check).
        for (const t of room?.things ?? []) {
            const link = () => [...(iframeDoc()?.querySelectorAll('[data-item-id]') ?? [])]
                .find((l) => l.getAttribute('data-item-id') === `thing:${t.id}`) ?? null;
            // eslint-disable-next-line no-await-in-loop
            const listed = await testController.pollForCondition(() => link()?.textContent.includes(t.name),
                `${start} lists its thing "${t.name}"`, 5000, 100);
            testController.reportCondition(`${start} lists its thing "${t.name}" (a "${theme}" ${t.kind}) with class tae-item-kind-${t.kind}`,
                !!listed && link().classList.contains(`tae-item-kind-${t.kind}`) && !!meta.concepts[t.concept]);
        }

        // (2) the Gate, without and with the sword.
        for (let i = 0; i < 20 && !linkFor(guarded); i++) {
            const explore = iframeDoc()?.querySelector('[data-action="explore"]');
            if (!explore) break;
            click(explore);
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 200));
        }
        testController.reportCondition(`the wrapper rendered ${start}'s exit ${guarded}`, !!linkFor(guarded));
        if (!linkFor(guarded)) return testController.getOverallResult();
        const seen = [];
        const take = (n) => {
            if (n.nodeType !== 1) return;
            if (n.matches?.('.tae-msg')) seen.push(n.textContent);
            for (const m of n.querySelectorAll?.('.tae-msg') ?? []) seen.push(m.textContent);
        };
        observer = new (iframeDoc().defaultView.MutationObserver)((recs) => recs.forEach((r) => r.addedNodes.forEach(take)));
        observer.observe(iframeDoc().body, { childList: true, subtree: true });
        testController.reportCondition(`⛓ premise: ${sword} is not held`,
            !((testController.stateManager.getSnapshot()?.inventory ?? {})[sword] > 0));
        const before = seen.length;
        click(linkFor(guarded));
        const saidBlocked = await testController.pollForCondition(() => seen.slice(before).includes(wantBlocked),
            `the engine displayed the Gate's blocked line for ${guarded}`, 5000, 100);
        testController.reportCondition(`the engine displayed the Gate's blocked line for ${guarded}`, !!saidBlocked);
        const until = Date.now() + GATE_SETTLE_MS;
        let stayed = true;
        while (Date.now() < until) {
            if (gs.getCurrentRegion() !== start) { stayed = false; break; }
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 100));
        }
        testController.reportCondition(`the click on ${guarded} leaves the player in ${start} for ${GATE_SETTLE_MS} ms`, stayed);

        await testController.stateManager.addItemToInventory(sword, 1);
        swordGranted = true;
        await testController.stateManager.pingWorker('after-sword', 3000);
        const opened = await testController.pollForCondition(
            () => linkFor(guarded)?.classList.contains('tae-link-accessible'),
            `${guarded} becomes accessible once ${sword} is held`, 8000, 100);
        testController.reportCondition(`${guarded} becomes tae-link-accessible once ${sword} is held`, !!opened);
        if (!opened) return testController.getOverallResult();
        const beforeMove = seen.length;
        click(linkFor(guarded));
        const moved = await testController.pollForCondition(() => gs.getCurrentRegion() === target,
            `the click on ${guarded} moved the player to ${target}`, 8000, 50);
        testController.reportCondition(`the click on ${guarded} moved the player to ${target}`, !!moved);
        testController.reportCondition(`the engine displayed the Gate's passedWith line for ${guarded}`,
            seen.slice(beforeMove).includes(wantPassed));
        return testController.getOverallResult();
    } finally {
        observer?.disconnect();
        if (swordGranted) await testController.stateManager.removeItemFromInventory(sword, 1);
    }
}

registerTest({
    id: 'meta-trial-plays',
    name: 'Meta theme trial: the text adventure speaks the Gate and a meta place; the maze\'s water gate is the default\'s',
    description: 'Loads the committed meta_trial preset (content sets R3: the concept trial with the theme pack meta); '
               + 'reads the words from the pack the document records. Asserts the START\'s title and arrival line are a '
               + 'meta place\'s, the sword-gated exit is refused with the Gate\'s blocked line and, with the sword granted, '
               + 'opens with its passedWith line, and the maze\'s water gate (which the theme does not present) is the '
               + 'maze default pack\'s and the concept_trial preset\'s row. The sword is removed after.',
    testFunction: metaTrialPlays,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


/**
 * ⛓⛓ CONTENT SETS S1 — **A THING IS LOOKED AT, NOT CHECKED.**
 *
 * The world is the committed `meta_trial` preset, loaded as a document is
 * loaded and never changed. Its START (a text-adventure room) holds a thing
 * from the theme (`things` in its payload: a character carrying a piece of
 * information). Every expected word is read off the document. Asserts: the
 * thing is listed; examining it shows its lines (`thingLines`) and publishes
 * `content:thingExamined` naming it; NO location is checked (the snapshot's
 * checked set is unchanged for a settle window); and it can be examined again,
 * with the same lines and a second event.
 */
async function thingExamineInPlay(testController) {
    const doc = await (await fetch(META_TRIAL_PRESET_PATH, { cache: 'no-store' })).json();
    const slot = '1';
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const start = doc.regions[slot].Menu.exits[0].connected_region;
    const thing = sidecars[start]?.playable_payload?.things?.[0] ?? null;
    testController.reportCondition(`⛓ premise: ${META_TRIAL_PRESET_PATH}'s START ${start} is a text-adventure room holding a thing`,
        sidecars[start]?.substrate === 'text_adventure' && !!thing);
    if (!thing) return testController.getOverallResult();
    const itemId = `thing:${thing.id}`;

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    const events = [];
    const off = testController.eventBus.subscribe('content:thingExamined', (data) => { events.push(data); }, 'tests');
    try {
        const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
        testController.eventBus.publish('files:jsonLoaded', {
            jsonData: doc, selectedPlayerId: slot, sourceName: 'tasw-thing-examine-in-play',
        });
        await rulesLoaded;
        await testController.stateManager.pingWorker('after-rules-load', 3000);

        testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
        const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
        const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
            { bubbles: true, cancelable: true }));
        const link = () => [...(iframeDoc()?.querySelectorAll('[data-item-id]') ?? [])]
            .find((l) => l.getAttribute('data-item-id') === itemId) ?? null;
        const messages = () => [...(iframeDoc()?.querySelectorAll('.tae-msg') ?? [])].map((m) => m.textContent);
        const listed = await testController.pollForCondition(
            () => gs.getCurrentRegion() === start && link()?.classList.contains('tae-link-accessible'),
            `${start} lists "${thing.name}" as an accessible link`, 15000, 200);
        testController.reportCondition(`${start} lists "${thing.name}" as an accessible link`, !!listed);
        if (!listed) return testController.getOverallResult();
        // the lines as the engine shows them (HTML → text, in the iframe's own document)
        const asText = (html) => { const d = iframeDoc().createElement('div'); d.innerHTML = html; return d.textContent; };
        const want = thingLines(thing).map(asText);
        const checkedCount = () => {
            const c = testController.stateManager.getSnapshot()?.checkedLocations;
            return c instanceof Set ? c.size : (Array.isArray(c) ? c.length : Object.keys(c ?? {}).length);
        };
        const checkedBefore = checkedCount();

        const shownTimes = (line) => messages().filter((m) => m === line).length;
        for (const round of [1, 2]) {
            click(link());
            // eslint-disable-next-line no-await-in-loop
            const shown = await testController.pollForCondition(
                () => want.every((line) => shownTimes(line) >= round) && events.length >= round,
                `examine #${round}: the lines are shown and content:thingExamined was published`, 5000, 100);
            testController.reportCondition(`examine #${round} of "${thing.name}" showed its ${want.length} line(s) and published content:thingExamined`, !!shown);
            if (!shown) { testController.log(`messages: ${JSON.stringify(messages())}`, 'error'); return testController.getOverallResult(); }
            testController.assertEqual(`examine #${round}: the event names the region, the thing, its concept and its information`,
                JSON.stringify({ region: start, thing: thing.id, concept: thing.concept, info: thing.info?.concept ?? null }),
                JSON.stringify({ region: events[round - 1]?.region, thing: events[round - 1]?.thing,
                    concept: events[round - 1]?.concept, info: events[round - 1]?.info }));
        }
        // no location check: the checked set does not move over a settle window
        await testController.stateManager.pingWorker('after-thing-examined', 3000);
        const until = Date.now() + GATE_SETTLE_MS;
        let unchanged = true;
        while (Date.now() < until) {
            if (checkedCount() !== checkedBefore) { unchanged = false; break; }
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, 100));
        }
        testController.reportCondition(`examining "${thing.name}" twice checked no location (${checkedBefore} checked, for ${GATE_SETTLE_MS} ms)`, unchanged);
        testController.reportCondition(`"${thing.name}" is still listed and accessible after two examines (never collected)`,
            !!link()?.classList.contains('tae-link-accessible'));
        return testController.getOverallResult();
    } finally {
        try { off?.(); } catch { /* ignore */ }
    }
}

registerTest({
    id: 'tasw-thing-examine-in-play',
    name: 'Wrapper: a thing that is not an AP check shows its text, publishes content:thingExamined, checks nothing, reads twice',
    description: 'Loads the committed meta_trial preset (content sets S1: its START holds a theme character carrying a '
               + 'piece of information); examines the thing twice and asserts both times its lines are shown and '
               + 'content:thingExamined names it, no location is checked, and it stays listed.',
    testFunction: thingExamineInPlay,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ TAARR-2 — **A RESYNC IS NOT A MOVE: THE ARRIVAL LINE PRINTS ONCE.**
 *
 * gameState and the iframe adapter publish `gameState:regionChanged` with
 * `resync: true` to EVERY iframe whenever ANY iframe connects or announces
 * ready. The bridge once applied each one as an arrival, so at boot (9
 * iframes in the layout) the room's arrival line printed ~7–10 times
 * (TAARR-1). Loads meta_trial and opens the panel, then asserts:
 *   1. the panel shows exactly 1 arrival line for its START;
 *   2. a same-region resync from the REAL producer (another iframe's
 *      `iframe:appReady` → gameState, as cloudberry P4a's row does) leaves it at 1;
 *   3. a resync naming a DIFFERENT room still applies (the panel catches up):
 *      posted straight into this iframe in the adapter's own message shape,
 *      because a host-bus publish would move every other region subscriber.
 *      It is then put back with a resync to the START.
 */
async function resyncPrintsArrivalOnce(testController) {
    const doc = await (await fetch(META_TRIAL_PRESET_PATH, { cache: 'no-store' })).json();
    const slot = '1';
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const start = doc.regions[slot].Menu.exits[0].connected_region;
    const startProse = sidecars[start]?.playable_payload?.prose ?? null;
    const other = Object.keys(sidecars).find((r) => r !== start) ?? null;
    testController.reportCondition(`⛓ premise: ${META_TRIAL_PRESET_PATH}'s START ${start} is a text-adventure room with a `
        + `place description, and another sidecar region (${other}) exists`,
        sidecars[start]?.substrate === 'text_adventure' && !!startProse?.description && !!other);
    if (!startProse?.description || !other) return testController.getOverallResult();

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: doc, selectedPlayerId: slot, sourceName: 'tasw-resync-prints-arrival-once',
    });
    await rulesLoaded;
    await testController.stateManager.pingWorker('after-rules-load', 3000);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
    const iframeEl = () => document.querySelector('iframe.tasw-iframe');
    const iframeDoc = () => iframeEl()?.contentDocument ?? null;
    const messages = () => [...(iframeDoc()?.querySelectorAll('.tae-msg') ?? [])].map((m) => m.textContent);
    const title = () => iframeDoc()?.querySelector('.tae-actions-title')?.textContent ?? null;
    // the start's arrival as the panel shows it (HTML → text, in the iframe's own document)
    const asText = (html) => { const d = iframeDoc().createElement('div'); d.innerHTML = html; return d.textContent; };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    /** Wait until the message log has not changed for `quietMs` (at most `maxMs`); returns the settled log. */
    const settle = async (quietMs = 1500, maxMs = 8000) => {
        const until = Date.now() + maxMs;
        let last = JSON.stringify(messages());
        let since = Date.now();
        while (Date.now() < until) {
            // eslint-disable-next-line no-await-in-loop
            await sleep(100);
            const now = JSON.stringify(messages());
            if (now !== last) { last = now; since = Date.now(); } else if (Date.now() - since >= quietMs) break;
        }
        return messages();
    };

    const shown = await testController.pollForCondition(
        () => gs.getCurrentRegion() === start && title() === startProse.name && messages().length > 0,
        `the panel shows ${start} ("${startProse.name}") with its arrival`, 15000, 200);
    testController.reportCondition(`the panel shows ${start} ("${startProse.name}") with its arrival`, !!shown);
    if (!shown) return testController.getOverallResult();
    const arrival = asText(processMessageTemplate(startProse.description, { regionName: start }));
    const arrivals = (log) => log.filter((m) => m === arrival).length;

    // 1 — after the load settles: one arrival, and it is the start's.
    const loaded = await settle();
    testController.reportCondition(`after the load, the panel printed ${start}'s arrival exactly once `
        + `(${arrivals(loaded)} of ${loaded.length} message(s))`, arrivals(loaded) === 1);
    if (arrivals(loaded) !== 1) testController.log(`messages: ${JSON.stringify(loaded)}`, 'error');

    // 2 — the real producer's same-region resync: another iframe announces ready.
    const resyncs = [];
    const onRegion = (d) => { if (d?.resync === true) resyncs.push(d.newRegion); };
    testController.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
    try {
        appEventBus.publish('iframe:appReady', { iframeId: 'tasw-resync-row-other-panel', timestamp: Date.now() }, 'iframeAdapter');
        const resynced = await testController.pollForCondition(() => resyncs.includes(start),
            `gameState answered with a resync regionChanged naming ${start}`, 3000, 50);
        testController.reportCondition(`⛓ premise: another iframe's appReady made gameState publish a resync naming ${start}`, !!resynced);
    } finally {
        testController.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
    }
    const afterSame = await settle();
    testController.reportCondition(`a same-region resync leaves ${start}'s arrival printed once `
        + `(${arrivals(afterSame)}; ${afterSame.length} message(s), was ${loaded.length})`,
    arrivals(afterSame) === 1 && afterSame.length === loaded.length);
    if (arrivals(afterSame) !== 1) testController.log(`messages: ${JSON.stringify(afterSame)}`, 'error');

    // 3 — a resync naming a DIFFERENT room still applies; then back to the start.
    const iframeId = new URL(iframeEl().src, location.href).searchParams.get('iframeId');
    const postResync = (region) => iframeEl().contentWindow.postMessage(createMessage(MessageTypes.EVENT_BUS_MESSAGE, iframeId, {
        eventName: 'gameState:regionChanged', eventData: { oldRegion: null, newRegion: region, resync: true },
    }), location.origin);
    postResync(other);
    const moved = await testController.pollForCondition(() => title() !== null && title() !== startProse.name,
        `a resync naming ${other} moved the panel there`, 5000, 100);
    const afterOther = await settle(800, 4000);
    testController.reportCondition(`a resync naming a DIFFERENT room (${other}) still applies: the panel shows "${title()}" `
        + `and printed its arrival (${afterOther.length - afterSame.length} new message(s))`,
    !!moved && afterOther.length === afterSame.length + 1);
    postResync(start);
    const back = await testController.pollForCondition(() => title() === startProse.name,
        `a resync naming ${start} put the panel back`, 5000, 100);
    testController.reportCondition(`a resync naming ${start} put the panel back on "${startProse.name}"`, !!back);
    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-resync-prints-arrival-once',
    name: 'Wrapper: a resync regionChanged to the room already shown does not print its arrival again; one to another room applies',
    description: 'Loads the committed meta_trial preset and opens the panel (TAARR-2): exactly 1 arrival line; another '
               + 'iframe\'s appReady (gameState\'s same-region resync) leaves it at 1; a resync naming a different room '
               + 'still moves the panel there and prints that room\'s arrival.',
    testFunction: resyncPrintsArrivalOnce,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓ CONTENT SETS S1 — **AN EXIT NAMES ITS TARGET'S PLACE BEFORE IT IS ENTERED.**
 *
 * The world is procgen_topdown/AP_11 (`GATED_TA_PRESET_PATH`), in memory: the
 * START text-adventure room's gated exit to another text-adventure room is found
 * from the document; the TARGET's payload is given a place (`PLACE_IN_PLAY`)
 * and the START's payload a blocked line using `{destinationRegion}`. Nothing
 * else changes, and the target is never entered. Asserts: the exit's label
 * names the place (`exitLabel`), and clicking the shut exit shows the blocked
 * line with `{destinationRegion}` filled with the place's name.
 */
async function exitLabelByPlace(testController) {
    const doc = await (await fetch(GATED_TA_PRESET_PATH)).json();
    const slot = '1';
    const regions = doc.regions[slot];
    const sidecars = doc.preset_sidecars?.[slot] ?? {};
    const isRoom = (name) => sidecars[name]?.substrate === 'text_adventure';
    const start = regions.Menu?.exits?.[0]?.connected_region ?? null;
    const exit = (regions[start]?.exits ?? []).find((x) => x.connected_region !== start && isRoom(x.connected_region)
        && !!x.access_rule && x.access_rule.rule !== 'True_') ?? null;
    const target = exit?.connected_region ?? null;
    const exitId = sidecars[start]?.playable_payload?.exits?.find((e) => e.targetRegion === target)?.exit_id ?? null;
    testController.reportCondition(`⛓ premise: START ${start} is a text-adventure room with a gated exit ${exit?.name} `
        + `to the text-adventure room ${target}`, isRoom(start) && !!exit && !!exitId);
    if (!exit || !exitId) return testController.getOverallResult();
    const BLOCKED = 'Shut. The way to {destinationRegion} needs more.';
    const tp = sidecars[target].playable_payload;
    tp.prose = { ...PLACE_IN_PLAY, exits: { ...(tp.prose?.exits ?? {}) }, locations: { ...(tp.prose?.locations ?? {}) } };
    const sp = sidecars[start].playable_payload;
    sp.prose = { ...(sp.prose ?? {}), exits: { ...(sp.prose?.exits ?? {}), [exitId]: { inaccessibleMessage: BLOCKED } },
        locations: { ...(sp.prose?.locations ?? {}) } };
    const wantLabel = exitLabel(exit.name, PLACE_IN_PLAY.name);
    const wantLine = processMessageTemplate(BLOCKED, { exitName: exit.name, destinationRegion: PLACE_IN_PLAY.name });

    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    const rulesLoaded = testController.waitForEvent('stateManager:rulesLoaded', 10000);
    testController.eventBus.publish('files:jsonLoaded', {
        jsonData: doc, selectedPlayerId: slot, sourceName: 'tasw-exit-label-by-place',
    });
    await rulesLoaded;
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.log(`start ${start} --${exit.name}--> ${target} (given the place "${PLACE_IN_PLAY.name}"; never entered)`);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'textAdventureSubstrateWrapperPanel' });
    const iframeDoc = () => document.querySelector('iframe.tasw-iframe')?.contentDocument ?? null;
    const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click',
        { bubbles: true, cancelable: true }));
    const linkFor = (id) => [...(iframeDoc()?.querySelectorAll('[data-exit-id]') ?? [])]
        .find((l) => l.getAttribute('data-exit-id') === id) ?? null;
    const messages = () => [...(iframeDoc()?.querySelectorAll('.tae-msg') ?? [])].map((m) => m.textContent);
    const mounted = await testController.pollForCondition(
        () => gs.getCurrentRegion() === start && iframeDoc()?.querySelector('.tae-actions') !== null,
        `the wrapper rendered ${start}`, 15000, 300);
    testController.reportCondition(`the wrapper rendered ${start}`, !!mounted);
    if (!mounted) return testController.getOverallResult();
    // The exit link of THIS document's world (a view left by an earlier row may still be on screen while the
    // world rebuilds): wait for it, revealing it by explore when discovery hides it.
    const shown = await testController.pollForCondition(() => {
        if (linkFor(exit.name)) return true;
        const explore = iframeDoc()?.querySelector('[data-action="explore"]');
        if (explore) click(explore);
        return false;
    }, `the wrapper rendered ${start}'s exit ${exit.name}`, 15000, 250);
    testController.reportCondition(`the wrapper rendered ${start}'s exit ${exit.name}`, !!shown);
    if (!shown) return testController.getOverallResult();
    const labelled = await testController.pollForCondition(() => linkFor(exit.name)?.textContent.includes(wantLabel),
        `${start}'s exit ${exit.name} is labelled "${wantLabel}"`, 5000, 100);
    testController.reportCondition(`${start}'s exit is labelled "${wantLabel}" (it read "${linkFor(exit.name)?.textContent ?? '—'}")`, !!labelled);
    testController.reportCondition(`⛓ premise: ${target} was never entered`, gs.getCurrentRegion() === start);
    if (!linkFor(exit.name)) return testController.getOverallResult();
    click(linkFor(exit.name));
    const said = await testController.pollForCondition(() => messages().includes(wantLine),
        `the shut exit's line names the target's place`, 5000, 100);
    testController.reportCondition(`the shut exit's {destinationRegion} is the target's place: "${wantLine}"`, !!said);
    if (!said) testController.log(`messages: ${JSON.stringify(messages())}`, 'error');
    testController.reportCondition(`the player is still in ${start}`, gs.getCurrentRegion() === start);
    return testController.getOverallResult();
}

registerTest({
    id: 'tasw-exit-label-by-place',
    name: 'Wrapper: an exit\'s label and {destinationRegion} name the target room\'s place before that room is entered',
    description: 'Loads procgen_topdown/AP_11 with its START\'s gated exit target given a place and the START a blocked '
               + 'line using {destinationRegion} (content sets S1, exits by place); asserts the label names the place '
               + 'and the shut exit\'s line does too, without the target ever being entered.',
    testFunction: exitLabelByPlace,
    category: 'textAdventureSubstrateWrapper',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});
