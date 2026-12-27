/**
 * ⛓ SEEDLING FIDELITY FREEZEGROUP — what keeps moving while the game is frozen, recorded in the game and replayed in
 * the model (⚖ the maintainer 2026-12-27; recordings only, no default changes).
 *
 * One table of shapes for the seven keys of the freeze group, shared by the probe
 * (`scripts/procgen/probe-seedling-freezegroup.mjs`) and the node rows (`fidelityFreezeGroup.test.js`), so the tape the
 * game played is the tape the rows replay. A shape with `stage` is played on the vanilla level set with that room's
 * entities changed (level DATA, its own `set_id`): the game ships no pickup and no dialogue beside these enemies. One
 * without is the room as shipped.
 *
 * Game sample `t` and model row `t` are both the state after `t` advances. A tick can hold many game frames (a pickup's
 * 150, a rock's 172); the sample is the last of them, as the row is.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { withContactFidelity } from './contactFidelity.js';
import { blockEnemiesSet, blockEnemiesSource } from './fidelityBlockEnemies.js';
import { PODTRAP_PAGE } from './fidelityPodTrap.js';
import { ROCKBUTTON_WITNESS_DIR } from './fidelityRockButton.js';
import { spansOf } from './fidelitySuitRecord.js';
import { atlasLevelSource } from './levelSource.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

export const FREEZEGROUP_PAGE = PODTRAP_PAGE;
export const FREEZEGROUP_WITNESS_DIR = 'freeze-witness';
export const FREEZE_KEYS = Object.freeze(['pickupTickFreeze', 'dialogueFrameFreeze', 'frozenTickUngated',
    'freezeEdgeFrames', 'freezeReleaseTick', 'freezeSpanUpdates', 'nestedRockCeremony']);
/** The seven keys, all set to `on`. */
export const freezeKeys = (on) => Object.fromEntries(FREEZE_KEYS.map((k) => [k, on]));

const TEXTED = (x, y) => ({ type: 'feather', x, y, attrs: { tag: '5' } });
const TEXTLESS = (x, y) => ({ type: 'bosskey', x, y, attrs: { keyType: '1' } });
const TOWER = (x, y) => ({ type: 'beamtower', x, y, attrs: { direction: '0', rate: '1', speed: '1' } });
/** L29's own button and rock: the delivered vanilla set drops the pair (`seedlingSetPatches.js`), the game's rooms have it. */
const ROCK = [{ type: 'fallrock', x: 112, y: 112, attrs: { tset: '0', tag: '0' } }, { type: 'button', x: 112, y: 128, attrs: { tset: '0' } }];
const enemy = (type, x, y) => ({ type, x, y });

const wait = (n) => [[], n];
/** The talk key, pressed and released `n` times: it pages a dialogue, and starts a placed NPC's. */
const taps = (n, every = 2) => Array.from({ length: n }, () => [[['primary'], 1], wait(every - 1)]).flat();

