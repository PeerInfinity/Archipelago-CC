/** The one place that writes the placed item into a maze cell (nes-maze-rom S13). */
import { describe, expect, it } from 'vitest';
import { isOtherPlayersItemId, otherPlayersItemId, placedItemName, rulesWithPlacedMazeItems } from './placedMazeItems.js';
import { GEM, KEY, PLACES, ROOM, shuffledRules } from '../nesRom/shuffledWorld.testkit.js';

const payloadOf = (rules, p = '1') => rules.preset_sidecars[p][ROOM].playable_payload;
const cellAt = (rules, location) => payloadOf(rules).items.find((i) => i.locationName === location);

describe('rulesWithPlacedMazeItems', () => {
    it('each cell holds the placed item; the document handed in is not changed', () => {
        const rules = shuffledRules();
        const before = JSON.stringify(rules);
        const out = rulesWithPlacedMazeItems(rules, '1');
        expect(JSON.stringify(rules)).toBe(before);
        for (const [name, p] of Object.entries(PLACES)) {
            expect(cellAt(out, name).id, name).toBe(p.player === 1 ? p.item : otherPlayersItemId(p.item));
            expect(cellAt(rules, name).id, name).toBe(p.old);
        }
        // everything but the cells and the other player's row is the document's own
        const { items: _i, itemLib: _l, ...rest } = payloadOf(out);
        const { items: _i0, itemLib: _l0, ...rest0 } = payloadOf(rules);
        expect(rest).toEqual(rest0);
        expect(out.regions).toBe(rules.regions);
    });

    it('placing twice is placing once, and a document with nothing to change is returned itself', () => {
        const out = rulesWithPlacedMazeItems(shuffledRules(), '1');
        expect(rulesWithPlacedMazeItems(out, '1')).toBe(out);
        const same = shuffledRules({ places: { Gem: { ...PLACES.Gem, old: GEM } } });
        expect(rulesWithPlacedMazeItems(same, '1')).toBe(same);
    });

    it('a world without maze cells is returned itself', () => {
        const classic = { ...shuffledRules() };
        delete classic.preset_sidecars;
        const otherKind = shuffledRules();
        otherKind.preset_sidecars['1'][ROOM].substrate = 'text_adventure';
        for (const doc of [classic, otherKind, {}, { preset_sidecars: {} }, { preset_sidecars: { 1: { R: { shared_world: 'L' } } } }]) {
            expect(rulesWithPlacedMazeItems(doc, '1')).toBe(doc);
        }
        expect(rulesWithPlacedMazeItems(null, '1')).toBe(null);
    });

    it('whose item it is comes from the placement\'s player, never from the name', () => {
        const other = cellAt(rulesWithPlacedMazeItems(shuffledRules(), '1'), 'Other').id;
        expect(PLACES.Other.item).toBe(KEY);
        expect(other).not.toBe(KEY);
        expect(isOtherPlayersItemId(other)).toBe(true);
        expect(placedItemName(other)).toBe(KEY);
        expect(placedItemName(KEY)).toBe(KEY);
        const noPlayer = shuffledRules();
        for (const l of noPlayer.regions['1'][ROOM].locations) delete l.item.player;
        expect(cellAt(rulesWithPlacedMazeItems(noPlayer, '1'), 'Other').id).toBe(KEY);
    });

    it('all other players\' items have one look, and each row keeps the real name', () => {
        const rules = shuffledRules({ places: { ...PLACES, Gem: { ...PLACES.Gem, item: 'Hookshot', player: 3 } } });
        const rows = Object.values(payloadOf(rulesWithPlacedMazeItems(rules, '1')).itemLib);
        expect(rows.map((r) => r.name).sort()).toEqual(['Hookshot', KEY].sort());
        expect(new Set(rows.map(({ color, symbol }) => JSON.stringify([color, symbol]))).size).toBe(1);
    });

    it('a location with no placement leaves its cell alone', () => {
        const rules = shuffledRules();
        for (const l of rules.regions['1'][ROOM].locations) delete l.item;
        expect(rulesWithPlacedMazeItems(rules, '1')).toBe(rules);
    });
});
