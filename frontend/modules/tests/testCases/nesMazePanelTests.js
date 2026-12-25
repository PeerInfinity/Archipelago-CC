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
 *
 * Slice S6b (⚖ the maintainer 2026-12-14 f8763ea4, dba091b1): the panel's "Runtime" chooser and the NES layout.
 *   nes-maze-runtime-chooser — in the JS view "Runtime" is the first section, right under the status line; its
 *     chooser picks NES: the "starts" notice shows and the view does NOT switch; the next region load switches. In
 *     the NES view the chooser is there too: picking JS shows the "ends" notice, the NES view stays, and the next
 *     load brings the JS view back. The chooser writes the setting SAVED, so the row puts back 'js' saved.
 *   nes-maze-nes-layout — in the NES view the screen is the panel's FIRST child and every other child is a folding
 *     section: "NES ROM" (open, with Build ROM and the download), "Keys" and "Runtime" (folded), at their defaults
 *     (the row clears and then restores the user's folds of those three).
 *   nes-maze-runtime-notice-settings — a change made where the Settings panel makes it (settingsManager, saved)
 *     brings the notice and switches nothing; changing it back removes the notice.
 *
 * Slice S11 (owed from S10, the scrolling rooms):
 *   nes-maze-scrolling-room — a room bigger than the screen (seedling_atlas_maze AP_1's start room) walked with the
 *     panel's own keys until the view has moved both ways. Every step waits for data-rom-ready before its press. The
 *     cell the app reads (data-x / data-y) is the packed stepper's after every step; the canvas at the end is the
 *     canvas at the start moved by the view's own move, and the player is drawn on the cell the app reads.
 *
 * Slice S11 (obstacles that stay open; ⚖ the maintainer 2026-12-16 248d671d). No committed world the ROM can hold has an
 * obstacle that remembers (the Seedling playthrough does, and the NES refuses it as a whole), so both rows make a small
 * shared world in memory (`nesRom/openedWorld.testkit.js`) and load it through the production path. The same presses are
 * made in the JS view and in the NES view, and the AP state must come out the same:
 *   nes-maze-opened-stays-open — a latch, a key-side lock and a chest are opened (the chest by the step that crosses into
 *     the next region), the player leaves by an exit and comes back, and the lock lets them through from its far side.
 *   nes-maze-opened-in-loop-mode — loop mode on, the queue parked on a Manual block: the crossing the gate accepts opens
 *     the chest; what the AP state holds, and where the app has the player, are the JS view's.
 *   nes-maze-refused-crossing-puts-block-back — loop mode on with nothing parked: the app refuses a hand-played crossing,
 *     so the block it would push is where it was and the chest it would step onto is not opened, in both views; with loop
 *     mode off the same press crosses and pushes the block.
 *
 * Slice S12 (⚖ the maintainer 2026-12-16 691fd225, 2026-12-17 452d67bc):
 *   nes-maze-refused-exit-changes-nothing — a small world made in memory (`nesRom/refusedExit.testkit.js`) whose exit cell
 *     has a chest, the location and a block that is pushed onto a button. Loop mode on, nothing parked: the gate refuses
 *     the exit, and the player, their facing, the block and the AP state are as before, in both views. With the queue
 *     parked on A, one step that crosses into B and lands on the exit: the crossing counts, the rest is as before, and
 *     once the queue is parked on B the next press takes the exit.
 *
 * Slice S14 (⚖ the maintainer 2026-12-19 5c6e5dc7: the NES view remembers the rocks and chests that have no event):
 *   nes-maze-remembered-rock-and-chest — a small world made in memory (`nesRom/rememberedWorld.testkit.js`): one strike
 *     breaks two rocks and the exit's cell has a chest. Opened in one view, they are open there on the next visit, and open
 *     in the other view after the switch, both ways round; the list is the maze page's, and the AP state never has them.
 *
 * Slice S20 (⚖ the maintainer 2026-12-21, ropes, light poles and doors an event opens):
 *   nes-maze-rope — a small world made in memory (`nesRom/ropeWorld.testkit.js`): a rope across the only way is struck with the
 *     spear in one view; its event is in the AP state once, it is open on the next visit, and in the other view after the
 *     switch, both ways round.
 *
 * Slice S18 (⚖ the maintainer 2026-12-20 4d84b897, "Follow the player"):
 *   nes-maze-follows-the-player — a small world made in memory: the app moves the player with the NES view showing, first into
 *     the room the console is in (a pushed block is back), then into another one by a move with no exit name. After each,
 *     the app, the panel and the console have the same region and cell. The console then leaves by an exit: one move is
 *     published, from the room it is in.
 *
 * Slice S21 (⚖ the maintainer 2026-12-21 5dddbe40, 2026-12-22 b8e6fefa):
 *   nes-maze-bot-plays — the Playback Bot walks to a check across a split level's border, out of an exit and back, in both
 *     views: the same moves and checks, each told once, and the same cells. Build ROM is off while it walks.
 *
 * Slice S23 (⚖ the maintainer 2026-12-23 "A: the whole world"):
 *   nes-maze-seedling-world — view = nes builds the whole Seedling maze world in the browser (several data banks, several art
 *     sets), it plays, and the app moves the player into a room of another bank and another art set: app, panel and console
 *     agree, the screen has that room's own colours, and a press there takes a step.
 */
import { registerTest } from '../testRegistry.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../../procgenCore/playbackEvents.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import {
    MAZE_VIEW_SETTING, MAZE_NES_FALLBACK_CLASS, MAZE_VIEW_PENDING_CLASS, MAZE_NES_SECTIONS,
} from '../../mazeRoom/mazeRoomUI.js';
import { romFileName, fetchEngineRelease, checkNesBuildable, NesRomRefusal } from '../../nesMaze/nesMazeRom.js';
import { evaluateRuleWithInventory } from '../../shared/procgen/library.js';
import { MB } from '../../nesRom/apnesHost.js';
import { unpackWorld } from '../../nesRom/packWorld.js';
import { arrive, stepPacked } from '../../nesRom/packedStepper.js';
import { CHEST_EVENT, KEY, LOCK_EVENT, pushCrossRules, rememberRules } from '../../nesRom/openedWorld.testkit.js';
import { EVENT as LATCH_EVENT } from '../../nesRom/sharedWorld.testkit.js';
import { CHEST_PLACE, rememberedRules, ROCK_PLACES, SWORD } from '../../nesRom/rememberedWorld.testkit.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { EXIT_NAMES, WAYS, refusedExitRules } from '../../nesRom/refusedExit.testkit.js';
import { trapFixtureRules } from '../../nesRom/trapWorld.testkit.js';
import { LANE_ARMED_NES, NES_MASTER_RGB, parseCssColour, quantise } from '../../nesRom/chr.js';
import { KEY as SMALL_KEY } from '../../nesRom/blockWorld.testkit.js';
import { crossGateRules, ITEM_LOCATION } from '../../mazeRoom/crossGateWorld.testkit.js';
import { pullFixtureRules } from '../../nesRom/pullWorld.testkit.js';
import { ROPE_COLOUR, ROPE_EVENT, ropeAndHall, SPEAR } from '../../nesRom/ropeWorld.testkit.js';
import { COLORS as MAZE_COLOURS } from '../../mazeRoom/mazeRoomRender.js';

const AP3 = './presets/procgen_maze/AP_3/AP_3_rules.json';
const AP1 = './presets/procgen_maze/AP_1/AP_1_rules.json';
const META_TRIAL = './presets/meta_trial/AP_1/AP_1_rules.json';
const SEEDLING_ATLAS = './presets/seedling_atlas_maze/AP_1/AP_1_rules.json';
export const SEEDLING_WORLD = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const TAPE = './modules/nesRom/tapes/procgen_maze__AP_3.sphere.tape.json';
const PLAYING = 3;

/** Run `body(view)` with the view setting at `view`, restoring 'js' (and the panel's view) after. */
export async function withView(tc, view, body) {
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
export async function loadFresh(tc, path, source) {
    const doc = typeof path === 'string' ? await (await fetch(path, { cache: 'no-store' })).json() : path; // a world made in memory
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
export async function nesViewFor(tc, game) {
    return tc.pollForValue(() => {
        const p = getPanelInstance();
        const v = p?._nesView;
        return (v?.session && !v.building && v.rom?.built?.manifest?.game === game) ? p : null;
    }, `the Maze panel shows the NES view of ${game}`, 30000, 100);
}

export const snapshotOf = (tc) => tc.stateManager.getLatestStateSnapshot?.() ?? null;
export const checkedSet = (snap) => new Set(snap?.checkedLocations instanceof Set ? snap.checkedLocations : (snap?.checkedLocations ?? []));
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

/** The setting back to 'js' SAVED (the chooser writes it saved; this also clears a session override) and the view with it. */
async function restoreJsSaved() {
    try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* best effort */ }
    const p = getPanelInstance();
    await p?._refreshViewSetting?.();
    await p?.syncView?.();
}

/** Run `body` with the folds of `ids` at their defaults, putting the user's folds back after. */
export async function withDefaultFolds(panel, ids, body) {
    const had = { c: ids.filter((id) => panel.collapsedSections.has(id)), e: ids.filter((id) => panel.expandedSections.has(id)) };
    for (const id of ids) { panel.collapsedSections.delete(id); panel.expandedSections.delete(id); }
    panel.render();
    try {
        return await body();
    } finally {
        for (const id of ids) { panel.collapsedSections.delete(id); panel.expandedSections.delete(id); }
        for (const id of had.c) panel.collapsedSections.add(id);
        for (const id of had.e) panel.expandedSections.add(id);
        panel._saveViewSettings();
        panel.render();
    }
}

const sectionEl = (panel, id) => panel.rootElement.querySelector(`:scope > [data-section-id="${id}"]`);
const noticeOf = (panel) => panel.rootElement.querySelector(`:scope > .${MAZE_VIEW_PENDING_CLASS}`)?.textContent ?? null;
/** Open "Runtime" with a click on its header (when folded) and return its select. */
function openChooser(panel) {
    const sec = sectionEl(panel, 'runtime');
    if (sec && sec.classList.contains('is-collapsed')) sec.querySelector('.maze-room-collapsible-header').click();
    return sectionEl(panel, 'runtime')?.querySelector('select.maze-room-runtime-select') ?? null;
}
function pick(select, value) {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}
const jsViewUp = (p) => (p && !p._nesView && p.state && p.rootElement?.querySelector('canvas.maze-room-canvas')) ? p : null;

async function runtimeChooser(tc) {
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js');
        const rules = await loadFresh(tc, AP1, 'nes-maze-runtime-chooser');
        await getPanelInstance()?.syncView?.();
        const panel = await tc.pollForValue(() => jsViewUp(getPanelInstance()), 'the Maze panel shows the JS view', 20000, 100);
        tc.reportCondition('view = js: the JS view is up', !!panel);
        if (!panel) return;
        await withDefaultFolds(panel, ['runtime'], async () => {
            const kids = [...panel.rootElement.children];
            const firstSection = kids.find((c) => c.classList.contains('maze-room-collapsible'));
            const before = firstSection?.previousElementSibling;
            tc.reportCondition(`JS view: "Runtime" is the first section (${firstSection?.dataset.sectionId}), right under the status line (${before?.className})`,
                firstSection?.dataset.sectionId === 'runtime' && !!before?.classList.contains('maze-room-status'));
            tc.reportCondition('JS view: "Runtime" starts folded', firstSection?.classList.contains('is-collapsed'));
            const select = openChooser(panel);
            tc.reportCondition('JS view: the chooser is in "Runtime" and shows JS', !!select && select.value === 'js');
            if (!select) return;
            pick(select, 'nes');
            const said = await tc.pollForCondition(() => noticeOf(panel) === 'NES view starts at the next region',
                'the "starts" notice', 5000, 50);
            tc.reportCondition(`picking NES shows "NES view starts at the next region" (${noticeOf(panel)})`, said);
            tc.reportCondition('picking NES writes the setting saved', (await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js')) === 'nes'
                && settingsManager._overrides?.has?.(MAZE_VIEW_SETTING) !== true);
            await new Promise((r) => setTimeout(r, 300));
            tc.reportCondition('picking NES does NOT switch the view (the JS view is still up)', !getPanelInstance()._nesView && !!jsViewUp(getPanelInstance()));
        });
        await loadFresh(tc, AP1, 'nes-maze-runtime-chooser-nes');
        const nesPanel = await nesViewFor(tc, rules.game_name ?? 'Procgen Maze');
        tc.reportCondition('the next region load switches to the NES view, and the notice is gone', !!nesPanel && noticeOf(nesPanel) === null);
        if (!nesPanel) return;
        await withDefaultFolds(nesPanel, ['runtime'], async () => {
            const select = openChooser(nesPanel);
            tc.reportCondition('NES view: the chooser is in "Runtime" and shows NES', !!select && select.value === 'nes');
            if (!select) return;
            const view = nesPanel._nesView;
            pick(select, 'js');
            const said = await tc.pollForCondition(() => noticeOf(nesPanel) === 'NES view ends at the next region',
                'the "ends" notice', 5000, 50);
            tc.reportCondition(`picking JS shows "NES view ends at the next region" (${noticeOf(nesPanel)})`, said);
            await new Promise((r) => setTimeout(r, 300));
            tc.reportCondition('picking JS does NOT switch the view (the NES view is still up)', getPanelInstance()._nesView === view);
        });
        await loadFresh(tc, AP1, 'nes-maze-runtime-chooser-js');
        const back = await tc.pollForValue(() => jsViewUp(getPanelInstance()), 'the Maze panel shows the JS view again', 20000, 100);
        tc.reportCondition('the next region load brings the JS view back, and the notice is gone', !!back && noticeOf(back) === null);
    } finally {
        await restoreJsSaved();
    }
    return tc.getOverallResult();
}

async function nesLayout(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, AP1, 'nes-maze-nes-layout');
        const panel = await nesViewFor(tc, rules.game_name ?? 'Procgen Maze');
        tc.reportCondition('view = nes: the NES view is up', !!panel);
        if (!panel) return;
        await withDefaultFolds(panel, MAZE_NES_SECTIONS, async () => {
            const kids = [...panel.rootElement.children];
            tc.reportCondition('the NES screen is the panel\'s first child', kids[0] === panel._nesView.rootElement
                && kids[0].classList.contains('nes-maze-view') && kids[0].querySelector('canvas.nes-maze-screen') === panel._nesView.canvas);
            const rest = kids.slice(1);
            tc.reportCondition(`everything else is a folding section (${rest.map((c) => c.dataset.sectionId ?? c.className).join(', ')})`,
                rest.length > 0 && rest.every((c) => c.classList.contains('maze-room-collapsible')));
            tc.reportCondition(`the sections are NES ROM, Keys, Runtime in that order`,
                JSON.stringify(rest.map((c) => c.dataset.sectionId)) === JSON.stringify(MAZE_NES_SECTIONS));
            const rom = sectionEl(panel, 'nesRom');
            tc.reportCondition('"NES ROM" is open, holding Build ROM, the download and the status line',
                rom?.classList.contains('is-expanded') && !!rom.querySelector('.nes-maze-build')
                && !!rom.querySelector('a.nes-maze-download') && !!rom.querySelector('.nes-maze-status'));
            tc.reportCondition('"Keys" and "Runtime" are folded', ['nesKeys', 'runtime'].every((id) => sectionEl(panel, id)?.classList.contains('is-collapsed')));
            sectionEl(panel, 'nesKeys').querySelector('.maze-room-collapsible-header').click();
            tc.reportCondition('opening "Keys" shows the key help', !!sectionEl(panel, 'nesKeys')?.querySelector('.nes-maze-keys'));
        });
    });
    return tc.getOverallResult();
}

