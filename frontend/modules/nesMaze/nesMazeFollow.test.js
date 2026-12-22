/**
 * nes-maze-rom S18 (⚖ the maintainer 2026-12-20 4d84b897, "Follow the player"): something other than the ROM moved the player,
 * and the console goes to the same place, through the session. The app is a fake with the real one's contract that writes
 * down everything it hears; `w.elsewhere(region, x, y)` is another panel's move: the app is there, then the session is told.
 * The panel's end is in nesMazeFollow.panel.test.js. The world: nesRom/refusedExit.testkit.js (A and B share a level, Out is
 * a room of its own), and nesRom/rememberedWorld.testkit.js for the remembered rocks and the broken ones.
 */
import { NES } from 'jsnes';
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { createObstacleMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { CMD, ROM_STATE } from '../nesRom/apnesHost.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { LATCH_SHOVE, blockPayload } from '../nesRom/blockWorld.testkit.js';
import { oneRoomRules } from '../nesRom/itemActionWorld.testkit.js';
import { EXIT_NAMES, WAYS, refusedExitRules } from '../nesRom/refusedExit.testkit.js';
import { ROCK_PLACES, SWORD, rememberedRules, startedAt } from '../nesRom/rememberedWorld.testkit.js';
import { createNesMazeSession } from './nesMazeSession.js';

await loadJsnes();
/** Called after every write the console makes to its PRG-RAM window, when set. */
let onWrite = null;
const { reset } = NES.prototype;
NES.prototype.reset = function (...args) {
    reset.apply(this, args);
    if (!this.mmap) return;
    const { mmap } = this, write = mmap.write;
    mmap.write = function (addr, v) { write.call(this, addr, v); onWrite?.(addr); };
    this.cpu._updateCartridgeLoader?.(); // the CPU keeps the function it calls
};
const rel = loadEngineRelease(), L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const build = (rules) => buildRomImage({ engine: rel.engine, layout: L, rules, art: nesArtSourcesSync(rules) });
const [PLAIN, CROSSING] = [WAYS.find((w) => !w.crosses), WAYS.find((w) => w.crosses)];
const ROMS = new Map(WAYS.map((way) => [way, build(refusedExitRules(way))]));
const BUTTON = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const WORLD = refusedExitRules(PLAIN).preset_sidecars['1'];
const START = { region: 'A', ...WORLD.A.playable_payload.entrance };
const B_OWN = { region: 'B', ...WORLD.A.playable_payload.shared_world.entrances.B };
const OUT_OWN = { region: 'Out', ...WORLD.Out.playable_payload.entrance };
const OUT_DOOR = (({ x, y }) => ({ region: 'Out', x, y }))(WORLD.Out.playable_payload.exits[0]);

function play(rom, { inventory = {}, memory = createObstacleMemory(), keeps = true } = {}) {
    const w = { log: [], region: 'A', onMove: () => {}, onPut: () => {}, loop: null, inventory: { ...inventory }, checked: new Set(), queue: [], memory };
    const check = (name) => {
        w.log.push(name);
        w.checked.add(name);
        w.inventory[name] = 1;
        w.queue.push({ inventory: { ...w.inventory }, checkedLocations: [...w.checked] });
    };
    const app = {
        checkLocation: ({ locationName }) => check(locationName), collectEvent: check,
        remember: (p) => { if (keeps) memory.add([p]); return keeps; }, remembered: (p) => memory.has(p),
        mayMove: (m) => { w.log.push(`may ${m.exitName}`); return true; },
        staysAt: () => w.loop,
        putPlayer: (region) => {
            if (w.region === region) return;
            w.log.push(`put ${region}`);
            w.region = region;
            w.s.follow({ region, x: 1, y: 1 }); // the app's own load, inside the call
            w.onPut(region);
        },
        moveRegion: (m) => {
            w.log.push(`move ${m.sourceRegion}>${m.targetRegion}`);
            w.region = m.targetRegion;
            const x = [...w.s.tables.exits.values()].find((e) => e.exitName === m.exitName);
            // the app's own load of the exit's target, inside the call; a crossing in one level world tells no place
            if (x) w.s.follow({ region: m.targetRegion, x: 1, y: 1 });
            w.onMove(m);
            return w.region;
        },
    };
    const s = w.s = createNesMazeSession({ rom: rom.bytes, built: rom, app, layout: L });
    if (Object.keys(inventory).length) s.applySnapshot({ inventory, checkedLocations: [] });
    w.dbg = (k, i = 0) => s.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + num(L.debug_mirror.fields[k]) + i);
    w.arrives = [];
    /** Every command the session writes, whichever host it has. */
    const watch = () => { const h = s.host; if (h.watched) return; h.watched = true; const { send } = h; h.send = function (cmd, arg) { if (cmd === CMD.ARRIVE) w.arrives.push(arg); return send.call(this, cmd, arg); }; };
    w.frames = (n) => { for (let i = 0; i < n; i++) { watch(); s.frame(); while (w.queue.length) s.applySnapshot(w.queue.shift()); } };
    w.ready = () => s.romState() === ROM_STATE.PLAYING && w.dbg('rom_state') === ROM_STATE.PLAYING;
    w.boot = () => { for (let i = 0; i < 300 && !w.ready(); i++) w.frames(1); w.frames(30); };
    w.press = (b, n = 14) => { s.setButtons([typeof b === 'number' ? BUTTON[b] : b]); w.frames(1); s.setButtons([]); w.frames(n); };
    w.elsewhere = ({ region, x, y }) => { w.region = region; s.follow({ region, x, y }); };
    w.blocks = () => Array.from({ length: 32 }, (_, i) => w.dbg('blocks', i));
    return w;
}
/** The session in play, `walk` walked, the log and the commands empty. */
function standing(rom, walk = [], o = {}) {
    const w = play(rom, o);
    w.boot();
    for (const d of walk) w.press(d);
    w.log.length = 0;
    w.arrives.length = 0;
    return w;
}
const agreed = (w, at) => { expect(w.s.place()).toEqual(at); expect(w.region).toBe(at.region); expect(w.s.romState()).toBe(ROM_STATE.PLAYING); };

