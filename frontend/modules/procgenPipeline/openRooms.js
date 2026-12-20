/**
 * openRooms — **THE ROOMS ONE PANEL HAS OPEN IN OTHER EDITORS.**
 *
 * The maze lab, the Seedling lab and the bounce editor stand side by side, so one panel (the pipeline, the APWorld
 * Editor) can have a room open in each at once. Each is remembered until IT ends: opening a second one, in another
 * editor, says nothing about the first (leave-lab-without-close, ⚖ the maintainer 2026-12-20: only CLOSE saves, and a
 * room whose world was replaced is given up).
 *
 * An entry is `{key, name, editor, handle, over, …}`: `key` is the panel's own (what "the same room" means there),
 * `handle` the door's answer (null until it has answered, and for a `panel` door, which answers none), `over` once this
 * panel has nothing more to do with that room.
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/** Which editor a substrate's rooms open in: two substrates that share a lab page share its one room. */
const editorOf = (substrate) => substrateRegistry.get(substrate)?.roomEditor?.page ?? substrate;

const isOpen = (entry) => Boolean(entry.handle?.isOpen?.());

export function createOpenRooms() {
    /** In the order they were opened. */
    const rooms = new Map();
    const end = (entry) => {
        entry.over = true;
        if (rooms.get(entry.key) === entry) rooms.delete(entry.key);
    };
    const close = (entry) => {
        end(entry);
        try { entry.handle?.close?.(); } catch { /* the other panel may be mid-teardown */ }
    };
    return {
        all: () => [...rooms.values()],
        /** The room opened last, or null. */
        last: () => [...rooms.values()].at(-1) ?? null,
        /** The entry of that very room, when its editor has it open right now. */
        openAt: (key) => (rooms.has(key) && isOpen(rooms.get(key)) ? rooms.get(key) : null),
        /**
         * A press, when `openAt(key)` is null (ask in the same tick). Answers the new entry. ⛔ A room that is really open is NOT given
         * up for it (the lab refuses the second itself). One in the SAME editor that is still on its way, or whose
         * editor cannot say, is: without a word, because this press has taken its place.
         */
        start(key, substrate, facts) {
            const editor = editorOf(substrate);
            for (const entry of [...rooms.values()]) if (entry.editor === editor && !isOpen(entry)) close(entry);
            const entry = { ...facts, key, editor, handle: null, over: false };
            rooms.set(key, entry);
            return entry;
        },
        /** The door has answered. False when the entry was given up meanwhile: the room is then closed as well. */
        opened(entry, handle) {
            entry.handle = handle ?? null;
            if (!entry.over) return true;
            close(entry);
            return false;
        },
        end,
        close,
    };
}
