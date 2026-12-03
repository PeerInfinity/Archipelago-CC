/**
 * ⛓ SOLVER ROUTES ON THE TILES — the seedling_playthrough row (slice region-tiles-solver-path; its body is
 * `solverRoutesOnTiles` in seedlingJsRuntimeTests.js, beside the generated-world and wasm rows).
 *
 * ⚖ Robert 2026-12-01T16:30:00.818Z ("Move long test"): ~36 s, so it runs on request and nightly (the feature-checks
 * batch, category 'Seedling solver walks: on request'), not on push.
 *
 * REGISTERED IN ITS OWN FILE, LAST IN DISCOVERY (testDiscovery.js and init-bundled.js), on purpose: rows run in
 * registration order, and this row leaves a JS page running the vanilla map. Run just before
 * feature-check-seedling-solve-progress-line, that row's demo staging (`FlashPanelUI.stageSolveDemo`) took the
 * outgoing page as "up" and teleported into it while the preset load replaced it. Its result: "the panel refused the
 * solve: the page did not reach level 6" (CI 46710973246 at 25d8f5b406 and 46718149534 at 1e2def268e). Last in the list =
 * last in every batch it shares, so it changes no other row's starting state.
 */
import { registerTest as registerRow } from '../testRegistry.js';
import { isolatesJsSaves } from '../jsSaveIsolation.js';
import { PLAYTHROUGH_PATH, PLAYTHROUGH_ROUTE_ROOMS, atTestSpeed, solverRoutesOnTiles } from './seedlingJsRuntimeTests.js';

registerRow({
    id: 'seedling-js-solver-routes-on-tiles-playthrough',
    name: 'Seedling JS solver: the solver\'s routes on the Region Map and Region Graph tiles (seedling_playthrough)',
    description: 'Runtime js, solver mode on, seedling_playthrough: the Region Graph (merged, map look) mounted and hidden, '
        + 'the Region Map shown; the solver walks three real rooms. The route store keeps one FINAL route per room on '
        + 'the room\'s own level (= the payload level); the Region Map draws them on exactly those rooms\' cells; the '
        + 'hidden Region Graph draws them on show; each toggle OFF draws none, and with both off the tap is closed.',
    // ⚖ Q1 (Robert 2026-12-03): at the test game speed, 4× (`seedlingJsTestSpeed.js`)
    testFunction: isolatesJsSaves(atTestSpeed(solverRoutesOnTiles({ presetPath: PLAYTHROUGH_PATH, rooms: PLAYTHROUGH_ROUTE_ROOMS, label: 'playthrough', sword: true }))),
    category: 'Seedling solver walks: on request',
    enabled: false, // off by default — runs only in the test-substrates mode
});
