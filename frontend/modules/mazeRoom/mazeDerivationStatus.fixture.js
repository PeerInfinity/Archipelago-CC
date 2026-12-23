/**
 * mazeRoom/mazeDerivationStatus.fixture — **THE DERIVABILITY CENSUS HARNESS AND ITS HAND-MADE ROOMS**, copied (not
 * imported) from the tile derivability census (tile-primitives design, 2026-12-05) for `mazeDerivationStatus.test.js`,
 * with its import paths fixed for this folder. Plus the rooms content sets C0 added (`C0_ROOMS`) and the pin map
 * (`PINS`: which status row each room pins).
 *
 * The harness, unchanged in substance: `derive` runs the rule extractor (`extractPathsAndObstacles` →
 * `compileRegion`); `truthCells` is an exhaustive BFS over the engine's own `step` (every input, WAIT included, AP
 * mode: pickups grant nothing, exits are dead ends); `census` compares the two per target per inventory and names a
 * verdict — DERIVES, STRICTER, LOOSER, LOOSER+STRICTER, or REFUSES (the extractor refused by name).
 */
/* eslint-disable */
import {
  createState, step, getExitAt, mazeVisitedKey, worldInputs, INPUT_WAIT, extractPathsAndObstacles, actionItems, latchCells,
  sidedOpeners, ropeLatch, standsInArmedLane,
} from './mazeRoomEngine.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';

export function derive(world) {
  try {
    const ex = extractPathsAndObstacles(world, { regionId: 'r' });
    const c = compileRegion(ex, { obstacleLib: world.obstacleLib });
    const priced = !!(world.blocks?.size || world.buttons?.size || Object.keys(world.actionLib ?? {}).length);
    return { ok: true, priced, compiled: c, capped: ex.route_sets_capped ?? null };
  } catch (e) { return { ok: false, refused: e.message }; }
}

/** Engine truth: BFS over the real step, every input incl. WAIT, AP mode (pickups grant nothing); a move onto any exit leaves the room, the start's own too. */
export function truthCells(world, inventory, cap = 400000) {
  const w = { ...world, items: new Map() };
  const s0 = createState(w);
  s0.inventory = inventory;
  const inputs = [...new Set([...worldInputs(w), INPUT_WAIT])];
  const seen = new Set([mazeVisitedKey(s0)]);
  const cells = new Set([`${s0.player_pos.x},${s0.player_pos.y}`]);
  const q = [s0];
  for (let h = 0; h < q.length; h++) {
    const s = q[h];
    for (const inp of inputs) {
      const n = step(w, s, inp);
      if (!n) continue;
      const moved = n.player_pos.x !== s.player_pos.x || n.player_pos.y !== s.player_pos.y;
      if (moved && getExitAt(w, n.player_pos.x, n.player_pos.y) !== null) { cells.add(`${n.player_pos.x},${n.player_pos.y}`); continue; }
      const k = mazeVisitedKey(n);
      if (seen.has(k)) continue;
      seen.add(k); cells.add(`${n.player_pos.x},${n.player_pos.y}`); q.push(n);
    }
    if (seen.size > cap) return { capped: true, cells };
  }
  return { capped: false, cells, states: seen.size, armedStart: standsInArmedLane(w, s0) };
}

function ruleItems(rule, out) {
  if (!rule || typeof rule !== 'object') return out;
  if (rule.rule === 'Has') { const n = rule.args?.item_name; const c = rule.args?.count ?? 1; out.set(n, Math.max(out.get(n) ?? 0, c)); }
  if (rule.type === 'item_check' && typeof rule.item === 'string') out.set(rule.item, Math.max(out.get(rule.item) ?? 0, 1));
  for (const ch of rule.children ?? []) ruleItems(ch, out);
  for (const v of Object.values(rule.args ?? {})) if (v && typeof v === 'object') ruleItems(v, out);
  return out;
}
function libItems(entry, out) {
  if (!entry) return;
  if ((entry.clear_set_type ?? 'combo_list') === 'rule') ruleItems(entry.clear_rule, out);
  else for (const combo of entry.clear_set ?? []) for (const i of combo) out.set(i, Math.max(out.get(i) ?? 0, 1));
  if (entry.opened_by) out.set(entry.opened_by, Math.max(out.get(entry.opened_by) ?? 0, 1));
  if (entry.event) out.set(entry.event, Math.max(out.get(entry.event) ?? 0, 1));
}

/** The item axis: everything any gate of the world, or the derived rules, names; held tokens removed. Map item→max count. */
export function axisOf(world, compiled) {
  const out = new Map();
  const lib = world.obstacleLib ?? {};
  for (const id of new Set(world.obstacles.values())) libItems(lib[id], out);
  for (const g of world.entryGates?.values() ?? []) if (g) libItems(lib[g], out);
  for (const p of world.pulls ?? []) libItems(lib[p.gate], out);
  for (const a of Object.values(world.actionLib ?? {})) for (const i of actionItems(a)) out.set(i, Math.max(out.get(i) ?? 0, 1));
  for (const { entry } of latchCells(world)) if (entry.latch.event) out.set(entry.latch.event, 1);
  for (const o of sidedOpeners(world)) out.set(o.event, 1);
  const given = new Set([
    ...[...new Set(world.obstacles.values())].flatMap((id) => [lib[id]?.event, ...(lib[id]?.events ?? []).filter((v) => !v.local).map((v) => v.name)]),
    ...latchCells(world).map(({ entry }) => entry.latch.event), ...Object.values(world.actionLib ?? {}).flatMap(actionItems),
  ].filter(Boolean));
  for (const n of given) if (!out.has(n)) out.set(n, 1);
  for (const t of [...(compiled?.exits ?? []), ...(compiled?.locations ?? [])]) ruleItems(t.rule, out);
  const held = new Set(Object.values(world.buttonLib ?? {}).map((b) => b.holds).filter(Boolean));
  for (const e of Object.values(lib)) if (e?.activates) held.add(e.activates);
  // ⛓ tile-carried-arms: a trap's or a pulser's signal is NOT taken off as such: named as an item, a key or an event, the
  //   player can carry it in. A signal the room makes is, unless an event or a strike item has the same name.
  for (const h of held) if (!given.has(h)) out.delete(h);
  return out;
}

