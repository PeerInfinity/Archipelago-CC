/**
 * ⛓⛓ rules-axe-arc-build — the spin-direction rule's unit rows (`seedlingAxeArcGates.js`), on FIXTURES: a one-tile
 * corridor running under an axe's hub, with a stub certificate standing for the walk, so each clause of the rule is
 * driven alone (with-spin pass, against-spin gate, dash cost, both-blocked not gated). One ENGINE row then walks the
 * certificate on the delivered map's L61 axe B (the scout's GAME NO walking / GAME YES dashing row).
 */
import { describe, expect, it } from 'vitest';
import {
    axeArcCensus, axeArcGatesOf, stampAxeArcGates, walkCertificate, dirOfStep, SWORD_DASH, axesOf,
} from './seedlingAxeArcGates.js';

const W = 11;
// row 0: walls with the hub in the middle; row 1: the corridor; row 2: walls. Atlas origin (0, 0).
const corridorGrid = () => ({
    width: W, height: 3, origin: { x: 0, y: 0 },
    cells: Array.from({ length: W * 3 }, (_, i) => ({ kind: Math.floor(i / W) === 1 ? 'open' : 'wall', conditions: [] })),
});
const hubLevel = (rate) => ({ level: 900, entities: [{ type: 'spinningaxe', x: 5 * 16, y: 0, attrs: { rate: String(rate), colortype: '0' } }] });
/** a stub certificate: which way the corridor runs decides it (`east`/`west`: walk; `dash`: under the chain). */
const stub = ({ east, west, dashEast = false, dashWest = false }) => {
    const calls = [];
    const certify = ({ cells, dash }) => {
        const goesEast = cells.at(-1)[0] > cells[0][0];
        calls.push({ goesEast, dash });
        const ok = dash ? (goesEast ? dashEast : dashWest) : (goesEast ? east : west);
        return { members: 10, crossed: 10, clean: ok ? 1 : 0, cleanStalls: ok ? [0] : [] };
    };
    return { certify, calls };
};
const censusOf = (rate, s) => axeArcCensus({ level: hubLevel(rate), grid: corridorGrid(), certify: s.certify });

describe('seedlingAxeArcGates — the census on a fixture corridor', () => {
    it('finds the sweep zone under the hub and ONE transit, and names the spin relation from the rate sign', () => {
        const rows = censusOf(6, stub({ east: true, west: true }));
        expect(rows).toHaveLength(1);
        const [row] = rows;
        expect(row.zone.length).toBeGreaterThan(0);
        expect(row.zone.every(([, y]) => y === 1)).toBe(true);
        expect(row.transits).toHaveLength(1);
        const t = row.transits[0];
        // rate > 0 turns the blade counter-clockwise on screen (y down); under the hub, walking EAST sweeps clockwise
        // about it… measured as a negative atan2 sweep, i.e. WITH the blade (`blade = -sign(rate)`).
        const east = Object.values(t.dirs).find((v) => v.corridors[0].cells.at(-1)[0] > v.corridors[0].cells[0][0]);
        const west = Object.values(t.dirs).find((v) => v !== east);
        expect(east.corridors[0].relative).toBe('with');
        expect(west.corridors[0].relative).toBe('against');
        // the reverse rate flips the relation
        const flipped = censusOf(-6, stub({ east: true, west: true }))[0].transits[0];
        const eastF = Object.values(flipped.dirs).find((v) => v.corridors[0].cells.at(-1)[0] > v.corridors[0].cells[0][0]);
        expect(eastF.corridors[0].relative).toBe('against');
    });
});

