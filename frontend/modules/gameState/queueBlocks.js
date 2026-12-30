/**
 * gameState/queueBlocks — the Loops queue as a list of blocks. Pure, and not used by the app yet.
 *
 * A block is one stay in a room: `{id, region, number, steps, wayOut, door, made}`.
 *   region   the region it was entered by. The ROOM is what `roomNameOf` calls it: its level where the world has such, else the region
 *            itself. The block's name is that and `number`.
 *   steps    path entries, done in this order: checks, explores.
 *   wayOut   path entries too, or null: what the game asks for the way (its paid moves), and last the move that leaves the room.
 *   door     the way in it was made for, `{sourceRegion, exitUsed}`; null for the first block.
 *   made     it came from CHANGING a way out: it goes again, while it is empty, when that way out is changed once more.
 * An entry is kept as it is, whatever happens around it; `stepIdOf` names it. Ids of blocks and steps never change.
 *
 * THE RULE: a way out leads to the block RIGHT BEHIND it. So the way is one pass over the blocks: do a block, take its way out, go
 * on with the next block of the room the player is in. The others are passed over: they stay where they are, and are drawn grey.
 * A block without a way out leaves the player in the room, so the next block of that room goes on. An EMPTY block is on the way only
 * when a move leads into it; else one that was left over would take the place of the block meant.
 *
 * ⚠ NOT DECIDED, so refused: a move between two parts of one room. Whether the queue has such entries at all is open.
 */
import { patchedEntry, stepIdOf } from './pathEntry.js';

const isEmpty = (block) => block.steps.length === 0 && !block.wayOut;
/** The entries of a block in the order they are played. */
export const entriesOf = (block) => [...block.steps, ...(block.wayOut ?? [])];
const sameMove = (a, b) => ['sourceRegion', 'destinationRegion', 'exitUsed'].every((key) => a[key] === b[key]);
/** `entry`, standing for the same step as `old`. */
const inPlaceOf = (old, entry) => patchedEntry(old, { ...Object.fromEntries(Object.keys(old).map((key) => [key, undefined])), ...entry });

export class QueueBlocks {
    /** `start`: the region a loop starts in. `roomNameOf`: the room of a region (`keyOf` of `loops/levelBlocks.js`). */
    constructor(start, roomNameOf = (region) => region) {
        this.start = start;
        this.roomNameOf = roomNameOf;
        this._lastId = 0;
        this.clear();
    }

    /** The blocks of a path that a program wrote. */
    static of(path, start, roomNameOf) {
        const list = new QueueBlocks(start, roomNameOf);
        list.append(path);
        return list;
    }

    /** One empty block is left: the room the loop starts in. */
    clear() {
        this._begin(this.start);
    }

    _begin(region) {
        this._numbers = new Map(); // of each room, the last number given
        this.blocks = [];
        this.blocks.push(this._newBlock(region, null, false));
    }

    // ---- what is where

    roomOf(block) {
        return this.roomNameOf(block.region);
    }

    /** The flat list. */
    path() {
        return this.blocks.flatMap(entriesOf);
    }

    /** The block a step is in; null when it is gone. */
    blockOf(stepId) {
        return this.blocks.find((block) => entriesOf(block).some((entry) => stepIdOf(entry) === stepId)) ?? null;
    }

    /** The room a block's way out leads to. */
    _leadsTo(block) {
        return this.roomNameOf(block.wayOut.at(-1).destinationRegion);
    }

    /**
     * The blocks the player comes through, in order. From the start, or `behind` a block, for a player who has done it.
     */
    way(behind = null) {
        const from = behind ? this.blocks.indexOf(behind) + 1 : 0;
        let room = this.roomOf(behind ?? this.blocks[0]);
        let entered = !behind;
        const leave = (block) => { if (block.wayOut) [room, entered] = [this._leadsTo(block), true]; };
        if (behind) leave(behind);
        const way = [];
        for (const block of this.blocks.slice(from)) {
            if (this.roomOf(block) !== room || (!entered && isEmpty(block))) continue;
            entered = false;
            way.push(block);
            leave(block);
        }
        return way;
    }

    /** The block the way ends in: what is added to the queue goes on from there. */
    endBlock() {
        return this.way().at(-1);
    }

    /** The first step of the way; null when nothing is on it. */
    firstStep() {
        return this._firstOf(this.way());
    }

    /** The step that is played after `stepId`; null at the way's end. */
    stepAfter(stepId) {
        const block = this.blockOf(stepId), own = entriesOf(block).map(stepIdOf);
        return own[own.indexOf(stepId) + 1] ?? this._firstOf(this.way(block));
    }