describe('the console goes where the app has the player', () => {
    for (const [what, at] of [['through an exit: the cell it lands on', OUT_DOOR], ['with no exit: the room\'s own entrance', OUT_OWN],
        ['with no exit, into a part of a level: that part\'s own entrance', B_OWN], ['a reset: the start', START]]) {
        it(what, () => {
            const w = standing(ROMS.get(PLAIN), PLAIN.walk);
            w.elsewhere(at);
            w.frames(30);
            agreed(w, at);
            expect(w.arrives.length).toBe(1);
            expect(w.log).toEqual([]); // nothing is told or asked
        });
    }

    it('a cell that is no entrance (an exit\'s name with a target it does not lead to): the room\'s own entrance', () => {
        const w = standing(ROMS.get(PLAIN));
        w.elsewhere({ region: 'Out', x: 3, y: 2 });
        w.frames(30);
        agreed(w, OUT_OWN);
    });

    it('a region the ROM does not hold: the console stays', () => {
        const w = standing(ROMS.get(PLAIN), [2]);
        const at = w.s.place();
        w.s.follow({ region: 'Menu', x: 1, y: 1 });
        w.frames(30);
        expect([w.s.place(), w.arrives]).toEqual([at, []]);
    });

    it('several moves in a row, in one frame and in frames of their own: the last one', () => {
        for (const gap of [0, 1, 2, 5]) {
            const w = standing(ROMS.get(PLAIN));
            for (const at of [OUT_DOOR, B_OWN, START, OUT_OWN]) { w.elsewhere(at); w.frames(gap); }
            w.frames(40);
            agreed(w, OUT_OWN);
            expect(w.log).toEqual([]);
        }
    });

    it('then its own exit is told once, from the room it is in', () => {
        const w = standing(ROMS.get(PLAIN));
        w.elsewhere(OUT_OWN);
        w.frames(30);
        w.press(3, 40);
        expect(w.log).toEqual(['may Out -> B', 'move Out>B']);
        expect(w.s.region()).toBe('B');
        expect(w.region).toBe('B');
    });
});

