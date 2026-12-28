/**
 * jtaPackAssembly — the pack `frontend/packs/jta` put together again is the committed dataset, byte for byte; whatever is
 * changed in it shows or is refused; and another pack may use other ids.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import './jtaSubstrateWrapperLibrary.js';
import { loadPackStack, parseRegistry } from '../contentPacks/contentPacks.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { createPackConcepts } from '../packConcepts/packConcepts.js';
import { createBindings } from '../packStructure/packBindings.js';
import { createNumbers } from '../packStructure/packNumbers.js';
import { resolveContent, resolveLoaded } from '../packStructure/packResolver.js';
import { createStructure } from '../packStructure/packStructure.js';
import { createTextLibrary } from '../textLibrary/textLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { stampDatasetIdentity, validateJtaDataset } from './datasetValidator.js';
import { premultiplyDataset } from './generateDataset.js';
import { assembleJtaDataset } from './jtaPackAssembly.js';

const committed = (file) => readFileSync(new URL(`./datasets/${file}`, import.meta.url), 'utf8');
const written = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
const ENERGY = 'jta:resource/energy';
const SPARK = 'jta:resource/spark-to-spend';

let layers;
beforeAll(async () => { [{ layers }] = await loadPackStack(['jta'], nodePackIo()); });

/** What the resolver hands to the assembler, from one pack's layers; a reader given ready is not built again. */
const readersOf = (l, id = 'jta') => {
    const stack = [{ id, layers: l }];
    return {
        structure: createStructure(stack), words: createPackConcepts(stack), text: createTextLibrary(stack),
        bindings: createBindings(stack), numbers: createNumbers(stack),
    };
};
const assemble = ({ numbers, ...readers }, id = 'jta') => assembleJtaDataset({ exists: [id], ...readers, numbersOf: (pack) => numbers.set('jta', pack) });
/** The document of the pack with `change` made to a copy of its layers. */
const changed = (change) => {
    const copy = structuredClone(layers);
    change(copy);
    return assemble(readersOf(copy));
};

describe('the way back', () => {
    it('through the resolver: byte-equal to vanilla.json, with nothing in the gap report', async () => {
        const { document, report } = await resolveContent('jta', { exists: ['jta'] }, nodePackIo());
        expect(written(document)).toBe(committed('vanilla.json'));
        expect([report.filled, report.flattened, report.unused, report.unnamed]).toEqual([[], [], [], []]);
    });

    it('multiplied out: byte-equal to vanilla-raw.json', () => {
        const doc = assemble(readersOf(layers));
        const base = JSON.parse(committed('vanilla-raw.json'));
        const raw = stampDatasetIdentity(premultiplyDataset(doc), base.dataset_id.replace(`-${base.provenance.content_hash}`, ''));
        expect(written(raw)).toBe(committed('vanilla-raw.json'));
    });

    it('a pack under other ids, energy and spark included, gives the same document', () => {
        const other = JSON.parse(JSON.stringify(layers)
            .replaceAll(ENERGY, 'other:resource/stamina').replaceAll(SPARK, 'other:resource/try-money')
            .replaceAll('jta:', 'other:').replaceAll('"exists":"jta"', '"exists":"other"'));
        expect(written(assemble(readersOf(other, 'other'), 'other'))).toBe(committed('vanilla.json'));
    });
});

describe('a change shows', () => {
    /** Every single change of one layer that gives the same document again. */
    const unseen = (layer, reader, build, edits) => {
        const ready = readersOf(layers);
        const same = [];
        const id = assemble(ready).dataset_id;   // it holds the hash of the content
        const copy = structuredClone(layers[layer]);
        for (const [label, edit] of edits(copy)) {
            const undo = edit();
            let result;
            try {
                result = assemble({ ...ready, [reader]: build([{ id: 'jta', layers: { [layer]: copy } }]) }).dataset_id;
            } catch (err) {
                expect(err.message, label).toMatch(/different XP/);
                result = 'refused';
            }
            undo();
            if (result === id) same.push(label);
        }
        return same;
    };
    /** Doubled, not one more: the largest costs are beyond where a double counts by ones. */
    const another = (number) => number * 2 || 1;
    const set = (table, key, value) => () => { const was = table[key]; table[key] = value; return () => { table[key] = was; }; };

    it('each number alone, but for "bought once", which the dataset does not state', () => {
        const same = unseen('numbers', 'numbers', createNumbers, function* edits(copy) {
            const { economy, values } = copy.sets.jta;
            for (const key of Object.keys(economy)) yield [key, set(economy, key, another(economy[key]))];
            for (const [id, paths] of Object.entries(values)) {
                for (const [path, value] of Object.entries(paths)) {
                    yield [`${id} ${path}`, set(paths, path, typeof value === 'number' ? another(value) : { add: another(value.add) })];
                }
            }
        });
        const once = Object.entries(layers.bindings.bindings.jta).filter(([, b]) => b.roster === 'unlockables').map(([id]) => `${id} limit`);
        expect(once.length).toBeGreaterThan(0);
        expect(same.sort()).toEqual(once.sort());
    });

    it('each name alone, but for energy and spark, whose names are compiled into the game', () => {
        const same = unseen('concepts', 'words', createPackConcepts, function* edits(copy) {
            for (const [id, word] of Object.entries(copy.concepts)) yield [id, set(word, 'name', `${word.name} X`)];
        });
        expect(same.sort()).toEqual([ENERGY, SPARK]);
    });

    it('each other text alone', () => {
        const same = unseen('text', 'text', createTextLibrary, function* edits(copy) {
            for (const [key, string] of Object.entries(copy.strings)) yield [key, set(copy.strings, key, `${string} X`)];
        });
        expect(same).toEqual([]);
    });
});