/** Inventories to test: exhaustive when the axis is small, else a bounded design (all ≤2 and all ≥n-2). Counted items take every count. */
export function inventories(axis, maxExhaustive = 10) {
  const flat = [...axis.keys()].sort();
  const n = flat.length;
  let masks = [];
  if (n <= maxExhaustive) for (let m = 0; m < (1 << n); m++) masks.push(m);
  else {
    const full = (1 << n) - 1; const s = new Set([0, full]);
    for (let i = 0; i < n; i++) { s.add(1 << i); s.add(full ^ (1 << i)); for (let j = i + 1; j < n; j++) { s.add((1 << i) | (1 << j)); s.add(full ^ ((1 << i) | (1 << j))); } }
    masks = [...s];
  }
  const out = [];
  for (const m of masks) {
    let invs = [new Map()];
    flat.forEach((it, i) => {
      if (!(m & (1 << i))) return;
      const max = axis.get(it);
      const nx = [];
      for (const inv of invs) for (let c = 1; c <= max; c++) { const x = new Map(inv); x.set(it, c); nx.push(x); }
      invs = nx;
    });
    out.push(...invs);
  }
  return { list: out, exhaustive: n <= maxExhaustive, n };
}

const fmt = (inv) => `{${[...inv].map(([k, c]) => (c > 1 ? `${c}×${k}` : k)).join(', ')}}`;

/** Compare a world's derived rules with engine truth. */
export function census(world, { maxExhaustive = 10, cap = 400000 } = {}) {
  const d = derive(world);
  const axis = axisOf(world, d.ok ? d.compiled : null);
  const { list, exhaustive, n } = inventories(axis, maxExhaustive);
  const counted = [...axis].some(([, c]) => c > 1);
  const targets = d.ok ? [
    ...d.compiled.exits.map((e) => { const x = world.exits.get(e.id); return { id: `exit:${e.id}`, key: `${x.x},${x.y}`, rule: e.rule }; }),
    ...d.compiled.locations.map((l) => ({ id: `loc:${l.id}`, key: `${l.position.x},${l.position.y}`, rule: l.rule })),
  ] : [
    ...[...world.exits.values()].map((x) => ({ id: `exit:${x.exit_id}`, key: `${x.x},${x.y}`, rule: null })),
    ...[...world.items.keys()].map((k) => ({ id: `loc:${world.items.get(k)}`, key: k, rule: null })),
  ];
  const looser = []; const stricter = []; let truthCapped = 0; let armedStart = false; let maxStates = 0;
  const reachTable = [];
  for (const inv of list) {
    // a Set inventory when nothing is counted (the engine and the evaluator read either)
    const engineInv = counted ? inv : new Set(inv.keys());
    const t = truthCells(world, engineInv, cap);
    if (t.capped) { truthCapped++; continue; }
    armedStart ||= t.armedStart; maxStates = Math.max(maxStates, t.states);
    const row = [];
    for (const tg of targets) {
      const eng = t.cells.has(tg.key);
      row.push(eng);
      if (!d.ok) continue;
      const ruled = evaluateRuleAgainstInventory(tg.rule, engineInv);
      if (ruled && !eng) looser.push(`${tg.id}@${tg.key} under ${fmt(inv)}`);
      if (!ruled && eng) stricter.push(`${tg.id}@${tg.key} under ${fmt(inv)}`);
    }
    reachTable.push({ inv: fmt(inv), row });
  }
  return {
    derive: d.ok ? { ok: true, priced: d.priced, capped: d.capped, rules: Object.fromEntries(targets.map((t) => [t.id, JSON.stringify(t.rule)])) } : { ok: false, refused: d.refused },
    axis: Object.fromEntries(axis), axisSize: n, exhaustive, inventories: list.length, targets: targets.length, truthCapped, armedStart, maxStates,
    looser, stricter,
    verdict: !d.ok ? 'REFUSES' : looser.length && stricter.length ? 'LOOSER+STRICTER' : looser.length ? 'LOOSER' : stricter.length ? 'STRICTER' : 'DERIVES',
  };
}

