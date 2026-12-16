/**
 * The cloudberry batches' build gate (⚖ the maintainer 2026-12-01, Q3 "C"): refused by name with no ZIP, never
 * a green run with no build; local-only, so never in a CI list.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { readTestBuild, refusalIfNoZip } from './cloudberryTestZip.js';
import {
    batchNeedsCloudberryZip, listCiManualBatches, listManualBatches, listPathFilteredBatches,
} from '../../frontend/modules/tests/testBatches.js';
import { makeZip, minimalBuild } from '../../frontend/modules/cloudberryDemo/zipBuild/testZip.js';

describe('refusalIfNoZip', () => {
    it('refuses the cloudberry batches with no ZIP, by name', () => {
        for (const batch of ['cloudberry', 'cloudberry-walks']) {
            const r = refusalIfNoZip({ batch });
            expect(r).toMatch(/^REFUSED: --batch=.* needs a Cloudberry build: cloudberry batch needs --cloudberry-zip=<your build ZIP>/);
        }
    });
    it('refuses a --test row of a cloudberry batch; the fast smoke row and other batches pass', () => {
        expect(refusalIfNoZip({ testBatches: [{ id: 'cloudberry-drop-zip-plays', batch: 'cloudberry' }] })).toMatch(/--test=cloudberry-drop-zip-plays/);
        expect(refusalIfNoZip({ testBatches: [{ id: 'cloudberry-no-build-state', batch: 'fast' }] })).toBeNull();
        expect(refusalIfNoZip({ batch: 'fast' })).toBeNull();
        expect(refusalIfNoZip({ batch: '' })).toBeNull();
    });
    it('a ZIP path that is not a file is refused too', () => {
        expect(refusalIfNoZip({ batch: 'cloudberry', zip: '/no/such/build.zip' })).toMatch(/no such file/);
    });
});

describe('the cloudberry batches are local-only', () => {
    it('need a ZIP, are manual, and are in no CI list', () => {
        for (const b of ['cloudberry', 'cloudberry-walks']) {
            expect(batchNeedsCloudberryZip(b)).toBe(true);
            expect(listManualBatches()).toContain(b);
            expect(listCiManualBatches()).not.toContain(b);
            expect(listPathFilteredBatches()).not.toContain(b);
        }
        expect(listCiManualBatches()).toContain('bot-walks');
    });
});

describe('readTestBuild', () => {
    it('reads the ZIP as the panel does: its bytes and its site files, typed', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbzip-'));
        const zip = path.join(dir, 'b.zip');
        fs.writeFileSync(zip, Buffer.from(await (await makeZip(minimalBuild('out/', 'tb'))).arrayBuffer()));
        const b = await readTestBuild(zip);
        expect(b.name).toBe('b.zip');
        expect([...b.files.keys()].sort()).toContain('index.html');
        expect(b.files.get('_framework/dotnet.js').type).toBe('text/javascript');
        expect(JSON.parse(b.files.get('build-info.json').body.toString()).build).toBe('tb');
        fs.rmSync(dir, { recursive: true, force: true });
    });
});