describe('the room load of a follow', () => {
    it('is over when the ROM counts the command: a press in that frame is read (the in-app row waits for it), in the same room too', () => {
        for (const [at, press, to] of [[OUT_OWN, 3, { region: 'B' }], [START, 1, { region: 'A', x: START.x + 1, y: START.y }]]) {
            const w = standing(ROMS.get(PLAIN));
            const done = w.dbg('cmds');
            w.elsewhere(at);
            let n = 0;
            for (; n < 30 && w.dbg('cmds') === done; n++) w.frames(1);
            expect(n).toBeLessThan(30);
            w.press(press, 40);
            expect(w.s.place()).toMatchObject(to);
        }
    });
});

describe('the ROM\'s own moves are not followed again', () => {
    for (const way of WAYS) {
        it(`${way.name}: one ARRIVE for each answer`, () => {
            const w = standing(ROMS.get(way), way.walk);
            w.press(way.step, 60);
            expect(w.s.region()).toBe('Out');
            expect(w.arrives.length).toBe(way.crosses ? 2 : 1);
            expect(w.s.exitsAnswered.every((e) => e.answer === 'ARRIVE')).toBe(true);
        });
    }

    it('a loop reset inside the app\'s answer: to the start, the step\'s checks told, the exit not taken twice', () => {
        for (const way of WAYS) {
            const w = standing(ROMS.get(way), way.walk);
            w.onMove = (m) => { if (m.targetRegion === 'Out') w.elsewhere(START); };
            w.press(way.step, 60);
            agreed(w, START);
            expect(w.log.filter((x) => EXIT_NAMES.includes(x)).sort()).toEqual([...EXIT_NAMES].sort());
            expect(w.log.filter((x) => x.startsWith('move')).length).toBe(way.crosses ? 2 : 1);
        }
    });

    it('a loop reset into the exit\'s own target: a fresh visit at its own entrance, not at the door', () => {
        const w = standing(ROMS.get(PLAIN), PLAIN.walk);
        w.onMove = () => w.elsewhere(OUT_OWN);
        w.press(PLAIN.step, 60);
        agreed(w, OUT_OWN);
    });

    it('a loop reset inside the answer to a crossing, into the part it leads to', () => {
        const w = standing(ROMS.get(CROSSING), CROSSING.walk);
        w.onMove = (m) => { if (m.targetRegion === 'B') w.elsewhere(B_OWN); };
        w.press(CROSSING.step, 60);
        agreed(w, B_OWN);
        expect(w.log.filter((x) => x.startsWith('move'))).toEqual(['move A>B']);
    });
});

