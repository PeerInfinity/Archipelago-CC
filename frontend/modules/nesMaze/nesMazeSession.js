/**
 * nesMazeSession — one NES maze ROM played against the AP state (slice S5; plan §6 "Frontend substrate").
 *
 * DOM-free and synchronous per frame, so vitest drives it with a fake app exactly as the panel drives it with
 * the real one. It owns the emulator (`nesEmulator`), the host side of the mailbox (`nesRom/apnesHost`, attached
 * over the emulator's memory) and the bridge between the ROM's ids and the AP state's names:
 *
 *   ROM → app
 *     a location the ROM checked (loc_checked, §6.4)  → app.checkLocation({ locationName, regionName })
 *     an obstacle the ROM opened (S11: a check with no cell, `opens: 'event'` in the manifest)
 *                                                     → app.collectEvent(name), never a server check (`reportCheck`)
 *     a remembered rock or chest the ROM opened (S14: `opens: 'memory'`)
 *                                                     → app.remember(place), the maze page's own list, and nothing else
 *     EXIT_TAKEN (§6.2)                               → app.mayMove(move), then app.moveRegion(move), one same object
 *        { sourceRegion, targetRegion, exitName }. ⛓ S12 (⚖ the maintainer 2026-12-16 691fd225: a refused exit changes
 *        nothing): the host holds the checks of the step that raised the exit. No → they are dropped, STAY, and the ROM
 *        takes the step back. Yes → they are reported, then the move is made: the target → ARRIVE(the exit's vanilla
 *        entrance). An app that refuses the move after that yes → STAY: the checks stay reported, once (the host never
 *        reports one twice, and the next snapshot marks them known in the ROM).
 *     CROSS_TAKEN (S9: a step into another region of a shared level world)
 *                                                     → app.moveRegion({ sourceRegion, targetRegion, exitName })
 *        exitName = the AP exit the world's `shared_world.links` names for that direction, or null when it names none
 *        (the maze panel's `_executeCrossAction` publishes the same). The target → ARRIVE(0) (the ROM keeps the
 *        player and the visit); anything else → STAY. ⛓ S12 (⚖ the maintainer 2026-12-17 452d67bc): when that step also
 *        stands on an exit, the app is asked about the exit at once, right after it took the crossing, as the maze panel
 *        does; the answer is kept for the EXIT_TAKEN the ROM raises a frame or more later (`crossExit`).
 *     goal byte (§4) set                              → app.goal?.()  (shown; the AP goal itself is the goal item)
 *   app → ROM
 *     the AP snapshot's inventory                     → the host's received list → the ring (§6.3, with its
 *        backpressure: the host writes while items_sent − items_processed < ring_slots)
 *     the AP snapshot's checked locations             → loc_known (§5)
 *     the page's list of remembered places (S14)      → the place's hidden item, through the ring, and loc_known
 *        Taken when the session starts, at Reset, at a resync and at a room entry (an exit's ARRIVE), as the maze panel reads
 *        it; a crossing inside a level reads nothing. A place the list has no longer is taken back at Reset only: a
 *        running ROM cannot lose an item (nothing is said or restarted for it; ⚖ the maintainer 2026-12-17 4131d524).
 *        These items are no part of the AP state: the snapshot's comparison, the counts shown and `published` leave them out.
 *
 * ⛓ S18 (⚖ the maintainer 2026-12-20 4d84b897, "Follow the player"): something other than the ROM moved the player (another
 * panel, a loop reset). `follow({ region, x, y })` = where the app has them now: ARRIVE(the entrance on that cell, else the
 * region's own). It is the room load of an exit: a fresh room, also when it is the room the console is in. It waits until
 * the ROM is in play and has answered everything (`hostPass`); an exit or a crossing raised meanwhile gets STAY without
 * asking the app, which has moved on. A load inside the app's answer to the ROM's own exit is that exit's, and is not followed
 * (`tellMove`).
 *
 * ⛓ S19 (⚖ the maintainer 2026-12-21 5dddbe40, "Close all three"): after the console's own Reset and Load state the app's
 * player goes where the console is: `app.putPlayer(region)`, which does nothing when they are there already (`tellPlace`).
 * The load the app makes for it is the answer, and is not followed: a loaded state keeps its room. The press comes after a
 * follow that still waits, so that one is dropped. In loop mode (⚖ the maintainer 2026-12-21 918109fe, "Stay in the loop's
 * room") the player never moves for them: Reset restarts in the app's room, and a state of another room is refused, which
 * changes nothing. `app.staysAt()` alone says which of the two holds. A new ROM starts where the player is: `follow` before its first frame.
 *
 * ⛓ S24 (⚖ the maintainer 2026-12-22 68f00246; 2026-12-23 105c8f91, "same cost for every step"): every step the ROM makes is paid
 * by the app, whoever made it: `app.payStep(step)`, once a step, before the step's check or exit is told. A crossing is paid in
 * the part it arrives in, any other step in the room it was made in. Free: what the ROM refuses, an exit or a crossing the app
 * refuses, and a step of a room the app has already moved the player out of. When a step takes the last mana (`newLoop`), its
 * check still counts, its exit or crossing is lost, and the console follows to the loop's start. Where the JS view loses the check
 * too (Loop mode off, by hand, away from the start room: `lost`), it is not told (⚖ the maintainer 2026-12-24 92923d60). The ROM has
 * marked it by then: a STAY takes that back on an exit, else the console restarts and follows from there. A loaded state's steps
 * were paid before it was saved; what was spent since stays spent (⚖ the maintainer 2026-12-24 07fa3add).
 *
 * The ROM's own start: once attached and in AWAIT_ARRIVAL with no command in flight, ARRIVE(start_entrance).
 *
 * Reset (§7): `reset()` powers the console off and on (a fresh emulator on the same ROM); the host sees the
 * nonce/tick go back on its next poll, re-attaches, replays the received list from index 0 and re-arrives.
 * Nothing on the AP side is undone. Save states (§7): `saveState()` / `loadState(s)` then `host.afterLoadState()`
 * (items_sent := items_processed and refill, unreported checks sent, an acked EXIT_PENDING's answer resent).
 * The AP state going BACK (fewer items or checks than the ROM was given: a reload, a loop reset) cannot be
 * written into a running ROM (the inventory is exactly the applied items), so the session starts a fresh host
 * from the snapshot and power-cycles (`resyncs` counts these).
 *
 * ⛓ S14: a save state carries the items its ROM has applied and the places it has told. `loadState` puts those items first
 * in the received list (0, which grants nothing, for one not held any more), because the ring goes on by index; and a
 * place told before the state was saved is not told again: the list may have lost it since.
 *
 * nes-recordings (⚖ the maintainer 2026-12-25, d9a18e04): the app keeps the list of the player's inputs, and is told each once:
 * `app.noteInput`, before the exit, the crossing or the check of that step is told, then `app.noteAnswer` when an exit or a
 * crossing was refused or a crossing taken. Not told: a step made while the app has moved the player on. `app.startedOver()`:
 * the player pressed Reset; `app.stateLoaded({ moved })`: Load state, and whether the room is another one than before it.
 *
 * Grants: `grantMode: 'live'` gives each new AP item to the host at once. `'held'` (tape replay) queues them in
 * `heldGrants`; `releaseGrant(id)` gives one at the frame the tape names, so the ROM sees its ring writes at the
 * recorded frames while the ITEMS still come from the AP state.
 */
