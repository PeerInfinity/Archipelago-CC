/**
 * The Map tab shows the items AP placed (nes-maze-rom S13, ⚖ the maintainer 2026-12-20: a maze cell shows the item that
 * is really there), and nothing it drew reaches the document: what Apply and Download write are the document's own cells,
 * also after a move or a swap made on that Map. A committed maze world, its placements moved on by one location and every
 * other one given to another player; as a file, and as a connected room has it (no items in the cells).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import { isOtherPlayersItemId, otherPlayersItemId } from '../procgenCore/placedMazeItems.js';
import ApworldEditorUI from './apworldEditorUI.js';
import { applyRulesDocOp } from './rulesDocOps.js';
import { rulesDownloadText } from './downloadJson.js';

const PRESET = new URL('../../presets/procgen_maze/AP_1/AP_1_rules.json', import.meta.url);
const locationsOf = (doc) => Object.values(doc.regions['1']).flatMap((r) => r.locations);
const cellsOf = (doc) => Object.values(doc.preset_sidecars['1']).flatMap((e) => e.playable_payload.items ?? []).map((i) => [i.locationName, i.id]);

function shuffled({ connected = false } = {}) {
    const doc = JSON.parse(readFileSync(PRESET, 'utf8'));
    const at = locationsOf(doc).filter((l) => l.item);
    const items = at.map((l) => l.item);
    at.forEach((l, i) => { l.item = { ...items[(i + 1) % items.length], player: i % 2 ? 2 : 1 }; });
    if (connected) for (const e of Object.values(doc.preset_sidecars['1'])) for (const i of e.playable_payload.items ?? []) delete i.id;
    return doc;
}

/** The panel's own Map and document methods on `doc`; an op applies as the session applies it. */
function editorOn(doc) {
    const panel = Object.create(ApworldEditorUI.prototype);
    let held = doc;
    Object.defineProperty(panel, 'rulesDoc', { get: () => held });
    return Object.assign(panel, {
        playerId: '1', _mapCache: null, _mapMove: null, _render: () => {},
        _stampPlayer: (op) => ({ player: '1', ...op }),
        _applyOp(op) {
            const res = applyRulesDocOp(held, this._stampPlayer(op));
            expect(res.ok, res.error).toBe(true);
            held = res.doc;
            return res;
        },
    });
}

/** location name → the item the drawn Map has in its cell. */
function drawn(panel) {
    const out = new Map();
    for (const r of panel._mapResult().grid.allRegions()) {
        for (const [key, id] of r.playable_payload.items) out.set(r.playable_payload.itemLocationNames.get(key), id);
    }
    return out;
}
const placedIn = (doc) => new Map(locationsOf(doc).filter((l) => l.item)
    .map((l) => [l.name, l.item.player === 1 ? l.item.name : otherPlayersItemId(l.item.name)]));
const sorted = (map) => [...map].sort();

describe.each([['a file', false], ['a connected room', true]])('the Map on a shuffled world: %s', (_what, connected) => {
    it('shows the placed items, another player\'s apart from your own', () => {
        const doc = shuffled({ connected });
        const shown = drawn(editorOn(doc));
        expect(sorted(shown)).toEqual(sorted(placedIn(doc)));
        expect([...shown.values()].some(isOtherPlayersItemId)).toBe(true);
        expect([...shown.values()].every(isOtherPlayersItemId)).toBe(false);
    });

    it('drawing, then a move and a swap on it: Download and Apply write the document\'s own cells', async () => {
        const doc = shuffled({ connected });
        const before = JSON.stringify(doc);
        const own = cellsOf(doc);
        const panel = editorOn(doc);
        const { grid } = panel._mapResult();
        expect(JSON.stringify(panel.rulesDoc)).toBe(before);

        const [a, b] = grid.allRegions();
        let empty = null;
        for (let gy = 0; gy < grid.height; gy++) for (let gx = 0; gx < grid.width; gx++) if (!grid.getRegion({ gx, gy })) empty ??= { gx, gy };
        panel._mapMove = { region: a.region_id };
        panel._resolveMapMove(empty, null);
        drawn(panel);
        panel._mapMove = { region: a.region_id };
        panel._resolveMapMove(b.cell, b);
        drawn(panel);
        expect(panel.rulesDoc).not.toBe(doc);
        // the same two ops on a document nobody drew
        const unseen = [{ op: 'move-region', region: a.region_id, to: empty }, { op: 'swap-regions', a: a.region_id, b: b.region_id }]
            .reduce((d, op) => applyRulesDocOp(d, { player: '1', ...op }).doc, shuffled({ connected }));
        expect(rulesDownloadText(panel.rulesDoc)).toBe(rulesDownloadText(unseen));
        expect(cellsOf(JSON.parse(rulesDownloadText(panel.rulesDoc))).sort()).toEqual(own.sort());

        const publish = vi.fn();
        Object.assign(panel, { eventBus: { publish }, _appliedDocs: new Set(), _flashButton: () => {}, _renderChrome: () => {} });
        await panel._handleApply();
        expect(publish).toHaveBeenCalledTimes(1);
        expect(cellsOf(publish.mock.calls[0][1].jsonData).sort()).toEqual(own.sort());
    });

    it('an edit of what a location holds is drawn: the kept Map is not the old one', () => {
        const panel = editorOn(shuffled({ connected }));
        const was = drawn(panel);
        const next = structuredClone(panel.rulesDoc);
        const at = locationsOf(next).find((l) => l.item?.player === 2);
        at.item = { ...at.item, player: 1 };
        panel._applyOp({ op: 'replace-document', document: next });
        expect(drawn(panel).get(at.name)).toBe(at.item.name);
        expect(was.get(at.name)).toBe(otherPlayersItemId(at.item.name));
    });
});