async function runtimeNoticeSettings(tc) {
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js');
        await loadFresh(tc, AP1, 'nes-maze-runtime-notice-settings');
        await getPanelInstance()?.syncView?.();
        const panel = await tc.pollForValue(() => jsViewUp(getPanelInstance()), 'the Maze panel shows the JS view', 20000, 100);
        tc.reportCondition('view = js: the JS view is up, no notice', !!panel && noticeOf(panel) === null);
        if (!panel) return;
        // what the Settings panel does: a saved write through settingsManager
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'nes');
        const said = await tc.pollForCondition(() => noticeOf(panel) === 'NES view starts at the next region', 'the notice', 5000, 50);
        tc.reportCondition(`a Settings-panel change shows "NES view starts at the next region" (${noticeOf(panel)})`, said);
        tc.reportCondition('it switches nothing (the JS view is still up)', !panel._nesView && !!jsViewUp(getPanelInstance()));
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js');
        const gone = await tc.pollForCondition(() => noticeOf(panel) === null, 'the notice gone', 5000, 50);
        tc.reportCondition('changing it back removes the notice', gone);
    } finally {
        await restoreJsSaved();
    }
    return tc.getOverallResult();
}

/* ---- the scrolling-room row (S11) ---- */
const CELL = 16;
const SCREEN = Object.freeze({ width: 15, height: 14 }); // cells of the TV crop, as nesRom/romScreen.testkit.js states them
const PICTURE = Object.freeze({ x0: 8, x1: 248, y0: 8, y1: 232 }); // the TV crop, px
const KEY_OF = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft']; // by packedStepper's IN_N..IN_W
/** The view's first cell along one axis: the player in the middle, stopped at the room's edges. */
const viewFrom = (at, size, view) => Math.max(0, Math.min(size - view, at - Math.floor(view / 2)));
const viewOf = (room, at) => ({ x: viewFrom(at.x, room.width, SCREEN.width), y: viewFrom(at.y, room.height, SCREEN.height) });

/** The shortest walk from entrance `id`, holding nothing, after which the view has moved along BOTH axes: `[{ dir, x, y }]`. */
function scrollingWalk(t, id) {
    const start = arrive(t, id);
    const room = t.rooms[start.room - 1];
    const from = viewOf(room, start);
    const counts = new Uint8Array(t.itemCount + 1);
    const seen = new Set([`${start.x},${start.y}`]);
    const queue = [{ s: start, walk: [] }];
    while (queue.length > 0) {
        const { s, walk } = queue.shift();
        const v = viewOf(room, s);
        if (v.x !== from.x && v.y !== from.y) return { room, start, walk };
        for (let dir = 0; dir < 4; dir++) {
            const n = stepPacked(t, s, dir, counts);
            if (!n || n.exit || n.cross || n.loc || seen.has(`${n.x},${n.y}`)) continue;
            seen.add(`${n.x},${n.y}`);
            queue.push({ s: n, walk: [...walk, { dir, x: n.x, y: n.y }] });
        }
    }
    return { room, start, walk: null };
}

const pixelsOf = (view) => new Uint32Array(view.ctx.getImageData(0, 0, 256, 240).data.buffer);
/** Where cell `at` is drawn at rest in a room bigger than the screen both ways, px. */
const drawnAt = (room, at) => { const v = viewOf(room, at); return { x: (at.x - v.x) * CELL + PICTURE.x0, y: (at.y - v.y) * CELL + PICTURE.y0 }; };
/** Pixels of `after` that are not `before` moved by (dx, dy), over what both show, the two player cells left out. */
function movedPictureMisses(before, after, dx, dy, playerBefore, playerAfter) {
    const inCell = (x, y, c) => x >= c.x && x < c.x + CELL && y >= c.y && y < c.y + CELL;
    let bad = 0, seen = 0;
    for (let y = PICTURE.y0; y < PICTURE.y1; y++) {
        for (let x = PICTURE.x0; x < PICTURE.x1; x++) {
            const bx = x + dx, by = y + dy;
            if (bx < PICTURE.x0 || bx >= PICTURE.x1 || by < PICTURE.y0 || by >= PICTURE.y1) continue;
            if (inCell(x, y, playerAfter) || inCell(bx, by, playerBefore)) continue;
            seen += 1;
            if (after[y * 256 + x] !== before[by * 256 + bx]) bad += 1;
        }
    }
    return { bad, seen };
}
const cellPixels = (px, c) => Array.from({ length: CELL * CELL }, (_, i) => px[(c.y + (i >> 4)) * 256 + c.x + (i & 15)]);

