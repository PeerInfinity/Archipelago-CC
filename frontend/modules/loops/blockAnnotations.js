/**
 * blockAnnotations — the per-block economy annotations loops attaches to a
 * recording (M4 slice 4).
 *
 * Post-M3b, loops is the sole economy observer, so it is the only place that
 * can say what a region visit COST and what it YIELDED. A Record block runs
 * a tracker for the length of the visit; on a successful exit the tracker is
 * built into an `annotations` object stored alongside the recording in
 * savedQueueStore (the universal envelope — coarse-only substrates get an
 * ACTIONS-LESS entry carrying annotations alone).
 *
 * Two rulings shape this (user, 2026-07-23 — settled):
 *
 *  - Everything is a DELTA FROM BLOCK START, never an absolute. An
 *    annotation describes what one visit did, so it stays meaningful when
 *    the block is replayed from a different starting inventory.
 *  - The tracked resources are CONSUMABLE ITEMS — including cross-substrate
 *    pool items — plus XP, which is tracked but not displayed.
 *
 * Item identity is the D2 namespaced id `${owningSubstrate}/${itemType}`, so
 * a grant into jta and jta's own use of the same item fold into one key.
 *
 * ## Two ways the numbers came about
 *
 * A game with recordings of its own actions (maze, JtA, omsi) is counted in
 * order, as it happens: visitMeter.js, whose `mana` and `items` replace this
 * tracker's in the saved entry. `annotations.mana` marks such an entry.
 *
 * This tracker serves the others (coarse and summary substrates), and the XP
 * of all. It has no order: its minimum takes every spend before any gain,
 * `min = min(0, total consumed)`, which can only OVERSTATE a need. Recordings
 * made before visitMeter keep such numbers until they are played to the end.
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/**
 * The namespaced item id (ruling D2). Owner is the substrate that holds the
 * item in its own inventory — grants name it as `to`, recorded uses name it
 * by the substrate whose recording they came from.
 * @param {string} owner
 * @param {string} itemType
 * @returns {string|null} null when either part is missing
 */
export function itemKey(owner, itemType) {
    if (typeof owner !== 'string' || !owner) return null;
    if (typeof itemType !== 'string' || !itemType) return null;
    return `${owner}/${itemType}`;
}

/**
 * An item id as a player reads it. A substrate may have words for its items, and items that can go below zero
 * (`savedQueue.itemNames`, `savedQueue.canOwe` in its registry entry): nothing of those is needed to begin with.
 * @returns {{owner: string|null, name: string, canOwe: boolean}}
 */
export function itemOfKey(key) {
    const cut = key.indexOf('/');
    const owner = cut > 0 ? key.slice(0, cut) : null;
    const type = key.slice(cut + 1);
    const words = owner && substrateRegistry.get(owner)?.savedQueue;
    return { owner, name: words?.itemNames?.[type] ?? type, canOwe: words?.canOwe?.includes(type) === true };
}

/**
 * Accumulates one Record block's economy activity. Created when the block
 * parks, discarded with the recording on a wrong exit / mana-out / reset,
 * and built into annotations on a successful exit.
 */
export class BlockAnnotationTracker {
    /** @type {Map<string, {net: number, consumed: number}>} */
    #items = new Map();

    /** @type {number} */
    #xp = 0;

    /**
     * Fold one signed item delta into the block. Positive = collected
     * (a cross-substrate grant, a consumable tile pickup); negative =
     * consumed. No-ops on a bad key or a non-finite / zero amount.
     * @param {string|null} key - namespaced item id, see itemKey()
     * @param {number} amount
     */
    noteItemDelta(key, amount) {
        if (!key || typeof amount !== 'number' || !Number.isFinite(amount) || amount === 0) return;
        const entry = this.#items.get(key) ?? { net: 0, consumed: 0 };
        entry.net += amount;
        if (amount < 0) entry.consumed += amount;
        this.#items.set(key, entry);
    }

    /** Fold XP awarded during the block (tracked, not displayed). */
    noteXp(amount) {
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return;
        this.#xp += amount;
    }

    /**
     * Build the stored annotations, or null when the block moved no
     * economy at all (so an empty visit doesn't carry a noise object).
     * @returns {{items: Object<string,{net:number,min:number}>, xp: {net:number}}|null}
     */
    build() {
        const items = {};
        let anyItem = false;
        for (const [key, { net, consumed }] of this.#items) {
            if (net === 0 && consumed === 0) continue;
            items[key] = { net, min: Math.min(0, consumed) };
            anyItem = true;
        }
        if (!anyItem && this.#xp <= 0) return null;
        return { items, xp: { net: this.#xp } };
    }
}

/**
 * The panel's view of an annotations object (M4 slice 5). Kept here, apart
 * from the DOM, so the display RULE is testable on its own.
 *
 * The rule (user, 2026-07-23): show NET deltas whenever nonzero; show a
 * minimum ONLY when it went below zero, rendered "needs ≥X at start" — a
 * minimum is only ever useful as a can-I-run-this-block hint. XP is tracked
 * but never gets a badge; it appears in the detail tooltip alongside the
 * full per-item numbers.
 *
 * @returns {{nets: string[], needs: string[], detail: string, inOrder: boolean}} `inOrder`: counted as it happened, not the
 *   worst order taken
 */
export function formatAnnotations(annotations) {
    const items = annotations?.items ?? {};
    const nets = [];
    const needs = [];
    const detail = [];
    for (const [key, v] of Object.entries(items)) {
        const { name, canOwe } = itemOfKey(key);
        if (v?.net) nets.push(`${v.net > 0 ? '+' : ''}${v.net} ${name}`);
        if (v?.min < 0 && !canOwe) needs.push(`needs ≥${-v.min} ${name} at start`);
        detail.push(`${key}: net ${v?.net >= 0 ? '+' : ''}${v?.net ?? 0}, lowest ${v?.min ?? 0}`);
    }
    if (annotations?.xp?.net > 0) detail.push(`XP earned: ${Math.round(annotations.xp.net)}`);
    return { nets, needs, detail: detail.join('\n'), inOrder: !!annotations?.mana };
}

/**
 * Whether an annotations object says anything worth showing. Used by the
 * UI so an all-zero annotation renders nothing.
 */
export function annotationsAreEmpty(annotations) {
    if (!annotations) return true;
    const items = annotations.items ?? {};
    for (const v of Object.values(items)) {
        if (v?.net || v?.min) return false;
    }
    return !(annotations.xp?.net > 0);
}
