/**
 * nes-maze-rom S7: the pause menu of a world with item actions (⚖ the maintainer 2026-12-14 bdd7c58b, 58f0a8b1,
 * c99a6f27). On the footprint fixture (itemActionWorld.testkit.js: sword, spear, fire and the ghost sword, an And of
 * three items), hosted through nesMazeDiff's rig so the model checks the ROM after every press and grant:
 *   - the menu is grouped: the actions usable now (each its item's look; the ghost sword the Fusion's), in action
 *     order, from the first row; Wait (its own look) first on the next row; the other held items from the row after;
 *   - the '>' marker sits in the gap left of the selected entry; the d-pad moves it over the entries only (moving it
 *     IS the selection), Select too; Start closes;
 *   - an item that has an action but cannot be used yet (the Fusion before the spear and the sword are held) is an
 *     "other" item, never selectable;
 *   - after the menu closes, A uses the selected action; with Wait selected, A is a WAIT (turn + 1, nothing else).
 * Every expected pixel is decoded from the ROM file's own bytes (romScreen.testkit.js). The frame is read whole.
 */
import { describe, expect, it } from 'vitest';
import { unpackWorld } from './packWorld.js';
import { engineEntries, waitName } from './packedStepper.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, rgb, romScreen } from './romScreen.testkit.js';
import { strikeFixtureRules } from './itemActionWorld.testkit.js';

const rel = loadEngineRelease();
const L = rel.layout;
const M = L.menu;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const DBGF = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));

/** The ruling's icon item per action id (Q-J: the ghost sword shows the Fusion), stated here, not read from the data. */
const ICON_ITEM = { sword: 'Progressive Sword', spear: 'Ghost Spear', fire: 'Fire', ghostsword: 'Ghost Sword Fusion' };

function hosted() {
    const w = buildWorld({ engine: rel.engine, layout: L, rules: strikeFixtureRules().footprint_rocks });
    const box = { fb: null };
    const rig = createRig(w, { gateMode: 0, exits: 'manual', emu: { clipToTvSize: false }, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    rig.boot();
    expect(rig.divergences).toEqual([]);
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const dbg = (off) => rig.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + off);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: rig.model.counts }) });
    // the menu table read from the ROM file's bytes: header 0x3A → n × u16 icon item, then the Wait and marker looks
    const slot = L.image.data_slot_file_offset;
    const n = w.rom[slot + 0x32];
    const tab = w.rom[slot + 0x3A] | (w.rom[slot + 0x3B] << 8);
    const waitLook = w.rom[slot + tab + n * 2], markerLook = w.rom[slot + tab + n * 2 + 1];
    const itemId = new Map(w.built.packed.manifest.items.map((it) => [it.name, it.id]));
    const names = w.built.packed.manifest.actions; // name i+1 = names[i]
    const grant = (name) => rig.grant(itemId.get(name));
    return { w, rig, t, art, scr, dbg, waitLook, markerLook, itemId, names, grant, box };
}

const slotTile = (k) => [M.tile_x + (k % M.per_row) * M.pitch, M.tile_y + Math.floor(k / M.per_row) * M.pitch];
const menuPixel = (art, look, i) => {
    if (!look) return art.menu.palettes[16];
    const Lk = art.menu.look(look);
    return Lk.v[i] ? art.menu.palettes[16 + Lk.sub * 4 + Lk.v[i]] : art.menu.palettes[16];
};

/** The grouped menu the rulings ask for, from the model's entries; every 16×16 block of the screen checked. */
function expectActionMenu(s, label) {
    const m = s.rig.model;
    const list = engineEntries(s.t, m);
    const wait = waitName(s.t);
    const aRows = Math.ceil(s.names.length / M.per_row);
    const want = new Map();
    const shownIcon = new Set();
    let selSlot = -1;
    let k = 0;
    for (const name of list) {
        const at = name === wait ? aRows * M.per_row : k++;
        const look = name === wait ? s.waitLook : s.art.itemLook(s.itemId.get(ICON_ITEM[s.names[name - 1]]));
        if (name !== wait) shownIcon.add(s.itemId.get(ICON_ITEM[s.names[name - 1]]));
        want.set(slotTile(at).join(','), look);
        if (name === m.sel) selSlot = at;
    }
    let o = (aRows + 1) * M.per_row;
    for (let id = 1; id <= s.t.itemCount; id++) {
        if (m.counts[id] > 0 && s.art.itemLook(id) && !shownIcon.has(id)) want.set(slotTile(o++).join(','), s.art.itemLook(id));
    }
    expect(selSlot, `${label}: the selection is an entry`).toBeGreaterThanOrEqual(0);
    const [mx, my] = slotTile(selSlot);
    want.set(`${mx - 2},${my}`, s.markerLook);
    const bad = [];
    for (let ty = 0; ty + 1 < 30; ty += 2) {
        for (let tx = 0; tx < 32; tx += 2) {
            const look = want.get(`${tx},${ty}`) ?? 0;
            let n = 0;
            for (let i = 0; i < 256; i++) if (s.scr.at(tx, ty, i, { x: 0, y: 0 }) !== rgb(menuPixel(s.art, look, i))) n += 1;
            if (n) bad.push(`tile (${tx},${ty}) ${look ? `look ${look}` : 'blank'}: ${n} px`);
        }
    }
    expect(bad, label).toEqual([]);
    expect(s.dbg(DBGF.menu_open), `${label}: menu_open`).toBe(1);
    return { list, wait };
}