describe('whatever the ROM is in the middle of', () => {
    const cases = {
        'its pause menu': (w) => { w.boot(); w.press('START'); expect(w.dbg('menu_open')).toBe(1); w.elsewhere(OUT_OWN); },
        'its boot': (w) => { w.frames(1); w.elsewhere(OUT_OWN); },
        'the AP state going back': (w) => { w.boot(); w.s.applySnapshot({ inventory: { [SWORD]: 1 }, checkedLocations: [] }); w.elsewhere(OUT_OWN); w.s.applySnapshot({ inventory: {}, checkedLocations: [] }); expect(w.s.resyncs).toBe(1); },
        'the AP state going back once the ARRIVE is out': (w) => { w.boot(); w.s.applySnapshot({ inventory: { [SWORD]: 1 }, checkedLocations: [] }); w.elsewhere(OUT_OWN); w.frames(1); w.s.applySnapshot({ inventory: {}, checkedLocations: [] }); },
        'a step in a scroll or a push': (w) => { w.boot(); w.s.setButtons(['RIGHT']); w.frames(1); w.s.setButtons([]); w.elsewhere(OUT_OWN); },
    };
    for (const [what, go] of Object.entries(cases)) {
        it(what, () => {
            const w = play(ROMS.get(PLAIN));
            go(w);
            w.frames(200);
            agreed(w, OUT_OWN);
            expect(w.dbg('menu_open')).toBe(0);
        });
    }

    it('the AP state going back once the ARRIVE into the room the console is in is out, at every frame of it: the ARRIVE is made again', () => {
        for (const n of [0, 1, 2, 3]) {
            const w = standing(ROMS.get(PLAIN), [], { inventory: { [SWORD]: 1 } });
            w.elsewhere(OUT_OWN);
            w.frames(30);
            w.elsewhere(OUT_DOOR);
            w.s.hostPass();
            w.frames(n);
            const over = w.s.place().x === OUT_DOOR.x && w.s.host.acked();
            w.s.applySnapshot({ inventory: {}, checkedLocations: [] });
            w.frames(200);
            expect(w.s.romState()).toBe(ROM_STATE.PLAYING);
            if (!over) agreed(w, OUT_DOOR); // an ARRIVE that is over is not repeated
        }
    });

    it('paused: it waits, and goes when the frames run again', () => {
        const w = standing(ROMS.get(PLAIN));
        w.elsewhere(OUT_OWN);
        expect(w.s.region()).toBe('A');
        w.frames(30);
        agreed(w, OUT_OWN);
    });

    it('a crossing the app took and the ROM has not finished: its step is told once; an exit behind it is not taken', () => {
        const w = standing(ROMS.get(CROSSING), CROSSING.walk);
        w.s.setButtons([BUTTON[CROSSING.step]]);
        for (let i = 0; i < 30 && !w.log.includes('move A>B'); i++) w.frames(1);
        w.s.setButtons([]);
        w.elsewhere(OUT_OWN);
        w.frames(60);
        agreed(w, OUT_OWN);
        expect(w.log.filter((x) => EXIT_NAMES.includes(x)).sort()).toEqual([...EXIT_NAMES].sort());
        expect(w.log.filter((x) => x.startsWith('move'))).toEqual(['move A>B']);
    });

    /** As a frame that runs long is cut: the app moves the player, and the host looks, after any write of the step. */
    for (const way of WAYS) {
        it(`${way.name}, at every write of its step: the console ends there, the app is not moved again, no check is told twice`, () => {
            const w = standing(ROMS.get(way), way.walk);
            const from = structuredClone(w.s.saveState());
            const lo = 0x6000 + w.s.header.mailbox_offset, hi = lo + w.s.header.off_loc_checked + 8;
            const back = () => {
                w.checked.clear(); w.queue.length = 0; w.inventory = {};
                w.region = 'A';
                w.s.resyncFrom(new Map(), new Set());
                w.s.loadState(structuredClone(from));
                w.log.length = 0;
            };
            const step = () => { w.s.setButtons([BUTTON[way.step]]); w.frames(1); w.s.setButtons([]); w.frames(way.crosses ? 4 : 2); };
            const written = (addr) => addr >= lo && addr < hi;
            let cuts = 0; // the writes of the step left alone
            back();
            onWrite = (addr) => { if (written(addr)) cuts += 1; };
            step();
            onWrite = null;
            expect(w.log.at(-1)).toBe('move B>Out');
            for (let cut = 0; cut < cuts; cut++) {
                back();
                let n = 0, at = null;
                onWrite = (addr) => { if (written(addr) && n++ === cut) { at = w.log.length; w.elsewhere(OUT_OWN); w.s.hostPass(); } };
                step();
                onWrite = null;
                w.frames(40);
                const where = `after write ${cut} of ${cuts}`;
                expect(at, where).not.toBeNull();
                expect([w.s.place(), w.region, w.s.romState()], where).toEqual([OUT_OWN, 'Out', ROM_STATE.PLAYING]);
                expect(w.log.slice(at).filter((x) => x.startsWith('move')), where).toEqual([]);
                const told = w.log.filter((x) => EXIT_NAMES.includes(x));
                expect(new Set(told).size, where).toBe(told.length);
                // a check is told, or its step was taken back: the ROM keeps none that the app never heard of
                expect(w.s.host.unreported(), where).toEqual([]);
            }
            expect(cuts).toBeGreaterThan(20);
        }, 60_000);
    }
});

