/**
 * seedlingDemo/fidelityTotemRestart — ⛓ SEEDLING FIDELITY TOTEMRESTART: WHERE A DEATH IN THE TOTEM BOSS'S ROOM (L43)
 * RESTARTS THE PLAYER (`CONTACT_FIDELITY.totemWakeRestart`; the measured facts stand at the key).
 *
 * The witness tapes and the model's replay of them, shared by the probe
 * (`scripts/procgen/probe-seedling-totem-restart.mjs`) and `fidelityTotemRestart.test.js`. The rooms are the two sets of
 * `l25Sets`: vanilla (L43 holds the Wand; its ceremony's end wakes him) and the playthrough preset's delivered one (an
 * `apitem` in its place, so he wakes on the first update with all five parts). `trap` adds one sand trap to L43 on both
 * sides: nothing in the shipped room can hurt a player before he wakes, or beside him after.
 *
 * Every sample is `[t, level, x, y, hits, pairX, pairY]` after `t` ticks; the pair is `Game.playerPosition`, read from
 * the game's `botStatus().checkpoint` (p4h) and from the run's `worldCtor`.
 */
import { withContactFidelity } from './contactFidelity.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { P4H_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt, parseTape, PIN_NAMES } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { mountedRecordsOf } from './wasmWalkTape.js';

export const TOTEM_RESTART_KEY = 'totemWakeRestart';
/** The build the recordings were made on; the model is asked as this build by name. */
export const TOTEM_RESTART_PAGE = 'seedling_bot_ap_p4h';

const ALL_PARTS = [0, 1, 2, 3, 4];
/** The Wand's own side of the room (`r6-totem-kill`'s boot), and the arrival by the stairs from L40. */
const BY_THE_WAND = Object.freeze({ level: 43, x: 144, y: 248 });
const BY_THE_STAIRS = Object.freeze({ level: 43, x: 176, y: 448 });
/** `[keys, ticks]` runs. Up to the Wand, and the presses that page its dialogue (`r6-totem-kill`'s own). */
const takeWand = [[['up'], 41], [[], 4], ...Array.from({ length: 5 }, () => [[['primary'], 1], [[], 3]]).flat()];

/** `parts`: the totem parts held (he wakes with all five). `trap`: a sand trap added to L43 at this place. */
export const TOTEM_RESTART_SHAPES = Object.freeze({
    // killed by his body; the rebuilt room holds no Wand, so he wakes again at once and comes down on the restart point
    awake: { set: 'vanilla', boot: BY_THE_WAND, parts: ALL_PARTS, runs: [...takeWand, [[], 85], [['up'], 480]] },
    // killed by the trap while he sleeps (the Wand is still there)
    asleep: { set: 'vanilla', boot: BY_THE_WAND, parts: ALL_PARTS, trap: { x: 144, y: 288 }, runs: [[['down'], 120]] },
    // the same keys in the same room, killed by the trap: awake from the first update, and one part short (asleep)
    'trap-awake': { set: 'delivered', boot: BY_THE_STAIRS, parts: ALL_PARTS, trap: { x: 176, y: 400 }, runs: [[['up'], 140]] },
    'trap-no-part': { set: 'delivered', boot: BY_THE_STAIRS, parts: [0, 1, 2, 3], trap: { x: 176, y: 400 }, runs: [[['up'], 140]] },
    // awake, out by the stairs to L40 and back in, then killed by the trap
    return: { set: 'delivered', boot: BY_THE_STAIRS, parts: ALL_PARTS, trap: { x: 176, y: 400 },
        runs: [[[], 5], [['down'], 20], [[], 10], [['up'], 160]] },
});

/** The shape's tape: three hearts, no item but what the room gives. */
export function totemRestartTape(name) {
    const spec = TOTEM_RESTART_SHAPES[name];
    if (!spec) throw new Error(`totemRestartTape: unknown shape ${name}; known: ${Object.keys(TOTEM_RESTART_SHAPES).join(', ')}`);
    const inputs = [];
    let t = 0;
    for (const [keys, n] of spec.runs) {
        for (const key of keys) {
            const last = inputs.findLast((r) => r.key === key);
            if (last?.to === t) last.to = t + n;
            else inputs.push({ key, from: t, to: t + n });
        }
        t += n;
    }
    return parseTape({ tape_version: 8, game: 'seedling', name: `totemrestart-${name}`, boot: { ...spec.boot }, noclip: false, noDamage: false,
        noHazards: [], grants: [], persistence: [], equips: [], pins: [...PIN_NAMES],
        save: { totem_parts: [...spec.parts], keys: [], seal_parts: [] }, rng: { seed: 1, split: false }, seam: {}, tick_count: t, inputs });
}

/** A shape's own change of its base set: one sand trap in L43, where it has one. */
export function stageTotemRestart(name, base) {
    const { trap } = TOTEM_RESTART_SHAPES[name];
    if (!trap) return base;
    const set = structuredClone(base);
    set.set_id = `${set.set_id}-l43trap-${trap.x}-${trap.y}`;
    set.rooms.find((r) => r.id === 43).source.record.entities.push({ type: 'sandtrap', ...trap, attrs: { tag: '-1' } });
    return set;
}

/** The level set the shape is played on, and the model's rooms read from that same set. */
export function totemRestartRooms(name, root) {
    const set = stageTotemRestart(name, l25Sets(root)[TOTEM_RESTART_SHAPES[name].set]);
    return { set, source: levelSourceFromAtlas(mountedRecordsOf(set)) };
}

/** The model's replay with the key set: the samples from `t` 0, the deaths, and the ticks he was found awake after sleeping. */
export function replayTotemRestart(name, source, on) {
    const tape = totemRestartTape(name);
    return withContactFidelity({ [TOTEM_RESTART_KEY]: on }, () => {
        const run = createRunForStaging(stagingFromTape(tape), source, { capabilities: P4H_CAPABILITIES });
        const rows = [];
        const wakes = [];
        let awake = false;
        const snap = () => {
            rows.push([rows.length, run.level, run.state.x, run.state.y, run.damage.hits, run.worldCtor.x, run.worldCtor.y]);
            const now = [...run.entities('bosses').values()].some((b) => b.activated);
            if (now && !awake) wakes.push(rows.length - 1);
            awake = now;
        };
        snap();
        for (let t = 0; t < tape.tick_count; t += 1) { run.advance(heldKeysAt(tape, t)); snap(); }
        return { rows, wakes, deaths: run.ledger('playerDeaths').map((d) => ({ t: d.t, source: d.source, respawn: d.respawn })),
            transitions: run.transitions.map((r) => [r.t, r.from_level, r.to_level]) };
    });
}
