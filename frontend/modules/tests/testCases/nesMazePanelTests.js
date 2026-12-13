/**
 * In-app rows for the Maze panel's NES VIEW (slice S5 of the nes-maze-rom arc; ⚖ the maintainer c62a4131,
 * 2026-12-13, "View of maze, in S5"). Each row SETS its start (the setting `moduleSettings.mazeRoom.view` as a
 * session override, the world loaded fresh through the production load path) and puts the view back to 'js'
 * after, through the panel's own `syncView` so no NES view outlives the row.
 *
 *   nes-maze-ap3-tape-victory — procgen_maze AP_3 played to victory in the Maze panel's NES view from its
 *     committed sphere tape (`nesRom/tapes/procgen_maze__AP_3.sphere.tape.json`), with the ITEMS FROM THE AP STATE
 *     (grantMode 'held': each grant waits until the state has given that item, then reaches the ring at the tape's
 *     frame). The verdict is read from the AP STATE, never the ROM: every AP location of the world checked, and the
 *     completion condition met. The ROM's own goal byte and the exit answers are reported beside it.
 *   nes-maze-build-rom-smoke — view = nes builds procgen_maze AP_1's ROM in the browser at the region load, offers
 *     it as a `<game>-<rom_id>.nes` download, attaches (PLAYING) and draws frames.
 *   nes-maze-fallback-notice — view = nes on a world the ROM cannot hold (meta_trial AP_1) gives the JS view and the
 *     one-line notice naming the room and the feature the feature check refused (computed here, not pinned).
 *   nes-maze-view-switch — in the NES view the panel's keys go to the pad only (the JS player does not move); back
 *     to 'js', the next region load shows the JS canvas again.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING, MAZE_NES_FALLBACK_CLASS } from '../../mazeRoom/mazeRoomUI.js';
import { romFileName, fetchEngineRelease, checkNesBuildable, NesRomRefusal } from '../../nesMaze/nesMazeRom.js';
import { evaluateRuleWithInventory } from '../../shared/procgen/library.js';

const AP3 = './presets/procgen_maze/AP_3/AP_3_rules.json';
const AP1 = './presets/procgen_maze/AP_1/AP_1_rules.json';
const META_TRIAL = './presets/meta_trial/AP_1/AP_1_rules.json';
const TAPE = './modules/nesRom/tapes/procgen_maze__AP_3.sphere.tape.json';
const PLAYING = 3;

/** Run `body(view)` with the view setting at `view`, restoring 'js' (and the panel's view) after. */
async function withView(tc, view, body) {
    let previous = 'js';
    try { previous = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false });
        return await body();
    } finally {
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, previous === 'nes' ? 'js' : previous, { persist: false }); } catch { /* best effort */ }
        await getPanelInstance()?.syncView?.();
    }
}

/** Load a preset fresh through the production path (so the catch-up raw JSON is this document) and open the Maze panel. */
async function loadFresh(tc, path, source) {
    const doc = await (await fetch(path, { cache: 'no-store' })).json();
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    if (gs?.isLoopModeActive) gs.setLoopModeActive(false);
    const rulesLoaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: doc, selectedPlayerId: '1', sourceName: source });
    await rulesLoaded;
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    return doc;
}

/** The Maze panel once its NES view has a session for `game` (built at the region load). */
async function nesViewFor(tc, game) {
    return tc.pollForValue(() => {
        const p = getPanelInstance();
        const v = p?._nesView;
        return (v?.session && !v.building && v.rom?.built?.manifest?.game === game) ? p : null;
    }, `the Maze panel shows the NES view of ${game}`, 30000, 100);
}

const snapshotOf = (tc) => tc.stateManager.getLatestStateSnapshot?.() ?? null;
const checkedSet = (snap) => new Set(snap?.checkedLocations instanceof Set ? snap.checkedLocations : (snap?.checkedLocations ?? []));
const apLocations = (rules) => Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []).map((l) => l.name);

