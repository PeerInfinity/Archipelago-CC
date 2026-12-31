/**
 * ⛓ SEEDLING FIDELITY BOTRIDE — a ride the Bot planned itself, over the pits of Level 108 on the lava traps' tongues
 * (`lavaTrapFerry.js`), recorded in the game (⚖ the maintainer 2026-12-30, "All as recommended.": one ride
 * first, then the switches ON).
 *
 * One table of shapes in `fidelityPodTrap.js`'s format, played by `scripts/procgen/probe-seedling-podtrap.mjs
 * --table=botride` on the delivered vanilla set with real damage. The build is p4h, the page's default; `fidelityLavaTongue.js`
 * holds the hand-made rides, on p4g.
 *
 *   l108   `solverBot`'s plan from the door at (16,32) to the exit at tile (14,14), solved on the JS page's runtime from the
 *          room's first tick, with the Sword, the Spear, the Ghost Sword and the Dark Suit, and the hammer-firewand switches ON.
 *          `runs` are its keys as they were played: one idle tick (the page's boot), the plan, and five idle ticks in Level 109.
 *          `time` is the clock that boot declares, so the beams stand where the plan met them.
 */
import { withContactFidelity } from './contactFidelity.js';
import { LAVATONGUE_CLASSES, LAVATONGUE_KEY } from './fidelityLavaTongue.js';
import { tapeShape } from './fidelityPodTrap.js';
import { worldFrame } from './lavaChain.js';
import { LOAD_FADE_FRAMES } from './gameClock.js';
import { createLavaTongue, lavaTrapId, lavaTrapsOf, stepLavaTongue } from './lavaTrapTongue.js';
import { P4H_CAPABILITIES } from './modelBuild.js';
import { playerBoxAt } from './solverView.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const BOTRIDE_PAGE = 'seedling_bot_ap_p4h';
export const BOTRIDE_WITNESS_DIR = 'botride-witness';
export const BOTRIDE_CLASSES = LAVATONGUE_CLASSES;

const wait = (n) => [[], n];
const go = (key, n) => [[key], n];
const dash = (key) => [[key, 'primary'], 1];
/** Off a trap once its tongue has let go, down to the next pit's edge, and the wait for the next beam. */
const onward = [wait(4), go('down', 18), wait(6), go('down', 5), go('up', 1), go('down', 1)];

