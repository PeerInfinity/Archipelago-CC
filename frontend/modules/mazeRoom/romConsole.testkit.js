/**
 * nes-maze-rom S21: a made-up NES view with its console, for tests of who walks and who is told what. It steps by the maze engine,
 * reads and presses as `nesMaze/nesMazeDrive.js` does, and tells a walk (`startWalk`) of checks, crossings and exits DURING the
 * press, as the ROM's session does. The real ROM is in nesMaze/nesMazeWalk.test.js.
 */
import { createState, sharedWorldCrossing, step } from './mazeRoomEngine.js';

/**
 * `published(what, data)`: a check or a move the walk left to the view. `crossed(move)`: whether the app took a crossing.
 * On the console: `next` = what becomes of the next presses instead ('refused', 'lost', 'late'); `answer()` ends the press under
 * way; `auto(ms)` = every press is answered by itself after `ms`, or 'now', inside it.
 */
export function makeRomConsole(world, region = 'A', { published = () => {}, crossed = () => true } = {}) {
    const c = { state: createState(world), region, world, checked: new Set(), pressed: [], next: [], flight: null, ready: true, turns: 0, asker: null, walks: 0, inventory: new Map() };
    let answersIn = null;
    c.auto = (ms) => { answersIn = ms; };
    const drive = {
        canRead: () => c.ready && !c.flight,
        readRoom: () => (c.ready ? { region: c.region, state: structuredClone(c.state), inventory: new Map() } : null),
        turns: () => c.turns,
        press: (input, done) => {
            if (c.flight || !c.ready) throw new Error('not ready');
            c.pressed.push(input);
            const f = c.flight = { input, done };
            if (answersIn === 'now') c.answer();
            else if (answersIn !== null) setTimeout(() => { if (c.flight === f) c.answer(); }, answersIn);
        },
    };
    /** The ROM's half of the step under way: what the session tells, and the answer. */
    c.make = (input) => {
        const to = step(c.world, c.state, input, c.inventory);
        if (!to) { c.turns += 1; return 'refused'; }
        const { x, y } = to.player_pos, w = c.world;
        const over = sharedWorldCrossing(w, c.region, x, y);
        if (over) {
            const { boundary, ...m } = over;
            void boundary; // the session names no boundary
            if (c.view.walk?.move({ ...m, crossing: true }) === false) throw new Error('the view had to publish');
            if (!crossed(m)) { c.turns += 1; return 'refused'; }
            c.region = m.targetRegion;
        }
        const exit = [...w.exits.values()].find((e) => e.x === x && e.y === y && e.targetRegion);
        const move = exit && { sourceRegion: c.region, targetRegion: exit.targetRegion, exitName: exit.exitName };
        if (exit && c.view.walk?.mayMove(move) !== true) { c.turns += 1; return 'refused'; }
        c.turns += 1;
        c.state = to;
        const name = w.itemLocationNames?.get(`${x},${y}`);
        if (name && !c.checked.has(name)) {
            c.checked.add(name);
            const check = { locationName: name, regionName: c.region };
            if (c.view.walk?.check(check) === false) published('check', check);
        }
        if (exit && c.view.walk?.move({ ...move, crossing: false }) === false) published('move', move);
        return 'taken';
    };
    c.answer = () => {
        const f = c.flight;
        if (!f) return;
        const how = c.next.shift() ?? 'made';
        let a = how;
        if (how === 'made') a = c.make(f.input);
        if (how === 'late') { c.flight = null; c.view.walk = null; const to = step(c.world, c.state, f.input, new Map()); c.state = to ?? c.state; c.turns += 1; a = 'lost'; c.view.walk = c.walk; }
        if (c.flight !== null && c.flight !== f) return; // closed while it told
        c.flight = null;
        f.done({ how: a, answers: [] });
        c.wake();
    };
    c.wake = () => { const fn = c.asker; if (fn && c.ready && !c.flight) { c.asker = null; fn(''); } };
    /** A room load, or the player's own pad: the console's player is at `at` in `room` (the room anew, unless it is null). */
    c.goTo = (room, name, at) => {
        if (room) { c.world = room; c.state = createState(room); }
        c.region = name;
        c.state = { ...c.state, player_pos: { x: at.x, y: at.y } };
    };
    c.view = {
        building: false,
        session: { reader: () => drive, finishStep: () => c.answer() },
        walk: null,
        startWalk(walk) { if (!this.session) return null; c.walks += 1; this.walk = c.walk = walk; return drive; },
        endWalk() { this.walk = null; c.flight = null; c.asker = null; c.ended = (c.ended ?? 0) + 1; },
        whenReady(fn) { c.asker = fn; c.wake(); },
        instant() { for (let i = 0; i < 9 && c.flight; i++) c.answer(); return !c.flight && c.ready; },
    };
    return c;
}
