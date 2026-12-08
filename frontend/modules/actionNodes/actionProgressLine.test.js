/**
 * AN-PROGRESS-1 (⚖ Robert 2026-12-07, "Both as time", uuid 89df5ad6; and 2026-12-08, "Same as the queue line", uuid
 * d580121c): the Loops panel's two "Progress: <done> of <total>" texts — the queue row (`LoopUI._createActionItem`) and
 * the current-action label (`LoopRenderer.updateCurrentActionDisplay`) — RENDERED by their real code, with a committed
 * world loaded into the runtime and the ActionNodes entry on the real substrate registry, so each reads the pool
 * through the same hook the app does (`poolOfWorld()` with no warehouse asks every registered substrate).
 *
 *   - a world counted in half hours (fixtures/regions-toy): "Progress: 30 min of 1 h";
 *   - an hour case (Noon Bell): "Progress: 1 h of 2 h" (the queue row read "1 of 2 h"; the label "1 of 2 mana");
 *   - a mana world (example-village): "Progress: 1 of 2 mana", byte for byte what both lines printed before.
 *
 * Reverting either call site alone turns its rows red. (Amounts here are exact through the panel's percent round trip:
 * 1 of 3 comes back as 0.999…, which floors to 0 on either line, before this slice and after.)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadedWorldPool } from './fixtures/unitStrings.js';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { substrateRegistryEntry } from './actionNodesLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { LoopUI } from '../loops/loopUI.js';
import { LoopRenderer } from '../loops/loopRenderer.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const presetOf = (graph) => join(REPO, committedActionPresets().find((r) => r.graph.endsWith(`/${graph}`)).out);

/** The queue row's progress text: the real `_createActionItem` on an action `soFar` of the way through `cost`. */
function queueRowText(soFar, cost) {
    const action = { id: 'a1', type: 'locationCheck', locationName: 'Somewhere', progress: (soFar / cost) * 100, completed: false };
    const ui = Object.create(LoopUI.prototype);
    Object.assign(ui, { _estimateActionCost: () => cost, getActionQueue: () => [action] });
    const div = ui._createActionItem(action, false);
    return div.innerHTML.match(/<span class="action-progress-value">[^]*?, (Progress: [^<]*)<\/span>/)[1];
}

/** The current-action label's progress text: the real `updateCurrentActionDisplay`. */
function labelText(soFar, cost) {
    const container = { innerHTML: '' };
    const r = new LoopRenderer(null, null, { querySelector: (q) => (q === '#current-action-container' ? container : null) }, null, null);
    r.updateCurrentActionDisplay({ progress: (soFar / cost) * 100 }, { currentActionIndex: 0 }, () => [{}], () => cost, () => 'Somewhere', true);
    return container.innerHTML.match(/<span class="mana-cost">([^<]*)<\/span>/)[1];
}

const bothOf = (rulesFile, pairs) => {
    loadedWorldPool(rulesFile); // load it: the registered entry's pool hook now answers for this world
    return pairs.map(([a, c]) => [queueRowText(a, c), labelText(a, c)]);
};

describe('AN-PROGRESS-1: the Loops panel\'s two "Progress:" texts, rendered', () => {
    let savedDocument;
    beforeAll(() => {
        if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);
        savedDocument = globalThis.document;
        globalThis.document = { createElement: () => ({ innerHTML: '', querySelector: () => null }) };
    });
    afterAll(() => { globalThis.document = savedDocument; });

    it('a world counted in half hours: "Progress: 30 min of 1 h", on both lines', () => {
        expect(bothOf(join(HERE, 'fixtures/regions-toy.rules.json'), [[1, 2], [3, 4]])).toEqual([
            ['Progress: 30 min of 1 h', 'Progress: 30 min of 1 h'],
            ['Progress: 1 h 30 min of 2 h', 'Progress: 1 h 30 min of 2 h'],
        ]);
    });

    it('an hour case: "Progress: 1 h of 2 h", on both lines', () => {
        expect(bothOf(presetOf('noon-bell.json'), [[1, 2], [1.5, 3]])).toEqual([
            ['Progress: 1 h of 2 h', 'Progress: 1 h of 2 h'],
            ['Progress: 1 h of 3 h', 'Progress: 1 h of 3 h'],
        ]);
    });

    it('a mana world: both lines byte-unchanged ("Progress: 1 of 2 mana")', () => {
        expect(bothOf(presetOf('example-village.json'), [[1, 2], [2.99, 3.25]])).toEqual([
            ['Progress: 1 of 2 mana', 'Progress: 1 of 2 mana'],
            ['Progress: 2 of 3.3 mana', 'Progress: 2 of 3.3 mana'],
        ]);
    });
});
