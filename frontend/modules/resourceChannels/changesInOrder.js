/**
 * Changes of named amounts, told as one: per name the sum, and how far down it went on the way (0 or less, counted from
 * before the first change). A game's bridge collects here between two looks and tells Loops (`substrate:itemsChanged`),
 * which adds them to the visit's numbers (loops/visitMeter.js).
 */
export class ChangesInOrder {
  #changes = new Map();

  note(name, amount) {
    if (!Number.isFinite(amount) || amount === 0) return;
    const was = this.#changes.get(name) ?? { net: 0, lowest: 0 };
    const net = was.net + amount;
    this.#changes.set(name, { net, lowest: Math.min(was.lowest, net) });
  }

  clear() { this.#changes.clear(); }

  /** What was collected, `{name: {net, lowest}}`, taken out; null when there is nothing. */
  take() {
    if (this.#changes.size === 0) return null;
    const taken = Object.fromEntries(this.#changes);
    this.#changes.clear();
    return taken;
  }
}
