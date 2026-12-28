/** export-jta-pack — the committed pack is what `datasets/vanilla.json` gives, and `--check` names what differs. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { packDrift, splitDataset } from './export-jta-pack.mjs';

const dataset = () => JSON.parse(readFileSync(new URL('./datasets/vanilla.json', import.meta.url), 'utf8'));
const PACK_DIR = fileURLToPath(new URL('../../packs/jta/', import.meta.url));

describe('the pack frontend/packs/jta', () => {
    it('is what the dataset gives, file for file', () => {
        expect(packDrift(dataset())).toEqual([]);
    });

    it('--check names a changed, a missing and a stray file', () => {
        const dir = mkdtempSync(join(tmpdir(), 'jta-pack-'));
        try {
            cpSync(PACK_DIR, dir, { recursive: true });
            writeFileSync(join(dir, 'pack.json'), '{}\n');
            rmSync(join(dir, 'text/manifest.json'));
            writeFileSync(join(dir, 'text/notes.txt'), 'x');
            expect(packDrift(dataset(), dir).sort()).toEqual(['pack.json: differs', 'text/manifest.json: missing', 'text/notes.txt: not a file of this pack']);
        } finally {
            rmSync(dir, { recursive: true });
        }
    });

    it('a changed dataset shows', () => {
        const doc = dataset();
        doc.zones[0].tasks[0].cost_multiplier += 1;
        expect(packDrift(doc)).toEqual(['numbers/manifest.json: differs']);
    });

    it('two things that would get one id are refused', () => {
        const doc = dataset();
        doc.zones[0].tasks[1].name = doc.zones[0].tasks[0].name;
        expect(() => splitDataset(doc)).toThrow(/two entries of the dataset get the id "jta:task\//);
    });

    it('its licence and its credit stand at the pack', () => {
        const pack = JSON.parse(readFileSync(join(PACK_DIR, 'pack.json'), 'utf8'));
        expect(pack.licence).toMatch(/permission of Meneth, non-commercial only/);
        expect(pack.credit).toMatch(/by Meneth.*https:\/\/meneth\.github\.io\/journey-to-ascension\/.*No endorsement/);
    });
});
