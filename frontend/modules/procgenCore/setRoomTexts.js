/**
 * procgenCore/setRoomTexts — **WHAT A LAB SAYS WHEN AN OPEN ROOM AND THE ROOMS AROUND IT WENT APART.**
 *
 * ⚖ the maintainer 2026-12-20 and 2026-12-21, word for word (a0f93c6b, ed3f0eea, ccd35b64, f3df9821, 5f4e49bf, 665b5ed0, 00f69d36, a6417b4b). `where` is `'set'` or
 * `'world'`. ⛔ Several doors, pits or buttons are several of these sentences, each with its own tile and room; never one
 * sentence that joins or counts them.
 */

const q = (name) => `"${name}"`;

/** CLOSE of a room that is no longer there: nothing was written. */
export const roomGoneText = (name, where) => `${q(name)} is no longer in this ${where}, so its edits were not saved.`;

/** What the renumbering calls a reference (`seedlingSetAdapter`), as the lab's sentence does. */
const LEFT_OUT = Object.freeze({
    exit: ({ tx, ty }) => `its door at (${tx},${ty})`,
    button: ({ tx, ty }) => `its button at (${tx},${ty})`,
    fallthrough: () => 'the room its pits lead to',
});

const savedWithout = (name, { kind, tile }, other, why) => `${q(name)} was saved without ${LEFT_OUT[kind](tile)}, because ${q(other)} ${why}.`;
/** CLOSE left out something that led to a room that is no longer there. */
export const savedWithoutText = (name, ref, other, where) => savedWithout(name, ref, other, `is no longer in this ${where}`);
/** The world's page, for what the FRAME left out: that room was removed in the frame's own list, and the world still has it. */
export const removedInFrameText = (name, ref, other) => savedWithout(name, ref, other, 'was removed in the frame');
/** …and for what led to a room the person added in the frame's own list. */
export const onlyInFrameText = (name, ref, other) => savedWithout(name, ref, other, "is only in the frame's own list");

/** CLOSE kept the room's own version of a door that was connected in the set meanwhile. `other`: the room at the other end of that connection. */
export const ownDoorText = (name, { tile: { tx, ty } }, other) => `${q(name)} was saved with your own change to its door at (${tx},${ty}). `
    + `The door in ${q(other)} still leads to ${q(name)}.`;

/** ⚖ the maintainer 2026-12-22 — the frame's set had more changes than its open room, and a world takes only the room. */
const OTHERS_NOT_TAKEN = 'Your other changes to its set were not taken into this world.';
/** …after the line about the room; `came`: did the room itself come back? */
export const othersNotTakenText = (came) => (came ? `Only the room came back. ${OTHERS_NOT_TAKEN}` : OTHERS_NOT_TAKEN);

/** An open room with edits that is no longer there, wherever the lab would else say "CLOSE first": what keeps the edits, and what CLOSE does. */
export const goneWithEditsText = (name, edits, where, canReturn = true) => `${q(name)} is no longer in this ${where}, but it is still open with `
    + `${edits} edit(s). ${canReturn ? `To keep them, undo ${where} changes until it is back.` : `They can't be saved in this ${where} any more.`} CLOSE drops them.`;

/** How the lab names an open room that has no number any more. It stands in the place of `room 2`. */
export const goneRoomLabel = (name, where) => `${q(name)} (no longer in this ${where})`;
