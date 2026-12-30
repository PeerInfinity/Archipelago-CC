/**
 * Test batches — named subsets of the in-app roster, selected with
 * `?testBatch=<name>` (see run-tests.js `--batch`).
 *
 * WHY: the in-app runner races the whole roster against one wall-clock budget
 * (AUTO_START_TIMEOUT_MS in testLogic.js). test-substrates outgrew it — three
 * real-time omsi bot walks were ~70% of the suite's 540 s, so a slow machine
 * pushed the run past the cap and the tail never ran. Batching splits the
 * roster so each half fits its budget with room to spare.
 *
 * A batch selects whole CATEGORIES, never individual ids: a category is a
 * property of the test's own registration, so a batch definition cannot drift
 * away from a renamed or deleted test the way an id list would.
 *
 * ONE exception, per ROW: a row of a MANUAL batch's category may carry
 * `"batch": "<on-push batch>"` in the substrates config
 * (frontend/test-configs/playwright_tests_config-substrates.json) — the
 * SMOKE row that keeps one cheap boot-and-move of a manual substrate on push,
 * so a shared-code change that breaks its loading is still caught. That is
 * the only use the module accepts (batchOfTest() refuses any other), at most
 * one per manual batch (assertRowOverrides()), and dropping one is deleting
 * that one line of config.
 *
 * MANUAL batches (`manual: true`) never run on push; CI enumerates the
 * on-push batches from this table (scripts/test/list-test-batches.mjs), not
 * from a hand list in the workflow.
 *
 * The default batch absorbs every category no other batch claims. That is the
 * important property: a NEW test category nobody thought about still RUNS
 * (in the default batch) instead of silently belonging to no batch and never
 * executing. Forgetting to classify costs you speed, never coverage.
 */

