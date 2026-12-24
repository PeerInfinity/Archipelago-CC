/**
 * AN-PROGRESS-1 (⚖ the maintainer 2026-12-07, "Both as time", uuid 89df5ad6; and 2026-12-08, "Same as the queue line", uuid
 * d580121c): the Loops panel's two "Progress: <done> of <total>" texts — the queue row (`LoopUI._createActionItem`) and
 * the current-action label (`LoopRenderer.updateCurrentActionDisplay`) — RENDERED by their real code, with a committed
 * world loaded into the runtime and the ActionNodes entry on the real substrate registry, so each reads the pool
 * through the same hook the app does (`poolOfWorld()` with no warehouse asks every registered substrate).
 *
 *   - a world counted in half hours (fixtures/regions-toy): "Progress: 30 min of 1 h";
 *   - an hour case (Noon Bell): "Progress: 1 h of 2 h" (the queue row read "1 of 2 h"; the label "1 of 2 mana");
 *   - a mana world (example-village): "Progress: 1 of 2 mana", byte for byte what both lines printed before.
 *
 * Reverting either call site alone turns its rows red.
 *
 * AN-PROGRESS-2 (⚖ the maintainer 2026-12-08, "Yes, small slice"): the amount done is no longer floored one step short. Both
 * lines rebuild it as (progress / 100) × cost, and the progress these helpers hand them is the app's own percent,
 * (soFar / cost) × 100: for 1 of 3 that is 33.33333333333333, which comes back as 0.9999999999999998 (2 of 3:
 * 66.66666666666666 → 1.9999999999999996), and a bare floor printed "0 h of 1 h 30 min" / "0 of 3 mana". (A literal
 * `((100 / 3) / 100) * 3` happens to give exactly 1; the percent from 1 / 3 does not — each row below asserts its input
 * really lands under the whole step, so no row can pass under the bare floor by accident.)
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
import loopState from '../loops/loopStateSingleton.js';
import { setNameGate } from '../discovery/nameGate.js';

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

    // AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09, "Every Loops world, no switch"; "Every minute"): the amount done floors to
    // the minute in a clocked world (1.5 of 3 h was "1 h of 3 h") and to the tenth in a mana world (2.99 was "2").
    it('an hour case: "Progress: 1 h of 2 h", on both lines', () => {
        expect(bothOf(presetOf('noon-bell.json'), [[1, 2], [1.5, 3]])).toEqual([
            ['Progress: 1 h of 2 h', 'Progress: 1 h of 2 h'],
            ['Progress: 1 h 30 min of 3 h', 'Progress: 1 h 30 min of 3 h'],
        ]);
    });

    it('a mana world: "Progress: 1 of 2 mana" and "2.9 of 3.3 mana", on both lines', () => {
        expect(bothOf(presetOf('example-village.json'), [[1, 2], [2.99, 3.25]])).toEqual([
            ['Progress: 1 of 2 mana', 'Progress: 1 of 2 mana'],
            ['Progress: 2.9 of 3.3 mana', 'Progress: 2.9 of 3.3 mana'],
        ]);
    });
});

describe('AN-PROGRESS-2: a whole step done is not floored one step short (⚖ the maintainer 2026-12-08, "Yes, small slice")', () => {
    let savedDocument;
    beforeAll(() => {
        if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);
        savedDocument = globalThis.document;
        globalThis.document = { createElement: () => ({ innerHTML: '', querySelector: () => null }) };
    });
    afterAll(() => { globalThis.document = savedDocument; });

    /** The amount done each line is handed for `soFar` of `cost`: the percent round trip the helpers above drive. */
    const roundTrip = (soFar, cost) => (((soFar / cost) * 100) / 100) * cost;

    it('the inputs really land under the whole step (else the rows below prove nothing)', () => {
        expect(roundTrip(1, 3)).toBe(0.9999999999999998);
        expect(roundTrip(2, 3)).toBe(1.9999999999999996);
    });

    it('a world counted in half hours: 1 of 3 steps reads "Progress: 30 min of 1 h 30 min", on both lines', () => {
        expect(bothOf(join(HERE, 'fixtures/regions-toy.rules.json'), [[1, 3], [2, 3]])).toEqual([
            ['Progress: 30 min of 1 h 30 min', 'Progress: 30 min of 1 h 30 min'],
            ['Progress: 1 h of 1 h 30 min', 'Progress: 1 h of 1 h 30 min'],
        ]);
    });

    it('an hour case (Noon Bell): 1 of 3 reads "Progress: 1 h of 3 h", on both lines', () => {
        expect(bothOf(presetOf('noon-bell.json'), [[1, 3], [2, 3]])).toEqual([
            ['Progress: 1 h of 3 h', 'Progress: 1 h of 3 h'],
            ['Progress: 2 h of 3 h', 'Progress: 2 h of 3 h'],
        ]);
    });

    it('a mana world: 1 of 3 reads "Progress: 1 of 3 mana", on both lines', () => {
        expect(bothOf(presetOf('example-village.json'), [[1, 3], [2, 3]])).toEqual([
            ['Progress: 1 of 3 mana', 'Progress: 1 of 3 mana'],
            ['Progress: 2 of 3 mana', 'Progress: 2 of 3 mana'],
        ]);
    });

    // AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09, "Every Loops world, no switch"; "Every minute"): the step is now the
    // minute / the tenth (these rows read "0 h", "30 min", "0", "2" before), and it still floors down.
    it('a step genuinely part-done still floors down, to the minute / the tenth', () => {
        expect(bothOf(join(HERE, 'fixtures/regions-toy.rules.json'), [[0.5, 3], [0.999, 3], [1.5, 3]])).toEqual([
            ['Progress: 15 min of 1 h 30 min', 'Progress: 15 min of 1 h 30 min'],
            ['Progress: 29 min of 1 h 30 min', 'Progress: 29 min of 1 h 30 min'],
            ['Progress: 45 min of 1 h 30 min', 'Progress: 45 min of 1 h 30 min'],
        ]);
        expect(bothOf(presetOf('example-village.json'), [[0.5, 3], [0.999, 3], [2.99, 3.25]])).toEqual([
            ['Progress: 0.5 of 3 mana', 'Progress: 0.5 of 3 mana'],
            ['Progress: 0.9 of 3 mana', 'Progress: 0.9 of 3 mana'],
            ['Progress: 2.9 of 3.3 mana', 'Progress: 2.9 of 3.3 mana'],
        ]);
    });
});

