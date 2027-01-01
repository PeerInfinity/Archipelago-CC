/**
 * rules-l8-weapon — **A LIVE SAND TRAP THAT FILLS THE ONLY WAY COSTS A WEAPON, UNLESS SOMETHING ELSE THERE KILLS IT.**
 * ⚖ the maintainer 2026-12-31: "In L8, the player can simply kill the sand traps with the sword. If items were randomized, the
 * player might not have gotten the sword from the normal location. The rules should say that getting from L8 to L7 needs
 * a weapon, even though going the other way doesn't." And for L36: "It shouldn't be possible to collect the L36 chest
 * while the sand trap in front of it is alive."
 *
 * ── THE BODY ──────────────────────────────────────────────────────────────────────────────────────────────────────────
 * `Enemies/SandTrap.as`: a 16 x 16 hitbox centred on its tile, no speed, an empty `knockback`. Touching it is an ordinary
 * hit, which the logic never expects. It sets no `onlyHitBy`, `canHit` or `hitByFire`, so it dies to `Enemy.hit` like any
 * counted body: the arms are the kill locks' own (`OV.KILL_ARM_CONDITION`), passed in.
 *
 * ── THE CUT ───────────────────────────────────────────────────────────────────────────────────────────────────────────
 * From each entry (a door, a landing) the cells a player may ever reach are flooded twice, with the trap's tile and
 * without it: over every cell but `wall`, never through a side the grid refuses outright (`null`: a chest is entered only
 * from below, `APChest.as:75`). The trap is a cut for that entry when a door, a landing or a location is reached only
 * over the trap's tile. One the player can walk round is no cut and is left alone.
 *
 * ── THE FREE KILL ─────────────────────────────────────────────────────────────────────────────────────────────────────
 * An `arrowtrap` shoots straight down (`Puzzlements/ArrowTrap.as:58-60`) and an arrow is `Enemy.hit` on every enemy it
 * overlaps (`Projectiles/Arrow.as:52`). So an entry kills the trap with no item when the trap stands in the lane (the
 * cells below the arrowtrap down to the first wall) of one that always shoots (`shoot` 1, and no button could silence
 * it), or whose `button` the entry reaches over cells with no gate. Game-witnessed on L8 from the north (`f4-l8-sandtraps`).
 *
 * ── THE CHARGE ────────────────────────────────────────────────────────────────────────────────────────────────────────
 * Each step INTO the trap's tile from cells such an entry reaches takes the arms as an `enter` gate, unless an entry with a
 * free kill reaches the same cells. Every step off the tile stays as it was. Pure; no level literal.
 *
 * ── THE DRILL (rules-l88-drill) ───────────────────────────────────────────────────────────────────────────────────────
 * ⚖ the maintainer 2027-01-01: "Maybe there is a way through L88 without a weapon with perfect timing, but if so it's too
 * difficult to expect a human to do it. The rules should require a weapon." Later that day the same for L91 and
 * the top left part of L28. `Enemies/Drill.as` hops a tile at a time onto any
 * player within `runRange` (48) of it with no solid between, so the tiles it covers are its own and every one it sees from
 * there. Where all ways share one of them, that tile is charged, the nearest to the drill first. It too sets no `onlyHitBy`,
 * `canHit` or `hitByFire`, so the arms are the same (Fire does nothing); both Dark Shields kill it with no hit taken (searched
 * on the drill model from both sides, key holds of 1, 6 and 10 ticks). It moves, so no arrow lane counts as its free kill.
 * A rope on a tile a drill covers is cut under that drill, so its event costs the arms too, whatever else
 * cuts it (`drillWatches`; ⚖ the same day, L28's rope: Fire alone does not count).
 */
