/**
 * KNOWN BY ITS LEVEL (⚖ the maintainer 2026-12-30, c264bd9b, e04453ce): a level that the rules split into several regions is known as one.
 * As soon as one of its parts is discovered, all of them are, and so are the exits between them. What is IN the other parts (locations, exits
 * out of the level) stays hidden until the player gets there or finds it.
 *
 * An answer worked out from the parts discovered, nothing to store. Which regions are one level is the panels' shared fold
 * (`regions/levelFold.js`), which leaves out what a substrate always draws in a box: such parts are places of their own and are
 * discovered one by one. Pure.
 */

const NONE = Object.freeze(new Set());

/** A world without levels of several parts. */
export const NO_LEVELS_KNOWN = Object.freeze({ partsOf: (region) => [region], innerExitsOf: () => NONE, isInner: () => false, isKnown: () => false });

/**
 * @param {{groups: Map<string, string[]>, keyOf: (region: string) => string, partsOf: (key: string) => string[]}} fold
 * @param {Object<string, {exits?: Array<{name: string, connected_region: string}>}>} regions   of the rules, one player's
 * @returns {{partsOf: (region: string) => string[], innerExitsOf: (region: string) => Set<string>, isInner: (region: string, exit: string) => boolean,
 *   isKnown: (region: string, discovered: Set<string>) => boolean}}   `isKnown`: whether any part of its level is among `discovered`
 */
export function knownByLevelOf(fold, regions) {
  if (!fold?.groups?.size) return NO_LEVELS_KNOWN;
  const inner = new Map();
  for (const parts of fold.groups.values()) {
    const own = new Set(parts);
    for (const part of parts) {
      inner.set(part, new Set((regions?.[part]?.exits ?? []).filter((e) => own.has(e.connected_region)).map((e) => e.name)));
    }
  }
  const partsOf = (region) => (inner.has(region) ? fold.partsOf(fold.keyOf(region)) : [region]);
  return {
    partsOf,
    innerExitsOf: (region) => inner.get(region) ?? NONE,
    isInner: (region, exit) => inner.get(region)?.has(exit) === true,
    isKnown: (region, discovered) => partsOf(region).some((part) => discovered.has(part)),
  };
}