export const TEST_BATCHES = Object.freeze({
    fast: Object.freeze({
        description:
            'Everything no other batch claims, plus each manual batch\'s one '
            + 'smoke row. CI runs it on push (test-templates.yml, one matrix '
            + 'job per on-push batch); its time is in each run\'s results file, '
            + 'not here.',
        // The default batch: claims every category not listed by another batch.
        isDefault: true,
        categories: Object.freeze([]),
    }),
    'seedling-js': Object.freeze({
        description:
            'The Seedling JS runtime rows: real game boots, graphics, sound, '
            + 'panel layout and bot walks on the JS runtime, the costliest on-push '
            + 'category, so they get a budget of their own instead of starving the '
            + 'tail of fast. Its solver rows moved to seedling-js-solver on '
            + '2026-11-15. On push.',
        categories: Object.freeze(['Seedling JS runtime']),
        // No WebGPU: the JS page draws no WebGPU. Its wasm rows (which did need
        // it, ⛓ SEEDLING LOOP MODE 2026-10-11) moved to seedling-wasm.
    }),
    'seedling-js-solver': Object.freeze({
        description:
            'The Seedling JS solver rows: the JS runtime with the solver mode on '
            + '(its walks through enemy, kill-lock, door, pit, chest, rope and boss '
            + 'rooms, its budget fallback, Stop button, limits and frame clock, and '
            + 'the solve-progress view). Split from seedling-js on 2026-11-15, when '
            + 'that batch read 69 % of its budget (412 s of 600 s; '
            + 'HEADROOM_WARN_FRACTION is 0.7). On push.',
        // The category is set on BOTH sides of each row: its registerTest() in
        // testCases/seedlingJsRuntimeTests.js (what the in-app runner filters on)
        // and its row in the substrates config (what scripts/test/testWebgpu.js
        // and these tests read). testBatches.test.js holds the two equal.
        categories: Object.freeze(['Seedling JS solver']),
        // No WebGPU, like seedling-js: the JS page draws none.
    }),
    'seedling-lab': Object.freeze({
        description:
            'The Seedling Lab rows on the JS runtime: lab sets handed over the '
            + 'APWorld door, played from the document library and the Lab sets '
            + 'list, a lab rules.json alone, the editor\'s folds, Edit ▸ / Play it '
            + 'and the version lineage, and the lab\'s leave warning. Split from '
            + 'seedling-js on 2026-12-08 (⚖ the maintainer, "Split into two batches"), when '
            + 'that batch read 69 % of its budget (416.3 s of 600 s; '
            + 'HEADROOM_WARN_FRACTION is 0.7); these 11 rows were 129.1 s of it. '
            + 'On push.',
        // The category is set on BOTH sides of each row, as for seedling-js-solver:
        // its registerTest() in testCases/lab*.js and its row in the substrates
        // config. Most are factory-built (one registerTest per runtime), which the
        // literal-registration pin cannot read, so testBatches.test.js also holds
        // the lab*.js files free of 'Seedling JS runtime'. The wasm twins stay
        // 'Seedling wasm restart and lab' (seedling-wasm-restart-lab).
        categories: Object.freeze(['Seedling JS lab']),
        // No WebGPU, like seedling-js: the JS page draws none.
    }),
    'seedling-wasm': Object.freeze({
        description:
            'The Seedling wasm (and Flash) runtime rows: the recompiled game '
            + 'booted for Loops Bot blocks, the play clock, touch controls and '
            + 'refusals. Split from seedling-js on 2026-10-28, when the one batch '
            + 'reached 94 % of its budget. Its Restart and lab rows moved to '
            + 'seedling-wasm-restart-lab on 2026-12-26. On push.',
        categories: Object.freeze(['Seedling wasm runtime']),
        // ⛓ SEEDLING LOOP MODE (2026-10-11): a wasm row boots the recompiled
        // game, which needs a WebGPU adapter — the same headless WebGPU launch
        // as tutorials-procgen.
        webgpu: true,
    }),
    'seedling-wasm-restart-lab': Object.freeze({
        description:
            'The Seedling wasm rows for Restart, a switch of rooms, delivered '
            + 'sets and the lab. Split from seedling-wasm on 2026-12-26, when that '
            + 'batch read 74 % of its budget (447.0 s of 600 s; '
            + 'HEADROOM_WARN_FRACTION is 0.7); these rows were 224.2 s of it. '
            + 'On push.',
        // One cut in the run order: the first Restart row, and every wasm row
        // registered after it, so each batch keeps the order it had. ⛔ The two
        // lab-apworld-door-set rows go red directly behind a row that leaves an
        // atlas panel up (loop-bot-blocks-cross-atlas-rooms, in seedling-wasm).
        // The category is set on BOTH sides of each row, as for seedling-lab.
        categories: Object.freeze(['Seedling wasm restart and lab']),
        // The wasm game needs a WebGPU adapter, like seedling-wasm.
        webgpu: true,
    }),
    'seedling-wasm-solve-ahead': Object.freeze({
        description:
            'The Seedling wasm solve-ahead rows (the ahead chain on the wasm '
            + 'engine: an exact arrival adopts; a forced mismatch solves live). '
            + 'Moved off the seedling-wasm push on 2026-12-02 (⚖ the maintainer, "3: wasm '
            + 'rows to nightly"): with them that batch read 457 s, over the '
            + '420 s train line. Their JS twins stay on push in '
            + 'seedling-js-solver. Manual; the nightly runs it (`all`).',
        manual: true,
        categories: Object.freeze(['Seedling wasm solve ahead']),
        // The wasm game needs a WebGPU adapter, like seedling-wasm.
        webgpu: true,
    }),
    'playback-bot': Object.freeze({
        description:
            'The Playback Bot rows: generated worlds played through to the end, '
            + 'Loop mode included (the JtA loop-mode rows are minutes of game '
            + 'between them). Split from fast on 2026-10-12, when the JtA rows '
            + 'took fast to 80 % of its budget. On push.',
        // The maze lab's and the Region Map's Seedling rows left for maze-lab on 2026-12-29.
        categories: Object.freeze(['Playback Bot']),
    }),
    'maze-lab': Object.freeze({
        description:
            'The maze lab rows (lab sets, its tools, the rooms it saves) and the '
            + 'Region Map\'s rows on the Seedling playthrough. Split from '
            + 'playback-bot on 2026-12-29, when that batch read 72 % of its budget '
            + '(HEADROOM_WARN_FRACTION is 0.7). On push; the nightly runs it on '
            + 'the bundled boot too, as it did inside playback-bot.',
        // 'Region Map: Seedling' is here and not in fast or seedling-js for the room in the budget. The category
        // 'Region Map' (its classic-world smoke row, and the generated-world clicks row) stays in fast.
        categories: Object.freeze(['Lab sets: maze', 'Region Map: Seedling']),
        // No WebGPU: every one of these rows ran green in playback-bot, which launches without it.
    }),
    incremental: Object.freeze({
        description:
            'The incremental-game substrate rows: omsi, JtA, and the mana '
            + 'depletion flag that runs on both. Split from fast on 2026-12-01 '
            + '(⚖ the maintainer), when fast read 60 % of its budget (358.7 s of 600 s, '
            + 'train 259-r2; HEADROOM_WARN_FRACTION is 0.7); these 41 rows were '
            + '136.8 s of it. The Mana strip rows and the Mini lines on the '
            + 'phone rows (2026-12-24) ride here, not in fast: they load a world of this batch, and it read 23 % of its budget; so do the hidden Region Graph\'s row and the Loops tab\'s rows (2026-12-25). On push, and on the bundled boot on push too '
            + '(test-templates.yml, substrates-bundled-incremental), so moving '
            + 'them out of fast kept their bundled coverage.',
        // The category is set on BOTH sides of each row: its registerTest() in
        // testCases/ and its row in the substrates config; testBatches.test.js
        // holds the two equal. The omsi bot walks ('Omsi bot walks') stay in
        // bot-walks: this batch claims 'Omsi substrate' only.
        // 'Loops queue skips' (queue-skip1), 'Loops saved queues' (queue-select1) and 'Loops says why' (loops-says-why1) ride here, not in
        // fast, for the room this batch had when they came. 'NES Maze Loop mode' and 'Playback Bot in Loop mode' came for the same
        // reason and left for loop-play on 2026-12-28. 'Concept library' (concept-panel1) and 'Lore' (lore-panel1) came for the room too: 37 % before them; so did 'Exit clicks walk' (path-valid1): 40 %.
        categories: Object.freeze(['Omsi substrate', 'Mana depletion flag', 'JtA substrate', 'Mana strip', 'Mini lines on the phone',
            'Region Graph hidden', 'Loops queue skips', 'Loops saved queues', 'Loops says why', 'Loops tab for a world',
            'Concept library', 'Lore', 'Exit clicks walk']),
        // No WebGPU: every one of these rows ran green in fast, which launches
        // without it.
    }),
    'loop-play': Object.freeze({
        description:
            'The Playback Bot in Loop mode and the NES maze in Loop mode: whole '
            + 'walks and rooms played while steps cost mana. Split from '
            + 'incremental on 2026-12-28 (⚖ the maintainer 2026-12-27, "Split it"), '
            + 'when that batch read 67 % of its budget (403.0 s of 600 s, 390.0 s '
            + 'on the bundled boot; HEADROOM_WARN_FRACTION is 0.7); these 15 rows '
            + 'were about 185 s of it. On push, and on the bundled boot on push '
            + 'too (test-templates.yml, substrates-bundled-loop-play), so moving '
            + 'them out of incremental kept their bundled coverage.',
        // The category is set on BOTH sides of each row, as for incremental. The
        // rows of category 'Playback Bot' stay in playback-bot.
        // 'Small repairs' (small-faults1 to 3) came from mystery on 2026-12-28 for the room here: 8 rows, 106 s of the 475 s that batch took.
        // 'Loops queue in the panels' (queue-grey1) came for the room too: 45 % before it.
        categories: Object.freeze(['Playback Bot in Loop mode', 'NES Maze Loop mode', 'Small repairs', 'Loops queue in the panels']),
        // No WebGPU: every one of these rows ran green in incremental, which
        // launches without it.
    }),
    mystery: Object.freeze({
        description:
            'The Mystery mode and Action Nodes rows: the case links and the bot '
            + 'playing them, and the Action Nodes runtime, its cards and its time. '
            + 'Split from fast on 2026-12-21 (⚖ the maintainer, "Split it"), when '
            + 'fast read 60 % of its budget (357.1 s of 600 s, train 504; '
            + 'HEADROOM_WARN_FRACTION is 0.7); these 28 rows were about 120 s of '
            + 'it. On push, and on the bundled boot on push too '
            + '(test-templates.yml, substrates-bundled-mystery), so moving them '
            + 'out of fast kept their bundled coverage. The Mana row 2 rows '
            + '(2026-12-26) and the Bounce play clock row ride here only for the room in its budget (22 to '
            + '25 % of it) and its two boots.',
        // The category is set on BOTH sides of each row, as for incremental. The
        // Action Nodes rows of category 'Playback Bot' stay in playback-bot.
        // 'Bounce play clock' (bounce-clock1) and 'Mana row 2' (mana-row2): incremental read 62 % and playback-bot 55 %, this one 25 % at most.
        // 'Maze pause' (pause-stops1) and 'Saved queue numbers' (queue-measure1), 'Idle Loops exits' (idle-loops-exit1), 'Maze doorway' (maze-doorway-row), 'JtA travel' (jta-travel1), 'Way here removed' (removed-way1), 'Map click in Loop mode' (map-click1), 'Click options in Loop mode' (click-options1), 'Game cover' (game-cover1), 'Named exits' (named-exits1) ride here for the same reason.
        categories: Object.freeze(['Mystery mode', 'ActionNodes', 'Mana row 2', 'Bounce play clock', 'Maze pause', 'Saved queue numbers', 'Idle Loops exits', 'Maze doorway', 'JtA travel', 'Way here removed', 'Map click in Loop mode', 'Click options in Loop mode', 'Game cover', 'Named exits']),
        // No WebGPU: every one of these rows ran green in fast, which launches
        // without it.
    }),
    apworld: Object.freeze({
        description:
            'The apworld editor rows. Over half of the substrate roster, so '
            + 'they get a budget of their own; on push, as its own matrix job.',
        categories: Object.freeze(['apworldEditor']),
        // ⛓ ci-manual-moves (⚖ user, 2026-10-21; 0/61 red on main): on push
        // ONLY when a pushed path hits these trees or the derived import
        // closure of the test files that register this batch's categories and
        // of the runner's own entries (`list-test-batches.js --on-push
        // --changed=`). Dispatch it any time: test-substrates-manual.yml with
        // batch=apworld.
        pushPaths: Object.freeze([
            'frontend/modules/apworldEditor/**',
            'frontend/modules/apworldBuild/**',
            'exporter/**',
            'world_generator/**',
            '.github/workflows/test-templates.yml',
        ]),
    }),
    'bot-walks': Object.freeze({
        description:
            'The real-time bot walks. These drive an actual game loop at human '
            + 'pace across loop resets, so they are minutes each BY DESIGN — '
            + 'omsi-bot-multi-reset-walk alone is over half the full suite. They '
            + 'are the only real-time coverage of a bot walk, which is why they '
            + 'are quarantined rather than sped up: an Instant variant cannot '
            + 'witness a real-time defect. Manual (test-substrates-manual.yml).',
        manual: true,
        categories: Object.freeze(['Omsi bot walks'])
    }),
    noiz2sa: Object.freeze({
        description:
            'The noiz2sa (bulletml-dodge) substrate rows. Manual by the user\'s '
            + 'ruling (2026-10-09); one smoke row stays on push via its config '
            + '`batch` field.',
        manual: true,
        categories: Object.freeze(['noiz2saSubstrate']),
    }),
    cloudberry: Object.freeze({
        description:
            'The Cloudberry substrate rows. They play YOUR Cloudberry build '
            + '(⚖ the maintainer 2026-12-01: nothing of the game is in this repository and no hosted site is '
            + 'assumed): `--cloudberry-zip=<your build ZIP>` (scripts/test/cloudberryTestZip.js), '
            + 'which run-tests.js REFUSES the batch without. Manual and LOCAL only (⚖ Q3 "C"): no CI '
            + 'job has a build, so it is not in test-substrates-manual.yml\'s `all` nor the nightly. '
            + 'Its no-build row runs on push as the fast smoke row. Its tutorial walks moved to '
            + 'cloudberry-walks on 2026-12-01, when the build rows took the batch to 80 % of its budget '
            + '(478 s of 600 s).',
        manual: true,
        categories: Object.freeze(['cloudberrySubstrate']),
        // run-tests.js refuses this batch (or a --test row of it) with no --cloudberry-zip.
        needsCloudberryZip: true,
    }),
    'cloudberry-walks': Object.freeze({
        description:
            'The Cloudberry tutorial walks (procgen-cloudberry, procgen-loop-mode-cloudberry), split from '
            + 'cloudberry on 2026-12-01 (that batch at 80 % of its budget). Same build, same rules: '
            + '--cloudberry-zip=<your build ZIP>, manual and LOCAL only.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: cloudberry']),
        needsCloudberryZip: true,
    }),
    tutorials: Object.freeze({
        description:
            'The Tutorial panel rows and one walk row per tutorial (each tutorial '
            + 'played with Do it and graded by its first-failing-step ratchet). '
            + 'Manual by the user\'s ruling (2026-10-10, "manual for now"); one '
            + 'smoke row stays on push via its config `batch` field.',
        manual: true,
        categories: Object.freeze(['Tutorials', 'Tutorial walks']),
    }),
    'tutorials-procgen': Object.freeze({
        description:
            'The Procgen track\'s tutorial walk rows: each generates a world, '
            + 'loads it and plays it to the end (or to its recorded first failing '
            + 'step). Split from tutorials on 2026-10-10, when the walks reached '
            + '81 % of that batch\'s budget. Manual, like tutorials.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: procgen']),
        // Its Seedling walks boot the wasm game, which needs a WebGPU adapter:
        // the run launches Chromium with the box gates' headless WebGPU args
        // (scripts/procgen/headlessChromium.js) instead of --disable-gpu
        // (tutorial-bugs, 2026-10-10: "Failed to get WebGPU adapter").
        webgpu: true,
    }),
    'tutorials-seedling': Object.freeze({
        description:
            'The Seedling track\'s tutorial walk rows (the original game on wasm: '
            + 'seedling_playthrough and the bot). Manual, like tutorials; WebGPU, '
            + 'like tutorials-procgen.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: seedling']),
        webgpu: true,
    }),
    'tutorials-flash': Object.freeze({
        description:
            'The Flash mode\'s tutorial rows: seedling-start walked in the default '
            + 'mode, and every tutorial of ?mode=flash in that mode. The original game '
            + 'on wasm. Beside the bot walks of tutorials-seedling they took that '
            + 'batch to 71 % of its budget (2026-12-24). Manual, like tutorials; '
            + 'WebGPU, like tutorials-seedling.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: flash']),
        webgpu: true,
    }),
    'tutorials-seedling-whole-game': Object.freeze({
        description:
            'The Seedling whole-game tutorial walk row alone (the bot through the '
            + 'whole of seedling_playthrough; it plays to its step timeout every '
            + 'run). Split from tutorials-seedling on 2026-10-15, whose worst case '
            + '(seedling-bot at its 420 s first-checks timeout) no longer fit the '
            + 'budget beside it. Manual, like tutorials; WebGPU, like '
            + 'tutorials-seedling. BY NAME ONLY (⚖ the maintainer 2026-12-03, Q3 "Take it out of the nightly"): '
            + 'not in `all` nor the nightly; its only possible red is the boot/clear-save/start steps '
            + 'that tutorials-seedling\'s seedling-bot walk runs identically. How far the bot gets is '
            + 'measured by scripts/procgen/walk-seedling-whole-game.mjs.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: seedling whole game']),
        webgpu: true,
        byNameOnly: true,
    }),
    'tutorials-procgen-loops': Object.freeze({
        description:
            'The Procgen track\'s loop-mode tutorial walk rows (JtA, and every '
            + 'substrate, in loop mode): the longest plays. Split from '
            + 'tutorials-procgen on 2026-10-12, when that batch reached 96 % of '
            + 'its budget. Manual, like tutorials.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: procgen loops']),
        // The everything world mixes in Seedling zones (wasm): WebGPU, like
        // tutorials-procgen.
        webgpu: true,
    }),
    'feature-checks': Object.freeze({
        description:
            'The feature checks\' walk rows (feature-check-<id>): scripted walks '
            + 'in the Tutorial panel that test a feature, not tutorials (⚖ the '
            + 'user, 2026-10-15). A batch of their own, so they never eat a '
            + 'tutorials batch\'s budget. Manual, like tutorials. Also the '
            + 'Seedling solver-routes playthrough row (a feature check of the '
            + 'Region Map / Region Graph tiles over three real solves; moved off the '
            + 'seedling-js-solver push, ⚖ the maintainer 2026-12-01T16:30:00.818Z; not '
            + 'bot-walks: that batch read 73 % with it).',
        manual: true,
        categories: Object.freeze(['Feature checks', 'Seedling solver walks: on request']),
    }),
    'tutorials-tracker': Object.freeze({
        description:
            'The Tracking track\'s tutorial walk rows (ALTTP seed 1, loaded fresh '
            + 'by each). Split from tutorials on 2026-10-10, when its span reached '
            + '88 % of that batch\'s budget with the tracker walks in it. Manual, '
            + 'like tutorials.',
        manual: true,
        categories: Object.freeze(['Tutorial walks: tracker']),
    }),
});

