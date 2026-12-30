import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    TEST_BATCHES, assertRowOverrides, batchNeedsWebgpu, batchOfTest, categoryInBatch, getDefaultBatchName,
    listBatchNames, listByNameOnlyBatches, listCiManualBatches, listManualBatches, listOnPushBatches, listPathFilteredBatches, testInBatch,
} from './testBatches.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The enabled substrate rows (id, category, batch override), read off the config — not typed. */
function substrateRows() {
    const config = JSON.parse(readFileSync(
        join(REPO, 'frontend/test-configs/playwright_tests_config-substrates.json'), 'utf8'));
    return Object.values(config.tests)
        .filter((t) => t.enabled ?? config.defaultEnabledState);
}

/** Import a copy of testBatches.js with `from` replaced by `to`. */
async function patchedModule(from, to) {
    const source = readFileSync(join(REPO, 'frontend/modules/tests/testBatches.js'), 'utf8');
    const patched = source.replace(from, to);
    expect(patched, `patch target not found: ${from}`).not.toBe(source);
    const url = `data:text/javascript;base64,${Buffer.from(patched).toString('base64')}`;
    return import(/* @vite-ignore */ url);
}

describe('testBatches', () => {
    it('fast is the default batch', () => {
        expect(getDefaultBatchName()).toBe('fast');
    });

    it('apworld claims apworldEditor, and fast no longer does', () => {
        expect(listBatchNames()).toContain('apworld');
        expect(categoryInBatch('apworldEditor', 'apworld')).toBe(true);
        expect(categoryInBatch('apworldEditor', 'fast')).toBe(false);
        expect(categoryInBatch('Omsi substrate', 'apworld')).toBe(false);
    });

    it('bot-walks still claims the omsi bot walks', () => {
        expect(categoryInBatch('Omsi bot walks', 'bot-walks')).toBe(true);
        expect(categoryInBatch('Omsi bot walks', 'fast')).toBe(false);
    });

    it('an unclassified category runs in the default batch, and only there', () => {
        const nobody = 'a category nobody classified';
        expect(categoryInBatch(nobody, 'fast')).toBe(true);
        expect(categoryInBatch(nobody, 'apworld')).toBe(false);
        expect(categoryInBatch(nobody, 'bot-walks')).toBe(false);
    });

    it('a row\'s config category equals its registration\'s (the runner filters on the registration)', () => {
        // The in-app runner merges the config's `enabled`/`order`/`batch` onto the
        // DISCOVERED test and keeps the registration's category (testLogic.js
        // applyLoadedState); scripts/test/testWebgpu.js and this file read the
        // config's. A category edited on one side only would put a row in a batch
        // here and in another in the browser. Read off the source text: only a
        // registerTest({ ... }) block with a literal id and category is compared
        // (factory-built rows have neither), and every config row so matched.
        const dir = join(REPO, 'frontend/modules/tests/testCases');
        const registered = new Map();
        for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
            const source = readFileSync(join(dir, file), 'utf8');
            for (const block of source.split('registerTest({').slice(1)) {
                const body = block.split('\n});')[0];
                const id = /^\s+id: '([^']+)',/m.exec(body);
                const category = /^\s+category: '([^']+)',/m.exec(body);
                if (id && category) registered.set(id[1], category[1]);
            }
        }
        const config = JSON.parse(readFileSync(
            join(REPO, 'frontend/test-configs/playwright_tests_config-substrates.json'), 'utf8'));
        const compared = config.tests.filter((t) => registered.has(t.id));
        expect(compared.length).toBeGreaterThan(0);
        expect(compared.filter((t) => t.category !== registered.get(t.id))
            .map((t) => `${t.id}: config '${t.category}', registration '${registered.get(t.id)}'`)).toEqual([]);
        // The moved rows are all literal registrations, so the pin covers them.
        const solverRows = config.tests.filter((t) => t.category === 'Seedling JS solver');
        expect(solverRows.length).toBeGreaterThan(0);
        for (const t of solverRows) expect(registered.has(t.id), t.id).toBe(true);
    });

    it('every enabled substrate row lands in exactly one batch', () => {
        const rows = substrateRows();
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
            const owners = listBatchNames().filter((b) => testInBatch(row, b));
            expect(owners, row.id).toHaveLength(1);
        }
        // Each batch selects at least one row of the live roster.
        for (const batch of listBatchNames()) {
            expect(rows.some((r) => testInBatch(r, batch)), batch).toBe(true);
        }
    });

    it('playback-bot claims the Playback Bot rows, on push', () => {
        expect(categoryInBatch('Playback Bot', 'playback-bot')).toBe(true);
        expect(categoryInBatch('Playback Bot', 'fast')).toBe(false);
        expect(listOnPushBatches()).toContain('playback-bot');
    });

    it('seedling-js claims the Seedling JS runtime rows, on push', () => {
        expect(categoryInBatch('Seedling JS runtime', 'seedling-js')).toBe(true);
        expect(categoryInBatch('Seedling JS runtime', 'fast')).toBe(false);
        expect(listOnPushBatches()).toContain('seedling-js');
    });

    it('seedling-js-solver claims the Seedling JS solver rows, on push, no WebGPU (split from seedling-js, 2026-11-15)', () => {
        expect(categoryInBatch('Seedling JS solver', 'seedling-js-solver')).toBe(true);
        expect(categoryInBatch('Seedling JS solver', 'seedling-js')).toBe(false);
        expect(categoryInBatch('Seedling JS solver', 'fast')).toBe(false);
        expect(categoryInBatch('Seedling JS runtime', 'seedling-js-solver')).toBe(false);
        expect(listOnPushBatches()).toContain('seedling-js-solver');
        expect(batchNeedsWebgpu('seedling-js-solver')).toBe(false);
    });

    it('seedling-lab claims the Seedling JS lab rows, on push, no WebGPU (split from seedling-js, 2026-12-08)', () => {
        expect(categoryInBatch('Seedling JS lab', 'seedling-lab')).toBe(true);
        expect(categoryInBatch('Seedling JS lab', 'seedling-js')).toBe(false);
        expect(categoryInBatch('Seedling JS lab', 'fast')).toBe(false);
        expect(categoryInBatch('Seedling JS runtime', 'seedling-lab')).toBe(false);
        expect(listOnPushBatches()).toContain('seedling-lab');
        expect(batchNeedsWebgpu('seedling-lab')).toBe(false);
        // The 11 rows moved (⚖ the maintainer 2026-12-08), by name, and only they — plus the rows added to the category
        // since: lab-edit-level-picker's (⚖ the maintainer 2026-12-10 f9883018), lab-leave-set-view's and lab-maze-wrong-room's (2026-12-21),
        // lab-quick-repair's and lab-last-gaps' (2026-12-22).
        const rows = substrateRows();
        expect(rows.filter((r) => testInBatch(r, 'seedling-lab')).map((r) => r.id).sort()).toEqual([
            'seedling-js-runtime-lab-apworld-door-after-bundle-measured',
            'seedling-js-runtime-lab-apworld-door-set-plays-held-rooms',
            'seedling-js-runtime-lab-apworld-door-set-starts-no-game',
            'seedling-js-runtime-lab-edit-level-picker',
            'seedling-js-runtime-lab-edit-play-it',
            'seedling-js-runtime-lab-edit-version-lineage',
            'seedling-js-runtime-lab-editor-folds-documents',
            'seedling-js-runtime-lab-library-plays-saved-version',
            'seedling-js-runtime-lab-library-running-version-held',
            'seedling-js-runtime-lab-rules-alone-plays',
            'seedling-js-runtime-lab-sets-list-loads-version',
            'seedling-lab-closed-room-loads-edits',
            'seedling-lab-keeps-generated',
            'seedling-lab-keeps-made-in-edit',
            'seedling-lab-keeps-rooms',
            'seedling-lab-keeps-work',
            'seedling-lab-library-leave-warning-navigation',
            'seedling-lab-made-level-loads-again',
            'seedling-lab-open-room-stays',
            'seedling-lab-saves-after-edit-is-left',
        ]);
        // Most lab rows are factory-built (the literal-registration pin above cannot
        // read them), so the registration side is held here: no lab*.js file still
        // registers a row under the old category.
        const dir = join(REPO, 'frontend/modules/tests/testCases');
        const stale = readdirSync(dir).filter((f) => /^lab.*\.js$/.test(f))
            .filter((f) => readFileSync(join(dir, f), 'utf8').includes("'Seedling JS runtime'"));
        expect(stale).toEqual([]);
    });

    it('the three Seedling JS batches share no row, and each holds live rows of its own category only', () => {
        const rows = substrateRows();
        const js = rows.filter((r) => testInBatch(r, 'seedling-js')).map((r) => r.id);
        const solver = rows.filter((r) => testInBatch(r, 'seedling-js-solver')).map((r) => r.id);
        const lab = rows.filter((r) => testInBatch(r, 'seedling-lab')).map((r) => r.id);
        expect(js.length).toBeGreaterThan(0);
        expect(solver.length).toBeGreaterThan(0);
        expect(lab.length).toBeGreaterThan(0);
        expect(js.filter((id) => solver.includes(id) || lab.includes(id))).toEqual([]);
        expect(solver.filter((id) => lab.includes(id))).toEqual([]);
        const jsCategories = new Set(['Seedling JS runtime', 'Seedling JS solver', 'Seedling JS lab']);
        expect([...js, ...solver, ...lab].sort())
            .toEqual(rows.filter((r) => jsCategories.has(r.category)).map((r) => r.id).sort());
    });

    it('tutorials-seedling-whole-game is BY NAME ONLY: out of the CI manual list (`all`, the nightly), still manual (⚖ the maintainer 2026-12-03, Q3)', () => {
        expect(listManualBatches()).toContain('tutorials-seedling-whole-game');
        expect(listCiManualBatches()).not.toContain('tutorials-seedling-whole-game');
        expect(listByNameOnlyBatches()).toEqual(['tutorials-seedling-whole-game']);
        // its row still lives in it alone
        const rows = substrateRows();
        expect(rows.filter((r) => testInBatch(r, 'tutorials-seedling-whole-game')).map((r) => r.id))
            .toEqual(['tutorial-walk-seedling-whole-game']);
    });

    it('seedling-wasm-solve-ahead claims the two wasm solve-ahead rows, MANUAL + WebGPU, in the CI manual list (⚖ the maintainer 2026-12-02, nightly)', () => {
        expect(categoryInBatch('Seedling wasm solve ahead', 'seedling-wasm-solve-ahead')).toBe(true);
        expect(categoryInBatch('Seedling wasm solve ahead', 'seedling-wasm')).toBe(false);
        expect(categoryInBatch('Seedling wasm solve ahead', 'fast')).toBe(false);
        expect(listManualBatches()).toContain('seedling-wasm-solve-ahead');
        expect(listCiManualBatches()).toContain('seedling-wasm-solve-ahead');
        expect(batchNeedsWebgpu('seedling-wasm-solve-ahead')).toBe(true);
        const rows = substrateRows();
        expect(rows.filter((r) => testInBatch(r, 'seedling-wasm-solve-ahead')).map((r) => r.id).sort())
            .toEqual(['seedling-wasm-solve-ahead-adopt', 'seedling-wasm-solve-ahead-mismatch']);
        // only the wasm rows moved: the JS twins stay on push, and seedling-wasm holds no solve-ahead row
        expect(rows.filter((r) => testInBatch(r, 'seedling-js-solver') && /solve-ahead/.test(r.id)).map((r) => r.id).sort())
            .toEqual(['seedling-js-solve-ahead-adopt', 'seedling-js-solve-ahead-mismatch']);
        expect(rows.filter((r) => testInBatch(r, 'seedling-wasm') && /solve-ahead/.test(r.id))).toEqual([]);
    });

    it('incremental claims the omsi, JtA and mana-depletion-flag rows, on push, no WebGPU (split from fast, 2026-12-01)', () => {
        for (const category of ['Omsi substrate', 'Mana depletion flag', 'JtA substrate']) {
            expect(categoryInBatch(category, 'incremental'), category).toBe(true);
            expect(categoryInBatch(category, 'fast'), category).toBe(false);
        }
        // The real-time omsi walks stay manual.
        expect(categoryInBatch('Omsi bot walks', 'bot-walks')).toBe(true);
        expect(listOnPushBatches()).toContain('incremental');
        expect(batchNeedsWebgpu('incremental')).toBe(false);
        expect(substrateRows().some((r) => testInBatch(r, 'incremental'))).toBe(true);
    });

    it('loop-play claims the Playback Bot in Loop mode and NES Maze Loop mode rows, on push, no WebGPU (split from incremental, 2026-12-28)', () => {
        const rows = substrateRows();
        for (const category of ['Playback Bot in Loop mode', 'NES Maze Loop mode']) {
            expect(categoryInBatch(category, 'loop-play'), category).toBe(true);
            expect(categoryInBatch(category, 'incremental'), category).toBe(false);
            expect(categoryInBatch(category, 'fast'), category).toBe(false);
            expect(rows.some((r) => r.category === category && testInBatch(r, 'loop-play')), category).toBe(true);
        }
        // Moved from mystery on the same day (small-faults3).
        expect([categoryInBatch('Small repairs', 'loop-play'), categoryInBatch('Small repairs', 'mystery'), categoryInBatch('Small repairs', 'fast')]).toEqual([true, false, false]);
        expect(listOnPushBatches()).toContain('loop-play');
        expect(batchNeedsWebgpu('loop-play')).toBe(false);
    });

    it('mystery claims the Mystery mode and Action Nodes rows, on push, no WebGPU (split from fast, 2026-12-21)', () => {
        const rows = substrateRows();
        for (const category of ['Mystery mode', 'ActionNodes']) {
            expect(categoryInBatch(category, 'mystery'), category).toBe(true);
            expect(categoryInBatch(category, 'fast'), category).toBe(false);
            expect(rows.some((r) => r.category === category && testInBatch(r, 'mystery')), category).toBe(true);
        }
        expect(listOnPushBatches()).toContain('mystery');
        expect(batchNeedsWebgpu('mystery')).toBe(false);
    });

    it('maze-lab claims the maze lab and the Region Map: Seedling rows, on push, no WebGPU (split from playback-bot, 2026-12-29)', () => {
        const rows = substrateRows();
        for (const category of ['Lab sets: maze', 'Region Map: Seedling']) {
            expect([categoryInBatch(category, 'maze-lab'), categoryInBatch(category, 'playback-bot'), categoryInBatch(category, 'fast')], category).toEqual([true, false, false]);
            expect(rows.some((r) => r.category === category && testInBatch(r, 'maze-lab')), category).toBe(true);
        }
        expect(listOnPushBatches()).toContain('maze-lab');
        expect(batchNeedsWebgpu('maze-lab')).toBe(false);
    });

    it('the Region Map: its Seedling rows in maze-lab (on push), its one classic-world smoke row in fast (js-19 e2)', () => {
        expect(categoryInBatch('Region Map: Seedling', 'maze-lab')).toBe(true);
        expect(categoryInBatch('Region Map: Seedling', 'fast')).toBe(false);
        expect(categoryInBatch('Region Map', 'fast')).toBe(true);
    });

    it('seedling-wasm claims the Seedling wasm runtime rows, on push (split from seedling-js, 2026-10-28)', () => {
        expect(categoryInBatch('Seedling wasm runtime', 'seedling-wasm')).toBe(true);
        expect(categoryInBatch('Seedling wasm runtime', 'seedling-js')).toBe(false);
        expect(categoryInBatch('Seedling wasm runtime', 'fast')).toBe(false);
        expect(listOnPushBatches()).toContain('seedling-wasm');
    });

    it('the two Seedling wasm on-push batches: WebGPU, no row in both, the door-set rows apart from the cross-atlas row (split 2026-12-26)', () => {
        const names = ['seedling-wasm', 'seedling-wasm-restart-lab'];
        const categories = ['Seedling wasm runtime', 'Seedling wasm restart and lab'];
        const rows = substrateRows();
        const [first, second] = names.map((name, i) => {
            expect(listOnPushBatches()).toContain(name);
            expect(batchNeedsWebgpu(name)).toBe(true);
            expect(categoryInBatch(categories[i], 'fast')).toBe(false);
            const ids = rows.filter((r) => testInBatch(r, name)).map((r) => r.id);
            expect(ids.length).toBeGreaterThan(0);
            return ids;
        });
        expect(first.filter((id) => second.includes(id))).toEqual([]);
        expect([...first, ...second].sort()).toEqual(rows.filter((r) => categories.includes(r.category)).map((r) => r.id).sort());
        // directly behind a row that leaves an atlas panel up, the door-set rows go red
        const doorSet = rows.map((r) => r.id).filter((id) => id.startsWith('seedling-wasm-runtime-lab-apworld-door-set-'));
        expect(doorSet.length).toBeGreaterThan(0);
        expect(doorSet.filter((id) => !second.includes(id))).toEqual([]);
        expect(second).not.toContain('seedling-wasm-runtime-loop-bot-blocks-cross-atlas-rooms');
        // most lab rows are factory-built: no lab*.js file still registers a row under the old category
        const dir = join(REPO, 'frontend/modules/tests/testCases');
        expect(readdirSync(dir).filter((f) => /^lab.*\.js$/.test(f))
            .filter((f) => readFileSync(join(dir, f), 'utf8').includes("'Seedling wasm runtime'"))).toEqual([]);
    });

    it('noiz2sa claims its category, and fast no longer does', () => {
        expect(categoryInBatch('noiz2saSubstrate', 'noiz2sa')).toBe(true);
        expect(categoryInBatch('noiz2saSubstrate', 'fast')).toBe(false);
    });

    it('the runner batch is gone with the runner substrate (Cloudberry P4b, ⚖ user 2026-10-30)', () => {
        expect(listBatchNames()).not.toContain('runner');
        // Its two categories have no rows left; were one to reappear it would
        // fall to the default batch and still RUN, never vanish.
        for (const c of ['runnerDemo', 'Runner block modes']) {
            expect(categoryInBatch(c, getDefaultBatchName()), c).toBe(true);
        }
    });

    it('tutorials-procgen claims the procgen walk rows (split from tutorials, 2026-10-10)', () => {
        expect(categoryInBatch('Tutorial walks: procgen', 'tutorials-procgen')).toBe(true);
        expect(categoryInBatch('Tutorial walks: procgen', 'tutorials')).toBe(false);
        expect(categoryInBatch('Tutorial walks: procgen', 'fast')).toBe(false);
    });

    it('tutorials-procgen-loops claims the loop-mode procgen walk rows and asks for WebGPU (split from tutorials-procgen, 2026-10-12)', () => {
        expect(categoryInBatch('Tutorial walks: procgen loops', 'tutorials-procgen-loops')).toBe(true);
        expect(categoryInBatch('Tutorial walks: procgen loops', 'tutorials-procgen')).toBe(false);
        expect(categoryInBatch('Tutorial walks: procgen loops', 'fast')).toBe(false);
        expect(batchNeedsWebgpu('tutorials-procgen-loops')).toBe(true);
    });

    it('seedling-wasm asks for WebGPU: its Loops Bot rows boot the wasm game (Seedling loop mode, 2026-10-11); seedling-js no longer does', () => {
        expect(batchNeedsWebgpu('seedling-wasm')).toBe(true);
        expect(batchNeedsWebgpu('seedling-js')).toBe(false);
    });

    it('tutorials-seedling claims the Seedling walk rows and asks for WebGPU (2026-10-11)', () => {
        expect(categoryInBatch('Tutorial walks: seedling', 'tutorials-seedling')).toBe(true);
        expect(categoryInBatch('Tutorial walks: seedling', 'tutorials')).toBe(false);
        expect(batchNeedsWebgpu('tutorials-seedling')).toBe(true);
    });

    it('tutorials-flash claims the Flash mode\'s tutorial rows and asks for WebGPU (2026-12-24)', () => {
        expect(categoryInBatch('Tutorial walks: flash', 'tutorials-flash')).toBe(true);
        for (const b of ['tutorials-seedling', 'tutorials', 'fast']) expect(categoryInBatch('Tutorial walks: flash', b), b).toBe(false);
        expect(batchNeedsWebgpu('tutorials-flash')).toBe(true);
    });

    it('tutorials-seedling-whole-game claims the whole-game walk row alone and asks for WebGPU (2026-10-15)', () => {
        expect(categoryInBatch('Tutorial walks: seedling whole game', 'tutorials-seedling-whole-game')).toBe(true);
        expect(categoryInBatch('Tutorial walks: seedling whole game', 'tutorials-seedling')).toBe(false);
        expect(categoryInBatch('Tutorial walks: seedling', 'tutorials-seedling-whole-game')).toBe(false);
        expect(batchNeedsWebgpu('tutorials-seedling-whole-game')).toBe(true);
    });

    it('tutorials-tracker claims the tracker walk rows (split from tutorials, 2026-10-10)', () => {
        expect(categoryInBatch('Tutorial walks: tracker', 'tutorials-tracker')).toBe(true);
        expect(categoryInBatch('Tutorial walks: tracker', 'tutorials')).toBe(false);
        expect(categoryInBatch('Tutorial walks: tracker', 'fast')).toBe(false);
    });

    it('feature-checks claims the feature checks\' walk rows (⚖ 2026-10-15), and no tutorials batch does', () => {
        expect(categoryInBatch('Feature checks', 'feature-checks')).toBe(true);
        for (const b of ['tutorials', 'fast']) expect(categoryInBatch('Feature checks', b), b).toBe(false);
    });

    it('tutorials claims the Tutorial panel rows and the walk rows, and fast no longer does', () => {
        for (const c of ['Tutorials', 'Tutorial walks']) {
            expect(categoryInBatch(c, 'tutorials'), c).toBe(true);
            expect(categoryInBatch(c, 'fast'), c).toBe(false);
        }
    });

    describe('manual vs on push', () => {
        it('the user\'s manual batches are manual (rulings 2026-09-27, 2026-10-09, 2026-10-10)', () => {
            expect(listManualBatches()).toEqual(expect.arrayContaining(['bot-walks', 'noiz2sa', 'cloudberry', 'tutorials', 'tutorials-procgen', 'tutorials-procgen-loops', 'tutorials-tracker', 'tutorials-seedling', 'tutorials-flash', 'tutorials-seedling-whole-game', 'feature-checks', 'seedling-wasm-solve-ahead']));
        });

        it('on push = every batch not marked manual, the default among them', () => {
            const manual = new Set(listManualBatches());
            expect(listOnPushBatches()).toEqual(listBatchNames().filter((b) => !manual.has(b)));
            expect(listOnPushBatches()).toEqual(expect.arrayContaining(['fast', 'seedling-js', 'seedling-js-solver', 'seedling-lab', 'apworld']));
            expect(listOnPushBatches()).toContain(getDefaultBatchName());
            for (const b of listManualBatches()) expect(listOnPushBatches()).not.toContain(b);
        });

        it('a manual default batch is refused (unclassified categories would leave push)', async () => {
            const m = await patchedModule(
                'isDefault: true,', 'isDefault: true,\n        manual: true,');
            expect(() => m.getDefaultBatchName()).toThrow(/default batch 'fast' is marked manual/);
        });
    });

    describe('smoke rows (the per-row config `batch` override)', () => {
        it('each manual batch with live rows keeps at most one smoke row on push; noiz2sa and tutorials exactly one', () => {
            const smoke = assertRowOverrides(substrateRows());
            for (const b of ['noiz2sa', 'tutorials']) expect(smoke.has(b), b).toBe(true);
            for (const [manual, id] of smoke) {
                expect(TEST_BATCHES[manual].manual, manual).toBe(true);
                const row = substrateRows().find((r) => r.id === id);
                expect(testInBatch(row, manual), id).toBe(false);
                expect(TEST_BATCHES[batchOfTest(row)].manual, id).toBeFalsy();
            }
        });

        it('the smoke override wins over the category', () => {
            const row = { id: 'x', category: 'noiz2saSubstrate', batch: 'fast' };
            expect(testInBatch(row, 'fast')).toBe(true);
            expect(testInBatch(row, 'noiz2sa')).toBe(false);
            expect(testInBatch({ id: 'y', category: 'noiz2saSubstrate' }, 'noiz2sa')).toBe(true);
        });

        it('an override on an on-push category is refused', () => {
            expect(() => batchOfTest({ id: 'x', category: 'apworldEditor', batch: 'fast' }))
                .toThrow(/row 'x'.*on-push batch 'apworld'/);
        });

        it('an override INTO a manual batch is refused', () => {
            expect(() => batchOfTest({ id: 'x', category: 'noiz2saSubstrate', batch: 'cloudberry' }))
                .toThrow(/manual batch 'cloudberry'/);
        });

        it('an override naming an unknown batch is refused', () => {
            expect(() => batchOfTest({ id: 'x', category: 'noiz2saSubstrate', batch: 'nope' }))
                .toThrow(/unknown batch 'nope'/);
        });

        it('two smoke rows for one manual batch are refused', () => {
            expect(() => assertRowOverrides([
                { id: 'a', category: 'cloudberrySubstrate', batch: 'fast' },
                // (both cloudberrySubstrate: its tutorial walks are in cloudberry-walks since 2026-12-01)
                { id: 'b', category: 'cloudberrySubstrate', batch: 'seedling-js' },
            ])).toThrow(/'cloudberry' has two smoke rows, 'a' and 'b'/);
        });
    });

    it('an unknown batch name throws', () => {
        expect(() => categoryInBatch('apworldEditor', 'no-such-batch')).toThrow(/unknown batch/);
    });

    describe('the collision guard', () => {
        // TEST_BATCHES is frozen, so the guard is asked of a copy of the
        // module whose apworld batch also claims a category bot-walks owns.
        it('throws naming both batches when two batches claim one category', async () => {
            const patched = await patchedModule(
                "categories: Object.freeze(['apworldEditor']),",
                "categories: Object.freeze(['apworldEditor', 'Omsi bot walks']),",
            );
            expect(() => patched.categoryInBatch('Omsi substrate', 'fast'))
                .toThrow(/'Omsi bot walks' is claimed by both 'apworld' and 'bot-walks'/);
        });
    });

    it('the batch table is frozen', () => {
        expect(Object.isFrozen(TEST_BATCHES)).toBe(true);
        expect(Object.isFrozen(TEST_BATCHES.apworld.categories)).toBe(true);
    });
});

describe('ci-manual-moves — a path-filtered on-push batch', () => {
    it('apworld is the one batch with pushPaths, and it is an on-push batch', () => {
        expect(listPathFilteredBatches()).toEqual(['apworld']);
        expect(listOnPushBatches()).toContain('apworld');
    });
    it('no manual batch declares pushPaths (a manual batch never runs on push)', () => {
        for (const name of listManualBatches()) expect(TEST_BATCHES[name].pushPaths, name).toBeUndefined();
    });
    it('the default batch is never path-filtered — it is where unclassified categories land', () => {
        expect(TEST_BATCHES[getDefaultBatchName()].pushPaths).toBeUndefined();
    });
});