describe('the pause menu with item actions (S7)', () => {
    it('grouped: usable actions, Wait, the other items; the marker moves over the entries only; A then uses the selection', () => {
        const s = hosted();
        const { rig } = s;
        expect(s.names).toEqual(['fire', 'ghostsword', 'spear', 'sword']);
        expect(s.waitLook).toBeGreaterThan(0);
        expect(s.markerLook).toBeGreaterThan(0);
        // nothing held: Wait is the only entry, and the selection (room load: the first entry)
        expect(rig.model.sel).toBe(waitName(s.t));
        rig.pad({ start: true });
        expect(expectActionMenu(s, 'nothing held').list).toEqual([waitName(s.t)]);
        rig.pad({ dir: 1 }); // the marker cannot leave Wait
        expectActionMenu(s, 'nothing held, right');
        rig.pad({ start: true });

        // the sword and the Fusion: the sword is an entry; the ghost sword cannot be used yet, so the Fusion is an OTHER item
        s.grant('Progressive Sword');
        s.grant('Ghost Sword Fusion');
        rig.pad({ start: true });
        let { list } = expectActionMenu(s, 'sword + fusion');
        expect(list.map((n) => s.names[n - 1] ?? 'wait')).toEqual(['sword', 'wait']);
        rig.pad({ start: true });

        // the spear: now the ghost sword is usable; its entry shows the Fusion in the action row
        s.grant('Ghost Spear');
        rig.pad({ start: true });
        ({ list } = expectActionMenu(s, 'sword + fusion + spear'));
        expect(list.map((n) => s.names[n - 1] ?? 'wait')).toEqual(['ghostsword', 'spear', 'sword', 'wait']);
        // the marker walks the entries only, both ways, cyclically; every step is the selection (the model checks the ROM)
        const seen = [];
        for (let i = 0; i < list.length; i++) { rig.pad({ dir: 1 }); seen.push(rig.model.sel); expectActionMenu(s, `right ${i}`); }
        expect([...seen].sort()).toEqual([...list].sort());
        rig.pad({ dir: 0 }); // up = previous
        rig.pad({ select: true }); // Select = next
        expectActionMenu(s, 'up, select');
        expect(rig.divergences).toEqual([]);
        // select the sword, close, face east (B + right), A: the sword is used (USE, a step)
        while (s.names[rig.model.sel - 1] !== 'sword') rig.pad({ dir: 1 });
        rig.pad({ start: true });
        rig.pad({ dir: 1, bHeld: true });
        const turn = rig.model.turn;
        expect(rig.pad({ a: true })).not.toBeNull();
        expect(rig.model.turn).toBe(turn + 1);
        // Wait: select it in the menu, close, A: turn + 1 and nothing else
        rig.pad({ start: true });
        while (rig.model.sel !== waitName(s.t)) rig.pad({ dir: 1 });
        rig.pad({ start: true });
        const before = { x: rig.model.x, y: rig.model.y, facing: rig.model.facing, broken: [...rig.model.broken], turn: rig.model.turn };
        const waitsBefore = rig.tally.waits;
        rig.pad({ a: true });
        expect(rig.tally.waits).toBe(waitsBefore + 1);
        expect({ x: rig.model.x, y: rig.model.y, facing: rig.model.facing, broken: [...rig.model.broken], turn: rig.model.turn })
            .toEqual({ ...before, turn: before.turn + 1 });
        expect(rig.divergences).toEqual([]);
    });
});
