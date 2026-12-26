/**
 * mazeRomReplay — a recording played on the ROM (⚖ the maintainer 2026-12-25, d9a18e04). Its entries stand in the panel's queue as in the
 * JS view; the panel's replay driver (`_startReplayDriver`) calls `tick` here while the NES view plays the room. Each entry is pressed
 * on the pad (`nesMaze/nesMazeDrive.js`) and ticked off with the ROM's answer. Nothing is planned: a step the ROM refuses, and that was
 * not refused when it was recorded, ends the replay as in the JS view.
 *
 * What a step sets off (its price, a check, a crossing, an exit) the ROM's session tells, as for a step by hand. A replay the Loops
 * queue started asks no gate and marks its region moves `fromLoop`; one from the panel's own list asks as a key does.
 */
import { ActionState } from '../shared/actionQueue/actionTypes.js';
import { ACTION_LOCATION_CHECK, ACTION_TURN, ACTION_USE, describeMazeAction } from './mazeKeys.js';
import { executeMazeEntry, isExitRefused, isRefused, isWaitingEntry } from './mazeQueueExecutor.js';
import { INPUT_WAIT, turnInput, useInput } from './mazeRoomEngine.js';

/** ⚖ the maintainer 2026-12-25 (8dd47418), word for word: what follows "Replay stopped at action 4 (move E): ". */
export const REPLAY_RESET_OR_LOADED = 'you pressed Reset or Load state';
export const REPLAY_NO_ANSWER = 'the NES game does not answer. Press Reset under NES ROM, then play on by hand.';
/** Not one of those (a new text, after `mazeRomWalk.js` ROM_NOT_STARTED). The ROM could not be built, for another reason than the ROM's own refusal (that one brings the JS view back). */
export const REPLAY_NOT_STARTED = 'the NES game did not start. Press Build ROM under NES ROM, then play on by hand.';
/** Instant stops for the page after this long: a stop of the page is one step longer at most, and the load of the next room. */
const INSTANT_PIECE_MS = 25;
/** Presses in a row the ROM may miss, as for a walk. */
const LOST_LIMIT = 5;

function inputOf(entry) {
    if (isWaitingEntry(entry)) return INPUT_WAIT;
    if (entry.actionType === ACTION_TURN) return turnInput(entry.actionId);
    return entry.actionType === ACTION_USE ? useInput(entry.actionId) : entry.actionId;
}

export class RomReplay {
    constructor(panel) {
        this.p = panel;
        this.rom = panel._nesView;
        this.drive = null; // the console's, while the replay plays it
        this.walk = null; // what the view asks while it does
        this.asked = false; // waiting for the ROM to be ready
        this.flight = null; // the press under way
        this.late = null; // a press called lost: the ROM may have read it after all
        this.lost = 0;
        this.over = false;
        this.waiting = false; // for an item (`_replayWaits`): the next call tries the step again
        this.broken = null; // why it cannot go on: Reset, Load state
        this.ending = null; // the player's keys that stop it, once the step under way is made
    }

    /** One entry, unless one is under way. */
    tick() {
        if (this.over) return;
        this.waiting = false;
        const { p, rom } = this;
        if (this.asked || this.flight) { rom.start(); return; } // the player has paused the console: the recording goes on
        if (this.broken) { this.fail(this.broken); return; }
        if (p._mazeQueue.isExhausted()) { this.finish(); return; }
        if (!rom.session) { if (!rom.building) this.fail(REPLAY_NOT_STARTED); return; }
        if (!this.drive) {
            this.walk = this._walk();
            this.drive = rom.startWalk(this.walk);
        }
        this.asked = true;
        rom.whenReady((why) => {
            this.asked = false;
            if (this.over) return;
            if (this.broken || why) this.fail(this.broken ?? REPLAY_NO_ANSWER);
            else if (this.ending) this.end();
            else this._press();
        });
    }

    _press() {
        const { p, drive, late } = this, entry = p._mazeQueue.currentEntry();
        this.late = null;
        this._takeRoom();
        if (late && late.entry === entry && drive.turns() !== late.turns) { this._settle(entry); return; }
        if (!entry || entry.actionType === ACTION_LOCATION_CHECK) { this._skip(entry); return; } // the ROM's check comes with its step
        if (p._replayWaits()) { this.waiting = true; return; } // not pressed, so no turn and no mana
        const evaluateRule = p._currentRuleEvaluator();
        const { gated, crossing, reason } = executeMazeEntry(p.world, p.state, entry,
            { inventoryOverride: p.externalInventory ?? undefined, clearanceOpts: evaluateRule ? { evaluateRule } : undefined });
        // refused by the gate when it was recorded, so nobody moved and no turn passed; a crossing whose exit was refused is told again
        if (gated && !crossing) { this._skip(entry, reason); return; }
        const f = this.flight = { entry, turns: drive.turns(), byLoops: p._loopsReplayEntries.has(entry), stays: gated === true, reason, now: null };
        p._mazeQueue.updateStatus(entry.entryId, { state: ActionState.ACTIVE });
        drive.press(inputOf(entry), ({ how }) => this._answered(f, how));
    }

    /** The replay is held: a press under way ends first, in a console the player has paused too. True when none is. */
    hold() {
        if (this.asked) { this.asked = false; this.drive?.forget(); }
        if (this.flight) this.rom.start();
        return !this.flight;
    }