const STEPS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
const OPPOSITE = Object.freeze({ N: 'S', S: 'N', E: 'W', W: 'E' });
const PLAIN = new Set(['open', 'directional']);
const NONE = new Set();
const TILE = 16;
/** The label a charged cell carries; `withoutSandTrapCuts` finds it by this. */
export const SAND_TRAP_CUT = 'sand trap cut';
/** Per body: how far it covers tiles from its own (px, centre to centre; `Drill.as` `runRange`), and whether an arrow lane kills it. */
const COVERS = Object.freeze({ sandtrap: { range: 0, lanes: true }, drill: { range: 48, lanes: false } });
export const isCutBody = (e) => Object.hasOwn(COVERS, e.type);
const tileOf = (e) => [Math.floor(Number(e.x) / TILE), Math.floor(Number(e.y) / TILE)];

/** The grid's cell at an atlas tile, or null outside it. */
function cellReader(grid) {
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    return (x, y) => (x < ox || y < oy || x >= ox + grid.width || y >= oy + grid.height
        ? null : grid.cells[(y - oy) * grid.width + (x - ox)]);
}

/** The tiles within `range` px of `from` with no wall on the straight line between the centres, nearest first. */
function coveredTiles(at, [fx, fy], range) {
    const r = Math.floor(range / TILE);
    const tiles = [];
    for (let y = fy - r; y <= fy + r; y += 1) {
        for (let x = fx - r; x <= fx + r; x += 1) {
            const far = Math.hypot(x - fx, y - fy);
            const line = (k) => at(Math.round(fx + ((x - fx) * k) / TILE), Math.round(fy + ((y - fy) * k) / TILE));
            const clear = Array.from({ length: TILE + 1 }, (_, k) => line(k)).every((c) => c && c.kind !== 'wall');
            if (far * TILE <= range && clear) tiles.push({ far, tile: [x, y] });
        }
    }
    return tiles.sort((a, b) => a.far - b.far).map((t) => t.tile);
}

/** Whether a drill, from its place, covers the tile the entity `e` stands on. */
export function drillWatches(level, grid, e) {
    const at = cellReader(grid);
    const [x, y] = tileOf(e);
    return (level.entities ?? []).some((d) => d.type === 'drill'
        && coveredTiles(at, tileOf(d), COVERS.drill.range).some((t) => t[0] === x && t[1] === y));
}

/**
 * @param {{level: number, entities?: object[]}} level a map level record
 * @param {object} grid the analyzer's grid (`cells`, `width`, `height`, `origin`)
 * @param {{entries: [number, number][], goals: [number, number][]}} anchors `entries` = doors and landings, `goals` = locations (atlas tiles)
 * @returns {{trap: string, tile: [number, number], gated: string[], free: string[]}[]} one row per cut trap or drill:
 *   the charged tile, the directions of movement into it that cost the arms, and the arrowtraps that kill the trap for an entry
 */