describe('what this game cannot do is refused by name', () => {
    const bindingsOf = (l) => l.bindings.bindings.jta;
    const numbersOf = (l) => l.numbers.sets.jta;
    /** A task that uses more than one skill. */
    const twoSkills = () => Object.keys(layers.structure.entries).find((id) => layers.structure.entries[id].place
        && layers.structure.entries[id].requires[0].filter((m) => m.stat).length > 1);

    it('an economy key it does not know, and one that is missing', () => {
        expect(() => changed((l) => { numbersOf(l).economy.xp_bass = 8; })).toThrow(/does not know: xp_bass/);
        expect(() => changed((l) => { delete numbersOf(l).economy.xp_base; })).toThrow(/states no "xp_base"/);
    });

    it('different XP for the skills of one task', () => {
        const id = twoSkills();
        expect(() => changed((l) => {
            const paths = numbersOf(l).values[id];
            paths[Object.keys(paths).find((p) => p.startsWith('results.jta:stat/'))] += 1;
        })).toThrow(new RegExp(`"${id}" gives its skills different XP`));
    });

    it('a task that does not train what it uses', () => {
        const id = twoSkills();
        expect(() => changed((l) => { l.structure.entries[id].results.shift(); })).toThrow(/this game trains what a task uses/);
    });

    it('no spark, two energies, two things at one place, a thing without a number, a name or a binding', () => {
        const food = 'jta:resource/food';
        expect(() => changed((l) => { bindingsOf(l)[SPARK].money = undefined; })).toThrow(/bound as money "spark" \(found 0\)/);
        expect(() => changed((l) => { bindingsOf(l)[food].money = 'energy'; })).toThrow(/bound as money "energy" \(found 2\)/);
        expect(() => changed((l) => { bindingsOf(l)[food].slot += 1; })).toThrow(/which another entry has/);
        expect(() => changed((l) => { delete numbersOf(l).values['jta:task/use-food']; })).toThrow(/"jta:task\/use-food" has no number/);
        expect(() => changed((l) => { delete l.concepts.concepts[food]; })).toThrow(/no word names "jta:resource\/food"/);
        expect(() => changed((l) => { delete bindingsOf(l)[food]; })).toThrow(/"jta:resource\/food" has no jta binding/);
    });

    it('fewer prestige tasks are fine: the game\'s layers stay', () => {
        const doc = changed((l) => {
            for (const binding of Object.values(bindingsOf(l)).filter((b) => b.type === 'Prestige').slice(1)) {
                binding.type = 'Normal';
                delete binding.layer;
            }
        });
        expect(doc.prestige.layers).toEqual(JSON.parse(committed('vanilla.json')).prestige.layers);
        expect(validateJtaDataset(doc).errors).toEqual([]);
    });
});

describe('the resolver, before the assembler', () => {
    const load = (l, more = {}) => {
        const stack = [{ id: 'jta', layers: l }];
        return resolveLoaded('jta', { exists: ['jta'] }, { existsLoaded: stack, wordsLoaded: stack, numbersStack: stack, ...more });
    };

    it('a substrate with an assembler is not answered without it', () => {
        expect(() => load(layers)).toThrow(/substrate "jta" has an assembler, and it was not handed over/);
    });

    it('a binding of something that does not exist is refused by name', () => {
        const copy = structuredClone(layers);
        copy.bindings.bindings.jta['jta:resource/nothing'] = { slot: 99 };
        expect(() => load(copy, { assemble: assembleJtaDataset })).toThrow(/binding "jta:resource\/nothing" names an entry no structure/);
    });
});

describe('it loads only where it is named', () => {
    it('the pack is listed, is no theme, and is no default pack (every declared one loads at each page start)', () => {
        const registry = parseRegistry(JSON.parse(readFileSync(new URL('../../packs/packs.json', import.meta.url), 'utf8')));
        expect(registry.packs).toContain('jta');
        expect(Object.values(registry.contentStacks).flat()).not.toContain('jta');
        expect(substrateRegistry.get('jta').defaultContentPack).toBeUndefined();
    });

    it('the page\'s module names the assembler by a lazy import only', () => {
        const source = readFileSync(new URL('./jtaSubstrateWrapperLibrary.js', import.meta.url), 'utf8');
        expect(source).toMatch(/import\('\.\/jtaPackAssembly\.js'\)/);
        expect(source).not.toMatch(/from '\.\/jtaPackAssembly\.js'/);
    });
});