/** The batch that claims categories no other batch lists. */
export function getDefaultBatchName() {
    const found = Object.keys(TEST_BATCHES).find((name) => TEST_BATCHES[name].isDefault);
    if (!found) throw new Error('testBatches: no batch is marked isDefault');
    if (TEST_BATCHES[found].manual) {
        // The default batch is where unclassified categories land; a manual
        // default would quietly take them off push.
        throw new Error(`testBatches: the default batch '${found}' is marked manual`);
    }
    return found;
}

/**
 * Categories explicitly claimed by a non-default batch. Throws if two batches
 * claim the same category — that would make batch membership order-dependent,
 * and a test would run twice or (worse) be quietly dropped from one run.
 */
function claimedCategories() {
    const owner = new Map();
    for (const [name, batch] of Object.entries(TEST_BATCHES)) {
        if (batch.isDefault) continue;
        for (const category of batch.categories) {
            if (owner.has(category)) {
                throw new Error(
                    `testBatches: category '${category}' is claimed by both `
                    + `'${owner.get(category)}' and '${name}'`
                );
            }
            owner.set(category, name);
        }
    }
    return owner;
}

function requireBatch(batchName) {
    const batch = TEST_BATCHES[batchName];
    if (!batch) throw new Error(`testBatches: unknown batch '${batchName}'`);
    return batch;
}