async function ap3TapeVictory(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, AP3, 'nes-maze-ap3-tape-victory');
        const locations = apLocations(rules);
        const start = checkedSet(snapshotOf(tc));
        tc.reportCondition(`the row starts with no AP_3 location checked (${start.size})`, locations.every((n) => !start.has(n)));
        const panel = await nesViewFor(tc, rules.game_name ?? rules.game_info?.['1']?.game_name ?? 'Procgen Maze');
        tc.reportCondition('view = nes: the Maze panel shows the NES view in place of the JS canvas', !!panel
            && !panel.rootElement.querySelector('canvas.maze-room-canvas') && panel.rootElement.contains(panel._nesView.canvas));
        if (!panel) return;
        const view = panel._nesView;
        const tape = await (await fetch(TAPE)).json();
        const result = await view.playTape(tape, { grantTimeoutMs: 15000 });
        tc.reportCondition(`Build ROM built AP_3 in the browser (${view.message})`, !!result);
        if (!result) return;
        tc.reportCondition(`every tape grant came from the AP state (${result.grants}/${tape.grants.length}; missed ${JSON.stringify(result.missed)})`,
            result.missed.length === 0 && result.grants === tape.grants.length);
        const done = await tc.pollForCondition(() => {
            const c = checkedSet(snapshotOf(tc));
            return locations.every((n) => c.has(n));
        }, `all ${locations.length} AP_3 locations checked in the AP state`, 15000, 100);
        const snap = snapshotOf(tc);
        const c = checkedSet(snap);
        tc.reportCondition(`the AP state holds every AP_3 location as checked (${locations.filter((n) => c.has(n)).length}/${locations.length})`, done);
        const completion = rules.game_info['1'].completion_condition;
        const inv = new Map(Object.entries(snap?.inventory ?? {}).filter(([, n]) => n > 0));
        tc.reportCondition(`the AP state meets the completion condition (${JSON.stringify(completion)})`,
            evaluateRuleWithInventory(completion, inv) === true);
        const s = view.session;
        const answers = s.exitsAnswered.map((e) => e.answer);
        tc.reportCondition(`every exit was answered ARRIVE from the app's answer (${answers.length} exits)`,
            answers.length > 0 && answers.every((a) => a === 'ARRIVE'));
        tc.reportCondition(`the ROM's goal byte agrees (${s.goal()})`, s.goal() === 1);
        tc.reportCondition('the NES view is still the active view after every region load the tape caused', panel._nesView === view);
        view.stop();
    });
    return tc.getOverallResult();
}

async function buildRomSmoke(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, AP1, 'nes-maze-build-rom-smoke');
        const panel = await nesViewFor(tc, rules.game_name ?? 'Procgen Maze');
        tc.reportCondition('view = nes builds procgen_maze AP_1 at the region load', !!panel);
        if (!panel) return;
        const view = panel._nesView;
        const s = view.session;
        const m = view.rom.built.manifest;
        tc.reportCondition(`the download is ${romFileName(m.game, m.rom_id)}`,
            !view.download.hidden && view.download.download === romFileName(m.game, m.rom_id) && view.download.href.startsWith('blob:'));
        const playing = await tc.pollForCondition(() => s.romState() === PLAYING && s.host.attached, 'the ROM attached and PLAYING', 10000, 50);
        tc.reportCondition('the ROM boots, the host attaches, the start ARRIVE lands (PLAYING)', playing);
        const drew = await tc.pollForCondition(() => {
            const d = view.ctx.getImageData(0, 0, 256, 240).data;
            const first = d[0] | (d[1] << 8) | (d[2] << 16);
            for (let i = 4; i < d.length; i += 4) if ((d[i] | (d[i + 1] << 8) | (d[i + 2] << 16)) !== first) return true;
            return false;
        }, 'the canvas shows a picture (not one flat colour)', 10000, 100);
        tc.reportCondition('the canvas draws the ROM\'s frames', drew);
    });
    return tc.getOverallResult();
}

