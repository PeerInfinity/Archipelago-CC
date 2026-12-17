/**
 * nes-maze-rom S11 on the ROM (engine 0.11.0, data format 7): what a step opened, and what stays open. After every
 * press and grant the ROM must equal the packed model (its `loc_checked` holds the reported openings), and the model
 * must equal the maze: positions, latches, and the events `obstacleEventsOpened` names (nesMazeDiff 'step:checked').
 * openedObstacles.test.js holds the model against the maze exhaustively; this file holds the ROM against the model.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig, mulberry32 } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { CHEST_EVENT, has, KEY, LOCK_EVENT, rememberRules } from './openedWorld.testkit.js';

const rel = loadEngineRelease();
const world = (o) => buildWorld({ engine: rel.engine, layout: rel.layout, rules: rememberRules(o) });
const REMEMBER = world();
const CROSS_OPENS = world({ chestAt: { x: 7, y: 4 } }); // the crossing step B → C also steps onto the chest, and the exit
const N = 0, E = 1, S = 2, W = 3;

function hosted(w, o = {}) {
    const rig = createRig(w, { gateMode: 0, exits: 'vanilla-arrive', ...o });
    rig.boot();
    const ids = w.built.packed.ids;
    return {
        rig,
        go(...dirs) { for (const d of dirs) { rig.press(d); for (let i = 0; i < 4; i++) rig.frame(); } expect(rig.divergences).toEqual([]); },
        grant: (name) => { rig.grant(ids.items.get(name)); expect(rig.divergences).toEqual([]); },
        checked: (name) => rig.js.checked.has(name),
        at: () => [rig.model.x, rig.model.y],
    };
}

describe('S11 on the ROM: openings are reported as the maze reports them', () => {
    it('seeded walks, both gate modes and vanilla, crossings answered ARRIVE / STAY: 0 divergences', () => {
        for (const w of [REMEMBER, CROSS_OPENS]) {
            const n = { opened: 0, stays: 0 };
            for (const [seed, gateMode, vanilla] of [[1, 0, false], [2, 1, false], [3, 0, false], [4, 1, false], [5, 0, true], [6, 0, true]]) {
                const r = mulberry32(seed);
                const rig = createRig(w, { vanilla, gateMode, exits: 'cycle' });
                rig.boot();
                const { items, locations } = w.built.packed.manifest;
                const ids = items.filter((i) => !i.retired).map((i) => i.id);
                const at = new Map(ids.map((id) => [Math.floor(r() * 200), id]));
                for (let i = 0; i < 200 && rig.divergences.length === 0; i++) {
                    if (!vanilla && at.has(i)) rig.grant(at.get(i));
                    rig.press(Math.floor(r() * 4));
                }
                expect(rig.divergences).toEqual([]);
                n.opened += locations.filter((l) => l.opens === 'event' && rig.js.checked.has(l.name)).length;
                n.stays += rig.tally.stays;
            }
            expect(n.opened).toBeGreaterThan(0);
            expect(n.stays).toBeGreaterThan(0);
        }
    }, 120_000);

    it('a key-side lock opens on the key side, and on a later visit only its event opens the far side', () => {
        const s = hosted(REMEMBER);
        s.grant(KEY);
        s.go(E, E, E, E); // over the latch to the lock's stand cell
        expect(s.checked(LOCK_EVENT)).toBe(true);
        s.go(E, E, S, S, S); // through the lock into B, then onto C's exit: Out
        s.go(E, W); // off Out's exit and onto it again: a new visit, and the lock's event item has not come back
        s.go(N, N, N, W);
        expect(s.at()).toEqual([7, 1]); // shut from this side
        s.grant(LOCK_EVENT);
        s.go(W);
        expect(s.at()).toEqual([6, 1]);
    });

    it('a step refused by a shut obstacle reports nothing; with its key the same step opens it', () => {
        const s = hosted(world({ chestAt: { x: 2, y: 1 }, mutate: (p) => { p.obstacleLib.chest.clear_rule = has(KEY); } }));
        s.go(E);
        expect([s.at(), s.checked(CHEST_EVENT)]).toEqual([[1, 1], false]);
        s.grant(KEY);
        s.go(E);
        expect([s.at(), s.checked(CHEST_EVENT)]).toEqual([[2, 1], true]);
    });

    it('one step that crosses, opens and exits loses none of the three; a refused one reports nothing', () => {
        for (const refused of [false, true]) {
            const s = hosted(CROSS_OPENS);
            s.grant(KEY);
            s.go(E, E, E, E, E, E, S, S);
            if (refused) { s.rig.exitsPolicy = 'cycle'; s.rig.crossCycle = 1; } // the next crossing is answered STAY
            const room = s.rig.model.room, exitsBefore = s.rig.tally.exits;
            s.go(S);
            if (refused) {
                expect(s.checked(CHEST_EVENT)).toBe(false);
                expect(s.rig.model.room).toBe(room);
            } else {
                expect(s.checked(CHEST_EVENT)).toBe(true);
                expect(s.rig.tally.exits).toBe(exitsBefore + 1);
                expect(s.rig.model.room).not.toBe(room);
            }
        }
    });
});