async function scrollingRoom(tc) {
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, SEEDLING_ATLAS, 'nes-maze-scrolling-room');
        const panel = await nesViewFor(tc, rules.game_name);
        tc.reportCondition('view = nes builds seedling_atlas_maze AP_1', !!panel);
        if (!panel) return;
        const view = panel._nesView;
        const data = view.rootElement.dataset;
        const built = view.rom.built;
        const { room, start, walk } = scrollingWalk(unpackWorld(built.packed.bytes), built.manifest.start_entrance);
        tc.reportCondition(`⛓ premise: the start room (${room.width} x ${room.height}) is bigger than the screen both ways, and a walk of `
            + `${walk?.length} steps moves the view both ways`, room.width > SCREEN.width && room.height > SCREEN.height && !!walk);
        if (!walk) return;
        const ready = () => data.romReady === String(PLAYING) && data.romState === String(PLAYING);
        /** The canvas once the ROM takes input and two pictures taken at different frames are the same (no scroll running). */
        const atRest = (what) => {
            let last = null, frame = null;
            return tc.pollForValue(() => {
                if (!ready() || data.frames === frame) return null;
                const now = pixelsOf(view);
                const same = last !== null && now.every((v, i) => v === last[i]);
                last = now; frame = data.frames;
                return same ? now : null;
            }, what, 10000, 50);
        };
        const before = await atRest('the ROM takes input and the start room stands still');
        tc.reportCondition(`the app reads the start cell (${data.x},${data.y})`, !!before && data.x === String(start.x) && data.y === String(start.y));
        if (!before) return;
        let at = start, right = 0, rest = before, earlier = null; // earlier: the cell and picture one step before the last
        for (const step of walk) {
            if (!await tc.pollForCondition(ready, 'data-rom-ready says PLAYING before the press', 5000, 20)) break;
            const key = KEY_OF[step.dir];
            panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
            const was = at;
            const moved = await tc.pollForCondition(() => data.x !== String(was.x) || data.y !== String(was.y), `the step ${key} lands`, 5000, 20);
            panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
            if (!moved || data.x !== String(step.x) || data.y !== String(step.y)) break;
            earlier = { at, px: rest };
            at = step;
            right += 1;
            rest = await atRest(`the view stands still after ${key}`);
            if (!rest) break;
        }
        tc.reportCondition(`after every step the app reads the packed stepper's cell (${right}/${walk.length} steps, now ${data.x},${data.y})`, right === walk.length);
        if (right !== walk.length) return;
        tc.reportCondition('the walked room stands still', !!rest);
        if (!rest) return;
        const after = rest;
        const v0 = viewOf(room, start), v1 = viewOf(room, at);
        const [dx, dy] = [(v1.x - v0.x) * CELL, (v1.y - v0.y) * CELL];
        const p0 = drawnAt(room, start), p1 = drawnAt(room, at);
        const moved = movedPictureMisses(before, after, dx, dy, p0, p1);
        const still = movedPictureMisses(before, after, 0, 0, p0, p1);
        tc.reportCondition(`the canvas is the start's picture moved ${dx},${dy} px (${moved.bad} of ${moved.seen} px wrong)`, moved.seen > 0 && moved.bad === 0);
        tc.reportCondition(`⛓ control: it is not the picture unmoved (${still.bad} px differ)`, still.bad > 0);
        // the last cell: empty in the start's picture, and now holding what the cell before it held when the player stood there
        const drawn = cellPixels(after, p1), empty = cellPixels(before, { x: p1.x + dx, y: p1.y + dy });
        const oneStepBefore = cellPixels(earlier.px, drawnAt(room, earlier.at));
        tc.reportCondition(`the player is drawn on the cell the app reads (${data.x},${data.y}), at ${p1.x},${p1.y} px`,
            drawn.some((v, i) => v !== empty[i]) && drawn.every((v, i) => v === oneStepBefore[i]));
    });
    return tc.getOverallResult();
}

const EVENTS = [LATCH_EVENT, LOCK_EVENT, CHEST_EVENT];

/** The shared gadget with obstacles that remember; its chest is on the cell where A crosses into B. */
function openedWorld() {
    const rules = rememberRules({ chestAt: { x: 7, y: 1 } });
    for (const name of EVENTS) { // an event item as the Seedling playthrough's rules.json lists it
        rules.items['1'][name] = { name, id: null, groups: ['Event'], classification: 'progression', event: true, type: 'Event', max_count: 1 };
        rules.itempool_counts['1'][name] = 1;
    }
    return rules;
}

/** Where the view in front of the player has them: the JS panel's state, or what the ROM reports. */
export function placeIn(panel) {
    const data = panel?._nesView?.rootElement?.dataset;
    if (data) return data.romReady === String(PLAYING) && data.romState === String(PLAYING) ? `${data.x},${data.y}` : null;
    const p = panel?.state?.player_pos;
    return p ? `${p.x},${p.y}` : null;
}

/** The ROM reads the pad once a frame: let it see the key up, or the next press of it is the same press held down. */
export async function padReleased(tc, panel) {
    const session = panel._nesView?.session;
    if (!session) return;
    const frame = session.frames;
    await tc.pollForCondition(() => session.frames >= frame + 3, 'the ROM has seen the key released', 5000, 10);
}

/**
 * The app is about to move the player, and the console follows (S18). Call this before the move and the answer after it:
 * true (and reported) once the ROM has loaded the room. An ARRIVE sent while it plays shows the new place some frames
 * earlier (as in any room load, it reads no pad meanwhile), and data-rom-state stays PLAYING: only its count of finished
 * commands tells. The JS view loads at once.
 */
export function romLoadsRoom(tc, panel, what) {
    if (!panel._nesView) return async () => true;
    const commands = () => {
        const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v), { release, session } = panel._nesView;
        const { space, offset, fields } = release.layout.debug_mirror;
        return session.emu.readMem(space, num(offset) + num(fields.cmds));
    };
    const done = commands();
    return async () => {
        const loaded = await tc.pollForCondition(() => commands() !== done, `${what}: the room is loaded`, 10000, 20);
        tc.reportCondition(`${what}: the ROM has loaded the room`, !!loaded);
        return !!loaded;
    };
}

/** Press one key and wait until the player stands on `to`. */
async function pressTo(tc, key, to) {
    const panel = getPanelInstance();
    if (!await tc.pollForCondition(() => placeIn(getPanelInstance()) !== null, `the view takes input before ${key}`, 10000, 20)) return false;
    panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    const landed = await tc.pollForCondition(() => placeIn(getPanelInstance()) === to, `${key} lands on ${to}`, 10000, 20);
    panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    await padReleased(tc, panel);
    return !!landed;
}

const [RIGHT, LEFT, UP, DOWN] = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'];
/** A's latch (3,1), the lock's key side (5,1), through the lock, and onto the chest: that step crosses into B. */
const OPEN_ALL = [[RIGHT, '2,1'], [RIGHT, '3,1'], [RIGHT, '4,1'], [RIGHT, '5,1'], [RIGHT, '6,1'], [RIGHT, '7,1']];

/** What the AP state says about the three openings, and where the app has the player. */
async function apSays(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const snap = snapshotOf(tc);
    const c = checkedSet(snap);
    return JSON.stringify({ region: getGameStateSingleton()?.getCurrentRegion?.() ?? null,
        events: EVENTS.map((n) => [n, c.has(n), Number(snap?.inventory?.[n] ?? 0)]) });
}
const allOpened = (tc) => { const c = checkedSet(snapshotOf(tc)); return EVENTS.every((n) => c.has(n) && Number(snapshotOf(tc)?.inventory?.[n] ?? 0) === 1); };

/** Load the made world in `view` with the Key held, standing on the start. Returns the panel, or null. */
async function enterOpenedWorld(tc, view, source) {
    const rules = openedWorld();
    await loadFresh(tc, rules, source);
    const c = checkedSet(snapshotOf(tc));
    tc.reportCondition(`${view}: nothing is opened at the start`, EVENTS.every((n) => !c.has(n)));
    const panel = view === 'nes' ? await nesViewFor(tc, rules.game_name) : await tc.pollForValue(() => {
        const p = getPanelInstance();
        return p && !p._nesView && p.world && p.currentRegionId === 'A' ? p : null;
    }, 'the JS view stands in A', 20000, 100);
    tc.reportCondition(`${view}: the view is up`, !!panel);
    if (!panel) return null;
    await tc.stateManager.addItemToInventory(KEY, 1);
    await tc.stateManager.pingWorker('after-key', 5000);
    const id = panel._nesView?.session?.tables?.itemId?.get(KEY);
    const ready = await tc.pollForCondition(() => placeIn(getPanelInstance()) === '1,1'
        && (view === 'nes' ? panel._nesView.session.given.get(id) === 1 : getPanelInstance().externalInventory?.has(KEY)),
    `${view}: the player stands on the start with the Key`, 15000, 50);
    return ready ? panel : null;
}

/** Make the presses; false (reported) at the first that does not land. */
export async function walkKeys(tc, view, what, presses) {
    for (const [key, to] of presses) {
        if (!await pressTo(tc, key, to)) {
            tc.reportCondition(`${view}: ${what}: ${key} lands on ${to} (the player is at ${placeIn(getPanelInstance())} in ${getPanelInstance()?.currentRegionId ?? 'no region'})`, false);
            return false;
        }
    }
    tc.reportCondition(`${view}: ${what}`, true);
    return true;
}

async function openedStaysOpen(tc) {
    const said = {};
    for (const view of ['js', 'nes']) {
        await withView(tc, view, async () => {
            if (!await enterOpenedWorld(tc, view, `nes-maze-opened-stays-open-${view}`)) return;
            if (!await walkKeys(tc, view, 'opens the latch, the lock and the chest', OPEN_ALL)) return;
            await tc.pollForCondition(() => allOpened(tc), `${view}: the AP state holds the three events`, 10000, 50);
            const opened = await apSays(tc);
            // back through A into C, onto C's exit (from C: entered from B the same step would also be a crossing), and
            // back by Out's exit: a new visit
            if (!await walkKeys(tc, view, 'leaves by the exit', [...[6, 5, 4, 3, 2, 1].map((x) => [LEFT, `${x},1`]), ...[2, 3, 4, 5].map((y) => [DOWN, `1,${y}`]),
                ...[2, 3, 4, 5, 6, 7].map((x) => [RIGHT, `${x},5`]), [UP, '1,1']])) return;
            const away = await apSays(tc);
            if (!await walkKeys(tc, view, 'comes back', [[RIGHT, '2,1'], [LEFT, '7,4']])) return;
            if (!await walkKeys(tc, view, 'goes through the lock from its far side', [[UP, '7,3'], [UP, '7,2'], [UP, '7,1'], [LEFT, '6,1'], [LEFT, '5,1']])) return;
            said[view] = [opened, away, await apSays(tc)];
            if (view === 'nes') {
                const sent = getPanelInstance()._nesView.session.published.filter((n) => EVENTS.includes(n));
                tc.reportCondition(`nes: each opening is reported once (${sent.length})`, sent.length === EVENTS.length && new Set(sent).size === EVENTS.length);
            }
        });
    }
    tc.reportCondition(`the AP state holds the three events once each (${said.nes?.[0]})`, !!said.nes && EVENTS.every((n) => said.nes[0].includes(`["${n}",true,1]`)));
    tc.reportCondition(`the AP state is the JS view's at each of the three points (js ${JSON.stringify(said.js)}; nes ${JSON.stringify(said.nes)})`,
        !!said.js && JSON.stringify(said.js) === JSON.stringify(said.nes));
    return tc.getOverallResult();
}

