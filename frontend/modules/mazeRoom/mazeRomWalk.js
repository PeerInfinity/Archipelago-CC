/**
 * mazeRomWalk — the walker's steps in the NES view (nes-maze-rom S21; ⚖ the maintainer 2026-12-21 5dddbe40 Q2, "Make them play
 * the ROM"). The walker chooses goals and plans as ever (`mazeRoomVisualizer.js`); here its plan is made from the room as the
 * ROM has it, and each planned input is pressed on the pad instead of put to the engine. Reading and pressing are
 * `nesMaze/nesMazeDrive.js`'s, reached through the NES view (`romDrive`).
 *
 * One press at a time: a tick while one is under way does nothing. What the step sets off (a check, a crossing, an exit) is told
 * by the ROM's session DURING the press, once, and goes through the walker's own `_handleEvent` / `_crossInto`. The first telling
 * makes the step count (turn, plan), because a room load or the next goal can come inside it. The answer closes the step:
 *   taken    the ROM's room is the walker's; when the engine expected another one, the plan is made anew
 *   refused  plan again; the same input refused at the same place again: stuck. Refused by the loop-mode gate: stuck at once
 *   lost     press again, `LOST_LIMIT` times in a row at most; a press that came late after all counts, once
 *   void     (Reset, Load state) plan again
 */
import { detectStepEvents, sharedWorldCrossing, step } from './mazeRoomEngine.js';
import { roomKeyOf } from './mazeRoomVisualizer.js';

/** Why a walk in the NES view ends; the Bot's status line and Loops' banner put their own words around it (⚖ the maintainer 2026-12-22). */
export const ROM_NO_ANSWER = 'the NES game does not answer. Press Reset under NES ROM, then Play again.';
export const ROM_NOT_STARTED = 'the NES game did not start. Press Build ROM under NES ROM, then Play again.';
/** Presses in a row the ROM may miss. */
const LOST_LIMIT = 5;
const SAFETY = 5000;

export class RomWalk {
    constructor(walker) {
        this.w = walker;
        this.rom = null; // the NES view
        this.drive = null; // its drive, while the walk plays the console
        this.flight = null; // the press under way
        this.asked = false; // waiting for the ROM to be ready
        this.wanted = null; // no console yet: what starts when there is one, 'tick' or 'instant'
        this.instantly = false;
        this.noAnswer = false; // "stuck" is about the console, not about the room
        this.forgetPresses();
    }

    forgetPresses() { this.late = null; this.lost = 0; this.refused = new Set(); }

    /** The room the ROM has, taken over when it is not the walker's: the player played on by hand, or was put somewhere. */
    look(rom) {
        this.rom = rom;
        const { w } = this;
        if (this.flight || !w._state) return;
        const drive = rom.session?.reader();
        const room = drive?.canRead() ? drive.readRoom() : null;
        if (!room || !this._sameLevel(room.region)) return;
        if (room.region === w._regionId && roomKeyOf(room.state) === roomKeyOf(w._state)) return;
        w.adoptRoomState(w._world, room.region, room.state);
        this._planAnew();
        w._stuck = false;
        w._onRoomRead?.(w.getRoomState(), room.region);
    }

    _sameLevel(region) {
        const { w } = this;
        return region === w._regionId || !!w._world?.sharedWorld?.regions?.includes(region);
    }

    _planAnew() {
        this.w._plan = [];
        this.w._planIdx = 0;
    }

    isBusy() { return this.flight !== null || this.asked || this.wanted !== null; }

    /** Can the walker plan now? Not while the ROM draws, loads or steps, unless the step has been told already. */
    knowsRoom() {
        if (this.flight) return this.flight.told;
        return this.rom?.session?.reader().canRead() === true;
    }

    /** A new start by the player, the Bot or the queue: the console may have been reset since it did not answer. */
    startOver() {
        this.stopped = false;
        if (!this.noAnswer) return;
        this.noAnswer = false;
        this.w._stuck = false;
    }

    tick(rom) {
        const { w } = this;
        if (this.flight || this.asked) return;
        this.look(rom);
        if (!w._world || !w._state || w._completed || w._stuck) {
            w._clock.stop();
            this.rest();
            return;
        }
        if (w._waiting || (w._externallyControlled && !w._target)) return;
        this.drive ??= rom.startWalk(this._walk());
        if (!this.drive) {
            if (this.comes(rom)) this.wanted ??= 'tick';
            else this.fail(ROM_NOT_STARTED);
            return;
        }
        this.wanted = null;
        this.asked = true;
        rom.whenReady((why) => {
            this.asked = false;
            if (why) this.fail(ROM_NO_ANSWER); else this._press();
        });
    }

    _press() {
        const { w, drive } = this;
        this.look(this.rom);
        this._countLate();
        const input = w._stuck || w._waiting ? null : w._nextInput();
        // what `_nextInput` told may have pressed, stopped or closed the console already
        if (input === null || this.flight || this.drive !== drive) { this.rest(); return; }
        const f = {
            input, before: w._state, plan: w._plan, room: w._room, loop: w._loop, log: w._log, turns: drive.turns(), told: false, gated: null,
            checks: new Map(), // the checks the ROM told of in this press: did the walk tell of it, or leave it to the view?
            expected: step(w._world, w._state, input, w._inventory, w._clearanceOpts ?? undefined),
        };
        this.flight = f;
        drive.press(input, ({ how }) => this._answered(f, how));
    }

