/**
 * rules-chest-placement-gate — the class a build constructs at each AP location, as the AP-placement gate expects it.
 *
 * ⛓ `apLocationClassFor(vanillaType, capabilities)` is the delivery's own rule (`apItemAttrs` writes `kind="chest"` for
 * a replaced vanilla chest; p4h's `Game.as` builds `Pickups::APChest` for that element, `Pickups::APItem` otherwise;
 * p4g ignores `kind`). Pinned over the REAL corpus (the committed ledger, map and seed-1 preset) and the REAL manifest
 * capabilities, plus a source pin that the gate derives its expectation from this function and spells no class.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    AP_ITEM_CLASS, apItemAttrs, apLocationClassFor, buildPlacementTable, rewriteRecordSet,
} from './apPlacementRewriter.js';
import { AP_CHEST_CLASS } from './apChestRoster.js';
import { vanillaRecordSet } from './levelSetExporter.js';
import { R7_GOAL_LEDGER } from './r7Acceptance.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const MANIFEST = readJson('frontend/modules/flashPanel/wasm/builds.json');
const capsOf = (name) => MANIFEST.builds.find((b) => b.name === name)?.capabilities ?? [];
const P4H = capsOf('seedling_bot_ap_p4h');
const P4G = capsOf('seedling_bot_ap_p4g');
const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');

function canonicalTable() {
    const rules = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
    const [slot] = Object.keys(rules.regions);
    const placed = new Map();
    for (const region of Object.values(rules.regions[slot])) {
        for (const loc of region.locations ?? []) {
            if (loc.event === true) continue;
            placed.set(loc.name, { name: loc.item.name, player: loc.item.player });
        }
    }
    return buildPlacementTable({
        locationItemOf: (n) => placed.get(n) ?? null, ledger: R7_GOAL_LEDGER, rooms: MAP.levels,
        selfPlayer: Number(slot), bossReport: true,
    }).table;
}

/**
 * ⛓ THE GAME'S RULE, restated off the DELIVERED element (not off `apLocationClassFor`): p4h's `Game.as` apitem loop
 * builds `APChest` iff `@kind == "chest"` and the build has the class (`apchest`).
 */
const gameBuilds = (attrs, caps) => (caps.includes('apchest') && attrs.kind === 'chest' ? AP_CHEST_CLASS : AP_ITEM_CLASS);

describe('apLocationClassFor (rules-chest-placement-gate)', () => {
    it('the manifest: the default p4h declares `apchest`, the control p4g does not', () => {
        expect(MANIFEST.builds.find((b) => b.role === 'default')?.name).toBe('seedling_bot_ap_p4h');
        expect(P4H).toContain('apchest');
        expect(P4G).not.toContain('apchest');
        expect(P4G).toContain('apitem');
    });

    it('a chest location is an APChest on p4h and an APItem on p4g; every other location is an APItem on both', () => {
        expect(apLocationClassFor('chest', P4H)).toBe('Pickups::APChest');
        expect(apLocationClassFor('chest', P4G)).toBe('Pickups::APItem');
        expect(apLocationClassFor('chest', [])).toBe('Pickups::APItem');
        expect(apLocationClassFor('chest', null)).toBe('Pickups::APItem');
        for (const t of ['torchpickup', 'key', 'totempart', 'seed', 'sword']) {
            expect(apLocationClassFor(t, P4H)).toBe('Pickups::APItem');
            expect(apLocationClassFor(t, P4G)).toBe('Pickups::APItem');
        }
    });

    it('over the REAL placement, every rewritten location expects what the delivered element builds, on both builds', () => {
        const table = canonicalTable();
        const { set } = rewriteRecordSet(vanillaRecordSet(readJson('frontend/modules/seedlingDemo/fixtures/seedling-vanilla-set.json'), MAP).set, table);
        const rewritten = [...table.values()].filter((e) => e.rewrite !== false);
        const tally = { [AP_CHEST_CLASS]: 0, [AP_ITEM_CLASS]: 0 };
        for (const entry of rewritten) {
            const el = set.rooms[entry.level].source.record.entities
                .find((x) => x.type === 'apitem' && x.x === entry.entity.x && x.y === entry.entity.y);
            expect(el, entry.ledgerId).toBeTruthy();
            expect(el.attrs).toEqual(apItemAttrs(entry.tag, entry.look, entry.entity.type));
            for (const caps of [P4H, P4G]) {
                expect(apLocationClassFor(entry.entity.type, caps), entry.ledgerId).toBe(gameBuilds(el.attrs, caps));
            }
            tally[apLocationClassFor(entry.entity.type, P4H)] += 1;
        }
        // p4h: exactly the ledger's chest rows are APChests, and the rest stay APItems (both non-empty).
        expect(tally[AP_CHEST_CLASS]).toBe(R7_GOAL_LEDGER.filter((r) => r.kind === 'chest').length);
        expect(tally[AP_CHEST_CLASS]).toBeGreaterThan(0);
        expect(tally[AP_ITEM_CLASS]).toBeGreaterThan(0);
        // the two locations the gate's red named (chest@L40, chest@L71) are among the APChests
        for (const id of ['chest@L40', 'chest@L71']) {
            const e = rewritten.find((x) => x.ledgerId === id);
            expect(e && apLocationClassFor(e.entity.type, P4H), id).toBe(AP_CHEST_CLASS);
        }
    });

    it('the gate derives its expectation from apLocationClassFor and spells no AP class', () => {
        const src = readFileSync(join(ROOT, 'scripts/procgen/check-seedling-ap-placement.mjs'), 'utf8');
        expect(src).toMatch(/apLocationClassFor/);
        expect(src).not.toMatch(/['"]Pickups::AP(Item|Chest)['"]/); // a string literal; backticked prose in comments is fine
        expect(src).not.toMatch(/const AP_ITEM_CLASS\s*=/);
    });
});