async function openedInLoopMode(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const loops = (await import('../../loops/loopStateSingleton.js')).default;
    const { resolveQueueBlocks } = await import('../../loops/blockIdentity.js');
    const gs = getGameStateSingleton();
    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    const said = {};
    try {
        for (const view of ['js', 'nes']) {
            await withView(tc, view, async () => {
                if (!await enterOpenedWorld(tc, view, `nes-maze-opened-in-loop-mode-${view}`)) return;
                gs.noManaDepletionReset = true;
                gs.setLoopModeActive(true);
                gs.refillMana?.();
                gs.updatePath('B', 'A -> B', 'A');
                const visit = resolveQueueBlocks(loops.getActionQueue(), loops.levels()).visits.findLast((v) => v.name === loops.blockNameOf('A'));
                tc.reportCondition(`${view}: the queue has a block for A's level`, !!visit);
                if (!visit) return;
                loops.setBlockMode(visit.name, visit.instance, 'manual');
                loops.setGameSpeed(10000);
                const loaded = romLoadsRoom(tc, getPanelInstance(), `${view}: the queue's own move into A`);
                loops.startProcessing();
                const parked = await tc.pollForCondition(() => loops.livePlayRegion() === 'A', `${view}: the queue parks on A's Manual block`, 10000, 50);
                tc.reportCondition(`${view}: the queue is parked on A's Manual block`, !!parked);
                if (!parked || !await loaded()) return;
                if (!await walkKeys(tc, view, 'loop mode, parked: opens the latch, the lock and, crossing, the chest', OPEN_ALL)) return;
                await tc.pollForCondition(() => allOpened(tc), `${view}: the AP state holds the three events`, 10000, 50);
                said[view] = await apSays(tc);
                if (view === 'nes') {
                    const last = getPanelInstance()._nesView.session.exitsAnswered.at(-1);
                    tc.reportCondition(`nes: the crossing was answered ARRIVE (${JSON.stringify(last)})`, last?.answer === 'ARRIVE' && last.targetRegion === 'B');
                }
            });
            loops.stopProcessing?.();
            gs.setLoopModeActive(false);
        }
    } finally {
        gs.noManaDepletionReset = saved.noReset;
        loops.setGameSpeed(saved.speed);
        gs.setLoopModeActive(false);
    }
    tc.reportCondition(`the AP state after the accepted crossing is the JS view's (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
    tc.reportCondition('and it holds the event of the chest the crossing opened', !!said.nes && said.nes.includes(`["${CHEST_EVENT}",true,1]`));
    return tc.getOverallResult();
}

/** The cells the blocks stand on, "x,y" sorted: the JS panel's state, or the ROM's debug mirror. */
function blocksIn(panel) {
    const view = panel._nesView;
    if (!view) return [...(panel.state?.blocks ?? [])].map(String).sort().join(' ');
    const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
    const { space, offset, fields } = view.release.layout.debug_mirror;
    const read = (i) => view.session.emu.readMem(space, num(offset) + num(fields.blocks) + i);
    const width = unpackWorld(view.rom.built.packed.bytes).rooms[0].width;
    return Array.from({ length: 16 }, (_, i) => read(2 * i) | (read(2 * i + 1) << 8)).filter((c) => c !== 0xFFFF)
        .map((c) => `${c % width},${Math.floor(c / width)}`).sort().join(' ');
}

async function refusedCrossing(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const loops = (await import('../../loops/loopStateSingleton.js')).default;
    const gs = getGameStateSingleton();
    const said = {}, opened = {};
    for (const view of ['js', 'nes']) {
        try { // a refused crossing opens nothing: the chest is on the cell the step would cross onto
            await withView(tc, view, async () => {
                if (!await enterOpenedWorld(tc, view, `nes-maze-refused-opening-${view}`)) return;
                if (!await walkKeys(tc, view, 'walks up to the crossing', OPEN_ALL.slice(0, -1))) return;
                gs.setLoopModeActive(true);
                const panel = getPanelInstance();
                panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: RIGHT, bubbles: true }));
                await tc.pollForCondition(() => false, 'a second for the answer', 1000, 100);
                panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: RIGHT, bubbles: true }));
                opened[view] = checkedSet(snapshotOf(tc)).has(CHEST_EVENT);
                tc.reportCondition(`${view}: the refused crossing collects no opening (the player is at ${placeIn(panel)}, the panel in `
                    + `${panel.currentRegionId}, the app in ${gs.getCurrentRegion()})`, opened[view] === false);
            });
        } finally {
            gs.setLoopModeActive(false);
        }
        try {
            await withView(tc, view, async () => {
                const rules = pushCrossRules({ sink: false });
                await loadFresh(tc, rules, `nes-maze-refused-crossing-${view}`);
                if (view === 'nes') await nesViewFor(tc, rules.game_name);
                const up = await tc.pollForCondition(() => {
                    const p = getPanelInstance();
                    return !!p?._nesView === (view === 'nes') && placeIn(p) === '1,1';
                }, `${view}: the player stands on the start`, 20000, 50);
                tc.reportCondition(`${view}: the view is up`, !!up);
                if (!up || !await walkKeys(tc, view, 'walks up to the block', OPEN_ALL.slice(0, 3))) return;
                const panel = getPanelInstance();
                const before = blocksIn(panel);
                gs.setLoopModeActive(true);
                tc.reportCondition(`${view}: loop mode is on and nothing is parked`, gs.isLoopModeActive && loops.livePlayRegion() === null);
                const session = panel._nesView?.session;
                const answers = session?.exitsAnswered.length ?? 0;
                panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: RIGHT, bubbles: true }));
                const refused = await tc.pollForCondition(() => (session
                    ? session.exitsAnswered.length > answers && session.exitsAnswered.at(-1).answer === 'STAY' && placeIn(panel) !== null
                    : !!panel._queueRefusal), `${view}: the crossing is refused`, 10000, 20);
                panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: RIGHT, bubbles: true }));
                await padReleased(tc, panel);
                tc.reportCondition(`${view}: the gate refuses the crossing`, !!refused);
                await tc.pollForCondition(() => blocksIn(panel) === before, `${view}: the block is back`, 3000, 50);
                const after = [placeIn(panel), blocksIn(panel), gs.getCurrentRegion()];
                tc.reportCondition(`${view}: the player has not moved and the block is where it was (${before} / ${after.join(' / ')})`,
                    after[0] === '4,1' && after[1] === before && after[2] === 'A');
                gs.setLoopModeActive(false);
                if (!await walkKeys(tc, view, 'loop mode off: the same press crosses', [[RIGHT, '5,1']])) return;
                const pushed = blocksIn(getPanelInstance());
                tc.reportCondition(`${view}: and pushes the block (${pushed})`, pushed !== before);
                said[view] = JSON.stringify([before, after, pushed, gs.getCurrentRegion()]);
            });
        } finally {
            gs.setLoopModeActive(false);
        }
    }
    tc.reportCondition(`both views say the same (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
    return tc.getOverallResult();
}

/** The way the player faces, N E S W = 0..3: the JS panel's state, or the ROM's mailbox. */
function facingIn(panel) {
    const session = panel._nesView?.session;
    if (!session) return 'NESW'.indexOf(panel.state?.facing);
    return session.emu.readMem(session.header.mailbox_space, session.header.mailbox_offset + MB.facing);
}

async function refusedExit(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const loops = (await import('../../loops/loopStateSingleton.js')).default;
    const { resolveQueueBlocks } = await import('../../loops/blockIdentity.js');
    const gs = getGameStateSingleton();
    const saved = { noReset: gs.noManaDepletionReset, speed: loops.gameSpeed };
    const KEYS = [UP, RIGHT, DOWN, LEFT], STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const checked = () => { const c = checkedSet(snapshotOf(tc)); return EXIT_NAMES.filter((n) => c.has(n)); };
    const now = () => { const p = getPanelInstance(); return [placeIn(p), facingIn(p), blocksIn(p), checked().join('+')]; };
    /** Where the loop queue is, and the moves the app has counted. */
    const queue = () => [loops.livePlayRegion(), gs.getPath().map((e) => `${e.type}:${e.destinationRegion ?? e.region ?? ''}`).join(' ')];
    const parkedOn = async (view, region) => {
        const ok = await tc.pollForCondition(() => loops.livePlayRegion() === region, `${view}: the queue parks on ${region}`, 10000, 50);
        tc.reportCondition(`${view}: the queue is parked on ${region}'s Manual block`, !!ok);
        return !!ok;
    };
    // a queue that ends at the border waits for nothing after it: there the exit is still refused
    const ways = WAYS.flatMap((way) => (way.crosses ? [way, { ...way, name: `${way.name}, the queue ends at the border`, ends: true }] : [way]));
    for (const way of ways) {
        const said = {};
        for (const view of ['js', 'nes']) {
            try {
                await withView(tc, view, async () => {
                    const what = `${view}, ${way.name}`;
                    const rules = refusedExitRules(way);
                    await loadFresh(tc, rules, `nes-maze-refused-exit-${view}`);
                    if (view === 'nes') await nesViewFor(tc, rules.game_name);
                    const up = await tc.pollForCondition(() => {
                        const p = getPanelInstance();
                        return !!p?._nesView === (view === 'nes') && placeIn(p) === '1,1' && checked().length === 0;
                    }, `${what}: the player stands on the start, nothing checked`, 20000, 50);
                    tc.reportCondition(`${what}: the view is up, nothing checked`, !!up);
                    if (!up) return;
                    if (way.crosses) {
                        gs.noManaDepletionReset = true;
                        gs.setLoopModeActive(true);
                        gs.refillMana?.();
                        gs.updatePath('B', 'A -> B', 'A');
                        if (!way.ends) gs.updatePath('Out', 'B -> Out', 'B');
                        for (const v of resolveQueueBlocks(loops.getActionQueue(), loops.levels()).visits) {
                            if (v.name === loops.blockNameOf('A')) loops.setBlockMode(v.name, v.instance, 'manual');
                        }
                        loops.setGameSpeed(10000);
                        const loaded = romLoadsRoom(tc, getPanelInstance(), `${what}: the queue's own move into A`);
                        loops.startProcessing();
                        if (!await parkedOn(what, 'A') || !await loaded()) return;
                    }
                    let [x, y] = [1, 1];
                    const walk = way.walk.map((d) => { x += STEP[d][0]; y += STEP[d][1]; return [KEYS[d], `${x},${y}`]; });
                    if (!await walkKeys(tc, view, `${way.name}: walks beside the exit`, walk)) return;
                    if (!way.crosses) gs.setLoopModeActive(true);
                    const panel = getPanelInstance();
                    const before = now();
                    if (way.crosses && !way.ends) { // both parts are one block of the queue (⚖ the maintainer 2026-12-22, 9cbb9f2b): the step takes the exit too
                        if (!await walkKeys(tc, view, `${way.name}: over the border and out`, [[KEYS[way.step], '1,1']])) return;
                        await tc.pollForCondition(() => checked().length === EXIT_NAMES.length, `${what}: the checks arrive`, 10000, 50);
                        tc.assertEqual(`${what}: the app is in Out and has all the checks`, `Out ${EXIT_NAMES}`, `${gs.getCurrentRegion()} ${checked()}`);
                        said[view] = JSON.stringify([before, gs.getCurrentRegion(), checked(), queue()]);
                        return;
                    }
                    const answers = panel._nesView?.session.exitsAnswered.length ?? 0;
                    panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEYS[way.step], bubbles: true }));
                    const refused = await tc.pollForCondition(() => {
                        const session = panel._nesView?.session;
                        if (session) return session.exitsAnswered.slice(answers).some((a) => a.exit && a.answer === 'STAY');
                        return way.crosses ? gs.getCurrentRegion() === 'B' : !!panel._queueRefusal;
                    }, `${what}: the exit is refused`, 10000, 20);
                    panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: KEYS[way.step], bubbles: true }));
                    await padReleased(tc, panel);
                    tc.reportCondition(`${what}: the gate refuses the exit`, !!refused);
                    await tc.stateManager.pingWorker('after-refused-exit', 5000);
                    await tc.pollForCondition(() => false, 'room for a late change', 500, 100);
                    const after = now();
                    tc.assertEqual(`${what}: the player, their facing, the block and the checks are as before`, JSON.stringify(before), JSON.stringify(after));
                    tc.assertEqual(`${what}: the app has the player in B`, 'B', gs.getCurrentRegion());
                    const refusedQueue = queue();
                    gs.setLoopModeActive(false);
                    if (!await walkKeys(tc, view, `${way.name}: the next press takes the exit`, [[KEYS[way.step], '1,1']])) return;
                    await tc.pollForCondition(() => checked().length === EXIT_NAMES.length, `${what}: the checks arrive`, 10000, 50);
                    tc.assertEqual(`${what}: the app is in Out and has all the checks`, `Out ${EXIT_NAMES}`, `${gs.getCurrentRegion()} ${checked()}`);
                    said[view] = JSON.stringify([before, after, refusedQueue, gs.getCurrentRegion(), checked(), queue()]);
                });
            } finally {
                loops.stopProcessing?.();
                gs.setLoopModeActive(false);
                gs.noManaDepletionReset = saved.noReset;
                loops.setGameSpeed(saved.speed);
            }
        }
        tc.reportCondition(`${way.name}: both views say the same (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
    }
    return tc.getOverallResult();
}

const rememberedList = () => centralRegistry.getAllJsonDataHandlers().get('mazeObstacleMemory').getSaveDataFunction().open;

/** Strike with a room action: the JS view's key for it, or the pad's A once Select has brought it up. */
async function strikeWith(tc, action, jsKey) {
    const panel = getPanelInstance(), view = panel._nesView;
    const tap = async (key) => {
        panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        if (view) { const f = view.session.frames; await tc.pollForCondition(() => view.session.frames >= f + 3, `the ROM has seen ${key}`, 5000, 10); }
        panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
        await padReleased(tc, panel);
    };
    if (view) {
        const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
        const { space, offset, fields } = view.release.layout.debug_mirror;
        const selected = () => view.session.emu.readMem(space, num(offset) + num(fields.sel_action));
        const want = view.rom.built.manifest.actions.indexOf(action) + 1;
        for (let i = 0; i < 4 && selected() !== want; i++) await tap('Shift');
        tc.assertEqual(`nes: the ${action} is selected`, want, selected());
    }
    await tap(view ? 'z' : jsKey); // the pad's A is Z, whatever is selected
}

async function rememberedRockAndChest(tc) {
    const upIn = (view, at) => tc.pollForCondition(() => !!getPanelInstance()?._nesView === (view === 'nes') && placeIn(getPanelInstance()) === at,
        `${view}: the player stands on ${at}`, 30000, 50);
    const toRock = [[DOWN, '1,2'], [DOWN, '1,3'], [DOWN, '1,4'], [RIGHT, '2,4'], [DOWN, '2,5']];
    const out = [[RIGHT, '3,4'], [RIGHT, '4,4'], [RIGHT, '1,1']]; // the last step crosses, opens the chest and takes the exit
    const back = [[RIGHT, '2,1'], [LEFT, '5,4']];
    const toRockFromExit = [[LEFT, '4,4'], [LEFT, '3,4'], [LEFT, '2,4'], [DOWN, '2,5']];
    const overRocks = [[DOWN, '2,6'], [RIGHT, '3,6'], [LEFT, '2,6'], [UP, '2,5'], [UP, '2,4']];
    const bySide = [[DOWN, '5,5'], [UP, '1,1']]; // onto the chest by the side that only an open chest lets through: the exit again
    const same = (what, places) => tc.assertEqual(what, JSON.stringify([...places].sort()), JSON.stringify([...rememberedList()].sort()));
    const said = {};
    for (const [first, second] of [['nes', 'js'], ['js', 'nes']]) {
        await withView(tc, first, async () => {
            await loadFresh(tc, rememberedRules(WAYS.find((w) => w.crosses)), `nes-maze-remembered-${first}`);
            const up = await upIn(first, '1,1');
            tc.reportCondition(`${first}: the view is up`, !!up);
            if (!up) return;
            await tc.stateManager.addItemToInventory(SWORD, 1);
            await tc.stateManager.pingWorker('after-sword', 5000);
            const hasSword = () => { const p = getPanelInstance(), s = p._nesView?.session; return s ? s.given.get(s.tables.itemId.get(SWORD)) === 1 : p.externalInventory?.has(SWORD); };
            if (!await tc.pollForCondition(hasSword, `${first}: the sword has arrived`, 10000, 50)) return;
            same(`${first}: nothing is remembered at the start`, []);
            if (!await walkKeys(tc, first, 'walks to the rocks', toRock)) return;
            const panel = getPanelInstance();
            panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: DOWN, bubbles: true }));
            await tc.pollForCondition(() => false, 'room for a step', 300, 50);
            panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: DOWN, bubbles: true }));
            await padReleased(tc, panel);
            tc.assertEqual(`${first}: the rock is shut`, '2,5', placeIn(getPanelInstance()));
            await strikeWith(tc, 'sword', 'z');
            await tc.pollForCondition(() => rememberedList().length === 2, `${first}: the rocks are remembered`, 5000, 20);
            same(`${first}: one strike, both rocks`, ROCK_PLACES);
            if (!await walkKeys(tc, first, 'leaves by the exit, over the chest', [[UP, '2,4'], ...out])) return;
            await tc.pollForCondition(() => rememberedList().length === 3, `${first}: the chest is remembered`, 5000, 20);
            same(`${first}: the rocks and the chest`, [...ROCK_PLACES, CHEST_PLACE]);
            if (!await walkKeys(tc, first, 'back in the room, the rocks are open', [...back, ...toRockFromExit, ...overRocks])) return;
            // the other view from the next region load on: the way back in, an exit and no crossing
            if (!await walkKeys(tc, first, 'leaves again', [...out, [RIGHT, '2,1']])) return;
            await settingsManager.updateSetting(MAZE_VIEW_SETTING, second, { persist: false });
            getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: LEFT, bubbles: true }));
            const other = await upIn(second, '5,4'); // where the load put the player, a new console too (S19)
            getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: LEFT, bubbles: true }));
            tc.reportCondition(`${first} to ${second}: the other view is up`, !!other);
            if (!other) return;
            if (!await walkKeys(tc, second, 'the same places are open in the other view', [...toRockFromExit, ...overRocks, ...out, ...back, ...bySide])) return;
            same(`${second}: the list is the same`, [...ROCK_PLACES, CHEST_PLACE]);
            await tc.stateManager.pingWorker('after-walk', 5000);
            const snap = snapshotOf(tc);
            const names = [...Object.entries(snap?.inventory ?? {}).filter(([, n]) => n > 0).map(([n, c]) => `${n} ${c}`), ...checkedSet(snap)].sort();
            tc.reportCondition(`${first}: the AP state has none of them (${names})`, names.length > 0 && !names.some((n) => /remembered|\|/.test(n)));
            said[first] = JSON.stringify(names);
        });
    }
    tc.reportCondition(`the AP state is the same both ways round (${said.nes}; ${said.js})`, !!said.js && said.js === said.nes);
    return tc.getOverallResult();
}

/** Press a key the room refuses, for long enough that a step would have landed. */
async function pressRefused(tc, key) {
    const panel = getPanelInstance();
    panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await tc.pollForCondition(() => false, 'room for a step', 300, 50);
    panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    await padReleased(tc, panel);
}

async function arrowTrap(tc) {
    const rules = trapFixtureRules().push_arms;
    const goal = apLocations(rules).find((n) => n.startsWith('Goal'));
    const red = NES_MASTER_RGB[LANE_ARMED_NES], abgr = (0xFF000000 | ((red & 0xFF) << 16) | (red & 0xFF00) | (red >> 16)) >>> 0;
    const said = {};
    for (const view of ['js', 'nes']) {
        await withView(tc, view, async () => {
            await loadFresh(tc, rules, `nes-maze-arrow-trap-${view}`);
            const up = await tc.pollForCondition(() => !!getPanelInstance()?._nesView === (view === 'nes') && placeIn(getPanelInstance()) === '1,1',
                `${view}: the player stands on 1,1`, 30000, 50);
            tc.reportCondition(`${view}: the view is up, the goal unchecked`, !!up && !checkedSet(snapshotOf(tc)).has(goal));
            if (!up) return;
            const places = [];
            /** In the NES view: the lanes' red is on the screen, or none of it is. */
            const lanes = async (armed, what) => {
                places.push(`${placeIn(getPanelInstance())} ${JSON.stringify(blocksIn(getPanelInstance()))}`);
                if (view !== 'nes') return;
                const drawn = () => pixelsOf(getPanelInstance()._nesView).some((v) => v === abgr);
                const right = await tc.pollForCondition(() => drawn() === armed, `nes: ${what}`, 5000, 50);
                tc.reportCondition(`nes: ${what}`, !!right);
            };
            await lanes(false, 'the lane is dark before the block is on the button');
            if (!await walkKeys(tc, view, 'pushes the block onto the button', [[RIGHT, '2,1'], [RIGHT, '3,1'], [RIGHT, '4,1']])) return;
            await lanes(true, 'the block on the button turns the lane red');
            if (!await walkKeys(tc, view, 'walks beside the lane', [[DOWN, '4,2'], [RIGHT, '5,2']])) return;
            await pressRefused(tc, RIGHT);
            tc.assertEqual(`${view}: a step into the red lane is refused`, '5,2', placeIn(getPanelInstance()));
            await lanes(true, 'the lane is still red after the refused step');
            if (!await walkKeys(tc, view, 'pushes the block off the button and leaves it', [[LEFT, '4,2'], [UP, '4,1'], [RIGHT, '5,1'], [DOWN, '5,2']])) return;
            await lanes(false, 'the lane is dark again once the button is free');
            if (!await walkKeys(tc, view, 'goes through the dark lane to the goal', [[RIGHT, '6,2'], [RIGHT, '7,2'], [DOWN, '7,3']])) return;
            const told = await tc.pollForCondition(() => checkedSet(snapshotOf(tc)).has(goal), `${view}: the goal is checked`, 10000, 50);
            tc.reportCondition(`${view}: the goal is checked`, !!told);
            said[view] = JSON.stringify([places, [...checkedSet(snapshotOf(tc))].sort()]);
        });
    }
    tc.reportCondition(`both views say the same (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
    return tc.getOverallResult();
}

async function pullTrap(tc) {
    const rules = pullFixtureRules().pass;
    const goal = apLocations(rules).find((n) => n.startsWith('Goal'));
    const rgb = NES_MASTER_RGB[quantise(parseCssColour(MAZE_COLOURS.pullLive))], abgr = (0xFF000000 | ((rgb & 0xFF) << 16) | (rgb & 0xFF00) | (rgb >> 16)) >>> 0;
    const said = {};
    for (const view of ['js', 'nes']) {
        await withView(tc, view, async () => {
            await loadFresh(tc, rules, `nes-maze-pull-${view}`);
            const up = await tc.pollForCondition(() => !!getPanelInstance()?._nesView === (view === 'nes') && placeIn(getPanelInstance()) === '1,1',
                `${view}: the player stands on 1,1`, 30000, 50);
            tc.reportCondition(`${view}: the view is up, the goal unchecked`, !!up && !checkedSet(snapshotOf(tc)).has(goal));
            if (!up) return;
            // another look can have the dots' colour too: more of it than while they were dark is what counts
            const orange = () => pixelsOf(getPanelInstance()._nesView).filter((v) => v === abgr).length;
            const dark = view === 'nes' ? orange() : 0;
            const places = [];
            const toTheDisc = [[DOWN, '1,2'], [DOWN, '1,3'], [RIGHT, '2,3'], [RIGHT, '3,3']];
            if (!await walkKeys(tc, view, 'without the key the trap pulls nobody', [...toTheDisc, [RIGHT, '4,3'], ...[3, 2, 1].map((x) => [LEFT, `${x},3`])])) return;
            places.push(placeIn(getPanelInstance()));
            if (!await walkKeys(tc, view, 'picks up the key', [[UP, '1,2'], [UP, '1,1'], [RIGHT, '2,1']])) return;
            const held = await tc.pollForCondition(() => Number(snapshotOf(tc)?.inventory?.[SMALL_KEY] ?? 0) === 1
                && (view === 'nes' ? orange() > dark : getPanelInstance().externalInventory?.has(SMALL_KEY)), `${view}: the key counts`, 10000, 50);
            tc.reportCondition(`${view}: the key is held${view === 'nes' ? ' and the dots turned orange' : ''}`, !!held);
            if (!held) return;
            if (!await walkKeys(tc, view, 'the step that passes leaves the player beside the armed trap', [[LEFT, '1,1'], ...toTheDisc])) return;
            if (!await walkKeys(tc, view, 'a wait there ends on the trap', [[' ', '6,3']])) return;
            places.push(placeIn(getPanelInstance()));
            if (!await walkKeys(tc, view, 'goes back and is reeled by a step', [[DOWN, '6,4'], [LEFT, '5,4'], [LEFT, '4,4'], [UP, '6,3']])) return;
            places.push(placeIn(getPanelInstance()));
            if (!await walkKeys(tc, view, 'goes on to the goal', [[DOWN, '6,4'], [RIGHT, '7,4']])) return;
            const told = await tc.pollForCondition(() => checkedSet(snapshotOf(tc)).has(goal), `${view}: the goal is checked`, 10000, 50);
            tc.reportCondition(`${view}: the goal is checked`, !!told);
            said[view] = JSON.stringify([places, [...checkedSet(snapshotOf(tc))].sort()]);
        });
    }
    tc.reportCondition(`both views say the same (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
    return tc.getOverallResult();
}

async function ropeCut(tc) {
    const rgb = NES_MASTER_RGB[quantise(parseCssColour(ROPE_COLOUR))], abgr = (0xFF000000 | ((rgb & 0xFF) << 16) | (rgb & 0xFF00) | (rgb >> 16)) >>> 0;
    const upIn = (view, at) => tc.pollForCondition(() => !!getPanelInstance()?._nesView === (view === 'nes') && placeIn(getPanelInstance()) === at,
        `${view}: the player stands on ${at}`, 30000, 50);
    const event = () => { const s = snapshotOf(tc); return `${checkedSet(s).has(ROPE_EVENT)} ${Number(s?.inventory?.[ROPE_EVENT] ?? 0)}`; };
    /** In the NES view: how much of the screen has the rope's colour. */
    const drawn = () => pixelsOf(getPanelInstance()._nesView).filter((v) => v === abgr).length;
    const through = [[RIGHT, '2,1'], [RIGHT, '3,1'], [RIGHT, '4,1'], [RIGHT, '5,1']];
    const out = [RIGHT, '2,1'], aside = [LEFT, '1,1']; // the hall: in on its exit's cell, off it, and the next step goes back
    const fromExit = [[LEFT, '5,1'], [LEFT, '4,1'], [LEFT, '3,1']];
    const said = {};
    for (const [first, second] of [['nes', 'js'], ['js', 'nes']]) {
        await withView(tc, first, async () => {
            await loadFresh(tc, ropeAndHall(), `nes-maze-rope-${first}`);
            const up = await upIn(first, '1,1');
            tc.reportCondition(`${first}: the view is up, the rope's event not made`, !!up && event() === 'false 0');
            if (!up) return;
            if (!await walkKeys(tc, first, 'picks up the spear and goes to the rope', through.slice(0, 2))) return;
            const hasSpear = () => { const p = getPanelInstance(), s = p._nesView?.session; return s ? s.given.get(s.tables.itemId.get(SPEAR)) === 1 : p.externalInventory?.has(SPEAR); };
            if (!await tc.pollForCondition(hasSpear, `${first}: the spear has arrived`, 10000, 50)) return;
            await pressRefused(tc, RIGHT);
            tc.assertEqual(`${first}: the rope is in the way`, '3,1', placeIn(getPanelInstance()));
            const whole = first === 'nes' ? drawn() : 0;
            await strikeWith(tc, 'spear', 'x');
            const told = await tc.pollForCondition(() => event() === 'true 1', `${first}: the cut is told`, 10000, 50);
            tc.reportCondition(`${first}: the cut is the rope's event (${event()})`, !!told);
            if (first === 'nes') {
                const gone = await tc.pollForCondition(() => drawn() < whole, 'the rope is gone from the NES screen', 5000, 50);
                tc.reportCondition(`nes: the rope is gone from the screen (${whole} px, now ${drawn()})`, !!gone);
            }
            if (!await walkKeys(tc, first, 'walks through it and leaves by the exit', [...through.slice(2), out])) return;
            if (!await walkKeys(tc, first, 'comes back: the rope is still cut', [aside, [RIGHT, '6,1'], ...fromExit, ...through.slice(2), out, aside])) return;
            // the other view from the next region load on: on the exit's cell, a new console too (S19)
            await settingsManager.updateSetting(MAZE_VIEW_SETTING, second, { persist: false });
            getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: RIGHT, bubbles: true }));
            const other = await upIn(second, '6,1');
            getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: RIGHT, bubbles: true }));
            await padReleased(tc, getPanelInstance());
            tc.reportCondition(`${first} to ${second}: the other view is up`, !!other);
            if (!other) return;
            if (!await walkKeys(tc, second, 'the rope is cut in the other view too', fromExit)) return;
            await tc.stateManager.pingWorker('after-rope', 5000);
            tc.assertEqual(`${first}, then ${second}: the event was made once`, 'true 1', event());
            said[first] = JSON.stringify([...checkedSet(snapshotOf(tc))].sort());
        });
    }
    tc.reportCondition(`the AP state is the same both ways round (${said.nes}; ${said.js})`, !!said.js && said.js === said.nes);
    return tc.getOverallResult();
}

