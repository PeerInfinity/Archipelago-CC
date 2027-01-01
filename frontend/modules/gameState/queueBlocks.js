/**
 * gameState/queueBlocks — the Loops queue as a list of blocks: in Loop mode gameState keeps it here and makes its path from it. Pure.
 *
 * A block is one stay in a room: `{id, region, number, steps, wayOut, door, made}`.
 *   region   the region it was entered by. The ROOM is its level or place where the world has such (`loops/levelBlocks.js`), else the
 *            region itself. The block's name is that and `number`.
 *   steps    path entries, done in this order: checks, explores.
 *   wayOut   path entries too, or null: what the game asks for the way (its paid moves), and last the move that leaves the room. A
 *            game's paid move can leave the room by itself (`endsBlock`, `leadsTo`); a plain move behind it is part of the same way out.
 *   door     the way in it was made for, `{sourceRegion, exitUsed}`; null for the first block.
 *   made     it came from CHANGING a way out: it goes again, while it is empty, when that way out is changed once more.
 * An entry stands for the same step whatever happens around it; `stepIdOf` names it. Ids of blocks and steps never change. Its
 * `instanceNumber` is its block's number, a move's that of the block it leads into: with its room it names that block.
 *
 * THE RULE: a way out leads to the block RIGHT BEHIND it. So the way is one pass over the blocks: do a block, take its way out, go
 * on with the next block of the room the player is in. The others are passed over: they stay where they are, and are drawn grey.
 * A block without a way out leaves the player in the room, so the next block of that room goes on. An EMPTY block is on the way only
 * when a move leads into it; else one that was left over would take the place of the block meant.
 *
 * A move between two parts of one room is no entry of the queue (`_isInner` in state.js leaves it out); here it is an error.
 */
import { NO_LEVELS } from '../loops/levelBlocks.js';
import { patchedEntry, stepIdOf } from './pathEntry.js';

const isEmpty = (block) => block.steps.length === 0 && !block.wayOut;
/** The entries of a block in the order they are played. */
export const entriesOf = (block) => [...block.steps, ...(block.wayOut ?? [])];
const sameMove = (a, b) => ['sourceRegion', 'destinationRegion', 'exitUsed'].every((key) => a[key] === b[key]);
/** `entry`, standing for the same step as `old`. */
const inPlaceOf = (old, entry) => patchedEntry(old, { ...Object.fromEntries(Object.keys(old).map((key) => [key, undefined])), ...entry });

export class QueueBlocks {
    /** `start`: the region a loop starts in. `levels`: `levelBlocksOf`'s answer. */
    constructor(start, levels = NO_LEVELS) {
        this.start = start;
        this.levels = levels;
        this._lastId = 0;
        this.clear();
    }

    /** The blocks of a path that a program wrote. */
    static of(path, start, levels) {
        const list = new QueueBlocks(start, levels);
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
        return this.levels.keyOf(block.region);
    }

    /** The flat list. */
    path() {
        return this.blocks.flatMap(entriesOf);
    }

    /** The block of `region`'s room with that number, or null. */
    named(region, number) {
        const room = this.levels.keyOf(region);
        return this.blocks.find((block) => block.number === number && this.roomOf(block) === room) ?? null;
    }

    /**
     * Where a block stands in the flat list: `at` the index before its way out, or behind its steps; `leaving` the indexes of its
     * way out; `anchor` the index its place is told by: its way out, else its last step, else the way into it; null without one.
     */
    placeOf(block) {
        const i = this.blocks.indexOf(block), before = this.blocks.slice(0, i).flatMap(entriesOf).length, at = before + block.steps.length;
        const anchor = block.wayOut ? at : block.steps.length > 0 ? at - 1 : this.isEntered(block) ? before - 1 : null;
        return { at, leaving: (block.wayOut ?? []).map((_, k) => at + k), anchor };
    }

