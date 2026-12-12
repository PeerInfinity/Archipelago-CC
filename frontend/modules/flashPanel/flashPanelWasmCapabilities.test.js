/**
 * ⛓ THE RUNNING WASM BUILD'S `capabilities` REACH THE PLAYBACK (slice p4h-capabilities-restore; ⚖ the maintainer 2026-11-28,
 * "Fix train alone, before P2").
 *
 * seedling-p4h-beside put two lines in `flashPanelUI.js`: the AP load records what the running build DECLARES in
 * `builds.json` (`_wasmBuildCapabilities`), and the playback surface hands it on as `wasm.capabilities`, which the
 * playback controller's `getCapabilities` reads (the wasm adoption lists AP chests by `apchest`). A later train merge
 * dropped both lines, so a p4h page read `[]` and nothing failed. These rows hold the chain end to end, over the
 * REAL manifest: the AP load (`_startSeedlingRandomizer`, driven on a bare panel up to its custom-set question, where
 * the test stops it), the surface (`seedlingPlaybackSurface`) and the controller's engine deps (`_engineFor`).
 *
 * ── THE MUTATION LIST (run during development) ──
 *   m1 the AP load does not record the capabilities (main b4f4093faf) -> the p4h and p4g rows red
 *   m2 the surface does not carry `capabilities` (main b4f4093faf)    -> the p4h and p4g rows red
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = { staticData: null };

vi.mock('../stateManager/index.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getLastRawJsonData: () => null,
    stateManagerProxySingleton: { getStaticData: () => state.staticData },
}));

const { FlashPanelUI } = await import('./flashPanelUI.js');
const { SeedlingPlaybackController } = await import('./seedlingPlaybackController.js');

const MANIFEST = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'wasm/builds.json'), 'utf8'));
const declared = (name) => MANIFEST.builds.find((b) => b.name === name).capabilities;

/** A bare panel on the wasm transport whose AP load stops at its custom-set question (the test's stop). */
function barePanel({ manifest = MANIFEST, loadThrows = false } = {}) {
    const panel = Object.create(FlashPanelUI.prototype);
    const game = {};
    const adapter = { _getFlash: () => game, _getWin: () => ({}), teleport: () => true };
    Object.assign(panel, {
        transport: 'wasm',
        adapter,
        _initRuntime: 'wasm',
        _panelLog: () => {},
        _setHeldSetEdit: () => {},
        _mountKeyNow: () => 'room',
        _loadConfig: vi.fn(async () => { if (loadThrows) throw new Error('no manifest'); return manifest; }),
        _customSetRefusal: async () => ({ stop: 'the test stops the AP load here' }),
        _teardownForReinit: () => {},
        _showCustomSetRefusal: () => {},
    });
    return { panel, adapter };
}

/** The AP load for `wasm` (the preset's `flash_panel.wasm`), then what the surface and the controller see. */
async function capabilitiesAfterApLoad(wasm, opts) {
    state.staticData = { flash_panel: { wasm }, playerId: '1' };
    const { panel, adapter } = barePanel(opts);
    const before = panel.seedlingPlaybackSurface().wasm.capabilities;
    await panel._startSeedlingRandomizer(adapter);
    const surface = panel.seedlingPlaybackSurface();
    const loads = [];
    const controller = new SeedlingPlaybackController({
        getSurface: () => panel.seedlingPlaybackSurface(), wasm: true,
        loadWasmEngine: async (deps) => { loads.push(deps); return null; },
    });
    controller._engineFor(surface);
    await new Promise((r) => setTimeout(r, 0));
    expect(loads).toHaveLength(1);
    return { before, surface: surface.wasm.capabilities, controller: loads[0].getCapabilities() };
}

describe('the running wasm build\'s manifest capabilities reach the playback', () => {
    afterEach(() => { state.staticData = null; });

    it('p4h (the default since P2): the surface carries the build\'s declared capabilities (apchest included), and getCapabilities sees them', async () => {
        const r = await capabilitiesAfterApLoad('seedling_bot_ap_p4h/game.html');
        expect(declared('seedling_bot_ap_p4h')).toContain('apchest');
        expect(r.before).toEqual([]);
        expect(r.surface).toEqual(declared('seedling_bot_ap_p4h'));
        expect(r.controller).toEqual(declared('seedling_bot_ap_p4h'));
    });

    it('p4g (the control, the default until P2): its own declared list, which has no apchest', async () => {
        const r = await capabilitiesAfterApLoad('seedling_bot_ap_p4g/game.html');
        expect(r.surface).toEqual(declared('seedling_bot_ap_p4g'));
        expect(r.controller).toEqual(declared('seedling_bot_ap_p4g'));
        expect(r.controller).not.toContain('apchest');
    });

    it('no manifest (it could not be read) or a build it does not name: [] as before', async () => {
        for (const r of [
            await capabilitiesAfterApLoad('seedling_bot_ap_p4h/game.html', { loadThrows: true }),
            await capabilitiesAfterApLoad('seedling_bot_ap_p4h/game.html', { manifest: null }),
            await capabilitiesAfterApLoad('seedling_bot_ap_nope/game.html'),
        ]) {
            expect(r.surface).toEqual([]);
            expect(r.controller).toEqual([]);
        }
    });
});