/** A region of another bank and another art set than the start's, with a plain step from its own entrance: `{ name, at, key, to }`. */
function roomElsewhere(rules, built) {
    const t = unpackWorld(built.packed.bytes), nothing = new Uint8Array(256), startRoom = t.rooms[arrive(t, built.manifest.start_entrance).room - 1];
    for (const [name, id] of built.packed.ids.regions) {
        const room = t.rooms[id - 1], own = rules.preset_sidecars['1'][name]?.playable_payload?.entrance;
        if (!own || room.bank === startRoom.bank || room.artSet === startRoom.artSet) continue;
        for (let e = 1; e <= t.entranceCount; e++) {
            if (t.entranceRoom[e] !== id) continue;
            const from = arrive(t, e);
            if (from.x !== own.x || from.y !== own.y) continue;
            for (let dir = 0; dir < 4; dir++) {
                const to = stepPacked(t, from, dir, nothing);
                if (to && !to.exit && !to.cross && !to.loc && !to.opens.length && (to.x !== from.x || to.y !== from.y)) {
                    return { name, at: `${own.x},${own.y}`, key: KEY_OF[dir], to: `${to.x},${to.y}`, room, startRoom };
                }
            }
        }
    }
    return null;
}

async function seedlingWorld(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const { moveToRegion } = await import('../../omsiSubstrateWrapper/test-helpers.js');
    const gs = getGameStateSingleton();
    await withView(tc, 'nes', async () => {
        const rules = await loadFresh(tc, SEEDLING_WORLD, 'nes-maze-seedling-world');
        const panel = await nesViewFor(tc, rules.game_name);
        const { built } = panel?._nesView?.rom ?? {}, tables = built && unpackWorld(built.packed.bytes);
        tc.reportCondition(`view = nes builds the whole Seedling maze world (${built?.packed.sizes.banks} data banks, ${tables?.art.sets.length} art sets)`,
            built?.packed.sizes.banks > 1 && tables?.art.sets.length > 1);
        if (!built) return;
        const to = roomElsewhere(rules, built);
        tc.reportCondition(`⛓ premise: a region in another bank and another art set (${to?.name}: ${to?.startRoom.bank} > ${to?.room.bank}, ${to?.startRoom.artSet} > ${to?.room.artSet})`, !!to);
        const playing = await tc.pollForCondition(() => placeIn(panel) !== null, 'the ROM is PLAYING and takes input', 20000, 50);
        tc.reportCondition(`it plays, in ${panel._nesView.session.region()}`, !!playing);
        if (!to || !playing) return;
        const loaded = romLoadsRoom(tc, panel, 'moved into that region');
        moveToRegion(to.name, gs.getCurrentRegion());
        if (!await loaded()) return;
        const agreed = await tc.pollForCondition(() => gs.getCurrentRegion() === to.name && panel.currentRegionId === to.name
            && panel._nesView?.session?.region() === to.name && placeIn(panel) === to.at, 'app, panel and console agree', 10000, 50);
        tc.reportCondition(`app, panel and console are in ${to.name} at ${to.at} (${gs.getCurrentRegion()}, ${panel.currentRegionId}, ${panel._nesView?.session?.region()} ${placeIn(panel)})`, !!agreed);
        if (!agreed) return;
        const abgrOf = (nes) => { const c = NES_MASTER_RGB[nes & 0x3F]; return (0xFF000000 | ((c & 0xFF) << 16) | (c & 0xFF00) | (c >> 16)) >>> 0; };
        const { sets } = tables.art, own = new Set([...sets[to.room.artSet].palettes, ...sets[to.room.artSet].armedPalettes].map(abgrOf));
        const strange = () => {
            const px = pixelsOf(panel._nesView), out = new Set();
            for (let y = PICTURE.y0; y < PICTURE.y1; y++) for (let x = PICTURE.x0; x < PICTURE.x1; x++) if (!own.has(px[y * 256 + x])) out.add(px[y * 256 + x]);
            return out.size;
        };
        const coloured = await tc.pollForCondition(() => strange() === 0, 'the picture has the colours of the room\'s art set', 5000, 50);
        tc.reportCondition(`every colour on the screen is of that room's art set (${strange()} are not)`, !!coloured);
        await walkKeys(tc, 'nes', 'a step in that room', [[to.key, to.to]]);
    });
    return tc.getOverallResult();
}

