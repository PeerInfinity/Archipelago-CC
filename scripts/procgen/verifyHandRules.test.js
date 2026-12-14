/**
 * verify-hand-rules.mjs — **THE CHEAP ENROLMENT ONLY** (lab slice F7 `lab-maze-hand-rules`). The full
 * `--fixtures` run is the nightly's (`test-substrates-nightly.yml`, `Maze hand-rule check`); here: `--help`,
 * ONE run on the smallest fixture, and the name pin that keeps the costly check off the per-push gate roster.
 *
 * ⛓ The CLI is SPAWNED, never imported: a CPU-bound CLI under vitest runs faster in its own process, and the
 * spawn is what the nightly runs.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import { isGateFile } from './gateRoster.js';
import {
    HAND_RULE_FIXTURES, SMALLEST_HAND_RULE_FIXTURE, oneRoomLibrary,
} from '../../frontend/modules/mazeRoom/mazeHandRule.fixtures.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, 'verify-hand-rules.mjs');
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 30_000 });

const scratch = mkdtempSync(join(tmpdir(), 'verify-hand-rules-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('verify-hand-rules.mjs', () => {
    it('--help prints the help page and exits 0', () => {
        const r = run('--help');
        expect(r.status).toBe(0);
        expect(r.stdout).toMatch(/^verify-hand-rules\.mjs — /);
        expect(r.stdout).toContain('--fixtures');
        expect(r.stdout).toContain('ENTRANCE STARTS ONLY');
    });

    it(`checks the smallest fixture (${SMALLEST_HAND_RULE_FIXTURE}) as a plain library: one verified line, exit 0`, () => {
        const name = SMALLEST_HAND_RULE_FIXTURE;
        const { payload, expect: want } = HAND_RULE_FIXTURES[name];
        expect(want.verdict).toBe('verified');
        const file = join(scratch, `${name}.json`);
        writeFileSync(file, JSON.stringify(oneRoomLibrary(name, payload)));
        const t0 = Date.now();
        const r = run(file);
        expect(Date.now() - t0).toBeLessThan(10_000);
        expect(r.stderr).toBe('');
        expect(r.stdout.trim().split('\n')).toEqual([
            `${name} ${payload.hand_rules[0].id} verified`,
            'hand rules: 1 verified, 0 unverified, 0 looser',
        ]);
        expect(r.status).toBe(0);
    });

    it('a usage error exits 2', () => {
        expect(run().status).toBe(2);
        expect(run('--no-such-flag').status).toBe(2);
        expect(run(join(scratch, 'missing.json')).status).toBe(2);
    });

    it('⛔ is NOT a gate file: the costly check never joins the per-push roster (it runs nightly)', () => {
        expect(isGateFile('verify-hand-rules.mjs')).toBe(false);
    });
});
