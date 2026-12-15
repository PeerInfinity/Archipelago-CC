/**
 * nes-maze-rom S3c: nesRom/chr.js — the looks (⚖ Q6: art key, else colour + letter), the NES quantiser,
 * the palette allocator (acceptance 4: a world that needs too many colours is refused with the numbers),
 * the CHR writer. ⛔ No literal value computed from a preset's bytes is pinned (no palette index list,
 * tile count or look count of AP_3): properties only; the measured numbers are in the as-built.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCREEN_CELLS } from './features.js';
import { describe, expect, it } from 'vitest';
import { NES } from 'jsnes';
import {
    FIXED_LOOKS, FONT_CELL, LOOK_PX, MAX_SUB_PALETTES, NES_CANDIDATES, NES_MASTER_RGB, NesArtError, SUB_PALETTE_COLOURS,
    ROOM_MAX_HEIGHT, MENU_SLOTS, TRANSPARENT, allocatePalettes, buildArt, checkRoomHeight, checkMenuCapacity, checkSpriteBudget, cie76, flatColourMap, glyphInk, lookRecipes,
    parseCssColour, quantise, renderLook, rgbOfNes, tileBytes, writeChr, LIVE_MARKER, liveMarkerPixels,
} from './chr.js';
import { COLORS } from '../mazeRoom/mazeRoomRender.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { readMazeRules } from './worldInput.js';
import { buildManifest } from './manifest.js';
import { packWorld } from './packWorld.js';
import { FONT_METRICS, GLYPHS } from '../../../scripts/procgen/make-seedling-font.mjs';
import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
import { loadNesFont, nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];
const font = loadNesFont();
const artOf = (rules) => {
    const input = readMazeRules(rules, '1');
    const built = buildManifest(input);
    return { input, built, art: buildArt(input, built, nesArtSourcesSync(rules)) };
};

describe('the NES palette and the quantiser', () => {
    it('NES_MASTER_RGB is the table jsnes renders with (its NTSC table, 0xBBGGRR there)', () => {
        const nes = new NES({ onFrame() {} });
        const bgr = Array.from(nes.ppu.palTable.curTable);
        expect(bgr).toHaveLength(64);
        expect(NES_MASTER_RGB.map((v) => ((v & 0xFF) << 16) | (v & 0xFF00) | (v >> 16))).toEqual(bgr);
    });

    it(`the candidates are the ${NES_MASTER_RGB.length} NES colours less the duplicates: one black (0x0F), no 0x0D, no 0x20, no 0x2D / 0x3D (S7: neslib's upload changes them); each quantises to itself`, () => {
        const dupBlacks = [0x0D, 0x0E, 0x1D, 0x1E, 0x1F, 0x2E, 0x2F, 0x3E, 0x3F];
        expect(NES_CANDIDATES.length + dupBlacks.length + 3).toBe(NES_MASTER_RGB.length); // + 0x20 (= 0x30), 0x2D, 0x3D
        expect(NES_CANDIDATES).toContain(0x0F);
        for (const i of [0x0D, 0x0E, 0x1D, 0x1E, 0x1F, 0x2E, 0x2F, 0x3E, 0x3F, 0x20, 0x2D, 0x3D]) expect(NES_CANDIDATES).not.toContain(i);
        const rgbs = NES_CANDIDATES.map((i) => NES_MASTER_RGB[i]);
        expect(new Set(rgbs).size).toBe(NES_CANDIDATES.length);
        for (const i of NES_CANDIDATES) expect(quantise(rgbOfNes(i))).toBe(i);
        expect(quantise([0, 0, 0])).toBe(0x0F);
    });

    it('quantise is the CIE76-nearest candidate (checked by brute force on a colour grid)', () => {
        for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
            const q = quantise([r, g, b]);
            const d = cie76([r, g, b], rgbOfNes(q));
            for (const i of NES_CANDIDATES) expect(cie76([r, g, b], rgbOfNes(i))).toBeGreaterThanOrEqual(d);
        }
    });

    it('parseCssColour reads #rgb, #rrggbb and hsl(); refuses anything else by name', () => {
        expect(parseCssColour('#3aa85a')).toEqual([0x3a, 0xa8, 0x5a]);
        expect(parseCssColour('#fff')).toEqual([255, 255, 255]);
        expect(parseCssColour('hsl(0, 100%, 50%)')).toEqual([255, 0, 0]);
        expect(parseCssColour('hsl(120, 100%, 25%)')).toEqual([0, 128, 0]);
        expect(() => parseCssColour('red', 'gate door_x')).toThrow(/gate door_x "red" is not a colour/);
    });

    it('flatColourMap: distinct row colours stay distinct, equal ones stay one; an uncontested colour gets its nearest', () => {
        const rows = [COLORS.floor, COLORS.wall, COLORS.exit, COLORS.player,
            ...Object.values(DEFAULT_OBSTACLES).map((o) => o.color), ...Object.values(DEFAULT_ITEMS).map((i) => i.color)];
        const m = flatColourMap([...rows, COLORS.exit.toUpperCase()]);
        const distinctIn = new Set(rows.map((c) => parseCssColour(c).join(',')));
        expect(m.size).toBe(distinctIn.size);
        expect(new Set(m.values()).size).toBe(m.size);
        // the floor and the wall stay apart (plain nearest puts both on black)
        expect(quantise(parseCssColour(COLORS.floor))).toBe(quantise(parseCssColour(COLORS.wall)));
        expect(m.get(COLORS.floor)).not.toBe(m.get(COLORS.wall));
        // a colour nobody contests gets its plain nearest
        expect(flatColourMap(['#3aa85a']).get('#3aa85a')).toBe(quantise([0x3a, 0xa8, 0x5a]));
        const many = Array.from({ length: 55 }, (_, i) => `#${(i * 4).toString(16).padStart(2, '0')}2040`);
        expect(() => flatColourMap(many)).toThrow(/55 distinct flat colours; the NES has 52/);
    });
});

describe('the font (SeedlingFont.png, ⚖ Q6)', () => {
    it('the sheet\'s cell grid is the producer\'s, and each glyph read from the PNG is its GLYPHS entry', () => {
        expect([FONT_CELL.w, FONT_CELL.h, FONT_CELL.cols, FONT_CELL.first, FONT_CELL.last])
            .toEqual([FONT_METRICS.cellW, FONT_METRICS.cellH, FONT_METRICS.cols, FONT_METRICS.first, FONT_METRICS.last]);
        for (const ch of ['k', 's', 'B', 'W', '?', '7']) {
            const ink = glyphInk(font, ch);
            const g = GLYPHS[ch];
            for (let y = 0; y < FONT_CELL.h; y++) {
                for (let x = 0; x < FONT_CELL.w; x++) {
                    const want = y >= g.top && y < g.top + g.rows.length && x < g.rows[y - g.top].length && g.rows[y - g.top][x] === '#';
                    expect(ink[y][x], `${ch} (${x},${y})`).toBe(want);
                }
            }
        }
        expect(() => glyphInk(font, 'é', 'item é')).toThrow(/item é "é" is not in SeedlingFont.png/);
    });

    it('a colour look is a square of its colour with the letter cut out (colour 0) where the font has ink', () => {
        const flat = flatColourMap(['#d04040']);
        const px = renderLook({ layer: 'sprite', source: 'colour', colour: '#d04040', letter: 'k', what: 'item key_red' }, font, flat);
        const ink = glyphInk(font, 'k');
        let holes = 0;
        for (let y = 0; y < LOOK_PX; y++) {
            for (let x = 0; x < LOOK_PX; x++) {
                const gx = Math.floor((x - 5) / 2), gy = Math.floor(y / 2);
                const inked = gx >= 0 && gx < FONT_CELL.w && ink[gy]?.[gx];
                expect(px[y * LOOK_PX + x]).toBe(inked ? TRANSPARENT : flat.get('#d04040'));
                if (inked) holes += 1;
            }
        }
        expect(holes).toBeGreaterThan(0);
        const none = renderLook({ layer: 'bg', source: 'colour', colour: '#d04040', letter: null, what: 'door' }, font, flat);
        expect(new Set(none)).toEqual(new Set([flat.get('#d04040')]));
    });
});

describe('the looks (⚖ Q6: art key, else colour + letter)', () => {
    it('every committed procgen maze world: no art frame (their stacks carry no art), so every look is colour + letter', () => {
        for (const p of WORLDS) {
            const { art } = artOf(load(p));
            expect(art.looks.every((l) => l.source === 'colour'), p).toBe(true);
            for (const f of FIXED_LOOKS) expect(art.fixed[f.name], `${p} ${f.name}`).toBeGreaterThan(0);
        }
    });

    it('AP_3: each door look is its content-set row (colour, no letter); each key look its row colour + the first letter of its symbol', () => {
        const { input, built, art } = artOf(load('procgen_maze/AP_3'));
        const byId = new Map(art.looks.map((l) => [l.id, l]));
        let doors = 0;
        for (const [room, list] of built.gatesByRoom) {
            for (const g of list) {
                const look = byId.get(art.gateLook.get(`${room}|${g.x},${g.y}|${g.obstacleId}`));
                const row = input.rooms.get(room).obstacleLib[g.obstacleId];
                expect([look.layer, look.colour, look.letter]).toEqual(['bg', row.color, null]);
                doors += 1;
            }
        }
        expect(doors).toBeGreaterThan(0);
        for (const it of built.manifest.items) {
            const look = byId.get(art.itemLook[it.id]);
            const row = DEFAULT_ITEMS[it.name];
            expect([look.layer, look.colour, look.letter]).toEqual(['sprite', row.color, row.symbol[0]]);
        }
        for (const cell of built.locationCells.values()) expect(art.locationLook[cell.id]).toBe(art.itemLook[built.ids.items.get(cell.item)]);
        // distinct door colours stay distinct after quantising
        const doorColours = new Set([...art.gateLook.values()].map((id) => byId.get(id).pixels[0]));
        const doorRows = new Set([...art.gateLook.values()].map((id) => byId.get(id).colour));
        expect(doorColours.size).toBe(doorRows.size);
    });

    it('a plain logic gate on an exit (COLORS.exitBlocked) or a location cell (COLORS.locationBlocked) has a flat blocked look, no letter; elsewhere none (S4b)', () => {
        const flatHex = (c) => `#${parseCssColour(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        const seen = { onExit: 0, onLocation: 0, elsewhere: 0, worldsWithOne: 0 };
        for (const p of [...WORLDS, 'concept_maze/AP_1']) {
            const { input, built, art } = artOf(load(p));
            const byId = new Map(art.looks.map((l) => [l.id, l]));
            const exits = new Set(built.exitTable.exits.map((e) => `${e.region}|${e.x},${e.y}`));
            const locations = new Set([...built.locationCells.values()].map((c) => `${c.room}|${c.x},${c.y}`));
            const flat = flatColourMap(art.looks.filter((l) => l.source === 'colour' && !l.hashed).map((l) => l.colour));
            let here = 0;
            for (const [room, list] of built.gatesByRoom) {
                for (const g of list) {
                    const row = input.rooms.get(room).obstacleLib?.[g.obstacleId];
                    if (row?.clear_set_type !== 'rule' || row.concept) continue;
                    const id = art.gateLook.get(`${room}|${g.x},${g.y}|${g.obstacleId}`);
                    const where = `${p} ${room} (${g.x},${g.y}) ${g.obstacleId}`;
                    const at = `${room}|${g.x},${g.y}`;
                    const colour = exits.has(at) ? COLORS.exitBlocked : locations.has(at) ? COLORS.locationBlocked : null;
                    if (!colour) { expect(id, where).toBe(0); seen.elsewhere += 1; continue; }
                    const look = byId.get(id);
                    expect([look?.layer, look?.source, look?.colour, look?.letter], where).toEqual(['bg', 'colour', colour, null]);
                    expect([art.fixed.exit, art.fixed.floor], `${where}: not the exit's or the floor's own look`).not.toContain(id);
                    // a flat fill of the quantised colour: every pixel, no cut-out
                    expect(new Set(look.pixels), where).toEqual(new Set([flat.get(flatHex(colour))]));
                    seen[exits.has(at) ? 'onExit' : 'onLocation'] += 1; here += 1;
                }
            }
            if (here) seen.worldsWithOne += 1;
        }
        // both cases are exercised (topdown carries both, concept_maze exits); the counts are in the as-built
        expect(seen.onExit).toBeGreaterThan(0);
        expect(seen.onLocation).toBeGreaterThan(0);
        expect(seen.worldsWithOne).toBeGreaterThan(1);
    });

    it('an art frame is used for a look whose art key it is: 16×16, nearest-scaled, quantised; alpha < 128 is see-through', () => {
        const rules = load('procgen_maze/AP_1');
        const input = readMazeRules(rules, '1');
        const built = buildManifest(input);
        const png = decodePng(readFileSync(fileURLToPath(new URL('../../packs/archipelago/art/sheets/ArchipelagoLogo64.png', import.meta.url))), 'logo');
        const frame = { width: png.width, height: png.height, rgba: new Uint8Array(png.rgba) };
        const frames = { thing: new Map([['floor', { key: 'test:floor', frame }]]), gate: new Map(), item: new Map() };
        const r = lookRecipes(input, built, frames);
        const floor = r.looks.find((l) => l.id === r.fixed.floor);
        expect([floor.source, floor.artKey]).toEqual(['art', 'test:floor']);
        const px = renderLook(floor, font, new Map());
        let opaque = 0, clear = 0;
        for (let y = 0; y < LOOK_PX; y++) {
            for (let x = 0; x < LOOK_PX; x++) {
                const sx = Math.floor(((x + 0.5) * frame.width) / LOOK_PX), sy = Math.floor(((y + 0.5) * frame.height) / LOOK_PX);
                const o = (sy * frame.width + sx) * 4;
                const want = frame.rgba[o + 3] < 128 ? TRANSPARENT : quantise([frame.rgba[o], frame.rgba[o + 1], frame.rgba[o + 2]]);
                expect(px[y * LOOK_PX + x]).toBe(want);
                if (want === TRANSPARENT) clear += 1; else opaque += 1;
            }
        }
        expect(opaque).toBeGreaterThan(0);
        expect(clear).toBeGreaterThan(0);
    });
});

describe('the palette allocator (acceptance 4)', () => {
    it('a synthetic world needing more sprite colours than 4 × 3 is REFUSED with the numbers', () => {
        // procgen_topdown/AP_1 with every item given its own library row in a distinct colour
        const rules = load('procgen_topdown/AP_1');
        const items = Object.keys(rules.items['1']);
        const lib = Object.fromEntries(items.map((name, i) => [name, { name, id: name, color: `hsl(${Math.round((i * 360) / items.length)}, 90%, 50%)`, symbol: name }]));
        for (const sc of Object.values(rules.preset_sidecars['1'])) sc.playable_payload.itemLib = lib;
        let err = null;
        try { packWorld(rules, { art: nesArtSourcesSync(rules) }); } catch (e) { err = e; }
        expect(err).toBeInstanceOf(NesArtError);
        const d = err.details;
        expect(d.layer).toBe('sprite');
        expect(d.slots).toBe(MAX_SUB_PALETTES * SUB_PALETTE_COLOURS);
        expect(d.colours).toBeGreaterThan(d.slots);
        expect(d.misfits.length).toBeGreaterThan(0);
        expect(err.message).toContain(`${d.looks} looks need ${d.colours} distinct colours`);
        expect(err.message).toContain(`${MAX_SUB_PALETTES} sub-palettes × ${SUB_PALETTE_COLOURS} = ${d.slots} slots`);
        expect(err.message).toContain(`Did not fit (${d.misfits.length})`);
        for (const m of d.misfits) expect(err.message).toContain(`#${m.look} ${m.what}`);
    });

    it('a background look with 4 colours fits no sub-palette and is refused by name', () => {
        const px = new Int16Array(256).map((_, i) => [0x0F, 0x16, 0x2A, 0x12, 0x27][i % 5]);
        const looks = [{ id: 1, what: 'wall', layer: 'bg', pixels: new Int16Array(256).fill(0x0F) },
            { id: 2, what: 'gate busy', layer: 'bg', pixels: px }];
        expect(() => allocatePalettes(looks, 1)).toThrow(/background looks do not fit .*#2 gate busy \{0x12, 0x16, 0x27, 0x2a\}/);
    });

    it('every committed world fits: each look\'s colours lie in its sub-palette; the backdrop is the wall\'s colour', () => {
        for (const p of WORLDS) {
            const { art } = artOf(load(p));
            const pal = art.palettes;
            expect(pal.bg.length).toBeLessThanOrEqual(MAX_SUB_PALETTES);
            expect(pal.sprite.length).toBeLessThanOrEqual(MAX_SUB_PALETTES);
            expect(art.looks.find((l) => l.id === art.fixed.wall).pixels[0]).toBe(pal.backdrop);
            for (const l of art.looks) {
                const sub = (l.layer === 'bg' ? pal.bg : pal.sprite)[pal.subOf.get(l.id)] ?? [];
                for (const c of new Set(l.pixels)) {
                    if (c === TRANSPARENT || (l.layer === 'bg' && c === pal.backdrop)) continue;
                    expect(sub, `${p} ${l.what}`).toContain(c);
                }
            }
            for (let k = 0; k < 8; k++) expect(pal.bytes[k * 4]).toBe(pal.backdrop);
        }
    });
});

describe('the CHR writer and the sprite budget', () => {
    it('tileBytes: plane 0 then plane 1, bit 7 = the leftmost pixel', () => {
        const b = new Uint8Array(64);
        b[0] = 1; b[7] = 2; b[56] = 3;
        expect(Array.from(tileBytes(b))).toEqual([0x80, 0, 0, 0, 0, 0, 0, 0x80, 0x01, 0, 0, 0, 0, 0, 0, 0x80]);
    });

    it('tile 0 is blank; equal 8×8 blocks share a tile; a metatile names 4 tiles and its sub-palette; decoding the CHR gives the look back', () => {
        const { art } = artOf(load('procgen_maze/AP_3'));
        expect(Array.from(art.chr.subarray(0, 16))).toEqual(new Array(16).fill(0));
        const keys = new Set();
        for (let t = 0; t < art.tileCount; t++) keys.add(art.chr.subarray(t * 16, t * 16 + 16).join(','));
        expect(keys.size).toBe(art.tileCount);
        const pal = art.palettes;
        art.looks.forEach((l, i) => {
            const m = art.metatiles.subarray(i * 5, i * 5 + 5);
            const palette = (l.layer === 'bg' ? pal.bg : pal.sprite)[m[4]] ?? [];
            for (let y = 0; y < LOOK_PX; y++) {
                for (let x = 0; x < LOOK_PX; x++) {
                    const t = m[(y >> 3) * 2 + (x >> 3)];
                    const lo = (art.chr[t * 16 + (y & 7)] >> (7 - (x & 7))) & 1;
                    const hi = (art.chr[t * 16 + 8 + (y & 7)] >> (7 - (x & 7))) & 1;
                    const v = lo | (hi << 1);
                    const want = l.pixels[y * LOOK_PX + x];
                    if (v === 0) expect(want === TRANSPARENT || (l.layer === 'bg' && want === pal.backdrop), l.what).toBe(true);
                    else expect(palette[v - 1], l.what).toBe(want);
                }
            }
        });
        expect(() => writeChr([{ id: 1, what: 'x', layer: 'bg', pixels: new Int16Array(256).fill(0x16) }],
            { backdrop: 0x0F, bg: [[0x2A]], sprite: [], subOf: new Map([[1, 0]]) })).toThrow(/#1 x: colour 0x16 is not in its sub-palette 0/);
    });

    it('checkSpriteBudget refuses 4 locations on one row, or 16 in a room, with the numbers', () => {
        expect(() => checkSpriteBudget(new Map([['r', [0, 1, 2].map((x) => ({ x, y: 2 }))]]))).not.toThrow();
        expect(() => checkSpriteBudget(new Map([['r', [0, 1, 2, 3].map((x) => ({ x, y: 2 }))]])))
            .toThrow(/r row 2: 4 location sprites on one line \(at most 3 beside the player: 8 per scanline, 2 per look\)/);
        const sixteen = Array.from({ length: 16 }, (_, i) => ({ x: i % 3, y: Math.floor(i / 3) }));
        expect(() => checkSpriteBudget(new Map([['r', sixteen]]))).toThrow(/r: 16 location sprites \(at most 15 beside the player/);
    });

    it('checkRoomHeight refuses, by name, a room taller than the screen (14 cells: ⚖ the maintainer 2026-12-14 181d7db6 Q3)', () => {
        expect(ROOM_MAX_HEIGHT).toBe(SCREEN_CELLS.height);
        expect(ROOM_MAX_HEIGHT).toBe(14);
        expect(() => checkRoomHeight(new Map([['ok', { height: ROOM_MAX_HEIGHT }]]))).not.toThrow();
        expect(() => checkRoomHeight(new Map([['ok', { height: 1 }], ['tall', { height: ROOM_MAX_HEIGHT + 1 }]])))
            .toThrow(new RegExp(`a room is too tall for the NES screen \\(at most ${ROOM_MAX_HEIGHT} cells tall\\): tall: ${ROOM_MAX_HEIGHT + 1} cells tall`));
    });

    it('checkMenuCapacity refuses, by name, a world with more item looks than the pause menu has slots (S6)', () => {
        const fits = new Uint8Array(MENU_SLOTS + 1).fill(1); fits[0] = 0;
        expect(() => checkMenuCapacity(fits)).not.toThrow();
        const over = new Uint8Array(MENU_SLOTS + 3).fill(1); over[0] = 0; over[1] = 0; // id 1 has no look: not counted
        const names = new Map(Array.from({ length: MENU_SLOTS + 2 }, (_, i) => [i + 1, `it${i + 1}`]));
        expect(() => checkMenuCapacity(over, names))
            .toThrow(new RegExp(`${MENU_SLOTS + 1} items have a look, the menu has ${MENU_SLOTS} slots\\. Would not show \\(1\\): it${MENU_SLOTS + 2}$`));
    });
});

describe('S8: the block and button looks are the maze painter\'s shapes (⚖ the maintainer 2026-12-14 31a25dc5 Q-S8-2)', () => {
    it('LIVE_MARKER equals what drawLiveMarkers draws (its recorded ops at 16 px), and the pixels follow it', async () => {
        const { recordingContext } = await import('../mazeRoom/drawOpRecorder.js');
        const { drawLiveMarkers, plainView } = await import('../mazeRoom/mazeRoomRender.js');
        const { deserializeMazeWorld } = await import('../mazeRoom/mazeRoomEngine.js');
        const { blockPayload, GADGET } = await import('./blockWorld.testkit.js');
        const w = deserializeMazeWorld(blockPayload(GADGET));
        const ctx = recordingContext();
        const px = LOOK_PX;
        drawLiveMarkers(ctx, w, plainView({ tilePx: px, playerPos: null, inventory: new Set(), blocks: null }), null);
        const log = ctx.__log;
        const nums = (op) => op.slice(op.indexOf('(') + 1, -1).split(',').map(Number);
        // every block square: inset × px from its cell's corner, side × px; filled and stroked; every ring: radius × px
        const rects = log.filter((op) => op.startsWith('fillRect('));
        expect(rects.length).toBe([...w.blocks.keys()].length);
        for (const op of rects) {
            const [x, y, sw, sh] = nums(op);
            expect(x % px).toBeCloseTo(px * LIVE_MARKER.blockInset, 9);
            expect(y % px).toBeCloseTo(px * LIVE_MARKER.blockInset, 9);
            expect(sw).toBeCloseTo(px * LIVE_MARKER.blockSide, 9);
            expect(sh).toBeCloseTo(px * LIVE_MARKER.blockSide, 9);
            expect(log).toContain(op.replace('fillRect(', 'strokeRect('));
        }
        const arcs = log.filter((op) => op.startsWith('arc('));
        expect(arcs.length).toBe(w.buttons.size);
        for (const op of arcs) expect(nums(op)[2]).toBeCloseTo(px * LIVE_MARKER.buttonRadius, 9);
        expect(log).toContain(`lineWidth=${LIVE_MARKER.lineWidth}`);
        expect(log).toContain(`fillStyle="${COLORS.block}"`);
        expect(log).toContain(`fillStyle="${COLORS.blockStruck}"`);
        expect(log).toContain(`strokeStyle="${COLORS.blockEdge}"`);
        expect(log).toContain(`strokeStyle="${COLORS.button}"`);
        // the pixels: a block is its fill inside, its edge around; a ring has no fill, a down button does
        const block = liveMarkerPixels('block'), up = liveMarkerPixels('button'), down = liveMarkerPixels('buttonDown');
        expect(block.fill.length).toBeGreaterThan(0);
        expect(block.edge.length).toBeGreaterThan(0);
        expect(up.fill).toEqual([]);
        expect(up.edge.length).toBeGreaterThan(0);
        expect(down.edge).toEqual(up.edge);
        expect(down.fill.length).toBeGreaterThan(0);
        const inside = (p, [x, y]) => p.some(([a, b]) => a === x && b === y);
        expect(block.fill.every((c) => !inside(block.edge, c))).toBe(true);
    });
});