async function followsThePlayer(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const { moveToRegion } = await import('../../omsiSubstrateWrapper/test-helpers.js');
    const gs = getGameStateSingleton();
    const rules = crossGateRules(), rooms = rules.preset_sidecars['1'];
    rooms.A.playable_payload.blocks = [{ x: 3, y: 1 }]; // pushed on by a step inside A
    const cell = ({ x, y }) => `${x},${y}`;
    await withView(tc, 'nes', async () => {
        await loadFresh(tc, rules, 'nes-maze-follows-the-player');
        const panel = await nesViewFor(tc, rules.game_name);
        const start = cell(rooms.A.playable_payload.entrance);
        const up = panel && await tc.pollForCondition(() => placeIn(panel) === start, 'the player stands on the start', 20000, 50);
        tc.reportCondition('the NES view is up', !!up);
        if (!up) return;
        const where = () => `app ${gs.getCurrentRegion()}, panel ${panel.currentRegionId} ${cell(panel.state.player_pos)}, console ${panel._nesView?.session?.region()} ${placeIn(panel)}`;
        const move = async (what, args, region, at) => {
            const loaded = romLoadsRoom(tc, panel, what);
            moveToRegion(...args);
            const ready = await loaded();
            return await agreed(what, region, at) && ready;
        };
        const agreed = async (what, region, at) => {
            const ok = await tc.pollForCondition(() => gs.getCurrentRegion() === region && panel.currentRegionId === region
                && panel._nesView?.session?.region() === region && placeIn(panel) === at && cell(panel.state.player_pos) === at, what, 10000, 50);
            tc.reportCondition(`${what}: app, panel and console are in ${region} at ${at} (${where()})`, !!ok);
            return !!ok;
        };
        const before = blocksIn(panel);
        if (!await walkKeys(tc, 'nes', 'pushes the block', [[RIGHT, '2,1'], [RIGHT, '3,1']])) return;
        tc.reportCondition(`the block has moved (${before} / ${blocksIn(panel)})`, blocksIn(panel) !== before);
        if (!await move('moved into the room the console is in', ['A', 'Menu', 'GameStart'], 'A', start)) return;
        const back = await tc.pollForCondition(() => blocksIn(panel) === before, 'the block is back', 5000, 50);
        tc.reportCondition('it is a fresh room: the block is back', !!back);

        if (!await move('moved into another room, no exit named', ['Out', 'A'], 'Out', cell(rooms.Out.playable_payload.entrance))) return;

        const { dispatcher } = panel.apis, { publish } = dispatcher;
        const moves = [];
        dispatcher.publish = function (event, data, ...rest) {
            if (event === 'user:regionMove') moves.push(`${data.sourceRegion} > ${data.targetRegion} by ${data.exitName}`);
            return publish.call(this, event, data, ...rest);
        };
        try {
            const door = cell(rooms.A.playable_payload.exits[0]);
            if (!await walkKeys(tc, 'nes', 'leaves by the exit', [[LEFT, door]])) return;
            await agreed('after the console\'s own exit', 'B', door);
            await tc.pollForCondition(() => false, 'half a second for a second move', 500, 100);
            tc.assertEqual('one move is published, from the room the console was in', JSON.stringify(['Out > B by Out -> B']), JSON.stringify(moves));
        } finally {
            dispatcher.publish = publish;
        }
    });
    return tc.getOverallResult();
}

