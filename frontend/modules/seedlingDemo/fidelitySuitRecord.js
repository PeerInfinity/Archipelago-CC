/**
 * ⛓ SEEDLING FIDELITY SUITRECORD — the Dark Suit's contacts, recorded in the game and replayed in the model
 * (⚖ the maintainer 2026-12-23: "Record the Dark Suit contacts"; recordings only; the keys went ON 2026-12-24).
 *
 * One table of shapes for the four keys, shared by the probe (`scripts/procgen/probe-seedling-suitrecord.mjs`) and the
 * node rows (`fidelitySuitRecord*.test.js`), so the tape the game played is the tape the rows replay. Every shape is
 * one of the key's own slice arms (`fidelityDarkSuitStatic` / `DarkSuitBosses` / `OwlSuit` / `TurretSuit`), in the
 * vanilla room, and has a control: the same keys without the suit. A shape is played on the delivered vanilla set, or
 * (`embedded`) on the rooms the game was built with, and replayed on the same rooms (`suitRooms`).
 *
 * Game sample `t` and model row `t` are both the state after `t` advances.
 */
import { withContactFidelity } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { loadTape } from './fixtures/index.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

/** The build the recordings were made on; the model is asked as this build by name. */
export const SUIT_PAGE = 'seedling_bot_ap_p4g';

/** The model's rooms for one shape: `sets` is `l25Sets(root)`; the atlas is the game's embedded rooms. */
export const suitRooms = (shape, sets) => (shape.embedded ? atlasLevelSource() : sets.vanillaSource);

/** Held keys per tick → the tape's `inputs` spans. */
export function spansOf(ticks, keysAt) {
    const open = new Map();
    const spans = [];
    for (let t = 0; t <= ticks; t += 1) {
        const held = t < ticks ? new Set(keysAt(t)) : new Set();
        for (const [key, from] of [...open]) if (!held.has(key)) { spans.push({ key, from, to: t }); open.delete(key); }
        for (const key of held) if (!open.has(key)) open.set(key, t);
    }
    return spans.sort((a, b) => a.from - b.from || (a.key < b.key ? -1 : 1));
}
/** `hitsMax` 3 + `health` hearts, declared as the save's own field (a grant can name `health` once). */
const heartsSeam = (health) => (health ? { seam: { hits_max: 3 + health } } : {});

