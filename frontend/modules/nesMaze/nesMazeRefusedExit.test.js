/**
 * nes-maze-rom S12: an exit the app refuses changes nothing, through the session (⚖ the maintainer 2026-12-16 691fd225;
 * with a crossing in the same step ⚖ the maintainer 2026-12-17 452d67bc). The app is a fake with the real one's contract
 * that writes down, in order, everything it hears. The world: nesRom/refusedExit.testkit.js, both ways onto its exit.
 */
import { NES } from 'jsnes';
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { MB, ROM_STATE } from '../nesRom/apnesHost.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { CHEST_EVENT, EXIT_NAMES, ITEM_LOCATION, KEY, LATCH_EVENT, WAYS, refusedExitRules } from '../nesRom/refusedExit.testkit.js';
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
const rel = loadEngineRelease();
const L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const DBG = num(L.debug_mirror.offset), F = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));
const BUTTON = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const CROSS = { sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' };
const EXIT = { sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' };
const asked = (m) => `may ${m.exitName}`, moved = (m) => `move ${m.exitName}`;
const built = new Map(WAYS.map((way) => {
    const rules = refusedExitRules(way);
    return [way, buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) })];
}));

/** The session beside the exit, the app's log empty (`on`: in that way's world). `w.gate`: the app's answer to a question; `w.takes`: to a move. */
function beside(way, on = way) {
    const w = { log: [], region: 'A', checked: new Set(), inventory: {}, queue: [], gate: () => true, takes: () => true };
    const check = (name) => {
        w.log.push(name);
        w.checked.add(name);
        const item = name === ITEM_LOCATION ? KEY : name;
        w.inventory[item] = 1;
        w.queue.push({ inventory: { ...w.inventory }, checkedLocations: [...w.checked] });
    };
    const app = {
        checkLocation: ({ locationName }) => check(locationName),
        collectEvent: (name) => check(name),
        mayMove: (m) => { w.log.push(asked(m)); return w.gate(m); },
        moveRegion: (m) => { w.log.push(moved(m)); if (w.takes(m)) w.region = m.targetRegion; return w.region; },
    };
    const s = w.s = createNesMazeSession({ rom: built.get(on).bytes, built: built.get(on), app, layout: L });
    const dbg = (k, i = 0) => s.emu.readMem(L.debug_mirror.space, DBG + F[k] + i);
    w.frames = (n) => { for (let i = 0; i < n; i++) { s.frame(); while (w.queue.length) s.applySnapshot(w.queue.shift()); } };
    w.boot = () => { for (let i = 0; i < 300 && !(s.romState() === ROM_STATE.PLAYING && dbg('rom_state') === ROM_STATE.PLAYING); i++) w.frames(1); };
    w.press = (d, n = 14) => { s.setButtons([BUTTON[d]]); w.frames(1); s.setButtons([]); w.frames(n); };
    const H = s.header;
    /** What a step can change, read from the console. */
    w.now = () => ({
        at: s.place(), facing: dbg('facing'), step: dbg('step'), blocks: [...Array(32).keys()].map((i) => dbg('blocks', i)),
        latched: dbg('latched'), checked: s.emu.readMem(H.mailbox_space, H.mailbox_offset + H.off_loc_checked), told: [...w.checked].sort(), app: w.region,
    });
    w.told = () => w.log.filter((x) => EXIT_NAMES.includes(x));
    w.boot();
    for (const d of way.walk) w.press(d);
    expect({ x: s.place().x, y: s.place().y }).toEqual(way.from);
    if (on === way) expect(w.told()).toEqual([]);
    w.log.length = 0;
    return w;
}
const refuseExit = (m) => m.exitName !== EXIT.exitName;
const afterRefusal = (way, before) => (way.crosses ? { ...before, at: { ...before.at, region: 'B' }, app: 'B' } : before);

