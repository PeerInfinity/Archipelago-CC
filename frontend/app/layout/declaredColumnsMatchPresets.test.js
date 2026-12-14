/**
 * A panel opened on demand (Quick Launch, a tutorial step) is placed by its module's `moduleInfo.column`
 * (initialization/index.js → panelManager.createPanelForComponent → `_findStackForColumn`), not by the layout
 * presets. ⚖ the maintainer 2026-12-13 ("Match presets + check"): each panel's declared column is where its
 * presets put it, and this check fails when a declared column disagrees with EVERY preset that lists that panel.
 * The presets themselves are not changed.
 *
 * "Agrees" means the declared column lands the panel in the stack the preset puts it in, measured by running the
 * REAL `PanelManager.prototype._findStackForColumn` over a fake tree built from that preset: by stack id first
 * (1 left-stack, 2 middle-stack, 3 right-stack), then by index, past the end a NEW stack (never an agreement). So in
 * a [left-stack, right-stack] preset both 2 and 3 land in right-stack.
 *
 * The list is derived, not written down: every `frontend/modules/*\/index.js` whose `export const moduleInfo`
 * declares a componentType (read as text, as quickLaunch/moduleCategoryPins.test.js does; an identifier is
 * resolved in its own file or one named import hop away, and an identifier that cannot be resolved FAILS), against
 * every preset in layout-configs/layout_presets.json. A panel no preset lists is not checked.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PanelManager } from '../core/panelManager.js';

const FRONTEND = fileURLToPath(new URL('../..', import.meta.url));
const MODULES_DIR = join(FRONTEND, 'modules');
const presets = JSON.parse(readFileSync(join(FRONTEND, 'layout-configs/layout_presets.json'), 'utf8'));

/** The string value of the constant `name` in `file`: declared there, or imported by name from a relative file. */
function resolveConstant(file, name, text = readFileSync(file, 'utf8')) {
    const declared = text.match(new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*(['"])(.+?)\\1`));
    if (declared) return declared[2];
    const imported = text.match(new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"](\\.{1,2}/.+?)['"]`));
    if (imported) {
        const target = resolve(dirname(file), imported[1]);
        if (existsSync(target)) {
            const there = readFileSync(target, 'utf8')
                .match(new RegExp(`export\\s+const\\s+${name}\\s*=\\s*(['"])(.+?)\\1`));
            if (there) return there[2];
        }
    }
    throw new Error(`${file}: cannot resolve the componentType constant ${name} (in the file, or one import away)`);
}

/** { dir, componentType, column } from one index.js's text, or null when it declares no panel. */
function readPanelModule(file, text) {
    const start = text.indexOf('export const moduleInfo');
    if (start === -1) return null;
    const end = text.indexOf('\n};', start);
    const block = text.slice(start, end === -1 ? undefined : end);
    const ct = block.match(/^\s*componentType\s*:\s*(?:(['"])(.+?)\1|([A-Za-z_$][\w$]*))/m);
    if (!ct || ct[3] === 'null') return null;
    const componentType = ct[2] ?? resolveConstant(file, ct[3], text);
    const col = block.match(/^\s*column\s*:\s*(\d+)/m);
    return { dir: dirname(file).split(/[\\/]/).pop(), componentType, column: col ? Number(col[1]) : null };
}

function panelModules() {
    const out = [];
    for (const dir of readdirSync(MODULES_DIR, { withFileTypes: true })) {
        const file = join(MODULES_DIR, dir.name, 'index.js');
        if (!dir.isDirectory() || !existsSync(file)) continue;
        const m = readPanelModule(file, readFileSync(file, 'utf8'));
        if (m) out.push(m);
    }
    return out;
}

/** A Golden Layout tree shaped like the preset's root (a row of stacks) for `_findStackForColumn` to walk. */
function fakeRoot(preset) {
    const stacks = preset.root.content.map((s, index) => ({ isStack: true, id: s.id, presetIndex: index, contentItems: [] }));
    const row = {
        isRow: true,
        contentItems: stacks,
        addItem() { this.contentItems.push({ isStack: true, id: undefined, presetIndex: -1, contentItems: [] }); },
    };
    return { contentItems: [row] };
}

/** The preset stack index `column` lands in (-1: a stack the preset does not have). */
function landingIndex(preset, column) {
    const fake = Object.create(PanelManager.prototype);
    fake.goldenLayout = { root: fakeRoot(preset) };
    return fake._findStackForColumn(column)?.presetIndex ?? -1;
}

/** componentType → [{ preset, index, id }] for every preset that lists it. */
function presetPlaces() {
    const places = new Map();
    for (const [name, preset] of Object.entries(presets)) {
        preset.root.content.forEach((stack, index) => {
            for (const item of stack.content ?? []) {
                if (!item.componentType) continue;
                if (!places.has(item.componentType)) places.set(item.componentType, []);
                places.get(item.componentType).push({ preset: name, index, id: stack.id ?? `#${index + 1}` });
            }
        });
    }
    return places;
}

describe('moduleInfo.column matches the layout presets', () => {
    const modules = panelModules();
    const places = presetPlaces();
    const listed = modules.filter((m) => places.has(m.componentType));

    it('the scan finds panel modules the presets list (it is not reading nothing)', () => {
        expect(listed.length).toBeGreaterThan(10);
    });

    it('the resolver fails on a componentType constant it cannot find', () => {
        const text = "export const moduleInfo = {\n  componentType: NOT_DEFINED_ANYWHERE,\n  column: 1,\n};\n";
        expect(() => readPanelModule(join(MODULES_DIR, 'nowhere', 'index.js'), text)).toThrow(/NOT_DEFINED_ANYWHERE/);
    });

    it('the landing simulation follows _findStackForColumn (id first, then index, then a new stack)', () => {
        const twoStacks = { root: { content: [{ id: 'left-stack' }, { id: 'right-stack' }] } };
        expect([1, 2, 3, 4].map((c) => landingIndex(twoStacks, c))).toEqual([0, 1, 1, -1]);
    });

    it('every panel some preset lists declares a column that lands it where at least one such preset puts it', () => {
        const bad = listed
            .filter((m) => !places.get(m.componentType).some((p) => landingIndex(presets[p.preset], m.column) === p.index))
            .map((m) => `${m.dir} (${m.componentType}): declared column ${m.column}; presets: `
                + places.get(m.componentType).map((p) => `${p.preset}:${p.id}`).join(', '));
        expect(bad).toEqual([]);
    });
});
