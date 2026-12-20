/**
 * ⛓ hammer-phase BULB SHOVE — `BULB_SHOVE` (`SEEDLING_BULB_SHOVE`, ON by default since 2026-12-16; `=0` turns it off): a ladder rung, before BAIT, that shoves the
 * body the ladder would remove into terrain that kills its class with the shield's bump.
 *
 * The witness is the END route survey's step 195 (level 74: collect the Darkshield, then `teleporter@16,144`), staged
 * from the survey's own 0-tick boot view (`fixtures/bulb-shove/survey-step-195-boot.json`, written by
 * `survey-seedling-route.mjs --through=end`; byte-identical to run 46804335823's artifact view). OFF the walk's own
 * press kills `bulb@48,112` on the corridor's one-tile choke, its drop death writes lava there, and the exit refuses
 * on "different connected components". ON the rung drowns the Bulb in the natural lava beside the corridor (nothing
 * written) and the step solves hitless into L75 — the GAME's own line (rules-arc knockback witness,
 * `b-bulldoze-w.route-prefix`: the Bulb drowns on tile (2,8)).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { levelSourceFromAtlas } from './atlasSource.js';
// The carry-OFF rows pin step 195's refusal without the rewind carry (bulb-rewind report §9): held OFF here, so an
// env with `SEEDLING_REWIND_CARRY_DROP_KILL=1` does not move them.
import { withRewindCarryDropKill } from './bulbPlacement.js';
import { l25Sets } from './fidelityL25ApItem.js';
import {
    BULB_SHOVE, BULB_SHOVE_COUNTS, BULB_SHOVE_DEFAULT, bulbShovePool, deriveHazardShove, PROGRAMS, pushesToward,
    resetBulbShoveCounts, shoveInapplicable, withBulbShove,
} from './bulbShove.js';
import { patchedMapDocument } from './seedlingSetPatches.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';
import { twoPassSolve } from './twoPassSolve.js';
// The wand-shot group (⚖ the maintainer 2026-12-16) solves step 195 by the wand window: held OFF in the rows about the Bulb's kill.
import { withWandChaserWindow } from './wandChaserWindow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV = globalThis.process?.env ?? {};
const BOOT = readFileSync(join(HERE, 'fixtures', 'bulb-shove', 'survey-step-195-boot.json'), 'utf8');
const SOURCE = levelSourceFromAtlas(patchedMapDocument(JSON.parse(readFileSync(
    join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'))));
const GOALS = [
    { kind: 'collect-placement', placement: { x: 48, y: 32 } },
    { kind: 'reach-exit', exit: { x: 16, y: 144 } },
];
const BULB = 'bulb@48,112';
/** The GAME page's own level set (the delivered AP set: the Darkshield is an AP item, so the run keeps Shield ×1). */
const DELIVERED = l25Sets(join(HERE, '..', '..', '..')).deliveredSource;

/** Solve step 195; `items` overrides the staged seam items (the control). Returns the replayed walk's facts. */
async function solveStep195(items = null, source = SOURCE) {
    const staging = solveStaging(stagingFromTape(parseTape(BOOT)));
    if (items) staging.seam = { ...staging.seam, items: { ...staging.seam.items, ...items } };
    const makeRun = (persistence) => createRunForStaging({ ...staging, persistence }, source);
    const solved = await twoPassSolve({ makeRun, goals: GOALS, name: 'bulb-shove-step-195', boot: staging.boot,
        persistence: staging.persistence, log: () => {} });
    const run = makeRun(solved.persistence);
    const equipsAt = new Map((solved.out.equips ?? []).map((e) => [e.t, e.slot]));
    let last = null;
    solved.out.perTick.forEach((held, t) => {
        if (equipsAt.has(t)) run.equipNow(equipsAt.get(t));
        const b = run.level === 74 ? run.entities('chasers').find((c) => c.id === BULB) : null;
        if (b) last = { x: b.x, y: b.y, destroy: b.destroy };
        run.advance(held);
    });
    return {
        ticks: solved.out.perTick.length,
        hits: run.playerHits.length,
        deaths: run.playerDeaths.length,
        level: run.level,
        bulbKills: run.chaserKills.filter((k) => k.id === BULB),
        bulbEvents: run.bulbEvents.filter((e) => e.id === BULB),
        last,
    };
}

afterEach(() => resetBulbShoveCounts());

