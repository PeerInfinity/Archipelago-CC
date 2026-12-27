/**
 * What the game does to its items, in order. Every change is a `set` on the game's own Map of counts, so that one is wrapped
 * here and the game's code stays as it is. The game makes a new Map when it loads: `follow` it before each look.
 */
import { ChangesInOrder } from '../resourceChannels/changesInOrder.js';

/**
 * @param {object} game
 * @param {function(): Map<number, number>} game.items - the counts of now, by item type
 * @param {function(number): string} game.nameOf
 * @param {function(): void} [game.beforeChange] - called before each change: an item is taken out before it gives its energy
 */
export function watchItems({ items, nameOf, beforeChange = () => {} }) {
  const changes = new ChangesInOrder();
  let watched = null;
  let telling = true;
  const follow = () => {
    const map = items();
    if (!map || map === watched) return;
    watched = map;
    const set = map.set;
    map.set = function (type, count) {
      if (telling && map === watched) {
        beforeChange();
        changes.note(nameOf(type), count - (map.get(type) ?? 0));
      }
      return set.call(this, type, count);
    };
  };
  follow();
  return {
    /** Put into the bag from outside: no change the game made. */
    untold(put) {
      follow();
      telling = false;
      try { return put(); } finally { telling = true; }
    },
    /** `{name: {net, lowest}}` since the last take, or null. */
    take() { follow(); return changes.take(); },
    /** The game began a new run: what it wrote into the bag for that is no change of a visit. */
    forget() { changes.clear(); },
  };
}