import { createNesEmulator, SPACE_PRG_RAM } from '../nesEmulator/nesEmulator.js';
import { CMD, createApnesHost, MB, ROM_STATE } from '../nesRom/apnesHost.js';
import { entranceName, ownEntrance } from '../nesRom/exitTable.js';
import { turnInput, useInput } from '../mazeRoom/mazeRoomEngine.js';
import { createNesMazeDrive } from './nesMazeDrive.js';

/** Tape keys (scripts/nesrom/nesMazeDiff.mjs TAPE_KEYS) → the engine layout's input names. */
const TAPE_KEY_INPUT = Object.freeze({ up: 'N', right: 'E', down: 'S', left: 'W', a: 'WAIT' });
export const TAPE_GAME = 'apnes-maze';
/** The most frames an answered command is waited for before a reset or a load (a big room's load takes up to 8). */
const ANSWER_FRAMES = 30;

const live = (table) => table.filter((e) => !e.retired);

/** The id ↔ name tables of a built ROM (buildRomImage's result). */
export function romTables(built) {
    const m = built.manifest;
    const { input } = built.packed;
    const regionName = new Map(live(m.regions).map((e) => [e.id, e.name]));
    const items = live(m.items);
    const entrances = new Map(live(m.entrances).map((e) => [e.name, e.id]));
    const exitTable = new Map((built.packed.built.exitTable.exits).map((e) => [e.name, e]));
    const exits = new Map(live(m.exits).map((e) => {
        const x = exitTable.get(e.name);
        return [e.id, { id: e.id, name: e.name, sourceRegion: x.region, targetRegion: x.target, exitName: x.ap_name, entrance: e.vanilla_entrance }];
    }));
    return {
        game: m.game,
        regionName,
        locations: new Map(live(m.locations).map((e) => [e.id, { name: e.name, region: regionName.get(e.region), opens: e.opens ?? null, place: e.place ?? null }])),
        locationId: new Map(live(m.locations).map((e) => [e.name, e.id])),
        itemId: new Map(items.map((e) => [e.name, e.id])),
        itemName: new Map(items.map((e) => [e.id, e.name])),
        // S14: the remembered places: `place` → its check and its hidden item
        places: new Map(live(m.locations).filter((e) => e.opens === 'memory').map((e) => [e.place, { check: e.id, item: items.find((i) => i.name === e.name).id }])),
        exits,
        exitAt: (region, x, y) => {
            const x1 = [...exitTable.values()].find((e) => e.region === region && e.x === x && e.y === y);
            return x1 ? [...exits.values()].find((e) => e.name === x1.name) ?? null : null;
        },
        // S24: the check on a cell, by name, or null
        checkAt: ({ region, x, y }) => input.rooms.get(input.carrier?.get(region) ?? region)?.itemLocationNames?.get(`${x},${y}`) ?? null,
        startEntrance: m.start_entrance,
        // A mixed world (⚖ the maintainer 2026-12-25 028b9ddf) has rooms of another kind, which the ROM does not hold.
        mixed: input.outside.size > 0,
        holds: (region) => input.rooms.has(input.carrier?.get(region) ?? region),
        startsOutside: built.packed.built.exitTable.startsOutside,
        startRegion: regionName.get(live(m.entrances).find((e) => e.id === m.start_entrance)?.region) ?? null,
        // S18: the entrance on a cell, else the region's own (every region has one); null = a region the ROM does not hold
        entranceAt: (region, x, y) => {
            const input = built.packed.input;
            const world = input.rooms.get(input.carrier?.get(region) ?? region);
            if (!world) return null;
            const own = ownEntrance(world, region);
            return entrances.get(entranceName(region, x, y)) ?? entrances.get(entranceName(region, own.x, own.y)) ?? null;
        },
        // S9: the AP exit a crossing between two regions of one shared world is (shared_world.links), or null
        crossLink: (from, to) => {
            const input = built.packed.input;
            const sw = input.rooms.get(input.carrier?.get(from) ?? from)?.sharedWorld;
            return sw?.links?.[`${from}>${to}`] ?? null;
        },
    };
}