/* ───────────── the census rooms ───────────── */
// Legend: '#' wall · '.' floor · 'P' entrance · 'X' exit · 'L' location item · 'B' block · others via `legend`.
const has = (item_name, count) => ({ rule: 'Has', args: count ? { item_name, count } : { item_name } });
const or = (...c) => ({ rule: 'Or', children: c });
const and = (...c) => ({ rule: 'And', children: c });
export function room(rows, legend = {}, extra = {}) {
  const height = rows.length, width = rows[0].length;
  const sc = { width, height, tiles: [], entrance: null, exits: [], obstacles: [], items: [], blocks: [], buttons: [], ...extra };
  let nx = 0, nl = 0;
  rows.forEach((r, y) => [...r].forEach((c, x) => {
    sc.tiles.push(c === '#' || legend[c]?.wall ? 1 : 0);
    if (c === 'P') sc.entrance = { x, y };
    if (c === 'X') sc.exits.push({ exit_id: `exit_${nx++}`, x, y });
    if (c === 'L') sc.items.push({ x, y, id: `loc_${nl++}` });
    if (c === 'B') sc.blocks.push({ x, y });
    const l = legend[c];
    if (l?.obstacle) sc.obstacles.push({ x, y, id: l.obstacle });
    if (l?.button) sc.buttons.push({ x, y, id: l.button });
    if (l?.block) sc.blocks.push({ x, y, ...(l.block === true ? {} : { kind: l.block }) });
    if (l?.item) sc.items.push({ x, y, id: l.item });
    if (l?.exit) sc.exits.push({ exit_id: l.exit, x, y });
  }));
  for (const k of ['blocks', 'buttons']) if (!sc[k].length) delete sc[k];
  return sc;
}
const SWORD = 'Progressive Sword', SWIM = 'Progressive Swim', SUIT = 'Dark Suit', SHIELD = 'Progressive Shield';
const SWORD_LIB = { sword: { item: SWORD, primitive: 'strike', condition: 'strikes' } };
const BTN = { button_A: { kind: 'button', holds: 'sw_A' } };
const DOOR_A = { door_A: { kind: 'door', clear_set: [['sw_A']] } };
const ruleObs = (id, rule) => ({ [id]: { id, kind: 'gate', clear_set_type: 'rule', clear_rule: rule } });
// a button nobody can reach (walled-in), to force the ENGINE-PRICED branch on a room that otherwise is path-mode
const FORCE_PRICED = (sc) => {
  sc.buttons = [...(sc.buttons ?? []), { x: sc.width - 1, y: sc.height - 1, id: 'button_Z' }];
  sc.buttonLib = { ...(sc.buttonLib ?? {}), button_Z: { kind: 'button', holds: 'sw_Z' } };
  return sc;
};
const W = (sc) => sc; // identity

