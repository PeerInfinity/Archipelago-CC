/** The one place that writes the placed item into a maze cell (nes-maze-rom S13). */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    drawOtherPlayersItem, isOtherPlayersItemId, OTHER_PLAYERS_ITEM_MARK, otherPlayersItemId, placedItemName, rulesWithPlacedMazeItems,
} from './placedMazeItems.js';
import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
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

describe('the shared picture', () => {
    it('is the Archipelago logo\'s shape: the opaque pixels of the pack\'s own sheet', () => {
        const url = new URL('../../packs/archipelago/art/sheets/ArchipelagoLogo.png', import.meta.url);
        const { width, height, rgba } = decodePng(readFileSync(url), 'ArchipelagoLogo.png');
        const shape = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_x, x) => (rgba[(y * width + x) * 4 + 3] >= 128 ? '#' : '.')).join(''));
        expect(OTHER_PLAYERS_ITEM_MARK).toEqual(shape);
    });

    it.each([16, 24, 33, 48])('drawn %i px wide it has no seam and no overlap: each pixel once, as the shape says', (px) => {
        const hits = new Map();
        drawOtherPlayersItem({ fillRect: (x, y, w, h) => {
            for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) hits.set(`${i},${j}`, (hits.get(`${i},${j}`) ?? 0) + 1);
        } }, 5, 7, px);
        const edge = (i) => Math.round((i * px) / 16);
        const cell = (v) => { let i = 0; while (edge(i + 1) <= v) i += 1; return i; };
        for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
            expect(hits.get(`${x + 5},${y + 7}`) ?? 0).toBe(OTHER_PLAYERS_ITEM_MARK[cell(y)][cell(x)] === '#' ? 1 : 0);
        }
    });
});