describe('AN-REVEAL-1: the queue row of a move to a region the world keeps back', () => {
    it('names it "???", prices the entry itself, and its remove takes the rows that depend on it along', () => {
        const move = (id, sourceRegion, destinationRegion) => ({ id, type: 'regionMove', sourceRegion, destinationRegion, progress: 0, completed: false });
        const queue = [move('a', 'Menu', 'Kept'), move('b', 'Kept', 'Next'), move('c', 'Next', 'End'), move('d', 'Menu', 'Other')];
        const savedDocument = globalThis.document;
        const { removeAction } = loopState;
        let click = null;
        const priced = [];
        globalThis.document = { createElement: () => ({ innerHTML: '', querySelector: () => ({ addEventListener: (_e, fn) => { click = fn; } }) }) };
        loopState.removeAction = (i) => queue.splice(i, 1);
        setNameGate({ isOn: () => true, holdsRegion: (r) => r === 'Kept', holdsLocation: () => false, holdsExit: () => false, itemText: (i) => i });
        try {
            const ui = Object.create(LoopUI.prototype);
            Object.assign(ui, { _estimateActionCost: (a) => { priced.push(a.destinationRegion); return 1; }, getActionQueue: () => queue, _updateRegionsInQueue() {}, renderLoopPanel() {} });
            const div = ui._createActionItem(queue[0], false);
            expect(div.innerHTML).toContain('Move to ???');
            expect(div.innerHTML).not.toContain('Kept');
            expect(priced).toEqual(['Kept']);
            click();
            expect(queue.map((a) => a.id)).toEqual(['d']);
        } finally {
            setNameGate(null);
            loopState.removeAction = removeAction;
            globalThis.document = savedDocument;
        }
    });
});
