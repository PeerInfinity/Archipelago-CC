#!/usr/bin/env node
// rules-lava-chain-measure: WHICH CROSSINGS MEET A LAVACHAIN ARM? (brief step 2). Generic: no level literal.
//   node chainx.mjs [--levels=72,75,76,78,79,99] [--step=0.5] [--json=<out>] [--preset=<rules.json>]
// For every level that holds a `lavachain` (seedling-map.json), every intra-level exit of the committed preset
// (default frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json) and every minimal holding its access_rule accepts
// (the rule's DNF, items -> the game's flags through flashPanel/games/seedling.json), it floods the player ORIGIN on a
// lattice twice: once ignoring the arms, once with every arm rect an obstacle (a box TOUCHING it, inclusive, is out).
//   FORCED  = the destination is reached without arms-as-obstacles, and NOT with them: every walk touches an arm.
//   FREE    = an arm-free walk exists.  GEO-NO = not reached even ignoring the arms (the pixel model finds no walk at all).
// The model of a legal origin (x, y):
//   * box [x-2,x+2) x [y-2,y+3) (Player.as:295,432 normalHitbox) clear (strict overlap, Entity.collide) of every Solid
//     TILE of the .oel (Scenery/Tile.as types; Game.as:2116-2210 tx -> t), of every LavaChain BASE [_x,_x+16)x[_y,_y+16)
//     (LavaChain.as:30,44-45), and of every cell the producer's analysed grid calls `wall` (other Solid entities);
//   * its STATE tile (the Tile nearest (x, y+1), Player.as:434,677-689, World.nearestToPoint) is a cell the holding can
//     enter in the producer's grid (`open`, `directional`, `sink`, or `gated` with every flag condition met; a
//     non-flag condition such as latchOpened is taken as met: the rule carries the key/latch);
//   * (arms mode) the box does not TOUCH any arm rect (seedlingDemo/lavaChain.js lavaChainRect + rectTouchesBox).
// Sub-regions are the COMMITTED partition atlas's (seedling-subregion-partition.json); an origin belongs to the
// sub-region of the cell it stands in.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const arg = (k, d = null) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const STEP = Number(arg('step', '0.5'));
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { lavaChainRect, rectTouchesBox } = await import(join(R, 'frontend/modules/seedlingDemo/lavaChain.js'));
const MAP = JSON.parse(readFileSync(join(R, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const PART = JSON.parse(readFileSync(join(R, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
const PARTS = Object.values(PART.atlases).find((a) => a.atlas === 'seedling-playthrough.json').regions;
const GAME = JSON.parse(readFileSync(join(R, 'frontend/modules/flashPanel/games/seedling.json'), 'utf8'));
const RULES = JSON.parse(readFileSync(join(R, arg('preset', 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json')), 'utf8'));
const REG = Object.values(RULES.regions)[0];
const levelsArg = arg('levels');
const LEVELS = levelsArg ? levelsArg.split(',').map(Number)
    : MAP.levels.filter((l) => l.entities.some((e) => e.type === 'lavachain')).map((l) => l.level);

// ── items -> flags, derived from the game description (ap_items -> flash_name -> progressive -> items[].property)
const PROP = Object.fromEntries(GAME.items.filter((i) => i.property && i.value === true).map((i) => [i.flash_name, i.property]));
export function flagsOf(itemCounts) {
    const f = {};
    for (const [name, n] of Object.entries(itemCounts)) {
        const ap = GAME.ap_items.find((a) => a.ap_name === name); if (!ap) continue;
        const fl = ap.flash_name;
        const chain = GAME.progressive_items[fl] ?? (fl.startsWith('!') ? [fl.slice(1)] : [fl]);
        for (const step of chain.slice(0, GAME.progressive_items[fl] ? n : 1)) if (PROP[step]) f[PROP[step]] = true;
    }
    return f;
}
// ── access_rule -> DNF of item-count maps (minimal sets)
function dnf(n) {
    if (!n) return [{}];
    if (n.rule === 'True_') return [{}];
    if (n.rule === 'False_') return [];
    if (n.rule === 'Has') return [{ [n.args.item_name]: n.args.count ?? 1 }];
    if (n.rule === 'Or') return n.children.flatMap(dnf);
    if (n.rule === 'And') return n.children.map(dnf).reduce((acc, d) => acc.flatMap((a) => d.map((b) => {
        const m = { ...a }; for (const [k, v] of Object.entries(b)) m[k] = Math.max(m[k] ?? 0, v); return m; })), [{}]);
    throw new Error(`rule ${n.rule} not handled`);
}
export function minimalHoldings(rule) {
    const all = dnf(rule);
    const sub = (a, b) => Object.entries(a).every(([k, v]) => (b[k] ?? 0) >= v); // a <= b
    const uniq = all.filter((a, i) => all.findIndex((b) => JSON.stringify(Object.entries(b).sort()) === JSON.stringify(Object.entries(a).sort())) === i);
    return uniq.filter((a) => !uniq.some((b) => b !== a && sub(b, a) && !sub(a, b)));
}
const holdName = (h) => Object.keys(h).length ? Object.entries(h).map(([k, v]) => (v > 1 ? `${k} x${v}` : k)).join(' + ') : '(nothing)';

// ── .oel tiles (pixreach.mjs's reading, rules-l72-chain-witness)
const TYPES = ['Tile', 'Tile', 'Solid', 'Tile', 'Tile', 'Tile', 'Tile', 'Tile', 'Tile', 'Solid', 'Tile', 'Solid', 'Tile', 'Tile', 'Solid', 'Solid', 'Tile', 'Tile', 'Tile', 'Solid',
    'Solid', 'Tile', 'Tile', 'Solid', 'Solid', 'Tile', 'Tile', 'Solid', 'Tile', 'Unused', 'Tile', 'Tile', 'Tile', 'Tile', 'Solid', 'Solid', 'Solid', 'Tile'];
const tOf = (c) => { if (c <= 1) return 0; if (c <= 8) return c - 1; if (c === 9 || c === 10) return 8; if (c <= 26) return c - 2; if (c <= 32) return 25; if (c <= 44) return c - 7; return null; };
const condOk = (c, flags) => (c.flag ? !!flags[c.flag] : c.any ? c.any.some((x) => condOk(x, flags)) : c.all ? c.all.every((x) => condOk(x, flags)) : true);

export function levelModel(lv) {
    const L = MAP.levels.find((l) => l.level === lv);
    const oel = readFileSync(join(R, 'vendor/seedling', L.path), 'utf8');
    const W = +oel.match(/<width>(\d+)<\/width>/)[1], H = +oel.match(/<height>(\d+)<\/height>/)[1];
    const tiles = [];
    for (const m of oel.matchAll(/<tile tx="(\d+)" ty="(\d+)" x="(\d+)" y="(\d+)"\/>/g)) {
        const t = tOf(Math.floor(+m[1] / 16)); if (t === null) continue;
        const cx = Math.floor(+m[3] / 16), cy = Math.floor(+m[4] / 16);
        tiles.push({ cx, cy, t, x: cx * 16 + 8, y: cy * 16 + 8 });
    }
    const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === lv);
    const grid = P.playthroughGridFor(level);
    const solids = tiles.filter((u) => TYPES[u.t] === 'Solid').map((u) => ({ x: u.cx * 16, y: u.cy * 16, w: 16, h: 16, what: `tile t${u.t}` }));
    for (let i = 0; i < grid.cells.length; i++) if (grid.cells[i].kind === 'wall') solids.push({ x: (i % grid.width) * 16, y: Math.floor(i / grid.width) * 16, w: 16, h: 16, what: 'grid wall' });
    const chains = L.entities.filter((e) => e.type === 'lavachain').map((e) => {
        const cx = +e.x + 8, cy = +e.y + 8, dir = +(e.dir ?? e.attrs?.dir ?? 0);
        return { id: `lavachain@${e.x},${e.y}`, x: +e.x, y: +e.y, dir, base: { x: +e.x, y: +e.y, w: 16, h: 16 }, arm: lavaChainRect(cx, cy, dir) };
    });
    for (const c of chains) solids.push({ ...c.base, what: c.id });
    const stateTiles = tiles.filter((u) => TYPES[u.t] !== 'Solid');
    const NX = Math.round(W / STEP), NY = Math.round(H / STEP);
    const stateIdx = new Int32Array(NX * NY).fill(-2);
    const stateAt = (ix, iy) => {
        const k = iy * NX + ix; if (stateIdx[k] !== -2) return stateIdx[k];
        const px = ix * STEP, py = iy * STEP; let best = -1, bd = Infinity;
        for (const u of stateTiles) { const d = (px - u.x) ** 2 + (py + 1 - u.y) ** 2; if (d <= bd) { bd = d; best = u.cy * grid.width + u.cx; } }
        stateIdx[k] = best; return best;
    };
    const blocked = new Uint8Array(NX * NY).fill(255);
    const armTouch = new Int16Array(NX * NY).fill(-2);
    const box = (px, py) => ({ x: px - 2, y: py - 2, right: px + 2, bottom: py + 3 });
    const isBlocked = (ix, iy) => {
        const k = iy * NX + ix; if (blocked[k] !== 255) return blocked[k] === 1;
        const px = ix * STEP, py = iy * STEP; const Lx = px - 2, Rx = px + 2, T = py - 2, B = py + 3;
        let b = !(Lx >= 0 && Rx <= W && T >= 0 && B <= H);
        if (!b) for (const s of solids) if (Rx > s.x && B > s.y && Lx < s.x + s.w && T < s.y + s.h) { b = true; break; }
        blocked[k] = b ? 1 : 0; return b;
    };
    // the first chain whose arm the box at this origin touches (-1 none)
    const MARGIN = Number(arg('margin', '0'));
    const armAt = (ix, iy) => {
        const k = iy * NX + ix; if (armTouch[k] !== -2) return armTouch[k];
        const bx = box(ix * STEP, iy * STEP); let r = -1;
        for (let c = 0; c < chains.length; c++) {
            const a = chains[c].arm; const g = { x: a.x - MARGIN, y: a.y - MARGIN, w: a.w + 2 * MARGIN, h: a.h + 2 * MARGIN };
            if (rectTouchesBox(g, bx)) { r = c; break; }
        }
        armTouch[k] = r; return r;
    };
    const part = PARTS[`level_${lv}`] ?? null;
    const subOfCell = (cx, cy) => {
        if (!part) return 'whole';
        const ch = part.rows[cy]?.[cx]; if (!ch || ch === '.') return null;
        return part.sub_regions[PART.alphabet.indexOf(ch)];
    };
    return { lv, L, W, H, NX, NY, grid, tiles, chains, solids, stateAt, isBlocked, armAt, subOfCell, part, box };
}

export function flood(M, flags, { arms, seeds }) {
    const { NX, NY, grid } = M;
    const okCell = new Uint8Array(grid.cells.length);
    for (let i = 0; i < grid.cells.length; i++) {
        const c = grid.cells[i];
        okCell[i] = (c.kind === 'open' || c.kind === 'directional' || c.kind === 'sink' || (c.kind === 'gated' && c.conditions.every((x) => condOk(x, flags)))) ? 1 : 0;
    }
    const legal = (ix, iy) => {
        if (ix < 0 || iy < 0 || ix >= NX || iy >= NY) return false;
        if (M.isBlocked(ix, iy)) return false;
        const s = M.stateAt(ix, iy); if (s < 0 || !okCell[s]) return false;
        if (arms && M.armAt(ix, iy) >= 0) return false;
        return true;
    };
    const seen = new Uint8Array(NX * NY); const q = new Int32Array(NX * NY); let qh = 0, qt = 0;
    for (const [ix, iy] of seeds) if (legal(ix, iy)) { const k = iy * NX + ix; if (!seen[k]) { seen[k] = 1; q[qt++] = k; } }
    while (qh < qt) {
        const k = q[qh++]; const ix = k % NX, iy = (k - ix) / NX;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const jx = ix + dx, jy = iy + dy; if (jx < 0 || jy < 0 || jx >= NX || jy >= NY) continue;
            const j = jy * NX + jx; if (seen[j] || !legal(jx, jy)) continue; seen[j] = 1; q[qt++] = j;
        }
    }
    return { seen, legal };
}

// connected components (labels) of the legal origins, arms as obstacles or not
export function labels(M, flags, arms) {
    const { NX, NY } = M; const F = flood(M, flags, { arms, seeds: [] });
    const lab = new Int32Array(NX * NY).fill(-1); const size = []; const q = new Int32Array(NX * NY);
    for (let k0 = 0; k0 < NX * NY; k0++) {
        if (lab[k0] !== -1) continue; const x0 = k0 % NX, y0 = (k0 - x0) / NX; if (!F.legal(x0, y0)) continue;
        const id = size.length; let qh = 0, qt = 0; q[qt++] = k0; lab[k0] = id;
        while (qh < qt) { const k = q[qh++]; const ix = k % NX, iy = (k - ix) / NX;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const jx = ix + dx, jy = iy + dy; if (jx < 0 || jy < 0 || jx >= NX || jy >= NY) continue;
                const j = jy * NX + jx; if (lab[j] !== -1 || !F.legal(jx, jy)) continue; lab[j] = id; q[qt++] = j; } }
        size.push(qt);
    }
    return { lab, size };
}
// every lattice origin whose cell is in sub-region `sub`
export function originsOf(M, sub) {
    const out = [];
    const per = 16 / STEP;
    for (let cy = 0; cy < M.grid.cells.length / M.grid.width; cy++) for (let cx = 0; cx < M.grid.width; cx++) {
        if (M.subOfCell(cx, cy) !== sub) continue;
        for (let a = 0; a < per; a++) for (let b = 0; b < per; b++) out.push([cx * per + a, cy * per + b]);
    }
    return out;
}
const originsOfCell = (M, cx, cy) => { const per = 16 / STEP; const o = []; for (let a = 0; a < per; a++) for (let b = 0; b < per; b++) o.push([cx * per + a, cy * per + b]); return o; };
const reached = (F, origins, M) => origins.some(([ix, iy]) => F.seen[iy * M.NX + ix]);

// ── main
if (import.meta.url === `file://${process.argv[1]}`) {
    const out = { step: STEP, levels: [] };
    for (const lv of LEVELS) {
        const M = levelModel(lv);
        const LO = { level: lv, chains: M.chains.map((c) => ({ id: c.id, dir: c.dir, arm: c.arm })), crossings: [], exits: [], arrivals: [], locations: [] };
        console.log(`\n== L${lv}  ${M.W}x${M.H}px  chains ${M.chains.map((c) => `${c.id} d${c.dir} arm[${c.arm.x},${c.arm.x + c.arm.w}]x[${c.arm.y},${c.arm.y + c.arm.h}]`).join('; ')}`);
        const regs = Object.entries(REG).filter(([k]) => k === `level_${lv}` || k.startsWith(`level_${lv}__`));
        for (const [name, r] of regs) {
            const sub = name.includes('__') ? name.split('__')[1] : 'whole';
            for (const e of r.exits) {
                const to = e.connected_region; const toLv = +to.match(/^level_(\d+)/)[1];
                const holds = minimalHoldings(e.access_rule);
                if (toLv === lv) {
                    const toSub = to.includes('__') ? to.split('__')[1] : 'whole';
                    for (const h of holds) {
                        const flags = flagsOf(h); const fk = JSON.stringify(flags);
                        const LB = (M.__lab ??= new Map());
                        if (!LB.has(fk)) LB.set(fk, { arm: labels(M, flags, true), base: labels(M, flags, false) });
                        const { arm, base } = LB.get(fk);
                        const A = originsOf(M, sub).map(([x, y]) => y * M.NX + x), B = originsOf(M, toSub).map(([x, y]) => y * M.NX + x);
                        const baseB = new Set(B.map((k) => base.lab[k]).filter((v) => v >= 0));
                        const armB = new Set(B.map((k) => arm.lab[k]).filter((v) => v >= 0));
                        // the arm-free PIECES of A (only those base-connected to B), with their size in px^2 and cells
                        const pieces = new Map();
                        for (const k of A) { const a = arm.lab[k]; if (a < 0 || !baseB.has(base.lab[k])) continue;
                            const p = pieces.get(a) ?? { label: a, n: 0, cells: new Set(), reaches: armB.has(a) }; p.n += 1;
                            p.cells.add(`${Math.floor((k % M.NX) * STEP / 16)},${Math.floor(Math.floor(k / M.NX) * STEP / 16)}`); pieces.set(a, p); }
                        const ps = [...pieces.values()].map((p) => ({ px2: p.n * STEP * STEP, cells: [...p.cells], reaches: p.reaches }));
                        const v = ps.length === 0 ? 'GEO-NO' : ps.every((p) => p.reaches) ? 'FREE' : ps.some((p) => p.reaches) ? 'FORCED-PART' : 'FORCED';
                        LO.crossings.push({ from: sub, to: toSub, holding: h, verdict: v, pieces: ps });
                        console.log(`  ${v.padEnd(11)} ${sub} -> ${toSub}  [${holdName(h)}]${ps.length > 1 || v !== 'FREE' ? '  pieces: ' + ps.map((p) => `${p.reaches ? 'ok' : 'CUT'} ${p.px2}px2 {${p.cells.slice(0, 6).join(' ')}${p.cells.length > 6 ? ' …' : ''}}`).join(' | ') : ''}`);
                    }
                } else {
                    // an inter-level exit: the atlas names its exit tiles; can the holder reach them from `sub` arm-free?
                    const region = P.buildPlaythroughAtlas ? null : null; void region;
                    LO.exits.push({ from: sub, to, rule: e.access_rule, holds });
                }
            }
            for (const loc of r.locations ?? []) LO.locations.push({ sub, name: loc.name });
        }
        // inter-level exits and arrivals from the atlas (exit tiles, entrance tiles, sub-region)
        const doc = (globalThis.__atlas ??= P.buildPlaythroughAtlas());
        const region = doc.regions.find((r) => r.region_id === `level_${lv}`);
        for (const x of region.exits ?? []) {
            const tiles = x.exit_tiles ?? [];
            const arrival = /^in_/.test(x.exit_id);
            // which arm (if any) touches a box whose origin is anywhere in the tile / at its centre
            const armsTouching = [];
            for (const [cx, cy] of [x.entrance_tile, ...tiles].filter(Boolean)) {
                for (const c of M.chains) {
                    const centre = rectTouchesBox(c.arm, M.box(cx * 16 + 8, cy * 16 + 8));
                    const anyIn = originsOfCell(M, cx, cy).some(([ix, iy]) => rectTouchesBox(c.arm, M.box(ix * STEP, iy * STEP)));
                    if (anyIn) armsTouching.push({ tile: [cx, cy], chain: c.id, centre });
                }
            }
            let reach = null;
            if (!arrival && x.sub_region) {
                // the rule on the preset exit that leaves this sub-region through this door, if one is named
                const holds = [{}];
                const seeds = originsOf(M, x.sub_region);
                const goal = tiles.flatMap(([cx, cy]) => originsOfCell(M, cx, cy));
                // a door tile is often a sink/wall cell the box never stands in: test the 4-neighbour approach as well
                const near = tiles.flatMap(([cx, cy]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([dx, dy]) => originsOfCell(M, cx + dx, cy + dy)));
                reach = holds.map((h) => {
                    const all = { hasDarkSuit: true, hasSword: true, hasSpear: true, hasDarkShield: true, hasShield: true, hasWand: true };
                    const b = flood(M, all, { arms: false, seeds }); const f = flood(M, all, { arms: true, seeds });
                    return { holding: 'every flag', base: reached(b, goal, M) || reached(b, near, M), free: reached(f, goal, M) || reached(f, near, M) };
                });
            }
            (arrival ? LO.arrivals : LO.exits).push({ exit_id: x.exit_id, sub: x.sub_region ?? null, tiles, entrance: x.entrance_tile, armsTouching, reach });
            console.log(`  ${arrival ? 'ARRIVAL' : 'EXIT   '} ${x.exit_id.padEnd(24)} sub ${String(x.sub_region).padEnd(7)} tile ${JSON.stringify(x.entrance_tile)}`
                + `${armsTouching.length ? `  ARM: ${armsTouching.map((a) => `${a.chain}${a.centre ? ' (centre)' : ' (part of tile)'}`).join(', ')}` : ''}`
                + `${reach ? `  reach(any holding) base=${reach[0].base} armfree=${reach[0].free}` : ''}`);
        }
        for (const l of region.locations ?? []) {
            const [cx, cy] = l.tile ?? [];
            const hits = cx === undefined ? [] : M.chains.filter((c) => originsOfCell(M, cx, cy).some(([ix, iy]) => rectTouchesBox(c.arm, M.box(ix * STEP, iy * STEP)))).map((c) => c.id);
            console.log(`  LOCATION ${l.name} tile ${JSON.stringify(l.tile)} sub ${l.sub_region}${hits.length ? `  ARM: ${hits.join(', ')}` : '  arm-free tile'}`);
            LO.locations.push({ name: l.name, tile: l.tile, sub: l.sub_region, arms: hits });
        }
        // ── PORTS: per sub-region, its arm-free pieces and the ports each piece touches, for two holdings: every weapon
        // without the Dark Suit, and every weapon with it. A port = an arrival landing, an exit door, a location, or a
        // crossing to another sub-region (a piece reaches it arm-free). Two ports in different pieces = a forced arm.
        const ALLW = { hasSword: true, hasSpear: true, hasDarkShield: true, hasShield: true, hasWand: true };
        LO.ports = {};
        for (const [hn, flags] of [['no-suit', ALLW], ['suit', { ...ALLW, hasDarkSuit: true }]]) {
            const arm = labels(M, flags, true);
            const subs = M.part ? M.part.sub_regions : ['whole'];
            for (const sub of subs) {
                const A = originsOf(M, sub).map(([x, y]) => y * M.NX + x);
                const pieces = new Map();
                for (const k of A) { const a = arm.lab[k]; if (a < 0) continue;
                    const p = pieces.get(a) ?? { n: 0, cells: new Set(), ports: new Set() }; p.n += 1;
                    p.cells.add(`${Math.floor((k % M.NX) * STEP / 16)},${Math.floor(Math.floor(k / M.NX) * STEP / 16)}`); pieces.set(a, p); }
                const tag = (lbls, name) => { for (const l of lbls) pieces.get(l)?.ports.add(name); };
                const labsOfCells = (cells) => new Set(cells.flatMap(([cx, cy]) => originsOfCell(M, cx, cy)).map(([x, y]) => arm.lab[y * M.NX + x]).filter((v) => v >= 0));
                for (const x of region.exits ?? []) {
                    if ((x.sub_region ?? 'whole') !== sub) continue;
                    const t = [x.entrance_tile, ...(x.exit_tiles ?? [])].filter(Boolean);
                    const near = t.flatMap(([cx, cy]) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [cx + dx, cy + dy]));
                    tag(labsOfCells(/^in_/.test(x.exit_id) ? t : near), `${/^in_/.test(x.exit_id) ? 'arrive' : 'exit'}:${x.exit_id}`);
                }
                for (const l of region.locations ?? []) if ((l.sub_region ?? 'whole') === sub && l.tile) tag(labsOfCells([l.tile]), `loc:${l.name}`);
                for (const other of subs) {
                    if (other === sub) continue;
                    const B = new Set(originsOf(M, other).map(([x, y]) => arm.lab[y * M.NX + x]).filter((v) => v >= 0));
                    for (const [l, p] of pieces) if (B.has(l)) p.ports.add(`to:${other}`);
                }
                const ps = [...pieces.values()].map((p) => ({ px2: p.n * STEP * STEP, cells: [...p.cells], ports: [...p.ports] }));
                (LO.ports[hn] ??= {})[sub] = ps;
                if (ps.length > 1) {
                    console.log(`  PIECES [${hn}] ${sub}: ${ps.length} arm-free pieces`);
                    for (const p of ps) console.log(`      ${String(p.px2).padStart(7)}px2 cells {${p.cells.join(' ')}}  ports: ${p.ports.join(', ') || '-'}`);
                }
            }
        }
        out.levels.push(LO);
    }
    if (arg('json')) writeFileSync(arg('json'), JSON.stringify(out, null, 1));
}
