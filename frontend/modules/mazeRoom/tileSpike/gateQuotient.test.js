/**
 * ⛓⛓ THE GATE QUOTIENT (`gateQuotient.js`; tile-k-bprime-lure, ⚖ design-13 2026-12-08 "build M2, the quotient memo").
 *
 * (m1) THE PROOF IS STRUCTURAL. `gateOnlyItems` admits an item only when every occurrence of it in the data the engine reads
 *      (world, tile helpers, tile library) is a `Has` inside a PURE rule gate. The engine's code names no item (pinned below,
 *      over every corpus item and every module of the walk), so that data IS the engine's item-reading surface: an item the
 *      engine starts reading anywhere else is read through a new data path, which the proof sees, or through a literal in
 *      the code, which the pin below refuses.
 * (m2) MUTANTS THAT BITE. (a) An item the engine reads directly — Seedling's tiles read none: water is an entry gate on
 *      `Has(Progressive Swim)`, a pure gate, so Swim IS quotiented where nothing else names it — is an ACTION's item: L15's
 *      Sword and Fire. The proof keeps them whole; forced through the quotient (`{force}`), the derived rows change. (b) No
 *      memo entry spans two gate truths: over L40's whole lattice (3,072 points) and every token a state can add, points
 *      with one key clear every gate alike; a key built from the wrong count (Shield×2 read as ×1) fails the same check.
 * (m3) on ≡ off, the whole table: by regeneration (the K-b′ packet), not here; L15 and L54 are pinned on ≡ off here.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { deserializeMazeWorld, copyInventory, holdInInventory } from '../mazeRoomEngine.js';
import { isObstacleCleared } from '../../shared/procgen/library.js';
import { deriveLevelWorldLogic } from './deriveLevelWorldLogic.js';
import { gateOnlyItems, gateQuotientKey, PURE_GATE_KEYS } from './gateQuotient.js';
import { regionItems, regionLevels, latticeAxis, allPoints, inventoryOf } from './deriveTileLogic.js';
import { MAZE_TILE_LIB } from './tileStep.js';
import { RULES } from './deriveLevelWorldLogic.fixture.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };

const SIDECARS = RULES.preset_sidecars['1'];
const worldOf = (name) => deserializeMazeWorld(SIDECARS[name].playable_payload);
const rows = (r) => r.pairs.map((p) => [p.from, p.to, p.unreachable, p.minimal]);

describe('the gate quotient — (m1) the structural proof', () => {
    it('L40 laid: the lure\'s Wand and Shield, and Fire and Swim, are gate-only; Sword and Ghost Spear are ACTION items, kept whole', () => {
        const g = gateOnlyItems(worldOf('level_40__r0c53'), HELPERS, MAZE_TILE_LIB);
        expect(g.items).toEqual(['Fire', 'Progressive Shield', 'Progressive Swim', 'Wand']);
        expect(g.gates.map(([id]) => id)).toEqual(['atlas_gate_0', 'atlas_gate_2', 'atlas_gate_3', 'atlas_gate_6', 'atlas_gate_7']);
        expect(g.why.get('Progressive Sword')).toBe('read directly at world.actionLib.sword.item');
        expect(g.why.get('Ghost Spear')).toBe('read directly at world.actionLib.spear.item');
    });

    it('a gate with any key beyond the pure ones is a DIRECT read: its items are kept whole', () => {
        const w = worldOf('level_15__r1c5');
        expect(gateOnlyItems(w, HELPERS, MAZE_TILE_LIB).items).toEqual(['Progressive Swim']);
        w.obstacleLib = { ...w.obstacleLib, atlas_gate_0: { ...w.obstacleLib.atlas_gate_0, struck_by: ['sword'] } };
        const g = gateOnlyItems(w, HELPERS, MAZE_TILE_LIB);
        expect(g.items).toEqual([]);
        expect(g.why.get('Progressive Swim')).toMatch(/^read directly at world\.obstacleLib\.atlas_gate_0\./);
        expect(PURE_GATE_KEYS).not.toContain('struck_by');
    });

    it('THE ENGINE NAMES NO QUOTIENTED ITEM: no string literal in the walk\'s modules is an item the proof admits in any corpus world', () => {
        // The items the proof admits somewhere (`library.js`'s default item table names the five keys, which no world admits:
        // the day one does, this pin fails and the key's literal reads must be looked at).
        const items = new Set();
        for (const sc of Object.values(SIDECARS)) {
            if (!sc?.playable_payload) continue;
            for (const i of gateOnlyItems(deserializeMazeWorld(sc.playable_payload), HELPERS, MAZE_TILE_LIB).items) items.add(i);
        }
        expect([...items]).toEqual(expect.arrayContaining(['Dark Suit', 'Fire', 'Ghost Spear', 'Progressive Shield', 'Progressive Swim',
            'Progressive Sword', 'Wand']));
        const literals = (src) => {
            const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
            return [...code.matchAll(/'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\$]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
        };
        // The mutant: one literal in a module is found.
        expect(literals("const x = 1; // 'Wand'\nhas('Wand')").filter((s) => items.has(s))).toEqual(['Wand']);
        // THE WHOLE IMPORT CLOSURE of the walk's modules (static, side-effect and dynamic relative imports, followed to the end):
        // a name the engine reaches through an imported constant is a literal in some module of it.
        const roots = ['../mazeRoomEngine.js', './tileStep.js', './deriveTileLogic.js', './deriveLevelWorldLogic.js', './learnLattice.js',
            './gateQuotient.js', '../../shared/procgen/library.js'].map((m) => new URL(m, import.meta.url));
        const closure = new Map();
        for (const queue = [...roots]; queue.length > 0;) {
            const url = queue.pop();
            if (closure.has(url.href)) continue;
            const src = readFileSync(url, 'utf8');
            closure.set(url.href, src);
            for (const m of src.matchAll(/(?:import|export)\s[^;]*?from\s*['"](\.[^'"]+)['"]|import\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
                const next = new URL(m[1] ?? m[2], url);
                if (next.pathname.endsWith('.js')) queue.push(next);
            }
        }
        expect(closure.size).toBeGreaterThan(40);
        const found = [...closure].flatMap(([href, src]) => literals(src).filter((s) => items.has(s))
            .map((s) => `${href.slice(href.indexOf('/modules/') + 9)}: ${s}`));
        // ⛓ GENERATION-TIME names, not reads: `procgenCore/concepts.js` (the concept catalogue's item table, which
        // `mazeConcepts.conceptGateFor` turns into NEW obstacleLib entries at generation — those carry `concept`/`placement`/`symbol`,
        // so they are impure gates and the proof keeps their items whole) and `procgenCore/behaviourBlocks.js` (a template
        // field's default item). EXACT: a new hit anywhere in the closure, or one more here, fails.
        expect(found.sort()).toEqual([
            'procgenCore/behaviourBlocks.js: Progressive Sword',
            'procgenCore/concepts.js: Progressive Swim', 'procgenCore/concepts.js: Progressive Swim',
            'procgenCore/concepts.js: Progressive Sword', 'procgenCore/concepts.js: Progressive Sword',
        ]);
    });
});

describe('the gate quotient — (m2a) an item the engine reads directly, forced through the quotient, changes the rows', () => {
    const L15 = 'level_15__r1c5';
    const derive = (gateQuotient) => deriveLevelWorldLogic(worldOf(L15), HELPERS, { native: true, gateQuotient, cache: new Map() });
    const off = derive(false);

    it('on ≡ off (Swim quotiented), and the proof refuses Sword and Fire (L15\'s actions strike with them)', () => {
        expect(rows(derive(true))).toEqual(rows(off));
        const g = gateOnlyItems(worldOf(L15), HELPERS, MAZE_TILE_LIB);
        expect(g.why.get('Progressive Sword')).toBe('read directly at world.actionLib.sword.item');
        expect(g.why.get('Fire')).toBe('read directly at world.actionLib.fire.item');
    });

    for (const item of ['Progressive Sword', 'Fire']) {
        it(`MUTANT: ${item} forced into the quotient loses its own minimal set r1c5 → r1c9`, () => {
            const pair = (r) => r.pairs.find((p) => p.from === L15 && p.to === 'level_15__r1c9').minimal;
            expect(pair(off)).toContainEqual([item]);
            expect(pair(derive({ force: [item] }))).not.toContainEqual([item]);
        });
    }
});

describe('the gate quotient — (m2b) no memo entry spans two gate truths', () => {
    const L40 = 'level_40__r0c53';
    const world = worldOf(L40);
    const axis = latticeAxis(regionItems(world), regionLevels(world));
    const points = [...allPoints(axis)];
    const { items: Q, gates } = gateOnlyItems(world, HELPERS, MAZE_TILE_LIB);
    // A gate that names no quotiented item reads only items the key holds verbatim (and tokens): equal keys clear it alike by
    // construction. So the check runs the QUOTIENT gates, under every set of the other items their rules name — the tokens a
    // state may add, and the point's own non-quotiented items alike.
    const gateIds = gates.map(([id]) => id);
    const names = (r) => (r?.rule === 'Has' ? [r.args.item_name] : (r?.children ?? []).flatMap(names));
    const tokens = [...new Set(gates.flatMap(([, r]) => names(r)))].filter((i) => !Q.includes(i)).sort();
    const conflicts = (keyOf) => {
        const seen = new Map();
        let n = 0;
        for (const point of points) {
            const base = inventoryOf(point);
            const truths = [];
            for (let mask = 0; mask < 1 << tokens.length; mask++) {
                const inv = copyInventory(base);
                tokens.forEach((t, i) => { if (mask & (1 << i)) holdInInventory(inv, t); });
                truths.push(gateIds.map((id) => (isObstacleCleared(id, inv, world.obstacleLib) ? 1 : 0)).join(''));
            }
            const k = keyOf(point);
            const t = truths.join('|');
            if (!seen.has(k)) seen.set(k, t);
            else if (seen.get(k) !== t) n += 1;
        }
        return { n, keys: seen.size };
    };

    it('L40: 3,072 points, fewer keys, and every key\'s points clear every gate alike under every token set', () => {
        expect(points.length).toBe(3072);
        const r = conflicts(gateQuotientKey(world, HELPERS, MAZE_TILE_LIB));
        expect(r.n).toBe(0);
        expect(r.keys).toBeLessThan(points.length);
    });

    it('MUTANT: a key built from Shield×2 read as ×1 merges points the ×2 gate tells apart', () => {
        const lib = structuredClone(world.obstacleLib);
        const shield2 = (r) => r.rule === 'Has' && r.args.item_name === 'Progressive Shield' && r.args.count === 2;
        lib.atlas_gate_7.clear_rule.children = lib.atlas_gate_7.clear_rule.children.map((c) => (shield2(c)
            ? { rule: 'Has', args: { item_name: 'Progressive Shield' } } : c));
        expect(JSON.stringify(lib.atlas_gate_7.clear_rule)).not.toBe(JSON.stringify(world.obstacleLib.atlas_gate_7.clear_rule));
        expect(conflicts(gateQuotientKey({ ...world, obstacleLib: lib }, HELPERS, MAZE_TILE_LIB)).n).toBeGreaterThan(0);
    });
});

describe('the gate quotient — on ≡ off where it merges', () => {
    it('L54: the same rows with fewer searches', () => {
        const name = 'level_54__r1c8';
        const run = (gateQuotient) => deriveLevelWorldLogic(worldOf(name), HELPERS, { native: true, gateQuotient, cache: new Map() });
        const on = run(true);
        const off = run(false);
        expect(rows(on)).toEqual(rows(off));
        expect(on.engine.searches).toBeLessThan(off.engine.searches);
    });
});
