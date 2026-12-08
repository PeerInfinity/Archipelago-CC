/**
 * Rule K's D* walk cache (`seedlingDStarWalkCache.js`): the key is DERIVED by an import walk of the walker, a keyed input's
 * move is a miss (never a wrong answer), staleness names the regenerate command, and the committed cache is keyed to the
 * inputs as they stand (so a simulation edit without a regen is red here, not a silent cold-build slowdown).
 */
import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as WC from './seedlingDStarWalkCache.js';
import { importClosure } from './seedlingDerivedRuleTable.js';

const WALKER = resolve(fileURLToPath(new URL('.', import.meta.url)), 'seedlingDStarWalkCache.js');
const tmp = mkdtempSync(join(tmpdir(), 'dstar-walk-cache-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const MAP = { regions: [{ region_id: 'level_1', note: 'a stand-in map' }] };

describe('the key', () => {
    it('is the walker\'s import closure, derived by an import walk: the simulation, the walk constants and the walker itself', () => {
        const files = WC.walkerClosure();
        expect(files).toEqual(importClosure(WALKER));
        for (const f of ['scripts/procgen/seedlingDStarWalkCache.js', 'scripts/procgen/seedlingChaserPursuitGuard.js',
            'frontend/modules/seedlingDemo/tapeRunner.js', 'frontend/modules/seedlingDemo/chasers.js',
            'frontend/modules/seedlingDemo/procgenOracle.js', 'frontend/modules/seedlingDemo/combat.js']) expect(files).toContain(f);
        expect(WC.walkCacheKey(MAP).closureFiles).toBe(files.length);
    });

    it('a NEW import is keyed with no edit to the key: a root that also imports one more file moves closureMd5 and the count', () => {
        const extra = join(tmp, 'extra.js');
        writeFileSync(extra, 'export const X = 1;\n');
        const two = join(tmp, 'two.js');
        writeFileSync(two, "import { X } from './extra.js';\nexport const Y = X;\n");
        const base = WC.walkCacheKey(MAP, { root: extra });
        const more = WC.walkCacheKey(MAP, { root: two });
        expect(more.closureFiles).toBe(base.closureFiles + 1);
        expect(more.closureMd5).not.toBe(base.closureMd5);
        // mutant: one byte of a keyed file moves the md5
        writeFileSync(extra, 'export const X = 2;\n');
        expect(WC.walkCacheKey(MAP, { root: extra }).closureMd5).not.toBe(base.closureMd5);
    });

    it('a different map document moves mapMd5 and nothing else', () => {
        const a = WC.walkCacheKey(MAP); const b = WC.walkCacheKey({ ...MAP, extra: 1 });
        expect(b.mapMd5).not.toBe(a.mapMd5);
        expect(b.closureMd5).toBe(a.closureMd5);
    });

    it('an entry is keyed by its arguments: the boot clock (the phase) and the suit each name a different entry', () => {
        const id = WC.walkEntryId(73, '1,1', ['1,1', '2,1'], ['2,1'], false, 4800);
        expect(WC.walkEntryId(73, '1,1', ['1,1', '2,1'], ['2,1'], false, 4801)).not.toBe(id);
        expect(WC.walkEntryId(73, '1,1', ['1,1', '2,1'], ['2,1'], true, 4800)).not.toBe(id);
        expect(WC.walkEntryId(73, '1,1', ['1,1', '2,1'], ['2,1'], false, 4800)).toBe(id);
    });
});

describe('the cache', () => {
    const walkArgs = [73, '1,1', ['1,1', '2,1'], ['2,1'], { suit: false, time: 4800 }];
    const id = WC.walkEntryId(73, '1,1', ['1,1', '2,1'], ['2,1'], false, 4800);
    const PLANTED = [7, 33.3, 0, null, null];
    const file = (key) => {
        const f = join(tmp, `cache-${Math.random().toString(36).slice(2)}.json`);
        writeFileSync(f, JSON.stringify({ schema: WC.WALK_CACHE_SCHEMA, key, walks: { [id]: PLANTED } }));
        return f;
    };

    it('answers from the committed entry when the key matches (a planted value comes back: the walk did not run)', () => {
        const c = WC.createWalkCache(MAP, { file: file(WC.walkCacheKey(MAP)) });
        expect(c.walk(...walkArgs)).toEqual({ tEnd: 7, minD: 33.3, hits: 0, firstHit: null, refused: null });
        expect(c.stats).toEqual({ hits: 1, misses: 0 });
        expect(c.staleness()).toEqual([]);
        expect(c.text()).toContain(`"${id}":[7,33.3,0,null,null]`);
    });

    it('mutant: a key that does not match is STALE, by name, with the regenerate command (the producer mutants show the miss)', () => {
        const c = WC.createWalkCache(MAP, { file: file({ ...WC.walkCacheKey(MAP), closureMd5: 'f'.repeat(32) }) });
        expect(c.staleness().join('\n')).toMatch(/import closure moved[\s\S]*is stale; regenerate it \(node scripts\/procgen\/regen-seedling\.mjs --write\)/);
        const map2 = { ...MAP, extra: 1 };
        expect(WC.createWalkCache(map2, { file: file(WC.walkCacheKey(MAP)) }).staleness().join('\n')).toMatch(/the map document moved/);
        // `fresh` never reads the committed entries either
        const f = WC.createWalkCache(MAP, { file: file(WC.walkCacheKey(MAP)), fresh: true });
        expect(f.staleness()).toEqual([]);
        expect(WC.createWalkCache(MAP, { file: join(tmp, 'none.json') }).staleness().join('\n')).toMatch(/is missing: regenerate it/);
    });
});

describe('the committed cache', () => {
    it('is keyed to the inputs as they stand (the walker closure and the playthrough map): else regenerate it', async () => {
        const committed = WC.readWalkCache();
        expect(committed, 'scripts/procgen/seedling-dstar-walks.json is missing').not.toBeNull();
        const P = await import('./make-seedling-playthrough-rules.mjs');
        const key = WC.walkCacheKey(P.PLAYTHROUGH_MAP);
        expect(committed.key, `stale: regenerate it (${WC.WALK_CACHE_REGEN})`).toEqual(key);
        expect(Object.keys(committed.walks).length).toBeGreaterThan(1000);
    }, 120_000);
});