export const ROOMS = [
  // --- key doors / combo obstacles
  { name: 'door', prim: 'obstacle (combo clear_set: door_red)', sc: room(['P.R.L.X', '#######'], { R: { obstacle: 'door_red' } }) },
  { name: 'door x2 (two routes)', prim: 'obstacle (combo clear_set: door_red)', sc: room(['P.R.X', '.###.', '..G.L'], { R: { obstacle: 'door_red' }, G: { obstacle: 'door_green' } }) },
  // --- rule obstacles (Rule K style)
  { name: 'rule obstacle', prim: 'rule obstacle (clear_rule)', sc: room(['P.K.L.X', '#######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleObs('gate_k', or(has(SWORD), and(has(SWIM), has(SUIT)))) }) },
  { name: 'rule obstacle next to door', prim: 'rule obstacle (clear_rule)', sc: room(['P.KR.L', '.##.##', '..R..X'], { K: { obstacle: 'gate_k' }, R: { obstacle: 'door_red' } }, { obstacleLib: ruleObs('gate_k', has(SWORD)) }) },
  { name: 'counted rule (path mode)', prim: 'counted rule (2× item)', sc: room(['P.K.L.X', '#######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleObs('gate_k', has(SHIELD, 2)) }) },
  { name: 'counted rule (priced: + a button)', prim: 'counted rule (2× item)', sc: FORCE_PRICED(room(['P.K.L.X#', '#######.'], { K: { obstacle: 'gate_k' } }, { obstacleLib: ruleObs('gate_k', has(SHIELD, 2)) })) },
  // --- entry gates
  { name: 'entry gate (climb E needs Feather)', prim: 'entry gate (gated)', sc: room(['P.c.L.X', '#######'], {}, { obstacleLib: ruleObs('climb', has('Feather')), entry_gates: [{ x: 2, y: 0, dir: 'E', gate: 'climb' }] }) },
  { name: 'entry gate null (one-way) + door loop', prim: 'entry gate (null: one-way)', sc: room(['P.a.LX', '.###.#', '..R..#'], { R: { obstacle: 'door_red' } }, { entry_gates: [{ x: 2, y: 0, dir: 'E', gate: null }] }) },
  { name: 'entry gate (priced: + a button)', prim: 'entry gate (gated)', sc: FORCE_PRICED(room(['P.c.L.X#', '#######.'], {}, { obstacleLib: ruleObs('climb', has('Feather')), entry_gates: [{ x: 2, y: 0, dir: 'E', gate: 'climb' }] })) },
  // --- blocks + buttons
  { name: 'block onto button opens door', prim: 'block (walk push) + button (hold)', sc: room(['#######', '#P..AX#', '#.B.###', '#.b.###', '#...###'], { A: { obstacle: 'door_A' }, b: { button: 'button_A' } }, { buttonLib: BTN, obstacleLib: DOOR_A }) },
  { name: 'button held by standing only', prim: 'button (hold)', sc: room(['#####', '#Pb.#', '#A###', '#X###'], { A: { obstacle: 'door_A' }, b: { button: 'button_A' } }, { buttonLib: BTN, obstacleLib: DOOR_A }) },
  { name: 'block walls the corridor', prim: 'block (walk push)', sc: room(['#####', '#PB.X', '#####'], {}) },
  { name: 'two blocks in a row', prim: 'block (walk push)', sc: room(['#######', '#PBB..X', '#######'], {}) },
  { name: 'block + door_red next to it', prim: 'block (walk push)', sc: room(['#######', '#PB.R.X', '#.###.#', '#.....#', '#######'], { R: { obstacle: 'door_red' } }) },
  // --- block sinks
  { name: 'block sinks into water', prim: 'block sink', sc: room(['#######', '#P.Bw.X', '#######'], { w: { obstacle: 'water' } }, { obstacleLib: { water: { id: 'water', kind: 'water', clear_set: [[SWIM]] } }, block_sinks: [{ x: 4, y: 1 }] }) },
  { name: 'block sinks into a pit', prim: 'block sink', sc: room(['#######', '#P.Bp.#', '###.###', '###X###'], { p: { wall: true } }, { block_sinks: [{ x: 4, y: 1 }] }) },
  // --- item actions
  { name: 'rock struck by sword', prim: 'item action: strike (struck_by)', sc: room(['P.r.L.X', '#######'], { r: { obstacle: 'rock' } }, { action_lib: SWORD_LIB, obstacleLib: { rock: { kind: 'rock', clear_set: [], struck_by: ['sword'] } } }) },
  { name: 'rock: strike OR swim', prim: 'item action: strike (struck_by)', sc: room(['P.r.L.X', '#######'], { r: { obstacle: 'rock' } }, { action_lib: SWORD_LIB, obstacleLib: { rock: { kind: 'rock', clear_set: [[SWIM]], struck_by: ['sword'] } } }) },
  { name: 'two rocks + key door', prim: 'item action: strike (struck_by)', sc: room(['P.rr.R.L.X', '##########'], { r: { obstacle: 'rock' }, R: { obstacle: 'door_red' } }, { action_lib: SWORD_LIB, obstacleLib: { rock: { kind: 'rock', clear_set: [], struck_by: ['sword'] } } }) },
  { name: 'pole struck from a stance lights a door', prim: 'struck_from (pole) + activates', sc: room(['#####', '#P.o#', '#.###', '#D.X#', '#####'], { o: { obstacle: 'pole' }, D: { obstacle: 'lit_door' } }, { action_lib: SWORD_LIB, obstacleLib: { pole: { id: 'pole', kind: 'pole', clear_set: [], struck_by: ['sword'], at: '3,1', struck_from: { sword: ['2,1,E'] }, activates: 'lit', event: 'pole_lit' }, lit_door: { kind: 'door', clear_set: [['lit']] } } }) },
  // --- block kinds
  { name: 'spear block (struck kind)', prim: 'block kind (block_lib: struck)', sc: room(['#######', '#...###', '#P#S.X#', '###.###', '#######'], { S: { block: 'spear' } }, { action_lib: { spear: { item: 'Spear', primitive: 'strike', condition: 'strikes' } }, block_lib: { spear: { walk: false, struck_by: ['spear'] } } }) },
  // --- ropes + arrow traps
  { name: 'rope silences an arrow lane', prim: 'rope (activates/event) + arrow trap (unless_active)', sc: room(['#######', '#P...X#', '#.#####', '#r#####', '#######'], { r: { obstacle: 'rope' } }, { action_lib: SWORD_LIB, obstacleLib: { rope: { id: 'rope', kind: 'rope', clear_set: [], struck_by: ['sword'], activates: 'sw_T', event: 'rope_cut' } }, trapLib: { t: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }, { x: 4, y: 1 }] }] }) },
  { name: 'arrow trap, no source (always armed) — path mode', prim: 'arrow trap (unless_active)', sc: room(['#######', '#P.L.X#', '#######'], {}, { trapLib: { t: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }, { x: 4, y: 1 }] }] }) },
  { name: 'arrow trap silenced by a held button', prim: 'arrow trap (unless_active)', sc: room(['#######', '#P..LX#', '#B.####', '#b#####', '#######'], { b: { button: 'button_T' } }, { buttonLib: { button_T: { kind: 'button', holds: 'sw_T' } }, trapLib: { t: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }] }] }) },
  { name: 'arrow trap while_active armed by a button', prim: 'arrow trap (while_active)', sc: room(['#######', '#Pb.LX#', '#######'], { b: { button: 'button_T' } }, { buttonLib: { button_T: { kind: 'button', holds: 'sw_T' } }, trapLib: { t: { kind: 'arrow_trap', active: 'sw_T', fires: 'while_active' } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 4, y: 1 }] }] }) },
  // --- latching buttons
  { name: 'latching button behind a door', prim: 'latching button (latch + event)', sc: room(['######', '#P.DX#', '#R####', '#b####', '######'], { D: { obstacle: 'door_A' }, R: { obstacle: 'door_red' }, b: { button: 'button_A' } }, { buttonLib: { button_A: { kind: 'button', holds: 'sw_A', latch: { event: 'latch_ev' } } }, obstacleLib: DOOR_A }) },
  { name: 'latching button, no event', prim: 'latching button (latch, visit only)', sc: room(['######', '#P.DX#', '#b####', '######'], { D: { obstacle: 'door_A' }, b: { button: 'button_A' } }, { buttonLib: { button_A: { kind: 'button', holds: 'sw_A', latch: {} } }, obstacleLib: DOOR_A }) },
  // --- sided openers (ShieldLock / BossLock)
  { name: 'sided opener: arrival is the probe (L19 stairs)', prim: 'sided opener (events.probe + entry gate)', sc: room(['###', '#L#', '#D#', '#.#', '#K#', '#P#', '###'], { K: { obstacle: 'lock' }, D: { obstacle: 'far_door' } }, {
    obstacleLib: { lock: { id: 'lock', clear_set_type: 'rule', clear_rule: has('Shield'), events: [{ name: 'Lock opened', side: 'near', probe: 'S' }] }, gate: { id: 'gate', clear_set_type: 'rule', clear_rule: has('Lock opened') }, far_door: { id: 'far_door', clear_set_type: 'rule', clear_rule: has('Lock opened') } },
    entry_gates: [{ x: 1, y: 4, dir: 'S', gate: 'gate' }] }) },
  { name: 'sided opener: probe side, come back', prim: 'sided opener (events.probe + entry gate)', sc: room(['#########', '#..K.P..#', '#.#####.#', '#L..R...#', '#########'], { K: { obstacle: 'lock' }, R: { obstacle: 'door_red' } }, {
    obstacleLib: { lock: { id: 'lock', clear_set_type: 'rule', clear_rule: has('Shield'), events: [{ name: 'Lock opened', side: 'near', probe: 'W' }] }, gate: { id: 'gate', clear_set_type: 'rule', clear_rule: has('Lock opened') } },
    entry_gates: [{ x: 3, y: 1, dir: 'W', gate: 'gate' }] }) },
  // --- pulls (lava traps)
  { name: 'pull: trap cell only by reel (L80 row)', prim: 'pull (disc, no passes)', sc: room(['#######', '#P..#L#', '#X#####'], { }, { obstacleLib: ruleObs('pull_5_1', has(SUIT)), pulls: [{ x: 5, y: 1, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_5_1' }] }) },
  { name: 'pull + key door beyond the trap', prim: 'pull (disc, no passes)', sc: room(['########', '#P..#.RX', '########'], { R: { obstacle: 'door_red' } }, { obstacleLib: ruleObs('pull_5_1', has(SUIT)), pulls: [{ x: 5, y: 1, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_5_1' }] }) },
  { name: 'pull + a gate inside the disc', prim: 'pull (disc, no passes)', sc: room(['########', '#P.K.#LX', '#######.'], { K: { obstacle: 'gate_k' } }, { obstacleLib: { ...ruleObs('pull_6_1', has(SUIT)), ...ruleObs('gate_k', has(SWORD)) }, pulls: [{ x: 6, y: 1, from: [{ x: 4, y: 1 }, { x: 5, y: 1 }], gate: 'pull_6_1' }] }) },
  { name: 'pull with passes (WAIT reel)', prim: 'pull passes (armed, WAIT)', sc: room(['#######', '#P..#L#', '#X#####'], {}, { obstacleLib: ruleObs('pull_5_1', has(SUIT)), pulls: [{ x: 5, y: 1, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_5_1', passes: [{ from: { x: 2, y: 1 }, to: { x: 3, y: 1 } }] }] }) },
  { name: 'pull with passes, a gated cell crossed (L80 shape)', prim: 'pull passes (armed, WAIT)', sc: room(['########', '#P.K.#L#', '#X######'], { K: { obstacle: 'gate_k' } }, { obstacleLib: { ...ruleObs('pull_6_1', has(SUIT)), ...ruleObs('gate_k', has(SWORD)) }, pulls: [{ x: 6, y: 1, from: [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 4, y: 1 }, { x: 5, y: 1 }], gate: 'pull_6_1', passes: [{ from: { x: 1, y: 1 }, to: { x: 2, y: 1 } }] }] }) },
  { name: 'pull (priced: + a button)', prim: 'pull (disc, no passes)', sc: FORCE_PRICED(room(['#######', '#P..#L#', '#X#####'], {}, { obstacleLib: ruleObs('pull_5_1', has(SUIT)), pulls: [{ x: 5, y: 1, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_5_1' }] })) },
  { name: 'two pulls in a row (L108 ferry)', prim: 'pull (disc, no passes)', sc: room(['##########', '#P..#...X#', '##########'], {}, { obstacleLib: { ...ruleObs('pull_a', has(SUIT)), ...ruleObs('pull_b', has(SUIT)) }, pulls: [{ x: 5, y: 1, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_a' }, { x: 7, y: 1, from: [{ x: 6, y: 1 }], gate: 'pull_b' }] }) },
  { name: 'pull onto an island across the only corridor (non-monotone)', prim: 'pull (disc, no passes)', sc: room(['########', '###L####', '########', '#P....X#', '########'], {}, { obstacleLib: ruleObs('pull_3_1', has(SUIT)), pulls: [{ x: 3, y: 1, from: [{ x: 2, y: 3 }, { x: 3, y: 3 }, { x: 4, y: 3 }], gate: 'pull_3_1' }] }) },
  // --- pulsers
  { name: 'pulser lane while a button is held', prim: 'pulser (pulse, armed reach)', sc: room(['###Q###', '#Pb.LX#', '#######'], { Q: { wall: true }, b: { button: 'button_Q' } }, { buttonLib: { button_Q: { kind: 'button', holds: 'sw_Q' } }, pulsers: [{ x: 3, y: 0, token: 'sw_Q', reach: [{ x: 3, y: 1 }] }] }) },
  { name: 'pulser shoves a block off a button', prim: 'pulser (pulse, armed reach)', sc: room(['#########', '#P.B.b.A#', '####Q###X', '#########'], { Q: { wall: true }, b: { button: 'button_Q' }, A: { obstacle: 'door_Q' } }, { buttonLib: { button_Q: { kind: 'button', holds: 'sw_Q' } }, obstacleLib: { door_Q: { kind: 'door', clear_set: [['sw_Q']] } }, pulsers: [{ x: 4, y: 2, token: 'sw_Q', reach: [{ x: 4, y: 1 }] }] }) },
  // --- base / N/A
  { name: 'plain floor + location', prim: 'floor/wall (base)', sc: room(['P.L.X', '#####']) },
  { name: 'hazard (moving, cyclic)', prim: 'hazard (cyclic)', sc: room(['P.L.X', '#####'], {}, { hazards: [{ shape: 'linear', length: 2, tiles: [{ x: 1, y: 0 }, { x: 2, y: 0 }], cycleLength: 2 }] }) },
  { name: 'consumable + mana tiles', prim: 'consumable/mana tile', sc: room(['P.L.X', '#####'], {}, { consumableTiles: [{ x: 1, y: 0, substrate: 'x', type: 't', count: 1 }], manaTiles: [{ x: 3, y: 0, amount: 1 }] }) },
];

/* ───────────── content sets C0: rooms the census did not run ───────────── */

/** The census's `FORCE_PRICED`, as a copy: a walled-in button forces the engine-priced branch, changing nothing else. */
export const forcePriced = (sc) => FORCE_PRICED(structuredClone(sc));
const byName = (n) => {
  const r = ROOMS.find((x) => x.name === n);
  if (!r) throw new Error(`fixture: no census room "${n}"`);
  return r.sc;
};

/** ⛓ F4 — a corridor under an arrow trap (armed while `T` is sent), a red door on the way round, a rope or pole sending `T`. */
export const ARMING = (kind, names, trap = { active: 'T', fires: 'while_active' }) => room(['########', '#P....X#', '#.####.#', '#s.R...#', '########'],
  { R: { obstacle: 'door_red' }, s: { obstacle: 'o' } }, {
    action_lib: SWORD_LIB, obstacleLib: { o: { id: 'o', kind, clear_set: [['T']], struck_by: ['sword'], activates: 'T', at: '1,3', ...names } },
    trapLib: { t: { kind: 'arrow_trap', ...trap } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }, { x: 4, y: 1 }] }],
  });

/** ⛓ tile-carried-arms — the same corridor and way round, under a trap or a pulser; `s` is what stands on the cell (1,3). */
export const CLOSING = ({ active, fires = 'while_active', pulser = false, priced = true, s = {}, ...extra }) => {
  const sc = room(['########', '#P....X#', '#.####.#', '#s.R...#', '########'], { R: { obstacle: 'door_red' }, s }, {
    ...(pulser ? { pulsers: [{ x: 3, y: 0, token: active, reach: [{ x: 3, y: 1 }] }] }
      : { trapLib: { t: { kind: 'arrow_trap', active, fires } }, traps: [{ x: 3, y: 0, id: 't', lane: [{ x: 3, y: 1 }, { x: 4, y: 1 }] }] }),
    ...extra,
  });
  return priced ? FORCE_PRICED(sc) : sc;
};
const BLUE = { s: { obstacle: 'door_blue' } };

/** ⛓ F5 — a pulser over the corridor waits for a one-sided lock beside the entrance that opens for anybody; no button in the room. */
export const FREE_LOCK_PULSER = {
  ...CLOSING({
    active: 'lk', pulser: true, priced: false, s: { obstacle: 'o' }, entry_gates: [{ x: 1, y: 3, dir: 'W', gate: 'g' }],
    obstacleLib: {
      o: { id: 'o', clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: 'lk', probe: 'N', local: true }] },
      g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lk' } } },
    },
  }),
  entrance: { x: 1, y: 2 },
};

export const C0_ROOMS = [
  { name: 'rule obstacle (priced)', sc: forcePriced(byName('rule obstacle')) },
  { name: 'entry gate null (one-way) + door loop (priced)', sc: forcePriced(byName('entry gate null (one-way) + door loop')) },
  { name: 'arrow trap, no source + a walled button (priced)', sc: forcePriced(byName('arrow trap, no source (always armed) — path mode')) },
  { name: 'sided opener: arrival is the probe (priced)', sc: forcePriced(byName('sided opener: arrival is the probe (L19 stairs)')) },
  { name: 'sided opener: probe side, come back (priced)', sc: forcePriced(byName('sided opener: probe side, come back')) },
  { name: 'two pulls in a row (priced)', sc: forcePriced(byName('two pulls in a row (L108 ferry)')) },
  { name: 'pull island (priced)', sc: forcePriced(byName('pull onto an island across the only corridor (non-monotone)')) },
  { name: 'pulser, no button (unpriced)', sc: room(['###Q###', '#P..LX#', '#######'], { Q: { wall: true } }, { pulsers: [{ x: 3, y: 0, token: 'sw_Q', reach: [{ x: 3, y: 1 }] }] }) },
  { name: 'held door, no presser (unpriced)', sc: room(['P.A.L.X', '#######'], { A: { obstacle: 'door_A' } }, { obstacleLib: DOOR_A }) },
  { name: 'sink, no block (unpriced)', sc: room(['#######', '#P..w.X', '#######'], { w: { obstacle: 'water' } }, { obstacleLib: { water: { id: 'water', kind: 'water', clear_set: [[SWIM]] } }, block_sinks: [{ x: 4, y: 1 }] }) },
  { name: 'rock, no action (unpriced)', sc: room(['P.r.L.X', '#######'], { r: { obstacle: 'rock' } }, { obstacleLib: { rock: { kind: 'rock', clear_set: [], struck_by: ['sword'] } } }) },
  { name: 'rope, no action (unpriced)', sc: room(['P.r.L.X', '#######'], { r: { obstacle: 'rope' } }, { obstacleLib: { rope: { id: 'rope', kind: 'rope', clear_set: [], struck_by: ['sword'], activates: 'sw_T', event: 'rope_cut' } } }) },
  { name: 'pole, no action (unpriced)', sc: room(['P.o.L.X', '#######'], { o: { obstacle: 'pole' } }, { obstacleLib: { pole: { id: 'pole', kind: 'pole', clear_set: [], struck_by: ['sword'], activates: 'lit', event: 'pole_lit' } } }) },
  // ⛓ F4 lab-maze-strike-family — a rope and a pole already open on arrival (they carry a name) whose signal arms the trap
  //   over the corridor; and the two that carry no name.
  { name: 'rope, carried name arms a trap', sc: ARMING('rope', { event: 'was_cut' }) },
  { name: 'pole, carried name arms a trap', sc: ARMING('pole', { opened_by: 'was_lit' }) },
  { name: 'rope, no name, arms a trap', sc: ARMING('rope', {}) },
  { name: 'pole, no name, arms a trap', sc: ARMING('pole', {}) },
  { name: 'arrow trap named after a key', sc: CLOSING({ active: 'key_blue', ...BLUE }) },
  { name: 'pulser named after a key (priced)', sc: CLOSING({ active: 'key_blue', pulser: true, ...BLUE }) },
  { name: 'pulser named after a key (unpriced)', sc: CLOSING({ active: 'key_blue', pulser: true, priced: false, ...BLUE }) },
  { name: 'pulser waits for a free lock (unpriced)', sc: FREE_LOCK_PULSER },
  // ⛓ tile-forced-push — the strike that breaks the rock also hits the block: with the blue key it goes off its button, through the door
  { name: 'block knocked through a key door', sc: room(['#######', '#PrA.X#', '#.bk#.#', '#.###.#', '#..R..#', '#######'], {
    r: { obstacle: 'rock' }, A: { obstacle: 'door_A' }, b: { button: 'button_A', block: 'sp' }, k: { obstacle: 'door_blue' }, R: { obstacle: 'door_red' },
  }, {
    action_lib: { sword: { ...SWORD_LIB.sword, footprint: { E: [[1, 0], [1, 1]], N: [[0, -1]], S: [[0, 1]], W: [[-1, 0]] } } },
    block_lib: { sp: { walk: false, struck_by: ['sword'] } }, buttonLib: BTN,
    obstacleLib: { ...DOOR_A, rock: { id: 'rock', kind: 'rock', clear_set: [], struck_by: ['sword'] } },
  }) },
  { name: 'hazard (moving, cyclic) (priced)', sc: forcePriced(byName('hazard (moving, cyclic)')) },
  { name: 'hazard on an item-action world', sc: room(['P.r.L.X', '#######'], { r: { obstacle: 'rock' } }, { action_lib: SWORD_LIB, obstacleLib: { rock: { kind: 'rock', clear_set: [], struck_by: ['sword'] } }, hazards: [{ shape: 'linear', length: 2, tiles: [{ x: 3, y: 0 }, { x: 4, y: 0 }], cycleLength: 2 }] }) },
];

/** ⛓ The moving-hazard rooms the RUNTIME (the autopather) is measured on: a crossing hazard and one along the corridor. */
export const HAZARD_ROOMS = {
  crossing: room(['#.###', 'P.L.X', '#.###'], {}, { hazards: [{ shape: 'linear', length: 3, tiles: [{ x: 1, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 2 }], cycleLength: 4 }] }),
  alongCorridor: room(['#####', 'P...X', '#####'], {}, { hazards: [{ shape: 'linear', length: 3, tiles: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }], cycleLength: 4 }] }),
};

/**
 * ⛓⛓ **THE PIN MAP** — room name → EVERY feature the room carries: `[feature, conditions]` (the context, priced or
 * not, is the room's own, read off the engine). A room's measured verdict is a fact of the WHOLE room, so it is held
 * to the room's WORST label, and it pins a row only when that row's label is the worst. Every (feature × context × condition) row with a verdict other than
 * `not_applicable` / `not_derivable` must have ≥1 room here (`mazeDerivationStatus.test.js` checks the coverage).
 */
export const PINS = {
  'door': [['door'], ['interior_exit']],
  'door x2 (two routes)': [['door']],
  'block + door_red next to it': [['door'], ['block_kind', { knocked: false }], ['interior_exit']],
  'rule obstacle': [['rule_gate', { counted: false }]],
  'rule obstacle next to door': [['rule_gate', { counted: false }], ['door']],
  'counted rule (path mode)': [['rule_gate', { counted: true }]],
  'counted rule (priced: + a button)': [['rule_gate', { counted: true }]],
  'entry gate (climb E needs Feather)': [['entry_gate', { gated: true }]],
  'entry gate null (one-way) + door loop': [['entry_gate', { gated: false }]],
  'entry gate (priced: + a button)': [['entry_gate', { gated: true }]],
  'block onto button opens door': [['block_kind', { knocked: false }], ['button'], ['held_door']],
  'button held by standing only': [['button'], ['held_door']],
  'block walls the corridor': [['block_kind', { knocked: false }]],
  'two blocks in a row': [['block_kind', { knocked: false }]],
  'block sinks into water': [['block_sink'], ['block_kind', { knocked: false }]],
  'block sinks into a pit': [['block_sink'], ['block_kind', { knocked: false }]],
  'rock struck by sword': [['breakable_rock'], ['strike_action']],
  'rock: strike OR swim': [['breakable_rock'], ['strike_action']],
  'two rocks + key door': [['breakable_rock'], ['strike_action'], ['door']],
  'pole struck from a stance lights a door': [['light_pole', { arms: false, uncredited: true }], ['held_door'], ['strike_action']],
  'spear block (struck kind)': [['block_kind', { knocked: false }], ['strike_action']],
  'rope silences an arrow lane': [['rope', { arms: false, uncredited: true }], ['arrow_trap', { carried: false }]],
  'arrow trap, no source (always armed) — path mode': [['arrow_trap']],
  'arrow trap silenced by a held button': [['arrow_trap', { carried: false }], ['button']],
  'arrow trap while_active armed by a button': [['arrow_trap', { carried: false }], ['button']],
  'latching button behind a door': [['latching_button'], ['held_door'], ['door']],
  'latching button, no event': [['latching_button'], ['held_door']],
  'sided opener: arrival is the probe (L19 stairs)': [['one_sided_lock'], ['entry_gate', { gated: true }]],
  'sided opener: probe side, come back': [['one_sided_lock'], ['entry_gate', { gated: true }]],
  'pull: trap cell only by reel (L80 row)': [['lava_pull']],
  'pull + key door beyond the trap': [['lava_pull']],
  'pull + a gate inside the disc': [['lava_pull']],
  'pull with passes (WAIT reel)': [['lava_pull']],
  'pull with passes, a gated cell crossed (L80 shape)': [['lava_pull']],
  'pull (priced: + a button)': [['lava_pull']],
  'two pulls in a row (L108 ferry)': [['lava_pull']],
  'pull onto an island across the only corridor (non-monotone)': [['lava_pull']],
  'pulser lane while a button is held': [['pulser', { carried: false }], ['button']],
  'pulser shoves a block off a button': [['pulser', { carried: false }], ['button'], ['held_door']],
  'plain floor + location': [['interior_exit']],
  'hazard (moving, cyclic)': [['moving_hazard']],
  // C0's rooms
  'rule obstacle (priced)': [['rule_gate', { counted: false }]],
  'entry gate null (one-way) + door loop (priced)': [['entry_gate', { gated: false }], ['door']],
  'arrow trap, no source + a walled button (priced)': [['arrow_trap', { carried: false }]],
  'sided opener: arrival is the probe (priced)': [['one_sided_lock']],
  'sided opener: probe side, come back (priced)': [['one_sided_lock']],
  'two pulls in a row (priced)': [['lava_pull']],
  'pull island (priced)': [['lava_pull']],
  'pulser, no button (unpriced)': [['pulser', { carried: false, byLock: false }]],
  'held door, no presser (unpriced)': [['held_door']],
  'sink, no block (unpriced)': [['block_sink']],
  'rock, no action (unpriced)': [['breakable_rock']],
  'rope, carried name arms a trap': [['rope', { arms: true, uncredited: true }], ['arrow_trap', { carried: false }], ['door'], ['strike_action']],
  'pole, carried name arms a trap': [['light_pole', { arms: true, uncredited: false }], ['arrow_trap', { carried: false }], ['door'], ['strike_action']],
  'rope, no name, arms a trap': [['rope', { arms: false, uncredited: false }], ['arrow_trap', { carried: false }], ['door'], ['strike_action']],
  'pole, no name, arms a trap': [['light_pole', { arms: false, uncredited: false }], ['arrow_trap', { carried: false }], ['door'], ['strike_action']],
  'arrow trap named after a key': [['arrow_trap', { carried: true }], ['door']],
  'pulser named after a key (priced)': [['pulser', { carried: true }], ['door']],
  'pulser named after a key (unpriced)': [['pulser', { carried: true }], ['door']],
  'pulser waits for a free lock (unpriced)': [['pulser', { carried: false, byLock: true }], ['one_sided_lock'], ['door']],
  'rope, no action (unpriced)': [['rope']],
  'pole, no action (unpriced)': [['light_pole']],
  'hazard (moving, cyclic) (priced)': [['moving_hazard']],
  'block knocked through a key door': [['block_kind', { knocked: true }], ['button'], ['held_door'], ['door'], ['breakable_rock'], ['strike_action']],
  'hazard on an item-action world': [['moving_hazard'], ['breakable_rock'], ['strike_action']],
};
