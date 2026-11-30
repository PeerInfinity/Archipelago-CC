/**
 * ⛓ document library B6 — THE BUNDLE DOOR'S MEMBER INTAKE, PINNED BYTE FOR BYTE.
 *
 * `PresetUI.loadDocumentFile`'s zip branch reads a bundle and hands its members to ONE function
 * (`intakeBundleMembers`): region atlases → `putAtlases` (the Region Map's `atlasCache`), level sets →
 * `putLevelSets` (`levelSetCache`, with the computed hash), the notification naming what was cached and
 * what was skipped, then the rules member → `displayLoadedJsonFileDetails`. The Presets panel's "Lab sets"
 * list calls the SAME function on a library version's members, so the two doors cannot drift.
 *
 * These rows were written and run green BEFORE that function was factored out of `loadDocumentFile` (B6
 * brief, js-25: "pin the notification text, and what lands in atlasCache and levelSetCache (keys + hashes),
 * for one bundle before and after the factoring"), and are unchanged after it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PresetUI } from './presetUI.js';
import { writeBundle } from './documentBundle.js';
import { atlasCache } from '../procgenCore/atlasCache.js';
import { levelSetCache } from '../procgenCore/levelSetCache.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { loadJSZipNode } from '../../../scripts/procgen/loadJSZipNode.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const jszip = loadJSZipNode();

const VANILLA_SET = readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json');
const SMALL_RULES = readJson('frontend/presets/seedling_atlas/AP_1/AP_1_rules.json');
const SMALL_ATLAS = readJson('frontend/modules/flashPanel/atlases/seedling-fixture.json');
const OVERLAY = { ...emptyOverlay(), overlay_id: 'overlay-b6-pin', rooms: { 3: { rules: {} } } };
const MAZE_PACK = readJson('frontend/region-libraries/demo-maze-pack.json');

/** A stand-in for the panel: only what the zip branch touches. */
function fakePanel() {
    const calls = { notes: [], displays: [] };
    const host = {
        loadJSZip: async () => jszip,
        eventBus: { publish: (event, data) => calls.notes.push({ event, data }) },
        displayLoadedJsonFileDetails: (doc, fileName, opts) => calls.displays.push({ doc, fileName, opts }),
    };
    return { host, calls };
}

const fileOf = (name, bytes) => ({ name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });

beforeEach(() => { atlasCache.clear(); levelSetCache.clear(); });
afterEach(() => { atlasCache.clear(); levelSetCache.clear(); });

describe('⛓ B6: the zip path through the shared member intake — byte-identical to before the factoring', () => {
    it('five members: the notification text, the atlasCache keys, the levelSetCache keys + hashes, the rules display', async () => {
        const bytes = await writeBundle([
            { kind: 'rules', doc: SMALL_RULES },
            { kind: 'level-set', doc: VANILLA_SET },
            { kind: 'overlay', doc: OVERLAY },
            { kind: 'region-atlas', doc: SMALL_ATLAS },
            { kind: 'region-library', doc: MAZE_PACK },
        ], { jszip });
        const { host, calls } = fakePanel();
        await PresetUI.prototype.loadDocumentFile.call(host, fileOf('pin-bundle.zip', bytes));

        expect(calls.notes).toEqual([{
            event: 'ui:notification',
            data: {
                type: 'info',
                message: 'pin-bundle.zip: loaded the rules member; CACHED — region-atlas (`region-atlas.json`) as '
                    + `${SMALL_ATLAS.atlas_id}, level-set (\`level-set.json\`) as seedling-vanilla-02408e1d; NOT loaded — `
                    + 'overlay (`overlay.json`), region-library (`region-library.json`)',
            },
        }]);
        expect(SMALL_ATLAS.atlas_id).toBe('seedling-fixture-b656bf3b');
        expect(atlasCache.ids()).toEqual(['seedling-fixture-b656bf3b']);
        expect(atlasCache.get('seedling-fixture-b656bf3b')).toEqual(SMALL_ATLAS);
        expect(levelSetCache.refs()).toEqual([{ set_id: 'seedling-vanilla-02408e1d', content_hash: '02408e1d', holds: 0 }]);
        expect(calls.displays).toHaveLength(1);
        expect(calls.displays[0].fileName).toBe('pin-bundle.zip → rules.json');
        expect(calls.displays[0].opts).toEqual({ isRules: true });
        expect(calls.displays[0].doc).toEqual(SMALL_RULES);
    });

    it('a level set with no set_id is named NOT held; a rules-only bundle publishes no notification', async () => {
        const { set_id: _drop, ...unstamped } = VANILLA_SET;
        const bytes = await writeBundle([{ kind: 'rules', doc: SMALL_RULES }, { kind: 'level-set', doc: unstamped }], { jszip });
        const { host, calls } = fakePanel();
        await PresetUI.prototype.loadDocumentFile.call(host, fileOf('nosetid.zip', bytes));
        expect(calls.notes.map((n) => n.data.message)).toEqual([
            'nosetid.zip: loaded the rules member; CACHED — level-set (`level-set.json`) as (NOT held: no set_id)',
        ]);
        expect(levelSetCache.refs()).toEqual([]);

        const only = await writeBundle([{ kind: 'rules', doc: SMALL_RULES }], { jszip });
        const second = fakePanel();
        await PresetUI.prototype.loadDocumentFile.call(second.host, fileOf('rules-only.zip', only));
        expect(second.calls.notes).toEqual([]);
        expect(second.calls.displays.map((d) => d.fileName)).toEqual(['rules-only.zip → rules.json']);
    });

    it('a bundle with no rules member throws by name and caches nothing', async () => {
        const bytes = await writeBundle([{ kind: 'level-set', doc: VANILLA_SET }, { kind: 'region-atlas', doc: SMALL_ATLAS }], { jszip });
        const { host, calls } = fakePanel();
        await expect(PresetUI.prototype.loadDocumentFile.call(host, fileOf('norules.zip', bytes)))
            .rejects.toThrow(/^norules\.zip carries no rules\.json — /);
        expect(atlasCache.size).toBe(0);
        expect(levelSetCache.size).toBe(0);
        expect(calls.notes).toEqual([]);
        expect(calls.displays).toEqual([]);
    });
});
