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
 */
const STEPS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
const OPPOSITE = Object.freeze({ N: 'S', S: 'N', E: 'W', W: 'E' });
const PLAIN = new Set(['open', 'directional']);
const TILE = 16;
/** The label a charged cell carries; `withoutSandTrapCuts` finds it by this. */
export const SAND_TRAP_CUT = 'sand trap cut';
const tileOf = (e) => [Math.floor(Number(e.x) / TILE), Math.floor(Number(e.y) / TILE)];

/**
 * @param {{level: number, entities?: object[]}} level a map level record
 * @param {object} grid the analyzer's grid (`cells`, `width`, `height`, `origin`)
 * @param {{entries: [number, number][], goals: [number, number][]}} anchors `entries` = doors and landings, `goals` = locations (atlas tiles)
 * @returns {{trap: string, tile: [number, number], gated: string[], free: string[]}[]} one row per cut trap: the directions
 *   of movement into its tile that cost the arms, and the arrowtraps that kill it for an entry
 */
export function sandTrapCuts(level, grid, { entries, goals }) {
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const at = (x, y) => (x < ox || y < oy || x >= ox + grid.width || y >= oy + grid.height
        ? null : grid.cells[(y - oy) * grid.width + (x - ox)]);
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
                if (k === blocked || seen.has(k) || !v || v.kind === 'wall' || !steps(v, gatesOf(at(x, y), v, dir))) continue;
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
    const out = [];
    for (const e of entities.filter((b) => b.type === 'sandtrap')) {
        const [x, y] = tileOf(e);
        const self = key(x, y);
        const lanes = entities.filter((a) => a.type === 'arrowtrap' && reaches(a, x, y));
        const charged = new Set();
        const spared = new Set();
        const free = new Set();
        for (const entry of starts) {
            if (key(...entry) === self) continue;
            const around = flood(entry, self, ever);
            const over = flood(entry, null, ever);
            if (![...starts, ...goals].some((a) => over.has(key(...a)) && !around.has(key(...a)))) continue;
            const walk = flood(entry, self, unpaid);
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
        if (charged.size + spared.size === 0) continue;
        out.push({ trap: `sandtrap@${e.x},${e.y}`, tile: [x, y], gated: [...charged].filter((d) => !spared.has(d)), free: [...free] });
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
