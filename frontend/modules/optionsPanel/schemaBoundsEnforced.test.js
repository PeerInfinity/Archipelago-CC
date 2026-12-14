/**
 * ⛓ seedling-checkpoints-leftovers (⚖ the maintainer 2026-12-13) — EVERY bounded number setting the Options panel
 * shows is clamped, and the set is DERIVED: each `frontend/modules/<m>/index.js` that exports `register` is run against
 * a recording registration API (stub `document` / `window` for the few that touch one), its schema goes into the real
 * `centralRegistry`, and `boundedNumberEntries(getAllSettingSchemas())` is the table. A new field with a `minimum` or
 * `maximum` is covered without editing this file (the synthetic row below proves it).
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { boundedNumberEntries, coerceNumber, numberBounds } from './schemaControlHelpers.js';

const MODULES_DIR = join(import.meta.dirname, '..');

const PAGE = 'http://localhost/frontend/index.html';
/** A do-nothing object that answers any property or call with another of itself (the DOM stub); `fixed` wins. */
function inert(fixed = {}) {
    const f = function () { return p; };
    const p = new Proxy(f, {
        get: (_t, k) => (k in fixed ? fixed[k] : k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : p),
        set: () => true, apply: () => p,
    });
    return p;
}
const STUBS = {
    document: () => inert({ baseURI: PAGE, URL: PAGE }),
    window: () => inert({ location: { href: PAGE, search: '', origin: 'http://localhost', pathname: '/frontend/index.html' } }),
};

const failures = [];
beforeAll(async () => {
    const stubbed = Object.keys(STUBS).filter((k) => !(k in globalThis));
    for (const k of stubbed) globalThis[k] = STUBS[k]();
    try {
        for (const m of readdirSync(MODULES_DIR).sort()) {
            const f = join(MODULES_DIR, m, 'index.js');
            if (!existsSync(f)) continue;
            let mod;
            try { mod = await import(pathToFileURL(f).href); } catch (e) { failures.push(`${m}: import: ${e.message}`); continue; }
            if (typeof mod.register !== 'function') continue;
            const api = new Proxy({}, {
                get: (_t, k) => (k === 'registerSettingsSchema' ? (snippet) => centralRegistry.registerSettingsSchema(m, snippet) : () => {}),
            });
            try { await mod.register(api); } catch (e) { failures.push(`${m}: register: ${e.message}`); }
        }
    } finally {
        for (const k of stubbed) delete globalThis[k];
    }
}, 120000);

describe('the Options panel clamps every bounded number setting (derived from the registered schemas)', () => {
    it('every module index with a register() ran it (none skipped, so none silently left out of the table)', () => {
        expect(failures).toEqual([]);
    });
    it('the table is not empty, and it holds the checkpoint limits (the fields this was built for)', () => {
        const keys = boundedNumberEntries(centralRegistry.getAllSettingSchemas()).map((e) => e.key);
        expect(keys.length).toBeGreaterThan(2);
        expect(keys).toEqual(expect.arrayContaining([
            'moduleSettings.flashPanel.seedlingCheckpointsRunsKept',
            'moduleSettings.flashPanel.seedlingCheckpointsRoomsKept',
        ]));
    });
    it('each one: an entry below its minimum stores the minimum, above its maximum the maximum, a bound itself as it is', () => {
        const rows = [];
        for (const { key, spec } of boundedNumberEntries(centralRegistry.getAllSettingSchemas())) {
            const { minimum: lo, maximum: hi } = numberBounds(spec);
            if (lo !== null) {
                rows.push([key, 'below', coerceNumber(spec, String(lo - 1)).value, lo]);
                rows.push([key, 'at min', coerceNumber(spec, String(lo)).value, lo]);
            }
            if (hi !== null) {
                rows.push([key, 'above', coerceNumber(spec, String(hi + 1)).value, hi]);
                rows.push([key, 'at max', coerceNumber(spec, String(hi)).value, hi]);
            }
        }
        expect(rows.filter(([, , got, want]) => got !== want)).toEqual([]);
        expect(rows.length).toBeGreaterThan(0);
    });
    it('a NEW registered field with a minimum is in the table and clamped, with no edit here', () => {
        const extra = { key: 'moduleSettings.synthetic.newLimit', moduleId: 'synthetic', prop: 'newLimit', spec: { type: 'integer', minimum: 2, default: 5 } };
        const table = boundedNumberEntries([...centralRegistry.getAllSettingSchemas(), extra]);
        expect(table.map((e) => e.key)).toContain(extra.key);
        expect(coerceNumber(extra.spec, '-7').value).toBe(2);
        // and an unbounded or non-number field is not in it
        expect(boundedNumberEntries([{ key: 'a', spec: { type: 'number' } }, { key: 'b', spec: { type: 'boolean', minimum: 0 } },
            { key: 'c', spec: { type: 'integer', enum: [1, 2], minimum: 1 } }])).toEqual([]);
    });
});
