/**
 * axe-arc-gates — the RULE SKETCH of slice rules-axe-arc-scout (NOT WIRED: a scratch copy of
 * `make-seedling-playthrough-rules.mjs` imports this to measure the effect; nothing on main does).
 *
 * ⚖ Robert 2026-11-28: "The hammer is intended to block travel in that direction. … we need to take into account
 * which direction the hammer is spinning, when the path forces the player through its arc."
 *
 * THE RULE (general; every input is read off the map, the axe ctor and the producer's grid — no level literal):
 *   1. Z, the axe's SWEEP ZONE: passable cells (hub cell excluded) on which no standing point is out of the blade's
 *      reach (`spinningAxe.axeCanReach` on `playerBoxAt`; 32 px blade + the 12x12 hub rect, `SpinningAxe.as:19-20`).
 *   2. TRANSITS: two no-lava safe components (passable − Z) that touch one Z component and are not otherwise joined.
 *      The corridor is the BFS cell path through Z.
 *   3. THE CERTIFICATE, per direction: the doorstep-stall family s = 0 … 360/|rate| − 1 walked down the corridor on
 *      `levelRun` with the axe billed (the axePricedCrossing certificate's family). 0 hitless members ⇒ BLOCKED.
 *      (Here read from the census's `census.json`; in the producer it is computed in-process by the same walker.)
 *   4. GATE: a direction is gated only when it is blocked AND the reverse has a hitless member (the direction is what
 *      decides it); each corridor step u→v of the blocked direction sets `v.enter[d] = null` (the analyzer's one-step
 *      entry gate; an `open` cell becomes `directional`, since `findComponents` floods `open` cells only), except a step that a passable corridor of the same axe also takes in the same direction. The
 *      analyzer then finds any lava/water detour itself (lava cells already cost `hasDarkSuit`).
 *   5. DASH: a direction blocked at walk speed whose corridors have a hitless member under the sword's dash chain
 *      (`Player.as:782-789`) costs `hasSword | hasGhostSword` instead of `null`.
 *   Every corridor of a direction is certified (Yen-style closure in the census), so a gated step is one no certified
 *   passable corridor takes. Both directions blocked ⇒ not gated, reported (the walker family is not exhaustive).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CENSUS = JSON.parse(readFileSync(join(HERE, '..', 'census.json'), 'utf8'));
// the dash certificate's output: a direction blocked at walk speed with a hitless DASH member (`emit-dash-tapes.mjs`)
const DASH = JSON.parse(readFileSync(join(HERE, '..', 'tapes-dash', 'index.json'), 'utf8'));
const dashPasses = (level, axe, dir) => DASH.some((r) => r.level === level && r.axe === axe && r.dir === dir && r.kind === 'dash-yes');
/** `Player.as:782`: the dash is the sword's double press — Sword or Ghost Sword. */
const SWORD_DASH = { any: [{ flag: 'hasSword' }, { flag: 'hasGhostSword' }] };
const DIR_OF = (u, v) => (v[0] > u[0] ? 'E' : v[0] < u[0] ? 'W' : v[1] > u[1] ? 'S' : 'N');

/** The gates for one level: [{tile:[x,y], dir, axe, transit}] */
export function axeArcGatesFor(levelNo) {
    const gates = [];
    for (const row of CENSUS.filter((r) => r.level === levelNo)) {
        // steps some PASSABLE corridor of this axe takes, per direction of travel: never gated
        const passSteps = new Set();
        for (const t of row.transits) for (const v of Object.values(t.dirs)) for (const c of v.corridors) if (c.clean > 0) {
            for (let i = 1; i < c.cells.length; i++) passSteps.add(`${c.cells[i]}|${DIR_OF(c.cells[i - 1], c.cells[i])}`);
        }
        for (const t of row.transits) {
            for (const [name, other] of [['A->B', 'B->A'], ['B->A', 'A->B']]) {
                const v = t.dirs[name];
                if (v.verdict !== 'blocked' || t.dirs[other].verdict !== 'passable') continue; // only a DIRECTIONAL verdict gates
                for (const c of v.corridors) for (let i = 1; i < c.cells.length; i++) {
                    const d = DIR_OF(c.cells[i - 1], c.cells[i]);
                    if (passSteps.has(`${c.cells[i]}|${d}`)) continue;
                    gates.push({ tile: c.cells[i], dir: d, axe: row.axe.id, transit: `${t.A.tile}<->${t.B.tile} ${name}`,
                        cost: dashPasses(row.level, row.axe.id, name) ? SWORD_DASH : null });
                }
            }
        }
    }
    return gates;
}

export function stampAxeArcGates(level, grid) {
    const gates = axeArcGatesFor(level.level);
    if (!gates.length) return grid;
    const cells = grid.cells.slice();
    for (const g of gates) {
        const i = (g.tile[1] - (grid.origin?.y ?? 0)) * grid.width + (g.tile[0] - (grid.origin?.x ?? 0));
        const c = cells[i];
        cells[i] = { ...c, kind: c.kind === 'open' ? 'directional' : c.kind, labels: [...(c.labels ?? []), 'axe arc'], enter: { ...(c.enter ?? {}), [g.dir]: g.cost === null || c.enter?.[g.dir] === null ? null : [...(c.enter?.[g.dir] ?? []), g.cost] } };
    }
    return { ...grid, cells };
}