describe.each(WAYS)('an exit the app refuses: $name', (way) => {
    const crossing = way.crosses ? [moved(CROSS)] : [];

    it('nothing changes and nothing is told; the app is asked once a press, with the move it would be given', () => {
        const w = beside(way);
        const questions = [];
        w.gate = (m) => { questions.push(m); return false; };
        const before = w.now();
        w.press(way.step);
        expect(w.log).toEqual([...crossing, asked(EXIT)]);
        expect(questions).toEqual([EXIT]);
        expect(w.now()).toEqual(afterRefusal(way, before));
        w.frames(60);
        expect(w.log.length).toBe(crossing.length + 1); // nobody asks again by themselves
        w.press(way.step);
        expect(w.log.slice(crossing.length)).toEqual([asked(EXIT), asked(EXIT)]);
        expect(w.now()).toEqual(afterRefusal(way, before));
    });

    it('accepted at the next press: the openings, the location, then the exit, each once', () => {
        const w = beside(way);
        w.gate = refuseExit;
        w.press(way.step);
        w.gate = () => true;
        w.log.length = 0;
        w.press(way.step, 60);
        expect(w.log[0]).toBe(asked(EXIT));
        expect(w.log.slice(1, 3).sort()).toEqual([CHEST_EVENT, LATCH_EVENT].sort());
        expect(w.log.slice(3)).toEqual([ITEM_LOCATION, moved(EXIT)]);
        expect(w.s.region()).toBe('Out');
    });

    it('accepted at once: the crossing first, and one question, right after it', () => {
        const w = beside(way);
        w.press(way.step, 60);
        expect(w.log.slice(0, crossing.length + 1)).toEqual([...crossing, asked(EXIT)]);
        expect(w.log.slice(crossing.length + 1, crossing.length + 3).sort()).toEqual([CHEST_EVENT, LATCH_EVENT].sort());
        expect(w.log.slice(crossing.length + 3)).toEqual([ITEM_LOCATION, moved(EXIT)]);
        expect(w.s.region()).toBe('Out');
    });

    it('an app that refuses the move after its yes: the checks stay told, and the next accepted exit tells none again', () => {
        const w = beside(way);
        const before = w.now();
        w.takes = refuseExit;
        w.press(way.step, 60);
        expect(w.s.exitsAnswered.at(-1).answer).toBe('STAY');
        expect(w.told().sort()).toEqual([...EXIT_NAMES].sort());
        const { at, blocks, facing, step } = w.now(); // the latch and the chest stay open: their events are held
        expect({ at, blocks, facing, step }).toEqual((({ at: a, blocks: b, facing: f, step: t }) => ({ at: a, blocks: b, facing: f, step: t }))(afterRefusal(way, before)));
        w.takes = () => true;
        w.press(way.step, 60);
        expect(w.s.region()).toBe('Out');
        expect(w.told().length).toBe(EXIT_NAMES.length);
    });

    it('without a gate (no loops module) the exit is taken', () => {
        const w = beside(way);
        w.gate = () => undefined;
        w.press(way.step, 60);
        expect(w.s.region()).toBe('Out');
    });

    it('wherever in the ROM\'s frame the host looks, it hears of no check of a refused exit, and loses none of an accepted one', () => {
        for (const yes of [false, true]) {
            const w = beside(way);
            const start = w.s.saveState();
            const H = w.s.header;
            const before = w.now();
            const lo = 0x6000 + H.mailbox_offset, hi = lo + H.mailbox_size;
            let cuts = null;
            for (let cut = 0; cuts === null || cut < cuts; cut++) {
                w.region = way.crosses ? 'A' : 'B';
                w.checked.clear(); w.inventory = {}; w.queue.length = 0;
                w.s.resyncFrom(new Map(), new Set());
                w.s.loadState(structuredClone(start));
                w.gate = yes ? () => true : refuseExit;
                w.log.length = 0;
                let n = 0;
                onWrite = (addr) => { if (addr >= lo && addr < hi && n++ === cut) w.s.hostPass(); };
                w.s.setButtons([BUTTON[way.step]]); w.frames(1);
                w.s.setButtons([]); w.frames(way.crosses ? 4 : 2); // the crossing's round trip raises the exit a frame later
                onWrite = null;
                cuts ??= n;
                w.frames(30);
                const where = `the host looks after write ${cut} of ${cuts}, the app says ${yes ? 'yes' : 'no'}`;
                if (yes) {
                    expect(w.told().length, where).toBe(EXIT_NAMES.length);
                    expect(w.log.at(-1), where).toBe(moved(EXIT));
                    expect(w.s.region(), where).toBe('Out');
                } else {
                    expect(w.told(), where).toEqual([]);
                    expect(w.now(), where).toEqual(afterRefusal(way, before));
                }
            }
            expect(cuts).toBeGreaterThan(20);
        }
    }, 240_000);

    it('Reset, or a save state from before the step, on every frame around it: no check of a refused exit, none lost or doubled', () => {
        for (const yes of [false, true]) for (const leg of ['reset', 'load', 'save and load']) for (let wait = 0; wait < 8; wait++) {
            const where = `${leg}, ${wait} frames after the press, the app says ${yes ? 'yes' : 'no'}`;
            const w = beside(way);
            const early = w.s.saveState();
            w.gate = yes ? () => true : refuseExit;
            w.s.setButtons([BUTTON[way.step]]); w.frames(1);
            w.s.setButtons([]); w.frames(wait);
            if (leg === 'reset') w.s.reset();
            else if (leg === 'load') w.s.loadState(structuredClone(early));
            else { const now = structuredClone(w.s.saveState()); w.frames(40); w.s.loadState(now); }
            w.boot();
            w.frames(60);
            const count = w.told().length;
            if (!yes) expect(count, where).toBe(0);
            else expect([0, EXIT_NAMES.length], where).toContain(count);
            expect(w.log.filter((x) => x === moved(EXIT)).length > 0, where).toBe(count > 0); // told with its exit, or not at all
            expect(new Set(w.told()).size, where).toBe(count);
            expect(w.s.romState(), where).toBe(ROM_STATE.PLAYING);
            if (leg === 'save and load' && yes) expect([count, w.s.region()], where).toEqual([EXIT_NAMES.length, 'Out']);
        }
    }, 240_000);

    it('a resync between the question and the end of the answer leaves a console that plays', () => {
        for (let wait = 0; wait < 6; wait++) {
            const w = beside(way);
            w.gate = refuseExit;
            w.s.setButtons([BUTTON[way.step]]); w.frames(1);
            w.s.setButtons([]); w.frames(wait);
            w.s.resyncFrom(new Map(), new Set());
            w.boot();
            w.frames(60);
            expect(w.s.romState()).toBe(ROM_STATE.PLAYING);
            expect(w.told()).toEqual([]);
        }
    });

    it('an item that arrives around the refused step is applied once, and the step is still undone', () => {
        for (let wait = 0; wait < 6; wait++) {
            const w = beside(way);
            w.gate = refuseExit;
            const before = w.now();
            const id = w.s.tables.itemId.get(KEY), had = w.s.itemsProcessed();
            w.s.setButtons([BUTTON[way.step]]);
            if (wait === 0) w.s.host.grant(id);
            w.frames(1);
            w.s.setButtons([]);
            for (let i = 1; i < 8; i++) { if (i === wait) w.s.host.grant(id); w.frames(1); }
            w.frames(20);
            expect(w.s.itemsProcessed(), `${wait}`).toBe(had + 1);
            expect(w.now(), `${wait}`).toEqual(afterRefusal(way, before));
        }
    });
});