/**
 * ⛓ S19 (⚖ the maintainer 2026-12-21 5dddbe40, "Close all three"): "After Reset or Load state, the app's player moves to the
 * NES game's room."
 */
describe('the console\'s own Reset and Load state take the app\'s player along', () => {
    const PRESS = { Reset: (w) => w.s.reset(), 'Load state': (w, st) => w.s.loadState(structuredClone(st)) };

    for (const [what, press] of Object.entries(PRESS)) {
        it(`${what} in another room: the app is told once; the ROM hears of nothing but its own start`, () => {
            const w = standing(ROMS.get(PLAIN));
            const st = w.s.saveState();
            w.elsewhere(OUT_OWN);
            w.frames(30);
            w.arrives.length = 0;
            press(w, st);
            expect([w.region, w.log]).toEqual(['A', ['put A']]); // at the press, not at the next frame
            w.frames(200);
            agreed(w, START);
            expect(w.log).toEqual(['put A']);
            expect(w.arrives.length).toBe(what === 'Reset' ? 1 : 0);
        });

        it(`${what} in the same room: nothing is told`, () => {
            const w = standing(ROMS.get(PLAIN));
            const st = w.s.saveState();
            w.press(2);
            press(w, st);
            w.frames(200);
            agreed(w, START);
            expect(w.log).toEqual([]);
        });

        it(`${what} drops a move from elsewhere that still waits (the console paused), or whose ARRIVE is out`, () => {
            for (const n of [null, 0, 1, 2, 3]) {
                const w = standing(ROMS.get(PLAIN));
                const st = w.s.saveState();
                w.elsewhere(OUT_OWN);
                if (n !== null) { w.s.hostPass(); w.frames(n); }
                press(w, st);
                expect(w.region).toBe('A');
                w.frames(200);
                agreed(w, START);
                expect(w.log).toEqual(['put A']);
            }
        });

        it(`${what}: a loop reset inside the app's answer is followed`, () => {
            const w = standing(ROMS.get(PLAIN));
            const st = w.s.saveState();
            w.elsewhere(OUT_OWN);
            w.frames(30);
            w.onPut = () => w.elsewhere(B_OWN);
            press(w, st);
            w.frames(200);
            agreed(w, B_OWN);
            expect(w.log).toEqual(['put A']);
        });

        it(`${what} on every frame around an exit and a crossing, a move from elsewhere waiting or not: all agree, each check told once`, () => {
            for (const way of WAYS) for (const moved of [false, true]) for (let n = 0; n < 8; n++) {
                const w = standing(ROMS.get(way), way.walk);
                const st = w.s.saveState(), from = w.s.region();
                w.s.setButtons([BUTTON[way.step]]);
                w.frames(1);
                w.s.setButtons([]);
                w.frames(n);
                if (moved) w.elsewhere(OUT_OWN);
                press(w, st);
                w.frames(250);
                const where = `${way.name}, frame ${n}, moved ${moved}`;
                expect([w.s.region(), w.region, w.s.romState()], where).toEqual([what === 'Reset' ? 'A' : from, w.s.region(), ROM_STATE.PLAYING]);
                const told = w.log.filter((x) => EXIT_NAMES.includes(x));
                expect(new Set(told).size, where).toBe(told.length);
                expect(w.s.host.unreported(), where).toEqual([]);
                // the app took the step: what it did is told
                if (w.log.some((x) => x.startsWith('move'))) expect([...told].sort(), where).toEqual([...EXIT_NAMES].sort());
            }
        }, 120_000);
    }

    it('a state saved on any frame around an exit, a crossing or a move from elsewhere: all agree where it ends', () => {
        for (const way of WAYS) for (const moved of [false, true]) for (let n = 0; n < 8; n++) {
            const w = standing(ROMS.get(way), way.walk);
            w.s.setButtons([BUTTON[way.step]]);
            w.frames(1);
            w.s.setButtons([]);
            if (moved) { w.elsewhere(OUT_OWN); w.s.hostPass(); }
            w.frames(n);
            const st = structuredClone(w.s.saveState());
            w.frames(60);
            w.elsewhere(START);
            w.frames(40);
            w.s.loadState(st);
            w.frames(60);
            const where = `${way.name}, frame ${n}, moved ${moved}`;
            expect([w.s.region(), w.s.romState()], where).toEqual([w.region, ROM_STATE.PLAYING]);
            const told = w.log.filter((x) => EXIT_NAMES.includes(x));
            expect(new Set(told).size, where).toBe(told.length);
            expect(w.s.host.unreported(), where).toEqual([]);
        }
    }, 120_000);

    it('a state saved before the first room: the app\'s player goes to the start when the ROM is there', () => {
        const w = play(ROMS.get(PLAIN));
        w.frames(1);
        const st = structuredClone(w.s.saveState());
        w.boot();
        w.elsewhere(OUT_OWN);
        w.frames(30);
        w.s.loadState(st);
        w.frames(250);
        agreed(w, START);
        expect(w.log).toEqual(['put A']);
    });

    it('the app is told the room before the checks and the exit of the loaded step', () => {
        // the exit's answer comes from another session: this one was never asked, and asks its app
        const other = standing(ROMS.get(PLAIN), PLAIN.walk);
        other.s.setButtons([BUTTON[PLAIN.step]]);
        let st = null;
        for (let i = 0; i < 30 && !st; i++) { other.s.emu.frame(); if (other.s.romState() === ROM_STATE.EXIT_PENDING) st = structuredClone(other.s.saveState()); }
        expect(st).not.toBeNull();
        const w = standing(ROMS.get(PLAIN));
        w.elsewhere(OUT_OWN);
        w.frames(30);
        w.s.loadState(st);
        w.frames(60);
        expect(w.log[0]).toBe('put B');
        expect(w.log.at(-1)).toBe('move B>Out');
        expect(w.log.filter((x) => EXIT_NAMES.includes(x)).sort()).toEqual([...EXIT_NAMES].sort());
        expect([w.region, w.s.region()]).toEqual(['Out', 'Out']);
    });
});

