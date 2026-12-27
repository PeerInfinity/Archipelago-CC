/**
 * What the player is expected to have where a block begins, and why a saved queue may not finish there (⚖ the maintainer
 * 2026-12-26, eb0b63e9, 8ce0e1c5). An estimate for the player to read: it never keeps anyone from using a queue.
 *
 * The mana comes from the queue's analysis. The items are counted here: what each game holds when a loop begins, plus what
 * the recordings before the block changed. A game room without measured numbers can bring any item, also another game's, so
 * after one no item is known.
 */
import { itemOfKey } from './blockAnnotations.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/** The loop is over at 0; rounding leftovers of the pool count as 0. */
const NOTHING_LEFT = 1e-9;

/**
 * What a recording did to the mana, `{net, min}` from its start; null when it was not measured. Counted by Loops, or in an
 * older recording what the maze wrote into it.
 */
export function measuredMana(queue) {
  if (queue?.annotations?.mana) return queue.annotations.mana;
  const { manaAtEntry: from, manaAtExit: to, manaMin } = queue ?? {};
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return { net: to - from, min: (manaMin ?? Math.min(from, to)) - from };
}

/**
 * The items where a block of `game` begins, as a recording there finds them.
 * @param {Array<{game: string|null, played: object|null}>} blocks - those before it that the queue enters, in order;
 *   `played`: the saved queue a Playback block plays
 * @param {string|null} game
 * @param {Map<string, Object<string, number>>} bags - by game, what it holds when a loop begins, by item key
 * @returns {function(string): number|null} by item key; null: not known
 */
export function itemsAt(blocks, game, bags) {
  const held = new Map([...bags].map(([owner, items]) => [owner, { ...items }]));
  const enter = (id) => { if (substrateRegistry.get(id)?.savedQueue?.startsEmpty) held.set(id, {}); };
  for (const { game: id, played } of blocks) {
    if (!id) continue;
    if (!played?.annotations?.mana) { held.clear(); continue; }
    enter(id);
    for (const [key, { net = 0 }] of Object.entries(played.annotations.items ?? {})) {
      const bag = held.get(itemOfKey(key).owner);
      if (bag) bag[key] = (bag[key] ?? 0) + net;
    }
  }
  if (game) enter(game);
  return (key) => { const bag = held.get(itemOfKey(key).owner); return bag ? bag[key] ?? 0 : null; };
}

/**
 * Why a saved queue may not finish: only what is known not to be enough, the mana first.
 * @param {object} queue
 * @param {{mana: number, less?: boolean, itemCount: function(string): number|null, manaEnds?: boolean}} expected - `less`:
 *   `mana` is a limit, the real amount is below it; `manaEnds` false: the loop goes on without mana
 * @returns {Array<{key: string|null, needs: number, expected: number, less: boolean}>} `key` null: the mana
 */
export function shortOf(queue, { mana, less = false, itemCount, manaEnds = true }) {
  const short = [];
  const pool = measuredMana(queue);
  if (manaEnds && pool?.min < 0 && mana + pool.min <= NOTHING_LEFT) {
    short.push({ key: null, needs: -pool.min, expected: Math.max(0, mana), less });
  }
  if (!queue.annotations?.mana) return short; // items counted without their order: they can say too much
  for (const [key, { min = 0 }] of Object.entries(queue.annotations.items ?? {})) {
    const has = itemOfKey(key).canOwe ? null : itemCount(key);
    if (has !== null && has + min < 0) short.push({ key, needs: -min, expected: Math.max(0, has), less: false });
  }
  return short;
}
