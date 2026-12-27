/**
 * ⛓ SEEDLING FIDELITY LAVATONGUE — one lava trap's tongue, one `LavaTrap.update` at a time (`Enemies/LavaTrap.as:48-117`;
 * `CONTACT_FIDELITY.lavaTrapTongue`, whose comment names the recordings). Pure: no run, no world. `levelRun` steps the
 * room's traps with it in their own slot, and `previewStepper` steps copies.
 *
 * A row is a flat object, so `{...row}` is a whole copy:
 *   wait      no launch until the player has been farther away than the range (`:23`, `:101-104`)
 *   attached  the tongue holds the player
 *   chomp     the trap's own "chomp" anim (`sprLavaTrap.currentAnim`)
 *   angle     `tongueAngle`; aimed again only while the trap is not chomping (`:84-87`)
 *   anim, index, frame, timer   the tongue's Spritemap
 */
import { FP_ELAPSED } from './chasers.js';
import { CONTACT_FIDELITY } from './contactFidelity.js';
import { collideLineSolid as collideLineBoxes } from './crusher.js';

export const LAVA_TONGUE = Object.freeze({
    range: 32, // :21 `chompRange`
    lengths: Object.freeze([32, 29, 22, 15, 10, 7]), // :23 `tongueLengths`
    frameCount: 6, // LavaTrapTongue.png is six 32 px cells (`:16`)
    anims: Object.freeze({ out: Object.freeze([5, 2, 0]), in: Object.freeze([0, 1, 2, 3, 4, 5]) }), // :38-39
    rate: 30, // :20 `tongueAnimSpeed`
    centre: 8, // :30 `Tile.w/2`
    src: 'Enemies/LavaTrap.as:16-39',
});

const NONE = Object.freeze([]);
const lists = new WeakMap();
/** A room's lava traps in the game's update order (the last one added first), listed once per census. */
export function lavaTrapsOf(world) {
    const enemies = world?.combat?.enemies;
    if (!enemies) return NONE;
    let list = lists.get(enemies);
    if (!list) lists.set(enemies, list = enemies.filter((e) => e.as3 === 'LavaTrap').reverse());
    return list;
}
export const lavaTrapId = (e) => `${e.tag}@${e.x},${e.y}`;
/** `LavaTrap.as:159`: `hitPlayer` is an empty override, so with the key ON the body bills no contact. */
export const lavaTrapBodyHarmless = (tag) => CONTACT_FIDELITY.lavaTrapTongue && tag === 'lavatrap';

export const createLavaTongue = (e) => ({ id: lavaTrapId(e), x: e.x + LAVA_TONGUE.centre, y: e.y + LAVA_TONGUE.centre,
    wait: true, attached: false, chomp: false, angle: 0, anim: '', index: 0, frame: 0, timer: 0 });

/** `Spritemap.play`: the anim already playing is left alone; "" is no anim, on frame 0. */
function play(t, name) {
    if (name !== '' && t.anim === name) return;
    t.anim = name;
    t.index = 0;
    t.frame = name === '' ? 0 : LAVA_TONGUE.anims[name][0];
    if (name !== '') t.timer = 0;
}
/** `Spritemap.update` with its callback `tongueOut` (`:172-183`): "out" goes on into "in", "in" ends both anims. */
function updateSprite(t) {
    if (t.anim === '') return;
    t.timer += LAVA_TONGUE.rate * FP_ELAPSED;
    while (t.timer >= 1 && t.anim !== '') {
        t.timer -= 1;
        t.index += 1;
        if (t.index === LAVA_TONGUE.anims[t.anim].length) {
            t.index = 0;
            if (t.anim === 'out') play(t, 'in');
            else {
                play(t, '');
                t.chomp = false;
            }
        }
    }
    if (t.anim !== '') t.frame = LAVA_TONGUE.anims[t.anim][t.index];
}
/** `getTongueLength` (`:152-155`), an int. */
const lengthIndex = (t) => Math.trunc(t.frame / LAVA_TONGUE.frameCount * LAVA_TONGUE.lengths.length);

/**
 * One `LavaTrap.update` of a trap that is not dying. Writes the row and answers what it did to the player at `player`:
 * null, `{kind: 'grab'}`, `{kind: 'pull', x, y}`, or on the last frame `{kind: 'release', x, y}` with the Dark Suit and
 * `{kind: 'kill', x, y}` without it (`:63-74`).
 *
 * @param {object} t the row
 * @param {{x: number, y: number}} player
 * @param {{suit: boolean, lineBlocked: Function, boxAt: Function}} ctx `lineBlocked(x0, y0, x1, y1)`: a "Solid" on the line
 */
export function stepLavaTongue(t, player, { suit, lineBlocked, boxAt }) {
    updateSprite(t); // :55
    if (t.attached) { // :56-75
        const ind = lengthIndex(t);
        const at = { x: t.x + LAVA_TONGUE.lengths[ind] * Math.cos(t.angle), y: t.y + LAVA_TONGUE.lengths[ind] * Math.sin(t.angle) };
        if (ind < LAVA_TONGUE.lengths.length - 1) return { kind: 'pull', ...at };
        t.attached = false;
        t.wait = true;
        return { kind: suit ? 'release' : 'kill', ...at };
    }
    const d = Math.trunc(Math.hypot(t.x - player.x, t.y - player.y)); // :81, an int
    if (d > LAVA_TONGUE.range || t.wait) { // :99-106
        if (d > LAVA_TONGUE.range) t.wait = false;
        t.chomp = false;
        return null;
    }
    if (!t.chomp) t.angle = Math.atan2(player.y - t.y, player.x - t.x); // :84-87
    if (t.chomp || lineBlocked(t.x, t.y, player.x, player.y)) { // :88, :94-97
        t.chomp = false;
        return null;
    }
    if (t.anim === '') play(t, 'out'); // :140-143
    const len = LAVA_TONGUE.lengths[lengthIndex(t)];
    t.attached = collideLineBoxes([boxAt(player.x, player.y)], t.x, t.y,
        t.x + len * Math.cos(t.angle), t.y + len * Math.sin(t.angle)) !== null; // :145-149
    t.chomp = true;
    return t.attached ? { kind: 'grab' } : null;
}

/** Would this trap reach for a player standing at `player` (it no longer waits, and they are within its range)? */
export const lavaTongueReady = (t, player) => !t.wait
    && Math.trunc(Math.hypot(t.x - player.x, t.y - player.y)) <= LAVA_TONGUE.range;
/** Is the next update the one that ends the hold? */
export function lavaTongueHoldEnds(t) {
    if (!t.attached) return false;
    const next = { ...t };
    updateSprite(next);
    return lengthIndex(next) >= LAVA_TONGUE.lengths.length - 1;
}