export const BOTRIDE_SHAPES = Object.freeze([
    tapeShape('l108', null, { boot: { level: 108, x: 16, y: 32 }, time: 4800, health: 0,
        items: ['sword', 'spear', 'ghostsword', 'darksuit'],
        runs: [wait(1), dash('right'), go('right', 1), ...[7, 7, 11, 7, 11, 7].flatMap((n) => [dash('right'), go('right', n)]),
            dash('right'), go('left', 3), go('right', 1), wait(20),
            go('down', 19), wait(6), go('down', 5), go('up', 1), go('down', 1), ...onward, wait(4), go('down', 18), wait(6),
            go('down', 46), wait(2), go('up', 2), wait(4), go('right', 75), wait(5)] }, 'botride'),
]);
export const botRideShape = (name) => BOTRIDE_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no BOTRIDE shape ${name}`); })();

/** A trap's sprite: frame 2 while its mouth is shut, else the world's own two frames (`LavaTrap.as:31`, `:109-112`). */
const MOUTH_SHUT = 2;
const byPlace = (a, b) => a.x - b.x || a.y - b.y;

/**
 * The model's row after every tick of `tape`, each field as the recorder reads the game's: `rows[t]` after `t` advances.
 * The run keeps no sprite of a trap's body, so the traps' mouths are stepped beside it by the same pure step, from the
 * player's place before the tick (the traps update first); a shadow that disagrees with the run about a hold throws.
 * Two readings of the recorder's, the same in `fixtures/lavatongue-witness/`: a trap picks its frame before the tick's own step
 * of the clock, and the tick that builds a room is read before the load's dead frames, which the run has counted by then
 * (its traps are on frame 0). `input` is false in a cutscene, at a lock and in a death; a fall into a pit is not looked at.
 */
export function botRideModel(tape, levelSource, capabilities = P4H_CAPABILITIES) {
    return withContactFidelity({ [LAVATONGUE_KEY]: true }, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities });
        const suit = run.progress('inventory').hasDarkSuit === true;
        const rows = [];
        let [visit, mouths, built] = ['', [], false];
        const step = (from) => {
            let at = from;
            for (const m of mouths) {
                const did = stepLavaTongue(m, at, { suit, boxAt: playerBoxAt, lineBlocked: () => false });
                if (did && did.kind !== 'grab') at = { x: did.x, y: did.y };
            }
        };
        const visits = () => `${run.transitions.length}/${run.playerDeaths.length}`;
        const enter = () => { [visit, mouths] = [visits(), lavaTrapsOf(run.world).map(createLavaTongue)]; };
        const snap = () => {
            const holds = (list, key) => list.filter((t) => t[key]).map((t) => t.id).sort().join();
            const live = run.entities('lavaTraps');
            if (holds(live, 'holds') !== holds(mouths, 'attached')) {
                throw new Error(`botRideModel: at tick ${run.ticksCompleted} the run holds [${holds(live, 'holds')}], the shadow [${holds(mouths, 'attached')}]`);
            }
            rows.push({ level: run.level, x: run.state.x, y: run.state.y, hits: run.damage.hits, timer: run.damage.hitsTimer,
                time: run.gameTime - (built ? LOAD_FADE_FRAMES : 0), input: run.inventoryRefusal !== '`p.receiveInput` is false',
                traps: mouths.filter((m) => live.some((t) => t.id === m.id)).map((m) => ({ x: m.x, y: m.y, anim: m.chomp ? 'chomp' : '',
                    frame: m.chomp ? MOUTH_SHUT : built ? 0 : worldFrame(run.gameTime - 1, 2) })).sort(byPlace) });
        };
        enter();
        snap();
        for (let t = 0; t < tape.tick_count; t += 1) {
            step(run.state);
            run.advance(heldKeysAt(tape, t));
            built = visits() !== visit;
            if (built) enter();
            snap();
        }
        return rows;
    });
}
/** One tick of a play (`stream` row, sample) in the model row's shape. */
const gameRow = ([, level, x, y], s) => ({ level, x, y, hits: s.hits, timer: s.timer, time: s.time, input: s.input,
    traps: s.bodies.filter((b) => b.cls === 'LavaTrap').map((b) => ({ x: b.x, y: b.y, anim: b.anim, frame: b.frame })).sort(byPlace) });

/**
 * A play against the model's rows: `{compared, missed, differ: {field: [ticks]}, first: {field: text}}`. `missed`: ticks of
 * the tape with no sample; there only the place is compared, and they are not counted as compared.
 */
export function compareBotRide({ stream, samples }, rows) {
    const out = { compared: 0, missed: [], differ: {}, first: {} };
    const sampled = new Map(samples.map((s) => [s.t, s]));
    const placed = new Map(stream.map((r) => [r[0], r]));
    const tell = (k, t, game, model) => {
        if (JSON.stringify(game) === JSON.stringify(model)) return;
        (out.differ[k] ??= []).push(t);
        out.first[k] ??= `t${t} game ${JSON.stringify(game)} model ${JSON.stringify(model)}`;
    };
    for (let t = 0; t < rows.length; t += 1) {
        const [at, s] = [placed.get(t), sampled.get(t)];
        if (!at) { tell('place', t, null, [rows[t].level, rows[t].x, rows[t].y]); continue; }
        if (!s) {
            if (t > 0) out.missed.push(t);
            tell('place', t, at.slice(1), [rows[t].level, rows[t].x, rows[t].y]);
            continue;
        }
        out.compared += 1;
        const game = gameRow(at, s);
        for (const k of Object.keys(game)) tell(k, t, game[k], rows[t][k]);
    }
    return out;
}
