/**
 * In-app tests for the Procgen Pipeline panel's own surfaces (substrate chart
 * S4 — the first row whose subject is the pipeline panel itself rather than a
 * hub door into it; the hub-door rows ride `apworldEditorTests.js`).
 *
 * ⛓ THE PICKER IS THE SUBJECT, THE MODULE THE ORACLE: every expectation is
 * `substrateRegistry.getAll()` and `cardText(cardOf(entry, capabilityRows(…)))`
 * computed HERE at run time, never typed — an earlier row may register an
 * extra entry, and a pinned list would then be a claim about that row.
 *
 * ⛓ ⚖ THE ROW SETS ITS OWN STATE AND PUTS IT BACK: it opens the Scenario Pool
 * section if the reader collapsed it, adds one substrate through the row's own
 * click and removes it through the selected row's own ×, then asserts the
 * active dict is what it found; the section's collapse state is restored.
 */

import { registerTest } from '../testRegistry.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { capabilityRows, cardOf, cardText } from '../../procgenCore/substrateCapabilities.js';
/** ⛓ The lab door's host registry and the SET arm's envelope — the hub row's
 *  (`apworldEditorTests.js`) stub-host recipe, for the same reasons. */
import {
    createPageLabTransport, labPanelInstances, openLabRoomEditor, registerLabPanelInstance, unregisterLabPanelInstance,
} from '../../procgenLab/labRoomEditor.js';
import { leftWithoutCloseText, loadRefusedText, notOpenedText } from '../../procgenLab/labOpeningTexts.js';
import { makeSetRecordEnvelope } from '../../procgenCore/labRoomEnvelope.js';
import { stubOpening } from '../labStubPage.js';
import appEventBus from '../../../app/core/eventBus.js';
import {
    browserPackIo, declaredDefaultContentPacks, defaultContentPreloadCalls, preloadedDefaultContentPacks,
} from '../../procgenPipeline/worldContent.js';
import { prepareRunFromState, runPresetHeadless } from '../../procgenPipeline/presetRun.js';
import { pushLayoutEdit } from '../../procgenPipeline/layoutEdits.js';
import {
    invalidateSphereFrom, newEnvelope, runToStep, serializeEnvelope, SPHERE_EDIT_BINDING,
} from '../../procgenPipeline/sphereSteps.js';
import { loadServedLibrary } from '../../procgenPipeline/regionLibraryLoader.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance as mazePanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { INPUT_N, INPUT_S, INPUT_E, INPUT_W, getExitAt, step } from '../../mazeRoom/mazeRoomEngine.js';
import { getPanelInstance as bounceEditorInstance } from '../../bounceRegionEditor/index.js';

const PANEL_SELECTOR = '.procgen-pipeline-panel';
const SCENARIO_SECTION = 'scenario';

/** The row's visible NAME: the label text before the muted id. */
const shownLabel = (nameEl) => [...(nameEl?.childNodes ?? [])]
    .filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('').trim();

/**
 * ⛓ ⚖ region-editor-launch Q1 — CLOSE every real maze lab the way its tab's ×
 * does (Golden Layout's own `remove()` on the item), so the row presses Edit ▸
 * with NO maze lab on screen. Answers how many it closed.
 */
function closeRealLabs(page) {
    const items = window.goldenLayoutInstance?.getAllContentItems?.() ?? [];
    let closed = 0;
    for (const p of labPanelInstances().filter((x) => x.substrate === page)) {
        const item = items.find((it) => it.isComponent && it.container === p.container);
        if (item) { item.remove(); closed += 1; }
    }
    return closed;
}

const tabOf = (componentType) => (window.goldenLayoutInstance?.getAllContentItems?.() ?? [])
    .find((it) => it.isComponent && it.componentType === componentType) ?? null;
const moduleEnabled = (moduleId) => window.moduleManagerApi?.getAllModuleStates?.()?.[moduleId]?.enabled === true;