/**
 * @param {{ rom: Uint8Array, built: object, app: { checkLocation: Function, moveRegion: Function, mayMove?: Function, collectEvent?: Function,
 *           putPlayer?: (region: string) => void, whereIs?: () => ({ region: string|null, x?: number, y?: number }),
 *           staysAt?: () => ({ region: string, x?: number, y?: number }|null), remember?: (place: string) => boolean, remembered?: (place: string) => boolean, goal?: Function,
 *           payStep?: (step: object) => { newLoop: boolean, fromLoop: boolean, lost?: boolean }, mayCross?: (move: object) => boolean,
 *           noteInput?: (step: object) => void, noteAnswer?: (answer: object) => void, startedOver?: () => void,
 *           stateLoaded?: (how: { moved: boolean }) => void },
 *           layout?: object, grantMode?: 'live'|'held', onFrame?: Function }} o
 * `app.putPlayer(region)`: the console is in `region` by its own Reset or Load state (absent: the app is not told).
 * `app.whereIs()`: where the app has the player, with the cell when it knows one; asked in a mixed world only (absent: they are where the last `follow` says).
 * `app.staysAt()`: in loop mode the player's place, which Reset and Load state then leave as it is; else null. `{ always: true }`: outside
 * loop mode too, for the Reset of a world that starts in a room of another kind: its ROM's start is not the world's.
 * `app.remember(place)`: a place was opened; false = the app keeps none (no AP state). `app.remembered(place)`: is it in the list.
 * `app.payStep({ kind: 'step'|'exit'|'crossing', region, x, y, moved })`: S24, the ROM made a step; `newLoop`: it took the last mana;
 * `fromLoop`: the Loops queue walks; `lost`: the check it stands on is not given. `app.mayCross(move)`: may the player cross into another part? Both: absent = free, never refused.
 * `app.noteInput({ input, refused, region, x, y })`: an input the ROM has read, by the maze engine's name; `{ unknown: n }`: n of them
 * at once. `x`, `y`: where the player stands after it. `app.noteAnswer({ kind: 'crossing'|'refused'|'exit refused', sourceRegion,
 * targetRegion, x, y })`: about the last input.
 * `app.mayMove(move)` (no side effect on the AP state; absent = nothing is ever refused before the move) → boolean.
 */