/** A bare boot in a vanilla room: idle to `idle`, then `down` held into the body. */
const walkDown = ({ level, x, y, idle = 0, ticks, health = 0 }) => (suit, name) => parseTape({
    tape_version: health ? 8 : 6, ...(health ? { rng: { seed: 0, split: false } } : {}), game: 'seedling', name, boot: { level, x, y }, noclip: false, noDamage: false, noHazards: [],
    grants: suit ? [{ level, items: ['darksuit'] }] : [],
    persistence: [], equips: [], pins: ['sound', 'dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] }, ...heartsSeam(health),
    tick_count: ticks, inputs: spansOf(ticks, (t) => (t <= idle ? [] : ['down'])),
});

/**
 * A committed boss tape under other keys: `keysAt(t, base)` for `ticks`, its boot, hazards, save and rng kept. The
 * suit is the one item granted unless `keepItems` (the slices' stagings hold no weapon either: their presses only page
 * dialogue), so a contact is the only thing that can hurt the boss.
 */
const fromTape = ({ base, ticks, keysAt = (t, b) => heldKeysAt(b, t), health = 0, keepItems = false, over = {} }) => (suit, name) => {
    const b = loadTape(base);
    const items = [...(keepItems ? b.grants.flatMap((g) => g.items) : []), ...(suit ? ['darksuit'] : [])];
    return parseTape({ ...b, name, description: `${base}, re-keyed by fidelitySuitRecord.js`, tape_version: Math.max(b.tape_version, health ? 8 : 6),
        save: b.save ?? { totem_parts: [], keys: [], seal_parts: [] }, rng: b.rng ?? { seed: 0, split: false }, ...heartsSeam(health),
        grants: items.length ? [{ level: b.boot.level, items }] : [], tick_count: ticks, inputs: spansOf(ticks, (t) => keysAt(t, b)), ...over });
};
const without = (held, key) => [...held].filter((k) => k !== key);

const STATIC = 'darkSuitStaticRetaliation';
const BOSS = 'darkSuitBossRetaliation';
const OWL = 'owlContactInStep';
const TURRET = 'turretSuitRetaliation';
/** A shape is replayed under its own key alone (all four are ON by default since 2026-12-24). */
export const SUIT_KEYS_OFF = { [STATIC]: false, [BOSS]: false, [OWL]: false, [TURRET]: false };
const both = (name, key, body, make) => [
    { name, key, body, suit: true, tape: () => make(true, `suitrecord-${name}`) },
    { name: `${name}-ctl`, key, body, suit: false, tape: () => make(false, `suitrecord-${name}-ctl`) },
];

/** A shape whose question is asked without the suit alone. */
const bare = (name, key, body, make) => ({ name, key, body, suit: false, tape: () => make(false, `suitrecord-${name}`) });
const OWL_BODY = { cls: 'FinalBoss', id: 'finalboss@64,96', watch: ['RockFall'] };
/** `r6-owl-kill` through his first lava hit and the barrage, then `segments` (`[keys, ticks]`) of the player's own. */
const afterOwlTape = (segments) => {
    const keys = segments.flatMap(([held, n]) => Array(n).fill(held));
    return fromTape({ base: 'r6-owl-kill', ticks: 190 + keys.length, health: 3, keepItems: true,
        keysAt: (t, b) => (t < 190 ? heldKeysAt(b, t) : keys[t - 190]) });
};

/** `body`: the enemy's AS3 class, its model id, its place where the class is there twice, and other classes to record. */
export const SUIT_SHAPES = Object.freeze([
    // cut before the walk reaches `pushableblock@96,112`, which has the room's other sand trap behind it (not this key's)
    ...both('sandtrap', STATIC, { cls: 'SandTrap', id: 'sandtrap@96,80', at: { x: 104, y: 88 } }, walkDown({ level: 8, x: 96, y: 56, ticks: 112, health: 6 })),
    ...both('darktrap', STATIC, { cls: 'DarkTrap', id: 'darktrap@128,272' }, walkDown({ level: 63, x: 128, y: 248, ticks: 60 })),
    ...both('icetrap', STATIC, { cls: 'IceTrap', id: 'icetrap@64,64' }, walkDown({ level: 45, x: 64, y: 40, ticks: 60 })),
    ...both('shieldboss', BOSS, { cls: 'ShieldBoss', id: 'shieldboss@80,32' },
        fromTape({ base: 'r6-shield-control', ticks: 460, keysAt: (t, b) => without(heldKeysAt(b, t), 'primary') })),
    // in the game's own rooms: the delivered set moves this room's `fallrocklarge` (`seedlingSetPatches.js`), and the
    // first blow then throws the player down the stairs the rock would have closed. The control stops before it dies.
    ...both('bobboss', BOSS, { cls: 'BobBoss', id: 'bobboss' }, (suit, name) =>
        fromTape({ base: 'r5-bobboss-fire', ticks: suit ? 1600 : 860, health: 60, over: { noDamage: false } })(suit, name))
        .map((s) => ({ ...s, embedded: true })),
    ...both('totem', BOSS, { cls: 'BossTotem', id: 'bosstotem@152,168' },
        fromTape({ base: 'r6-totem-kill', ticks: 260, health: 3, keysAt: (t, b) => (t >= 150 ? ['up'] : heldKeysAt(b, t)) })),
    ...both('owl', OWL, OWL_BODY, fromTape({ base: 'r6-owl-kill', ticks: 120 })),
    // the no-suit half of the key: a contact on a tick that spawns a rock, and two walks into the Owl as he snaps onto
    // his pod (he is billed where he stood before the snap)
    ...both('owl-rock', OWL, OWL_BODY, fromTape({ base: 'r6-owl-kill', ticks: 120, keepItems: true,
        keysAt: (t, b) => (t < 30 ? heldKeysAt(b, t) : t < 56 ? ['up', 'right'] : []) })),
    bare('owl-snap', OWL, OWL_BODY, afterOwlTape([[['down', 'left'], 48], [['down', 'right'], 19], [[], 132], [['up'], 51]])),
    bare('owl-snap-first', OWL, OWL_BODY, afterOwlTape([[['down'], 7], [['left'], 16], [[], 194], [['down', 'right'], 33]])),
    // the slice's own snap arm: the player rests on that pod, which closes on it in the game (`Scenery/Pod.as:58-74`)
    bare('owl-pod', OWL, OWL_BODY, afterOwlTape([[['down'], 31], [[], 139]])),
    ...both('turret', TURRET, { cls: 'Turret', id: 'turret@128,192', at: { x: 136, y: 200 }, watch: ['TurretSpit'] }, walkDown({ level: 29, x: 128, y: 168, ticks: 140, health: 6 })),
    ...both('turret-fire', TURRET, { cls: 'Turret', id: 'turret@128,192', at: { x: 136, y: 200 }, watch: ['TurretSpit'] }, walkDown({ level: 29, x: 128, y: 168, idle: 41, ticks: 100, health: 3 })),
]);
export const suitShape = (name) => SUIT_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no SUITRECORD shape ${name}`); })();

/**
 * The model's view of the touched body, in the fields the game's row has (`gameBody`). A class whose state the model
 * does not carry (an ice or dark trap: a "Suit" hit writes nothing on it) reads as the untouched body.
 */
const UNTOUCHED = Object.freeze({ hits: 0, timer: 0 });
const staticRow = (run, id) => {
    const b = run.entities('staticBodies').find((r) => r.id === id);
    if (!b) return UNTOUCHED;
    return b.removed ? null : { hits: b.hits, timer: b.hitsTimer };
};
const pick = (b, keys) => b && !b.removed ? Object.fromEntries(keys.map(([to, from]) => [to, b[from]])) : null;
const DAMAGE = [['hits', 'hits'], ['timer', 'hitsTimer']];
const PLACE = [['x', 'x'], ['y', 'y'], ['vx', 'vx'], ['vy', 'vy']];
const MODEL_BODY = Object.freeze({
    SandTrap: staticRow, DarkTrap: staticRow, IceTrap: staticRow, Turret: staticRow,
    ShieldBoss: (run) => pick(run.shieldBosses[0], [...DAMAGE, ['anim', 'anim'], ['active', 'activated']]),
    BobBoss: (run) => pick(run.entities('bobBoss').get('boss'), [...PLACE, ...DAMAGE]),
    BossTotem: (run, id) => pick(run.entities('bosses').get(id), DAMAGE),
    FinalBoss: (run) => pick(run.finalBosses[0], [...PLACE, ...DAMAGE]),
});

/**
 * The model's replay with the shape's key set (`on` a boolean, the other three OFF), or, `on` `'shipped'`, with nothing
 * pinned: `rows[t]` = `{x, y, hits, body}` after `t` advances (`hits` the
 * player's damage taken, `body` the touched body, null when it is not in the room, `rocks` the Owl's falling rocks); plus the ledgers, and `error` with
 * the tick it was thrown on (OFF refuses a suit contact by name, so OFF has no row from there on).
 */
export function replaySuit(shape, levelSource, on) {
    const tape = shape.tape();
    return withContactFidelity(on === 'shipped' ? {} : { ...SUIT_KEYS_OFF, [shape.key]: on }, () => {
        const run = createRunForStaging(stagingFromTape(tape), levelSource, { capabilities: P4G_CAPABILITIES });
        const rows = [];
        const snap = () => rows.push({ level: run.level, x: run.state.x, y: run.state.y,
            hits: run.damage.hits, body: MODEL_BODY[shape.body.cls](run, shape.body.id),
            rocks: shape.body.cls === 'FinalBoss' ? run.owlProjectilesNow.rocks.map((r) => [r.x, r.y]) : [] });
        let error = null;
        snap();
        try {
            for (let t = 0; t < tape.tick_count; t += 1) { run.advance(heldKeysAt(tape, t)); snap(); }
        } catch (e) {
            error = { t: rows.length, message: String(e?.message ?? e) };
        }
        return { rows, error, playerHits: run.ledger('playerHits'), deaths: run.ledger('staticBodyDeaths') };
    });
}

/** The touched body in one game sample (by its place where the room holds two of the class), or null. */
export const gameBody = (shape, sample) => sample.bodies.find((b) => b.cls === shape.body.cls
    && (!shape.body.at || (b.x === shape.body.at.x && b.y === shape.body.at.y))) ?? null;

/** The ticks where `count(t)` went up. */
const rises = (ts, count) => ts.filter((t, i) => i > 0 && count(t) > count(ts[i - 1]));

/**
 * What the recording shows, tick by tick: when the player was hit, when the body was, and the first sampled tick
 * without the body (null: it stayed).
 */
export function readRecording(shape, rec) {
    const at = new Map(rec.samples.map((r) => [r.t, r]));
    const ts = [...at.keys()];
    const here = ts.filter((t) => gameBody(shape, at.get(t)));
    const gone = ts.find((t) => t > here.at(-1)) ?? null;
    return { playerHits: rises(ts, (t) => at.get(t).hits), bodyHits: rises(here, (t) => gameBody(shape, at.get(t)).hits), gone };
}

/**
 * The game against the model's rows, every tick from the first advance: `{compared, player: [t…], hits: [t…],
 * body: [t…]}`, the ticks where the player's place, the player's damage, or any field of the body differs. A tick the
 * model has no row for (it refused) differs in all three. The body's numbers are compared to a billionth: the game's own
 * `Math.cos` can differ from this engine's in the last bit of the Bob Boss's `v`.
 */
export function compareSuit(shape, rec, rows) {
    const out = { compared: 0, player: [], hits: [], body: [] };
    const stream = new Map(rec.stream.map(([t, level, x, y]) => [t, { level, x, y }]));
    for (const s of rec.samples) {
        const p = stream.get(s.t);
        const r = rows[s.t] ?? null;
        const g = gameBody(shape, s);
        out.compared += 1;
        if (!r || !p || p.level !== r.level || p.x !== r.x || p.y !== r.y) out.player.push(s.t);
        if (!r || r.hits !== s.hits) out.hits.push(s.t);
        if (!r || (r.body === null) !== (g === null) || (g && Object.entries(r.body).some(([k, v]) => (typeof v === 'number' ? !(Math.abs(g[k] - v) < 1e-9) : g[k] !== v)))) out.body.push(s.t);
    }
    return out;
}
