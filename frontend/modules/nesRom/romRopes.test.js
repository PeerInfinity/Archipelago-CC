/**
 * nes-maze-rom S20: ROPES, LIGHT POLES and doors another place's event opens, on the ROM (⚖ the maintainer 2026-12-21).
 * Every step runs on the ROM, the packed model and the maze's `step` at once (nesMazeDiff's rig, the broken rocks included);
 * the picture is read from the ROM file's own bytes (romScreen.testkit.js), the state behind it from the model.
 * The Seedling levels: romRopes.slow.test.js.
 *   - the built rooms (ropeWorld.testkit.js): the first 120 reachable states × every press (all of them where
 *     the room has fewer; packedRopes.test.js has the model on all), the whole picture after each new one;
 *   - the look follows the state: a load, the menu, a new visit without and with the event, no host;
 *   - a data byte wrong in the struck button is caught.
 */
import { describe, expect, it } from 'vitest';
import { IN_TURN, IN_USE } from './packedStepper.js';
import { roomRecordAt } from './dataFormat.js';
import { SPEAR } from './blockWorld.testkit.js';
import { pressInput } from './trapWorld.testkit.js';
import { strikeRig } from './ropeLegs.testkit.js';
import { ELSEWHERE_EVENT, POLE_EVENT, ROPE_EVENT, ropeAndHall, ropeFixtureRules } from './ropeWorld.testkit.js';

const FIX = ropeFixtureRules();
const E = 1, S = 2, W = 3, USE = IN_USE;

describe('the built rooms: up to 120 reachable states × every press, ROM = model = maze, and the whole picture', () => {
    const CAP = 120;
    for (const [name, rules] of Object.entries(FIX)) for (const event of name === 'two_ropes' ? [false] : [false, true]) {
        it(`${name}${event ? ', its event carried' : ''}`, () => {
            const s = strikeRig(rules, { exits: 'cycle' });
            s.expectLook('at the start');
            if (s.ids.has(SPEAR)) s.give(SPEAR);
            if (event) for (const n of [ROPE_EVENT, POLE_EVENT, ELSEWHERE_EVENT]) if (s.ids.has(n)) s.give(n);
            const seen = new Set([s.key()]), queue = [s.rig.snapshot()];
            let refused = 0;
            while (queue.length) {
                const sv = queue.shift();
                s.rig.restore(sv);
                const actions = s.t.rooms[s.rig.model.room - 1].actions.length;
                for (const input of [0, 1, 2, 3, ...(actions ? [5, 6, 7, 8, 9] : [])]) {
                    s.rig.restore(sv);
                    s.settle(2);
                    const before = s.held();
                    const took = pressInput(s.rig, s.t, input);
                    expect(s.rig.divergences).toEqual([]);
                    if (!took && input >= USE) { refused += 1; expect(s.held()).toBe(before); }
                    if (seen.has(s.key()) || seen.size >= CAP) continue;
                    seen.add(s.key());
                    s.expectLook(`${name} ${s.key()}`);
                    queue.push(s.rig.snapshot());
                }
            }
            if (name === 'rope_arms' || (name === 'rope_silences' && !event)) expect(refused).toBeGreaterThan(0); // the lane refuses a use
        }, 300_000);
    }
});

