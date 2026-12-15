import { defineConfig, configDefaults } from 'vitest/config';

// On-demand config for the heavy, CPU-bound generate-and-test property suites
// (*.slow.test.js — e.g. bounceDemo generator/specGenerator, procgen
// sphereGrowth). They run FINE in isolation but flake under the default suite's
// parallel CPU contention: the work is synchronous, so vitest's testTimeout
// can't interrupt it, and a contended worker is killed with STACK_TRACE_ERROR.
//
// Running them serially (fileParallelism:false) gives each file the full CPU,
// so they finish quickly and deterministically. Excluded from the default
// `vitest run` via vitest.config.js; run here with `npm run test:unit:slow`.
export default defineConfig({
  test: {
    // ⛓ tile-k-bprime-main: + scripts/** (the first slow file there, scripts/procgen/mazeInputOutputSplit.slow.test.js); the
    // default config collects scripts/**/*.test.js and excludes *.slow, so without this a scripts/ slow file ran in no tier.
    include: ['frontend/**/*.slow.test.js', 'scripts/**/*.slow.test.js'],
    // ⛓ The runnerDemo exclusion that stood here (⚖ user 2026-08-20: "THE RUNNER
    // SUBSTRATE IS OUT AGAIN … AHEAD OF A MAJOR REDESIGN THAT WILL MAKE THESE
    // TESTS IRRELEVANT") was REMOVED with its subject: the redesign was
    // cancelled for Cloudberry (⚖ user 2026-10-30) and runnerDemo/ plus
    // procgenPipeline/runnerSphereGrowth.slow.test.js were deleted (Cloudberry
    // P4b, 2026-11-02). Its two patterns matched no file any more. The record of
    // what it cost is in git history (this file before that commit). Spread the
    // defaults: a bare `exclude` would drop node_modules/dist.
    exclude: [
        ...configDefaults.exclude,
    ],
    environment: 'node',

    // ⛓ CONTENT SETS C4 — each test file's synchronous world builders find the default content
    // packs its substrates declare preloaded (a no-op while none is declared; see the file).
    setupFiles: ['scripts/test/vitestDefaultContentSetup.js'],
    globals: false,
    reporters: ['default'],
    // Serial across files: no CPU contention -> no contention-induced timeouts.
    fileParallelism: false,
    // Generous ceiling for the heaviest single tests on a slow/clean runner.
    testTimeout: 120000,
  },
});
