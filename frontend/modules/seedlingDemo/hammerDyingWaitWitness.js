/**
 * ⛓⛓ SEEDLING HAMMER-PHASE DYING-WAIT — THE BOT'S OWN PLAN, FOR THE GAME: Level 40's chest and then the original Totem
 * Part, with `solverBot.DYING_BODY_WAIT` ON. The Bot kills `puncher@128,624` beside the Totem Part, stands still until
 * the body is gone, and takes the Part. The plan is played on the game by `probe-seedling-l40latch.mjs
 * --only=l40-dying-wait`; the recording is `fixtures/l40latch-witness/l40-dying-wait.json`.
 *
 * The staging is the route survey's own boot of the room (`fixtures/hammer-dying-wait/puncher-at-totem-part.json`), its
 * clock `CLOCK_BACK` ticks earlier than that fixture's: of the start moments that solve it is the shortest plan among
 * those with the smallest margin between the body's removal and the pickup.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

export const DYING_WAIT_WITNESS = 'l40-dying-wait';
export const DYING_WAIT_BODY = 'puncher@128,624';
/** The fixture's clock is the survey's + 8; the plan played is the survey's + 4. */
const CLOCK_BACK = 4;
/** Still ticks past the pickup's contact, so the comparison runs over the pickup's end. */
export const DYING_WAIT_TAIL = 30;
const CHEST = Object.freeze({ kind: 'collect-placement', placement: Object.freeze({ x: 880, y: 816 }) });

export async function dyingWaitBoot() {
    const { readFileSync } = await import('node:fs');
    const { boot, goal } = JSON.parse(readFileSync(join(HERE, 'fixtures', 'hammer-dying-wait', 'puncher-at-totem-part.json'), 'utf8'));
    return { boot: { ...boot, seam: { ...boot.seam, time: boot.seam.time - CLOCK_BACK } }, goals: [CHEST, goal] };
}

