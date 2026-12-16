/**
 * mazeRoom/mazeExitPocket — **AN EXIT POCKET, FOUND BY NAME** (tile-d3-exit-pocket; ⚖ the maintainer 2026-12-07: "Repair pack +
 * validator", "Won't-play draft").
 *
 * In play, stepping onto a maze exit tile IS the crossing (`detectStepEvents` → `exit_cross`). So a target (an exit
 * tile or a location cell) that the entrance reaches ONLY across another exit's tile cannot be reached in the room
 * without leaving it and finding a way back in. The generator has refused to carve one since 7379b019dc
 * (`mazeRoomEngine.isDeadEndExit`); this is the same rule for a room nobody generated, a region-library entry or a
 * room drawn in the Maze Lab. ⚖ the maintainer: *"it would be better to avoid generating levels where this tr[ic]k is
 * necessary."*
 *
 * ⛓ THE MEASURE IS THE PLANNER'S OWN: `mazeAutopather.findPath` from the entrance, once with exits passable and once
 * with `excludeOtherExits` (the option the Playback Bot plans every in-room leg with). A target the first reaches and
 * the second does not is in a pocket. No inventory is passed, so obstacles are transparent: this is the GEOMETRY, and
 * a gated corridor is not a pocket.
 *
 * ⛓⛓ THE DOORWAY EXEMPTION, DERIVED (⚖ design-13): a level world's door is several exit tiles side by side, and the
 * atlas compiler names each one `<from> -> <to>`, a collision taking ` #n` (`regionAtlasCompiler.js`, `addExit`). A
 * pocket EXIT tile whose doorway (the 4-connected run of exit tiles with the SAME target, grown from it) holds a tile
 * the entrance DOES reach without crossing, is the same door's far tile: stepping on the near tile goes where it goes. It is not a pocket. The target
 * is `targetRegion` when the exit carries one; a captured library entry strips it (`captureTileGridLibraryEntry`), so
 * then it is the `-> <to>` of the exit's own name. An exit with neither has no known target and is never exempt.
 *
 * Pure: no DOM, no engine edit (the engine closure is untouched; this file only CALLS exported functions).
 */