async function appGoesWithTheConsole(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const { moveToRegion } = await import('../../omsiSubstrateWrapper/test-helpers.js');
    const gs = getGameStateSingleton();
    const rules = crossGateRules(), rooms = rules.preset_sidecars['1'];
    const cell = ({ x, y }) => `${x},${y}`;
    const [start, outStart, door] = [rooms.A.playable_payload.entrance, rooms.Out.playable_payload.entrance, rooms.A.playable_payload.exits[0]].map(cell);
    await withView(tc, 'nes', async () => {
        await loadFresh(tc, rules, 'nes-maze-app-goes-with-the-console');
        const panel = await nesViewFor(tc, rules.game_name);
        const up = panel && await tc.pollForCondition(() => placeIn(panel) === start, 'the player stands on the start', 20000, 50);
        tc.reportCondition('the NES view is up', !!up);
        if (!up) return;
        const view = panel._nesView;
        const agreed = async (what, region, at) => {
            const ok = await tc.pollForCondition(() => !view.building && gs.getCurrentRegion() === region && panel.currentRegionId === region
                && view.session?.region() === region && placeIn(panel) === at, what, 20000, 50);
            tc.reportCondition(`${what}: app, panel and console are in ${region}, the console at ${at} (app ${gs.getCurrentRegion()}, `
                + `panel ${panel.currentRegionId}, console ${view.session?.region()} ${placeIn(panel)})`, !!ok);
            return !!ok;
        };
        const toOut = async (what, from) => {
            const loaded = romLoadsRoom(tc, panel, what);
            moveToRegion('Out', from);
            const ready = await loaded();
            return await agreed(what, 'Out', outStart) && ready;
        };
        const { dispatcher } = panel.apis, { publish } = dispatcher;
        const moves = [];
        dispatcher.publish = function (event, data, ...rest) {
            if (event === 'user:regionMove') moves.push(`${data.sourceRegion} > ${data.targetRegion} by ${data.exitName}`);
            return publish.call(this, event, data, ...rest);
        };
        /** Press a button of the NES view: the console goes to `region`, and the app is moved there by `told`. */
        const press = async (what, button, region, at, told) => {
            moves.length = 0;
            button.click();
            if (!await agreed(what, region, at)) return false;
            await tc.pollForCondition(() => false, 'half a second for a second move', 500, 100);
            tc.assertEqual(`${what}: the moves the app hears`, JSON.stringify(told), JSON.stringify(moves));
            return true;
        };
        const walks = [];
        const heard = (data) => walks.push(data);
        tc.eventBus.subscribe(PLAYBACK_WALK_FAILED_EVENT, heard, 'tests');
        try {
            if (!await toOut('moved into another room', 'A')) return;
            view.saveButton.click();
            tc.reportCondition('a state is saved there', !!view.saved);
            if (!await walkKeys(tc, 'nes', 'leaves by the exit', [[LEFT, door]])) return;
            if (!await agreed('after the exit', 'B', door)) return;
            if (!await press('Load state', view.loadButton, 'Out', outStart, ['B > Out by null'])) return;
            if (!await press('Reset', view.resetButton, 'A', start, ['Out > A by null'])) return;
            if (!await toOut('moved away again', 'A')) return;
            const old = view.session;
            if (!await press('Build ROM', view.buildButton, 'Out', outStart, [])) return;
            tc.reportCondition('it is a new console', view.session !== old);

            moves.length = 0;
            const bot = panel.getPlaybackController();
            bot.walkTo({ kind: 'exit', name: 'Out -> B' });
            bot.play(20);
            if (!await agreed('the bot leaves by the exit', 'B', door)) return;
            tc.assertEqual('by one move, and it was told of no failure', JSON.stringify([['Out > B by Out -> B'], []]), JSON.stringify([moves, walks.map((d) => d.reason)]));
        } finally {
            dispatcher.publish = publish;
            tc.eventBus.unsubscribe(PLAYBACK_WALK_FAILED_EVENT, heard, 'tests');
        }
    });
    return tc.getOverallResult();
}

