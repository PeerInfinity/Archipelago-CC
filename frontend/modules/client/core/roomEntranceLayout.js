/**
 * client/core/roomEntranceLayout — **WHERE A ROOM'S SHUFFLED ENTRANCES LEAD, AS ITS SLOT DATA SAYS** (slice
 * rules-er-layout-to-client; ⚖ the maintainer 2026-12-22 "Build it").
 *
 * A world_generator world with an `entrance_shuffle` option (Seedling Playthrough's `shuffle_staircases`) sends its
 * layout as `slot_data.entrance_layout` = `{format, option, er, entrance_randomization}`, whether or not its rules
 * document fits the slot's cap (`world_generator/ext_template/_entrance_shuffle.py`). The document it sends already has
 * the layout in it; rules the player has of their own do not, and are laid out with it (`procgenCore/entranceLayout.js`).
 *
 * ⛔ A shuffled room is NEVER played with another layout: what can't be laid out is refused, by name.
 */

import { hasLayout } from '../../procgenCore/entranceLayout.js';
import { WORLDGEN_RULES_OMITTED_KEY } from './localRulesOverlay.js';

/** The slot_data key, and the format this client reads: `LAYOUT_KEY` / `LAYOUT_FORMAT` of `_entrance_shuffle.py` (a test holds them equal). */
export const ENTRANCE_LAYOUT_KEY = 'entrance_layout';
export const ENTRANCE_LAYOUT_FORMAT = 1;

/**
 * How a world made BEFORE the layout was sent says that its entrances are shuffled: the `reason` of its
 * `worldgen_rules_omitted` note (the text those packages were generated with; nothing newer writes it). ⚠ Such a world
 * with `rules_in_slot_data_max_kb: 0` sent nothing at all, so that room can't be told from an unshuffled one.
 */
const OLDER_NOTE = /^(\w+) is on, and this world's rules file has the entrances unshuffled$/;

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** What the option shuffles, in the player's words: `shuffle_staircases` → `staircases`. */
export const shuffledThings = (option) => /^shuffle_(\w+)$/.exec(option ?? '')?.[1].replaceAll('_', ' ') ?? 'entrances';

/** A shuffled room this client won't play. `message` is the reason alone, a sentence without its full stop. */
export class RoomLayoutRefusal extends Error {
    constructor(message) {
        super(message);
        this.name = 'RoomLayoutRefusal';
    }
}

/**
 * The room's layout: null when the room says nothing of one, `{option, er, block}` when it can be read, else
 * `{option, refusal}`.
 */
export function readRoomLayout(slotData) {
    const sent = slotData?.[ENTRANCE_LAYOUT_KEY];
    if (sent === undefined || sent === null) {
        const older = OLDER_NOTE.exec(slotData?.[WORLDGEN_RULES_OMITTED_KEY]?.reason ?? '');
        if (!older) return null;
        return { option: older[1], refusal: "the room doesn't say where they lead, because it was made with an older version of "
            + `the world. The host can generate it again with the current version, or with ${older[1]} off` };
    }
    const option = typeof sent.option === 'string' ? sent.option : null;
    if (sent.format !== ENTRANCE_LAYOUT_FORMAT) {
        const newer = Number(sent.format) > ENTRANCE_LAYOUT_FORMAT;
        return { option, refusal: `the room says where they lead in a way this client can't read (format ${sent.format}, this client reads `
            + `${ENTRANCE_LAYOUT_FORMAT})${newer ? '. Reload the page to get the newest client' : ''}` };
    }
    const block = sent.entrance_randomization;
    if (!isPlain(sent.er) || !Array.isArray(block?.placements) || block.placements.length === 0) {
        return { option, refusal: "the room's list of where they lead is damaged" };
    }
    return { option, er: sent.er, block };
}

/** The option that shuffled this document's entrances when its seed was generated, or null (`source.option`; a preset
 * whose world IS a shuffled one, like `seedling_er`, names none). */
export const shuffledByOption = (doc, player) => doc?.entrance_randomization?.[String(player)]?.source?.option ?? null;

/** Whether `doc`'s entrances are the room's (`layout` as `readRoomLayout` gives it). */
export function fitsRoomLayout(doc, player, layout) {
    if (!layout) return shuffledByOption(doc, player) === null;
    return !layout.refusal && hasLayout(doc, player, layout.block);
}

/** The refusal in full, as the console prints it and the waiting panels show it. */
export const roomLayoutRefusalMessage = (game, option, why) => `This ${game} room can't be played here. Its `
    + `${shuffledThings(option)} are shuffled, and ${why}. Playing on would send you to the wrong places, so nothing is loaded.`;

/** The same for rules of another seed in a room that isn't shuffled. */
export const otherLayoutMessage = (option) => `the ${shuffledThings(option)} in these rules are shuffled for another seed, and this room's are not`;