export function sandTrapCuts(level, grid, { entries, goals }) {
    const at = cellReader(grid);
    const key = (x, y) => `${x},${y}`;
    /** The gates of one step, as the analyzer reads them (`regionAtlasAnalyzer.stepCost`). */
    const gatesOf = (u, v, dir) => [u.faces?.[dir], v.faces?.[OPPOSITE[dir]], u.dirs?.[dir], v.dirs?.[dir], v.enter?.[dir]]
        .filter((g) => g !== undefined);
    const flood = (from, blocked, steps) => {
        const seen = new Set([key(...from)]);
        const queue = [from];
        while (queue.length > 0) {
            const [x, y] = queue.pop();
            for (const [dir, [dx, dy]] of Object.entries(STEPS)) {
                const k = key(x + dx, y + dy);
                const v = at(x + dx, y + dy);
                if (blocked.has(k) || seen.has(k) || !v || v.kind === 'wall' || !steps(v, gatesOf(at(x, y), v, dir))) continue;
                seen.add(k);
                queue.push([x + dx, y + dy]);
            }
        }
        return seen;
    };
    const ever = (_v, gates) => !gates.includes(null);
    const unpaid = (v, gates) => PLAIN.has(v.kind) && (v.conditions ?? []).length === 0 && gates.flat().length === 0;
    const entities = level.entities ?? [];
    const buttons = entities.filter((e) => e.type === 'button');
    const reaches = (arrows, x, y) => {
        const [ax, ay] = tileOf(arrows);
        if (ax !== x || ay >= y) return false;
        for (let row = ay + 1; row <= y; row += 1) if (!at(x, row) || at(x, row).kind === 'wall') return false;
        return true;
    };
    const starts = entries.filter((e) => at(...e) && at(...e).kind !== 'wall');
    /** The row of one body charged at one tile, or null where that tile is no cut. */
    const cutAt = (e, [x, y], shootable) => {
        const held = new Set([key(x, y)]);
        const lanes = shootable ? entities.filter((a) => a.type === 'arrowtrap' && reaches(a, x, y)) : [];
        const charged = new Set();
        const spared = new Set();
        const free = new Set();
        for (const entry of starts) {
            if (held.has(key(...entry))) continue;
            const around = flood(entry, held, ever);
            const over = flood(entry, NONE, ever);
            if (![...starts, ...goals].some((a) => over.has(key(...a)) && !around.has(key(...a)))) continue;
            const walk = flood(entry, held, unpaid);
            const arm = lanes.find((a) => {
                const group = buttons.filter((b) => String(b.attrs?.tset) === String(a.attrs?.tset));
                return String(a.attrs?.shoot) === '1' ? group.length === 0 : group.some((b) => walk.has(key(...tileOf(b))));
            });
            if (arm) free.add(`arrowtrap@${arm.x},${arm.y}`);
            for (const [dir, [dx, dy]] of Object.entries(STEPS)) {
                const k = key(x - dx, y - dy);
                if (around.has(k) && ever(null, gatesOf(at(x - dx, y - dy), at(x, y), dir))) (arm ? spared : charged).add(dir);
            }
        }
        if (charged.size + spared.size === 0) return null;
        return { trap: `${e.type}@${e.x},${e.y}`, tile: [x, y], gated: [...charged].filter((d) => !spared.has(d)), free: [...free] };
    };
    const out = [];
    for (const e of entities.filter(isCutBody)) {
        const { range, lanes } = COVERS[e.type];
        for (const tile of coveredTiles(at, tileOf(e), range)) {
            const row = cutAt(e, tile, lanes);
            if (!row) continue;
            out.push(row);
            break;
        }
    }
    return out;
}

/** The grid with each cut's gated steps charged `condition` (`enter[dir]`). A tile that is not plain floor is refused by name. */
export function stampSandTrapCuts(level, grid, cuts, condition) {
    const live = cuts.filter((c) => c.gated.length > 0);
    if (live.length === 0) return grid;
    const cells = grid.cells.slice();
    for (const { trap, tile: [x, y], gated } of live) {
        const i = (y - (grid.origin?.y ?? 0)) * grid.width + (x - (grid.origin?.x ?? 0));
        const cell = cells[i];
        if (cell.kind !== 'open') throw new Error(`sand trap cut: L${level.level} ${trap} stands on a ${cell.kind} cell, not open floor`);
        cells[i] = {
            ...cell, kind: 'directional', labels: [...(cell.labels ?? []), SAND_TRAP_CUT],
            enter: Object.fromEntries(gated.map((dir) => [dir, [condition]])),
        };
    }
    return { ...grid, cells };
}

/**
 * The grid as it was before `stampSandTrapCuts`: the maze worlds play this one. They have no sand traps, and a player walks
 * past their place without a weapon (⚖ the maintainer 2026-12-31, "2A for now": the maze stays as it is there; the logic alone
 * asks for the weapon).
 */
export function withoutSandTrapCuts(grid) {
    if (!grid.cells.some((c) => c.labels?.includes(SAND_TRAP_CUT))) return grid;
    return { ...grid, cells: grid.cells.map((c) => {
        if (!c.labels?.includes(SAND_TRAP_CUT)) return c;
        const { enter: _enter, ...rest } = c;
        return { ...rest, kind: 'open', labels: c.labels.filter((l) => l !== SAND_TRAP_CUT) };
    }) };
}
