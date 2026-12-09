#!/usr/bin/env node
// rules-l73-spear-witness: which atlas crossings touch one of their end sub-regions ONLY through a door tile?
// A door tile = the entrance_tile of an `out_*` exit (a Teleporter / Stairs box, 16x16, `Teleporter.as:45`); the player's
// 4x5 box around its centre (`Player.as:295,375,432`) overlaps it as soon as the centre enters the tile, and an overlap that
// begins after arrival fires the transition (`Teleporter.as:88-106`). So a crossing reachable from (or into) its end
// component only via that tile cannot be walked in the game. Generic over every level of the playthrough map.
//   node tools/doorcorridor.mjs [> out.txt]
const R = new URL('../../../../../', import.meta.url).pathname;
const P = await import(R + 'scripts/procgen/make-seedling-playthrough-rules.mjs');
const { analyzeRegion } = await import(R + 'frontend/modules/procgenPipeline/regionAtlasAnalyzer.js');
const doc = P.buildPlaythroughAtlas();
const k = ([x, y]) => `${x},${y}`;
let n = 0;
for (const level of P.PLAYTHROUGH_MAP.levels) {
  const region = doc.regions.find((r) => new RegExp(`^level_${level.level}(\\D|$)`).test(r.region_id));
  if (!region) continue;
  const grid = P.playthroughGridFor(level);
  let a; try { a = analyzeRegion(region, grid, P.playthroughAnalyzerOptionsFor(level)); } catch (e) { console.log('ERR', level.level, String(e.message).slice(0, 120)); continue; }
  const doors = new Set((region.exits ?? []).filter((e) => /^out_/.test(e.exit_id) && e.entrance_tile).map((e) => k(e.entrance_tile)));
  // a door tile the player also ARRIVES on (an `in_*` entrance tile) is standable: the arrival overlap latches
  // `playerTouching` (`Teleporter.as:66-72`, run once by `Game.update`'s !checked pass, `Game.as:870-878`), so walking off
  // it does not fire. Only a door tile nobody lands on is a wall-that-teleports.
  const lands = new Set((region.exits ?? []).filter((e) => /^in_/.test(e.exit_id) && e.entrance_tile).map((e) => k(e.entrance_tile)));
  for (const d of [...doors]) if (lands.has(d)) doors.delete(d);
  if (!doors.size) continue;
  const comp = new Map(a.components.map((c) => [c.id, new Set(c.tiles.map(k))]));
  for (const c of a.crossings) {
    const ct = new Set(c.tiles.map(k));
    for (const end of [c.from, c.to]) {
      const E = comp.get(end); if (!E) continue;
      const adj = new Set();
      for (const t of c.tiles) { if (E.has(k(t))) continue; const [x, y] = t; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = `${x + dx},${y + dy}`; if (E.has(q) && !ct.has(q)) adj.add(q); } }
      // a crossing that starts INSIDE the component (its first tile is a component tile) touches it there
      for (const t of c.tiles) if (E.has(k(t))) adj.add(k(t));
      if (adj.size && [...adj].every((q) => doors.has(q))) {
        n++;
        const ex = region.subgraph?.internal_exits?.filter((e) => (e.from === c.from && e.to === c.to) || (e.from === c.to && e.to === c.from)).map((e) => `${e.from}->${e.to}`) ?? [];
        const src = (region.subgraph?.internal_exits ?? []).filter((e) => e.from === end && (e.to === (end === c.from ? c.to : c.from))).map((e) => `${e.from}->${e.to}`);
        const landsIn = (region.exits ?? []).filter((e) => /^in_/.test(e.exit_id) && e.sub_region === end).map((e) => `${e.exit_id}@${k(e.entrance_tile)}`);
        const locsIn = (region.locations ?? []).filter((l) => l.sub_region === end).map((l) => `${l.name}@${k(l.tile)}`);
        const landTiles = (region.exits ?? []).filter((e) => /^in_/.test(e.exit_id) && e.sub_region === end).map((e) => k(e.entrance_tile));
        // BENIGN when no one lands in the component (the source never holds a player) or a landing is ON the crossing
        const verdict = !landTiles.length ? 'BENIGN(no landing)' : landTiles.some((t) => ct.has(t)) ? 'BENIGN(landing on crossing)' : end === c.from ? 'SOURCE-VIA-DOOR' : 'DEST-VIA-DOOR';
        console.log(`${verdict} L${level.level} ${c.from}->${c.to} rows=[${src.join(' ')}]`);
        console.log(`SIDE ${end === c.from ? 'FROM' : 'TO'} L${level.level} ${end} comp=[${[...E].join(' ')}] landings=[${landsIn.join(' ')}] locations=[${locsIn.join(' ')}] source-rows=[${src.join(' ')}]`);
        console.log(`L${level.level} crossing ${c.from}<->${c.to} touches ${end} only at door ${[...adj].join(' ')}  rows: ${ex.join(', ')}  tiles: ${c.tiles.map(k).join(' ')}`);
      }
    }
  }
}
console.log('TOTAL', n);