/** ⛓ S19 (⚖ the maintainer 2026-12-21 918109fe): "Reset restarts the NES game in the current room. Load state refuses a state that was saved in another room, and says so." */
describe('in loop mode the player stays in the loop\'s room', () => {
    const inOut = (loop) => {
        const w = standing(ROMS.get(PLAIN));
        const ofA = structuredClone(w.s.saveState());
        w.elsewhere(OUT_DOOR);
        w.frames(30);
        w.loop = loop;
        w.arrives.length = 0;
        return { w, ofA };
    };

    it('Reset restarts at the place the app names, else at the room\'s own entrance; the app hears of nothing', () => {
        for (const [loop, at] of [[OUT_DOOR, OUT_DOOR], [{ region: 'Out' }, OUT_OWN]]) {
            const { w } = inOut(loop);
            w.s.reset();
            w.frames(200);
            agreed(w, at);
            expect([w.log, w.arrives.length]).toEqual([[], 1]);
        }
    });

    it('Reset in the world\'s start room: at the door the player came in by, not at the start', () => {
        const rules = refusedExitRules(PLAIN);
        rules.regions['1'].Menu.exits[0].connected_region = 'Out';
        const w = play(build(rules));
        w.region = 'Out';
        w.frames(200);
        agreed(w, OUT_OWN);
        w.loop = OUT_DOOR;
        w.s.reset();
        w.frames(200);
        agreed(w, OUT_DOOR);
    });

    it('a state of another room is refused, and nothing changes', () => {
        const { w, ofA } = inOut({ region: 'Out' });
        const was = JSON.stringify(w.s.saveState());
        expect(w.s.loadState(ofA)).toBe(false);
        expect(JSON.stringify(w.s.saveState())).toBe(was);
        w.frames(60);
        agreed(w, OUT_DOOR);
        expect([w.log, w.arrives]).toEqual([[], []]);
        w.loop = null; // the same state loads outside loop mode
        expect(w.s.loadState(ofA)).toBe(true);
        w.frames(60);
        agreed(w, START);
    });

    it('a state of the same room loads as it was saved', () => {
        const { w } = inOut({ region: 'Out' });
        const st = structuredClone(w.s.saveState());
        w.s.reset();
        w.frames(200);
        agreed(w, OUT_OWN);
        w.arrives.length = 0;
        expect(w.s.loadState(st)).toBe(true);
        w.frames(60);
        agreed(w, OUT_DOOR);
        expect([w.log, w.arrives]).toEqual([[], []]);
    });

    it('a state saved before any room, or on the way to another: the console comes to the player\'s room', () => {
        const early = play(ROMS.get(PLAIN));
        early.frames(1);
        const states = [early.s.saveState()];
        const { w: way } = inOut(null);
        way.elsewhere(B_OWN);
        way.s.hostPass();
        for (let n = 0; n < 4; n++) { states.push(way.s.saveState()); way.frames(1); }
        for (const st of states) {
            const { w } = inOut({ region: 'Out' });
            if (!w.s.loadState(structuredClone(st))) continue; // in B already: refused
            w.frames(250);
            expect([w.region, w.s.region(), w.s.romState(), w.log]).toEqual(['Out', 'Out', ROM_STATE.PLAYING, []]);
        }
    });
});