/** `runs` = `[keys, ticks]`; hearts for every hit a shape takes; `time` declares the room's clock (a beam tower reads it). */
export const freezeTape = ({ boot, runs, items = [], time = 0 }, name) => {
    const perTick = runs.flatMap(([keys, n]) => Array(n).fill(keys));
    return parseTape({ tape_version: 8, rng: { seed: 101, split: true }, game: 'seedling', name: `freezegroup-${name}`, boot,
        noclip: false, noDamage: false, noHazards: [], grants: items.length ? [{ level: boot.level, items }] : [],
        persistence: [], equips: [], pins: ['sound', 'dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] },
        seam: { hits_max: 30, ...(time ? { time } : {}) }, tick_count: perTick.length, inputs: spansOf(perTick.length, (t) => perTick[t]) });
};
const shape = (name, key, spec) => ({ name, key, ...spec, tape: () => freezeTape(spec, name) });

const L29 = (x, y) => ({ level: 29, x, y });
const L88 = { level: 88, x: 56, y: 112 };
const at29 = (...add) => ({ level: 29, drop: [], add });
const at88 = (...add) => ({ level: 88, drop: ['drill'], add });
/** The same clearing without its turrets, for a body of another class. */
const bare29 = (...add) => ({ level: 29, drop: ['turret'], add });
/** L88's introchar: X from tick 1, then paged every eighth tick until it closes. */
const TALK88 = [wait(1), ...taps(5, 8)];

const STUN = ['player', 'Turret', 'TurretSpit'];
const CLOCK = ['time'];
/** The drills here stand in the open: `drillSightLineGame` changes no tick of these shapes in the model, group OFF or ON. */
const DRILL_NOTE = 'drillSightLineGame moves no tick of this shape in the model';

/**
 * `key`: the one key a shape is about; `note`: goes into the recording; `gap`: what still differs from the game with the
 * group ON, in lists of `compareFreeze`, and no key of this group claims it. Three gaps, all there with the group OFF too:
 *   · STUN: the player's own hit timer runs down through a falling rock's frames; the model holds it, so its player
 *     ignores the arrows for longer after the fall, and the turrets then aim at another place;
 *   · a drill's and an ice turret's animation plays on through a pickup's dead frames (`pickupTickFreeze`: "no lump in
 *     this model");
 *   · CLOCK: inside a texted pickup the model's clock is one frame ahead (its spend counts the release frame).
 */
export const FREEZEGROUP_SHAPES = Object.freeze([
    // a pickup met on the tick a turret in range is due to fire
    shape('pickup-turret-textless', 'pickupTickFreeze', { boot: L29(128, 160), stage: at29(TEXTLESS(128, 178)),
        runs: [wait(45), [['down'], 12], wait(70)] }),
    shape('pickup-turret-texted', 'pickupTickFreeze', { boot: L29(128, 160), stage: at29(TEXTED(128, 178)),
        runs: [wait(44), [['down'], 12], wait(6), ...taps(12), wait(60)] }),
    shape('pickup-iceturret-texted', 'pickupTickFreeze', { boot: L29(128, 160), stage: bare29(enemy('iceturret', 64, 160), TEXTED(128, 178)),
        runs: [wait(28), [['down'], 12], wait(6), ...taps(12), wait(50)] }),
    // the drill sees the player for the first time on the tick the pickup is met
    shape('pickup-drill-texted', 'pickupTickFreeze', { note: DRILL_NOTE, boot: L29(128, 160), stage: bare29(enemy('drill', 112, 212), TEXTED(128, 174)),
        runs: [wait(20), [['down'], 12], wait(6), ...taps(12), wait(40)] }),
    // a dialogue that a turret, an ice turret or a drill stands beside
    shape('dialogue-turret', 'dialogueFrameFreeze', { boot: L88, stage: at88(enemy('turret', 0, 104)), runs: [...TALK88, wait(60)] }),
    shape('dialogue-iceturret', 'dialogueFrameFreeze', { boot: L88, stage: at88(enemy('iceturret', 0, 104)), runs: [...TALK88, wait(60)] }),
    // the walk in brings the drill into range, and it has hopped once before the talk starts
    shape('dialogue-drill', 'dialogueFrameFreeze', { note: DRILL_NOTE, boot: { level: 88, x: 48, y: 112 }, stage: at88(enemy('drill', 104, 96)),
        runs: [wait(2), [['right'], 10], ...taps(5, 8), wait(40)] }),
    shape('dialogue-tower', 'dialogueFrameFreeze', { boot: L88, time: 900, stage: at88(TOWER(0, 124)), runs: [...TALK88, wait(60)] }),
    shape('watcher-turret', 'dialogueFrameFreeze', { boot: { level: 114, x: 72, y: 96 },
        stage: { level: 114, drop: [], add: [enemy('turret', 72, 128)] }, runs: [wait(1), ...taps(42, 6), wait(60)] }),
    // what runs on under a freeze: a chaser's hit timer, a Puncher's chase, a gliding block
    shape('dialogue-bob', 'frozenTickUngated', { boot: L88, items: ['darksuit'], stage: at88(enemy('bob', 60, 112)),
        runs: [...TALK88, [['right'], 45]] }),
    shape('dialogue-puncher', 'frozenTickUngated', { boot: L88, stage: at88(enemy('puncher', 88, 112)), runs: [...TALK88, wait(20)] }),
    shape('rock-bob', 'frozenTickUngated', { gap: STUN, boot: L29(112, 144), items: ['darksuit'], stage: at29(...ROCK, enemy('bob', 112, 150)),
        runs: [[['up'], 20], wait(40)] }),
    // the same with the player's own stun over before the rock falls (`rock-bob`'s is not: the game drains it through the
    // rock's frames, the model does not, and no key of this group claims it)
    shape('rock-bob-late', 'frozenTickUngated', { boot: L29(112, 150), items: ['darksuit'], stage: at29(...ROCK, enemy('bob', 112, 154)),
        runs: [[['up'], 44], wait(20)] }),
    shape('pickup-block', 'frozenTickUngated', { boot: { level: 88, x: 48, y: 112 },
        stage: at88(enemy('pushableblock', 80, 112), TEXTLESS(76, 112)), runs: [[['right'], 60]] }),
    // L29 as shipped: the rock its button drops, beside its turrets
    shape('rock-turrets', 'freezeEdgeFrames', { embedded: true, boot: L29(112, 144), runs: [[['up'], 14], wait(100)] }),
    shape('rock-jellyfish', 'freezeEdgeFrames', { boot: L29(112, 144), stage: at29(...ROCK, enemy('jellyfish', 96, 176)),
        runs: [[['up'], 14], wait(40)] }),
    // a rock dropped by a cut rope, not a button (`rockbutton-l28-livefall`'s own tape)
    { name: 'rope-jellyfish', key: 'freezeEdgeFrames', stage: { level: 28, drop: [], add: [enemy('jellyfish', 144, 176)] },
        tape: () => parseTape({ ...JSON.parse(readFileSync(join(ROCKBUTTON_WITNESS_DIR, 'rockbutton-l28-livefall.json'), 'utf8')).tape,
            name: 'freezegroup-rope-jellyfish' }) },
    // a texted pickup's end, beside each of the four
    shape('release-turret', 'freezeReleaseTick', { boot: L29(128, 160), stage: at29(TEXTED(128, 178)),
        runs: [wait(20), [['down'], 12], wait(6), ...taps(12), wait(70)] }),
    shape('release-iceturret', 'freezeReleaseTick', { boot: L29(128, 160), stage: bare29(enemy('iceturret', 64, 160), TEXTED(128, 178)),
        runs: [wait(28), [['down'], 12], wait(9), ...taps(12), wait(50)] }),
    // the same with an ice blast in flight when the text closes
    shape('release-iceblast', 'freezeReleaseTick', { gap: ['IceTurret'], boot: L29(128, 160), stage: bare29(enemy('iceturret', 64, 160), TEXTED(128, 178)),
        runs: [wait(47), [['down'], 12], wait(6), ...taps(12), wait(50)] }),
    shape('release-drill', 'freezeReleaseTick', { gap: ['Drill'], note: DRILL_NOTE, boot: L29(128, 160), stage: bare29(enemy('drill', 112, 208), TEXTED(128, 178)),
        runs: [wait(20), [['down'], 12], wait(6), ...taps(12), wait(40)] }),
    // the beam tower's animation through the same: its next beam finds the player long after, and (`-release`) at once
    shape('span-tower', 'freezeSpanUpdates', { gap: CLOCK, boot: L29(144, 36), time: 900, stage: at29(TOWER(112, 40), TEXTED(144, 28)),
        runs: [[['up'], 2], wait(12), ...taps(12), wait(60)] }),
    shape('span-tower-release', 'freezeSpanUpdates', { gap: CLOCK, boot: L29(144, 36), time: 900, stage: at29(TOWER(112, 40), TEXTED(144, 28)),
        runs: [[['up'], 2], wait(9), ...taps(12), wait(60)] }),
    // a pickup on the button: its ceremony and the rock's fall together
    shape('nested-texted', 'nestedRockCeremony', { gap: CLOCK, boot: L29(112, 160), time: 900, stage: at29(...ROCK, TEXTED(112, 127)),
        runs: [[['up'], 26], ...taps(12), wait(60)] }),
    shape('nested-textless', 'nestedRockCeremony', { boot: L29(112, 160), time: 900, stage: at29(...ROCK, TEXTLESS(112, 127)),
        runs: [[['up'], 30], wait(70)] }),
]);
export const freezeShape = (name) => FREEZEGROUP_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no FREEZEGROUP shape ${name}`); })();

/** The level set a shape is played on (null: the rooms the game was built with), and the model's rooms for it. */
export const freezeSet = (vanilla, s) => (s.embedded ? null : blockEnemiesSet(vanilla, s));
export const freezeSource = (vanilla, s) => (s.embedded ? atlasLevelSource() : blockEnemiesSource(vanilla, s));

const CHASER_CLASS = { bob: 'Bob', puncher: 'Puncher', jellyfish: 'Jellyfish', bobsoldier: 'BobSoldier' };
/** The classes a recording keeps, besides the player. */
export const FREEZEGROUP_CLASSES = Object.freeze(['Turret', 'TurretSpit', 'IceTurret', 'IceTurretBlast', 'Drill',
    'PushableBlock', ...Object.values(CHASER_CLASS)]);

/** The model's bodies in the fields the game's row has. A beam tower is no `Mobile`: what shows of it is the hit it deals. */
const bodiesOf = (run) => [
    ...run.shooters.flatMap((s) => [{ cls: 'Turret', x: s.x, y: s.y, anim: s.anim, angle: s.angle },
        ...s.spits.map((p) => ({ cls: 'TurretSpit', x: p.x, y: p.y }))]),
    ...run.turretDamage.filter((s) => !s.removed).map((s) => ({ cls: 'IceTurret', anim: s.anim, angle: s.angle })),
    ...run.blastsInFlight.map((b) => ({ cls: 'IceTurretBlast', x: b.x, y: b.y })),
    ...run.drills.bodies.filter((d) => !d.removed).map((d) => ({ cls: 'Drill', x: d.x, y: d.y, anim: d.anim })),
    ...[...(run.pushables ?? [])].filter(([, b]) => !b.removed).map(([, b]) => ({ cls: 'PushableBlock', x: b.rect.x, y: b.rect.y })),
    ...run.entities('chasers').map((c) => ({ cls: CHASER_CLASS[c.id.split('@')[0]], x: c.x, y: c.y, vx: c.vx, vy: c.vy,
        hits: c.hits, timer: c.hitsTimer })),
];

/** The model's replay with `over` set: `rows[t]` after `t` advances, and `error` with its tick when it refuses. */
export function replayFreeze(s, levelSource, over) {
    const tape = s.tape();
    return withContactFidelity(over, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities: P4G_CAPABILITIES });
        const rows = [];
        const snap = () => rows.push({ level: run.level, x: run.state.x, y: run.state.y, hits: run.damage.hits, timer: run.damage.hitsTimer, time: run.gameTime, bodies: bodiesOf(run) });
        let error = null;
        snap();
        try {
            for (let t = 0; t < tape.tick_count; t += 1) { run.advance(heldKeysAt(tape, t)); snap(); }
        } catch (e) {
            error = { t: rows.length, message: String(e?.message ?? e) };
        }
        return { rows, error, starts: run.ceremonyStarts.map((c) => c.t + 1), collected: run.collected.map((c) => c.t),
            falls: run.rockFalls.map((f) => f.t) };
    });
}

/** The fields asked of each class (the rest of a sample is context), and how: a turret's `angle` in degrees, mod 360. */
const ASKED = { Turret: ['x', 'y', 'anim', 'angle'], TurretSpit: ['x', 'y'], IceTurret: ['anim', 'angle'], IceTurretBlast: ['x', 'y'],
    Drill: ['x', 'y', 'anim'], PushableBlock: ['x', 'y'] };
const askedOf = (b) => ASKED[b.cls] ?? ['x', 'y', 'vx', 'vy', 'hits', 'timer'];
const near = (a, b, k) => {
    if (typeof a !== 'number' || typeof b !== 'number') return a === b;
    const d = Math.abs(a - b);
    return (k === 'angle' ? Math.min(d % 360, 360 - (d % 360)) : d) < 1e-6;
};
/** Every game body has its own model body that agrees on every asked field, and none is left over. */
function sameBodies(game, model) {
    const left = [...model];
    for (const g of game) {
        const i = left.findIndex((m) => askedOf(g).every((k) => near(g[k], m[k], k)));
        if (i < 0) return false;
        left.splice(i, 1);
    }
    return left.length === 0;
}

/**
 * The game against the model's rows, tick for tick: `{compared, player, hits, time, <class>: [t…]}`, the ticks that
 * differ, only the lists that are not empty; `refused` = no row there. `time` is asked where the shape declares a clock.
 */
export function compareFreeze(s, rec, rows) {
    const bad = new Map();
    const say = (what, t) => bad.set(what, [...(bad.get(what) ?? []), t]);
    const stream = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y }]));
    const clock = rec.samples[0].time - (rows[rec.samples[0].t]?.time ?? 0);
    for (const g of rec.samples) {
        const r = rows[g.t] ?? null;
        const p = stream.get(g.t);
        if (!r) { say('refused', g.t); continue; }
        if (!p || p.level !== r.level || p.x !== r.x || p.y !== r.y) say('player', g.t);
        if (r.hits !== g.hits) say('hits', g.t);
        if (s.time && g.time - r.time !== clock) say('time', g.t);
        for (const cls of FREEZEGROUP_CLASSES) {
            const of = (l) => l.filter((b) => b.cls === cls);
            if (!sameBodies(of(g.bodies), of(r.bodies))) say(cls, g.t);
        }
    }
    return { compared: rec.samples.length, ...Object.fromEntries(bad) };
}