export function createNesMazeSession(o) {
    const { rom, built, app } = o;
    if (!rom || !built?.scan?.header) throw new Error('nesMazeSession: needs the ROM bytes and buildRomImage\'s result');
    if (typeof app?.checkLocation !== 'function' || typeof app?.moveRegion !== 'function') {
        throw new Error('nesMazeSession: app needs checkLocation() and moveRegion()');
    }
    const T = romTables(built);
    // S11: a world with obstacles that remember needs the app's collector; without it an opening would be lost unsaid
    const opensEvents = [...T.locations.values()].some((l) => l.opens === 'event');
    if (opensEvents && typeof app.collectEvent !== 'function') throw new Error('nesMazeSession: this world reports opened obstacles: app needs collectEvent()');
    if (T.places.size && (typeof app.remember !== 'function' || typeof app.remembered !== 'function')) {
        throw new Error('nesMazeSession: this world has remembered places: app needs remember() and remembered()');
    }
    const hiddenItems = new Set([0, ...[...T.places.values()].map((p) => p.item)]);
    const header = built.scan.header;
    const layout = o.layout ?? null; // engine.layout.json (its inputs.buttons); the tape keys' defaults otherwise
    let emu = createNesEmulator(rom, o.onFrame ? { onFrame: o.onFrame } : undefined);
    // the host reads and writes through this proxy, so a power cycle (a new emulator) keeps the same host
    const mem = { readMem: (s, off) => emu.readMem(s, off), writeMem: (s, off, v) => emu.writeMem(s, off, v) };
    const mb = (off) => emu.readMem(header.mailbox_space ?? SPACE_PRG_RAM, header.mailbox_offset + off);
    const mb16 = (off) => mb(off) | (mb(off + 1) << 8);

    const s = {
        tables: T,
        header,
        grantMode: o.grantMode ?? 'live',
        host: null,
        heldGrants: [], // item ids the AP state gave and the tape has not released yet (grantMode 'held')
        given: new Map(), // item id → copies handed to the host or held (what the AP state has given so far)
        knownNames: new Set(),
        places: new Set(), // S14: the remembered places the ROM was given
        published: [], // location names published, in order
        exitsAnswered: [], // { exit, sourceRegion, targetRegion, answer: 'ARRIVE'|'STAY', region }
        goalReported: false,
        resets: 0,
        resyncs: 0,
        arrivals: 0,
        moves: 0, // S21: how often something other than the ROM moved the player (`follow`)
        get emu() { return emu; },
        get frames() { return emu.frames; },
        romState() { return mb(MB.rom_state); },
        goal() { return mb(MB.goal); },
        itemsProcessed() { return mb16(MB.items_processed); },
        region() { return T.regionName.get(mb16(MB.region_id)) ?? null; },
        place() { return { region: this.region(), x: mb(MB.player_x), y: mb(MB.player_y) }; },
        /** What the status line shows: the remembered places are in none of these numbers. */
        checksReported() { return [...this.host.checks].filter((id) => T.locations.get(id)?.opens !== 'memory').length; },
        itemCounts() {
            const shown = (ids) => ids.filter((id) => !hiddenItems.has(id)).length;
            return { done: shown(this.host.received.slice(0, this.itemsProcessed())), total: shown(this.host.received) };
        },
    };

    /**
     * The ONE place a check the ROM reports is sent on: a location to the AP check, an opened obstacle to the collector, a
     * remembered place to the page's list.
     */
    function reportCheck(loc) {
        if (loc.opens === 'memory') { if (app.remember(loc.place)) givePlace(loc.place); return; }
        s.published.push(loc.name);
        if (loc.opens === 'event') app.collectEvent(loc.name);
        else app.checkLocation({ locationName: loc.name, regionName: loc.region }, { fromLoop: lateFromLoop });
    }

    /**
     * S24: the ROM's steps are counted here. Steps made = the mirror's `inputs` less its `refusals`; one that a STAY takes back is
     * among them. `seen`: how many of them are dealt with, paid or free. The step of an exit or a crossing is dealt with where
     * that is answered; any other one before its check is told, or at the end of the host pass that shows it.
     */
    const mirror = layout?.debug_mirror ?? null;
    const shown = (field, i = 0) => emu.readMem(mirror.space, Number(mirror.offset) + Number(mirror.fields[field]) + i);
    const shown16 = (field) => shown(field) | (shown(field, 1) << 8);
    const made = () => (shown16('inputs') - shown16('refusals')) & 0xFFFF;
    const FREE = Object.freeze({ newLoop: false, fromLoop: false });
    let seen = 0, loading = false, releasing = false;
    /** What the crossing in flight was paid with, or null: its check is told with the ROM's ack of the answer. */
    let crossPaid = null;
    /** The check that is told now belongs to a step of the Loops queue that began a new loop. */
    let lateFromLoop = false;
    /** The checks told now are lost with the step that began a new loop: all of them (true), or the one of this name. */
    let losing = false;
    /** The ROM has marked a lost check, and only a fresh console forgets it. */
    let mustRestart = false;
    /** Steps the mirror shows and nobody dealt with; below 0 while it lags behind an event or a check. */
    const behind = () => (mirror === null || (shown('seq') & 1) ? 0 : ((made() - seen + 0x8000) & 0xFFFF) - 0x8000);
    const pay = (step) => (loading ? FREE : app.payStep?.(step) ?? FREE);

    /** The mirror's count of inputs at the last look: each is told once. The ROM reads at most one a frame, and every frame is looked at. */
    let read = 0;
    function inputName(code) {
        const dirs = ['N', 'E', 'S', 'W'];
        if (code < 4) return dirs[code];
        if (code === 4) return 'WAIT';
        if (code < 9) return turnInput(dirs[code - 5]);
        // the room's own actions as the ROM holds them, packed sorted by id
        const { input } = built.packed, region = s.region();
        return useInput(Object.keys(input.rooms.get(input.carrier?.get(region) ?? region).actionLib).sort()[code - 9]);
    }
    function noteInputs() {
        if (mirror === null || (shown('seq') & 1)) return;
        const now = shown16('inputs'), n = (now - read) & 0xFFFF;
        read = now;
        // The app has moved the player on: no step of the visit it is in now. The ROM acks an ARRIVE before it reads the pad in that
        // turn, and what it read before is shown a frame earlier: an input shown with the ack is the new visit's, and paid (`payPlain`).
        if (n === 0 || waiting || away || (sent && !(s.host.acked() && s.region() === sent.region))) return;
        app.noteInput?.(n === 1 ? { input: inputName(shown('last_input')), refused: shown('last_refused') === 1, ...s.place() } : { unknown: n });
    }
    /** An exit or a crossing is raised, and its step is not in the mirror yet: the ROM writes that last, and a long frame is cut short. */
    const eventHidden = () => mirror !== null && (s.host.pendingExit || s.host.pendingCross) && ((shown('seq') & 1) === 1 || shown('rom_state') !== s.romState());

    function payPlain(arrived = false) {
        seen = (seen + 1) & 0xFFFF;
        if (waiting || away || (sent && !s.host.acked())) return FREE; // the app has moved the player on
        const p = s.place();
        return pay({ kind: 'step', ...p, moved: arrived || shown('from_x') !== p.x || shown('from_y') !== p.y });
    }
    /** `events`: how many of the steps shown are an exit's or a crossing's, still to be answered. */
    function paySteps(events = 0) { while (behind() > events) payPlain(); }
    /** The step of an exit or a crossing is dealt with now. A loaded one was before the save. */
    function countEvent() {
        if (loading) return;
        paySteps(1);
        seen = (seen + 1) & 0xFFFF;
    }
    /** Checks are about to be told that no exit holds: a crossing's, paid when it was answered, or the last step's (`located`). */
    function payReported(located) {
        if (releasing || mirror === null) return;
        lateFromLoop = crossPaid?.fromLoop === true && crossPaid.newLoop;
        losing = crossPaid?.lost === true;
        if (loading) return;
        const events = mb(MB.event_seq) !== mb(MB.event_ack) ? 1 : 0;
        const isShown = behind() > events;
        // the ROM writes the mirror after the check, so a frame cut short tells a check whose step is not shown yet
        if (!isShown && !(located && !events && !crossPaid && !waiting && !sent)) return;
        const paid = payPlain(!isShown);
        lateFromLoop ||= paid.newLoop && paid.fromLoop;
        // one report can hold a crossing's check too, paid before: the ROM can step on in the frame that acks the crossing
        if (paid.lost === true) losing ||= T.checkAt(s.place()) ?? true;
    }
    /** The check stays open: to the host the ROM has not told it. An exit's answer is a STAY, which takes the ROM's mark back. */
    function loseCheck(id) {
        s.host.checks.delete(id);
        if (!releasing) mustRestart = true;
    }
    /** The app said yes to the exit: its step's checks are told, the step being `paid`. */
    function release(host, paid) {
        releasing = true;
        lateFromLoop = paid.newLoop && paid.fromLoop;
        losing = paid.lost === true;
        try { host.releaseChecks(); } finally { releasing = lateFromLoop = losing = false; }
    }

    /** S12: the exit the last crossing step stands on, and the app's answer: `{ exit, move, yes }`, or null. S24: `paid`, what the step was paid with. */
    let crossExit = null;
    /** S24: a state was loaded with a crossing in flight: an exit under that step was dealt with before the save. */
    let loadedCross = false;

    /** S18: where the app has the player and the ROM is not told yet, `{ region, entrance }`; and the one whose ARRIVE is out. */
    let waiting = null, sent = null;
    /** An ARRIVE that is out got lost (`settleSent`: a power cycle, a crossing): it is to be sent again. */
    const sendAgain = () => { if (!away) waiting ??= sent; sent = null; };
    const goTo = (place) => { away = false; waiting = place; s.moves += 1; };
    /** S21: the console is still on its way to where the app has the player. */
    s.following = () => waiting !== null || sent !== null || unsettled;
    /**
     * A mixed world: the app has the player outside the ROM's rooms. A state, not a command sent once: while it holds, a console in
     * play is parked (again, when a PARK got lost), and one that starts anew waits for its first room. Before each frame the app is
     * asked where the player is (`lookAway`), so the order in which it told of its moves does not matter. A tape has no app to ask.
     */
    let away = T.startsOutside;
    s.away = () => away;
    function lookAway() {
        if (!T.mixed || s.grantMode !== 'live' || !app.whereIs) return;
        const here = app.whereIs();
        if (T.holds(here.region)) {
            // the ROM's own start is not the world's, and its way in may still be closed: a console that starts anew starts where the player is
            const lost = T.startsOutside && !waiting && !sent && s.romState() === ROM_STATE.AWAIT_ARRIVAL;
            if (away || lost) s.follow(here);
            return;
        }
        if (!away) s.moves += 1;
        away = true;
        waiting = null;
        unsettled = false;
    }
    /** The loads heard while the app answers a move of the ROM, or null. */
    let inAnswer = null;
    s.follow = ({ region, x, y }) => {
        const entrance = T.entranceAt(region, x, y);
        if (entrance === null) return;
        if (inAnswer) inAnswer.push({ region, entrance }); else goTo({ region, entrance });
    };
    /**
     * The app is told of a move the ROM made. The first load of an exit's target is its answer; any other one inside the call
     * (a loop reset the move set off) moved the player on. A crossing loads nothing the ROM would hear of.
     */
    function tellMove(move, { crossing = false } = {}) {
        return heedLoads(() => app.moveRegion(move, { crossing }), crossing ? null : move.targetRegion);
    }
    /** `tell` moves the app's player to `target` (null: with no load); any load but that one is followed. */
    function heedLoads(tell, target) {
        inAnswer = [];
        try {
            return tell();
        } finally {
            const loads = inAnswer;
            inAnswer = null;
            if (target !== null && loads[0]?.region === target) loads.shift();
            if (loads.length) goTo(loads.at(-1));
        }
    }

    /** S19: a loaded state whose room is not settled yet: it can hold an answer the ROM has still to carry out. */
    let unsettled = false;
    /** S19: Reset (`fresh`) and Load state put the console in `region`: the app's player goes there too, or the console to them. */
    function tellPlace(region, { fresh = false } = {}) {
        const stays = app.staysAt?.({ always: fresh && T.startsOutside }) ?? null;
        if (stays) {
            if (fresh || stays.region !== region) s.follow(stays);
        } else if (region !== null) heedLoads(() => app.putPlayer?.(region, { fresh }), region);
    }
    function settlePlace() {
        if (!unsettled || s.romState() !== ROM_STATE.PLAYING || !s.host.acked()) return;
        unsettled = false;
        if (!waiting) tellPlace(s.region());
    }

    function newHost() {
        s.host = createApnesHost({
            mem, header, gateMode: 0,
            onLocations: (ids) => {
                // what the step opened before the location it stands on, as the maze panel reports them
                const locs = ids.map((id) => T.locations.get(id)).filter(Boolean);
                for (const loc of locs) if (loc.opens !== null) reportCheck(loc);
                payReported(locs.some((loc) => loc.opens === null));
                for (const loc of locs) if (loc.opens === null) { if (losing === true || losing === loc.name) loseCheck(T.locationId.get(loc.name)); else reportCheck(loc); }
            },
            onReset: () => { s.resets += 1; crossExit = null; seen = 0; crossPaid = null; },
        });
        for (const name of s.knownNames) { const id = T.locationId.get(name); if (id) s.host.know(id); }
    }

    /**
     * S14: the place is open for the ROM from now on. Not in `given` nor `knownNames`: the AP state never has it, and a
     * snapshot without it is no step back.
     */
    function givePlace(place) {
        if (s.places.has(place)) return;
        s.places.add(place);
        const { check, item } = T.places.get(place);
        s.host.grant(item);
        s.host.know(check);
    }
    /** S14: the places of the page's list the ROM does not have yet. */
    function takePlaces() {
        for (const place of T.places.keys()) if (app.remembered(place)) givePlace(place);
    }
    /**
     * S14: before a fresh console: the places of the list as it is now, and first in the ring (one item is applied a frame:
     * a remembered rock is open before the player has the items of a long list).
     */
    function renewPlaces() {
        s.places = new Set();
        const ap = s.host.received.filter((id) => !hiddenItems.has(id));
        for (const { check } of T.places.values()) {
            s.host.known.delete(check);
            s.host.checks.delete(check); // opened again, it is told again
        }
        s.host.received = [];
        takePlaces();
        s.host.received.push(...ap);
    }
    newHost();
    takePlaces();

    /** The region move of an exit: the ONE object the app is asked about and is then given. */
    const exitMove = (x) => ({ sourceRegion: x.sourceRegion, targetRegion: x.targetRegion, exitName: x.exitName });
    const mayMove = (move) => (typeof app.mayMove === 'function' ? app.mayMove(move) !== false : true);

    function answerExit() {
        const { host } = s;
        const id = host.pendingExit;
        const x = T.exits.get(id);
        if (!x) { host.stay(); s.exitsAnswered.push({ exit: id, answer: 'STAY', region: null, why: 'unknown exit id' }); return; }
        const asked = crossExit?.exit === id ? crossExit : null;
        crossExit = null;
        const before = !asked && loadedCross && behind() < 1; // one more step shown: a new one, onto the exit
        loadedCross = false;
        if (!asked && !before) countEvent();
        if (waiting || away) { // S18: the app has moved the player on. A step whose crossing it took is told; else the step is undone
            if (asked?.yes) release(host, asked.paid);
            host.stay();
            s.exitsAnswered.push({ exit: id, sourceRegion: x.sourceRegion, targetRegion: x.targetRegion, answer: 'STAY', region: null, why: 'moved on' });
            return;
        }
        const move = asked?.move ?? exitMove(x);
        const yes = asked ? asked.yes : mayMove(move);
        if (!yes) app.noteAnswer?.({ kind: 'exit refused' });
        let region = null;
        const paid = yes && !asked && !before ? pay({ kind: 'exit', ...s.place(), moved: true }) : FREE;
        if (yes && s.host === host) {
            release(host, paid);
            if (!paid.newLoop) region = tellMove(move);
        }
        if (s.host !== host) return; // the app's state went back meanwhile: that host and its console are gone
        const arrive = yes && region === x.targetRegion;
        const park = arrive && !T.holds(x.targetRegion);
        if (park) { away = true; host.park(); } else if (arrive) { takePlaces(); host.arrive(x.entrance); } else host.stay();
        s.exitsAnswered.push({ exit: id, sourceRegion: x.sourceRegion, targetRegion: x.targetRegion, answer: park ? 'PARK' : arrive ? 'ARRIVE' : 'STAY', region });
    }

    /** S12: the crossing into `region` was taken: is its step's cell an exit of that region? Ask now, keep the answer. */
    function askCrossExit(region) {
        const x = T.exitAt(region, mb(MB.player_x), mb(MB.player_y));
        if (!x) return null;
        const move = exitMove(x);
        return { exit: x.id, move, yes: mayMove(move) };
    }

    /** S9: the crossing in flight, answered from the app's answer (as an exit is). */
    function answerCross() {
        const { host } = s;
        const to = host.pendingCross;
        const sourceRegion = T.regionName.get(mb16(MB.region_id)) ?? null;
        const targetRegion = T.regionName.get(to) ?? null;
        countEvent();
        if (waiting || away) { host.stay(); s.exitsAnswered.push({ cross: to, sourceRegion, targetRegion, answer: 'STAY', region: null, why: 'moved on' }); return; }
        const exitName = sourceRegion && targetRegion ? T.crossLink(sourceRegion, targetRegion) : null;
        const step = { ...s.place(), kind: 'crossing', region: targetRegion, moved: true };
        app.noteAnswer?.({ kind: 'crossing', sourceRegion, targetRegion, x: step.x, y: step.y });
        const onExit = targetRegion !== null && T.exitAt(targetRegion, step.x, step.y) !== null;
        crossPaid = FREE;
        const may = targetRegion !== null && app.mayCross?.({ sourceRegion, targetRegion, exitName }) !== false;
        // refused, by hand: nothing is told, as in the JS view. A walk hears of it (`tellMove`): it asks its own gate, and stops
        if (targetRegion !== null && !may && s.drive?.pressing !== true) {
            host.stay();
            app.noteAnswer?.({ kind: 'refused' });
            s.exitsAnswered.push({ cross: to, sourceRegion, targetRegion, exitName, answer: 'STAY', region: null, why: 'refused' });
            return;
        }
        if (!onExit && may) {
            crossPaid = pay(step);
            if (s.host !== host) return;
            if (crossPaid.newLoop) { // the crossing is lost; the ROM still reports what its step opened and landed on
                crossExit = null;
                host.arrive(0);
                s.exitsAnswered.push({ cross: to, sourceRegion, targetRegion, exitName, answer: 'ARRIVE', region: null, why: 'new loop' });
                return;
            }
        }
        const region = targetRegion ? tellMove({ sourceRegion, targetRegion, exitName }, { crossing: true }) : null;
        if (s.host !== host) return;
        const arrive = region === targetRegion && targetRegion !== null;
        crossExit = arrive ? askCrossExit(targetRegion) : null;
        if (crossExit?.yes) {
            crossPaid = pay(step);
            crossExit.paid = crossPaid;
        }
        if (s.host !== host) return;
        if (arrive) host.arrive(0);
        else { host.stay(); app.noteAnswer?.({ kind: 'refused' }); } // a walk's own gate, or the app went elsewhere
        s.exitsAnswered.push({ cross: to, sourceRegion, targetRegion, exitName, answer: arrive ? 'ARRIVE' : 'STAY', region });
    }

    /**
     * S18: the ARRIVE of a follow is out. A step the ROM was in the middle of can still raise its exit or crossing, before
     * the ROM reads the ARRIVE: an exit is then over with it (its checks are told, nobody is asked), and a crossing takes it
     * for its own answer, so it is sent again. An event the ROM waits on after its ack is a new step's.
     */
    function settleSent() {
        const { host } = s, acked = host.acked();
        if (!(acked && s.romState() === ROM_STATE.EXIT_PENDING)) {
            if (host.pendingExit) host.releaseChecks();
            host.pendingExit = 0;
            host.pendingCross = 0;
        }
        if (!acked) return;
        if (s.region() !== sent.region) sendAgain();
        sent = null;
    }
    function arriveWaiting() {
        sent = waiting;
        waiting = null;
        takePlaces();
        s.host.arrive(sent.entrance);
    }

    /** One emulator frame, then one host pass (attach, event, checks, ring), then the answers it needs. */
    s.frame = () => {
        lookAway();
        const walk = driving;
        if (walk) emu.setButtons(walk.pad(hand));
        emu.frame();
        s.hostPass();
        if (walk && walk === driving) walk.after();
    };
    s.hostPass = () => {
        noteInputs(); // before anything of the step is told: an exit ends the visit, and a check can begin a new loop
        s.host.poll();
        if (mustRestart) { restart(); return; }
        if (!s.host.attached || eventHidden()) return;
        if (sent) settleSent();
        if (s.host.pendingExit) answerExit();
        if (s.host.pendingCross) answerCross();
        // the ROM raises the exit a crossing step stands on before it acks the crossing's answer: acked without it = no exit
        else if (crossExit && s.host.acked()) crossExit = null;
        if (!s.host.pendingCross && s.host.acked()) { crossPaid = null; loadedCross = false; }
        paySteps();
        if (s.romState() === ROM_STATE.AWAIT_ARRIVAL && s.host.acked()) {
            if (!away) {
                if (waiting) arriveWaiting(); else s.host.arrive(T.startEntrance);
                s.arrivals += 1;
            }
        } else if (waiting && (s.romState() === ROM_STATE.PLAYING || s.romState() === ROM_STATE.PARKED) && s.host.acked()) arriveWaiting();
        else if (away && s.romState() === ROM_STATE.PLAYING && s.host.acked()) s.host.park();
        settlePlace();
        if (!s.goalReported && s.goal() === 1) { s.goalReported = true; app.goal?.(); }
    };

    /**
     * The player's pad. ⛓ S21: while an automatic walk drives, the d-pad, A, B and Select do nothing, as the maze's keys do in
     * the JS view. A button held when the walk ends stays parked until it is let go: the ROM would take it for a new press. Not the
     * `keys` that ended it: they are the player's next step.
     */
    let hand = [], parked = new Set(), driving = null, drive = null;
    Object.defineProperty(s, 'drive', { get: () => driving }); // null: no walk drives
    s.setButtons = (names) => {
        hand = [...names];
        parked = new Set(hand.filter((b) => parked.has(b)));
        emu.setButtons(hand.filter((b) => !parked.has(b))); // while a walk drives, each frame puts the walk's own instead
    };
    /** S21: the drive to read the room with (`canRead`, `readRoom`, `turns`): the pad stays the player's. */
    s.reader = () => (drive ??= createNesMazeDrive(s, { built, layout }));
    /** S21: an automatic walk plays the ROM from now on (nesMazeDrive.js), until `endDrive`. */
    s.startDrive = () => {
        s.reader();
        if (!driving) drive.begin(hand);
        driving = drive;
        return drive;
    };
    s.endDrive = (keys = []) => {
        if (!driving) return;
        driving.end();
        driving = null;
        parked = new Set(hand.filter((b) => !keys.includes(b)));
        emu.setButtons(hand.filter((b) => !parked.has(b)));
    };

    function give(id) {
        s.given.set(id, (s.given.get(id) ?? 0) + 1);
        if (s.grantMode === 'held') s.heldGrants.push(id);
        else s.host.grant(id);
    }

    /** Give the host one held item (tape replay). False when the AP state has not given that item yet. */
    s.releaseGrant = (id) => {
        const i = s.heldGrants.indexOf(id);
        if (i < 0) return false;
        s.heldGrants.splice(i, 1);
        s.host.grant(id);
        return true;
    };

    /**
     * The AP snapshot (`stateManager:snapshotUpdated`'s `snapshot`): new items → the host (by item id order within
     * one snapshot), checked locations → loc_known. A snapshot with fewer items or checks than given → resync.
     */
    s.applySnapshot = (snapshot) => {
        const inv = snapshot?.inventory ?? {};
        const checked = new Set(snapshot?.checkedLocations instanceof Set || Array.isArray(snapshot?.checkedLocations)
            ? snapshot.checkedLocations : []); // a copy: the snapshot is not ours to add to
        const want = new Map();
        for (const [name, id] of T.itemId) want.set(id, Math.max(0, Math.min(255, Number(inv[name]) || 0)));
        // S11: an opened obstacle is known when its event is checked or its item is held (`snapshotHoldsEvent`)
        for (const l of T.locations.values()) if (l.opens === 'event' && (Number(inv[l.name]) || 0) > 0) checked.add(l.name);
        const wentBack = [...s.given].some(([id, n]) => (want.get(id) ?? 0) < n)
            || [...s.knownNames].some((n) => !checked.has(n));
        if (wentBack) { s.resyncFrom(want, checked); return; }
        for (const [id, n] of [...want].sort((a, b) => a[0] - b[0])) {
            for (let k = s.given.get(id) ?? 0; k < n; k++) give(id);
        }
        for (const name of checked) {
            const id = T.locationId.get(name);
            if (id && !s.knownNames.has(name)) { s.knownNames.add(name); s.host.know(id); }
        }
    };

    /** The AP state went back: a fresh host (received = the snapshot's items, loc_known = its checks), power cycle. */
    s.resyncFrom = (want, checked) => {
        s.resyncs += 1;
        crossExit = null;
        s.given = new Map();
        s.heldGrants = [];
        s.knownNames = new Set([...checked].filter((n) => T.locationId.has(n)));
        s.published = s.published.filter((n) => checked.has(n));
        s.goalReported = false;
        newHost();
        s.places = new Set();
        takePlaces();
        for (const [id, n] of [...want].sort((a, b) => a[0] - b[0])) for (let k = 0; k < n; k++) give(id);
        s.powerCycle();
    };

    /**
     * S11: let the ROM finish an answer it was sent. The app has moved the player across by then, but the ROM reports what
     * the crossing step opened and landed on only when it carries the answer out; a console replaced before that would
     * never report it. The ROM writes `cmd_ack` after those reports, so an acked answer has been reported, and the poll
     * that sees the ack reads the reports first or with it.
     */
    function finishAnswer() {
        for (let i = 0; i < ANSWER_FRAMES && s.host.attached && (eventHidden() || (s.host.answer && !s.host.acked())); i++) s.frame();
    }
    /**
     * ⛓ S16 (⚖ the maintainer 2026-12-20 73852f05 Q1/Q2): the same, for the Maze panel's switch to the JS view (`syncView`),
     * right before it closes this console: what the step opened and landed on is reported, and an exit the step stands on
     * behind a crossing is raised before that crossing's ack (S12), so it is answered here too and the player leaves by it.
     * Synchronous, at most ANSWER_FRAMES frames; nothing is drawn. Never at a panel's teardown.
     */
    s.finishStep = finishAnswer;

    /** A fresh console on the same ROM (the host notices on its next poll). */
    s.powerCycle = () => {
        emu = createNesEmulator(rom, o.onFrame ? { onFrame: o.onFrame } : undefined);
        seen = read = 0;
        crossPaid = null;
        driving?.drop();
    };
    /**
     * S24: a fresh console for a lost check. As after any new loop the player is at the loop's start, and the AP side stays: the
     * host replays the items, the checks given and the remembered places. A key held now is parked until it is let go.
     */
    function restart() {
        mustRestart = false;
        sendAgain();
        renewPlaces();
        emu.setButtons([]); // a state saved on this console shares its pad: a key left down here would be pressed in it
        s.powerCycle();
        crossExit = null;
        loadedCross = false;
        parked = new Set(hand);
    }
    /** §7 reset, as the player's Reset button: the host re-attaches and replays; of the AP side only the player moves (S19). */
    s.reset = () => {
        finishAnswer();
        lookAway();
        s.goalReported = false;
        renewPlaces();
        s.powerCycle();
        waiting = sent = null;
        loadedCross = false;
        unsettled = false;
        if (!away) tellPlace(T.startRegion, { fresh: true });
        app.startedOver?.();
    };

    /** The console's state, with what only the host knows about it (S12, `unannounced` in apnesHost.js). */
    const inRoom = () => s.romState() === ROM_STATE.PLAYING || s.romState() === ROM_STATE.EXIT_PENDING;
    s.saveState = () => {
        const items = s.host.received.slice(0, s.itemsProcessed());
        const told = [...T.places.values()].filter((p) => s.host.checks.has(p.check) || items.includes(p.item)).map((p) => p.check);
        return { ...emu.saveState(), room: inRoom() ? s.region() : null, unannounced: s.host.unannounced(), items, told,
            unseen: mirror === null ? 0 : (made() - seen) & 0xFFFF }; // S24: not 0 only while the mirror lags behind a paid step
    };
    /** S14: the received list for a ROM that has applied `items`: those first, then what it has not had. */
    function receivedAfter(items) {
        const rest = [...s.host.received];
        const first = items.map((id) => {
            const i = rest.indexOf(id);
            if (i < 0) return 0;
            rest.splice(i, 1);
            return id;
        });
        return [...first, ...rest.filter((id) => id !== 0)];
    }
    /** @returns {boolean} false: refused, nothing changed (loop mode, a state of another room than the player's, the player outside the ROM's rooms) */
    s.loadState = (state) => {
        lookAway();
        if (away) return false;
        const stays = app.staysAt?.() ?? null;
        if (stays && state.room && state.room !== stays.region) return false;
        finishAnswer();
        const shownRoom = () => { const room = s.reader().look(); return room && JSON.stringify([room.region, room.state]); };
        const before = shownRoom();
        // S21: the emulator's pad is no part of a state: a walk's button that is down here would stay down
        if (driving) emu.setButtons([]);
        emu.loadState(state);
        driving?.drop();
        if (mirror !== null) read = shown16('inputs');
        if (mirror !== null) seen = (made() - (state.unseen ?? 0)) & 0xFFFF; // S24: the state's steps were dealt with before the save
        crossPaid = null;
        loading = true;
        crossExit = null; // the loaded step's exit is asked about anew
        waiting = sent = null;
        // before the state's checks and its exit are told: they are this room's. A state from before the first room: later
        unsettled = true;
        if (inRoom()) tellPlace(s.region());
        app.stateLoaded?.({ moved: before === null || before !== shownRoom() });
        if (state.items) s.host.received = receivedAfter(state.items);
        for (const id of state.told ?? []) s.host.checks.add(id);
        s.host.afterLoadState(state.unannounced);
        if (s.host.attached && s.host.pendingExit) answerExit();
        if (s.host.attached && s.host.pendingCross) answerCross();
        loading = false;
        loadedCross = crossExit === null && s.host.attached && s.romState() === ROM_STATE.EXIT_PENDING && s.host.answer?.cross > 0 && s.host.answer.cmd === CMD.ARRIVE;
        return true;
    };

    /** A tape's held button for one frame, then released for one (nesMazeDiff `rig.press`). */
    s.press = (key) => {
        const input = TAPE_KEY_INPUT[key];
        const button = layout?.inputs?.buttons?.[input] ?? { N: 'UP', E: 'RIGHT', S: 'DOWN', W: 'LEFT', WAIT: 'A' }[input];
        if (!button) throw new Error(`nesMazeSession: unknown tape key ${key}`);
        emu.setButtons([button]); s.frame();
        emu.setButtons([]); s.frame();
    };

    /**
     * Replay a tape (`apnes-maze` v1, nesMazeDiff `runTape`): its presses at their frames, its grants at theirs. Each
     * grant waits (`waitGrant(itemId)`: resolves true once the AP state has given that item, false on timeout) and
     * then releases the AP-given item to the host; frames do not run while it waits. Set `grantMode = 'held'` before
     * the boot so no item reaches the ring early. Returns { frames, grants, missed: [{tick, item}] }.
     */
    s.playTape = async (tape, { waitGrant, onProgress } = {}) => {
        if (tape?.game !== TAPE_GAME || tape.tape_version !== 1) throw new Error(`nesMazeSession: not an ${TAPE_GAME} v1 tape`);
        if (tape.world?.rom_id && tape.world.rom_id !== built.manifest.rom_id) {
            throw new Error(`nesMazeSession: the tape was made for rom_id ${tape.world.rom_id}, this ROM is ${built.manifest.rom_id}`);
        }
        const events = [
            ...tape.inputs.map((e) => ({ tick: e.from, key: e.key })),
            ...(tape.grants ?? []).map((g) => ({ tick: g.tick, item: g.item })),
        ].sort((a, b) => a.tick - b.tick);
        const missed = [];
        let grants = 0;
        for (const e of events) {
            while (emu.frames < e.tick) s.frame();
            if (e.key !== undefined) { s.press(e.key); continue; }
            let ok = s.releaseGrant(e.item);
            if (!ok && waitGrant) ok = (await waitGrant(e.item)) && s.releaseGrant(e.item);
            if (ok) grants += 1; else missed.push({ tick: e.tick, item: e.item });
            onProgress?.({ tick: e.tick, grants, missed: missed.length });
        }
        while (emu.frames < tape.tick_count) s.frame();
        return { frames: emu.frames, grants, missed };
    };
    return s;
}
