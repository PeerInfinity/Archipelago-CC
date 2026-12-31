/**
 * ⛓ SEEDLING FIDELITY PICKUPTOUCH — X (the attack and the talk key) let go around the tick T on which a pickup with a text is
 * touched (`CONTACT_FIDELITY.pickupTouchRelease`, ⚖ the maintainer 2026-12-31). The text's NPC is made 149 frames after the
 * touch (`Pickup.as:95-108`), so a release on T is never read, and one on T + 1 is.
 *
 * Older recordings hold a release on T: `ceremony126-witness/ceremony126-lost` (p4g), `plainweapons-witness/wand-text-1` and
 * `fire-text-1` (p4h). The shapes here are played on p4h by `scripts/procgen/probe-seedling-podtrap.mjs --table=pickuptouch`
 * on the delivered vanilla set:
 *
 *   wand-text-late    `wand-text-1`'s walk onto Level 10's Sword, X held one tick longer: let go on T + 1
 *   spear-touch       `ceremony126-lost`'s tape (Level 64's Ghostspear): the Sword is swung into the touch, X let go on T
 *   spear-late        the same, X held one tick longer
 */
import { CEREMONY126_LOST_PRESS, ceremony126LostTape } from './fidelityCeremony126.js';
import { plainWeaponsShape } from './fidelityPlainWeapons.js';
import { parseTape } from './tapeFormat.js';

export const PICKUPTOUCH_WITNESS_DIR = 'pickuptouch-witness';

/** `json`'s tape under `name`, the X press that starts on tick `from` held `longer` ticks more. */
const held = (name, json, from, longer) => parseTape(JSON.stringify({ ...json, name,
    inputs: json.inputs.map((i) => (i.key === 'primary' && i.from === from ? { ...i, to: i.to + longer } : i)) }));
const WAND = () => plainWeaponsShape('wand-text-1').tape();
const pressBefore = (tape, tick) => tape.inputs.filter((i) => i.key === 'primary' && i.from <= tick).at(-1).from;

export const PICKUPTOUCH_SHAPES = Object.freeze([
    { name: 'wand-text-late', tape: () => held('pickuptouch-wand-text-late', WAND(), pressBefore(WAND(), 20), 1) },
    { name: 'spear-touch', tape: () => held('pickuptouch-spear-touch', ceremony126LostTape(true), CEREMONY126_LOST_PRESS, 0) },
    // the tape's own first page press starts on the tick X is let go here, so it goes
    { name: 'spear-late', tape: () => { const t = ceremony126LostTape(true); return held('pickuptouch-spear-late',
        { ...t, inputs: t.inputs.filter((i) => !(i.key === 'primary' && i.from === CEREMONY126_LOST_PRESS + 2)) }, CEREMONY126_LOST_PRESS, 1); } },
]);
export const pickupTouchShape = (name) => PICKUPTOUCH_SHAPES.find((s) => s.name === name)
    ?? (() => { throw new Error(`no PICKUPTOUCH shape ${name}`); })();
