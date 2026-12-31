/**
 * ⛓ SEEDLING FIDELITY TRAPHITS, the solver's half — a segment whose own drive is killed by a lava trap is refused on that tick
 * with `CONTACT_FIDELITY.lavaTrapTongue` ON (`solverBot.refuseDriveDeath`'s narrow form; `DRIVE_DEATH_REFUSED` stays OFF).
 * No solve walks into a trap by itself, so the run handed to the solver plays forced keys, whatever it is asked, until a death.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { withContactFidelity } from './contactFidelity.js';
import { LAVATRAP_FERRY } from './lavaTrapFerry.js';
import { atlasLevelSource } from './levelSource.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { DRIVE_DEATH_REFUSED_COUNTS, resetDriveDeathRefusedCounts, withDriveDeathRefused } from './solverBot.js';
import { createRunForStaging } from './tapeRunner.js';
import { twoPassSolve } from './twoPassSolve.js';

const FX = JSON.parse(readFileSync(new URL('./fixtures/lavatrap-wand/boots.json', import.meta.url), 'utf8'));
const SRC = atlasLevelSource();
const TRAP_77 = { level: 77, x: 69, y: 171, keys: ['right', 'down'] };
const TRAP_78 = { level: 78, x: 220, y: 56, keys: ['left'] };
const LAVA_77 = { level: 77, x: 16, y: 32, keys: ['down'] };

/** The solve towards the room's exit; what it said, the refusals counted, and every death its runs had. */
async function forced(at, { ferry = false, ...rest }) {
    // LAVATRAP_FERRY (ON by default) refuses at a trap's reach, before the death these rows are about: they set it OFF
    const was = LAVATRAP_FERRY.enabled;
    LAVATRAP_FERRY.enabled = ferry;
    try { return await forcedRun(at, rest); } finally { LAVATRAP_FERRY.enabled = was; }
}

async function forcedRun({ level, x, y, keys }, { key, broad = false }) {
    const staging = { ...structuredClone(FX.staging), boot: { level, x, y } };
    const died = [];
    const makeRun = (persistence) => {
        const run = createRunForStaging({ ...staging, persistence }, SRC, { capabilities: P4G_CAPABILITIES });
        const { advance } = run;
        return Object.create(run, { advance: { value(held) {
            const before = run.ledger('playerDeaths').length;
            const out = advance.call(run, before === 0 ? new Set(keys) : held);
            died.push(...run.ledger('playerDeaths').slice(before).map((d) => d.source));
            return out;
        } } });
    };
    resetDriveDeathRefusedCounts();
    const message = await withContactFidelity({ lavaTrapTongue: key }, () => withDriveDeathRefused(broad, async () => {
        try {
            await twoPassSolve({ makeRun, goals: [{ kind: 'reach-exit', exit: FX.rooms[level].exit }], name: 'forced',
                boot: staging.boot, persistence: staging.persistence, log: () => {} });
            return null;
        } catch (e) {
            return String(e.message);
        }
    }));
    return { message, died, refused: DRIVE_DEATH_REFUSED_COUNTS.rows.map((r) => [r.t, r.level, r.source, r.id]) };
}

describe('TRAPHITS — a lava trap\'s kill on the segment\'s own drive', () => {
    it.each([['L77', TRAP_77, 'lavatrap@96,192'], ['L78', TRAP_78, 'lavatrap@144,48']])(
        '%s: ON every such death is refused on its tick, by name', async (_, at, id) => {
            const r = await forced(at, { key: true });
            expect(r.refused.length).toBeGreaterThan(0);
            for (const row of r.refused) expect(row.slice(1)).toEqual([at.level, 'lavatrap', id]);
            expect(r.died).toEqual(r.refused.map(() => 'lavatrap'));
            expect(r.message).toMatch(/the player DIED at run t\d+ in level/);
        }, 60000);
    it.each([['L77', TRAP_77, 'lavatrap@96,192'], ['L78', TRAP_78, 'lavatrap@144,48']])(
        '%s: with LAVATRAP_FERRY (the default) the trap\'s reach is refused before it kills: no death at all', async (_, at, id) => {
            const r = await forced(at, { key: true, ferry: true });
            expect(r.died).toEqual([]);
            expect(r.refused).toEqual([]);
            expect(r.message).toContain(`lavatrap:${id} (a lava trap's reach`);
        }, 60000);
    it('OFF nothing is asked', async () => {
        const r = await forced(TRAP_77, { key: false });
        expect(r.refused).toEqual([]);
        expect(r.message).not.toMatch(/the player DIED/);
    }, 60000);
    it('a death by lava: ON the narrow form leaves it alone; the switch\'s own form refuses it', async () => {
        const narrow = await forced(LAVA_77, { key: true });
        expect(narrow.died).toContain('lava');
        expect(narrow.refused).toEqual([]);
        const broad = await forced(LAVA_77, { key: true, broad: true });
        expect(broad.refused.length).toBeGreaterThan(0);
        expect(new Set(broad.refused.map((r) => r[2]))).toEqual(new Set(['lava']));
    }, 60000);
});
