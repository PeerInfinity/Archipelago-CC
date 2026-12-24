/**
 * nes-maze-rom S23, the slow tier: the whole Seedling maze world on one ROM. Every region is entered (a warp by the host): the
 * screen is the picture the data's own bytes give with that room's art set; from rooms of every set the menu is opened (its own
 * set) and closed again (the room's).
 */
import { describe, expect, it } from 'vitest';
import { badMenuPixels } from './bankWorld.testkit.js';
import { CMD_ARRIVE } from './packedStepper.js';
import { scrollRig } from './scroll.testkit.js';
import { markedPlaythroughRules } from './sharedWorld.harness.testkit.js';

/** A rig whose host warps, with the items the menu can show. */
function warpRig() {
    const s = scrollRig(markedPlaythroughRules(), { rig: { exits: 'vanilla-arrive' } });
    s.rig.js = null; // no maze beside it: a warp is no maze move
    s.frames = (n) => { for (let i = 0; i < n; i++) s.rig.frame(); };
    s.warp = (entrance) => { s.rig.queue.push({ cmd: CMD_ARRIVE, arg: entrance, js: null }); s.rig.sendNext(); s.rig.settle('warp'); s.frames(6); };
    s.tap = (b) => { s.rig.emu.setButtons([b]); s.rig.frame(); s.rig.emu.setButtons([]); s.frames(24); };
    return s;
}
/** each region's first entrance: `[region, entrance]` */
function firstEntrances(t) {
    const out = new Map();
    for (let e = t.entranceCount; e >= 1; e--) if (t.entranceRoom[e]) out.set(t.entranceRoom[e], e);
    return [...out].sort((a, b) => a[0] - b[0]);
}
describe('the whole Seedling maze world on one ROM', () => {
    it('it fills more than one bank and needs more than one art set', () => {
        const { t } = warpRig();
        expect(new Set(t.rooms.map((r) => r.bank)).size).toBeGreaterThan(1);
        expect(new Set(t.rooms.map((r) => r.artSet)).size).toBeGreaterThan(1);
    });
    const PARTS = 4;
    for (let part = 0; part < PARTS; part++) {
        it(`every region's picture, part ${part + 1}`, () => {
            const s = warpRig(), bad = [];
            for (const [region, e] of firstEntrances(s.t).filter((_, i) => i % PARTS === part)) {
                s.warp(e);
                expect(s.rig.model.room).toBe(region);
                const got = s.atRest();
                if (got.bad) bad.push(`${region} set ${s.room().artSet}: ${got.bad} px, first ${got.first}`);
            }
            expect(s.rig.divergences).toEqual([]);
            expect(bad).toEqual([]);
        });
    }
    it('the menu over a room of every art set, and the room again', () => {
        const s = warpRig();
        for (const it of s.world.built.manifest.items) if (!it.event && it.id !== s.t.goalItem) s.rig.grant(it.id);
        const bySet = new Map();
        for (const [region, e] of firstEntrances(s.t)) { const k = s.t.rooms[region - 1].artSet; bySet.set(k, [...(bySet.get(k) ?? []), e]); }
        for (const [k, list] of bySet) {
            for (const e of [list[0], list[list.length >> 1], list.at(-1)]) {
                s.warp(e);
                const before = s.atRest();
                s.tap('START');
                const menu = badMenuPixels(s);
                expect(menu.shown).toBeGreaterThan(0);
                expect({ set: k, e, before, bad: menu.bad }).toEqual({ set: k, e, before: { bad: 0, first: null }, bad: 0 });
                s.tap('START');
                expect({ set: k, e, after: s.atRest() }).toEqual({ set: k, e, after: { bad: 0, first: null } });
            }
        }
    });
});
