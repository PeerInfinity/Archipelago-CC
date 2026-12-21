/**
 * nes-maze-rom S20: a rope and a light pole through the session (⚖ the maintainer 2026-12-21). The app is a fake with the
 * real one's contract that writes down everything it hears; the snapshot with the event's item comes back a frame later.
 * A strike is told once, by its event, and never as an AP check; what is struck stays open after a reset, a load of a state
 * from before the strike and a new console; a pole another place's event keeps lit tells nothing.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { ROM_STATE } from '../nesRom/apnesHost.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { ELSEWHERE_EVENT, POLE_EVENT, ROPE_EVENT, ropeFixtureRules, SPEAR } from '../nesRom/ropeWorld.testkit.js';
import { createNesMazeSession } from './nesMazeSession.js';

await loadJsnes();
const rel = loadEngineRelease(), L = rel.layout, FIX = ropeFixtureRules();
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const built = new Map();
const romOf = (name) => {
    if (!built.has(name)) built.set(name, buildRomImage({ engine: rel.engine, layout: L, rules: FIX[name], art: nesArtSourcesSync(FIX[name]) }));
    return built.get(name);
};

function start(name, inventory = { [SPEAR]: 1 }) {
    const rom = romOf(name), w = { log: [], inventory: { ...inventory }, checked: new Set(), queue: [] };
    const hear = (kind, n) => { w.log.push(`${kind} ${n}`); w.checked.add(n); if (kind === 'event') w.inventory[n] = 1; w.queue.push({ inventory: { ...w.inventory }, checkedLocations: [...w.checked] }); };
    const s = w.s = createNesMazeSession({ rom: rom.bytes, built: rom, layout: L, app: {
        checkLocation: ({ locationName }) => hear('check', locationName), collectEvent: (n) => hear('event', n),
        remember: () => true, remembered: () => false, mayMove: () => true, moveRegion: (m) => m.targetRegion,
    } });
    s.applySnapshot({ inventory: { ...w.inventory }, checkedLocations: [] });
    w.dbg = (f, i = 0) => s.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + num(L.debug_mirror.fields[f]) + i);
    w.frames = (n) => { for (let i = 0; i < n; i++) { s.frame(); while (w.queue.length) s.applySnapshot(w.queue.shift()); } };
    w.up = () => { for (let i = 0; i < 300 && !(s.romState() === ROM_STATE.PLAYING && w.dbg('rom_state') === ROM_STATE.PLAYING); i++) w.frames(1); w.frames(30); };
    w.press = (...buttons) => { for (const b of buttons) { s.setButtons([b].flat()); w.frames(1); s.setButtons([]); w.frames(14); } };
    w.at = () => `${s.place().x},${s.place().y}`;
    w.has = (item) => w.dbg('inventory', s.tables.itemId.get(item));
    w.events = () => w.log.filter((l) => l.startsWith('event '));
    w.up();
    return w;
}
/** From (1,1) to (3,1), facing the obstacle on (4,1), and a strike. */
const strike = (w) => { w.press('RIGHT', 'RIGHT'); expect(w.at()).toBe('3,1'); w.press('RIGHT'); expect(w.at()).toBe('3,1'); w.press('SELECT'); w.press('A'); };

describe('a strike through the session', () => {
    for (const [name, event] of [['rope', ROPE_EVENT], ['pole_door', POLE_EVENT]]) {
        it(`${name}: told once, by its event only; the item comes back; the way is open`, () => {
            const w = start(name);
            strike(w);
            w.press('A', 'A'); // striking on tells nothing more
            expect(w.events()).toEqual([`event ${event}`]);
            expect(w.log.filter((l) => l === `check ${event}`)).toEqual([]);
            expect(w.has(event)).toBe(1);
            w.press('RIGHT');
            expect(w.at()).toBe('4,1');
            expect(w.s.resyncs).toBe(0);
        });

        it(`${name}: open after a reset, a state from before the strike, and in a new console`, () => {
            for (const way of ['reset', 'load', 'new']) {
                const w = start(name), before = w.s.saveState();
                strike(w);
                let v = w;
                if (way === 'reset') w.s.reset();
                else if (way === 'load') w.s.loadState(JSON.parse(JSON.stringify(before)));
                else v = start(name, w.inventory);
                v.up();
                v.frames(40);
                expect([v.dbg('broken'), v.has(event)], way).toEqual([0, 1]);
                v.press('RIGHT', 'RIGHT', 'RIGHT');
                expect(v.at(), way).toBe('4,1');
                expect(w.events(), way).toEqual([`event ${event}`]);
            }
        });
    }

    it('a pole another place keeps lit: the strike opens it for the visit and tells nothing; its event opens it for good', () => {
        const w = start('pole_elsewhere');
        strike(w);
        expect(w.dbg('broken')).toBe(1);
        expect(w.events()).toEqual([]);
        w.s.reset();
        w.up();
        w.press('RIGHT', 'RIGHT', 'RIGHT');
        expect(w.at()).toBe('3,1'); // whole again
        w.s.applySnapshot({ inventory: { ...w.inventory, [ELSEWHERE_EVENT]: 1 }, checkedLocations: [...w.checked] });
        w.frames(20);
        w.press('RIGHT');
        expect(w.at()).toBe('4,1');
    });
});
