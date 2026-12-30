/**
 * ⛓ SEEDLING FIDELITY PODTRAP — a live sand trap against a pushed block, and a closing pod against the player,
 * recorded in the game and replayed in the model (⚖ the maintainer 2026-12-24).
 *
 * One table of shapes, shared by the probe (`scripts/procgen/probe-seedling-podtrap.mjs`) and the node rows
 * (`fidelityPodTrap.test.js`), so the tape the game played is the tape the rows replay. Every shape is played on the
 * delivered vanilla set with real damage. Game sample `t` and model row `t` are both the state after `t` advances.
 */
import { withContactFidelity } from './contactFidelity.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

/** The build the recordings were made on; the model is asked as this build by name. */
export const PODTRAP_PAGE = 'seedling_bot_ap_p4g';

/** Held keys per tick → the tape's `inputs` spans. */
function spansOf(perTick) {
    const open = new Map();
    const spans = [];
    for (let t = 0; t <= perTick.length; t += 1) {
        const held = new Set(perTick[t] ?? []);
        for (const [key, from] of [...open]) if (!held.has(key)) { spans.push({ key, from, to: t }); open.delete(key); }
        for (const key of held) if (!open.has(key)) open.set(key, t);
    }
    return spans.sort((a, b) => a.from - b.from || (a.key < b.key ? -1 : 1));
}

/**
 * A tape from `[keys, ticks]` runs. The page dies on a hit too many, so every shape has the hearts for its hits. `time`:
 * the game clock at boot (`save.time`), declared by a shape whose room has beam towers. `equips` / `secondaries`: the slots on
 * X and C, as in the tape.
 */