/** The batch a CATEGORY belongs to, ignoring any per-row override. */
export function batchOfCategory(category) {
    return claimedCategories().get(category) ?? getDefaultBatchName();
}

/**
 * Does `category` belong to `batchName`?
 *
 * Unknown category + default batch => true, deliberately: that is the
 * "nobody classified this yet, so run it" path described above.
 */
export function categoryInBatch(category, batchName) {
    requireBatch(batchName);
    return batchOfCategory(category) === batchName;
}

/**
 * The ONE batch a row belongs to: its config `batch` override when it has one,
 * otherwise its category's batch. The override is accepted only as a smoke
 * row — a row of a MANUAL batch's category moved to an ON-PUSH batch — and is
 * refused otherwise, naming the row, so the field cannot become a second,
 * id-based way to classify tests.
 */
export function batchOfTest(test) {
    const own = batchOfCategory(test.category);
    if (test.batch === undefined || test.batch === null) return own;
    const target = requireBatchForRow(test);
    if (!TEST_BATCHES[own].manual) {
        throw new Error(
            `testBatches: row '${test.id}' overrides its batch to '${test.batch}', but its `
            + `category '${test.category}' is in the on-push batch '${own}' — a row override `
            + 'is only for a manual batch\'s smoke row'
        );
    }
    if (target.manual) {
        throw new Error(
            `testBatches: row '${test.id}' overrides its batch to the manual batch `
            + `'${test.batch}' — a smoke row override must name an on-push batch`
        );
    }
    return test.batch;
}