describe('the look and the state follow each other', () => {
    const cut = [IN_TURN + E, USE]; // from the start of LANE_ROOM

    it('a load, both ways, and the START menu: the cut rope is floor and the lane dark, the whole one is back', () => {
        const s = strikeRig(FIX.rope_silences);
        s.give(SPEAR);
        s.expectLook('whole');
        const start = s.rig.snapshot(), whole = Uint32Array.from(s.box.fb);
        s.go(...cut);
        s.expectLook('cut');
        expect(s.box.fb).not.toEqual(whole);
        const after = s.rig.snapshot();
        s.rig.restore(start);
        s.expectLook('loaded: whole');
        expect(s.box.fb).toEqual(whole);
        s.rig.restore(after);
        s.expectLook('loaded: cut');
        for (let i = 0; i < 2; i++) { s.rig.pad({ start: true }); s.settle(40); }
        s.expectLook('after the menu');
        expect(s.rig.divergences).toEqual([]);
    });

    it('a new visit: struck and no event carried, it is whole again; with the event it is open, and silences the lane', () => {
        for (const carried of [false, true]) {
            const s = strikeRig(FIX.rope_silences, { exits: 'manual' });
            s.give(SPEAR);
            s.go(...cut);
            if (carried) s.give(ROPE_EVENT);
            s.settle();
            s.rig.host.send(1, s.t.startEntrance); // what Reset and a re-entry do
            s.settle(40);
            expect(s.dbg(s.DBF.broken)).toBe(0);
            const at = () => [s.dbg(s.DBF.x), s.dbg(s.DBF.y)], from = at();
            s.rig.emu.setButtons(['RIGHT']); s.rig.frame(); s.rig.emu.setButtons([]); s.settle(12);
            expect(at()).toEqual(carried ? [from[0] + 1, from[1]] : from); // onto the rope's cell
        }
    });

    it('with no host the ROM gives itself the event of what it struck, and none for a pole another place keeps lit', () => {
        for (const [name, event] of [['pole', POLE_EVENT], ['pole_elsewhere', ELSEWHERE_EVENT]]) {
            const s = strikeRig(FIX[name], { vanilla: true });
            s.go(E); // onto the spear, facing the pole
            s.go(E, USE);
            s.settle();
            expect(s.rig.model.broken[0], name).toBe(1);
            expect(s.rig.model.counts[s.ids.get(event)], name).toBe(name === 'pole' ? 1 : 0);
            expect(s.rig.divergences).toEqual([]);
            s.expectLook(name);
        }
    });

    it('a refused exit (STAY) leaves the cut as it was, in the state and in the picture', () => {
        const s = strikeRig(ropeAndHall());
        s.give(SPEAR);
        s.go(E, E, E, USE, E, E);
        expect([s.rig.model.x, s.rig.model.broken[0]]).toEqual([5, 1]); // through the rope, beside the exit
        s.expectLook('beside the exit');
        const before = s.held(), picture = Uint32Array.from(s.box.fb);
        s.rig.exitsPolicy = 'cycle'; s.rig.exitCycle = 1; // STAY
        s.go(E);
        s.settle();
        expect(s.rig.tally.stays).toBe(1);
        expect(s.held()).toBe(before);
        s.expectLook('after STAY');
        expect(s.box.fb).toEqual(picture);
        expect(s.rig.divergences).toEqual([]);
    });

    it('the event of another place opens the pole or the door when it comes, wherever the player stands', () => {
        for (const name of ['pole_elsewhere', 'door']) {
            const s = strikeRig(FIX[name]);
            s.expectLook('shut');
            const shut = Uint32Array.from(s.box.fb);
            s.give(ELSEWHERE_EVENT);
            s.expectLook('open');
            expect(s.box.fb, name).not.toEqual(shut);
            expect(s.rig.divergences).toEqual([]);
        }
    });
});

describe('a ROM whose struck button has one wrong byte is caught', () => {
    for (const [name, at, bits] of [['its flag: pressed by standing on it', 3, 2], ['the item that holds it down', 4, 1], ['its rock', 5, 1]]) {
        it(name, () => {
            const good = strikeRig(FIX.rope_silences), world = good.world, d = world.built.packed.bytes, room = good.t.rooms[0];
            const u = (o) => d[o] | (d[o + 1] << 8), r = roomRecordAt(d, 1), e = r.table(r.at + 18) + 1; // the first room's button list, its first entry
            expect([u(e), d[e + 3]]).toEqual([room.buttons[0].cell, 2]);
            const rom = Uint8Array.from(world.rom), slot = Buffer.from(rom).indexOf(Buffer.from(d.subarray(0, 64)));
            expect(slot).toBeGreaterThan(0);
            rom[slot + e + at] ^= bits;
            const s = strikeRig(FIX.rope_silences, { maxDivergences: 1 }, { world: { ...world, rom } });
            let caught = false;
            try {
                s.give(SPEAR);
                s.go(IN_TURN + E, USE, E, S, S, W, 0, E);
                caught = s.rig.divergences.length > 0;
                if (!caught) { // whole, its event carried: the lane under the start is silent
                    const v = strikeRig(FIX.rope_silences, { maxDivergences: 1 }, { world: { ...world, rom } });
                    v.give(ROPE_EVENT);
                    v.settle();
                    v.go(S);
                    caught = v.rig.divergences.length > 0;
                }
            } catch { caught = true; }
            expect(caught).toBe(true);
        });
    }
});