const tapeOf = ({ boot, runs, items = [], cleared = [], health = 27, time = null, equips = [], secondaries = [] }) => (name, prefix) => {
    const perTick = runs.flatMap(([keys, n]) => Array(n).fill(keys));
    return parseTape({ tape_version: secondaries.length ? 13 : 8, rng: { seed: 101, split: true }, game: 'seedling', name: `${prefix}-${name}`, boot,
        noclip: false, noDamage: false, noHazards: [], grants: items.length ? [{ level: boot.level, items }] : [],
        persistence: cleared, equips, ...(secondaries.length ? { secondaries, despawn: [] } : {}), pins: ['sound', 'dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] },
        seam: { hits_max: 3 + health, ...(time === null ? {} : { time }) }, tick_count: perTick.length, inputs: spansOf(perTick) });
};
/** A shape of this format; `fidelityBlockEnemies.js` builds its table with it too. */
export const tapeShape = (name, key, spec, prefix) => ({ name, key, ...spec, tape: () => tapeOf(spec)(name, prefix) });
const shape = (name, key, spec) => tapeShape(name, key, spec, 'podtrap');

const TRAP = 'blockStopsOnSandTrap';
const SOUTH_BLOCK = 'pushableblock@96,112';
/** One press of the item in hand, then the rest of a trap's 30 i-frames, leaning down all the while. */
const swing = [[['down', 'primary'], 1], [['down'], 34]];

const POD = 'podHoldsPlayer';
/** The room without its Owl (his flag off), so nothing opens a pod again; and the tap that ends his intro. */
const NO_OWL = [{ level: 112, tag: 0 }];
const intro = [[[], 2], [['primary'], 1]];
const TOP_POD = { level: 112, x: 112, y: 48 };
const LOW_POD = { level: 112, x: 112, y: 192 };

/**
 * `block` and `trap`: the model ids a shape is about. `also`: other keys a shape sets on both arms (the Owl's touch at
 * its AS3 slot: with him on the player's pod they touch while he drops rocks).
 */
export const PODTRAP_SHAPES = Object.freeze([
    // the trap directly below the block: the first pixel is refused
    shape('trap-below', TRAP, { block: SOUTH_BLOCK, trap: 'sandtrap@96,128', boot: { level: 8, x: 96, y: 88 },
        runs: [[['down'], 60], [[], 20]] }),
    // one free cell, then the trap above it
    shape('trap-above', TRAP, { block: SOUTH_BLOCK, trap: 'sandtrap@96,80', boot: { level: 8, x: 96, y: 124 },
        runs: [[['up'], 110], [[], 20]] }),
    // the trap dies by the Ghost Sword, which reaches past the block that leans on it: "die" still stops it, then it goes
    shape('trap-dies', TRAP, { block: SOUTH_BLOCK, trap: 'sandtrap@96,128', boot: { level: 8, x: 96, y: 88 },
        items: ['sword', 'ghostsword'], runs: [[['down'], 30], ...swing, ...swing, [['down'], 60], [[], 10]] }),
    // the same death with the block at rest against it: nothing moves until the player leans again
    shape('trap-dies-at-rest', TRAP, { block: SOUTH_BLOCK, trap: 'sandtrap@96,128', boot: { level: 8, x: 96, y: 88 },
        items: ['sword', 'ghostsword'], runs: [[['down'], 30], ...swing.map(([k, n]) => [k.filter((x) => x !== 'down'), n]),
            ...swing.map(([k, n]) => [k.filter((x) => x !== 'down'), n]), [['down'], 50], [[], 10]] }),
    // standing in an opened pod with no Owl: it closes, holds against a held key, and hurts once per i-frames
    shape('pod-held', POD, { boot: LOW_POD, cleared: NO_OWL, runs: [[[], 80], [['up'], 60], [['left', 'down'], 40]] }),
    // the same until the third heart
    shape('pod-held-death', POD, { boot: LOW_POD, cleared: NO_OWL, health: 0, runs: [[[], 150]] }),
    // through an opened pod and out before it has closed; then back into the closed one
    shape('pod-crossed', POD, { boot: { level: 112, x: 112, y: 160 }, cleared: NO_OWL,
        runs: [[[], 30], [['down'], 28], [['left'], 30], [[], 20], [['right'], 40]] }),
    // the edge of the cell, not its middle
    shape('pod-edge', POD, { boot: { level: 112, x: 112, y: 176 }, cleared: NO_OWL, runs: [[[], 30], [['down'], 5], [[], 70]] }),
    // his intro left up: the frozen player is held and hurt all the same; then the tap
    shape('pod-intro', POD, { boot: LOW_POD, runs: [[[], 80], ...intro, [[], 60]] }),
    // the Owl's first pod: he walks in and opens it, sits on it and it closes again; after his rocks it opens, and the
    // player walks out before it shuts on them
    shape('pod-owl', POD, { boot: TOP_POD, items: ['sword'], also: { owlContactInStep: true },
        runs: [...intro, [[], 420], [['up', 'left'], 60]] }),
    // the same, and back into the pod while he sits on it: held through his rocks, free when he opens it
    shape('pod-owl-held', POD, { boot: TOP_POD, items: ['sword'], also: { owlContactInStep: true },
        runs: [...intro, [[], 97], [['down', 'left'], 12], [[], 226], [['right'], 40], [[], 20]] }),
]);
export const podTrapShape = (name) => PODTRAP_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no PODTRAP shape ${name}`); })();

/**
 * The model's replay with `over` set: `rows[t]` = the player, the blocks and the sand traps the run has a damage row for,
 * after `t` advances, and `error` with the tick it was thrown on.
 */
export function replayPodTrap(s, levelSource, over) {
    const tape = s.tape();
    return withContactFidelity({ ...s.also, ...over }, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities: P4G_CAPABILITIES });
        const rows = [];
        const snap = () => rows.push({ level: run.level, x: run.state.x, y: run.state.y, hits: run.damage.hits,
            blocks: [...(run.pushables ?? [])].filter(([, b]) => !b.removed).map(([id, b]) => ({ id, x: b.rect.x, y: b.rect.y })),
            pods: run.owlPods.map((p) => ({ x: p.x, y: p.y, anim: p.anim })),
            owl: run.finalBosses.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, hits: b.hits }))[0] ?? null,
            traps: run.entities('staticBodies').map((b) => ({ id: b.id, hits: b.hits, removed: b.removed })) });
        let error = null;
        snap();
        try {
            for (let t = 0; t < tape.tick_count; t += 1) { run.advance(heldKeysAt(tape, t)); snap(); }
        } catch (e) {
            error = { t: rows.length, message: String(e?.message ?? e) };
        }
        return { rows, error };
    });
}

/**
 * The "Enemy" classes `levelRun.pushableCtx` asks besides `blockSweepBodyIds`' ones, by the key that asks them (null = no
 * key: always).
 */
export const BLOCK_STOP_CLASSES = Object.freeze({
    Spinner: null, SandTrap: TRAP, WallFlyer: 'blockStopsOnOtherEnemies', DarkTrap: 'blockStopsOnOtherEnemies',
    Turret: 'blockStopsOnOtherEnemies', Grenade: 'blockStopsOnOtherEnemies',
});
/**
 * The "Enemy" classes a block still goes through with every key ON, by vanilla room: none since BLOCKENEMIES. The game's
 * `solids` names the type, so a class that appears here (a new room, a new placement) stops a block there too.
 */
export const BLOCK_SWEEP_UNSEEN = Object.freeze({});

const at = (r) => `${r.x},${r.y}`;
const live = (sample, cls) => sample.bodies.filter((b) => b.cls === cls).map(at).sort();

/**
 * The game against the model's rows, every tick from the first advance: the ticks where the player's place, the player's
 * damage, a block's place, a pod's animation or the Owl (place, `v`, hits, to a billionth) differs. A tick the model has
 * no row for differs in all of them.
 */
export function comparePodTrap(rec, rows) {
    const out = { compared: 0, player: [], hits: [], blocks: [], pods: [], owl: [] };
    const stream = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y }]));
    for (const g of rec.samples) {
        const p = stream.get(g.t);
        const r = rows[g.t] ?? null;
        out.compared += 1;
        if (!r || !p || p.level !== r.level || p.x !== r.x || p.y !== r.y) out.player.push(g.t);
        if (!r || r.hits !== g.hits) out.hits.push(g.t);
        if (!r || String(r.blocks.map(at).sort()) !== String(live(g, 'PushableBlock'))) out.blocks.push(g.t);
        const anims = (pods) => String(pods.map((q) => `${at(q)}:${q.anim}`).sort());
        if (!r || anims(r.pods) !== anims(g.pods)) out.pods.push(g.t);
        const o = g.bodies.find((b) => b.cls === 'FinalBoss') ?? null;
        if (!r || (o === null) !== (r.owl === null)
            || (o && ['x', 'y', 'vx', 'vy', 'hits'].some((k) => !(Math.abs(o[k] - r.owl[k]) < 1e-9)))) out.owl.push(g.t);
    }
    return out;
}