    /** What the view asks while a press is under way; `undefined` and `false`: it goes on as for a key. */
    _walk() {
        const { p } = this;
        const refuse = (f, verdict) => { f.now = `${describeMazeAction(f.entry)} gated: ${verdict}`; };
        return {
            check: () => false,
            mayMove: (move) => {
                const f = this.flight;
                if (!f) return undefined;
                // a recording that says it has no way out takes none (⚖ the maintainer 2026-12-23, bf71e608)
                if (f.byLoops && p._loopsReplay?.noExit) f.stays = true;
                if (f.stays) return false;
                if (f.byLoops) return true;
                const exit = p._exitOfMove(move), verdict = (exit && p._exitGate()?.(exit, move.sourceRegion)) ?? true;
                if (verdict !== true) refuse(f, verdict);
                return verdict === true;
            },
            move: ({ crossing, ...move }) => {
                const f = this.flight;
                if (!f) return false;
                if (f.byLoops) {
                    p.apis.dispatcher.publish('user:regionMove', { ...move, fromLoop: true }, { initialTarget: 'bottom' });
                    return true;
                }
                const verdict = crossing ? p._crossGate()?.(move) ?? true : true;
                if (verdict !== true) refuse(f, verdict);
                return verdict !== true; // refused: told to nobody, and the ROM takes the step back
            },
            gone: () => {
                this.drive = this.flight = this.late = null;
                this.asked = false;
                p._tellReplayStill();
            },
        };
    }

    _answered(f, how) {
        this.flight = null;
        this._takeAnswer(f, how);
        this.p._tellReplayStill();
    }

    _takeAnswer(f, how) {
        const { p } = this;
        if (this.over) { this.drop(); return; } // the step led out of the room, or began a new loop: that has ended the replay
        if (how !== 'taken' && how !== 'refused') {
            this.late = f;
            this.lost += 1;
            if (this.lost >= LOST_LIMIT) this.fail(REPLAY_NO_ANSWER);
            else if (this.ending) this.end();
            return;
        }
        // `now`: the gate has just refused it, and the ROM counts no refusal for the step it took back
        const known = isRefused(f.entry) || isExitRefused(f.entry) || f.stays;
        this._settle(f.entry, f.now ?? (how === 'refused' ? f.reason ?? 'refused' : null), known);
    }

    /** An entry with nothing to press: the visit's list has it all the same, as in the JS view. */
    _skip(entry, reason = null) {
        if (entry) this.p._visitRecording?.rom.push({ ...entry });
        this._settle(entry, reason, true);
    }

    /** `entry` is played. `reason`: why it was refused; `known`: so it was when it was recorded. */
    _settle(entry, reason = null, known = false) {
        const { p } = this, q = p._mazeQueue, index = q.cursor;
        this.lost = 0;
        this._takeRoom();
        if (entry && q.currentEntry() === entry) { // else the player has cleared the list meanwhile
            p._queueRefusal = reason;
            const out = q.stepOne(() => { if (reason && !known) throw new Error(reason); return { reason }; });
            if (out?.state === ActionState.FAILED) {
                this.drop();
                p._abortReplay(index, out);
                return;
            }
        }
        if (this.ending) this.end(); else p.render();
    }

    _takeRoom() {
        const room = this.drive?.canRead() ? this.drive.readRoom() : null;
        if (room) this.p._takeRomRoom(room.state, room.region);
    }

    /** A key, or "Stop replay": over once the step under way is made. `keys`: the player's new ones, which the ROM is to hear then. */
    stop(keys = []) {
        if (this.over) return;
        this.ending = [...(this.ending ?? []), ...keys];
        if (!this.flight && !this.asked) this.end();
    }

    end() {
        this.over = true;
        this._rest(this.ending);
        this.p._endReplayInRoom();
        this.p.render();
    }

    finish() {
        this.drop();
        this.p._stopReplay({ fireCompletion: true });
        this.p.render();
    }

    fail(why) {
        const { p } = this, q = p._mazeQueue;
        this.flight = null;
        this.drop();
        p._abortReplay(q.cursor, { entry: q.currentEntry(), error: why });
    }

    /** The replay is over, whoever ended it; a press under way ends first (`_answered`). */
    drop() {
        this.over = true;
        if (!this.flight) this._rest();
    }

    /** The pad is the player's again. */
    _rest(keys = []) {
        if (!this.drive) return;
        this.drive = null;
        this.rom.endWalk(this.walk, keys);
    }

    /**
     * Instant: as many steps as fit into one piece, undrawn; the driver's next call goes on. Between two pieces the page draws and
     * hears keys, and no step is under way. A check told in here is paid once, answered or not, as in the JS view (`_inInstant`);
     * the names told stay with the panel from piece to piece.
     */
    drain() {
        const { p } = this, was = p._inInstant, end = performance.now() + INSTANT_PIECE_MS;
        p._inInstant = true;
        try {
            do {
                this.tick();
                if (this.over || this.waiting || (!this.asked && !this.flight && !this.rom.session)) return;
                if ((this.asked || this.flight) && !this.rom.instant() && !this.over) this.fail(REPLAY_NO_ANSWER);
            } while (!this.over && !this.waiting && performance.now() < end);
        } finally { p._inInstant = was; }
    }
}