describe('seedlingAxeArcGates — the rule, clause by clause', () => {
    it('WITH-SPIN PASS: both directions have a hitless member → nothing gated, the grid unchanged', () => {
        const s = stub({ east: true, west: true });
        const { gates, reported } = axeArcGatesOf(censusOf(6, s));
        expect(gates).toEqual([]);
        expect(reported).toEqual([]);
        const g = corridorGrid();
        expect(stampAxeArcGates(g, gates)).toBe(g);
        expect(s.calls.some((c) => c.dash)).toBe(false); // the dash is asked only of a directional block
    });

    it('AGAINST-SPIN GATE: west blocked, east passes, no dash → every west step is `enter.W = null` on a directional cell', () => {
        const s = stub({ east: true, west: false });
        const rows = censusOf(6, s);
        const { gates, reported } = axeArcGatesOf(rows);
        expect(reported).toEqual([]);
        expect(gates.length).toBeGreaterThan(0);
        expect(gates.every((g) => g.dir === 'W' && g.cost === null)).toBe(true);
        expect(s.calls.filter((c) => c.dash).length).toBeGreaterThan(0); // the dash chain was asked, and failed
        const out = stampAxeArcGates(corridorGrid(), gates);
        for (const g of gates) {
            const c = out.cells[g.tile[1] * W + g.tile[0]];
            expect(c.kind).toBe('directional');
            expect(c.enter.W).toBeNull();
            expect(c.enter.E).toBeUndefined(); // the passable direction is untouched
        }
        // the gated tiles are exactly the west corridor's steps after its first cell
        const west = Object.values(rows[0].transits[0].dirs).find((v) => v.verdict === 'blocked');
        const steps = west.corridors[0].cells.slice(1).map((c, i) => `${c}|${dirOfStep(west.corridors[0].cells[i], c)}`);
        expect(gates.map((g) => `${g.tile}|${g.dir}`).sort()).toEqual([...steps].sort());
    });

    it('DASH COST: west blocked walking but hitless under the sword dash chain → the gate costs Sword | Ghost Sword', () => {
        const { gates } = axeArcGatesOf(censusOf(6, stub({ east: true, west: false, dashWest: true })));
        expect(gates.length).toBeGreaterThan(0);
        expect(gates.every((g) => g.dir === 'W' && g.cost === SWORD_DASH)).toBe(true);
        const out = stampAxeArcGates(corridorGrid(), gates);
        const c = out.cells[gates[0].tile[1] * W + gates[0].tile[0]];
        expect(c.enter.W).toEqual([SWORD_DASH]);
    });

    it('BOTH BLOCKED: no direction passes → REPORTED, not gated (the walker family is not exhaustive there)', () => {
        const s = stub({ east: false, west: false, dashEast: true, dashWest: true });
        const { gates, reported } = axeArcGatesOf(censusOf(6, s));
        expect(gates).toEqual([]);
        expect(reported).toHaveLength(1);
        expect(reported[0].why).toMatch(/both directions blocked/);
        expect(s.calls.some((c) => c.dash)).toBe(false);
    });

    it('a gate already `null` on a cell stays `null`; a cost is ANDed after an existing one', () => {
        const g = corridorGrid();
        g.cells[W + 4] = { kind: 'directional', conditions: [], enter: { W: [{ flag: 'canSwim' }] } };
        const out = stampAxeArcGates(g, [{ tile: [4, 1], dir: 'W', cost: SWORD_DASH }, { tile: [4, 1], dir: 'E', cost: null }]);
        expect(out.cells[W + 4].enter.W).toEqual([{ flag: 'canSwim' }, SWORD_DASH]);
        expect(out.cells[W + 4].enter.E).toBeNull();
        const twice = stampAxeArcGates(out, [{ tile: [4, 1], dir: 'E', cost: SWORD_DASH }]);
        expect(twice.cells[W + 4].enter.E).toBeNull();
    });
});

describe('seedlingAxeArcGates — the ENGINE certificate (L61 axe B, the scout\'s row 2)', async () => {
    const { createRunForStaging } = await import('../../frontend/modules/seedlingDemo/tapeRunner.js');
    const { bootStaging } = await import('../../frontend/modules/seedlingDemo/procgenOracle.js');
    const { atlasLevelSource } = await import('../../frontend/modules/seedlingDemo/levelSource.js');
    const certify = walkCertificate({ createRunForStaging, bootStaging, levelSource: atlasLevelSource() });
    const level = atlasLevelSource().level?.(61) ?? null;
    const axe = { id: 'spinningaxe@160,80', cx: 168, cy: 88, rate: 7 };
    // the census's corridor west out of the L63 door's pocket: lead-in (13,6), then (12,6) … (8,6)
    const west = [[13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 6]];
    it('the L61 entity reads as the hub the census uses', () => {
        if (level) expect(axesOf(level).find((a) => a.id === axe.id)).toMatchObject({ cx: 168, cy: 88, rate: 7 });
    });
    it('west (against the spin) has no hitless member at walk speed, and one under the sword dash chain every 8 ticks', () => {
        expect(certify({ level: 61, axe, cells: west, dash: null }).clean).toBe(0);
        expect(certify({ level: 61, axe, cells: west, dash: { every: 8 } }).clean).toBeGreaterThan(0);
    }, 120_000);
    it('east (with the spin) has a hitless member at walk speed', () => {
        expect(certify({ level: 61, axe, cells: [[7, 6], [8, 6], [9, 6], [10, 6], [11, 6], [12, 6]], dash: null }).clean).toBeGreaterThan(0);
    }, 120_000);
});
