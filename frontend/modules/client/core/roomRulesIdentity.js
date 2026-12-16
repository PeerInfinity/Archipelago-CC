/**
 * Is a rules document the same WORLD as the one a room sends (slot_data.worldgen_rules)?
 *
 * ⚖ the maintainer, 2026-12-08 (sdc-room-rules-first): "the room data should take precedence over the preset, if
 * the room has the rules." A document matched to the room by its exact seed (a committed preset, or rules
 * already loaded) is kept when it is the room's world, so its extras (the sphere log file, every slot's
 * placements) stay; when it is another world, the room's document is used instead.
 *
 * The identity is the world's GRAPH, not its rule text: measured over every committed .archipelago (29 slots),
 * a room's document and the preset of the SAME generation differ in form everywhere (item groups,
 * start_regions, helpers, Or(Has) vs HasAny…), and even in which item names a rule mentions. So the identity is:
 * the slot's game; item name → id; per region, its locations (name, id) and exits (name, target); and the
 * region atlas id when either side carries one. A re-record that changes only rule bodies is not seen.
 */

const sortPairs = (pairs) => pairs.map((p) => JSON.stringify(p)).sort();

/**
 * The identity of player `player`'s world in `doc`, or null when the document has no such world.
 * @returns {{game: string|null, items: string[], regions: Map<string, {locations: string[], exits: string[]}>, atlasId: string|null}|null}
 */
export function worldIdentity(doc, player) {
  const p = String(player);
  const regions = doc?.regions?.[p];
  if (!doc || !regions || typeof regions !== 'object') return null;
  const items = Object.entries(doc.items?.[p] || {}).map(([name, item]) => [name, item?.id ?? null]);
  const regionMap = new Map();
  const regionList = Array.isArray(regions) ? regions.map((r) => [r?.name, r]) : Object.entries(regions);
  for (const [name, region] of regionList) {
    regionMap.set(String(name), {
      locations: sortPairs((region?.locations || []).map((l) => [l?.name ?? null, l?.id ?? null])),
      exits: sortPairs((region?.exits || []).map((e) => [e?.name ?? null, e?.connected_region ?? null])),
    });
  }
  const atlas = doc.region_atlas?.[p];
  return {
    game: doc.world?.[p]?.game ?? null,
    items: sortPairs(items),
    regions: regionMap,
    atlasId: atlas && typeof atlas === 'object' ? (atlas.atlas_id ?? null) : null,
  };
}

const firstDifference = (a, b) => {
  const setB = new Set(b);
  const onlyA = a.find((x) => !setB.has(x));
  if (onlyA !== undefined) return JSON.parse(onlyA);
  const setA = new Set(a);
  const onlyB = b.find((x) => !setA.has(x));
  return onlyB !== undefined ? JSON.parse(onlyB) : null;
};

/**
 * What tells world `a` from world `b` (identities from worldIdentity), as a short phrase, or null when they
 * are the same world. A missing identity on either side is a difference.
 */
export function worldIdentityDifference(a, b) {
  if (!a || !b) return 'one of them has no world for the slot';
  if (a.game !== b.game) return `the game is ${a.game}, not ${b.game}`;
  if ((a.atlasId || b.atlasId) && a.atlasId !== b.atlasId) {
    return `the region atlas is ${a.atlasId ?? 'missing'}, not ${b.atlasId ?? 'missing'}`;
  }
  const missing = [...a.regions.keys()].filter((r) => !b.regions.has(r));
  const extra = [...b.regions.keys()].filter((r) => !a.regions.has(r));
  if (missing.length + extra.length > 0) {
    const name = missing[0] ?? extra[0];
    return `${missing.length + extra.length} region(s) differ, e.g. ${name}`;
  }
  for (const [name, ra] of a.regions) {
    const rb = b.regions.get(name);
    const exit = firstDifference(ra.exits, rb.exits);
    if (exit) return `the exits of ${name} differ, e.g. ${exit[0]} → ${exit[1]}`;
    const location = firstDifference(ra.locations, rb.locations);
    if (location) return `the locations of ${name} differ, e.g. ${location[0]} (id ${location[1]})`;
  }
  const item = firstDifference(a.items, b.items);
  if (item) return `the items differ, e.g. ${item[0]} (id ${item[1]})`;
  return null;
}
