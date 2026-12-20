import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { RECORDING_VERSION as READER_VERSION, parseRecording, recordingText, timeBySteps } from '../../frontend/modules/seedlingDemo/solveRecordingModel.js';
import { RECORDING_VERSION, WRAPPED, packHeld, packTrack, SolveRecorder } from './seedlingSolveRecorder.mjs';

const REPO = join(import.meta.dirname, '../..');
const run = (file, ...args) => promisify(execFile)(process.execPath, [join(REPO, 'scripts/procgen', file), ...args], { cwd: REPO, maxBuffer: 1 << 26 });
const REQUESTS = 'frontend/modules/seedlingDemo/fixtures/lapsecost-evidence/d1/leg-265-requests.jsonl.gz';

describe('the recorder', () => {
    it('writes the version the reader reads', () => expect(RECORDING_VERSION).toBe(READER_VERSION));
    it('wraps only functions the solver modules still declare, with handlers that exist', () => {
        for (const [file, names] of Object.entries(WRAPPED)) {
            const source = readFileSync(join(REPO, 'frontend/modules/seedlingDemo', file), 'utf8');
            for (const [name, via] of Object.entries(names)) {
                expect(new RegExp(`^(export )?function ${name}\\(`, 'm').test(source), `${file} declares ${name}`).toBe(true);
                expect(typeof SolveRecorder.prototype[via], via).toBe('function');
            }
        }
    });
    it('packs positions as deltas and keys as runs', () => {
        expect(packTrack([[8, 8], [10, 8], [10, 8.04]])).toEqual([80, 80, 20, 0, 0, 0]);
        expect(packTrack([[8, 8], [8, 8]])).toEqual([80, 80]);
        expect(packHeld([{ held: ['right'] }, { held: ['right'] }, { held: ['up', 'primary'] }])).toEqual([['R', 2], ['PU', 1]]);
    });
});

/** A real, short solve: level 22 from level 29's door to level 21's, about a second of solving. */
describe('a recorded solve', () => {
    let dir; let file; let said; let rec;
    beforeAll(async () => {
        dir = mkdtempSync(join(tmpdir(), 'solve-recording-'));
        file = join(dir, 'a.jsonl.gz');
        said = JSON.parse((await run('record-seedling-solve.mjs', `--requests=${REQUESTS}`, '--set-up', '--level=22', '--from=29', '--goal=exit:21', `--out=${file}`, '--check')).stdout.trim().split('\n').at(-1));
        rec = parseRecording(await recordingText(readFileSync(file)));
    }, 120000);
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('gives the same answer with and without recording', () => {
        expect(said.end).toBe('solved');
        expect(said.check).toBe('same answers with and without recording');
    });
    it('holds the asks, the passes, the routes and the enemies, and the work units the solver reported', () => {
        expect(rec.roots).toHaveLength(said.asks.length);
        expect(rec.roots[0].w).toBe(said.asks[0].units);
        expect(rec.nodes.filter((n) => n.kind === 'pass').length).toBeGreaterThan(0);
        expect(rec.previews.length).toBeGreaterThan(10);
        expect(rec.previews.some((p) => p.bodies.some(([id]) => id.startsWith('wallflyer')))).toBe(true);
    });
    it('names nearly all the work it saw', () => {
        const rows = timeBySteps(rec);
        const total = rows.reduce((a, r) => a + r.ms, 0);
        expect(total).toBeCloseTo(rec.roots.reduce((a, r) => a + r.d, 0), 0);
        expect(rows.find((r) => r.label === 'Test a route').ms / total).toBeGreaterThan(0.2);
    });
    it('answers questions about itself', async () => {
        const { stdout } = await run('ask-seedling-recording.mjs', `--file=${file}`);
        expect(stdout).toContain('#1 First ask [ok]');
        expect(stdout).toContain('SET UP by hand');
        const slow = JSON.parse((await run('ask-seedling-recording.mjs', `--file=${file}`, '--slowest=3', '--json')).stdout);
        expect(slow).toHaveLength(3);
    }, 30000);
});