describe('hammer-phase BULB SHOVE — the switch', () => {
    it('ships ON, `SEEDLING_BULB_SHOVE=0` turns it off, and the channel carries the name', () => {
        expect(BULB_SHOVE_DEFAULT).toBe(true);
        expect(BULB_SHOVE.enabled).toBe(ENV.SEEDLING_BULB_SHOVE !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_BULB_SHOVE');
        expect(withBulbShove(true, () => BULB_SHOVE.enabled)).toBe(true);
        expect(withBulbShove(false, () => BULB_SHOVE.enabled)).toBe(false);
    });

    it('the held sets are exactly the facings and the horizontal × vertical diagonals, each once', () => {
        const H = ['left', 'right'], V = ['up', 'down'];
        const want = [...H, ...V].map((k) => [k]).concat(H.flatMap((h) => V.map((v) => [h, v])));
        const key = (p) => [...p].sort().join('+');
        expect(PROGRAMS.map(key).sort()).toEqual(want.map(key).sort());
    });

    it('`shoveInapplicable` names each precondition it refuses (no shield, no knockback, no killing tile near)', () => {
        const world = { walkableTiles: [{ tx: 0, ty: 0, t: 17 }, { tx: 9, ty: 9, t: 16 }] };
        const runAt = (x = 8, y = 8) => ({ world, entities: () => [{ id: 'b@0,0', x, y }] });
        const body = { id: 'b@0,0', tag: 'bulb' };
        const lava = (t) => t === 17;
        expect(shoveInapplicable(runAt(), body, { inventory: {}, knocksBack: true, terrainKills: lava }))
            .toMatch(/holds no shield/);
        expect(shoveInapplicable(runAt(), body, { inventory: { hasShield: true }, knocksBack: false, terrainKills: lava }))
            .toMatch(/ignores `knockback`/);
        expect(shoveInapplicable(runAt(120, 120), body, { inventory: { hasShield: true }, knocksBack: true,
            terrainKills: lava })).toMatch(/no tile within 2/);
        expect(shoveInapplicable(runAt(), body, { inventory: { hasDarkShield: true }, knocksBack: true,
            terrainKills: lava })).toBeNull();
    });
});

describe('hammer-phase SHOVE BOUND — a stopped fork and a preview\'s throw (slice `seedling-hammer-shove-bound`)', () => {
    // One body on tile (0,0), a killing tile beside it, no admitted stance: the rung previews the 8 programs from "here".
    const ID = 'b@0,0';
    const world = { walkableTiles: [{ tx: 0, ty: 0, t: 16 }, { tx: 1, ty: 0, t: 17 }] };
    // the player stands two tiles east of the body: only the three programs that walk west push toward it
    const run = { world, level: 7, ticksCompleted: 0, state: { x: 40, y: 8 }, entities: () => [{ id: ID, x: 8, y: 8 }] };
    const ask = (fork, mayCatch) => deriveHazardShove(run, { id: ID, tag: 'bulb' }, {
        inventory: { hasShield: true }, fork, knocksBack: true, terrainKills: (t) => t === 17,
        corridorFrom: () => true, approach: () => ({ ok: true, keys: [] }), standable: () => false,
        ...(mayCatch ? { mayCatch } : {}),
    });
    /** A fork whose first advance throws what a preview through a door into a level the atlas lacks throws. */
    const throwingFork = () => ({ world: { tileWrites: new Map() }, ledger: () => [], entities: () => [{ id: ID, x: 8, y: 8 }],
        advance: () => { throw new Error('seedling atlas has no level 39 (it has 2 levels)'); } });

    it('a null fork (the deadline tripped) ends the rung as a deadline at once, not as a refused program', () => {
        let forks = 0;
        const out = ask(() => { forks += 1; return null; }, () => true);
        expect(out).toMatchObject({ keys: null, deadline: true });
        expect(out.why).toMatch(/^the deadline: a fork stopped after 0 preview\(s\) of b@0,0$/);
        expect(forks).toBe(1);
        expect(BULB_SHOVE_COUNTS.deadline).toBe(1);
    });

    it('a throw inside a preview refuses that program with its text, and is counted', () => {
        const out = ask(throwingFork, () => true);
        expect(out.keys).toBeNull();
        expect(out.deadline).toBeUndefined();
        expect(out.why).toContain('here [left] the preview threw (Error: seedling atlas has no level 39 (it has 2 levels))');
        expect(BULB_SHOVE_COUNTS.threw).toBe(3);
        expect(BULB_SHOVE_COUNTS.previews).toBe(3);
        expect(BULB_SHOVE_COUNTS.ruledOut).toBe(PROGRAMS.length - 3);
        expect(out.why).toContain('here [right, up, down, right+up, right+down] walk away from b@0,0: not previewed');
    });

    it('a throw the caller marks as its deadline or a stop (`mayCatch` false) goes through, as with no `mayCatch`', () => {
        expect(() => ask(throwingFork, () => false)).toThrow(/no level 39/);
        expect(() => ask(throwingFork, null)).toThrow(/no level 39/);
        expect(BULB_SHOVE_COUNTS.threw).toBe(0);
    });
});

describe('hammer-phase SHOVE BOUND — what is not previewed, and the pool', () => {
    const ID = 'b@0,0';
    const body = { x: 8, y: 8 };

    it('(a) a program is previewed only when it walks the player toward the body (a positive dot product)', () => {
        // from two tiles east: the three programs that walk west; from straight above: the three that walk down
        const toward = (fx, fy) => PROGRAMS.filter((p) => pushesToward(p, fx, fy, body)).map((p) => p.join('+'));
        expect(toward(40, 8)).toEqual(['left', 'left+up', 'left+down']);
        expect(toward(8, -24)).toEqual(['down', 'left+down', 'right+down']);
        // a diagonal stance: the facing pair and the diagonal between them
        expect(toward(40, 40)).toEqual(['left', 'up', 'left+up']);
        // on the body itself the direction is unknown: nothing is ruled out
        expect(toward(8, 8)).toHaveLength(PROGRAMS.length);
    });

    /** A fake fork: `hitOnApproach` = the approach's walk takes a hit; every advance after it throws (counted). */
    function fakeAsk({ hitOnApproach }) {
        const world = { walkableTiles: [{ tx: 0, ty: 0, t: 16 }, { tx: 1, ty: 0, t: 17 }, { tx: 2, ty: 0, t: 16 }] };
        const run = { world, level: 7, ticksCompleted: 0, state: { x: 104, y: 104 }, entities: () => [{ id: ID, x: 8, y: 8 }] };
        let forks = 0;
        const fork = () => {
            forks += 1;
            const hits = [];
            return { world: { tileWrites: new Map() }, transitions: [], ledger: (k) => (k === 'playerHits' ? hits : []),
                entities: () => [{ id: ID, x: 8, y: 8 }], hits,
                advance: () => { throw new Error('preview advance'); } };
        };
        const out = deriveHazardShove(run, { id: ID, tag: 'bulb' }, {
            inventory: { hasShield: true }, fork, knocksBack: true, terrainKills: (t) => t === 17,
            corridorFrom: () => true, mayCatch: () => true,
            // only tile (2,0) is a stance; the approach walks there, hit or clean
            standable: (x, y) => x === 40 && y === 8,
            approach: (f) => { if (hitOnApproach) f.hits.push({ t: 1 }); return { ok: true, keys: [new Set(['left'])] }; },
        });
        return { out, forks };
    }

    it('a stance whose approach took a hit previews none of its programs; a clean one runs its first program on the approach\'s own fork', () => {
        // "here" is (104,104), south-east of the body: left, up and left+up walk toward it (3 forks)
        const hit = fakeAsk({ hitOnApproach: true });
        expect(hit.out.why).toContain('stance (40,8): took a hit on the approach (no program previewed)');
        expect(hit.forks).toBe(3 + 1);
        expect(BULB_SHOVE_COUNTS.stancesRefused).toBe(1);
        expect(BULB_SHOVE_COUNTS.previews).toBe(3);
        resetBulbShoveCounts();
        // clean: the stance's 3 westward programs are previewed, the first on the approach fork (3 + 1 + 2 forks)
        const clean = fakeAsk({ hitOnApproach: false });
        expect(clean.forks).toBe(3 + 1 + 2);
        expect(BULB_SHOVE_COUNTS.previews).toBe(6);
        expect(BULB_SHOVE_COUNTS.ruledOut).toBe(10);
    });

    it('(c) the pool is the share of the units left at the first ask, floored; no deadline or no share: uncapped', () => {
        expect(BULB_SHOVE.share).toBe(0.2);
        expect(bulbShovePool(2511)).toBe(502);
        expect(bulbShovePool(636)).toBe(127);
        expect(bulbShovePool(null)).toBeNull();
        const was = BULB_SHOVE.share;
        BULB_SHOVE.share = null;
        try { expect(bulbShovePool(2511)).toBeNull(); } finally { BULB_SHOVE.share = was; }
    });
});

describe('hammer-phase BULB SHOVE — survey step 195 (L74, the Darkshield then teleporter@16,144)', () => {
    it('OFF: the walk kills the Bulb on the corridor and the exit refuses on the separated components', async () => {
        await expect(withWandChaserWindow(false, () => withRewindCarryDropKill(false, () => withBulbShove(false, () => solveStep195()))))
            .rejects.toThrow(/no corridor for goal reach-exit toward \(24,136\) in level 74\. .*no walkable tile path in level 74 from tile \(4,6\) to \(1,8\)\. The two are in different connected components/);
        expect(BULB_SHOVE_COUNTS.asked).toBe(0);
    });

    it('OFF, the wand window ON: one wand shot opens the Bulb\'s window and the walk passes it, 416 t hitless into L75', async () => {
        const out = await withRewindCarryDropKill(false, () => withBulbShove(false, () => withWandChaserWindow(true, () => solveStep195())));
        expect(out).toMatchObject({ ticks: 416, hits: 0, deaths: 0, level: 75 });
        // its own shield contact kills it after the pass (no press does), and the exit is still reached
        expect(out.bulbKills.map((k) => [k.t, k.by])).toEqual([[385, 'shield']]);
        expect(BULB_SHOVE_COUNTS.asked).toBe(0);
    });

    it('ON: the shield bump drowns the Bulb in the lava beside the corridor (nothing written), solved hitless into L75', async () => {
        const out = await withBulbShove(true, () => solveStep195());
        expect(out).toMatchObject({ ticks: 403, hits: 0, deaths: 0, level: 75 });
        // a terrain death: no kill row, no drop, no lava written (`Enemy.update`'s switch, `Enemy.as:84-89`)
        expect(out.bulbKills).toEqual([]);
        expect(out.bulbEvents).toEqual([]);
        expect(out.last.destroy).toBe(true);
        // the GAME's tile: the witness tape drowns it at (35.8,131.7), tile (2,8)
        expect([Math.floor(out.last.x / 16), Math.floor(out.last.y / 16)]).toEqual([2, 8]);
        expect(BULB_SHOVE_COUNTS.driven).toBe(1);
        expect(BULB_SHOVE_COUNTS.rows.at(-1)).toMatchObject({ id: BULB, program: 'left+down',
            stance: { x: 72, y: 104 }, ticks: 80, outcome: 'drowned, nothing written' });
    });

    it('ON, on the game page\'s delivered set (Shield ×1 only): the same shove from (72,88), 368 t hitless — GAME YES ×2 (report §6)', async () => {
        await expect(withWandChaserWindow(false, () => withRewindCarryDropKill(false, () => withBulbShove(false, () => solveStep195(null, DELIVERED)))))
            .rejects.toThrow(/no walkable tile path in level 74 from tile \(4,6\) to \(1,9\)/);
        resetBulbShoveCounts();
        const out = await withBulbShove(true, () => solveStep195(null, DELIVERED));
        expect(out).toMatchObject({ ticks: 368, hits: 0, deaths: 0, level: 75, bulbKills: [], bulbEvents: [] });
        // the game drowns it at (37.0,133.0) on both pages (`botMobiles`, one decimal)
        expect([out.last.x.toFixed(1), out.last.y.toFixed(1), out.last.destroy]).toEqual(['37.0', '133.0', true]);
        expect(BULB_SHOVE_COUNTS.rows.at(-1)).toMatchObject({ id: BULB, program: 'left+down',
            stance: { x: 72, y: 88 }, ticks: 94, outcome: 'drowned, nothing written' });
    });

    it('control: with no shield staged (the pickup then grants Shield ×1) every shove is hit, nothing is kept, and the step refuses as OFF', async () => {
        const noShield = { hasShield: false, hasDarkShield: false };
        const off = await withWandChaserWindow(false, () => withRewindCarryDropKill(false,
            () => withBulbShove(false, () => solveStep195(noShield).then(() => null, (e) => e.message))));
        resetBulbShoveCounts();
        const on = await withWandChaserWindow(false, () => withRewindCarryDropKill(false,
            () => withBulbShove(true, () => solveStep195(noShield).then(() => null, (e) => e.message))));
        expect(off).toMatch(/no walkable tile path in level 74/);
        expect(on).toBe(off);
        expect(BULB_SHOVE_COUNTS.asked).toBeGreaterThan(0);
        expect(BULB_SHOVE_COUNTS.kept).toBe(0);
        expect(BULB_SHOVE_COUNTS.driven).toBe(0);
    });
});