    _firstOf(blocks) {
        const entry = blocks.flatMap(entriesOf)[0];
        return entry ? stepIdOf(entry) : null;
    }

    /**
     * The blocks that are not on the way, each with its word: 'skipped' in front of where the queue is, else "doesn't fit".
     * `done`: the ids of the steps done in this loop; `at`: the step the queue stands at, or the last one done; null before the first.
     */
    offWay({ done = new Set(), at = null } = {}) {
        const here = at === null ? null : this.blockOf(at);
        const on = new Set(here ? [here, ...this.way(here)] : this.way());
        const place = this.blocks.indexOf(here);
        if (here) {
            for (const block of this.blocks) if (entriesOf(block).some((entry) => done.has(stepIdOf(entry)))) on.add(block);
            // An empty block the player came through has no step that says so.
            for (const block of this.way()) if (isEmpty(block) && this.blocks.indexOf(block) < place) on.add(block);
        }
        return new Map(this.blocks.flatMap((block, i) => (on.has(block) ? [] : [[block, i < place ? 'skipped' : "doesn't fit"]])));
    }

    // ---- edits

    /** A number is not given twice: the name of a block that went is not another one's. */
    _newBlock(region, door, made) {
        const room = this.roomNameOf(region), number = (this._numbers.get(room) ?? 0) + 1;
        this._numbers.set(room, number);
        return { id: ++this._lastId, region, number, steps: [], wayOut: null, door, made };
    }

    _behind(block, added) {
        this.blocks.splice(this.blocks.indexOf(block) + 1, 0, added);
        return added;
    }

    /** The block behind `block` goes if it is empty: nothing leads there any more. */
    _dropEmptyBehind(block) {
        const i = this.blocks.indexOf(block) + 1;
        if (this.blocks[i] && isEmpty(this.blocks[i])) this.blocks.splice(i, 1);
    }

    /** A step into a block, in front of its way out. */
    add(block, entry) {
        block.steps.push(entry);
    }

    /**
     * The block's way out is `move` from now on. The block behind it is taken when it is that room already; else a new, empty one is
     * put right behind, and the old ones stay where they are with all they hold.
     * `paid`: the entries the game asks for in front of it. The move keeps the id of the one it replaces.
     * @returns {boolean} whether anything changed
     */
    setWayOut(block, move, paid = []) {
        const room = this.roomNameOf(move.destinationRegion);
        if (room === this.roomNameOf(move.sourceRegion)) throw new Error(`queueBlocks: a move inside ${room} is not decided`);
        const old = block.wayOut?.at(-1);
        if (old && sameMove(old, move)) return false;
        const changed = !!block.wayOut;
        if (changed && this.blocks[this.blocks.indexOf(block) + 1]?.made) this._dropEmptyBehind(block);
        block.wayOut = [...paid, old ? inPlaceOf(old, move) : move];
        const door = { sourceRegion: move.sourceRegion, exitUsed: move.exitUsed ?? null };
        const next = this.blocks[this.blocks.indexOf(block) + 1];
        if (next && this.roomOf(next) === room) next.door = door;
        else this._behind(block, this._newBlock(move.destinationRegion, door, changed));
        return true;
    }

    /**
     * Take a step out. With any entry of a way out the whole way out goes: a paid move without its crossing is worth nothing. The block
     * stays, unless it is empty then and no move leads into it; the first one always stays.
     */
    remove(stepId) {
        const block = this.blockOf(stepId);
        if (!block) return false;
        if (block.wayOut?.some((entry) => stepIdOf(entry) === stepId)) {
            block.wayOut = null;
            this._dropEmptyBehind(block);
        } else block.steps = block.steps.filter((entry) => stepIdOf(entry) !== stepId);
        const before = this.blocks[this.blocks.indexOf(block) - 1];
        if (before && !before.wayOut && isEmpty(block)) this.blocks.splice(this.blocks.indexOf(block), 1);
        return true;
    }

    /**
     * Entries that a program planned, behind the end of the way. One that happens in another room than the way has come to gets a
     * block of its own there; it is passed over, as it is in the flat list.
     */
    append(entries) {
        let block = this.endBlock();
        for (const entry of entries) {
            if (this.roomNameOf(entry.sourceRegion) !== this.roomOf(block)) {
                if (this.blocks.length === 1 && isEmpty(block)) { // a queue may begin behind a menu
                    this._begin(entry.sourceRegion);
                    [block] = this.blocks;
                } else block = this._behind(block, this._newBlock(entry.sourceRegion, null, false));
            }
            if (entry.type !== 'regionMove') this.add(block, entry);
            else {
                this.setWayOut(block, entry);
                block = this.blocks[this.blocks.indexOf(block) + 1];
            }
        }
    }
}
