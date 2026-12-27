/**
 * visitMeter: what one visit to a room did to the mana and to the items, counted as it happens (⚖ the maintainer 2026-12-26,
 * eb0b63e9). loopState owns the one that runs and says when a visit begins; nothing here knows the page.
 *
 * Two numbers per thing are enough, however long the visit: `net`, the sum so far, and `min`, the lowest that sum has been
 * (0 or less). `-min` is what the visit had to begin with.
 *
 * A game may tell several changes as one (a poll, a whole Instant visit): `lowest` then says how far down it went meanwhile,
 * counted from before the first of them. Without it the change is taken as one move.
 */
export class VisitMeter {
  #pool;
  #mana = { net: 0, min: 0 };
  /** @type {Map<string, {net: number, min: number}>} */
  #items = new Map();

  /** @param {number} pool the pool as the visit begins */
  constructor(pool) {
    this.#pool = pool;
  }

  /** The pool holds `pool` now. `uncounted`: that change is no part of this visit. */
  notePool(pool, lowest, uncounted) {
    if (!uncounted) add(this.#mana, pool - this.#pool, lowest);
    this.#pool = pool;
  }

  /** The visit spent or got mana that the pool will only show later, `uncounted`. */
  noteMana(net, lowest) { add(this.#mana, net, lowest); }

  /** @param {string|null} key the namespaced item id (`itemKey` in blockAnnotations.js) */
  noteItem(key, net, lowest) {
    if (!key || !Number.isFinite(net)) return;
    const item = this.#items.get(key) ?? { net: 0, min: 0 };
    add(item, net, lowest);
    this.#items.set(key, item);
  }

  /** The bag of one owner was emptied: what it held before counts for nothing. `key`: any item id of that owner. */
  forgetItems(key) {
    const owner = key?.slice(0, key.indexOf('/') + 1);
    if (!owner) return;
    for (const k of [...this.#items.keys()]) if (k.startsWith(owner)) this.#items.delete(k);
  }

  /** @returns {{mana: {net: number, min: number}, items: Object<string, {net: number, min: number}>}} */
  numbers() {
    const items = {};
    for (const [key, { net, min }] of this.#items) if (net || min) items[key] = { net, min };
    return { mana: { ...this.#mana }, items };
  }
}

function add(sum, change, lowest) {
  if (!Number.isFinite(change)) return;
  sum.min = Math.min(sum.min, sum.net + change, Number.isFinite(lowest) ? sum.net + lowest : 0);
  sum.net += change;
}
