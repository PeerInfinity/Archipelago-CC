import { defineConfig, configDefaults } from 'vitest/config';

export default defineConfig({
  test: {
    // Test file patterns
    // scripts/**: pure logic that backs a scripts/procgen CLI (the Seedling
    // .oel / level-table parsers) — node-only build tooling, so it has no home
    // in the bundled frontend graph, but it is exactly the kind of code unit
    // tests are for.
    include: ['frontend/**/*.test.js', 'test_json/unit/**/*.test.js', 'scripts/**/*.test.js'],

    // Heavy, CPU-bound generate-and-test property suites (*.slow.test.js) are
    // excluded from the default run — they're synchronous and, under parallel
    // CPU contention, stretch past vitest's (non-interruptible) timeout and
    // flake with STACK_TRACE_ERROR. Run them serially via `npm run test:unit:slow`
    // (vitest.slow.config.js). Keep the vitest defaults (node_modules, etc.).
    exclude: [
      ...configDefaults.exclude,
      '**/*.slow.test.js',
      // Calibration tier (vitest.calib.config.js) — demoted heavy sweeps,
      // run manually via `npm run test:unit:calib`, never in the default run.
      '**/*.calib.test.js',
      // ⚖ the maintainer 2026-11-02 CI manual-only P1–P3, P5 — the TRAIN tier
      // (vitest.train.config.js, `npm run test:unit:train`): run by CI on
      // js-land/** train pushes and on dispatch, never on a slice push and
      // never in this default run.
      '**/*.train.test.js',
      // The mystery clue game's own tests (a git submodule, another repository's): they are
      // written for `node --test`, not vitest, and that repository's `npm test` runs them.
      // What THIS repo holds about the game is mysteryArchipelago/mysteryPin.test.js.
      'frontend/modules/mystery-clue-game/**',
    ],

    // Environment settings
    environment: 'node',

    // ⛓ CONTENT SETS C4 — each test file's synchronous world builders find the default content
    // packs its substrates declare preloaded (a no-op while none is declared; see the file).
    setupFiles: ['scripts/test/vitestDefaultContentSetup.js'],

    // Reporter configuration
    reporters: ['default'],

    // Coverage configuration (run with: npm run test:unit:coverage)
    coverage: {
      provider: 'v8',
      include: ['frontend/modules/shared/ruleEngine.js'],
      exclude: ['**/*.test.js', '**/test-*.js'],
      reporter: ['text', 'text-summary', 'html'],
      reportsDirectory: './coverage',
      // Thresholds can be enabled once baseline is established
      // thresholds: {
      //   lines: 80,
      //   functions: 80,
      //   branches: 80,
      //   statements: 80,
      // },
    },

    // Global test settings
    globals: false,

    // Timeout for tests.
    //
    // ⛔ 60 s, not vitest's 10 s default, and the 10 s is a MEASURED cliff
    // rather than a taste. R6 close-out debt 9 ("the 10 s vitest cliff was
    // never raised") was carried through every R7 slice: the Seedling bot's
    // heaviest fixture-differential and choreography tests replay thousands
    // of game ticks SYNCHRONOUSLY, land between 8 s and 15 s under parallel
    // CPU contention, and cross the line non-deterministically — the failing
    // SET changes between runs of an identical tree, and shrinks when the
    // files run alone. That signature (an error class of `Test timed out`,
    // zero assertion failures, load-dependent membership) cost every slice a
    // paragraph of attribution, and a red that has to be attributed by hand
    // every time is a gate nobody can read.
    //
    // ⚠ 60 s is chosen against the measurement, not as a round number: the
    // slowest observed crossing was 14.75 s (`r5-l42-part4`, baseline run at
    // f72ec6120), so this is ~4x the worst case seen and still one twentieth
    // of `vitest.calib.config.js`'s 900 s. The serial slow battery
    // (`vitest.slow.config.js`) keeps its own 120 s and is unaffected.
    testTimeout: 60000,

    // Benchmark configuration
    benchmark: {
      include: ['frontend/**/*.bench.js'],
      reporters: ['default'],
      outputJson: './benchmark-results.json',
    },
  },
});