async function fallbackNotice(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, META_TRIAL, 'nes-maze-fallback-notice');
        // the expected refusal, from the same feature check the view runs
        let refusal = null;
        try { checkNesBuildable(rules, '1', (await fetchEngineRelease()).layout); } catch (e) { if (e instanceof NesRomRefusal) refusal = e; }
        const first = refusal?.missing?.[0] ?? null;
        tc.reportCondition(`⛓ premise: the NES feature check refuses meta_trial AP_1 naming a room and a feature (${first ? `${first.room}: ${first.feature}` : refusal?.message ?? 'not refused'})`, !!first);
        if (!first) return;
        // meta_trial starts in a text-adventure room: walk the app into one of its maze rooms, so the Maze panel loads
        const mazeRoom = Object.entries(rules.preset_sidecars?.['1'] ?? {}).find(([, sc]) => sc?.substrate === 'maze')?.[0] ?? null;
        tc.reportCondition(`⛓ premise: meta_trial AP_1 has a maze room (${mazeRoom})`, !!mazeRoom);
        if (!mazeRoom) return;
        const { getGameStateSingleton } = await import('../../gameState/singleton.js');
        window.eventDispatcher?.publish('nes-maze-fallback-notice', 'user:regionMove',
            { sourceRegion: getGameStateSingleton()?.getCurrentRegion?.() ?? null, targetRegion: mazeRoom, exitName: null }, { initialTarget: 'bottom' });
        const panel = await tc.pollForValue(() => {
            const p = getPanelInstance();
            return (p && p.currentRegionId === mazeRoom && !p._nesView && p.rootElement?.querySelector(`.${MAZE_NES_FALLBACK_CLASS}`)) ? p : null;
        }, `the Maze panel stands in ${mazeRoom} and shows the fallback notice`, 30000, 100);
        tc.reportCondition('the Maze panel falls back to the JS view with a notice', !!panel);
        if (!panel) return;
        const text = panel.rootElement.querySelector(`.${MAZE_NES_FALLBACK_CLASS}`).textContent;
        tc.reportCondition(`the notice names the room and the feature ("${text}")`, text.includes(`room ${first.room}`) && text.includes(first.feature));
        tc.reportCondition('the JS view is up (its canvas, no NES view)', !panel._nesView && !!panel.rootElement.querySelector('canvas'));
    });
    return tc.getOverallResult();
}

async function viewSwitch(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, AP1, 'nes-maze-view-switch');
        const panel = await nesViewFor(tc, rules.game_name ?? 'Procgen Maze');
        tc.reportCondition('view = nes: the NES view is up', !!panel);
        if (!panel) return;
        const view = panel._nesView;
        const before = JSON.stringify(panel.state?.player_pos ?? null);
        const presses = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];
        let padSaw = 0;
        for (const key of presses) {
            panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
            if (view.held.size > 0) padSaw += 1;
            panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
        }
        tc.reportCondition(`the panel's keys reach the NES pad (${padSaw}/${presses.length})`, padSaw === presses.length);
        tc.reportCondition(`the JS engine takes no key in the NES view (its player stays at ${before})`,
            JSON.stringify(panel.state?.player_pos ?? null) === before);
        tc.reportCondition('every key was released', view.held.size === 0);
        // back to js: takes effect at the NEXT region load
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        tc.reportCondition('switching the setting alone keeps the NES view until the next region load', panel._nesView === view);
        await loadFresh(tc, AP1, 'nes-maze-view-switch-js');
        const back = await tc.pollForValue(() => {
            const p = getPanelInstance();
            return (p && !p._nesView && p.state && p.rootElement?.querySelector('canvas')) ? p : null;
        }, 'the Maze panel shows the JS view again', 20000, 100);
        tc.reportCondition('view = js at the next region load: the JS canvas is back, the NES view is gone', !!back);
    });
    return tc.getOverallResult();
}

const ROWS = [
    ['nes-maze-ap3-tape-victory', 'Maze NES view: procgen_maze AP_3 played to victory from its tape, items from the AP state', ap3TapeVictory,
        'view = nes; loads procgen_maze AP_3 fresh; the Maze panel builds its ROM in the browser and replays the committed sphere tape '
        + 'with each grant taken from the AP state; passes when the AP state holds every location and meets the completion condition.'],
    ['nes-maze-build-rom-smoke', 'Maze NES view: builds a ROM in the browser at the region load, offers the download and plays it', buildRomSmoke,
        'view = nes; loads procgen_maze AP_1: the download is named <game>-<rom_id>.nes, the ROM reaches PLAYING and the canvas draws frames.'],
    ['nes-maze-fallback-notice', 'Maze NES view: a world the ROM cannot hold falls back to the JS view with a notice', fallbackNotice,
        'view = nes; loads meta_trial AP_1, which the NES feature check refuses: the JS view is up and the notice names the room and the feature.'],
    ['nes-maze-view-switch', 'Maze NES view: keys go to the pad only; back to js at the next load', viewSwitch,
        'view = nes: the panel\'s keys reach the pad and the JS player does not move; view = js then shows the JS canvas at the next region load.'],
];
for (const [id, name, testFunction, description] of ROWS) {
    registerTest({ id, name, description, testFunction, category: 'NES Maze view', enabled: false });
}
