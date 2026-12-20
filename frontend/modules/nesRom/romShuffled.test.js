/**
 * nes-maze-rom S13: a world whose items were shuffled, as a ROM (⚖ the maintainer 2026-12-20, "All as recommended."): the
 * cell shows the item AP placed there, another player's item has one shared look, and with no host the ROM grants the
 * player's own placed item and nothing for another player's. Played on the packed model, the ROM and the maze engine at
 * once (`nesMazeDiff.mjs` compares the three after every input).
 */
import { describe, expect, it } from 'vitest';
import { overlayServerData } from '../client/core/localRulesOverlay.js';
import { TRANSPARENT } from './chr.js';
import { OTHER_PLAYERS_ITEM_MARK, otherPlayersItemId } from '../procgenCore/placedMazeItems.js';
import { buildWorld, createRig, runSphereWalk, runVanillaWalk } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { INPUT_OF } from '../../../scripts/nesrom/jsReference.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { DOOR_X, GEM, GOAL, KEY, PLACES, ROOM, START_X, shuffledRules } from './shuffledWorld.testkit.js';

const rel = loadEngineRelease();
const build = (rules) => buildWorld({ engine: rel.engine, layout: rel.layout, rules });
const world = build(shuffledRules());
const { N, E, S, W } = INPUT_OF;
const OWN = Object.entries(PLACES).filter(([, p]) => p.player === 1);

/** The document a connected room plays from: the same world sent by the server (no items in its cells) + the scouts. */
function connectedForm(rules) {
    const doc = structuredClone(rules);
    const scouts = [];
    for (const l of doc.regions['1'][ROOM].locations) {
        scouts.push({ locationId: l.id, itemId: 1, itemName: l.item.name, player: l.item.player, progression: true });
        delete l.item;
    }
    for (const i of doc.preset_sidecars['1'][ROOM].playable_payload.items) delete i.id;
    return overlayServerData(doc, '1', { slot: 1, names: { 1: 'One', 2: 'Two' }, seedName: 'S', scouts });
}