    /** The step is made: it counts from now on, whatever is told next. `cell`: where the ROM says the player stands. */
    _made(f, cell = null) {
        const { w } = this;
        if (f.told) return;
        f.told = true;
        w._state = { ...(f.expected ?? f.before), turn: f.before.turn + 1 };
        if (cell && !f.expected) w._state.player_pos = { ...cell };
        if (w._plan === f.plan) w._planIdx += 1;
    }

    /** Whether the press is still about the room it was made in. */
    _sameRoom(f) { return f !== null && this.w._room === f.room && this.w._loop === f.loop; }

    /** What the ROM's session tells while a press is under way; `false` = the view publishes it itself. */
    _walk() {
        const { w } = this;
        const exitOf = (m) => [...(w._world.exits?.values() ?? [])]
            .find((e) => e.targetRegion === m.targetRegion && (e.exitName ?? e.exit_id) === m.exitName) ?? null;
        return {
            check: ({ locationName }) => {
                const f = this.flight;
                if (!this._sameRoom(f)) return false;
                f.checks.set(locationName, false);
                const key = [...(w._world.itemLocationNames ?? [])].find(([, name]) => name === locationName)?.[0];
                // one the walker would not tell of itself is not told on by it, but the ROM's word must not be lost
                if (key === undefined || !w.tellsCheck(locationName)) return false;
                f.checks.set(locationName, true);
                const [x, y] = key.split(',').map(Number);
                this._made(f, { x, y });
                w._handleEvent({ type: 'pickup', itemId: w._world.items.get(key), position: { x, y } });
                return true;
            },
            mayMove: (m) => {
                const f = this.flight, exit = this._sameRoom(f) ? exitOf(m) : null;
                if (!exit) return undefined;
                const why = w._exitGate?.()?.(exit, w._regionId) ?? true;
                if (why !== true) f.gated = { target: exit.targetRegion, why };
                return why === true;
            },
            move: ({ crossing, ...m }) => {
                const f = this.flight;
                if (!this._sameRoom(f)) return false;
                if (crossing) {
                    const at = f.expected?.player_pos;
                    const own = at ? sharedWorldCrossing(w._world, w._regionId, at.x, at.y) : null;
                    const step1 = own?.targetRegion === m.targetRegion ? own : { boundary: null, ...m };
                    const why = w._crossGate?.(step1) ?? true;
                    if (why !== true) { f.gated = { target: m.targetRegion, why }; return true; } // nobody moved: the ROM stays
                    this._made(f);
                    w._crossInto(step1);
                    return true;
                }
                const exit = exitOf(m);
                if (!exit) return false;
                this._made(f, exit);
                w._handleEvent({ type: 'exit_cross', exit_id: exit.exit_id, position: { x: exit.x, y: exit.y } });
                return true;
            },
            gone: () => {
                this.flight = this.drive = null;
                this.asked = false;
                this.forgetPresses();
            },
        };
    }

    _answered(f, how) {
        const { w } = this;
        this.flight = null;
        // the step led out of the room, or the loop began anew: the load has set the walker right
        if (!this._sameRoom(f)) {
            this.forgetPresses();
            if (f.told && f.expected) this._note(f, { ...f.expected.player_pos }, f.expected.turn);
        } else if (how === 'lost' && !f.told) { this._pressAgain(f); return; }
        else if (how === 'void' && !f.told) this._drop();
        else if (f.gated || (how === 'refused' && !f.told)) this._refusedStep(f);
        else this._taken(f);
        this.rest();
    }

    _drop() {
        this.forgetPresses();
        this._planAnew();
        this.look(this.rom);
        this.w._notifyChange();
    }

    /** A press the ROM did not read in time. It may still read it: `_countLate` looks before the next one. */
    _pressAgain(f) {
        this.lost += 1;
        this.late = f;
        if (this.lost >= LOST_LIMIT) this.fail(ROM_NO_ANSWER);
        else if (this.stopped) this.rest();
        else this.tick(this.rom);
    }

    _countLate() {
        const f = this.late;
        this.late = null;
        if (!f || !this._sameRoom(f) || this.drive.turns() === f.turns) return;
        const now = roomKeyOf(this.w._state);
        // `look` has the ROM's room already; an input that changed nothing there was refused
        if (f.expected && now === roomKeyOf(f.expected)) this._taken({ ...f, late: true });
        else if (now !== roomKeyOf(f.before)) this._taken({ ...f, late: true, expected: null });
        else this._refusedStep(f);
    }