async function procgenPipelineSubstrateRowsShowLabelAndCard(testController) {
    testController.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
    const panel = await testController.pollForValue(
        () => document.querySelector(PANEL_SELECTOR)?.__panel ?? null,
        'the Procgen Pipeline panel', 8000, 50);
    testController.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
    if (!panel) return testController.getOverallResult();

    const wasCollapsed = panel.collapsedSections.has(SCENARIO_SECTION);
    const dictBefore = JSON.stringify(panel._activeSubstrateDict());
    const root = () => document.querySelector(PANEL_SELECTOR);
    try {
        if (wasCollapsed) {
            panel.collapsedSections.delete(SCENARIO_SECTION);
            panel.render();
        }
        const entries = substrateRegistry.getAll();
        const rows = capabilityRows(entries);
        const card = (id) => {
            const e = substrateRegistry.get(id);
            return e ? cardText(cardOf(e, rows)) : null;
        };

        /* ── (1) the "Substrates (click to add)" rows ── */
        const libRows = [...root().querySelectorAll('.procgen-pipeline-library-row-substrate')];
        testController.assertEqual('one library row per live registry entry, in its order',
            JSON.stringify(entries.map((e) => e.id)), JSON.stringify(libRows.map((r) => r.dataset.substrateId)));
        const bad = [];
        for (const r of libRows) {
            const id = r.dataset.substrateId;
            const entry = substrateRegistry.get(id);
            const name = r.querySelector('.procgen-pipeline-library-name');
            const small = name?.querySelector('.procgen-pipeline-substrate-id');
            if (shownLabel(name) !== (entry.label ?? id)) bad.push(`${id}: shows "${shownLabel(name)}"`);
            if (entry.label && entry.label !== id && small?.textContent !== id) bad.push(`${id}: no muted id`);
            if (r.title !== card(id)) bad.push(`${id}: title is not its card`);
        }
        testController.reportCondition(`⛓⛓ every library row shows its entry's label (id muted after it) and hovers its card (${bad.join('; ') || 'all'})`,
            bad.length === 0 && libRows.length > 0);
        testController.reportCondition('⛓ non-vacuity: some label differs from its id',
            entries.some((e) => (e.label ?? e.id) !== e.id));

        /* ── the selected rows: add one through its row, read it, remove it through its × ── */
        const dict = panel._activeSubstrateDict();
        const pick = entries.find((e) => !Object.prototype.hasOwnProperty.call(dict, e.id));
        testController.reportCondition(`⛓ premise: an entry not yet selected (${pick?.id})`, !!pick);
        if (pick) {
            root().querySelector(`.procgen-pipeline-library-row-substrate[data-substrate-id="${CSS.escape(pick.id)}"]`)?.click();
            const selected = await testController.pollForValue(
                () => root()?.querySelector(`.procgen-pipeline-selected-row[data-substrate-id="${CSS.escape(pick.id)}"]`) ?? null,
                `the selected row for \`${pick.id}\``, 5000, 50);
            testController.reportCondition(`⛓ the click stores the id \`${pick.id}\` in the active dict`,
                Object.prototype.hasOwnProperty.call(panel._activeSubstrateDict(), pick.id));
            const name = selected?.querySelector('.procgen-pipeline-selected-name');
            testController.assertEqual('the selected row shows the label', String(pick.label ?? pick.id), shownLabel(name));
            testController.assertEqual('…and hovers its card', String(card(pick.id)), String(name?.title));
            selected?.querySelector('.procgen-pipeline-btn-small')?.click();
            const gone = await testController.pollForCondition(
                () => !root()?.querySelector(`.procgen-pipeline-selected-row[data-substrate-id="${CSS.escape(pick.id)}"]`),
                `the selected row for \`${pick.id}\` removed by its ×`, 5000, 50);
            testController.reportCondition('its × removes it', gone);
        }

        /* ── (2) the sphere per-region override select — the panel's own row method ── */
        const ids = panel._sphereCapableSubstrates();
        testController.reportCondition(`⛓ premise: sphere-capable substrates exist (${ids.length})`, ids.length > 0);
        const chosen = ids[ids.length - 1];
        const row = panel._renderRegionEditRow({ index: 0, wave: 1, items: [], substrate: chosen }, { substrate: chosen });
        const sel = row.querySelector('.procgen-pipeline-region-substrate');
        testController.assertEqual('⛓ the override options\' VALUES are the sphere-capable ids (unchanged)',
            JSON.stringify(ids), JSON.stringify([...sel.options].map((o) => o.value)));
        const badSel = [...sel.options].filter((o) => o.textContent !== (substrateRegistry.get(o.value)?.label ?? o.value)
            || o.title !== card(o.value)).map((o) => o.value);
        testController.reportCondition(`⛓⛓ every override option shows its entry's label and hovers its card (${badSel.join(', ') || 'all'})`,
            badSel.length === 0);
        testController.assertEqual(`the select's value is the chosen id \`${chosen}\``, chosen, sel.value);
        testController.reportCondition('the select\'s title leads with the chosen substrate\'s card',
            sel.title.startsWith(`${card(chosen)}\n\n`));
        /* an id no entry registers (a stale document) still reads as the bare id */
        const stale = '__s4_unregistered__';
        const staleSel = panel._renderRegionEditRow({ index: 0, wave: 1, items: [], substrate: stale }, { substrate: stale })
            .querySelector('.procgen-pipeline-region-substrate');
        const staleOpt = [...staleSel.options].find((o) => o.value === stale);
        testController.reportCondition('an unregistered id is offered as itself, with no card',
            staleOpt?.textContent === stale && !staleOpt.title && !staleSel.title.includes('\n\n'));
    } finally {
        if (wasCollapsed && !panel.collapsedSections.has(SCENARIO_SECTION)) {
            panel.collapsedSections.add(SCENARIO_SECTION);
            panel.render();
        }
        testController.assertEqual('the active substrate dict is what the row found', dictBefore,
            JSON.stringify(panel._activeSubstrateDict()));
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-substrate-rows-show-label-and-card',
    name: 'Procgen Pipeline: the substrate rows and the sphere override select show each entry\'s label and hover its capability card',
    description: 'SUBSTRATE CHART S4. Every "Substrates (click to add)" row, a selected row (added and removed '
               + 'through the product\'s own click and ×) and every option of the sphere per-region override '
               + 'show the live registry entry\'s label and carry cardText(cardOf(entry, capabilityRows(getAll()))) '
               + 'as the hover, computed in the row; what is stored stays the id. The module is the oracle, the '
               + 'picker the subject.',
    testFunction: procgenPipelineSubstrateRowsShowLabelAndCard,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓ CONTENT SETS C4 — **THE BOOT PRELOADED THE DEFAULT CONTENT PACKS.** The
 * synchronous builders (the pipeline panel's re-roll, the APWorld editor's
 * regenerate) read the default packs the substrates declare from a process-level
 * cache, which `app/initialization/index.js` fills before any of them can
 * generate. The row reads the module the boot called: it was called (at least
 * once), and every pack the live registry's entries declare is in the cache.
 * The same row in the bundled boot proves the bundle runs the call too.
 */
async function procgenPipelineBootPreloadedDefaultContent(testController) {
    const calls = defaultContentPreloadCalls();
    testController.reportCondition(`the boot awaited preloadDefaultContent (${calls} call(s) in this page)`, calls >= 1);
    const declared = declaredDefaultContentPacks();
    const preloaded = preloadedDefaultContentPacks();
    const missing = declared.filter((id) => !preloaded.includes(id));
    testController.reportCondition(`every default pack the registry declares is preloaded (declared [${declared.join(', ')}], `
        + `preloaded [${preloaded.join(', ')}], missing [${missing.join(', ')}])`, missing.length === 0);
    return testController.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-boot-preloaded-default-content',
    name: 'Procgen Pipeline: the boot preloaded the default content packs the substrates declare',
    description: 'CONTENT SETS C4. app/initialization/index.js awaits worldContent.preloadDefaultContent after the '
               + 'modules register and before anything can generate; the row asserts the call happened in this page '
               + 'and every pack the registry declares as a defaultContentPack is in the cache.',
    testFunction: procgenPipelineBootPreloadedDefaultContent,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓⛓ **Edit ▸ ON A MAZE REGION OPENS THE LAB AND ITS SAVE REACHES THE WORLD.**
 *
 * Before 2026-10-18 the pipeline handed the maze's LAB door `{region,
 * contract}`, the door refused it (it takes a SET document), and the refusal
 * went to nobody: the button did nothing. The row drives the whole route:
 * preset "Maze demo (sphere growth)" → Run all → the region row's own Edit ▸ →
 * the door is handed a one-entry region library and asks for room 0 → close
 * UNEDITED → Run all → the compiled rules.json is byte-identical → Edit ▸
 * again, take the room's obstacles out, close → the grid region lost them →
 * Run all → the compiled world moved. And with NO maze lab on screen, Edit ▸
 * opens one (⚖ region-editor-launch Q1).
 *
 * ⛔ NO IFRAME IS WAITED ON — the host is a panel-shaped stub and the row
 * publishes the page's three phases itself (`apworldEditOpensTheLabDoorAndItsSaveIsOneOp`
 * measured why: a live page and a synthetic one cannot both author them). Real
 * maze lab instances are stood aside for the row and put back in `finally`.
 */
async function procgenPipelineMazeEditRoundTrip(testController) {
    const PRESET = 'shipped:maze-sphere-demo';
    let restore = null;
    let host = null;
    try {
        testController.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        const panel = await testController.pollForValue(
            () => document.querySelector(PANEL_SELECTOR)?.__panel ?? null,
            'the Procgen Pipeline panel', 8000, 50);
        testController.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return testController.getOverallResult();

        const runAll = async (label) => {
            await panel._runGeneration();
            return testController.pollForValue(
                () => panel._stepState?.compile?.rulesJson ?? null, label, 60000, 100);
        };
        panel._applyPreset(PRESET);
        testController.assertEqual('the preset is applied', PRESET, String(panel.activePresetId));
        const before = await runAll('the preset world compiled');
        testController.reportCondition('Run all compiled the world', !!before);
        if (!before) return testController.getOverallResult();
        const grid = panel._stepState.grow.grid;
        const region = [...grid.allRegions()]
            .find((r) => r.substrate === 'maze' && (r.playable_payload?.obstacles?.size ?? 0) > 0);
        testController.reportCondition(`⛓ premise: a maze region holding an obstacle (${region?.region_id})`, !!region);
        if (!region) return testController.getOverallResult();
        // ⛓ The row a person presses is drawn from the grid AS IT IS NOW: a save puts a new region object there, and a room
        //   opened from the old one is given up (leave-lab-without-close, ⚖ the maintainer 2026-12-20)
        const live = () => panel._stepState.grow.grid.getRegion(region.cell);
        const editButton = () => [...panel._renderRegionEditRow(panel._nodeForRegion(live()), live())
            .querySelectorAll('button')].find((b) => b.textContent === 'Edit ▸');

        /* ── (0) ⚖ region-editor-launch Q1: NO maze lab on screen → Edit ▸ OPENS one ── */
        closeRealLabs('maze');
        const gone = await testController.pollForValue(
            () => (labPanelInstances().some((p) => p.substrate === 'maze') ? null : true),
            'every maze lab tab closed', 8000, 50);
        testController.reportCondition('⛓ premise: no maze lab is on screen', !!gone);
        panel.warning = '';
        editButton()?.click();
        const made = await testController.pollForValue(
            () => labPanelInstances().find((p) => p.substrate === 'maze') ?? null,
            'Edit ▸ opened a maze lab', 8000, 50);
        testController.reportCondition('⛓⛓ with no maze lab on screen, Edit ▸ OPENED one', !!made);
        const editing = await testController.pollForValue(
            () => (panel.message?.startsWith('Editing') ? panel.message : null),
            'the panel says the room is open in the lab', 8000, 50);
        testController.reportCondition('…and the room is open there, with no refusal', !!editing && !panel.warning);
        // ⛓ The real lab stays on screen (the layout is put back); for the
        //   round trips it is stood aside behind the stub, as before.
        panel._closeLabRooms();
        const displaced = labPanelInstances().filter((p) => p.substrate === 'maze');
        for (const p of displaced) unregisterLabPanelInstance(p);
        restore = () => { for (const p of displaced) registerLabPanelInstance(p); };

        /* ── the stub host ── */
        const sent = { load: null, navigate: null };
        host = {
            substrate: 'maze',
            iframeId: 'pipeline-maze-edit-stub',
            load: (payload, beside) => { sent.load = payload; sent.beside = beside; sent.state = 'held'; return true; },
            navigate: (search) => { sent.navigate = search; return true; },
            raise: () => true,
            _note: () => {},
        };
        registerLabPanelInstance(host);
        appEventBus.registerPublisher('procgenLab:levelChanged', 'tests');
        const envelope = (room, record) => ({
            substrate: 'maze', iframeId: host.iframeId,
            payload: makeSetRecordEnvelope({ substrate: 'maze', room, record, opening: stubOpening(sent, room) }),
        });
        const session = async (edit) => {
            sent.load = null; sent.navigate = null;
            editButton()?.click();
            const library = await testController.pollForValue(
                () => sent.load ?? null, 'the maze lab was handed a document', 8000, 50);
            if (!library) return false;
            const held = { library, overlay: {} };
            testController.eventBus.publishAs('procgenLab:levelChanged', envelope(null, held), 'tests');
            const search = await testController.pollForValue(
                () => sent.navigate ?? null, 'the door asked for a room', 8000, 50);
            testController.assertEqual('the door asked for room 0 of the SET arm', '?source=set&room=0', String(search));
            testController.eventBus.publishAs('procgenLab:levelChanged', envelope(0, held), 'tests');
            const out = JSON.parse(JSON.stringify(held));
            edit?.(out.library.entries[0].payload);
            testController.eventBus.publishAs('procgenLab:levelChanged', envelope(null, out), 'tests');
            return library;
        };

        /* ── (1) an UNEDITED save moves nothing ── */
        const library = await session(null);
        testController.reportCondition('⛓ the door was handed a ONE-entry region library of this region',
            !!library && library.entries?.length === 1 && library.entries[0].entry_id === region.region_id);
        const savedOnce = await testController.pollForValue(
            () => (panel.message?.startsWith('Saved edits') ? panel.message : null),
            'the save was written back', 8000, 50);
        testController.reportCondition('the close wrote the room back and said so', !!savedOnce);
        testController.reportCondition('…and invalidated 4 Compile', !panel._stepState?.compile);
        const unedited = await runAll('the world recompiled after the unedited save');
        testController.assertEqual('⛓⛓ an unedited Save recompiles to the SAME rules.json',
            JSON.stringify(before), JSON.stringify(unedited));

        /* ── (2) take the obstacles out: the world reflects it ── */
        await session((payload) => { payload.obstacles = []; });
        const savedTwice = await testController.pollForValue(
            () => (panel.message?.startsWith('Saved edits') && !panel._stepState?.compile ? panel.message : null),
            'the edited save was written back', 8000, 50);
        testController.reportCondition('the edited close was written back', !!savedTwice);
        const now = panel._stepState.grow.grid.getRegion(region.cell);
        testController.assertEqual('⛓ the grid region lost its obstacles', '0',
            String(now?.playable_payload?.obstacles?.size));
        const edited = await runAll('the world recompiled after the edit');
        testController.assertEqual('⛓ the sidecar the compile wrote has no obstacles in that region', '0',
            String(edited?.preset_sidecars?.['1']?.[region.region_id]?.playable_payload?.obstacles?.length));
        testController.reportCondition('⛓⛓ …and the compiled world moved',
            !!edited && JSON.stringify(edited) !== JSON.stringify(before));
    } catch (error) {
        testController.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (host) unregisterLabPanelInstance(host);
        restore?.();
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-maze-edit-round-trip',
    name: 'Procgen Pipeline: Edit ▸ on a maze region opens the maze lab (making the tab if none is open), an unedited Save moves nothing, an edit reaches the compiled world',
    description: 'Preset "Maze demo (sphere growth)" → Run all → the region row\'s own Edit ▸. With every maze lab '
               + 'tab closed, Edit ▸ opens one and the room with it (no refusal). With a stub host the door is '
               + 'handed a one-entry region library and asks for room 0; an unedited close recompiles to the same '
               + 'rules.json, and a close with the room\'s obstacles removed reaches the grid and the compiled sidecar.',
    testFunction: procgenPipelineMazeEditRoundTrip,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * A PART THAT THE FINISHED WORLD WOULD LOSE (pipeline-edit-lost-parts, ⚖ the maintainer 2026-12-19), through the REAL maze lab:
 * Edit ▸ on a maze room, a button placed with the lab's own tool, the page's own close: refused with the approved sentence,
 * the room still open. The edit undone, the close goes through and the world compiles as before. Then the SAME lab gets
 * another room from a host that names no destination, and the same edit closes there. Then a button put straight into the
 * room in the grid, as a file from the APWorld Editor brings it: Compile stops and "Save to library ▸" refuses.
 */
async function procgenPipelineMazeEditLostPart(testController) {
    const PRESET = 'shipped:maze-sphere-demo';
    const appUrl = (rel) => new URL(rel, document.baseURI).href;
    let panel = null;
    let library = null;
    try {
        testController.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        panel = await testController.pollForValue(
            () => document.querySelector(PANEL_SELECTOR)?.__panel ?? null, 'the Procgen Pipeline panel', 8000, 50);
        testController.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return testController.getOverallResult();
        const [{ applyEditOp }, { deserializeMazeWorldWithKinds, occupiedWorldCells }, { mazeRegionRoundTrip }] = await Promise.all([
            import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeRoomEditor.js')),
            import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeTileKinds.js')),
            import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeRegionRoundTrip.js')),
        ]);
        library = [...panel.workingLibrary.entries];
        panel._applyPreset(PRESET);
        await panel._runGeneration();
        const before = JSON.stringify(panel._stepState?.compile?.rulesJson ?? null);
        testController.reportCondition('Run all compiled the world', before !== 'null');
        const freeCell = (world) => {
            const used = occupiedWorldCells(world);
            for (let y = 0; y < world.height; y++) for (let x = 0; x < world.width; x++) {
                if (world.tiles[y * world.width + x] === 0 && !used.has(`${x},${y}`)) return { x, y };
            }
            return null;
        };
        const [region, second] = [...panel._stepState.grow.grid.allRegions()]
            .filter((r) => r.substrate === 'maze' && freeCell(r.playable_payload));
        testController.reportCondition(`two maze regions with a free floor cell (${region?.region_id}, ${second?.region_id})`, !!second);
        if (!second) return testController.getOverallResult();
        const at = freeCell(region.playable_payload);
        const why = "can't be used in a generated world: it would lose its buttons.";

        /* ── (1) the real lab ── */
        [...panel._renderRegionEditRow(panel._nodeForRegion(region), region).querySelectorAll('button')]
            .find((b) => b.textContent === 'Edit ▸')?.click();
        const lab = await testController.pollForValue(
            () => labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null, 'the maze lab', 15000, 50);
        const win = () => lab?.iframe?.contentWindow ?? null;
        const el = (id) => lab?.iframe?.contentDocument?.getElementById(id) ?? null;
        const set = () => win()?.__mazeLab?.set ?? null;
        // the round trip stamps the id: `hub-<region>-<hash>`
        const holds = (regionId) => !!set()?.library_id?.startsWith(`hub-${regionId}-`);
        /** The room is open in the lab, and the Button tool puts a button on `cell`. */
        const placeButton = async (regionId, cell, size) => {
            const label = `the maze lab holds ${regionId} open`;
            const isOpen = await testController.pollForCondition(
                () => set()?.openRoom === 0 && holds(regionId) && el('editRoomClose')?.disabled === false,
                label, 60000, 100);
            testController.reportCondition(label, !!isOpen);
            if (!isOpen) return false;
            el('labSetFeatureTools').querySelector('button[data-feature="mechButton"]').click();
            const canvas = el('canvas');
            const box = canvas.getBoundingClientRect();
            canvas.dispatchEvent(new (win().MouseEvent)('click', {
                bubbles: true, clientX: box.left + ((cell.x + 0.5) * box.width) / size.width, clientY: box.top + ((cell.y + 0.5) * box.height) / size.height,
            }));
            const placed = await testController.pollForCondition(
                () => set()?.openRoomOps === 1, `the Button tool placed a button in ${regionId}`, 8000, 50);
            testController.reportCondition(`the Button tool placed a button in ${regionId}`, !!placed);
            return !!placed;
        };
        if (!await placeButton(region.region_id, at, region.playable_payload)) return testController.getOverallResult();
        panel.message = 'nothing written back yet';
        el('editRoomClose').click();
        const said = `Room 0 ("${region.region_id}") was not closed, and your edits are still open. It ${why}`;
        await testController.pollForCondition(() => el('status')?.textContent === said, 'the close is refused', 8000, 50);
        testController.assertEqual('the lab says why the room stays open', said, el('status')?.textContent ?? '');
        testController.assertEqual('the room is still open', 0, set()?.openRoom ?? null);
        testController.assertEqual('…with its edit', 1, set()?.openRoomOps ?? null);
        testController.assertEqual('nothing was written back', 'nothing written back yet', panel.message);
        // an open room's undo is Ctrl+Z on the page; the "UNDO one edit" button belongs to the lab's own level
        lab.iframe.contentDocument.dispatchEvent(new (win().KeyboardEvent)('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
        testController.reportCondition('Ctrl+Z takes the button away', !!await testController.pollForCondition(
            () => set()?.openRoomOps === 0, 'Ctrl+Z takes the button away', 8000, 50));
        el('editRoomClose').click();
        const saved = await testController.pollForCondition(
            () => panel.message?.startsWith('Saved edits') && !panel._stepState?.compile, 'the close was written back', 15000, 50);
        testController.reportCondition('now the close is written back', !!saved);
        await panel._runGeneration();
        testController.assertEqual('the world compiles as before', before, JSON.stringify(panel._stepState?.compile?.rulesJson ?? null));

        /* ── (2) the same lab, another room, from a host that names no destination: the earlier load's does not stick ── */
        const payload = JSON.parse(before).preset_sidecars['1'][second.region_id].playable_payload;
        lab.load(mazeRegionRoundTrip.open({ regionId: second.region_id, payload }).session.record);
        testController.reportCondition(`the lab took ${second.region_id}`, !!await testController.pollForCondition(
            () => holds(second.region_id), `the lab took ${second.region_id}`, 15000, 50));
        lab.navigate('?source=set&room=0');
        if (!await placeButton(second.region_id, freeCell(deserializeMazeWorldWithKinds(payload)), payload)) return testController.getOverallResult();
        el('editRoomClose').click();
        const closed = await testController.pollForCondition(() => set()?.openRoom === null, 'the second room closed', 8000, 50);
        testController.reportCondition(`with no destination the room closes with its button (${el('status')?.textContent})`, !!closed);

        /* ── (3) Compile and "Save to library" ── */
        const live = panel._stepState.grow.grid.getRegion(region.cell);
        const placed = applyEditOp(live.playable_payload, { op: 'setMechButton', ...at, latch: false, signal: null });
        testController.reportCondition('a button stands in the room in the grid', placed.ok);
        panel._captureRegionToLibrary(live);
        testController.assertEqual('"Save to library" refuses', `"${region.region_id}" ${why}`, panel.warning);
        testController.assertEqual('…and files nothing', JSON.stringify(library), JSON.stringify(panel.workingLibrary.entries));
        panel.warning = '';
        panel._invalidateFrom(4);
        await panel._runSphereStepNext();
        testController.assertEqual('4 Compile stops and says why', `ERROR: "${region.region_id}" ${why}`, panel.message);
        testController.reportCondition('…and there is no compiled world', !panel._stepState?.compile);
    } catch (error) {
        testController.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (panel && library) {
            panel.workingLibrary.entries = library;
            panel._saveWorkingLibraryToLocalStorage();
            panel._stepState = null; // the world with the button in it
            panel.message = '';
            panel.warning = '';
            panel.render();
        }
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-maze-edit-lost-part',
    name: 'Procgen Pipeline: a maze room that got a part the finished world would lose stays open in the lab; Compile and Save to library refuse it',
    description: 'Preset "Maze demo (sphere growth)" → Run all → Edit ▸ → the real maze lab: a button, the close refused with the '
               + 'approved sentence, UNDO, the close accepted, the world compiles as before. Then a button in the grid\'s room: '
               + 'Save to library and 4 Compile refuse by name.',
    testFunction: procgenPipelineMazeEditLostPart,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ONLY CLOSE SAVES (leave-lab-without-close, ⚖ the maintainer 2026-12-20), through the REAL maze lab that the pipeline and the
 * APWorld Editor share. While the pipeline's room is open: the lab's own Load does nothing and says so, and the editor's
 * Edit ▸ is refused; CLOSE then still brings the edit to the pipeline. Then the editor's room: the lab's source switched =
 * left, said in the editor, nothing saved. Then another document in the editor: the room is given up, and the lab (told over
 * the app's bus) loads again. ⛔ MUTANTS: `procgenLab:release` unregistered → the last Load stays refused; the save on "no
 * room open" → the source switch writes an edit.
 */
async function procgenPipelineOnlyCloseSaves(testController) {
    const tc = testController;
    const HUB_WORLD = './presets/procgen_maze/AP_1/AP_1_rules.json';
    const HUB = '.apworld-editor-panel';
    let panel = null;
    let lab = null;
    let boot = null;
    try {
        const pack = await (await fetch('./region-libraries/demo-maze-pack.json')).json();
        /* ── the two panels ── */
        const openHub = async (tag) => {
            await tc.loadRulesFromFile(HUB_WORLD);
            await tc.stateManager.pingWorker(tag, 8000);
            tc.eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' });
            return tc.pollForValue(() => {
                const p = document.querySelector(HUB)?.__panel;
                return p?.rulesDoc ? p : null;
            }, 'the APWorld Editor holds a document', 8000, 50);
        };
        const hub = await openHub('only-close-saves');
        tc.reportCondition('the APWorld Editor holds a document', !!hub);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        panel = await tc.pollForValue(() => document.querySelector(PANEL_SELECTOR)?.__panel ?? null, 'the Procgen Pipeline panel', 8000, 50);
        if (!hub || !panel) { tc.reportCondition('both panels are mounted', false); return tc.getOverallResult(); }
        panel._applyPreset('shipped:maze-sphere-demo');
        await panel._runGeneration();
        tc.reportCondition('Run all compiled the world', !!panel._stepState?.compile?.rulesJson);
        // a wall cell inside the room that can become floor without opening the border
        const wallOf = (w) => {
            for (let y = 1; y < w.height - 1; y += 1) for (let x = 1; x < w.width - 1; x += 1) if (w.tiles[y * w.width + x] === 1) return { x, y };
            return null;
        };
        const region = [...panel._stepState.grow.grid.allRegions()].find((r) => r.substrate === 'maze' && wallOf(r.playable_payload));
        const hubRegion = Object.entries(hub.rulesDoc.preset_sidecars[hub.playerId]).find(([, e]) => e.substrate === 'maze')?.[0];
        tc.reportCondition(`premise: a maze region in each panel (${region?.region_id}, ${hubRegion})`, !!region && !!hubRegion);
        if (!region || !hubRegion) return tc.getOverallResult();
        const at = wallOf(region.playable_payload);

        const win = () => lab?.iframe?.contentWindow ?? null;
        const el = (id) => lab?.iframe?.contentDocument?.getElementById(id) ?? null;
        const set = () => win()?.__mazeLab?.set ?? null;
        const opens = async (regionId) => {
            const label = `the maze lab holds ${regionId} open`;
            const ok = await tc.pollForCondition(() => set()?.openRoom === 0 && set().library_id?.startsWith(`hub-${regionId}-`)
                && el('editRoomClose')?.disabled === false, label, 60000, 100);
            tc.reportCondition(label, !!ok);
            return !!ok;
        };
        const says = async (who, read, want) => {
            await tc.pollForCondition(() => read() === want, `${who} says it`, 15000, 50);
            tc.assertEqual(`${who} says`, want, String(read()));
        };
        const hubEdit = () => {
            hub._selectTab('regions');
            const btn = document.querySelector(`${HUB} .apworld-region-block[data-region-name="${hubRegion}"] .apworld-edit-room`);
            tc.reportCondition('the editor offers Edit ▸', !!btn && !btn.disabled);
            btn?.click();
        };
        const pressLoad = () => { el('labSetText').value = JSON.stringify(pack); el('labSetLoad').click(); };

        /* ── (1) the pipeline's room, with one edit ── */
        [...panel._renderRegionEditRow(panel._nodeForRegion(region), region).querySelectorAll('button')].find((b) => b.textContent === 'Edit ▸')?.click();
        lab = await tc.pollForValue(() => labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null, 'the maze lab', 15000, 50);
        boot = win()?.location?.search ?? null;
        if (!await opens(region.region_id)) return tc.getOverallResult();
        el('labSetPalette').querySelector('button[data-type="floor"]').click();
        const box = el('canvas').getBoundingClientRect();
        el('canvas').dispatchEvent(new (win().MouseEvent)('click', {
            bubbles: true, clientX: box.left + ((at.x + 0.5) * box.width) / region.playable_payload.width,
            clientY: box.top + ((at.y + 0.5) * box.height) / region.playable_payload.height,
        }));
        tc.reportCondition('one wall became floor in the room', !!await tc.pollForCondition(() => set()?.openRoomOps === 1, 'one edit', 8000, 50));

        /* ── (2) the lab's own Load ── */
        pressLoad();
        await says('the lab', () => el('labSetLoadNote')?.textContent, loadRefusedText(region.region_id));
        tc.assertEqual('the room is still open with its edit', '0/1', `${set()?.openRoom}/${set()?.openRoomOps}`);

        /* ── (3) the editor's Edit ▸ while it is open ── */
        hubEdit();
        await says('the APWorld Editor', () => hub._opMessage, notOpenedText(hubRegion, 'maze', 'room-open'));
        tc.assertEqual('the room is still the pipeline\'s, with its edit', `true/0/1`,
            `${set()?.library_id?.startsWith(`hub-${region.region_id}-`)}/${set()?.openRoom}/${set()?.openRoomOps}`);
        tc.reportCondition('…and the pipeline still says it is being edited', panel.message.startsWith(`Editing "${region.region_id}"`));

        /* ── (4) CLOSE ── */
        el('editRoomClose').click();
        tc.reportCondition('CLOSE brings it back to the pipeline', !!await tc.pollForCondition(
            () => panel.message?.startsWith(`Saved edits to "${region.region_id}"`), 'the pipeline saved the room', 15000, 50));
        const now = panel._stepState.grow.grid.getRegion(region.cell).playable_payload;
        tc.assertEqual('the edit is in the pipeline\'s world', 0, now.tiles[at.y * now.width + at.x]);

        /* ── (5) the editor's room, left by a source switch ── */
        const doc = JSON.stringify(hub.rulesDoc);
        hubEdit();
        if (!await opens(hubRegion)) return tc.getOverallResult();
        tc.reportCondition('the editor says it is being edited', String(hub._opMessage).startsWith(`Editing "${hubRegion}"`));
        const source = el('source');
        source.value = 'generate';
        source.dispatchEvent(new (win().Event)('change', { bubbles: true }));
        await says('the APWorld Editor', () => hub._opMessage, leftWithoutCloseText(hubRegion));
        tc.reportCondition('nothing was saved', hub.session.ops().length === 0 && JSON.stringify(hub.rulesDoc) === doc);

        /* ── (6) the editor's room again, and then another document there ── */
        hubEdit();
        if (!await opens(hubRegion)) return tc.getOverallResult();
        hub._openSession(JSON.parse(doc), { origin: 'only-close-saves' });
        tc.assertEqual('the APWorld Editor says', leftWithoutCloseText(hubRegion, { reopen: false }), String(hub._opMessage));
        tc.assertEqual('the room stays open in the lab, as its own', 0, set()?.openRoom ?? null);
        const loaded = await tc.pollForCondition(() => {
            if (set()?.library_id === pack.library_id) return true;
            pressLoad();
            return false;
        }, 'the lab\'s Load works again', 15000, 500);
        tc.reportCondition('nobody waits any more, so the lab\'s Load works again', !!loaded);
        tc.reportCondition('…and still nothing was saved', hub.session.ops().length === 0);
    } catch (error) {
        tc.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (panel) {
            panel._closeLabRooms();
            panel._stepState = null;
            panel.message = '';
            panel.warning = '';
            panel.render();
        }
        document.querySelector(HUB)?.__panel?._closeRoomEditor();
        if (lab && boot !== null) lab.navigate(boot || '?source=generate');
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-only-close-saves',
    name: 'Procgen Pipeline and APWorld Editor: only CLOSE saves a room open in the maze lab; everything else says so and writes nothing',
    description: 'The real maze lab, shared by two panels. The pipeline\'s room open with an edit: the lab\'s own Load and the '
               + 'APWorld Editor\'s Edit ▸ are refused with their sentences, and CLOSE still saves the edit. The editor\'s room: '
               + 'the lab\'s source switched, then another document loaded in the editor; nothing is saved and it says so.',
    testFunction: procgenPipelineOnlyCloseSaves,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * "SAVE TO LIBRARY" ON A ROOM OF A NEW WORLD KEEPS ITS RUGS AND PILLARS (⚖ the maintainer 2026-12-22). The world is grown with
 * the furniture pack and the biome "Randomly placed tiles". Both of the panel's buttons are pressed where a person finds them:
 * every maze room's in "Capture to library", and one room's own row. Each entry must hold the tiles and the rugs and pillars of
 * the compiled file, and the world must compile the same afterwards. Then the same with the ledges pack: the ledge
 * is left out, and the panel says so. The person's working library and settings are put back.
 */
async function procgenPipelineSavedRoomKeepsItsRugs(testController) {
    const tc = testController;
    const KEPT = ['mode', 'params', 'scenario', 'substrateMix', 'substrateQuotas', 'substrateMode', 'regionLibraries'];
    let panel = null;
    let before = null;
    try {
        tc.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        panel = await tc.pollForValue(() => document.querySelector(PANEL_SELECTOR)?.__panel ?? null, 'the Procgen Pipeline panel', 8000, 50);
        tc.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return tc.getOverallResult();
        before = {
            library: panel.workingLibrary.entries, collapsed: [...panel.collapsedSections],
            settings: Object.fromEntries(KEPT.map((k) => [k, panel[k]])),
        };
        panel.workingLibrary.entries = [];
        panel._applyPreset('shipped:maze-sphere-demo');
        panel.params = { ...panel.params, exists: ['furniture'], mazeBiome: 'scattered' };
        panel.collapsedSections.clear();
        await panel._runGeneration();
        const compiled = () => panel._stepState?.compile?.rulesJson ?? null;
        tc.reportCondition(`Run all compiled the world (${panel.message})`, !!compiled());
        if (!compiled()) return tc.getOverallResult();
        const document1 = JSON.stringify(compiled());
        const rooms = Object.entries(compiled().preset_sidecars['1']).filter(([, s]) => s.substrate === 'maze');
        const kinds = rooms.flatMap(([, s]) => (s.playable_payload.tileKinds ?? []).map((k) => k.kind));
        tc.reportCondition(`premise: the file has rugs and pillars (${kinds.length} in ${rooms.length} rooms)`,
            kinds.some((k) => k.endsWith('/rug')) && kinds.some((k) => k.endsWith('/pillar')));

        const root = () => document.querySelector(PANEL_SELECTOR);
        const saveIn = (row) => [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Save to library ▸') ?? null;
        const look = (p) => JSON.stringify([p.width, p.height, [...p.tiles], p.tileKinds ?? null]);
        const press = async (id, room, button, where) => {
            tc.reportCondition(`${where}: ${id} has its button`, !!button);
            button?.click();
            const said = await tc.pollForCondition(() => panel.message?.startsWith(`Captured "${id}"`), `${id} is saved`, 5000, 50);
            tc.reportCondition(`${where}: ${id} is saved (${panel.warning || panel.message})`, !!said);
            const entry = panel.workingLibrary.entries.find((e) => e.entry_id === id);
            tc.assertEqual(`${where}: ${id} holds what the finished file holds`, look(room.playable_payload), entry ? look(entry.payload) : 'no entry');
        };
        for (const [id, room] of rooms) {
            const row = [...root().querySelectorAll('.procgen-pipeline-library-capture .procgen-pipeline-library-row')]
                .find((r) => r.textContent.startsWith(`${id} (maze)`));
            await press(id, room, saveIn(row), 'Capture to library');
        }
        /* ── the other button, in the room's own row ── */
        const [id, room] = rooms.find(([, s]) => s.playable_payload.tileKinds?.length);
        panel._removeCapturedEntry(id);
        panel.message = '';
        const { index } = panel._stepState.tree.nodes.find((n) => n.region_id === id); // the row is labelled by it: "#0 w1"
        const own = [...root().querySelectorAll(`.procgen-pipeline-region-substrate[data-index="${index}"]`)].map((sel) => saveIn(sel.parentElement));
        tc.assertEqual('the room has one row of its own', 1, own.length);
        await press(id, room, own[0], 'the room\'s own row');

        panel._invalidateFrom(4);
        await panel._runSphereStepNext();
        tc.reportCondition('the world compiles the same after the saves', JSON.stringify(compiled()) === document1);

        /* ── a room with a ledge: the rugs and pillars stay, the ledge is left out, and the line says so ── */
        panel.workingLibrary.entries = [];
        panel.params = { ...panel.params, exists: ['furniture', 'ledges'] };
        panel._stepState = null;
        await panel._runGeneration();
        const isLedge = (k) => k.kind.endsWith('/ledge');
        const [ledgeId, ledgeRoom] = Object.entries(compiled()?.preset_sidecars['1'] ?? {})
            .find(([, r]) => r.substrate === 'maze' && r.playable_payload.tileKinds?.some(isLedge)) ?? [];
        tc.reportCondition(`premise: a room with a ledge (${ledgeId})`, !!ledgeId);
        if (!ledgeId) return tc.getOverallResult();
        saveIn([...root().querySelectorAll('.procgen-pipeline-library-capture .procgen-pipeline-library-row')]
            .find((r) => r.textContent.startsWith(`${ledgeId} (maze)`)))?.click();
        const line = `Captured "${ledgeId}" → working library (1 entry). Its one-way steps are left out: `
            + 'a room with them can\'t be used in a generated world.';
        await tc.pollForCondition(() => root()?.textContent.includes(line), 'the line is on the panel', 5000, 50);
        tc.reportCondition(`the panel shows the line (${panel.warning || panel.message})`, !!root()?.textContent.includes(line));
        tc.assertEqual('the entry has the room\'s other special tiles', JSON.stringify(ledgeRoom.playable_payload.tileKinds.filter((k) => !isLedge(k))),
            JSON.stringify(panel.workingLibrary.entries[0]?.payload.tileKinds ?? []));
    } catch (error) {
        tc.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (panel && before) {
            panel.workingLibrary.entries = before.library;
            panel._saveWorkingLibraryToLocalStorage();
            Object.assign(panel, before.settings);
            panel.collapsedSections = new Set(before.collapsed);
            panel.result = null;
            panel._stepState = null;
            panel.message = '';
            panel.warning = '';
            panel.render();
        }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-saved-room-keeps-its-rugs',
    name: 'Procgen Pipeline: "Save to library" on a room of a new world keeps the rugs and pillars the finished world has',
    description: 'Maze demo (sphere growth) with the furniture pack and "Randomly placed tiles". Both "Save to library" buttons are '
               + 'clicked; each entry equals the compiled file\'s room (tiles, rugs, pillars), and the world compiles the same afterwards.',
    testFunction: procgenPipelineSavedRoomKeepsItsRugs,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * …AND BOTH LAB PAGES THEMSELVES, each in a frame of this row's own with the real door in front (a lab page as a host does the
 * same): the room opens INSIDE the host's navigate, also the largest one there is; a source switched away and back is `left`, and
 * the room that comes back is the page's own; a second Edit ▸ is refused and the first still saves; a broken document and a
 * room number the document has not are refused, and the page's status line says why; CLOSE hands back the document that was
 * sent, changed by nothing else. The Seedling lab keeps a person's own unsaved set.
 */
async function procgenPipelineLabPagesReportTheOpening(testController) {
    const tc = testController;
    const json = (v) => JSON.stringify(v);
    const appUrl = (rel) => new URL(rel, document.baseURI).href;
    const mount = document.createElement('div');
    mount.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;z-index:9999;background:#fff';
    const style = document.createElement('style');
    style.textContent = '.labRoomFrame{width:100%;height:100%;border:0}';
    mount.append(style);
    document.body.append(mount);
    const frames = [];
    try {
        const [{ buildLevelSet }, { emptyLevel }, { editorVanillaSet }] = await Promise.all([
            import(/* @vite-ignore */ appUrl('./modules/seedlingDemo/levelSetExporter.js')),
            import(/* @vite-ignore */ appUrl('./modules/seedlingDemo/procgenLevel.js')),
            import(/* @vite-ignore */ appUrl('./modules/seedlingDemo/watchSetEditor.js')),
        ]);
        const get = async (rel) => (await fetch(rel)).json();
        const pack = await get('./region-libraries/demo-maze-pack.json');
        const vanilla = editorVanillaSet(await get('./modules/seedlingDemo/fixtures/seedling-vanilla-set.json'),
            await get('./modules/flashPanel/atlases/seedling-map.json')).set;
        const largest = (rooms) => rooms.reduce((best, r, i) => (json(r).length > json(rooms[best]).length ? i : best), 0);
        const LABS = {
            maze: {
                src: './modules/mazeRoom/lab.html?source=set', arm: 'set', doc: pack, big: [pack, largest(pack.entries)],
                broken: { ...pack, entries: [{ entry_id: 'broken' }] }, other: 'generate', back: 'set',
                state: (w) => w.__mazeLab?.set ?? null, rooms: (rec) => rec.library.entries, sent: (d) => d.entries,
            },
            seedling: {
                src: './modules/seedlingDemo/watch.html?source=edit', arm: 'edit',
                doc: buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'only-close-saves', link: true }).set,
                big: [vanilla, largest(vanilla.rooms)], broken: null, other: 'manual', back: 'edit',
                state: (w) => w.__editorEdit?.set ?? null, rooms: (rec) => rec.set.rooms, sent: (d) => d.rooms,
            },
        };
        LABS.seedling.broken = { ...LABS.seedling.doc, content_hash: 'not-its-hash' };

        for (const [page, L] of Object.entries(LABS)) {
            const reports = [];
            const t = createPageLabTransport({ page, src: L.src, mount });
            frames.push(t);
            t.bus.subscribe('procgenLab:stateChanged', (d) => reports.push(d.opening ? `${d.opening.state}${d.opening.reason ? `:${d.opening.reason}` : ''}` : 'null'));
            const win = () => t.iframe.contentWindow;
            const el = (id) => win().document.getElementById(id);
            const press = (doc, room) => {
                const calls = [];
                const handle = openLabRoomEditor({
                    page, arm: L.arm, room, record: structuredClone(doc), bus: t.bus, transport: t,
                    onSave: (record) => calls.push(['save', record]), onLeft: () => calls.push(['left']), onRefused: (why) => calls.push([why]),
                });
                return { handle, calls, names: () => calls.map((c) => c[0]).join() };
            };
            const until = async (what, fn, ms = 30000) => {
                const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, `${page}: ${what}`, ms, 50);
                tc.reportCondition(`${page}: ${what}`, ok);
                return ok;
            };
            const opened = async (what, doc, room) => {
                const p = press(doc, room);
                const ok = await until(`${what}: room ${room} opens`, () => p.handle.isOpen() && L.state(win())?.openRoom === room && !el('editRoomClose').disabled, 60000);
                return ok ? p : null;
            };

            /* CLOSE, unedited: the record is what was sent */
            const a = await opened('a fresh page', L.doc, 1);
            if (!a) continue;
            el('editRoomClose').click();
            await until('CLOSE saves once', () => a.names() === 'save');
            tc.reportCondition(`${page}: the rooms come back as they were sent, with nothing of the opening in the record`,
                json(L.rooms(a.calls[0][1])) === json(L.sent(L.doc)) && !json(a.calls[0][1]).includes('opening-'));

            /* refused: a broken document, a room number it has not */
            for (const [what, doc, room, why] of [['a broken document', L.broken, 0, 'document'], ['a room it has not', L.doc, 99, 'room']]) {
                el('status').textContent = '';
                const p = press(doc, room);
                await until(`${what} is refused (${why})`, () => p.names() === why);
                await until(`${what}: the status line says why`, () => el('status').textContent.trim() !== '' && el('status').className.includes('bad'));
                tc.log(`${page}: ${what}: "${el('status').textContent.slice(0, 160)}"`);
            }

            /* the largest room: open before the navigate is over, so never reported as a room that did not open */
            reports.length = 0;
            const big = await opened('the largest room', ...L.big);
            if (!big) continue;
            tc.reportCondition(`${page}: it opened inside the navigate (${[...new Set(reports)].join(' → ')})`, !reports.some((r) => r.startsWith('refused')));

            /* a second Edit ▸ */
            const second = press(L.doc, 0);
            tc.assertEqual(`${page}: a second Edit ▸ is refused`, 'false/room-open', `${second.handle.ok}/${second.handle.refused}`);
            tc.reportCondition(`${page}: …and the first room is still open`, big.handle.isOpen());

            /* the source switched away and back */
            const source = el('source') ?? [...win().document.querySelectorAll('select')].find((s) => [L.other, L.back].every((v) => [...s.options].some((o) => o.value === v)));
            const switchTo = (value) => { source.value = value; source.dispatchEvent(new (win().Event)('change', { bubbles: true })); };
            switchTo(L.other);
            await until('the source switched: the room was left', () => big.names() === 'left');
            switchTo(L.back);
            if (await until('switched back: a room is open again, the page\'s own', () => Number.isInteger(L.state(win())?.openRoom) && !el('editRoomClose').disabled, 60000)) {
                // ⚠ the readout can still be the one from before the switch, so CLOSE is pressed until it counts
                await until('its CLOSE closes it', () => {
                    if (L.state(win())?.openRoom === null) return true;
                    el('editRoomClose').click();
                    return false;
                });
            }
            tc.assertEqual(`${page}: …and nobody hears of it`, 'left', big.names());

            /* Edit ▸ after that */
            const after = await opened('after a room that was left', L.doc, 0);
            el('editRoomClose').click();
            await until('CLOSE saves again', () => after?.names() === 'save');

            if (page === 'seedling') {
                el('editSetAddRoom').click();
                await until('a person changed the set', () => L.state(win())?.rooms === L.doc.rooms.length + 1);
                const p = press(L.doc, 0);
                await until('Edit ▸ is refused while the set is unsaved', () => p.names() === 'unsaved-work');
                tc.reportCondition('seedling: the person\'s set is still there', L.state(win())?.rooms === L.doc.rooms.length + 1);
            }
            t.dispose();
        }
    } catch (error) {
        tc.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        for (const t of frames) t.dispose();
        mount.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-lab-pages-report-the-opening',
    name: 'Both lab pages: a room another panel opened is saved by CLOSE only; leaving it, a second room and a refused document are reported as such',
    description: 'The maze lab and the Seedling lab, each in a frame of the row\'s own, with the real door: CLOSE, a broken document, a '
               + 'wrong room number, the largest room, a second Edit ▸, the source switched away and back, and (Seedling) a '
               + 'person\'s own unsaved set.',
    testFunction: procgenPipelineLabPagesReportTheOpening,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓ **…AND THE PANEL DOOR (bounce) STILL WORKS** after the lab route landed
 * beside it: preset "Maze + bounce (sphere growth)" → Run all → a bounce
 * region's own Edit ▸ → the Bounce Region Editor holds THAT region in pipeline
 * mode → its own Save → the pipeline wrote it back and invalidated 4 → Run all
 * compiles with the oracle clean.
 */
async function procgenPipelineBounceEditStillOpens(testController) {
    const PRESET = 'shipped:maze-bounce-sphere-mix';
    const REGION = 'region_3_2';
    try {
        testController.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        const panel = await testController.pollForValue(
            () => document.querySelector(PANEL_SELECTOR)?.__panel ?? null,
            'the Procgen Pipeline panel', 8000, 50);
        testController.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return testController.getOverallResult();
        const runAll = async (label) => {
            await panel._runGeneration();
            return testController.pollForValue(
                () => panel._stepState?.compile ?? null, label, 60000, 100);
        };
        panel._applyPreset(PRESET);
        const first = await runAll('the preset world compiled');
        testController.reportCondition('Run all compiled the world', !!first?.rulesJson);
        if (!first) return testController.getOverallResult();
        // ⛓ (l) 2026-10-18 — region_3_2 is the zone whose N exit the editor's
        //   readout flagged IMPOSSIBLE under the experimental DEFAULTS: a `dj`
        //   zone, whose spring clears the 520 px gap only under its own physics.
        const region = [...panel._stepState.grow.grid.allRegions()].find((r) => r.region_id === REGION);
        testController.reportCondition(`⛓ premise: ${REGION} is a bounce region`, region?.substrate === 'bounce');
        testController.assertEqual('⛓ premise: …built under the dj physics profile', 'dj',
            String(region?.playable_payload?.params?.physics?.profile));
        if (!region) return testController.getOverallResult();
        const btn = [...panel._renderRegionEditRow(panel._nodeForRegion(region), region)
            .querySelectorAll('button')].find((b) => b.textContent === 'Edit ▸');
        // ⚖ region-editor-launch Q1 — the press is made with the editor's tab
        //   CLOSED (⚖ S2: its × only hides it; the module stays enabled):
        //   `ui:activatePanel` alone only raised an existing tab, so this press
        //   used to do nothing.
        await window.panelManager?.destroyPanelByComponentType?.('bounceRegionEditorPanel');
        const closed = await testController.pollForValue(
            () => (!tabOf('bounceRegionEditorPanel') && moduleEnabled('bounceRegionEditor') ? true : null),
            'the Bounce Region Editor tab is closed', 8000, 50);
        testController.reportCondition('⛓ premise: the Bounce Region Editor is NOT on screen', !!closed);
        panel.warning = '';
        btn?.click();
        const editor = await testController.pollForValue(
            () => {
                const e = bounceEditorInstance();
                return e?._session?.label === region.region_id ? e : null;
            }, 'the Bounce Region Editor holds the region', 8000, 50);
        testController.reportCondition('⛓ the Bounce Region Editor opened (its tab re-made) on THIS region', !!editor);
        testController.assertEqual('…in pipeline mode (its Save writes back)', 'pipeline', String(editor?._session?.mode));
        testController.assertEqual('no refusal was shown', '', String(panel.warning ?? ''));
        if (!editor) return testController.getOverallResult();
        const status = await testController.pollForValue(
            () => editor.rootElement?.querySelector('.bre-status')?.textContent ?? null,
            'the editor drew its status line', 8000, 50);
        testController.assertEqual(`⛓⛓ (l) the editor reads ${REGION} as valid under the zone's OWN physics`,
            '✓ valid', String(status));
        editor._save();
        const saved = await testController.pollForValue(
            () => (panel.message?.startsWith('Saved edits') && !panel._stepState?.compile ? panel.message : null),
            'the bounce save was written back', 8000, 50);
        testController.reportCondition('the editor\'s Save was written back and invalidated 4', !!saved);
        const again = await runAll('the world recompiled after the bounce save');
        testController.reportCondition('Run all recompiled it', !!again?.rulesJson);
        testController.assertEqual('…with the sphere oracle clean', '[]', JSON.stringify(again?.oracleErrors ?? null));
    } catch (error) {
        testController.reportCondition(`Test error: ${error.message}`, false);
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-bounce-edit-still-opens',
    name: 'Procgen Pipeline: Edit ▸ on a bounce region opens the Bounce Region Editor (even with its tab closed), reads it valid under its own physics, and its Save reaches the pipeline',
    description: 'Preset "Maze + bounce (sphere growth)" → Run all → the Bounce Region Editor tab CLOSED → a bounce '
               + 'region\'s own Edit ▸ → the tab is re-made and the Bounce Region Editor holds region_3_2 in pipeline mode and reads it "✓ valid" (the readout derives under the zone\'s dj physics, as the save does) → its Save → the pipeline wrote it back and '
               + 'invalidated 4 → Run all compiles with the oracle clean.',
    testFunction: procgenPipelineBounceEditStillOpens,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/** The page's own presses for a finished world: load its file and compile it; type an item and press Append sphere. */
function finishedWorldPresses(tc, panel) {
    const root = () => document.querySelector(PANEL_SELECTOR);
    const button = (text) => [...(root()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text) ?? null;
    return {
        load: async (file) => {
            panel.mode = 'sphereGrowth';
            panel.regionLibraries = [];
            panel._stepState = null;
            panel.result = null;
            panel.collapsedSections.clear();
            panel.render();
            const input = root().querySelector('.procgen-pipeline-envelope-input');
            const files = new DataTransfer();
            files.items.add(new File([JSON.stringify(file)], 'world_rules.json', { type: 'application/json' }));
            input.files = files.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            const isLoaded = await tc.pollForCondition(() => !!panel._stepState?.grow, 'the file is loaded', 10000, 50);
            tc.reportCondition(`the file is loaded (${panel.message})`, !!isLoaded);
            if (!isLoaded) return false;
            button('Run 4 Compile')?.click();
            const compiled = await tc.pollForCondition(() => !!button('Append sphere') && !panel.isGenerating, '4 Compile ran, Append sphere is shown', 20000, 50);
            tc.reportCondition(`4 Compile ran, Append sphere is shown (${panel.message})`, !!compiled);
            return !!compiled;
        },
        pressAppend: async (label) => {
            const items = root().querySelector('.procgen-pipeline-append-items');
            items.value = 'key_purple';
            items.dispatchEvent(new Event('input', { bubbles: true }));
            panel.message = '';
            button('Append sphere').click();
            await tc.pollForCondition(() => !panel.isGenerating && !!panel.message, label, 30000, 50);
        },
    };
}

/**
 * ⚖ the maintainer 2026-12-22 — a finished world with rooms from the Demo Maze Pack: its file is loaded and compiled in the
 * panel; Append sphere asks for the pack and changes nothing; the pack is ticked in the list and Append works; the world is
 * loaded into the game and the player takes a step in the maze. Every press is on the page's own control.
 */
async function procgenPipelineAppendAsksForThePack(testController) {
    const tc = testController;
    const KEPT = ['mode', 'params', 'scenario', 'substrateMix', 'substrateQuotas', 'substrateMode', 'regionLibraries'];
    const PACK = 'demo-maze-pack.json';
    const root = () => document.querySelector(PANEL_SELECTOR);
    const button = (text) => [...(root()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text) ?? null;
    let panel = null;
    let before = null;
    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        const gs = getGameStateSingleton();
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        panel = await tc.pollForValue(() => root()?.__panel ?? null, 'the Procgen Pipeline panel', 8000, 50);
        tc.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return tc.getOverallResult();
        before = { collapsed: [...panel.collapsedSections], settings: Object.fromEntries(KEPT.map((k) => [k, panel[k]])) };

        /* ── the finished file, made here ── */
        const { library } = await loadServedLibrary(window.fetch.bind(window), PACK, { basePath: panel._libraryBasePath() });
        const { rulesJson: file } = await runPresetHeadless(await prepareRunFromState({
            mode: 'sphereGrowth', params: { seed: 1, regionWidth: 11, regionHeight: 11 },
            scenario: { items: { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 }, obstacles: {} },
            substrateQuotas: {}, substrateMix: {}, substrateMode: 'quotas',
        }, { io: browserPackIo(), resolvedLibraries: [{ library, count: 4, source: 'adhoc' }] }));
        const nodes = file.procgen_metadata['1'].sphere_tree.nodes;
        tc.reportCondition(`premise: the world has rooms from the pack (${nodes.map((n) => n.substrate).join(', ')})`,
            nodes.some((n) => n.substrate === `library:${library.library_id}`));

        /* ── load it, 4 Compile ── */
        const { load, pressAppend } = finishedWorldPresses(tc, panel);
        if (!await load(file)) return tc.getOverallResult();

        /* ── Append asks for the pack ── */
        const world = () => JSON.stringify([panel._stepState.compile?.rulesJson ?? null, panel._stepState.completed, panel._stepState.plan]);
        const was = world();
        await pressAppend('Append answered');
        const asks = 'This world has rooms from the room pack "Demo Maze Pack". Tick that pack under Region libraries, or load its file there, '
            + 'then press Append sphere again.';
        tc.assertEqual('Append asks for the pack', asks, panel.message);
        tc.reportCondition('the sentence is on the page', root().textContent.includes(asks));
        tc.reportCondition('the world is as it was, and the button is still there', world() === was && !!button('Append sphere'));

        /* ── tick it, Append again ── */
        const tick = await tc.pollForValue(() => root().querySelector(`.procgen-pipeline-served-library-cb[data-file="${PACK}"]`), 'the pack is in the list', 10000, 50);
        tick?.click();
        const ticked = await tc.pollForCondition(() => panel.regionLibraries.length === 1, 'the pack is ticked', 10000, 50);
        tc.reportCondition('the pack is ticked', !!ticked);
        await pressAppend('Append ran');
        tc.reportCondition(`Append works (${panel.message})`, panel.message.startsWith('Appended sphere: '));
        const grown = panel._stepState.compile?.rulesJson;
        tc.assertEqual('one sphere more, with the item and the goal', JSON.stringify(['key_purple', 'Victory']),
            JSON.stringify(panel._stepState.plan.spheres.at(-1).items));
        if (!grown) return tc.getOverallResult();

        /* ── into the game, one step ── */
        button('Load into frontend')?.click();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        const maze = () => mazePanelInstance();
        const start = panel._stepState.nodes[0].region_id ?? panel._stepState.grow.grid.getRegion(panel._stepState.nodes[0].cell).region_id;
        const inGame = () => {
            const p = maze();
            return !!p?.world && !!p.state && p.externalInventory !== null && p.currentRegionId === start
                && JSON.stringify([...p.world.tiles]) === JSON.stringify([...grown.preset_sidecars['1'][start].playable_payload.tiles]);
        };
        const up = await tc.pollForCondition(inGame, `the maze shows ${start}`, 20000, 50);
        tc.reportCondition(`the maze shows the grown world's ${start}`, !!up);
        if (!up) return tc.getOverallResult();
        const at = () => { const { x, y } = maze().state.player_pos; return `${x},${y}`; };
        const from = at();
        const keys = { [INPUT_N]: 'ArrowUp', [INPUT_S]: 'ArrowDown', [INPUT_E]: 'ArrowRight', [INPUT_W]: 'ArrowLeft' };
        const free = Object.keys(keys).find((k) => {
            const to = step(maze().world, maze().state, k, maze().externalInventory)?.player_pos;
            return to && `${to.x},${to.y}` !== from && !getExitAt(maze().world, to.x, to.y);
        });
        maze().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: keys[free], bubbles: true }));
        const moved = await tc.pollForCondition(() => at() !== from, 'the player took a step', 5000, 50);
        tc.reportCondition(`the player took a step (${from} to ${at()})`, !!moved);
    } catch (error) {
        tc.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (panel && before) {
            Object.assign(panel, before.settings);
            panel.collapsedSections = new Set(before.collapsed);
            panel._appendItemsDraft = '';
            panel.result = null;
            panel._stepState = null;
            panel.message = '';
            panel.warning = '';
            panel._saveToLocalStorage();
            panel.render();
        }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-append-asks-for-the-pack',
    name: 'Procgen Pipeline: Append sphere on a loaded world asks for its room pack, then works with it',
    description: 'A finished world with rooms from the Demo Maze Pack is loaded and compiled. Append sphere asks for the pack and changes '
        + 'nothing; the pack is ticked, Append works, and the grown world is loaded into the game, where the player takes a step.',
    testFunction: procgenPipelineAppendAsksForThePack,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⚖ the maintainer 2026-12-23 — a finished world in which two rooms were swapped by hand is loaded and compiled in the panel;
 * Append sphere can't fit a sphere to it, says so on the page, and leaves the world and its button as they were. The same
 * world without the swap is loaded next, and Append works. Every press is on the page's own control.
 */
async function procgenPipelineAppendKeepsTheWorld(testController) {
    const tc = testController;
    const KEPT = ['mode', 'params', 'scenario', 'substrateMix', 'substrateQuotas', 'substrateMode', 'regionLibraries'];
    const root = () => document.querySelector(PANEL_SELECTOR);
    let panel = null;
    let before = null;
    try {
        tc.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        panel = await tc.pollForValue(() => root()?.__panel ?? null, 'the Procgen Pipeline panel', 8000, 50);
        tc.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return tc.getOverallResult();
        before = { collapsed: [...panel.collapsedSections], settings: Object.fromEntries(KEPT.map((k) => [k, panel[k]])) };

        /* ── the two files, made here ── */
        const { run } = await prepareRunFromState({
            mode: 'sphereGrowth', params: { seed: 2, regionWidth: 8, regionHeight: 6 },
            scenario: { items: { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 }, obstacles: {} },
            substrateQuotas: { maze: 9 }, substrateMix: {}, substrateMode: 'quotas',
        }, { io: browserPackIo() });
        const env = await runToStep(newEnvelope(run.config));
        const plain = JSON.parse(JSON.stringify(env.compile.rulesJson));
        const swap = { op: 'swap-regions', a: env.nodes[1].cell, b: env.nodes.at(-1).cell };
        tc.reportCondition('premise: two rooms were swapped', pushLayoutEdit(env, swap, SPHERE_EDIT_BINDING).ok);
        invalidateSphereFrom(env, 'compile');
        await runToStep(env);

        /* ── the swapped one: Append says no, and nothing changes ── */
        const { load, pressAppend } = finishedWorldPresses(tc, panel);
        if (!await load(env.compile.rulesJson)) return tc.getOverallResult();
        const world = () => JSON.stringify(serializeEnvelope(panel._stepState));
        const button = () => [...root().querySelectorAll('button')].find((b) => b.textContent === 'Append sphere') ?? null;
        const was = world();
        await pressAppend('Append answered');
        const line = "This sphere couldn't be appended, so your world is still as it was. "
            + "Rooms or exits were moved by hand, and the new sphere doesn't fit with that.";
        tc.assertEqual('Append says why', line, panel.message);
        tc.reportCondition('the line is on the page', root().textContent.includes(line));
        tc.reportCondition('the world is as it was, and the button is still there', world() === was && !!button());

        /* ── the one without the swap: Append works ── */
        if (!await load(plain)) return tc.getOverallResult();
        await pressAppend('Append ran');
        tc.reportCondition(`Append works (${panel.message})`, panel.message.startsWith('Appended sphere: '));
        tc.reportCondition('the new item is in the last sphere', panel._stepState.plan.spheres.at(-1).items.includes('key_purple'));
        tc.reportCondition('the button is still there', !!button());
    } catch (error) {
        tc.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (panel && before) {
            Object.assign(panel, before.settings);
            panel.collapsedSections = new Set(before.collapsed);
            panel._appendItemsDraft = '';
            panel.result = null;
            panel._stepState = null;
            panel.message = '';
            panel.warning = '';
            panel._saveToLocalStorage();
            panel.render();
        }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-append-keeps-the-world',
    name: 'Procgen Pipeline: an Append sphere that can\'t give a right world says why and leaves the open one as it was',
    description: 'A finished world with two rooms swapped by hand is loaded and compiled. Append sphere says that it doesn\'t fit, and the world '
        + 'and the button stay; the same world without the swap is loaded, and Append works.',
    testFunction: procgenPipelineAppendKeepsTheWorld,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⚖ the maintainer 2026-12-23 — a committed finished world with a room of the real Seedling map opens in the panel and
 * compiles; Append sphere and step 3's kind menu each say why not, on the page, and change nothing.
 */
async function procgenPipelineOpensAFinishedSeedlingWorld(testController) {
    const tc = testController;
    const KEPT = ['mode', 'params', 'scenario', 'substrateMix', 'substrateQuotas', 'substrateMode', 'regionLibraries'];
    const root = () => document.querySelector(PANEL_SELECTOR);
    let panel = null;
    let before = null;
    try {
        tc.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        panel = await tc.pollForValue(() => root()?.__panel ?? null, 'the Procgen Pipeline panel', 8000, 50);
        tc.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return tc.getOverallResult();
        before = { collapsed: [...panel.collapsedSections], settings: Object.fromEntries(KEPT.map((k) => [k, panel[k]])) };
        const file = await (await fetch('./presets/seedling_atlas_host/AP_1/AP_1_rules.json')).json();
        const rooms = (f) => JSON.stringify(Object.values(f.preset_sidecars['1']).filter((s) => s.substrate === 'flash_seedling'));
        tc.reportCondition('premise: the world has a room of the real Seedling map', rooms(file) !== '[]');

        const { load, pressAppend } = finishedWorldPresses(tc, panel);
        if (!await load(file)) return tc.getOverallResult();
        const { compile } = panel._stepState;
        tc.assertEqual('the plan holds', '[]', JSON.stringify(compile.oracleErrors));
        tc.assertEqual('the Seedling room is the file\'s', rooms(file), rooms(JSON.parse(JSON.stringify(compile.rulesJson))));
        const world = () => JSON.stringify([panel._stepState.compile?.rulesJson ?? null, panel._stepState.completed, panel._stepState.edits ?? []]);
        const was = world();

        await pressAppend('Append answered');
        const once = 'This world has rooms of the real Seedling map. Each can be used only once, and the panel can\'t tell from the file '
            + 'which ones are used, so a sphere can\'t be appended to it.';
        tc.assertEqual('Append says why not', once, panel.message);
        tc.reportCondition('…on the page, and the world is as it was', root().textContent.includes(once) && world() === was);

        const menu = () => root().querySelector('.procgen-pipeline-region-substrate[data-index="1"]');
        const kind = menu()?.value;
        const other = [...(menu()?.options ?? [])].map((o) => o.value).find((v) => v !== kind);
        tc.reportCondition(`premise: the room's kind menu offers another kind (${kind}, ${other})`, !!kind && !!other);
        if (!other) return tc.getOverallResult();
        menu().value = other;
        menu().dispatchEvent(new Event('change', { bubbles: true }));
        const kept = 'This world was opened from its finished file, so a room\'s kind can\'t be changed here. An envelope saved when '
            + 'the world was made still allows it.';
        tc.assertEqual('the kind menu says why not', kept, panel.message);
        tc.reportCondition('…on the page, and the world is as it was', root().textContent.includes(kept) && world() === was);
        tc.assertEqual('the menu shows the old kind again', kind, String(menu()?.value));
    } catch (error) {
        tc.reportCondition(`Test error: ${error.message}`, false);
    } finally {
        if (panel && before) {
            Object.assign(panel, before.settings);
            panel.collapsedSections = new Set(before.collapsed);
            panel._appendItemsDraft = '';
            panel.result = null;
            panel._stepState = null;
            panel.message = '';
            panel.warning = '';
            panel._saveToLocalStorage();
            panel.render();
        }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-opens-a-finished-seedling-world',
    name: 'Procgen Pipeline: a finished world with a real Seedling room opens; Append and the kind menu say why not',
    description: 'The committed seedling_atlas_host file is loaded and compiled on the page. Append sphere and the kind menu of step 3 each '
        + 'show their sentence, the world stays as it was, and the menu shows the old kind again.',
    testFunction: procgenPipelineOpensAFinishedSeedlingWorld,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

/**
 * ⛓⛓⛓ ⚖ region-editor-launch S2 — **Edit ▸ ON A GENERATED SEEDLING ROOM, THROUGH
 * THE REAL SEEDLING LAB.** Preset "generated host" → Run all → the generated
 * room's own Edit ▸ → the Seedling lab (made if absent) holds the one-room set
 * with the room OPEN on its EDIT arm (the page's own `#editRoomClose` enabled)
 * → the row presses that close, UNEDITED → the pipeline wrote the room back and
 * cleared 4 → Run all → the rules.json is byte-identical. ⛔ No stub: what this
 * row proves is that the page accepts the round trip's document and hands back
 * one `save` can read. Edits and their certification are vitest's
 * (`seedlingGenRegionRoundTrip.test.js`, `pipelineRoomEdit.test.js`).
 */
async function procgenPipelineSeedlingGenEditRoundTrip(testController) {
    const PRESET = 'shipped:seedling-generated-host-demo';
    try {
        testController.eventBus.publish('ui:activatePanel', { panelId: 'procgenPipelinePanel' });
        const panel = await testController.pollForValue(
            () => document.querySelector(PANEL_SELECTOR)?.__panel ?? null,
            'the Procgen Pipeline panel', 8000, 50);
        testController.reportCondition('the Procgen Pipeline panel is mounted', !!panel);
        if (!panel) return testController.getOverallResult();
        const runAll = async (label) => {
            await panel._runGeneration();
            return testController.pollForValue(
                () => panel._stepState?.compile?.rulesJson ?? null, label, 60000, 100);
        };
        panel._applyPreset(PRESET);
        const before = await runAll('the preset world compiled');
        testController.reportCondition('Run all compiled the world', !!before);
        if (!before) return testController.getOverallResult();
        const region = [...panel._stepState.grow.grid.allRegions()].find((r) => r.substrate === 'flash_seedling_gen');
        testController.reportCondition(`⛓ premise: a generated Seedling region (${region?.region_id})`, !!region);
        if (!region) return testController.getOverallResult();
        const btn = [...panel._renderRegionEditRow(panel._nodeForRegion(region), region)
            .querySelectorAll('button')].find((b) => b.textContent === 'Edit ▸');
        panel.warning = '';
        btn?.click();
        const editing = await testController.pollForValue(
            () => (panel.message?.startsWith('Editing') ? panel.message : (panel.warning || null)),
            'the pipeline opened the room (or said why not)', 15000, 50);
        testController.reportCondition(`Edit ▸ opened the room in the Seedling lab (${editing})`,
            !!editing && editing.startsWith('Editing'));
        const lab = labPanelInstances().find((p) => p.substrate === 'seedling');
        const closeBtn = await testController.pollForValue(() => {
            const b = lab?.iframe?.contentDocument?.getElementById('editRoomClose');
            return b && !b.disabled ? b : null;
        }, 'the Seedling lab holds the room OPEN on its EDIT arm', 60000, 100);
        testController.reportCondition('⛓⛓ the page accepted the one-room set and opened room 0', !!closeBtn);
        if (!closeBtn) return testController.getOverallResult();
        closeBtn.click();
        const saved = await testController.pollForValue(
            () => (panel.message?.startsWith('Saved edits') && !panel._stepState?.compile ? panel.message
                : (panel.warning?.startsWith('Save refused') ? panel.warning : null)),
            'the close was written back', 15000, 50);
        testController.reportCondition(`the page's close was written back and cleared 4 (${saved})`,
            !!saved && saved.startsWith('Saved edits'));
        const after = await runAll('the world recompiled after the unedited save');
        testController.assertEqual('⛓⛓ an unedited Save through the REAL page recompiles to the SAME rules.json',
            JSON.stringify(before), JSON.stringify(after));
    } catch (error) {
        testController.reportCondition(`Test error: ${error.message}`, false);
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'procgen-pipeline-seedling-gen-edit-round-trip',
    name: 'Procgen Pipeline: Edit ▸ on a generated Seedling room opens it in the Seedling lab, and an unedited close recompiles to the same world',
    description: '⚖ region-editor-launch S2. Preset "generated host" → Run all → the generated room\'s Edit ▸ → the real '
               + 'Seedling lab holds the one-room set with room 0 open on its EDIT arm → the row presses the page\'s own '
               + 'close → the pipeline wrote it back and cleared 4 → Run all → the rules.json is byte-identical.',
    testFunction: procgenPipelineSeedlingGenEditRoundTrip,
    category: 'procgenPipeline',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});