/** The Playback Bot's walk through the same rooms in both views: a split level, a check, two exits. */
async function botPlays(tc) {
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton(), rules = crossGateRules(), said = {};
    const LEGS = [['location', ITEM_LOCATION, 'B'], ['exit', 'B -> Out', 'Out'], ['exit', 'Out -> B', 'B']];
    for (const view of ['js', 'nes']) {
        await withView(tc, view, async () => {
            await loadFresh(tc, rules, `nes-maze-bot-plays-${view}`);
            const start = rules.preset_sidecars['1'].A.playable_payload.entrance;
            const up = await tc.pollForCondition(() => !!getPanelInstance()?._nesView === (view === 'nes') && placeIn(getPanelInstance()) === `${start.x},${start.y}`,
                `${view}: the player stands on the start`, 30000, 50);
            tc.reportCondition(`${view}: the view is up`, !!up);
            if (!up) return;
            const panel = getPanelInstance(), bot = panel.getPlaybackController(), button = panel._nesView?.buildButton;
            const { dispatcher } = panel.apis, { publish } = dispatcher, told = [], failed = [];
            const heard = (d) => failed.push(d.reason);
            dispatcher.publish = function (event, data, ...rest) {
                if (event === 'user:regionMove') told.push(`${data.sourceRegion} > ${data.targetRegion} by ${data.exitName}`);
                if (event.endsWith(':locationCheck')) told.push(`check ${data.locationName}`);
                return publish.call(this, event, data, ...rest);
            };
            tc.eventBus.subscribe(PLAYBACK_WALK_FAILED_EVENT, heard, 'tests');
            try {
                for (const [kind, name, region] of LEGS) {
                    const free = button?.disabled;
                    bot.walkTo({ kind, name });
                    bot.play(10);
                    if (button) {
                        const off = await tc.pollForCondition(() => button.disabled, `nes: Build ROM is off on the way to ${name}`, 5000, 10);
                        tc.reportCondition(`nes: Build ROM works before the walk to ${name}, and not during it`, free === false && !!off);
                    }
                    const there = await tc.pollForCondition(() => gs.getCurrentRegion() === region && !panel._visualizer.getState().target && !panel._visualizer.isPlayingRom()
                        && placeIn(panel) !== null && (kind !== 'location' || checkedSet(snapshotOf(tc)).has(name)), `${view}: the bot is at ${name}`, 20000, 20);
                    tc.reportCondition(`${view}: the bot is at ${name} (${gs.getCurrentRegion()} ${placeIn(panel)}; ${failed.join(' / ') || 'no failure'})`, !!there);
                    if (!there) return;
                    bot.stop();
                    if (button) tc.reportCondition('nes: Build ROM works again', !!await tc.pollForCondition(() => !button.disabled, 'nes: Build ROM is on', 5000, 20));
                    told.push(`at ${placeIn(panel)}`);
                }
                tc.reportCondition(`${view}: no failure was told (${failed.join(' / ')})`, failed.length === 0);
                said[view] = JSON.stringify([told, [...checkedSet(snapshotOf(tc))].sort()]);
            } finally {
                bot.stop();
                dispatcher.publish = publish;
                tc.eventBus.unsubscribe(PLAYBACK_WALK_FAILED_EVENT, heard, 'tests');
            }
        });
    }
    tc.reportCondition(`both views say the same (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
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
    ['nes-maze-runtime-chooser', 'Maze Runtime chooser: in both views; a pick shows the notice and switches at the next region load', runtimeChooser,
        'JS view: Runtime is the first section under the status line; picking NES shows the starts notice without switching, the next load switches; '
        + 'NES view: picking JS shows the ends notice without switching, the next load brings the JS view back.'],
    ['nes-maze-nes-layout', 'Maze NES view: the screen first, NES ROM open, Keys and Runtime folded', nesLayout,
        'view = nes: the screen is the panel\'s first child; every other child is a section, NES ROM (open), Keys, Runtime (folded).'],
    ['nes-maze-runtime-notice-settings', 'Maze Runtime notice: a Settings-panel change shows it and switches nothing', runtimeNoticeSettings,
        'view = js: a saved settingsManager write of nes shows the starts notice, the JS view stays; writing js back removes it.'],
    ['nes-maze-scrolling-room', 'Maze NES view: a room bigger than the screen scrolls with the player', scrollingRoom,
        'view = nes; loads seedling_atlas_maze AP_1 and walks its start room with the panel\'s keys until the view has moved both ways: the cell the '
        + 'app reads is the packed stepper\'s after every step, the canvas is the start\'s picture moved by the view\'s move, the player on its cell.'],
    ['nes-maze-opened-stays-open', 'Maze NES view: an opened latch, lock and chest stay open after leaving and coming back', openedStaysOpen,
        'The same presses in the JS view and in the NES view, on a small world made in memory: opens all three, leaves by an exit, comes back and '
        + 'goes through the lock from its far side; the AP state is the same in both views at each point.'],
    ['nes-maze-opened-in-loop-mode', 'Maze NES view: in loop mode, a crossing that opens a chest leaves the AP state the JS view leaves', openedInLoopMode,
        'Loop mode on, the queue parked on a Manual block: the accepted crossing opens a chest; the AP state and the player\'s region equal the JS view\'s.'],
    ['nes-maze-refused-crossing-puts-block-back', 'Maze NES view: a crossing the loop-mode gate refuses leaves the block it would push where it was', refusedCrossing,
        'Loop mode on, nothing parked: the gate refuses a crossing that pushes a block; player and block stand where they were in both views, and with '
        + 'loop mode off the same press crosses and pushes it.'],
    ['nes-maze-refused-exit-changes-nothing', 'Maze NES view: an exit the loop-mode gate refuses changes nothing, as in the JS view', refusedExit,
        'The same presses in both views: an exit whose cell has a chest, a location and a block is refused, and player, facing, block and AP state are '
        + 'as before; one step that crosses and lands on the exit keeps the crossing only; the next accepted press takes the exit with all its checks.'],
    ['nes-maze-remembered-rock-and-chest', 'Maze NES view: a broken rock and an opened chest stay open, in the JS view too', rememberedRockAndChest,
        'On a small world made in memory: breaks two rocks with one strike and opens a chest in one view, finds them open on the next visit and again in '
        + 'the other view, both ways round; the AP state never has them.'],
    ['nes-maze-arrow-trap', 'Maze NES view: an armed arrow trap\'s lane is red and refuses a step, as in the JS view', arrowTrap,
        'The same presses in both views, on a small world made in memory: a block on a button arms the lane (red on the NES screen), the step into it is '
        + 'refused, the block off the button silences it (dark) and the same step is taken, to the goal; places, block and AP state are the same.'],
    ['nes-maze-pull', 'Maze NES view: a trap reels the player onto its cell, by a step and by a wait, as in the JS view', pullTrap,
        'The same presses in both views, on a small world made in memory: without the key the trap pulls nobody (dark dots on the NES screen), with it '
        + '(orange) a passing step arms the trap and a wait ends on its cell, and so does a plain step into its reach; places and AP state are the same.'],
    ['nes-maze-rope', 'Maze NES view: a cut rope opens the way, is told once and stays cut, in the JS view too', ropeCut,
        'On a small world made in memory: a rope refuses the step, a strike cuts it (gone from the NES screen, its event made once), and it is open on the '
        + 'next visit and in the other view after the switch, both ways round.'],
    ['nes-maze-follows-the-player', 'Maze NES view: the console goes where another panel moves the player', followsThePlayer,
        'On a small world made in memory: the app moves the player into the room the console is in (a fresh room, the pushed block back), then into another '
        + 'one with no exit named; app, panel and console agree on region and cell, and the console\'s next exit is one move from the right room.'],
    ['nes-maze-app-goes-with-the-console', 'Maze NES view: after Reset, Load state and Build ROM the app and the console are in the same room', appGoesWithTheConsole,
        'On a small world made in memory: Load state and Reset move the app\'s player to the console\'s room, by one move each; a new ROM starts in the '
        + 'player\'s room; and the Playback Bot walks on from there, out of the exit.'],
    ['nes-maze-bot-plays', 'Maze NES view: the Playback Bot plays the ROM and ends as in the JS view', botPlays,
        'The same three goals in both views, on a small world made in memory: a check across a split level\'s border, an exit, and the exit back. Moves, '
        + 'checks, cells and AP state are the same, each told once; Build ROM is off while the bot walks and on again after.'],
    ['nes-maze-seedling-world', 'Maze NES view: the whole Seedling world is one ROM and plays, also in a room of another bank', seedlingWorld,
        'view = nes; loads seedling_playthrough_maze AP_1: the ROM is built in the browser and plays, the app moves the player into a room of another data '
        + 'bank and art set, app, panel and console agree, the screen has that room\'s colours, and a press takes a step.'],
];
for (const [id, name, testFunction, description] of ROWS) {
    registerTest({ id, name, description, testFunction, category: 'NES Maze view', enabled: false });
}