describe('the answer kept for the exit behind an accepted crossing', () => {
    const way = WAYS.find((x) => x.crosses);

    it('is used for that exit only: after a resync or a Reset the next exit is asked about anew', () => {
        for (const leg of ['resync', 'reset']) {
            const w = beside(way);
            w.s.setButtons([BUTTON[way.step]]);
            for (let i = 0; i < 10 && !w.log.includes(asked(EXIT)); i++) w.frames(1);
            w.s.setButtons([]);
            expect(w.log).toEqual([moved(CROSS), asked(EXIT)]); // yes; the exit itself is still to come
            if (leg === 'resync') w.s.resyncFrom(new Map(), new Set()); else w.s.reset();
            w.boot();
            w.frames(30);
            w.region = 'A';
            w.log.length = 0;
            w.gate = refuseExit;
            for (const d of WAYS.find((x) => !x.crosses).walk) w.press(d);
            w.log.length = 0;
            const told = w.told().length;
            w.press(WAYS.find((x) => !x.crosses).step);
            expect(w.log.includes(asked(EXIT)), leg).toBe(true);
            expect(w.log.includes(moved(EXIT)), leg).toBe(false);
            expect(w.told().length, leg).toBe(told);
        }
    });

    it('is dropped when the ROM takes the crossing and raises no exit', () => {
        // a console that forgets the exit behind the crossing: the state before the step is put back under the host, then
        // one beside the same exit on its other side, where it is a plain exit
        const other = beside(WAYS.find((x) => !x.crosses), way);
        const w = beside(way);
        const early = structuredClone(w.s.emu.saveState());
        w.s.setButtons([BUTTON[way.step]]);
        for (let i = 0; i < 10 && !w.log.includes(asked(EXIT)); i++) w.frames(1);
        w.s.setButtons([]);
        const seq = w.s.host.cmdSeq, H = w.s.header;
        w.s.emu.loadState(early);
        w.s.emu.writeMem(H.mailbox_space, H.mailbox_offset + MB.cmd, 0); // the command it never carries out, acked all the same
        w.s.emu.writeMem(H.mailbox_space, H.mailbox_offset + MB.cmd_seq, seq);
        w.frames(5);
        expect(w.s.host.acked()).toBe(true);
        w.s.emu.loadState(structuredClone(other.s.emu.saveState()));
        w.s.host.afterLoadState();
        w.frames(5);
        w.log.length = 0;
        w.gate = refuseExit;
        w.press(3);
        expect(w.log).toEqual([asked(EXIT)]);
    });

    it('a state saved between the crossing and its exit: the app hears both again and its answer of then counts, each check told once', () => {
        for (const [later, yes] of [[0, true], [40, true], [40, false]]) {
            const w = beside(way);
            w.s.setButtons([BUTTON[way.step]]);
            for (let i = 0; i < 10 && !w.log.includes(asked(EXIT)); i++) w.frames(1);
            w.s.setButtons([]);
            const between = structuredClone(w.s.saveState());
            w.frames(later);
            expect(w.s.region()).toBe(later ? 'Out' : 'A');
            if (!yes) w.gate = refuseExit;
            w.s.loadState(between);
            w.frames(60);
            expect([w.s.region(), w.region]).toEqual(yes ? ['Out', 'Out'] : ['B', 'B']);
            expect(w.told().length).toBe(EXIT_NAMES.length); // told once, with the first exit
            expect(w.log.filter((x) => x === asked(EXIT)).length).toBe(2);
        }
    });
});