import { deserializeMazeWorld, getExitAt } from './mazeRoomEngine.js';
import { findPath } from './mazeAutopather.js';

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** `<from> -> <to>` with an optional ` #n` collision suffix: the atlas compiler's AP exit name. */
const AP_EXIT_NAME = /^.+ -> (.+?)(?: #\d+)?$/;

/** The region an exit leads to: its `targetRegion`, else the `-> <to>` of its atlas name, else null. */
export function exitTargetOf(exit) {
    if (typeof exit?.targetRegion === 'string' && exit.targetRegion) return exit.targetRegion;
    const m = AP_EXIT_NAME.exec(String(exit?.exit_id ?? ''));
    return m ? m[1] : null;
}

/**
 * Every exit pocket of a deserialized tile-grid world.
 * @param {object} world  a maze world (`exits` and `items` are Maps)
 * @param {object} [o]
 * @param {boolean} [o.exemptDoorways=true]  the derived doorway exemption (a parameter only so a pin can show it bites)
 * @returns {Array<{kind: 'exit'|'item', id: string, x: number, y: number, exit: string}>} `exit` = the first exit
 *   tile the open route crosses
 */
export function exitPocketsOf(world, { exemptDoorways = true } = {}) {
    const from = world?.entrance;
    if (!from || !(world.exits instanceof Map)) return [];
    const route = (t, dead) => findPath(world, from, { kind: 'tile', x: t.x, y: t.y }, { excludeOtherExits: dead });
    const targets = [];
    for (const e of world.exits.values()) targets.push({ kind: 'exit', id: e.exit_id, x: e.x, y: e.y, ex: e });
    for (const [key, item] of world.items ?? new Map()) {
        const [x, y] = key.split(',').map(Number);
        targets.push({ kind: 'item', id: typeof item === 'string' ? item : (item?.id ?? item?.name ?? key), x, y });
    }
    const pockets = [];
    for (const t of targets) {
        if (t.x === from.x && t.y === from.y) continue;
        if (route(t, true)) continue;
        const open = route(t, false);
        if (!open) continue; // sealed, not a pocket
        if (exemptDoorways && t.kind === 'exit' && sameDoorReached(world, t, route)) continue;
        const crossed = open.steps.slice(1, -1).map((s) => getExitAt(world, s.x, s.y)).find(Boolean);
        pockets.push({ kind: t.kind, id: t.id, x: t.x, y: t.y, exit: crossed?.exit_id ?? null });
    }
    return pockets;
}

/**
 * The pocket exit's DOORWAY: the 4-connected run of exit tiles sharing its (known) target, grown from it. It is the
 * same door when the entrance reaches any other tile of that run without crossing (a 3x3 pit of `-> level_85` tiles
 * entered at one corner is one door, L84).
 */
function sameDoorReached(world, t, route) {
    const target = exitTargetOf(t.ex);
    if (target === null) return false;
    const seen = new Set([`${t.x},${t.y}`]);
    const queue = [t.ex];
    for (let i = 0; i < queue.length; i++) {
        const at = queue[i];
        for (const [dx, dy] of STEPS) {
            const sib = getExitAt(world, at.x + dx, at.y + dy);
            const k = `${at.x + dx},${at.y + dy}`;
            if (!sib || seen.has(k) || exitTargetOf(sib) !== target) continue;
            seen.add(k);
            if (route(sib, true)) return true;
            queue.push(sib);
        }
    }
    return false;
}

/** The sentence a pocket is refused in (validator error and won't-play draft alike). */
export function exitPocketSentence(p) {
    const what = p.kind === 'exit' ? `exit "${p.id}"` : `location slot "${p.id}"`;
    return `exit pocket: ${what} at (${p.x},${p.y}) is reachable from the entrance only across exit "${p.exit}" `
        + '— stepping onto an exit is the crossing, so the room cannot reach it';
}

/** Every capability-check message that is an exit pocket starts with this (`exitPocketSentence`). */
export const EXIT_POCKET_PREFIX = 'exit pocket:';
const isPocketMessage = (m) => typeof m === 'string' && m.startsWith(EXIT_POCKET_PREFIX);

/**
 * ⛓ The record's first pocketed maze room, as the sentence a save, a download and a report refuse it in: every maze
 * entry the record holds is asked (the library's, or each region-library part's in a world). Null when none.
 * @param {object} record  a set session's record (`{library, overlay}` or `{world, parts}`)
 * @returns {string|null}
 */
export function exitPocketRefusalOf(record) {
    const entries = [
        ...(record?.library?.entries ?? []),
        ...Object.values(record?.parts ?? {}).flatMap((part) => part?.entries ?? []),
    ];
    for (const entry of entries) {
        if (entry?.substrate !== 'maze' || !entry.payload) continue;
        const pockets = exitPocketsOf(deserializeMazeWorld(structuredClone(entry.payload)));
        if (pockets.length === 0) continue;
        return `the room "${entry.name ?? entry.entry_id}" has ${pockets.length} exit pocket(s): `
            + pockets.map(exitPocketSentence).join(' · ');
    }
    return null;
}

/**
 * ⛓⛓ THE MAZE LAB'S OPEN DOORS ONLY (⚖ design-13 ruling (C), 2026-12-07): a capability check whose `exit pocket:`
 * errors become WARNINGS, so a won't-play draft saved for a pocket, or a user's saved copy of a pack from before the
 * repair, still OPENS to be finished. ⛔ Only those messages move; every other capability error stays an error. Every
 * other caller (served packs, the pipeline's capture, the lab door's load check, the CLI, the check scripts) keeps the
 * plain check, so a pocket is refused there.
 * ⛓ The pocket is ASKED here too, of every maze entry, when `check` did not already name it: the standalone lab page
 * registers no substrate (`mazeLabView.js`), so its registry check answers nothing, and without this the page would
 * open a pocketed room with no word about it (measured: the in-app row's first run).
 */
export function pocketsAsWarnings(check) {
    return (entry) => {
        const res = check(entry) ?? {};
        const errors = res.errors ?? [];
        const named = errors.filter(isPocketMessage);
        if (named.length === 0 && entry?.substrate === 'maze' && entry.payload) {
            try {
                named.push(...exitPocketsOf(deserializeMazeWorld(structuredClone(entry.payload))).map(exitPocketSentence));
            } catch { /* a payload that does not deserialize is the validator's to name, not this check's */ }
        }
        return {
            errors: errors.filter((m) => !isPocketMessage(m)),
            warnings: [...(res.warnings ?? []), ...named],
        };
    };
}

/** The lab's ⚠ note for a library opened with pockets (empty when none): it names each pocket, and says it won't play. */
export function exitPocketNoteOf(warnings) {
    const pockets = (warnings ?? []).filter((w) => typeof w === 'string' && w.includes(EXIT_POCKET_PREFIX));
    if (pockets.length === 0) return '';
    return `⚠ WON'T PLAY until carved — ${pockets.length} exit pocket(s): ${pockets.join(' · ')}`;
}
