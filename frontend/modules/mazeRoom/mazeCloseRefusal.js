/**
 * mazeCloseRefusal — **WHY THE MAZE LAB COULD NOT CLOSE A ROOM, IN PLAIN WORDS** (lab-maze-small-fixes).
 *
 * `mazeSetAdapter.closeRoomSession` THROWS when a room cannot go back into its set, and until this slice nothing on the
 * page caught it: the sentence reached the browser console only. `procgenCore/setEditorView`'s CLOSE catches it now, logs
 * the whole error to the console, and shows what this file says.
 *
 * ⛔ TEXTS: all approved exactly as written (⚖ the maintainer 2026-12-17, 618b202f, question 3's table); another reason
 *   gets the last one, never a new sentence.
 * ⛓ Three reasons come from the engine's rule search (`extractPathsAndObstacles`), which throws a plain `Error` and is
 *   not changed here, so they are recognised by its text. `mazeCloseRefusal.test.js` drives the real engine into each, so
 *   a reworded engine sentence turns a row red.
 */
import { closedRoomLossSentence } from '../procgenPipeline/libraryEntryLoss.js';
import { BLOCK_WORLD_MAX_ITEMS } from './mazeRoomEngine.js';
import { newMechanismProblem, openedMechanismProblems } from './mazeMechanisms.js';
import { strikeFeatureProblem } from './mazeStrikeFeatures.js';

export const CLOSE_REFUSAL_TEXTS = Object.freeze({
    notClosed: (room, id) => `Room ${room} ("${id}") was not closed, and your edits are still open.`,
    linkedExit: (exit, room) => `Exit ${exit} was deleted but is still linked to another room. Undo the deletion (Ctrl+Z), `
        + `or pick ${exit} in room ${room}'s exit list and press "DISCONNECT the selected exit". Then close the room.`,
    /** ⚖ the maintainer 2026-12-20: a sentence of its own, without `notClosed`. */
    linkedFromPart: (room, exit, part) => `Room ${room} was not closed: exit ${exit} was deleted, but a link from part "${part}" `
        + 'leads to it. Remove that link or undo the deletion.',
    /** ⚖ the maintainer 2026-12-22, 639edeb2, question 2 = A: a room that goes back into a world. */
    noFreeTile: (name) => `No free tile is left for "${name}". Free a floor tile first.`,
    tooManyPositions: () => "Its blocks can be pushed into too many different positions to work out the room's rules. "
        + 'Remove a block, or undo your last edits. Then close the room.',
    noRule: (obstacle) => `The obstacle ${obstacle} has no rule that can be used in a room with blocks. Erase it, or undo `
        + 'your last edits. Then close the room.',
    tooManyItems: () => `It needs more than ${BLOCK_WORLD_MAX_ITEMS} different items, which is too many to work out the `
        + 'rules of a room with blocks. Remove an obstacle or a block, or undo your last edits. Then close the room.',
    other: () => "Something in this room can't be saved. Undo your last edits, then close the room. The browser console "
        + 'has the details.',
});

/** The engine's three sentences, each with the words it becomes. They speak of blocks, so they need a room with one. */
const ENGINE_REASONS = Object.freeze([
    [/^extractPathsAndObstacles: the block-world search under \{.*\} exceeded \d+ states$/, CLOSE_REFUSAL_TEXTS.tooManyPositions],
    [/^extractPathsAndObstacles: obstacle '(.+)' clear_rule kind '.*' is not one the block-world search can price/,
        (m) => CLOSE_REFUSAL_TEXTS.noRule(m[1])],
    [/^extractPathsAndObstacles: a block world's item axis has \d+ items, over the cap \d+/, CLOSE_REFUSAL_TEXTS.tooManyItems],
]);

/** The first exit the set's links name in `room` that the edited world no longer has, or null. */
function linkedButGone(record, room, world) {
    for (const link of record?.overlay?.links ?? []) {
        for (const end of [link.from, link.to]) if (end?.[0] === room && !world.exits.has(end[1])) return end[1];
    }
    return null;
}

/**
 * The first of a WORLD's links that needs an exit the edited room had and has no more, or null. A world keeps the links
 * between its parts itself (`world.links`), so the room's own close can't know about them, and with such a link the world
 * does not derive any more.
 * @returns {{exit: string, part: string|null}|null} `part`: where the link comes from; null for a one-way link that only
 *   leads OUT of the exit
 */
export function worldLinkToDeletedExit(links, { part, room, entry, world }) {
    if (!(world?.exits instanceof Map)) return null;
    const had = (exit) => (entry?.payload?.exits ?? []).some((e) => e.exit_id === exit);
    const gone = (end) => end?.part === part && end.room === room && had(end.exit) && !world.exits.has(end.exit);
    let out = null;
    for (const link of links ?? []) {
        if (gone(link.to)) return { exit: link.to.exit, part: link.from.part };
        if (!gone(link.from)) continue;
        if (!link.one_way) return { exit: link.from.exit, part: link.to.part };
        out ??= { exit: link.from.exit, part: null };
    }
    return out;
}

/**
 * @param {Error} error         what `closeRoomSession` threw
 * @param {object} o.record     the set record (`{library, overlay}`) the room was to go back into
 * @param {number} o.room       the room's index in it
 * @param {object} o.world      the room session's world, with its edits
 * @param {number} [o.shown]    the room number the page shows (a WORLD's strip numbers the rooms of all its parts)
 */
export function mazeCloseRefusalText(error, { record, room, world, shown = room }) {
    const opening = CLOSE_REFUSAL_TEXTS.notClosed(shown, record?.library?.entries?.[room]?.entry_id);
    if (error?.loss?.noTileFor !== undefined) return `${opening} ${CLOSE_REFUSAL_TEXTS.noFreeTile(error.loss.noTileFor)}`;
    if (error?.loss) return `${opening} ${closedRoomLossSentence(error.loss)}`;
    return `${opening} ${reasonOf(String(error?.message ?? error), { record, room, world, shown })}`;
}

function reasonOf(message, { record, room, world, shown }) {
    if (!(world?.exits instanceof Map)) return CLOSE_REFUSAL_TEXTS.other();
    // the close asks these first, so they are the reason whenever they answer
    const halfBuilt = strikeFeatureProblem(world) ?? newMechanismProblem(world, openedMechanismProblems(record?.library?.entries?.[room]));
    if (halfBuilt !== null) return halfBuilt;
    if (world.blocks?.size > 0) {
        for (const [re, say] of ENGINE_REASONS) {
            const m = re.exec(message);
            if (m) return say(m);
        }
    }
    const gone = / overlay link\(s\) name exit\(s\) it does not have\./.test(message) ? linkedButGone(record, room, world) : null;
    return gone === null ? CLOSE_REFUSAL_TEXTS.other() : CLOSE_REFUSAL_TEXTS.linkedExit(gone, shown);
}
