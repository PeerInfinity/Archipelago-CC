/**
 * rules-l8-weapon — **A LIVE SAND TRAP THAT FILLS THE ONLY WAY COSTS A WEAPON, FROM THE SIDE THAT HAS NO OTHER KILL.**
 * ⚖ the maintainer 2026-12-31: "In L8, the player can simply kill the sand traps with the sword. If items were randomized, the
 * player might not have gotten the sword from the normal location. The rules should say that getting from L8 to L7 needs
 * a weapon, even though going the other way doesn't."
 *
 * ── THE BODY ──────────────────────────────────────────────────────────────────────────────────────────────────────────
 * `Enemies/SandTrap.as`: a 16 x 16 hitbox centred on its tile, no speed, an empty `knockback`. Touching it is an ordinary
 * hit, which the logic never expects. It sets no `onlyHitBy`, `canHit` or `hitByFire`, so it dies to `Enemy.hit` three
 * times over like any counted body: the arms are the kill locks' own (`OV.KILL_ARM_CONDITION`), passed in.
 *
 * ── THE CUT ───────────────────────────────────────────────────────────────────────────────────────────────────────────
 * With the trap's tile taken out, the cells a player may ever stand on (every kind but `wall`) fall into sides. The tile
 * is a cut when two or more sides hold an anchor (a door, a landing, a location). A trap one can walk round is no cut and
 * is left alone.
 *
 * ── THE FREE KILL ─────────────────────────────────────────────────────────────────────────────────────────────────────
 * An `arrowtrap` shoots straight down (`Puzzlements/ArrowTrap.as:58-60`) and an arrow is `Enemy.hit` on every enemy it
 * overlaps (`Projectiles/Arrow.as:52`). So a side kills the trap with no item when the trap stands in the lane (the cells
 * below the arrowtrap down to the first wall) of one that always shoots (`shoot` 1, and no button could silence it), or
 * whose `button` that side reaches over cells with no gate. Game-witnessed on L8 from its north side (`f4-l8-sandtraps`).
 *
 * ── THE CHARGE ────────────────────────────────────────────────────────────────────────────────────────────────────────
 * Each step INTO the trap's tile from a side with no free kill takes the arms as an `enter` gate. Steps from the other
 * side, and every step off the tile, stay as they were. Pure; no level literal.
 */
const STEPS = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
const UNGATED = new Set(['open', 'directional']);
const TILE = 16;
const tileOf = (e) => [Math.floor(Number(e.x) / TILE), Math.floor(Number(e.y) / TILE)];

/**
 * @param {{level: number, entities?: object[]}} level a map level record
 * @param {object} grid the analyzer's grid (`cells`, `width`, `height`, `origin`)
 * @param {[number, number][]} anchors the doors, landings and locations (atlas tiles)
 * @returns {{trap: string, tile: [number, number], sides: {dirs: string[], free: string|null}[], gated: string[]}[]} one row per cut trap;
 *   `dirs` = the directions of movement that step into the tile from that side, `free` = the arrowtrap that kills for it
 */
export function sandTrapCuts(level, grid, anchors) {
    const ox = grid.origin?.x ?? 0;
    const oy = grid.origin?.y ?? 0;
    const at = (x, y) => (x < ox || y < oy || x >= ox + grid.width || y >= oy + grid.height
        ? null : grid.cells[(y - oy) * grid.width + (x - ox)]);
    const key = (x, y) => `${x},${y}`;
    const flood = (from, blocked, enterable) => {
        const seen = new Set([key(...from)]);
        const queue = [from];
        while (queue.length > 0) {
            const [x, y] = queue.pop();
            for (const [dx, dy] of Object.values(STEPS)) {
                const k = key(x + dx, y + dy);
                const cell = at(x + dx, y + dy);
                if (k === blocked || seen.has(k) || !cell || !enterable(cell)) continue;
                seen.add(k);
                queue.push([x + dx, y + dy]);
            }
        }
        return seen;
    };
    const entities = level.entities ?? [];
    const buttons = entities.filter((e) => e.type === 'button');
    const reaches = (trap, x, y) => {
        const [ax, ay] = tileOf(trap);
        if (ax !== x || ay >= y) return false;
        for (let row = ay + 1; row <= y; row += 1) if (!at(x, row) || at(x, row).kind === 'wall') return false;
        return true;
    };
    const out = [];
    for (const e of entities.filter((b) => b.type === 'sandtrap')) {
        const [x, y] = tileOf(e);
        const self = key(x, y);
        const sides = [];
        for (const [dir, [dx, dy]] of Object.entries(STEPS)) {
            const from = [x - dx, y - dy];
            const cell = at(...from);
            if (!cell || cell.kind === 'wall') continue;
            const known = sides.find((s) => s.cells.has(key(...from)));
            if (known) { known.dirs.push(dir); known.starts.push(from); continue; }
            sides.push({ dirs: [dir], starts: [from], cells: flood(from, self, (c) => c.kind !== 'wall') });
        }
        if (sides.filter((s) => anchors.some((a) => s.cells.has(key(...a)))).length < 2) continue;
        const lanes = entities.filter((a) => a.type === 'arrowtrap' && reaches(a, x, y));
        const rows = sides.map(({ dirs, starts }) => {
            const walk = starts.map((s) => flood(s, self, (c) => UNGATED.has(c.kind) && (c.conditions ?? []).length === 0));
            const arm = lanes.find((a) => {
                const group = buttons.filter((b) => String(b.attrs?.tset) === String(a.attrs?.tset));
                return String(a.attrs?.shoot) === '1'
                    ? group.length === 0
                    : group.some((b) => walk.every((w) => w.has(key(...tileOf(b)))));
            });
            return { dirs, free: arm ? `arrowtrap@${arm.x},${arm.y}` : null };
        });
        const gated = rows.filter((r) => !r.free).flatMap((r) => r.dirs);
        out.push({ trap: `sandtrap@${e.x},${e.y}`, tile: [x, y], sides: rows, gated });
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
        if (!UNGATED.has(cell.kind)) throw new Error(`sand trap cut: L${level.level} ${trap} stands on a ${cell.kind} cell, not open floor`);
        const enter = { ...(cell.enter ?? {}) };
        for (const dir of gated) {
            if (enter[dir] === null) continue;
            const prior = enter[dir] === undefined ? [] : [].concat(enter[dir]);
            enter[dir] = [...prior, condition];
        }
        cells[i] = { ...cell, kind: 'directional', labels: [...(cell.labels ?? []), 'sand trap cut'], enter };
    }
    return { ...grid, cells };
}