describe('a shuffled world as a ROM', () => {
    it('with a host: start to goal, 0 divergences, each own item granted once', () => {
        for (const gateMode of [0, 1]) {
            const r = runSphereWalk({ world, gateMode });
            expect(r.divergences).toEqual([]);
            expect(r.goal).toBe(1);
            expect(r.checks).toBe(Object.keys(PLACES).length);
            expect(r.grants).toBe(OWN.length);
        }
    });

    it('with no host: the ROM grants the own placed items, nothing for another player\'s, and reaches the goal', () => {
        const r = runVanillaWalk({ world });
        expect(r.divergences).toEqual([]);
        expect(r.goal).toBe(1);
        expect(r.vanilla_grants).toBe(OWN.length);
        expect(r.model_vanilla_grants).toBe(OWN.length);
        for (const [name, p] of Object.entries(PLACES)) {
            expect(world.built.packed.built.locationCells.get(name).vanillaItem, name)
                .toBe(p.player === 1 ? world.built.packed.ids.items.get(p.item) : 0);
        }
    });

    it('no host: the door opens at this player\'s key, not at the old item or another player\'s key of the same name', () => {
        const rig = createRig(world, { vanilla: true });
        rig.boot();
        const key = world.built.packed.ids.items.get(KEY);
        const walk = (inputs) => inputs.map((i) => rig.press(i) !== null);
        const back = Array(START_X - PLACES.Gem.x).fill(E);
        const tryDoor = () => { const r = rig.press(E) !== null; if (r) rig.press(W); return r; };
        walk([W]); // Other
        expect(rig.js.checked.has('Other')).toBe(true);
        expect(rig.model.counts[key]).toBe(0);
        walk([E]);
        expect(tryDoor()).toBe(false);
        walk([W, W, ...back]); // Gem
        expect(rig.js.checked.has('Gem')).toBe(true);
        expect(rig.model.counts[key]).toBe(0);
        expect(tryDoor()).toBe(false);
        walk([W, W, S, N, ...back]); // Key
        expect(rig.model.counts[key]).toBe(1);
        expect(rig.js.state.player_pos.x).toBe(DOOR_X - 1);
        expect(tryDoor()).toBe(true);
        expect(rig.divergences).toEqual([]);
    });

    it('the looks: an own item\'s cell looks as it does in the pause menu; every other player\'s item has one look', () => {
        const places = { ...PLACES, Gem: { ...PLACES.Gem, item: 'Hookshot', player: 3 } };
        const { packed } = build(shuffledRules({ places })).built;
        const look = (name) => packed.art.locationLook[packed.ids.locations.get(name)];
        const menu = (item) => packed.art.itemLook[packed.ids.items.get(item)];
        expect(look('Key')).toBe(menu(KEY));
        expect(look('Goal')).toBe(menu(GOAL));
        expect(look('Other')).toBe(look('Gem'));
        expect([menu(KEY), menu(GEM), menu(GOAL)]).not.toContain(look('Other'));
        // the picture the maze views draw, in one colour, see-through around it
        const { pixels } = packed.art.looks[look('Other') - 1];
        const ink = pixels.find((c) => c !== TRANSPARENT);
        expect([...pixels]).toEqual([...OTHER_PLAYERS_ITEM_MARK.join('')].map((c) => (c === '#' ? ink : TRANSPARENT)));
        expect(packed.input.rooms.get(ROOM).items.get(`${PLACES.Other.x},${PLACES.Other.y}`)).toBe(otherPlayersItemId(KEY));
    });

    it('many other players\' items, each with its own name, still fit the NES colours', () => {
        const rules = shuffledRules();
        const names = Array.from({ length: 40 }, (_, i) => `Item ${i}`);
        const room = rules.preset_sidecars['1'][ROOM].playable_payload;
        // one room per name, reached by nothing: only their looks matter
        names.forEach((name, i) => {
            const region = `side ${i}`;
            rules.regions['1'][region] = { name: region, exits: [], locations: [{ name, id: 100 + i, access_rule: { rule: 'True_' }, item: { name, player: 2 } }] };
            rules.preset_sidecars['1'][region] = { substrate: 'maze', playable_payload: { ...structuredClone(room), obstacles: [], items: [{ ...room.items[1], locationName: name }] } };
        });
        expect(() => build(rules)).not.toThrow();
    });

    it('a file and the connected form of the same world make the same ROM, byte for byte', () => {
        for (const places of [PLACES, { ...PLACES, Gem: { ...PLACES.Gem, item: 'Hookshot', player: 3 } }]) {
            const rules = shuffledRules({ places });
            const connected = connectedForm(rules);
            expect(Buffer.compare(Buffer.from(build(rules).rom), Buffer.from(build(connected).rom))).toBe(0);
        }
        // the client lists another game's item in this slot's table; the ROM has no id for it
        const connected = connectedForm(shuffledRules({ places: { ...PLACES, Gem: { ...PLACES.Gem, item: 'Hookshot', player: 3 } } }));
        expect(Object.keys(connected.items['1'])).toContain('Hookshot');
        expect(build(connected).built.packed.ids.items.has('Hookshot')).toBe(false);
    });

    it('an own item that lies only in another player\'s world keeps its id, in a file and connected; so does a starting item', () => {
        // the gem lies elsewhere; here another player's gem of the same name is in its place
        const places = { ...PLACES, Gem: { ...PLACES.Gem, player: 3 } };
        const idOf = (rules, name) => build(rules).built.packed.ids.items.get(name);
        expect(idOf(shuffledRules({ places }), GEM)).toBeGreaterThan(0);
        expect(idOf(connectedForm(shuffledRules({ places })), GEM)).toBe(idOf(shuffledRules({ places }), GEM));
        // not in the pool: dropped, unless the player starts with it or the document has no counts to tell
        const bare = (change) => { const r = shuffledRules({ places }); delete r.itempool_counts['1'][GEM]; change(r); return idOf(r, GEM); };
        expect(bare(() => {})).toBe(undefined);
        expect(bare((r) => { r.starting_items = { 1: [GEM] }; })).toBeGreaterThan(0);
        expect(bare((r) => { delete r.itempool_counts; })).toBeGreaterThan(0);
    });
});