    _refusedStep(f) {
        const { w } = this;
        const from = { ...f.before.player_pos };
        this.lost = 0;
        this.look(this.rom); // a bump turns the player
        // a crossing was told, then the exit behind it refused: the ROM took the step back
        if (f.told) w._state.turn = f.before.turn;
        const key = `${from.x},${from.y} ${f.input}`;
        if (f.gated) {
            w._stopGated(f.input, from, f.expected?.player_pos ?? from, f.gated.target, f.gated.why);
        } else if (this.refused.has(key)) {
            w._logBlockedStep(from, f.input);
            w._stuck = true;
            w._halt();
        } else {
            this.refused.add(key);
            this._planAnew();
        }
        w._notifyChange();
    }

    _taken(f) {
        const { w } = this;
        const from = { ...f.before.player_pos };
        this.forgetPresses();
        this._made(f);
        const room = this.drive?.readRoom() ?? null;
        if (room && this._sameLevel(room.region)) w.adoptRoomState(w._world, room.region, room.state);
        const asExpected = f.expected !== null && roomKeyOf(w._state) === roomKeyOf(f.expected);
        const to = { ...w._state.player_pos };
        for (const ev of detectStepEvents(w._world, from, to, w._inventory)) {
            // a check or an exit into another room is the ROM's to tell; only what it has nothing to say about is noted here
            if (ev.type === 'pickup') {
                w._visitedItemPositions.add(`${w._regionId ?? '?'}|${ev.position.x},${ev.position.y}`);
                if (room) this._onCheckCell(f, ev);
                if (!this._sameRoom(f)) { this._note(f, to, f.before.turn + 1); return; } // a check told can end the loop
            } else if (ev.type === 'exit_cross' && !w._world.exits.get(ev.exit_id)?.targetRegion) w._handleEvent(ev);
        }
        this._note(f, to, w._state.turn);
        if (!asExpected) this._planAnew();
        else if (w._plan === f.plan && w._planIdx >= w._plan.length) w._target = null;
        w._publishSnapshot();
        w._notifyChange();
    }

    /**
     * The player stands on a check's cell and the walk has told nobody of it. The ROM tells of each check once: when it was
     * silent, one the app refused is told by the walk if its rule holds by now, and any other is no goal from here on. After a
     * press read late nobody knows what the ROM told, so the walk tells nothing; it comes back for the check once.
     */
    _onCheckCell(f, ev) {
        const { w } = this;
        const name = w._world.itemLocationNames?.get(`${ev.position.x},${ev.position.y}`);
        if (!name || f.checks.get(name)) return;
        const tried = !f.checks.has(name) && w._mayTryAgain(name) ? w._triedChecks.get(name) : null;
        if (tried && !f.late) { w._handleEvent(ev); return; }
        if (tried && !tried.late) tried.late = true;
        else if (w.tellsCheck(name)) w.passOver(name);
        w._onQuietCheck?.(name);
    }

    _note(f, to, turn) {
        const { _log, _target } = this.w;
        if (_log !== f.log) return; // a full reset since: the log is a new session's
        _log.push({ type: 'step', input: f.input, from: { ...f.before.player_pos }, to, turn, events: [], target: _target ? { ..._target } : null });
    }

    /** The console cannot be played: the walk ends, and says `why`. */
    fail(why) {
        const { w } = this;
        this.flight = null;
        this.forgetPresses();
        this.noAnswer = true;
        const at = w._state ? { ...w._state.player_pos } : null;
        w._log.push({ type: 'blocked', from: at, attempted: at, obstacleId: null, obstacleRule: null, inventory: [...w._inventory.keys()],
            reason: 'noAnswer', description: why });
        w._stuck = true;
        w._halt();
        w._notifyChange();
    }

    /** Every step now, undrawn. */
    instant(rom) {
        const { w } = this;
        this.instantly = true;
        for (let i = 0; i < SAFETY && !w._completed && !w._stuck && !w._waiting && !w._awaitingRegionLoad; i++) {
            this.tick(rom);
            if (this.wanted) { this.wanted = 'instant'; break; }
            if (this.flight || this.asked) {
                if (!rom.instant() && !w._stuck) this.fail(ROM_NO_ANSWER);
            } else if (!w._target) break; // whoever gives the goals gives the next one
        }
        this.instantly = false;
        this.rest();
    }

    /** A console is being built, or the host has not settled which view plays. */
    comes(rom) { return !!rom?.building || this.w._romComing?.() === true; }

    /** There is a console now, or there will be none (`rom` null: the JS view is back). A walk that waited begins, or ends. */
    consoleBuilt(rom) {
        const { w, wanted } = this;
        if (!wanted) return;
        this.wanted = null;
        if (rom && !rom.session) this.fail(ROM_NOT_STARTED);
        else if (wanted === 'instant') w.instant({ by: w.startedBy() });
        else if (rom || !w._clock.isRunning()) w._tick(); // in the JS view the clock goes on by itself
    }

    /** The walk was stopped: a press under way ends first (`_answered`). */
    halt() {
        this.stopped = true;
        this.wanted = null;
        if (this.asked) { this.asked = false; this.rom.endWalk(); this.drive = null; }
        this.rest();
    }

    /** The pad is the player's again once nothing walks. */
    rest() {
        if (!this.drive || this.flight || this.asked || this.instantly || this.w._clock.isRunning()) return;
        this.drive = null;
        this.rom.endWalk();
    }
}