describe('a fresh room, as at any entry', () => {
    const SHOVE = build(oneRoomRules(blockPayload(LATCH_SHOVE), { isPayload: true }));
    const atRock = build(startedAt(rememberedRules(PLAIN), 'A', { x: 2, y: 5 }));

    it('the room the console is already in: the pushed block is back and the latch it pressed is up', () => {
        const w = standing(SHOVE);
        const start = w.s.place(), fresh = w.blocks();
        expect(w.dbg('latched')).toBe(0);
        for (const d of [2, 2]) w.press(d);
        expect(w.s.place()).toEqual({ ...start, y: start.y + 2 });
        expect(w.blocks()).not.toEqual(fresh);
        expect(w.dbg('latched')).not.toBe(0);
        w.elsewhere(start);
        w.frames(30);
        agreed(w, start);
        expect([w.blocks(), w.dbg('latched')]).toEqual([fresh, 0]);
        expect(w.log).toEqual([]);
    });

    it('S19: a loaded state is no entry: its block and its latch are as they were saved, wherever the app\'s player was', () => {
        const s = standing(SHOVE);
        for (const d of [2, 2]) s.press(d);
        const st = structuredClone(s.s.saveState()), was = [s.s.place(), s.blocks(), s.dbg('latched')];
        s.region = 'elsewhere'; // the world has one room: the app's player is outside it
        s.arrives.length = 0;
        s.s.loadState(st);
        s.frames(60);
        expect([s.s.place(), s.blocks(), s.dbg('latched')]).toEqual(was);
        expect([s.arrives, s.log.filter((x) => x.startsWith('put'))]).toEqual([[], [`put ${was[0].region}`]]);
    });

    for (const [what, keeps] of [['a remembered rock stays open', true], ['a broken rock the page does not remember is whole again', false]]) {
        it(`the same room: ${what}`, () => {
            const w = standing(atRock, [], { inventory: { [SWORD]: 1 }, keeps });
            const at = w.s.place();
            const sword = atRock.manifest.actions.indexOf('sword') + 1;
            for (let k = 0; k < 4 && w.dbg('sel_action') !== sword; k++) w.press('SELECT');
            w.press(2);
            w.press('A');
            expect(w.memory.list().sort()).toEqual(keeps ? [...ROCK_PLACES].sort() : []);
            w.press(2);
            expect(w.s.place()).toEqual({ ...at, y: at.y + 1 });
            w.elsewhere(at);
            w.frames(30);
            agreed(w, at);
            w.press(2);
            expect(w.s.place().y - at.y).toBe(keeps ? 1 : 0);
        });
    }
});