/** The room as the route survey solves it: the delivered set's patches, and its chest as the delivery ships it. */
async function surveyLevelSource() {
    const { readFileSync } = await import('node:fs');
    const { deliveredChestDocument } = await import('./apChestDelivery.js');
    const { levelSourceFromAtlas } = await import('./atlasSource.js');
    const { patchedMapDocument } = await import('./seedlingSetPatches.js');
    const map = JSON.parse(readFileSync(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'));
    return levelSourceFromAtlas(deliveredChestDocument(patchedMapDocument(map)));
}

/**
 * The survey's solve from the room's start, the wait ON and every other switch at its default, then `DYING_WAIT_TAIL`
 * still ticks. Solved on the survey's room, played on the build's own map (the model replays it alike on both).
 */
export async function dyingWaitTape() {
    const { buildTape } = await import('./botDriverV1.js');
    const { DYING_BODY_WAIT } = await import('./solverBot.js');
    const { parseTape } = await import('./tapeFormat.js');
    const { createRunForStaging, solveStaging, stagingFromTape } = await import('./tapeRunner.js');
    const { twoPassSolve } = await import('./twoPassSolve.js');
    const { boot, goals } = await dyingWaitBoot();
    const levelSource = await surveyLevelSource();
    const staging = solveStaging(stagingFromTape(parseTape(JSON.stringify(boot))));
    const was = DYING_BODY_WAIT.enabled;
    DYING_BODY_WAIT.enabled = true; // the solve awaits between its passes, so the synchronous wrapper would restore too early
    let ok;
    try {
        ok = await twoPassSolve({ makeRun: (persistence) => createRunForStaging({ ...staging, persistence }, levelSource), goals,
            name: DYING_WAIT_WITNESS, boot: staging.boot, dashMode: 'all', persistence: staging.persistence, log: () => {} });
    } finally {
        DYING_BODY_WAIT.enabled = was;
    }
    const perTick = [...ok.out.perTick.map((k) => [...k]), ...Array.from({ length: DYING_WAIT_TAIL }, () => [])];
    const { inputs } = buildTape(perTick.map((k) => new Set(k)), boot.boot, DYING_WAIT_WITNESS,
        { noclip: false, noDamage: false, noHazards: [], grants: [] });
    return { ...boot, name: DYING_WAIT_WITNESS, tick_count: perTick.length, inputs,
        equips: [...(boot.equips ?? []), ...(ok.out.equips ?? [])],
        description: 'seedling hammer-phase DYING-WAIT: L40, the chest and then the original Totem Part from the route '
            + `survey's boot (its clock + 4), the SOLVER's own plan with DYING_BODY_WAIT ON, and ${DYING_WAIT_TAIL} still ticks: `
            + `the Bot waits until ${DYING_WAIT_BODY} is gone before it takes the Part (probe-seedling-l40latch.mjs)` };
}

/** Beside the player and the bodies' places, per poll: the puncher in the Totem Part's corner `[anim, hits]` (null: gone), the dead frames so far, the Totem Parts held. */
export function dyingWaitExtraOf(s, m) {
    const p = (m.mobiles ?? []).find((r) => /(^|:)Puncher$/.test(r.cls) && r.x < 400 && r.y > 500);
    return [p ? [p.anim ?? '', p.hits] : null, s.dead_frames, JSON.stringify(s.save?.totem_parts ?? null)];
}

/** The game's fenceposts, from its samples: the ticks on which the body first dies, first fades and is first gone, and on which the pickup's freeze (its lump of dead frames) is first counted. */
export function dyingWaitGamePosts(samples) {
    const posts = { die: null, fade: null, gone: null, pickup: null, frozen: null, held: null };
    let before = null;
    for (const { t, extra: [body, dead, parts] } of samples) {
        if (body?.[0] === 'die') posts.die ??= t;
        if (posts.die !== null && body?.[0] === '') posts.fade ??= t;
        if (posts.die !== null && body === null) posts.gone ??= t;
        if (before && before.dead >= 20 && dead - before.dead > 100 && posts.gone !== null && posts.pickup === null) {
            Object.assign(posts, { pickup: t, frozen: dead - before.dead });
        }
        if (before && parts !== before.parts) posts.held ??= t;
        before = { dead, parts };
    }
    return posts;
}

/** The model's, from the tape driven on a fresh run (`pickup`: the first tick after the contact, as the game counts it). */
export async function dyingWaitModelPosts(tapeJson) {
    const { atlasLevelSource } = await import('./levelSource.js');
    const { heldKeysAt, parseTape } = await import('./tapeFormat.js');
    const { createRunForStaging, stagingFromTape } = await import('./tapeRunner.js');
    const tape = parseTape(JSON.stringify(tapeJson));
    const run = createRunForStaging(stagingFromTape(tape), atlasLevelSource());
    const posts = { die: null, fade: null, gone: null, pickup: null };
    for (let t = 0; t < tape.tick_count; t += 1) {
        run.advance(new Set(heldKeysAt(tape, t)));
        const c = run.entities('chasers').find((b) => b.id === DYING_WAIT_BODY && !b.removed);
        if (c?.dying && !c.destroy) posts.die ??= run.ticksCompleted;
        if (c?.destroy) posts.fade ??= run.ticksCompleted;
        if (posts.die !== null && !c) posts.gone ??= run.ticksCompleted;
    }
    const part = run.ceremonyStarts.find((c) => c.tag === 'totempart');
    return { ...posts, pickup: part ? part.t + 1 : null };
}

/** The game-side checks (each `{name, ok, detail}`). */
export async function dyingWaitChecks(samples, tape) {
    const game = dyingWaitGamePosts(samples);
    const model = await dyingWaitModelPosts(tape);
    const hits = Math.max(...samples.map((g) => g.hits ?? 0));
    return [{
        name: 'the game never hits the player', ok: hits === 0, detail: `max hits ${hits}`,
    }, {
        name: `${DYING_WAIT_BODY} dies, fades and is gone, and the pickup starts, on the model's ticks`,
        ok: Object.entries(model).every(([k, t]) => t !== null && game[k] === t),
        detail: `game ${JSON.stringify(game)}, model ${JSON.stringify(model)}`,
    }, {
        name: 'the player holds one Totem Part more at the end', ok: game.held !== null && game.held >= game.pickup,
        detail: `${samples[0].extra[2]} to ${samples.at(-1).extra[2]} at t${game.held}`,
    }];
}
