/**
 * AN-UNITS-1: every player-visible text of a committed world that prints an amount of the pool, gathered in one
 * place so a pin can hold them byte-identical across a change of the amount printer.
 *
 * `collectUnitStrings(rulesPath)` loads the preset into the app's runtime (the singleton the registry hooks read) and
 * returns `{key: text}` for: the node cards (price, click) and the exit nodes' (AN-EXITS-1: label and cost), `whyNot` at a few pool levels, the wait labels a
 * click queues (`waitParamsOf`), the click plans (`planPerform`), the live bot's plan (its path labels and reasoning
 * lines), the runtime's amounts and clock line, and the two texts outside the substrate that read the pool hook — the
 * Resources panel's "+N" (`describeGives`) and the queue row's "of N" (loopUI's `poolAmount(cost)` call, mirrored).
 *
 * Only relative imports and plain Node: the same file, copied into an export of an older tree, gathers that tree's
 * texts (how `units-before.strings.json` was recorded at the slice's base, 03813d65f1 — see `actionUnits.test.js`).
 */

import { readFileSync } from 'node:fs';

import { getActionNodesRuntime } from '../actionNodesRuntime.js';
import { nodeStates } from '../nodeStates.js';
import { nodeCardModel } from '../nodeCard.js';
import { planPerform } from '../nodePerformPlan.js';
import { waitParamsOf } from '../nodeClickAction.js';
import { planLiveLoop } from '../actionLoopBot.js';
import { whyNot } from '../actionModel.js';
import { substrateRegistryEntry } from '../actionNodesLibrary.js';
import { poolOfWorld, poolAmount } from '../../resourceChannels/poolName.js';
import { describeGives } from '../../resourceChannels/resourcesPanel.js';
import { ResourceLedger } from '../../resourceChannels/resourceLedger.js';
import { GameState } from '../../gameState/state.js';

const P = '1';

/**
 * @param {string} rulesFile - an absolute path to a committed preset's `_rules.json`
 * @returns {Record<string, string>}
 */
export function collectUnitStrings(rulesFile) {
    const rules = JSON.parse(readFileSync(rulesFile, 'utf8'));
    const bus = { publish() {}, subscribe: () => () => {} };
    const gs = new GameState(bus);
    const ledger = new ResourceLedger();
    const rt = getActionNodesRuntime();
    rt.setEnv({
        publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
        chargeMana: ({ amount }) => { gs.deductMana(amount); return { charged: true, depleted: gs.getCurrentMana() <= 0 }; },
        gainMana: ({ amount }) => gs.gainMana(amount), xpAdjustedCost: (base) => base, fireReset: () => {}, collectEvent: () => {},
    });
    if (!rt.loadWorld(rules, P)) throw new Error(`collectUnitStrings: ${rulesFile} did not load`);
    // Every item held (bar the goal's), so the cards reach their prices, waits and windows instead of a missing paper.
    const inventory = Object.fromEntries(Object.keys(rules.items?.[P] ?? {}).filter((n) => n !== 'Victory').map((n) => [n, 1]));
    rt.onSnapshot({ inventory, checkedLocations: [] });

    const out = {};
    const put = (key, v) => { if (typeof v === 'string') out[key] = v; };
    const model = rt.model;
    const payloads = Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload]));
    const day = Number(rules.action_nodes[P].loop?.mana ?? model.loop?.mana ?? 8);
    const live = rt.liveState();
    const startNode = model.nodes.find((n) => n.kind === 'start')?.id ?? null;

    // The runtime's amounts, its clock line, the two texts beyond the substrate (through the registry's pool hook).
    const registry = new Map([[substrateRegistryEntry.id ?? 'actionNodes', substrateRegistryEntry]]);
    const pool = poolOfWorld([...registry.keys()], registry);
    for (let n = 0; n <= day; n++) {
        put(`amount.${n}`, rt.formatAmount(n));
        put(`clockLine.${n}`, rt.clockLine(n)?.leftText);
        put(`gives.${n}`, describeGives({ mana: n }, { stats: {}, resources: {} }, pool));
        put(`queue.${n}`, `of ${poolAmount(parseFloat(n.toFixed(1)), pool)}`);
    }

    // Cards, refusals, wait labels and click plans, at the start of a loop with a few pool levels left.
    for (const mana of [day, 3, 1]) {
        const at = { ...live, mana };
        const states = nodeStates(model, at);
        for (const id of model.ids ?? model.nodes.map((n) => n.id)) {
            const st = states[id];
            if (!st || !payloads[id]) continue;
            const card = nodeCardModel({ payload: payloads[id], state: st, visibility: 'full', checked: false, model });
            put(`card.${mana}.${id}.mana`, card.mana);
            put(`card.${mana}.${id}.click`, card.click);
            put(`card.${mana}.${id}.time`, card.time ? JSON.stringify(card.time) : undefined);
            put(`whyNot.${mana}.${id}`, whyNot(model, at, model.nodeIx.get(id))?.text);
            const plan = planPerform(model, { live: at, queue: [], at: startNode, unit: rt.poolUnit() }, id);
            put(`perform.${mana}.${id}`, plan.text);
        }
        // AN-EXITS-1: each exit node's card (its label, its cost) and its click.
        for (const x of model.exits ?? []) {
            const st = states[x.id];
            if (!st || !payloads[x.id]) continue;
            const card = nodeCardModel({ payload: payloads[x.id], state: st, visibility: 'full', checked: false, model });
            put(`exit.${mana}.${x.id}.title`, card.title);
            put(`exit.${mana}.${x.id}.mana`, card.mana);
            put(`exit.${mana}.${x.id}.unmet`, card.unmet?.text);
            put(`perform.${mana}.${x.id}`, planPerform(model, { live: at, queue: [], at: startNode, unit: rt.poolUnit() }, x.id).text);
        }
    }
    for (const id of model.nodes.map((n) => n.id)) for (const u of [1, 2, 3]) put(`wait.${id}.${u}`, waitParamsOf(rt, id, u).label);

    // The live bot: its queued labels and its reasoning.
    const loop = planLiveLoop({ model, inventory, startRegion: 'Menu', known: rt.knownIds(), unit: rt.poolUnit() });
    (loop.path ?? []).forEach((e, k) => put(`bot.path.${k}`, e.params?.label));
    (loop.lines ?? []).forEach((l, k) => put(`bot.line.${k}`, l));
    put('bot.reason', loop.reason);
    return out;
}

/**
 * AN-PROGRESS-1: the pool a committed world hands the Loops panel, read through the registry's pool hook right after
 * `collectUnitStrings` loaded it into the runtime singleton (the hook's `amount` reads the runtime at call time, so
 * print with it before loading another world).
 * @param {string} rulesFile
 */
export function loadedWorldPool(rulesFile) {
    collectUnitStrings(rulesFile);
    const registry = new Map([[substrateRegistryEntry.id ?? 'actionNodes', substrateRegistryEntry]]);
    return poolOfWorld([...registry.keys()], registry);
}