function requireBatchForRow(test) {
    const batch = TEST_BATCHES[test.batch];
    if (!batch) {
        throw new Error(`testBatches: row '${test.id}' names unknown batch '${test.batch}'`);
    }
    return batch;
}

/** Does this row (`{id, category, batch?}`) run in `batchName`? */
export function testInBatch(test, batchName) {
    requireBatch(batchName);
    return batchOfTest(test) === batchName;
}

/**
 * Refuse a roster in which a manual batch has more than one smoke row (the
 * ruling is ONE cheap row per manual substrate). Also validates every override
 * through batchOfTest(). Returns Map<manualBatch, rowId>.
 */
export function assertRowOverrides(tests) {
    const smoke = new Map();
    for (const test of tests) {
        if (test.batch === undefined || test.batch === null) continue;
        batchOfTest(test);
        const manual = batchOfCategory(test.category);
        if (smoke.has(manual)) {
            throw new Error(
                `testBatches: manual batch '${manual}' has two smoke rows, `
                + `'${smoke.get(manual)}' and '${test.id}' — keep exactly one`
            );
        }
        smoke.set(manual, test.id);
    }
    return smoke;
}

/** Does this batch launch the browser with WebGPU (its `webgpu` flag)? */
export function batchNeedsWebgpu(name) {
    return TEST_BATCHES[name]?.webgpu === true;
}