    /** The block a step is in; null when it is gone. */
    blockOf(stepId) {
        return this.blocks.find((block) => entriesOf(block).some((entry) => stepIdOf(entry) === stepId)) ?? null;
    }

    /** The region a block's way out leads to; null when only its game knows. */
    _leadsTo(block) {
        const last = block.wayOut.at(-1);
        return last.type === 'regionMove' ? last.destinationRegion : this.levels.leadsTo(last);
    }

    /** Does a move lead into this block? */
    isEntered(block) {
        return !!this.blocks[this.blocks.indexOf(block) - 1]?.wayOut;
    }

    /**
     * The blocks the player comes through, in order. From the start, or `behind` a block, for a player who has done it.
     */
    way(behind = null) {
        const from = behind ? this.blocks.indexOf(behind) + 1 : 0;
        let room = this.roomOf(behind ?? this.blocks[0]);
        let entered = !behind;
        const leave = (block) => {
            if (!block.wayOut) return;
            const to = this._leadsTo(block);
            [room, entered] = [to === null ? null : this.levels.keyOf(to), true]; // null: whatever follows fits
        };
        if (behind) leave(behind);
        const way = [];
        for (const block of this.blocks.slice(from)) {
            if ((room !== null && this.roomOf(block) !== room) || (!entered && isEmpty(block))) continue;
            [room, entered] = [this.roomOf(block), false];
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

    // ---- as the panels and the player read it

    /**
     * The blocks in the shape of `resolveQueueBlocks` (`loops/blockIdentity.js`, which describes it), in the order of the list.
     *   - A plain move behind a game's paid one is shown in the block it leads INTO: the paid one has led there already.
     *   - A room that only a paid move leads to has no block before something is in it; nor has the start while nothing happens there.
     * `region`: the one the block was entered by. `places`: of each entry, its block's place in the list.
     * `first`: the first block's `{region, name, instance}`, also while it is empty. `shown`: what stands for an
     * entry in the answer; one it has nothing for is left out.
     */
    resolved(shown = (entry) => entry) {
        const { groups, keyOf, endsBlock, startsIn } = this.levels;
        const numberOf = (entry) => entry.instanceNumber || 1;
        const visits = [], byKey = new Map(), indexToBlock = new Map(), fitting = new Set(), rooms = [], after = [], places = [];
        const way = new Set(this.way());
        let wayIn = []; // of the block that comes next: the entries of the way out into it, from the one that leaves the block before
        for (const [place, block] of this.blocks.entries()) {
            const name = this.roomOf(block), key = `${name}#${block.number}`, [led, ...behindIt] = wayIn;
            const isMove = led?.entry.type === 'regionMove'; // else a game's paid move, and what stands behind it is shown here
            const visit = { key, name, region: block.region, place, instance: block.number, actions: [], enteredVia: isMove || !led ? block.door : null, entrances: [] };
            const show = ({ entry, index }) => {
                visit.actions.push({ pathEntry: entry, index, instanceNumber: numberOf(entry) });
                indexToBlock.set(index, { region: name, instance: block.number, key });
            };
            behindIt.forEach(show);
            const out = [];
            for (const own of entriesOf(block)) {
                const entry = shown(own);
                if (!entry) continue;
                const here = { entry, index: rooms.length };
                places.push(place);
                const leaves = entry.type === 'regionMove' || endsBlock(entry);
                rooms.push(keyOf(startsIn(entry)));
                const to = entry.type === 'regionMove' ? entry.destinationRegion : endsBlock(entry) ? this.levels.leadsTo(entry) : startsIn(entry);
                after.push(to ? keyOf(to) : null);
                if (way.has(block)) fitting.add(here.index);
                if (out.length === 0) show(here);
                if (out.length > 0 || leaves) out.push(here);
            }
            if (isMove) visit.entrances.push({ index: led.index, region: led.entry.destinationRegion, instance: numberOf(led.entry), via: block.door, kept: false });
            if (groups.has(name)) {
                const into = [led, ...behindIt].findLast((e) => e?.entry.type === 'regionMove')?.entry, first = visit.actions[0]?.pathEntry;
                visit.anchors = into ? [{ region: into.destinationRegion, instance: numberOf(into) }]
                    : [{ region: first ? startsIn(first) : block.region, instance: first && first.type !== 'regionMove' ? numberOf(first) : 1 }];
            }
            if (visit.actions.length > 0 || (block !== this.blocks[0] && (isMove || !led))) {
                visits.push(visit);
                byKey.set(key, visit);
            }
            wayIn = out;
        }
        const [first] = this.blocks;
        return { visits, byKey, indexToBlock, fitting, rooms, after, places, first: { region: first.region, name: this.roomOf(first), instance: first.number } };
    }

    // ---- edits

    /** Every entry carries its block's number, a move that of the block it leads into. */
    _numberEntries() {
        this.blocks.forEach((block, i) => {
            const numbered = (entry, number) => (entry.instanceNumber === number ? entry : patchedEntry(entry, { instanceNumber: number }));
            block.steps = block.steps.map((entry) => numbered(entry, block.number));
            block.wayOut &&= block.wayOut.map((entry) => numbered(entry, (entry.type === 'regionMove' && this.blocks[i + 1]?.number) || block.number));
        });
    }

    _highestNumber(room) {
        return Math.max(0, ...this.blocks.filter((block) => this.roomOf(block) === room).map((block) => block.number));
    }

    /** A number is not given twice: the name of a block that went is not another one's. In a level or place the highest one there counts. */
    _newBlock(region, door, made) {
        const room = this.levels.keyOf(region);
        const number = (this.levels.groups.has(room) ? this._highestNumber(room) : this._numbers.get(room) ?? 0) + 1;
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
        this._numberEntries();
    }

    /**
     * The block's way out is `move` from now on: a move, or a game's paid move that leaves the room by itself. The block behind it is taken when it is that room already; else a new, empty one is
     * put right behind, and the old ones stay where they are with all they hold.
     * `paid`: the entries the game asks for in front of it. The move keeps the id of the one it replaces.
     * @returns {boolean} whether anything changed
     */
    setWayOut(block, move, paid = []) {
        const changed = this._setWayOut(block, move, paid);
        this._numberEntries();
        return changed;
    }

    /** `joins`: a block that stands right behind and is the room this leads to is led into; else a new one always is. */
    _setWayOut(block, move, paid = [], joins = true) {
        const { keyOf } = this.levels, isMove = (entry) => entry?.type === 'regionMove';
        if (isMove(move) && keyOf(move.destinationRegion) === keyOf(move.sourceRegion)) throw new Error(`queueBlocks: a move inside ${keyOf(move.sourceRegion)} is no entry`);
        const old = block.wayOut?.at(-1);
        if (isMove(old) && isMove(move) && sameMove(old, move)) return false;
        const changed = !!block.wayOut;
        if (changed && this.blocks[this.blocks.indexOf(block) + 1]?.made) this._dropEmptyBehind(block);
        block.wayOut = [...paid, isMove(old) && isMove(move) ? inPlaceOf(old, move) : move];
        const to = this._leadsTo(block), next = this.blocks[this.blocks.indexOf(block) + 1];
        if (to !== null) { // else it gets no block behind it: nobody knows which
            const door = { sourceRegion: move.sourceRegion, exitUsed: move.exitUsed ?? null };
            if (joins && next && this.roomOf(next) === keyOf(to)) next.door = door;
            else this._behind(block, this._newBlock(to, door, changed));
        }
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
        this._dropIfLost(block);
        this._beginAnew();
        this._numberEntries();
        return true;
    }

    /** The block gets other steps; it stays where it is, with its way out. */
    setSteps(block, entries) {
        block.steps = [...entries];
        this._numberEntries();
    }

    /** A queue that began in another room than the loop does begins in the loop's again once nothing is left in its first block. */
    _beginAnew() {
        const [first] = this.blocks;
        if (!isEmpty(first) || this.roomOf(first) === this.levels.keyOf(this.start)) return;
        this.blocks.shift();
        if (this.blocks.length > 0 && this.roomOf(this.blocks[0]) === this.levels.keyOf(this.start)) this.blocks[0].door = null;
        else this.beginAtStart();
    }

    /** An empty block of the loop's start in front of all others. */
    beginAtStart() {
        const room = this.levels.keyOf(this.start), last = this._numbers.get(room);
        const first = this._newBlock(this.start, null, false);
        if (!this.named(this.start, 1)) { // its own number, and no other is used up
            first.number = 1;
            this._numbers.set(room, Math.max(last ?? 1, 1));
        }
        this.blocks.unshift(first);
        return first;
    }

    /** An empty block that no move leads into goes; the first one stays. */
    _dropIfLost(block) {
        const i = this.blocks.indexOf(block);
        if (i > 0 && isEmpty(block) && !this.isEntered(block)) this.blocks.splice(i, 1);
    }

    /** What `trim` at this block takes out: what is done there and all that stands behind it. Null for a grey block that no move leads into, where it cuts nothing. */
    trimmedBy(block) {
        const i = this.blocks.indexOf(block);
        if (i > 0 && !this.isEntered(block) && !this.way().includes(block)) return null;
        return this.blocks.slice(i).flatMap(entriesOf);
    }

    /** "Trim Path": the queue ends where the player comes into this block; at the first one everything goes. Numbers that went are given again. */
    trim(block) {
        if (this.trimmedBy(block) === null) return false;
        if (block === this.blocks[0]) {
            this.clear();
            return true;
        }
        this.blocks.length = this.blocks.indexOf(block) + 1;
        Object.assign(block, { steps: [], wayOut: null });
        this._dropIfLost(block);
        this._numbers = new Map(this.blocks.map((b) => [this.roomOf(b), this._highestNumber(this.roomOf(b))]));
        this._numberEntries();
        return true;
    }

    /**
     * Entries that a program planned, behind the end of the way. One that happens in another room than the way has come to gets a
     * block of its own there; it is passed over, as it is in the flat list.
     * `joins`: as a click does, which finds the block again that a way out led to before it was taken out (`_setWayOut`), and the one that the entry before it got.
     */
    append(entries, { joins = true } = {}) {
        const { keyOf, startsIn, endsBlock } = this.levels;
        let block = this.endBlock(), led = false; // `led`: the entry before this one was a paid move, which has led into `block`
        const behind = () => this.blocks[this.blocks.indexOf(block) + 1];
        for (const entry of entries) {
            const from = startsIn(entry); // a plain move behind a paid one happens where that one has led
            const before = this.blocks[this.blocks.indexOf(block) - 1];
            if (from !== entry.sourceRegion && (led || isEmpty(block)) && before?.wayOut && endsBlock(before.wayOut.at(-1)) && this.roomOf(block) === keyOf(from)) {
                before.wayOut.push(entry);
                led = false;
                continue;
            }
            // A way out that leads where only the game knows has no block behind it: what comes next, in this room too, begins one.
            if (block.wayOut || keyOf(from) !== this.roomOf(block)) {
                if (this.blocks.length === 1 && isEmpty(block)) { // a queue may begin behind a menu
                    this._begin(from);
                    [block] = this.blocks;
                } else if (joins && behind() && !behind().wayOut && this.roomOf(behind()) === keyOf(from)) block = behind();
                else block = this._behind(block, this._newBlock(from, null, false));
            }
            const leaves = entry.type === 'regionMove' ? from === entry.sourceRegion : endsBlock(entry);
            led = leaves && entry.type !== 'regionMove';
            if (!leaves) block.steps.push(entry);
            else {
                this._setWayOut(block, entry, [], joins);
                if (this._leadsTo(block) !== null) block = behind();
            }
        }
        this._numberEntries();
    }
}
