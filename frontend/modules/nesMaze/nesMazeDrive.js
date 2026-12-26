/**
 * nesMazeDrive — an automatic walk plays the ROM (nes-maze-rom S21; ⚖ the maintainer 2026-12-21 5dddbe40 Q2, "Make them play
 * the ROM"): the room as the ROM has it, read into the maze engine's own state, and one engine input pressed on the pad with
 * its answer. It plans nothing: the maze panel's walker plans from the state read here and asks for each step.
 *
 * DOM-free and without a clock: `nesMazeSession` runs it once a frame while a walk drives (`session.startDrive()`), so the
 * same frames run in a test, on the screen and in an Instant that draws none.
 *
 *   notReady()        '' = the ROM takes a press now, and what it shows is settled; else what stands against it. 'menu' = only
 *                     the pause menu does: the room can be read, and the next press closes it first
 *   readRoom()        { region, state, inventory }: the maze engine's state (`createState`'s fields) of the room, or null while
 *                     it is not settled. ⛔ Read it before a walk is planned: the player may have played on by hand
 *   look()            the same as the console has it now, settled or not (null with no room): to compare, not to plan from
 *   press(input, fn)  one input of the maze engine; `fn({ how, answers })` when the ROM is ready again:
 *                       'taken'    the ROM made the step (a wait, a turn and a use too)
 *                       'refused'  the ROM refused it: nothing changed, but a bump turns the player, as in the maze engine
 *                       'lost'     the ROM never read it: press it again
 *                       'void'     what became of it cannot be told, or it no longer matters (Reset, Load state, the player was
 *                                  moved by something else): read the room and plan again
 *                     `answers`: the exits and crossings the app answered meanwhile (`session.exitsAnswered`'s entries)
 *   whenReady(fn)     `fn('')` at the first frame the ROM is ready, at once if it is; `fn(why)` when it cannot be driven
 *   turns()           how many inputs the ROM has read: a press called lost that came late after all shows here
 *   run()             frames, now, until the press is answered and the ROM is ready: Instant
 *
 * ⛔ No press while the console still goes where the app has the player (`session.following()`), during a scroll, or before the
 * ROM has acked its ARRIVE: the mailbox says PLAYING some frames earlier, while the room is drawn, and a press then is dropped.
 */
import {
    createState, hasItemActions, turnInput, useInput, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, sidedOpeners,
} from '../mazeRoom/mazeRoomEngine.js';
import { SPACE_PRG_RAM } from '../nesEmulator/nesEmulator.js';
import { MB, ROM_STATE } from '../nesRom/apnesHost.js';
import { FACING_NAMES, NO_CELL, unpackWorld } from '../nesRom/packWorld.js';

const BUTTON = Object.freeze({ N: 'UP', E: 'RIGHT', S: 'DOWN', W: 'LEFT' });
const MOVE = new Map([[INPUT_N, 'N'], [INPUT_E, 'E'], [INPUT_S, 'S'], [INPUT_W, 'W']]);
const TURN = new Map(Object.keys(BUTTON).map((d) => [turnInput(d), d]));
/** The mirror's fields a drive reads. A release without one of them cannot be driven. */
export const FIELDS = Object.freeze(['inputs', 'refusals', 'inventory', 'menu_open', 'sel_action',
    'broken', 'latched', 'push_hold', 'held_press', 'blocks', 'pull_armed']);
/** Frames a press may stay unread before it is called lost (measured: at most 5 in a scroll, S21). */
const READ_FRAMES = 40;
/** Frames the ROM may stay not ready before it is called stuck (measured: at most 10, for an exit into another room; S21). */
export const READY_FRAMES = 300;

const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const bit = (bytes, i) => (bytes[i >> 3] >> (i & 7)) & 1;