/** Does the batch play a Cloudberry build (run-tests.js then needs --cloudberry-zip=)? */
export function batchNeedsCloudberryZip(name) {
    return TEST_BATCHES[name]?.needsCloudberryZip === true;
}

/** Names of all defined batches, for error messages and tooling. */
export function listBatchNames() {
    return Object.keys(TEST_BATCHES);
}

/** The batches CI runs on push — every batch not marked `manual`. */
export function listOnPushBatches() {
    return listBatchNames().filter((name) => !TEST_BATCHES[name].manual);
}

/** The on-push batches that run on a push only when its paths hit their
 *  `pushPaths` (ci-manual-moves) — also dispatchable by name. */
export function listPathFilteredBatches() {
    return listOnPushBatches().filter((name) => TEST_BATCHES[name].pushPaths);
}

/** The batches that run only on demand (test-substrates-manual.yml), local-only ones included. */
export function listManualBatches() {
    return listBatchNames().filter((name) => TEST_BATCHES[name].manual);
}

/**
 * The manual batches CI can run: `all` in test-substrates-manual.yml and the nightly. A batch that
 * plays the user's own Cloudberry build (`needsCloudberryZip`) is LOCAL-ONLY (⚖ the maintainer 2026-12-01,
 * Q3 "C: e2e manual-only, run locally with your own ZIP"): no CI job has a build, and nothing of the
 * game may enter the repository or CI, so it would only ever refuse there. A `byNameOnly` batch is
 * left out too: CI runs it only when it is dispatched by name (`listByNameOnlyBatches`).
 */
export function listCiManualBatches() {
    return listManualBatches().filter((name) => !batchNeedsCloudberryZip(name) && !TEST_BATCHES[name].byNameOnly);
}

/**
 * The manual batches out of `all` and the nightly that CI still runs when dispatched BY NAME
 * (⚖ the maintainer 2026-12-03, Q3: tutorials-seedling-whole-game).
 */
export function listByNameOnlyBatches() {
    return listManualBatches().filter((name) => TEST_BATCHES[name].byNameOnly === true && !batchNeedsCloudberryZip(name));
}