export function createNesMazeDrive(s, { built, layout }) {
    const mirror = layout?.debug_mirror ?? null;
    const missing = FIELDS.filter((f) => mirror?.fields?.[f] === undefined);
    const unreadable = missing.length ? `no ${missing[0]} in the mirror` : '';
    const at = (k, i = 0) => s.emu.readMem(mirror.space, num(mirror.offset) + num(mirror.fields[k]) + i);
    const at16 = (k, i = 0) => at(k, i) | (at(k, i + 1) << 8);
    const bytes = (k, n) => Array.from({ length: n }, (_, i) => at(k, i));
    const mb = (off) => s.emu.readMem(s.header.mailbox_space ?? SPACE_PRG_RAM, s.header.mailbox_offset + off);
    const mb16 = (off) => mb(off) | (mb(off + 1) << 8);
    const input = built.packed.input;
    const packed = unpackWorld(built.packed.bytes);
    const worldOf = (region) => input.rooms.get(input.carrier?.get(region) ?? region) ?? null;
    const roomNow = () => packed.rooms[mb16(MB.region_id) - 1] ?? null;

    /** The press under way: `{ gen, buttons, done, moves, answered, voided }`, or null. */
    let flight = null;
    /** `whenReady`'s asker, and the frames it has waited. */
    let asker = null, waited = 0;
    /** Start is held on from a press the ROM has had already: it is no new one after the walk's own press. */
    let startHeard = false, startDown = false;
    /** The buttons of the last frame. */
    let lastPad = [];

    const d = { get pressing() { return flight !== null; } };

    d.notReady = () => {
        if (unreadable) return unreadable;
        if (!s.host.attached) return 'not attached';
        if (s.following()) return 'following the player';
        if (s.romState() !== ROM_STATE.PLAYING || !s.host.acked() || s.host.pendingExit || s.host.pendingCross) return 'an answer is out';
        if (at('push_hold') || at16('held_press')) return 'scrolling';
        if (mb16(MB.items_processed) !== mb16(MB.items_sent)) return 'an item is on its way';
        return at('menu_open') ? 'menu' : '';
    };
    const settled = () => ['', 'menu'].includes(d.notReady());
    /** A way out of the ROM's rooms (a mixed world) ends a press parked: there is no room to wait for. */
    const parked = () => s.away() && s.romState() === ROM_STATE.PARKED;
    d.turns = () => at16('inputs');
    /** The room can be read now, and no press is under way. */
    d.canRead = () => !flight && settled();

    d.readRoom = () => (settled() ? d.look() : null);
    d.look = () => {
        const region = s.region(), world = worldOf(region), room = roomNow();
        if (unreadable || !world || !room) return null;
        const keyOf = (c) => posKey(c % room.width, Math.floor(c / room.width));
        const state = createState(world);
        state.player_pos = { x: mb(MB.player_x), y: mb(MB.player_y) };
        if (state.facing !== undefined) state.facing = FACING_NAMES[mb(MB.facing)];
        if (state.blocks !== undefined) {
            // the ROM's block i is the world's block on the room's laid cell i: a kind moves with its block
            const now = room.blocks.map((b, i) => [at16('blocks', 2 * i), world.blocks.get(keyOf(b.cell))])
                .filter(([cell]) => cell !== NO_CELL).map(([cell, kind]) => [keyOf(cell), kind]);
            state.blocks = now.map(([key]) => key).sort();
            if (state.blockKinds !== undefined) state.blockKinds = Object.fromEntries(now);
        }
        if (state.latched !== undefined) {
            // the buttons' bits, then the key-side locks', in the maze's order
            const cells = [...room.buttons.map((b) => keyOf(b.cell)), ...room.openers.map((_, i) => sidedOpeners(world)[i].key)];
            const down = bytes('latched', 4);
            state.latched = cells.filter((_, i) => bit(down, i)).sort();
        }
        if (state.broken !== undefined) {
            const down = bytes('broken', 4);
            state.broken = room.rocks.filter((_, i) => bit(down, i)).map((r) => keyOf(r.atCell)).sort();
        }
        if (state.pullArmed !== undefined) state.pullArmed = room.pulls.filter((_, i) => (at('pull_armed') >> i) & 1).map((p) => posKey(p.x, p.y)).sort();
        const inventory = new Map();
        for (const [id, name] of s.tables.itemName) { const n = at('inventory', id); if (n) inventory.set(name, n); }
        return { region, state, inventory };
    };

    /** The entry of the action list an input needs marked: an action's name index, the wait's (after them all), or null. */
    function entryFor(world, what) {
        if (!hasItemActions(world) || MOVE.has(what) || TURN.has(what)) return null;
        if (what === INPUT_WAIT) return packed.actionNames + 1;
        const names = Object.keys(world.actionLib).sort();
        const action = roomNow().actions[names.findIndex((n) => useInput(n) === what)];
        if (!action) throw new Error(`nesMazeDrive: the room has no input ${what}`);
        return action.name;
    }

    /** One input as pad frames: each yield is the buttons of one frame; what it returns is `how`. */
    function* pads(world, what) {
        if (lastPad.length) yield []; // a button of the player's is down: let go first
        if (at('menu_open')) {
            yield ['START'];
            yield [];
            for (let i = 0; i < READ_FRAMES && d.notReady(); i++) yield [];
            if (d.notReady()) return 'lost';
        }
        const entry = entryFor(world, what);
        for (let i = 0; entry !== null && at('sel_action') !== entry; i++) {
            if (i > roomNow().actions.length + 1) return 'refused'; // Select marks no action the player cannot use
            yield ['SELECT'];
            yield [];
            for (let k = 0; k < READ_FRAMES && d.notReady(); k++) yield [];
        }
        const inputs = at16('inputs'), refusals = at16('refusals');
        const read = () => (at16('inputs') - inputs) & 0xFFFF;
        yield MOVE.has(what) ? [BUTTON[MOVE.get(what)]] : TURN.has(what) ? ['B', BUTTON[TURN.get(what)]] : ['A'];
        for (let i = 1; i < READ_FRAMES && !read(); i++) yield [];
        if (!read()) return 'lost';
        yield []; // let go for one frame: the ROM takes a button for pressed only when it was up before
        for (let i = 0; i < READY_FRAMES && d.notReady() && !parked(); i++) yield [];
        if (read() > 1) return 'void';
        return at16('refusals') !== refusals ? 'refused' : 'taken';
    }

    d.press = (what, done) => {
        if (flight) throw new Error('nesMazeDrive: a press is under way');
        if (!settled()) throw new Error(`nesMazeDrive: the ROM is not ready: ${d.notReady()}`);
        flight = { gen: pads(worldOf(s.region()), what), buttons: [], done, moves: s.moves, answered: s.exitsAnswered.length, voided: false };
        flight.buttons = flight.gen.next().value;
    };
    /** Reset, Load state, a new console: the press under way is void, and says so at the next frame. */
    d.drop = () => { if (flight) flight.voided = true; };

    d.whenReady = (fn) => {
        asker = fn;
        waited = 0;
        answerAsker();
    };
    d.forget = () => { asker = null; };
    function answerAsker() {
        if (!asker || flight) return;
        const ready = settled();
        if (!ready && !unreadable && waited < READY_FRAMES) return;
        const fn = asker;
        asker = null;
        fn(ready ? '' : d.notReady());
    }

    /** The pad's buttons for the next frame: the press's own; else the player's Start and nothing more. */
    d.pad = (hand) => { lastPad = padNow(hand); return lastPad; };
    function padNow(hand) {
        if (!hand.includes('START')) startHeard = false;
        if (flight) { startHeard ||= startDown; startDown = false; return flight.voided ? [] : flight.buttons; }
        startDown = hand.includes('START') && !startHeard;
        return startDown ? ['START'] : [];
    }

    /** After each frame. */
    d.after = () => {
        waited += 1;
        if (flight) {
            const f = flight;
            const next = f.voided ? { done: true, value: 'void' } : f.gen.next();
            if (!next.done) { f.buttons = next.value; return; }
            flight = null;
            f.done({ how: s.moves !== f.moves ? 'void' : next.value, answers: s.exitsAnswered.slice(f.answered) });
        }
        answerAsker();
    };

    d.run = () => {
        for (let i = 0; i < 2 * READY_FRAMES && (flight || !(settled() || parked())); i++) s.frame();
        return !flight && (settled() || parked());
    };
    /** A walk starts: `hand` is what the player holds. The ROM has had it. */
    d.begin = (hand) => { lastPad = [...hand]; startHeard = hand.includes('START'); };
    /** The walk is over: nothing is pressed or answered any more. */
    d.end = () => { flight = null; asker = null; startHeard = startDown = false; lastPad = []; };
    return d;
}
