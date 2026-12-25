/**
 * mazeRoom/mazeLabView — **THE MAZE LAB PAGE'S DOM ARM.** `lab.html` calls
 * `main()` and this file is everything between a URL and a canvas.
 *
 * CONSTRUCTIVE-MODE arc, slice 3 (the constructive-mode kickoff
 * §3.5). The counterpart of `seedlingDemo/watchViewer.js`, and it
 * is deliberately much smaller: every claim-making thing it touches lives
 * elsewhere — the loop in `procgenCore/`, the bindings in `procgenMaze.js`, the
 * headless page logic in `mazeLab.js`, the DRAW in `mazeRoomRender.js`.
 *
 * ⚠ TOOLING ONLY: it makes no claims and gates nothing.
 *
 * ── ⛔ THE LAWS IT IS BUILT AGAINST, EACH ONE PAID FOR ELSEWHERE ───────
 *
 * 1. **ONE READER, ONE WRITER.** `mazeLab.readLabParams` /
 *    `mazeLab.writeLabParams` are the only two functions in the page that know
 *    what a parameter is called. ⛔ Every control writes its value back through
 *    the writer AT PRESS TIME, so a copied address bar reproduces the run — the
 *    GENERATE-UI arc's slice-1 defect was a form that edited local variables
 *    and left the bar naming a level the page was not showing.
 * 2. **THE SOURCE SELECTOR DOES NOT RELOAD** (the SWITCH arc's law). The three
 *    arms share one state and one canvas; switching shows a different panel and
 *    starts a new LIFETIME.
 * 3. **EVERY `addEventListener` GOES THROUGH THE LIFETIME** (`procgenCore/
 *    pageLifetime.js`, trap 259). Not a style rule: a listener registered
 *    directly is invisible to the readout, so a leak would sit next to a report
 *    of a clean teardown.
 * 4. **THE PAGE NEVER WRITES `fixtures/`** or any repo path. Download and the
 *    save box are the only ways a level leaves.
 * 5. **RAW TRUTH.** A refusal is printed with the oracle's or the editor's own
 *    sentence, verbatim. A paraphrase would be a lossy copy of the only
 *    evidence channel a generator has.
 *
 * ── THE READOUTS ──────────────────────────────────────────────────────
 *
 * `window.__mazeLab` is what `scripts/procgen/check-maze-lab.mjs` asserts on;
 * `window.__mazeLabLifetime` is the teardown account. ⛔ Both are set on EVERY
 * render, not only under a parameter — a readout that existed only when asked
 * for would make the thing it reports untestable from the other side.
 */

import { createLifetime, createLifetimeHolder } from '../procgenCore/pageLifetime.js';
import { enumerableValues } from '../procgenCore/templateContract.js';
import { describeKeptKind, generationRows, ladderCost, tileAtPoint } from '../procgenCore/labView.js';
import { COLORS, TILE_PX, drawWorld, plainView } from './mazeRoomRender.js';
/**
 * ⛓ THE MAZE'S ACTION VOCABULARY — the same module the substrate panel's
 * keyboard reads, importing nothing. The page needs it to SAY what a frame's
 * input was; `mazeLab.framesForActions` is what produced the entry.
 */
import {
    ACTION_LOCATION_CHECK, ACTION_MOVE, ACTION_WAIT, describeMazeAction, keyToMazeEntry, moveEntry,
} from './mazeKeys.js';
/**
 * ⛓⛓⛓ SLICE S2b — **THE MANUAL ARM'S SESSION, HEADLESS.** ⛔ Everything about a
 * hand walk that is not DOM lives there and is unit-tested in node: the queue,
 * the executor loop, the frames, the recording, the round trip, the witness
 * sentence and the document's refusals. What is left in this file is a panel,
 * a keyboard binding and a box.
 */
import {
    createWalkSession, describeReplayRefusal, refuseWalkDocument, witnessOf,
} from './mazeLabWalk.js';
/** ⛓ SLICE R-b — the recording preconditions, the headless half's own function. */
import { refuseReplayPreconditions } from './mazeQueueExecutor.js';
/**
 * ⛓⛓⛓ THE AREA OVERLAY IS A **SIBLING** DRAW, called after `drawWorld` exactly
 * as the plan and the hover overlays are — a graph is a fact about the MODEL,
 * not a property of the world, and the panel (the renderer's other caller) has
 * no model at all. It brings its own op-log fixture, so `drawWorld`'s seven
 * captured hashes stay byte-identical (⚖ arc-1 slice 3).
 */
import { AREA_LAYERS, areaLegend, drawAreaOverlay } from './mazeAreaOverlay.js';
/**
 * ⛓⛓⛓ ARC 2 SLICE 4 — THE GADGET IS A **SECOND SIBLING** OVERLAY, for the
 * reason the area one is (see its docblock, ⚖ Q5): a gadget's site, ports and
 * tunnel are facts about the MODEL, and the BLOCK MOVES — `state.blocks` is
 * state, not world, and `drawWorld`'s contract is "draw this world".
 */
import { drawElementOverlay, elementLegend } from './mazeElementOverlay.js';
/**
 * ⛓ DEDUP M5 — the ONE element block, straight from the binding that builds it.
 * ⛔ Imported here rather than re-exported through `mazeLab.js`: the readout is
 * publishing what the MODEL holds, and a hop through the page module would put
 * a second name on the same object for no reader's benefit.
 */
import { elementSummaryOf } from './procgenMaze.js';
import {
    FEATURE_TOOLS, FEATURE_TOOL_LABELS, GATE_DIRS, createLabFeatureTool, featurePocketWarning, gateChoicesOf,
} from './mazeLabFeatureTools.js';
import {
    STRIKE_FACINGS, STRIKE_KEYS, STRIKE_TOOLS, STRIKE_TOOL_LABELS, addedItemChoices, drawStrikeStances, signalChoices, strikeItemChoices, strikeItemLabel, strikeLinesAfter,
} from './mazeLabStrikeTools.js';
import {
    LAB_PALETTE_ENTRIES, MECHANISM_TOOLS, MECHANISM_TOOL_LABELS, buttonSignalChoices, doorSourceChoices, lockItemChoices, pulserSourceChoices,
} from './mazeLabMechanismTools.js';
import { LOCK_SIDES, MECHANISM_TEXTS, brushObstacles } from './mazeMechanisms.js';
import { PLACES_LABEL, RULE_LOCK_FORM_TEXTS, RULE_LOCK_TOOL, placesChoices, stillPlaced } from './mazeLabRuleLockTools.js';
import { RULE_LOCK_KINDS, RULE_LOCK_TEXTS } from './mazeRuleLocks.js';
import { partsAsChildren } from './mazeRuleParts.js';
import { itemChoicesOf, nameWithId } from './mazeLabNames.js';
import {
    HAND_RULE_KINDS, handRuleDownloadNote, handRuleShapeErrors, handRuleStampKey, handRulesOf, stampHandRules,
} from './mazeHandRule.js';
import {
    FULL_CHECK_HINT, FULL_CHECK_LABEL, FULL_CHECK_OPTIONS, HAND_RULES_HEADING, HAND_RULE_SEEDLING_REFUSAL,
    HAND_RULE_SIDE_CHOICES, HAND_RULE_SIDE_LABEL, HAND_RULE_TOOL_HINT, HAND_RULE_TOOL_LABEL, handRuleBadgeOf,
    handRuleDraftAt, handRuleReasonText, handRuleRowsOf, provenanceHandRulesOf, roomVerdictOf, runHandRuleCheck,
    withHandRule, withoutHandRule,
} from './mazeHandRuleTool.js';
import {
    EXPORT_CANCEL_LABEL, EXPORT_PENDING_TEXT, createExportDerivations, exportProgressText, handRuleVerdictsOfResult,
} from './mazeExportDerivations.js';
import RuleTreeEditor from '../apworldEditor/ruleTreeEditor.js';
import {
    DEFAULT_MAZE_BIOME, DIRECTED_ANCHOR_TRIES, MAZE_BIOME_NAMES, MAZE_DEFAULTS,
    MazeRoomEditor, PALETTE_TYPES,
    SOURCES, agreementWithPayload, applyEdits, certifyInto, describeState,
    framesForActions, generateStep, generateWithDirectives, labCatalogue,
    labPayload, labReadoutIdentity, labUrlFields,
    convertedFromOfState, levelOfPayload, loadPayload, planFrames, projectSession,
    readLabParams,
    savedLevelOf, skeletonCatalogue, stepFromParams, withConvertedFrom, writeLabParams,
    DEFAULT_WALL_MAZE_BIOME, WALL_MAZE_KNOBS, generateWallMaze, wallMazeOfState, wallMazeStatsLine,
} from './mazeLab.js';
import { ATTEMPT_UNDO_TEXTS, arrive, attemptOn, noEditsText, redoCountOf, redoOn, undoOn } from './mazeLabAttemptUndo.js';
import { describePresetLink, openPresetRegion } from './mazeLabPreset.js';
import { seedlingLinkFor, seedlingOriginOf } from './mazeSeedlingLink.js';
/**
 * ⛓⛓⛓ EDITOR v3 SLICE A2 — **THE SHARED TOOL, MOUNTED.** ⛔ The canvas tool,
 * the stroke-is-one-group law, the command table and the key map are
 * `procgenCore/editorView`'s and are not re-spelled here; what stays this
 * page's is the GEOMETRY (`cellAt`), the PALETTE (an op template), the
 * substrate's own BOUNDS sentences, and the renderer.
 */
import { REDO_COMMAND_ID, UNDO_COMMAND_ID, mountEditorView } from '../procgenCore/editorView.js';
import { besides, describeOps } from '../procgenCore/editCore.js';
import { createMazeEditAdapter } from './mazeEditAdapter.js';
import { setRoomLoadError } from './mazePressRefusal.js';
import { placeableTileKinds } from './mazeRoomEditor.js';
import { loadMazeTileArt } from './mazeTileArt.js';
import { placedTileKindDrift } from './mazeTileKinds.js';
import { createLabPictures, drawRoomExtras } from './mazeLabExtras.js';
import { removedCharactersText } from './mazeLabThings.js';
import { HAZARD_TOOLS, HAZARD_TOOL_LABELS } from './mazeLabHazardTools.js';
import { HAZARD_DIR_CHOICES, HAZARD_PATHS, MOVING_HAZARD_LABELS, MOVING_HAZARD_TOOL } from './mazeLabMovingHazardTool.js';
import { drawEntryGates, drawLabFeatures, drawSelectedExit, featureCellsOf } from './mazeLabFeatureDraw.js';
import {
    copyFiledSentence, copyInvalidSentence, copyLibraryOf, copyNotFiledSentence, copyOpenedHereSentence, derivedBannerOf, editableCopyPress, seedlingLinkLabel, viewOnlyKindOf,
} from './mazeDerivedCopy.js';
import { MAZE_CONTENT_ROLES } from './mazeContent.js';
import { browserPackIo } from '../procgenPipeline/worldContent.js';
import { browserDecoder, browserRasteriser } from '../artLibrary/artLibrary.js';
// ⛓ Maze editor tools (step B2): the shared FILL / CLEAR / MOVE this page turns on.
import { MAZE_EDIT_TOOLS, MAZE_FILL_REFUSAL } from './mazeEditTools.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
// ⛓ SLICE 7: the ONE normalizer for a skeleton spec — this form, the identity
// line and the URL bar all spell a room the same way.
import { BIOMES, normalizeSkeleton } from '../procgenCore/skeletonKinds.js';
/**
 * ⛓ PROCGEN DOCS P2 — THE GLOSSARY, AS TOOLTIPS ONLY. `data-term` in the
 * markup names a slug; the SENTENCE comes from the one module that holds it.
 * ⛔ Nothing here is a readout and nothing here changes a control or a label.
 */
import { applyGlossaryTips } from '../procgenDocs/glossaryTips.js';

/**
 * ⛓⛓⛓ EDITOR v3 E2c — **THE SET ARM.** The maze's page-side bindings are
 * `mazeSetLab.js`'s (node-tested, and `setEditorView.test.js` reads the same
 * list); the ADAPTER is E2a's; the intake doors are
 * `procgenPipeline/regionLibraryLoader`'s own — `parseRegionLibrary` for text
 * and `loadServedLibrary` for a committed pack, both returning
 * `{ok, library, errors, warnings}`, so there is ONE validator door and not a
 * second one written here.
 */
import {
    LAB_SUBSTRATE, bindWorldParts, makeDrawRoomStill, mazeLabAtlasDoor, mazeLibraryRows, mazeSetBindings,
    roomBaseTag, roomOpenRefusal, sniffSetDocument, worldAllMazeRulesJson,
    worldDoorDisconnectOp, worldDoorOp, worldDoorPreview, worldDoorRows, worldPartDescriptors,
    worldSetBindings,
} from './mazeSetLab.js';
import { createMazeSetMap } from './mazeSetMap.js';
import { createEditSession } from '../procgenCore/editCore.js';
/**
 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE WORLD HALF.** W2's three modules take
 * every substrate half INJECTED (`procgenCore/` may import neither adapter), and
 * `mazeSetLab.js` is where this page plugs them in; what the PAGE reaches for
 * directly is the composite adapter, the record constructor and the two
 * readers a merged atlas needs.
 */
import { partOfRegion } from '../procgenCore/worldDerivation.js';
import { createWorldSetAdapter, partAt, worldRecord } from '../procgenCore/worldSetAdapter.js';
/**
 * ⛓⛓⛓ EDITOR INTEGRATION W4 (§9.6 #1) — **THE ROOM-EDITOR CONTRACT'S HOST
 * HALF, WITH A PAGE FOR A HOST.** `openLabRoomEditor` resolves a mounted
 * lab panel INSTANCE by default and there is none inside `lab.html`;
 * `createPageLabTransport` is the panel-shaped object that replaces it.
 */
import { LOAD_OVER_EDITS_TEXT, SOURCE_OVER_EDITS_TEXT, leftWithoutCloseText, loadRefusedText, notOpenedText, overGoneText } from '../procgenLab/labOpeningTexts.js';
import { createPageLabTransport, openLabRoomEditor } from '../procgenLab/labRoomEditor.js';
import { REFUSED_DOCUMENT, REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK, createOpeningKeeper } from '../procgenCore/labOpening.js';
/**
 * ⛓ …and the DECLARATIONS come off the substrate entries themselves — `page`
 * and `arm` are the registry's words (W3 §9.2) and this file must not be the
 * second place either is spelled. ⛔ Read off the ENTRY rather than through
 * `substrateRegistry.get`, because a standalone page runs no app bootstrap and
 * nothing has registered anything.
 */
import { substrateRegistryEntry as FLASH_SEEDLING_ENTRY } from '../flashPanel/flashSeedlingLibrary.js';
import { MAZE_CONDITION_DEPS, mazeGridFor } from './mazeAtlasDerivation.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { TILE_SIZE } from '../seedlingDemo/levelWorld.js';
import { validateLevelSet } from '../seedlingDemo/levelSetValidator.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { countedRequirementsNote } from './mazeLabCapture.js';
/**
 * ⛓⛓⛓ **THE SHARED SET EDITOR, MOUNTED — THE SAME FUNCTION `watch.html` BINDS
 * TO SEEDLING** (EDITOR v3 E2b lifted it; §7/§16.2's one-toolkit law). ⛔ The
 * strip, the two-click CONNECT gesture, the rooms table, both forms, the rule
 * box, the REPORT, the identity line and the four downloads are NOT re-spelled
 * here: writing them a second time would be a 1,000-line copy that drifts from
 * the day it lands. What this page supplies is the maze's BINDINGS
 * (`mazeSetLab.js`) and the two pipeline functions the mount refuses to import
 * for itself.
 */
import { mountSetEditor } from '../procgenCore/setEditorView.js';
import { compileRegionAtlas, substrateIdFor } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import {
    loadServedIndex, loadServedLibrary, parseRegionLibrary,
} from '../procgenPipeline/regionLibraryLoader.js';
import { EXIT_POCKET_PREFIX, exitPocketNoteOf } from './mazeExitPocket.js';
import { parseForOpen } from './mazeOpenLibrary.js';
import { foldForeignRoom, foreignGoneText, foreignRoomLabel, foreignRoomNow, openedForeignRoom, othersNotTaken } from './mazeForeignRoom.js';
import { followNumbers, roomBookOf } from '../procgenCore/setEditorCore.js';
import { followRoom } from '../procgenCore/setRoomFollow.js';
import { goneRoomLabel, goneWithEditsText } from '../procgenCore/setRoomTexts.js';
import { SET_NOT_KEPT_TEXT, framedRoomEdits, keepUntilSaved, noteLanded } from './mazeKeepOwnWork.js';

import {
    createMazeSetAdapter, createSetSession, emptyMazeOverlay, placedItemsSince, setRecord, viewOnlyRefusal,
} from './mazeSetAdapter.js';
import { readBundle } from '../presets/documentBundle.js';
import { rulesJsonSchemaErrors } from '../procgenCore/jsonSchemaCheck.js';
import { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';
import { seedlingMazeProjectionDeps } from '../flashPanel/seedlingAtlasAnalysis.js';
import { roomsOfSet } from '../seedlingDemo/seedlingSetAdapter.js';
import { loadJSZipBrowser } from '../presets/loadJSZipBrowser.js';
// ⛓ MAZE LINK WIRES (step 3): the room's token wires, as `editorView` shapes. Pure; reads the token fields only.
import { describeLinkGroups, linkGroups, linkShapes } from './mazeLinks.js';

// ⛓ ELEMENTS ARC 1 SLICE 3: the ONE area codec — the form, the identity line,
// the URL bar and both CLIs spell a graph the same way.
import {
    AREA_PARAM_SCHEMA, KEYS_DOMAIN, formatRequireList, normalizeAreaSpec, parseRequireList,
} from '../procgenCore/areaSpec.js';
// ⛓ ELEMENTS ARC 2 SLICE 4: the ONE element codec — the form's options ARE its
// declared domains, and the identity line, the URL bar and both CLIs spell a
// gadget the same way.
import {
    DEFAULT_ELEMENTS, ELEMENT_NAMES, elementSpecOf, normalizeElementSpec, paramSchemaFor,
} from '../procgenCore/elementSpec.js';

const $ = (id) => document.getElementById(id);

/**
 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **WHICH LAB PAGE EDITS A ROOM OF WHICH
 * SUBSTRATE, READ OFF THE SUBSTRATE ENTRIES.**
 *
 * ⛔ Keyed by SUBSTRATE ID because that is what a world's cell carries; the
 * `{kind, page, arm}` inside is the entry's own declaration, verbatim. A table
 * of pages and arms typed here would be the second place W3 §9.2's three field
 * names live, and `arm` is deliberately not the same word on the two pages.
 */
/**
 * ⛓ F1 lab-maze-interior-exits — the room adapter of a VIEW-ONLY room: the lab's own, with every op refused by the
 * sentence (`reason: 'view-only'`). Reading, drawing and the cell space are the lab adapter's, unchanged.
 */
export function viewOnlyEditAdapter(adapter, sentence) {
    return Object.freeze({
        ...adapter,
        apply: () => ({ ok: false, description: `⛔ ${sentence}`, reason: 'view-only' }),
    });
}

const ROOM_EDITOR_DECLARATIONS = Object.freeze({
    [FLASH_SEEDLING_ENTRY.id]: FLASH_SEEDLING_ENTRY.roomEditor,
});

/**
 * ⛓ …and where each lab page's HTML is, relative to `frontend/`. ⛔ Not
 * `procgenLabPanelUI.LAB_PAGES`, whose paths are relative to `index.html` and
 * whose import would pull the Golden Layout panel into a standalone page.
 */
const LAB_PAGE_DIRS = Object.freeze({
    seedling: 'seedlingDemo/watch.html',
    maze: 'mazeRoom/lab.html',
});
const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
};

/** ⚠ A generous ceiling for ONE maze solve. The whole BFS state space of the
 *  default room is 242 states, so a run of 49 solves measures in tens of ms —
 *  the number is stated so a caller raising the target can price it BEFORE
 *  pressing, which is the same discipline `costModel` applies to one run. */
const WORST_CASE_SOLVE_MS = 3;

/**
 * ⛓⛓ HOW A FRAME SAYS WHAT PRODUCED IT — the maze's OWN wording, once.
 *
 * ⛔ `describeMazeAction` is the registry's `describeAction` hook (Q-a A8) and
 * the one owner of "move E" / "wait" / "check <name>"; the icon row, the block
 * annotations and any cross-substrate queue viewer read it, and a page that
 * spelled its own would be the second authority the hook exists to prevent.
 * Frame 0 has no input — the start is not something somebody pressed — and it
 * prints an em dash rather than an empty string, so the HUD's field list never
 * silently loses a column.
 */
const describeFrameInput = (frame) => (frame?.input
    ? `${describeMazeAction(frame.input)}${frame.input.params?.refused === true
        ? ' (REFUSED — the turn passed, the player did not move)' : ''}`
    : '—');

/**
 * ⛓ ONE CELL OF THE INPUT STRIP. A move is its direction LETTER (which is also
 * the engine's own input constant); a wait and a check get a glyph, because the
 * strip is a row of single characters and `wait` would break the rhythm the
 * eye reads it by. The full sentence is the cell's `title`.
 */
const stripLetter = (entry) => {
    if (!entry) return '·';
    if (entry.actionType === ACTION_MOVE) return entry.actionId ?? '?';
    if (entry.actionType === ACTION_WAIT) return '·';
    if (entry.actionType === ACTION_LOCATION_CHECK) return '✓';
    return '?';
};

/**
 * ⛓ HOW FAST THE SOLVE REPLAY AUTOPLAYS. ⚠ THIS IS A WALL CLOCK AND IT IS
 * ALLOWED TO BE ONE: it paces an ANIMATION and decides nothing. ⛔ No budget,
 * no bound and no generated artifact reads it — the generator's budgets are
 * NODES (`?expansions=`) and the browser row drives the replay with the STEP
 * button, so nothing that makes a claim depends on this number.
 */
const PLAY_FRAME_MS = 110;

/**
 * ⛓ **ONE RESOLVER FOR EVERY REPO PATH THIS PAGE FETCHES**, against `frontend/`.
 * ⛔ `import.meta.url`-relative and never a string built from `location`: the
 * page is served from the repo root on the dev server and from `frontend/` on
 * Pages, and a path assembled from the address bar would 404 on one of them.
 * (`watchViewer.repoUrl` is the same idea; this page only ever needs the
 * `frontend/` half, so it is the whole of it.)
 */
const FRONTEND = new URL('../../', import.meta.url).href;
const frontendUrl = (path) => new URL(path, FRONTEND).href;

/**
 * ⛓⛓ **THE TWO OPTIONAL SCHEMAS, DEGRADED TO A NAMED ABSENCE** — `watchViewer`'s
 * own rule (its `loadOptionalJson`): the rule box says only the SHAPE is checked
 * without the rules schema, and the REPORT says the STRUCTURAL pass did not run
 * without the atlas one. ⛔ A data file must not be a single point of failure
 * for a control that works without it.
 */
const optionalJson = async (path, what) => {
    try {
        const res = await fetch(frontendUrl(path));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } catch (e) {
        // eslint-disable-next-line no-console
        console.warn(`${what} would not load (${e.message}) — the control that reads it `
            + 'degrades to a NAMED absence and says so on the page.');
        return null;
    }
};

export function main() {
    // ⛓ P2: the summaries' and the two legend boxes' `title=` tooltips,
    // filled from the glossary. ⛔ A link and a tooltip are the whole of this
    // page's share of P2 — no readout of it moves.
    applyGlossaryTips(document);
    const lifetimes = createLifetimeHolder({
        publish: (snap) => { window.__mazeLabLifetime = snap; },
    });

    /* ── THE PAGE'S OWN STATE. `state` is the LEVEL; everything else here is
     *    about the page (which arm, which palette entry, what was hovered). ── */
    let params = null;
    let state = null;
    let lastSolve = null;
    let payloadCheck = null;
    let hover = null;
    let editor = null;
    /** ⛓ F3 — the EDIT arm's exit / entry-gate tool (`mazeLabFeatureTools`); the SET arm's open room has its own. */
    const editFeature = createLabFeatureTool();
    /**
     * ⛓⛓ CONTENT SETS TILE-3 — **THE LOADED PACKS' DECLARED TILE KINDS** (`?packs=`; `mazeTileArt.tileKindKeys`) and
     * their art. `null` until a stack loads (no `?packs=`: never), and then every TILE KIND press refuses by name.
     * ONE adapter for the page, asking for the current declared kinds at each apply, so a session opened before the
     * packs landed checks against them all the same.
     */
    let labTileKinds = null;
    let labTileArt = null;
    let labPackNote = '';
    /** What the open room and the small pictures draw special tiles from; the packs loaded for a room add no tile to place. */
    const labPictures = createLabPictures({
        io: () => ({ ...browserPackIo(), decode: browserDecoder(), rasterise: browserRasteriser() }),
        chosen: () => ({ packs: params?.packs ?? [], tileArt: labTileArt, tileKinds: labTileKinds }),
        redraw: () => { setUi?.render(); render(); },
    });
    const labEditAdapter = createMazeEditAdapter({ tileKinds: () => labTileKinds });
    const setRoomEditAdapter = createMazeEditAdapter({ tileKinds: () => labTileKinds, loadError: setRoomLoadError });
    /**
     * ⛓⛓⛓ EDITOR v3 SLICE A2 — **THE EDIT SESSION IS THE HOME FOR `record`,
     * `edits` AND `certified`**, for the whole page life and not only in the
     * EDIT arm. ⛔ `state`'s copies of those three are PROJECTIONS, written by
     * `mazeLab.projectSession` and by nothing else; the page carried a WORLD
     * STACK (`undoStack`) until this slice and now carries base + ops, which is
     * ⚖ law (a) of `procgenCore/editCore`.
     *
     * ⛔ It is RE-OPENED, never edited, when the base record moves — a rung, a
     * directive, a LOAD. Those are not edits: they replace the level the edits
     * are edits OF, and a session that kept its op list across one would fold
     * yesterday's presses onto today's room.
     */
    let session = null;
    /** The ATTEMPT that UNDO took back last, for REDO (`mazeLabAttemptUndo`), or null. */
    let takenBack = null;
    /** ⛓ `procgenCore/editorView`'s mount, alive only while the EDIT arm is. */
    let tool = null;
    let message = '';
    let messageBad = false;
    /**
     * ⛓⛓ THE AREA LAYER — a VIEW setting and nothing else. ⛔ It is NOT in the
     * URL (⚖ constructive ruling 9: the bar describes what was BUILT, and which
     * layer a reader is looking at is not part of that), and it never resets
     * the ladder: stepping the layers re-DRAWS, it does not re-generate.
     */
    let areaLayer = 'all';
    /**
     * ⛓⛓⛓ ARC 2 SLICE 4 — **THE SOLVE REPLAY.** `null` until SOLVE produces a
     * plan; then `{frames, index, playing}` where `frames` is
     * `mazeLab.planFrames`' output — one frame per position along the plan,
     * each carrying the player's cell and `state.blocks` VERBATIM.
     *
     * ⛔ It is CLEARED by anything that changes the world (a new rung, an edit,
     * an undo, a load): a replay of a plan through a level that has moved under
     * it would be an animation of a walk nobody can take.
     */
    let play = null;
    let playTimer = null;
    /**
     * ⛓ HOW FAST PLAY ADVANCES, in ms — a VIEW setting like `areaLayer`, ⛔ NOT
     * in the URL (⚖ ruling 9). `PLAY_FRAME_MS` is where it starts; the range
     * beside the scrub moves it, and a change while PLAY is running restarts
     * the interval so the slider's number is the interval that is actually
     * running rather than the one the next press will use.
     */
    let playRateMs = PLAY_FRAME_MS;
    /**
     * ⛓⛓⛓ SLICE S2b — **THE HAND WALK IN PROGRESS**, or `null` outside a
     * session. `mazeLabWalk.createWalkSession`'s object: the queue, the frames,
     * the counters, `fold()` and `roundTrip()`.
     *
     * ⛔ It is ENDED, not merely cleared, by everything that ends a replay — an
     * edit, a rung, a LOAD — because a session's frames are frames OF a level
     * and the level moved. Retiring the arm ends it too: an un-stopped drive is
     * lost, and a STOPPED one survives in the walk box because the DOM does.
     */
    let walk = null;
    /**
     * ⛓⛓⛓ **WHAT THE PAGE SAYS ABOUT THE WALK** — `{moves, refused, waits,
     * reachedGoal, roundTrip}`, or `null` when this level has had no hand walk.
     *
     * ⛔ ONE object, and it OUTLIVES the session on purpose: STOP ends the drive
     * and the round trip it measured is the thing a reader most wants after it.
     * `roundTrip` stays `null` until STOP has actually run one — a readout that
     * reported an acceptance row before it was measured would be the page
     * claiming a check it never made. Dropped the moment the level moves
     * (`clearPlay`), because the evidence is evidence about THAT level.
     */
    let walkReport = null;
    /** The walk box's own note — separate from `say`, exactly as the SET arm's
     *  `setLoadNote` is, and for the same reason: two documents, two intakes. */
    let walkNote = '';
    let walkNoteBad = false;

    /**
     * ⛓⛓⛓ **THE ONE ANSWER TO "WHICH FRAME IS ON SCREEN"**, and it is
     * deliberately ONE function rather than several agreeing ones.
     *
     * The element overlay is handed its `blocks`, the frame HUD prints its
     * fields and the readout PUBLISHES them — so `window.__mazeLab.play.blocks`
     * is not a claim ABOUT the picture, it is the picture's own argument. A
     * build that drew the level's INITIAL layout during a replay (`world.blocks`
     * rather than `state.blocks`) therefore moves the readout too, and the
     * browser row's "the block moved between frames" claim can see it. Two
     * functions would have let the picture be wrong while the readout stayed
     * right, which is the echo/value split (trap 269) reappearing inside one
     * page — and S1 widened the law rather than adding a second reader: the
     * HUD's `turn`, `inventory` and `input` come through the same door.
     */
    const shownFrame = () => (play ? play.frames[play.index] : null);
    const overlayBlocks = () => shownFrame()?.blocks ?? null;
    /**
     * ⛓⛓ SLICE 4 — THE OPTIONAL HOST BRIDGE. `null` STANDALONE, and that is
     * not a fallback: `mazeLabBridge.js` is never even FETCHED without
     * `?iframeId=` (see `installBridge`), so the page a person opens at
     * :8000 has the module graph slice 3 measured, unchanged.
     *
     * ⛔ EVERY USE IS `bridge?.`, so the hosted and standalone pages run the
     * SAME code down to one optional call — the layout-consistency payoff
     * ⚖ ruling 6 bought the iframe for is only real if the document is
     * genuinely the same document.
     */
    let bridge = null;
    /** ⛓ leave-lab-without-close — the room another panel waits for, or none. ⛔ Page state: a source switch keeps it. */
    const opening = createOpeningKeeper();

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ EDITOR v3 E2c — THE SET ARM'S STATE
     * ══════════════════════════════════════════════════════════════════
     *
     * ⛔ **THE HELD DOCUMENTS AND THE SESSION ARE TWO DIFFERENT FACTS, AND BOTH
     * ARE KEPT.** `heldLibrary` is the document AS LOADED — it is what
     * `mazeSetAdapter`'s `librarySource` resolves a `library` base against, and
     * that base CHECKS THE ID (⚖ ruling 2, §26.6), so a page that kept only the
     * session's folded record would have nothing to answer with. `setSession`
     * is where the EDITS live, and its `record()` is the one truth about what
     * the arm is showing.
     *
     * ⛓ `setSource` is HOW the library arrived. It exists because `?library=`
     * is COPIED FORWARD by the URL writer (it is not a parameter this page
     * owns): a paste after a `?library=` boot leaves a bar naming a document
     * nobody is editing, and this is the field that says so out loud instead of
     * letting the address be the only account.
     */
    let setAdapter = null;
    let setSession = null;
    /** ⛓ The lifted mount, alive only while the SET arm is. */
    let setUi = null;
    /** ⛓ The SET arm's own lifetime, so a LOAD arriving later can remount on it. */
    let setArmLt = null;
    /**
     * ⛓⛓⛓ **THE ROOM SESSION, AND IT LIVES INSIDE THE SET ARM'S LIFETIME.**
     *
     * ⛔⛔ NOT behind `#source=edit`. §27.1 #5: switching the selector RETIRES
     * this arm, which takes the LIBRARY session with it — a person who opened a
     * room that way would find the set's whole op list gone. The room is a
     * `mazeEditAdapter` session over ONE entry's world, mounted on the SAME
     * `#canvas` the EDIT arm uses, under `setArmLt`.
     *
     * ⛓ Three variables and each is one fact: WHICH entry, the SESSION its
     * edits live in, and the `editorView` mount that is drawing it. The
     * PALETTE is a fourth, and it is per-room because it is built from the
     * ROOM's own `itemLib`/`obstacleLib` — the lab level's would offer items
     * this entry does not have.
     */
    let setRoomIndex = null;
    /** ⛓ …and how that room goes along when the set changes around it (`setRoomFollow.js`); null with no room open. */
    let setRoomFollow = null;
    let setRoomSess = null;
    /** ⛓ lab-placed-items — the items that room was opened with, for the CLOSE's report (`placedItemsSince`). */
    let setRoomItems = null;
    let setRoomTool = null;
    /**
     * ⛓ F3 lab-maze-exits-entry-gates — **THE OPEN ROOM'S OWN LIFETIME**, retired when the room closes or is dropped.
     * ⛔ The room's editor used to register on `setArmLt`, which outlives every room: `destroy()` does not (and must
     * not) retire the page's lifetime, so each room ever opened left its canvas `click` and key listeners live. A
     * second room's click then ran the CLOSED room's tool first, which applied to the dead session and re-rendered the
     * page above the canvas before the live tool read the cell, so the click landed rows off (measured in
     * `maze-lab-authored-exit-and-gate`: three `cellAt` reads on one click, the third after a 600 px shift).
     */
    let setRoomLt = null;
    let setRoomLtGen = 0;
    let setRoomEditor = null;
    let setFeature = createLabFeatureTool();
    /**
     * ⛓⛓ F7 lab-maze-hand-rules — **THE HAND RULE TOOL'S STATE, THE CHECK'S AND THE FULL CHECKS'** (`mazeHandRuleTool`).
     * The tool is the SET arm's open room's; a hand rule is SET-entry data, written by ONE `replace-room` of the set
     * session. Every verdict comes from `mazeHandRuleWorker.js` (a module worker): nothing heavy runs on this thread.
     * Declared here, before any render can read them.
     */
    const handTool = { armed: false, room: null, draft: null, isNew: false, editor: null, refusal: null, key: null };
    const handCheck = { record: null, result: null, checking: false, error: null };
    /**
     * ⛓⛓ lab-maze-export-worker — **THE SET'S EXPORT, IN ONE WARM WORKER** (`mazeExportDerivations.js`). Created with the
     * first SET-arm mount; every set change starts a run, the set binding reads the result (REPORT, the doors, the rule
     * targets), and the hand badges read the SAME result. Nothing derives the export on this thread.
     */
    let exportRuns = null;
    const handFull = new Map();
    let handListKey = null;
    let handDownloadNote = null;
    let handDownloadLt = null;
    let heldLibrary = null;
    let heldOverlay = null;
    let setSource = null;
    /**
     * ⛓⛓ F2 lab-maze-derived-view-copy (⚖ the maintainer Q2; ⚖ js-35 (a)–(e)) — **THE ORIGINAL ROOM THE HOST SENT BESIDE THE
     * DOCUMENT** (`procgenLab:load`'s optional `original`, `{region_id, playable_payload, map_document?}`): only a
     * VIEW-ONLY room 0's, and only the press reads it. ⛔ RUNTIME ONLY: never in the record, never filed, never
     * downloaded, never stored. `pendingOriginal` rides one host load into `holdLibrary`; every load — a host's without
     * one, a paste, Recent sets, a world — replaces or drops it.
     */
    let heldOriginal = null;
    let pendingOriginal = null;
    /**
     * pipeline-edit-lost-parts — `{destination, payload}`: room 0 as the host sent it, when its load said which kind of
     * world the closed room goes back into; else null. Held, replaced and dropped with `heldOriginal`.
     */
    let heldForWorld = null;
    let pendingDestination = null;
    /**
     * lab-close-once (⚖ the maintainer 2026-12-25) — was the held library handed over by an Edit button (its load came with an
     * `opening`)? Then there is no Hand rule tool: the world the room goes back into never uses such a rule. It belongs to
     * the LIBRARY, so it outlives the CLOSE, and the next document drops it.
     */
    let heldFromEdit = false;
    let pendingFromEdit = false;
    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE WORLD, BESIDE THE LIBRARY.** A world
     * is held INSTEAD of a library, never as well: its parts ARE the documents,
     * and a library loaded under a world would be a third document the world's
     * manifest does not name. ⛔ `heldWorld !== null` is the ONE test the arm
     * branches on, so there is no second way to ask which document is open.
     */
    let heldWorld = null;
    let heldWorldDocs = null;
    /**
     * ⛓⛓ EDITOR INTEGRATION W4 — **THE ROOM OPEN IN THE OTHER SUBSTRATE'S
     * PAGE**, or `null`. ⛔ A THIRD session beside the strip's and the maze
     * room's (§21.5 grew a row): it lives in ITS page, its `Ctrl+Z` is that
     * page's, and what this page holds is the door and the frame.
     */
    let foreignRoom = null;
    /** ⛓ A frame whose page did not open the room: it stays in view, because its status line says why. */
    let refusedForeignFrame = null;
    /** ⛓ …and which substrate the LAST foreign room was, so the sentence the
     *  fold prints can name it after the session has already been dropped.
     *  ⛔ DECLARED HERE and not beside its writer: a `let` declared below an
     *  arrow function that reads it is in its temporal dead zone if anything
     *  calls that function during mount ([[feedback_mount_time_call_hits_tdz]]). */
    let foreignSubstrateWas = null;
    let worldParts = null;
    let worldDeps = null;
    let worldNotes = [];
    /** The LOAD box's own note — separate from `say`, which is the page's. */
    let setLoadNote = '';
    let setLoadBad = false;
    /** The served index, FILTERED to the packs this arm can open. `null` until fetched. */
    let servedRows = null;
    /**
     * ⛓⛓ The two optional schemas, fetched ONCE and only for the SET arm.
     *
     * ⛔ **EVERY PATH THAT CAN HOLD A LIBRARY AWAITS `ensureSetSchemas` FIRST**,
     * and that is an ORDERING the code enforces rather than a convention:
     * `createMazeSetAdapter` CAPTURES `rulesSchema` at construction, so a
     * session opened before the fetch landed would check authored rules against
     * nothing for the rest of its life — and the page would say the rule
     * validated. Found by reading the capture, not by a row.
     */
    let rulesSchema = null;
    let atlasSchema = null;
    let setSchemasPromise = null;

    const say = (text, bad = false) => { message = text; messageBad = bad; };
    /**
     * ⛓ MAZE EDITOR TOOLS (B2) — **A SENTENCE IS PAINTED WHEN IT IS SAID**, as the world map's is (step A): what both room
     * editors (EDIT's, and SET's open room since F4) are given. `say` only stores the message and `render()` paints it; an
     * applied edit renders through `onChange`, but a REFUSAL (a FILL with no tile armed, a CLEAR of nothing, a strike tool
     * with no strike item) reports no change, so its sentence waited for the next hover.
     */
    const sayNow = (text, bad = false) => {
        say(text, bad);
        $('status').textContent = message || '—';
        $('status').className = messageBad ? 'bad' : 'ok';
    };

    /**
     * ⛓⛓⛓ **THE ONE PLACE A NEW BASE RECORD ARRIVES.** Every `generateStep`,
     * every directive, every LOAD lands here, so there is one answer to *what
     * is this page editing* and one moment at which the op list is allowed to
     * reset.
     */
    const put = (at) => { ({ state, session, takenBack } = at); return state; };
    const adopt = (next) => put(arrive(next, { adapter: labEditAdapter }));
    /** The EDIT tool's session: always the current one, so the armed tool and the clip outlive an UNDO of an ATTEMPT. */
    const toolSession = {
        apply: (op) => session.apply(op), ops: () => session.ops(), record: () => session.record(),
    };

    /** ⛓ THE SESSION CHANGED — put its three answers back on the state. ⛔ The
     *  ONE writer of `record`/`edits`/`certified` on this page. */
    const sync = () => { state = projectSession(state, session); };

    /**
     * ⛓ THE PALETTE'S EDITOR — created lazily because it needs the level's own
     * libraries, and re-created when a LOAD brings different ones.
     */
    const ensureEditor = () => {
        if (!editor) {
            editor = new MazeRoomEditor({
                itemLib: state.record.itemLib ?? DEFAULT_ITEMS,
                obstacleLib: brushObstacles(state.record.obstacleLib ?? DEFAULT_OBSTACLES),
            });
            editor.setTileKinds(labTileKinds);
        }
        return editor;
    };

    /**
     * ⛓⛓ **THE PALETTE, AS AN OP TEMPLATE** — `MazeRoomEditor.opFor` is the one
     * place the editor's private selection (`selectedItemId`,
     * `selectedObstacleId`) is spent, and it was already the ONE op builder a
     * press used. ⛔ `editorView` never sees a palette; it asks for an op.
     */
    const brushOp = (tx, ty) => (editFeature.armed
        ? editFeature.opAt(canvasWorld(), tx, ty) : ensureEditor().opFor(tx, ty));

    /**
     * ⛓ **WHAT A FLOOD PAINTS** — the CURRENT palette tile, and only a tile.
     * ⛔ A descriptor with no `entity` key emits `setTile` alone
     * (`mazeWriteOps` emits ops only for the fields the descriptor presents),
     * so a fill repaints the floor of a component without erasing what stands
     * on it. `null` when the palette names something that is not a tile — the
     * view refuses by name rather than flooding with a guess.
     */
    const floodTarget = () => {
        if (editFeature.armed) return null;
        const t = ensureEditor().selectedType;
        if (t === PALETTE_TYPES.FLOOR) return { tile: 'floor' };
        if (t === PALETTE_TYPES.WALL) return { tile: 'wall' };
        return null;
    };

    /** ⛓ THE TWO PASTE FILTERS, read AT THE PRESS (the read-at-press law). */
    const pasteOptions = () => ({
        tilesOnly: $('labPasteTiles').checked,
        entitiesOnly: $('labPasteEntities').checked,
    });

    /**
     * ⛓⛓⛓ **§9.4's TWO BOUNDS, COUNTED OFF THE CLIP AND SAID BEFORE THE PASTE
     * LANDS.** ⛔ They are the MAZE's and `editorView` cannot know either — it
     * only guarantees that whatever this function names is printed first:
     *
     *  · **a pasted `setButton` DUPLICATES its resolved index** — the op shape
     *    carries the index on purpose (a replay must not allocate a different
     *    one), and `applyEditOp` does not refuse a duplicate, so two cells end
     *    up pressing one door;
     *  · **the ENTRANCE is a SINGLETON** — `setEntrance` MOVES the world's only
     *    one, and the cell it came from silently stops being the entrance.
     *
     * ⚠ Measured, not assumed: both are pinned by `mazeEditAdapter.test.js`.
     */
    const clipWarnings = (clip) => {
        const parts = (clip?.cells ?? []).flat().map((d) => d?.entity).filter(Boolean);
        const buttons = parts.filter((e) => e.button !== undefined).length;
        const entrances = parts.filter((e) => e.entrance).length;
        const out = [];
        if (buttons) {
            out.push(`this clip carries ${buttons} BUTTON(s) — a paste places a SECOND cell `
                + 'holding the same `button_A{n}`, so two cells will press one door');
        }
        if (entrances) {
            out.push('this clip carries the ENTRANCE — it is a SINGLETON, so a paste MOVES it '
                + 'and the cell it came from stops being the entrance');
        }
        return out;
    };

    /**
     * ⛓⛓ **THE PAGE'S COMMAND ROWS** — `editorView` adds the four tools and
     * `Escape`, and binds `Ctrl/Cmd+Z` to the row whose id is `undo`. ⛔ ONE
     * table: the buttons below and the keys are both views of it.
     */
    const undoCommand = {
        id: 'undo',
        label: 'UNDO one edit',
        key: 'u',
        run: () => {
            const undone = undoOn({ state, session, takenBack }, { adapter: labEditAdapter });
            if (undone === null) {
                say('nothing to undo — this level carries no manual edit');
                render();
                return;
            }
            put(undone.at);
            lastSolve = null;
            clearPlay();
            say(undone.attempt ? ATTEMPT_UNDO_TEXTS.undone(undone.attempt)
                : 'undid one edit — UNDO is the FOLD over a shorter list, not a stack pop, so '
                + 'the level is byte-identical to one that never had it. Still UNCERTIFIED '
                + '(nothing has solved the world on screen)');
            render();
        },
    };

    /**
     * ⛓⛓ **REDO** (Seedling editor E1, shared with this page) — the session's
     * `redo`, which re-applies the last undone op; a new edit clears the list.
     * `Ctrl/Cmd+Shift+Z` and `Ctrl/Cmd+Y` resolve to this row (`REDO_COMMAND_ID`).
     */
    const redoCommand = {
        id: REDO_COMMAND_ID,
        label: 'REDO one edit',
        run: () => {
            const redone = redoOn({ state, session, takenBack }, { adapter: labEditAdapter });
            if (redone === null) {
                say('nothing to redo — no edit has been undone since the last one');
                render();
                return;
            }
            put(redone.at);
            lastSolve = null;
            clearPlay();
            say(redone.attempt ? ATTEMPT_UNDO_TEXTS.redone(redone.attempt)
                : `redid one edit — ${redoCountOf(redone.at)} more can be redone. Still UNCERTIFIED`);
            render();
        },
    };

    /**
     * ⛓⛓ THE REPLAY DIES WITH THE WORLD IT IS A REPLAY OF. ⛔ Called from every
     * place that already sets `lastSolve = null` — a new rung, a directed
     * attempt, an edit, an undo, a load — because a plan animated over a level
     * that has moved under it is a picture of a walk nobody can take. The timer
     * is cleared first: an interval that outlived its frames would index past
     * the end of an array that no longer exists.
     */
    const stopPlaying = () => {
        if (playTimer !== null) clearInterval(playTimer);
        playTimer = null;
        if (play) play = { ...play, playing: false };
    };
    /**
     * ⛓⛓ AND IT ENDS THE HAND WALK TOO (S2b). ⛔ The callers are the same set —
     * a rung, a directive, an edit, an undo, a LOAD — and they are exactly the
     * events that replace the level a session's frames are frames OF. A walk
     * that survived one would keep appending presses to a queue whose engine
     * states belong to a world that is no longer on screen.
     */
    const clearPlay = () => {
        stopPlaying();
        play = null;
        walk = null;
        walkReport = null;
    };
    /**
     * ⛓⛓ **THE ONE WRITER OF `play.index`.** ⛔ Every control that moves the
     * cursor — ⏮, ◀, ▶, the autoplay tick, the scrub and a click on the input
     * strip — lands here, so the clamp is written once and the render that
     * makes the knob agree with the index happens for all of them. It was
     * inside `mount()` when the only callers were the four buttons; the scrub
     * and the strip are built by `renderSolvePanel`, which is not.
     */
    const seekFrame = (to) => {
        if (!play) return;
        const n = play.frames.length;
        play = { ...play, index: Math.max(0, Math.min(n - 1, to)) };
        render();
    };

    /* ══════════════════════════════════════════════════════════════════
     * THE URL — written at every press, read only at boot
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛔ `history.replaceState` AND NOT AN ASSIGNMENT TO `location.search`. The
     * latter NAVIGATES, which is the reload the SWITCH arc removed; this
     * rewrites the bar in place and the page keeps its state.
     *
     * ⚠ IT REWRITES THE PARAMETERS IT OWNS AND COPIES THE REST, from the bar as
     * it stands — so a parameter this page does not know about survives a press
     * instead of being silently dropped.
     */
    const writeUrl = () => {
        if (!state) return;
        /**
         * ⛓⛓ DEDUP M4 — **THE BAR IS `labUrlFields`' PROJECTION**, which is the
         * identity minus two fields it names as omissions. This line is where
         * the defect happened: `elements` was added to the reader, the form,
         * the identity line and the model, and missed HERE, so the SELECTOR
         * built the gadget and handed back a bar naming no element — a link to
         * a level it does not describe. A field added to `identityFields` now
         * reaches the bar without anyone remembering to come here, and the
         * omissions are a row in `mazeLab.test.js` rather than a comment.
         */
        const search = writeLabParams(window.location.search, {
            source: params.source,
            ...labUrlFields(state),
            /** ⛓ MAZE CONVERTED LINK — kept while the link's room is on screen, deleted once it is replaced. */
            presetLink: state.presetLink?.asked ?? null,
            /** ⛓ S2 — the wall maze's recipe, on the same terms. */
            wallMaze: wallMazeOfState(state),
        });
        window.history.replaceState(null, '', `${window.location.pathname}?${search}`);
    };

    /* ══════════════════════════════════════════════════════════════════
     * THE CANVAS
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛓⛓ ONE DRAW, THREE PASSES: the world through `mazeRoomRender.drawWorld`
     * — the SAME function `mazeRoomUI` calls, pixel-gated — then the PLAN and
     * then the hovered cell, both on top.
     *
     * ⛔ THE OVERLAYS ARE NOT INSIDE `drawWorld`. A plan is a fact about a
     * SOLVE and a hover is a fact about a MOUSE; neither is a property of the
     * world, and putting them in the renderer would mean the panel had to pass
     * `plan: null` forever to say it has no solver.
     */
    /**
     * ⛓⛓⛓ A REFUSED **DIRECTIVE** MEANS THERE IS NO LEVEL TO SHOW. The run did
     * not produce what was asked for, so the page draws nothing and prints the
     * reason where the level would be. ⛔ An area graph that refused is a
     * different case: the room the carve built IS the level this run produced
     * (it simply has no locks), so it is drawn, with the module's reason beside
     * it — ⚖ the honest 11x11-at-two-keys state, which the acceptance table
     * says is most seeds.
     */
    const requireRefusal = () => state?.requireResult?.refused ?? null;

    /**
     * ⛓⛓⛓ EDITOR v3 E2c — **WHICH WORLD IS ON `#canvas`, IN ONE FUNCTION.**
     *
     * ⛔ In the SET arm the canvas belongs to the OPEN ROOM — a `mazeEditAdapter`
     * session over ONE library entry — and with no room open there is nothing
     * to draw. The level the other three arms hold is not this library's, and
     * painting it under a library somebody is editing would be a picture of the
     * wrong document beside a readout about the right one.
     *
     * ⛓ ONE function rather than two agreeing ones, for `overlayBlocks`' reason:
     * `draw`, `cellAt` and the hover all ask THIS, so a build that drew one
     * world and addressed another cannot exist.
     */
    const canvasWorld = () => (params?.source === SOURCES.SET
        ? (setRoomSess ? setRoomSess.record() : null)
        : state?.record ?? null);

    /**
     * ⛓⛓ MAZE LINK WIRES (step 3, ⚖ the maintainer 2026-11-11 "Maze link overlay") — **THE WIRES OF THE ROOM ON THE CANVAS**,
     * `null` while no editor tool is mounted (the overlay is the tool's; outside EDIT, or the SET arm with no room
     * open, nothing draws them). Read off `canvasWorld()`, the same answer `draw` and `cellAt` use, so the wires and
     * the room cannot disagree about which room it is. `#labShowLinks` (default ON, as E2's `#genEditShowLinks`)
     * decides whether they are DRAWN; the groups are reported either way.
     */
    const linkView = () => {
        if (!(params?.source === SOURCES.SET ? setRoomTool : tool)) return null;
        const world = canvasWorld();
        if (!world) return null;
        const groups = linkGroups(world);
        const shown = $('labShowLinks')?.checked !== false;
        return { groups, shown, shapes: shown ? linkShapes(groups) : [] };
    };
    const linkOverlay = () => linkView()?.shapes ?? [];

    /** ⛓ F2 — what the lab's feature pass drew on the last draw (`mazeLabFeatureDraw.drawLabFeatures`), for the readout. */
    let lastFeatureDraw = null;
    let lastToolDraw = null;
    const draw = () => {
        const canvas = $('canvas');
        if (!state) return;
        /**
         * ⛓⛓ **THE EDITING OUTLINE IS A FACT ABOUT WHETHER A CLICK PAINTS, AND
         * IT IS DECIDED HERE RATHER THAN AT MOUNT.** ⛔ A DEFECT THIS SLICE'S
         * BROWSER ROW FOUND: it was set once in `mount()`, which for the SET arm
         * runs BEFORE any room is open — so opening one gave a canvas that
         * painted with no outline, and closing it left the outline on a canvas
         * that had nothing to paint. `mount` answers *which arm*; only `draw`
         * answers *is there a room under the cursor*.
         */
        canvas.classList.toggle('editing', params.source === SOURCES.EDIT
            || (params.source === SOURCES.SET && setRoomSess !== null));
        const w = canvasWorld();
        if (!w) {
            canvas.hidden = true;
            return;
        }
        canvas.width = w.width * TILE_PX;
        canvas.height = w.height * TILE_PX;
        const ctx = canvas.getContext('2d');
        // ⛓ A refused DIRECTIVE is a fact about the LADDER; a library room is
        //   not one of its rungs, so it draws regardless.
        if (params.source !== SOURCES.SET && requireRefusal()) {
            canvas.hidden = true;
            return;
        }
        canvas.hidden = false;
        /**
         * ⛓ DURING A REPLAY THE PLAYER IS DRAWN AT THE FRAME'S CELL — through
         * `plainView`'s own `playerPos` field, which the renderer has always
         * had and this page has never used (it had no play). `null` outside a
         * replay, which is the pre-play view `drawWorld` already documents.
         */
        drawWorld(ctx, w, plainView({
            tilePx: TILE_PX,
            playerPos: shownFrame()?.player ?? null,
            broken: shownFrame()?.broken ?? null,
            facing: shownFrame()?.facing ?? null,
            blocks: overlayBlocks(),
            latched: shownFrame()?.latched ?? null,
        }));
        // ⛓ CONTENT SETS TILE-3 — the placed tile kinds, beside drawWorld (the panel's own pass), by the declared kinds
        //   of `?packs=`, else by its own pack (`mazeTilePacks.js`; not installed: the placeholder). Nothing without one.
        //   Then the room's characters.
        drawRoomExtras(ctx, w, { tilePx: TILE_PX, playerPos: shownFrame()?.player ?? null, ...labPictures.art() });
        // ⛓ F2 lab-maze-derived-view-copy (⚖ the maintainer R5 "with every feature drawn") — the features `drawWorld` has no art
        //   for (entry gates, a shared world's owner edges), a LAB-ONLY pass, on the SET arm's open room.
        //   ⛔ Not in `drawWorld`: that is the panel's draw too. Draw only (⚖ design-13 D13-4).
        lastFeatureDraw = params.source === SOURCES.SET ? drawLabFeatures(ctx, w, { tilePx: TILE_PX }) : null;
        // ⛓ F3 lab-maze-exits-entry-gates — TOOL-TIME overlays, only while an exit / gate tool is armed (so no canvas
        //   without one moves): the EDIT arm's entry gates (the SET arm's pass above already draws them), and the
        //   selected interior exit's outline.
        {
            const feat = params.source === SOURCES.SET ? (setRoomSess ? setFeature : null)
                : params.source === SOURCES.EDIT ? editFeature : null;
            lastToolDraw = null;
            if (feat?.armed || feat?.ruleLock.waits(w)) { // ⛓ F8: a changed rule that waits keeps its lock marked
                const gates = params.source === SOURCES.EDIT && feat.armed === 'gate'
                    ? drawEntryGates(ctx, w, { tilePx: TILE_PX }) : null;
                const sel = feat.armed === 'exit' ? feat.selectedIn(w) : null;
                drawSelectedExit(ctx, sel, { tilePx: TILE_PX });
                // ⛓ F4 — the selected strike feature's outline, and the tiles a rock or pole is struck from.
                const struck = feat.strike.selectedIn(w) ?? feat.mechanism.selectedIn(w) // ⛓ F5: or the selected button, trap or pulser
                    ?? feat.ruleLock.selectedIn(w);
                drawSelectedExit(ctx, struck, { tilePx: TILE_PX });
                lastToolDraw = {
                    armed: feat.armed, selectedExit: sel?.exit_id ?? null, gatesDrawn: gates,
                    selected: struck ? `${struck.x},${struck.y}` : null,
                    stancesDrawn: drawStrikeStances(ctx, w, struck, { tilePx: TILE_PX, action: feat.strike.stanceActionIn(w) }),
                };
            }
        }
        // ⛓ CONTENT SETS PASS-1 — a placed kind whose baked pass differs from what `?packs=` declares now is DRIFT,
        //   said by name beside the picker (`mazeTileKinds.placedTileKindDrift`). Never re-lowered: the world is kept.
        const driftNote = $('labTileKindNote');
        if (driftNote && labTileKinds) {
            const drift = placedTileKindDrift(w, labTileKinds);
            driftNote.textContent = [labPackNote, ...drift.map((d) => `⚠ ${d.description}`)].join(' ');
        }
        /**
         * ⛔⛔ EDITOR v3 E2c — **THE THREE SIBLING OVERLAYS ARE THE LAB LEVEL'S,
         * AND THEY DO NOT DRAW OVER A LIBRARY ROOM.** The area graph, the
         * gadget and the solve plan are all facts about `state.model` — the
         * level `?seed=` built. A library ENTRY is a different document
         * entirely, and painting the ladder's doors and keys over somebody
         * else's room would be an overlay of the wrong subject drawn in a
         * picture that looks right.
         */
        if (params.source !== SOURCES.SET) {
            // ⛓ THE GRAPH, over the grid — the sibling draw, layer by layer.
            drawAreaOverlay(ctx, state.model?.areas ?? null, { tilePx: TILE_PX, layer: areaLayer });
            /**
             * ⛓⛓ THE GADGET, over both — the second sibling. `blocks` is the ONE
             * answer (`overlayBlocks`), so the picture and the readout cannot
             * disagree about where the block is.
             */
            drawElementOverlay(ctx, state.model?.elements ?? null, {
                tilePx: TILE_PX, layer: areaLayer, blocks: overlayBlocks(),
            });

            /**
             * ⛓⛓ THE ROUTE LINE READS THE FRAMES `play` ALREADY HOLDS (dedup
             * M2). It called `planCells` here — a SECOND full replay of the
             * whole walk, on EVERY repaint, for positions the frames beside it
             * already carry. `play` is non-null exactly when the plan replayed,
             * so there is no case this drops.
             */
            const cells = play ? play.frames.map((f) => f.player) : null;
            if (cells && cells.length > 1) {
                ctx.save();
                ctx.strokeStyle = COLORS.player;
                ctx.lineWidth = 2.5;
                ctx.globalAlpha = 0.85;
                ctx.beginPath();
                cells.forEach((c, i) => {
                    const x = c.x * TILE_PX + TILE_PX / 2;
                    const y = c.y * TILE_PX + TILE_PX / 2;
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                });
                ctx.stroke();
                ctx.restore();
            }
        }
        if (hover) {
            ctx.save();
            ctx.strokeStyle = '#ffd75f';
            ctx.lineWidth = 2;
            ctx.strokeRect(hover.tx * TILE_PX + 1, hover.ty * TILE_PX + 1,
                TILE_PX - 2, TILE_PX - 2);
            ctx.restore();
        }
    };

    /**
     * ⛔ THE CELL A POINT NAMES IS `labView.tileAtPoint`'s ANSWER, derived from
     * the ROOM's dimensions and the ELEMENT's on-screen size — never from
     * `TILE_PX`, which is the canvas's INTRINSIC scale and says nothing about
     * how the browser is presenting it. ⚠ An out-of-range point REFUSES rather
     * than clamping, so this catches and reports instead of silently naming the
     * last cell.
     */
    const cellAt = (event) => {
        const canvas = $('canvas');
        const rect = canvas.getBoundingClientRect();
        /**
         * ⛓ EDITOR v3 E2c — THE DIMENSIONS COME FROM `canvasWorld()`, the same
         * function `draw` paints from. ⛔ `state.record` was right while the
         * canvas could only ever hold the lab's own level; under the SET arm it
         * holds one library ENTRY, whose room is a different size, and a build
         * that addressed cells by the lab level's dimensions would paint the
         * wrong tile on any entry that is not 11x11.
         */
        const world = canvasWorld();
        if (!world) return null;
        try {
            return tileAtPoint({
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
                width: rect.width,
                height: rect.height,
                cols: world.width,
                rows: world.height,
            });
        } catch {
            return null;
        }
    };

    /* ══════════════════════════════════════════════════════════════════
     * THE PANES
     * ══════════════════════════════════════════════════════════════════ */

    const renderTrace = () => {
        const box = $('labTrace');
        box.textContent = '';
        const rows = generationRows(state?.trace ?? []);
        if (rows.length === 0) {
            box.appendChild(el('div', 'traceNone',
                'no attempts yet — the SKELETON is the open room and its goal, before any '
                + 'template is drawn.'));
            return;
        }
        for (const r of rows) {
            const row = el('div', `tr ${r.outcome === 'KEPT' ? 'kept' : ''}`);
            const head = el('div');
            head.appendChild(el('b', null, r.label));
            head.appendChild(document.createTextNode(' '));
            head.appendChild(el('span', null, r.instance));
            if (r.at) head.appendChild(el('span', null, ` ${r.at}`));
            head.appendChild(document.createTextNode(' '));
            head.appendChild(el('span', r.outcome === 'KEPT' ? 'g' : 'o', r.outcome));
            if (r.verdict) head.appendChild(el('span', 's', ` ${r.verdict}`));
            if (r.ticks !== null) head.appendChild(el('span', null, ` ${r.ticks} step(s)`));
            row.appendChild(head);
            // ⛔ VERBATIM, both of them, and as two lines because they are two
            // claims: HOW the oracle decided, and WHAT the solver said.
            if (r.classifiedBy) row.appendChild(el('div', 'rj', `classified by: ${r.classifiedBy}`));
            if (r.reasonText) row.appendChild(el('div', 'rj', r.reasonText));
            box.appendChild(row);
        }
    };

    /**
     * ⛓⛓⛓ THE CATALOGUE + RESTRICT. ⚖ Ruling 1: *"a list of things that can be
     * generated"* + *"choose the sub-roster a run may draw from"*.
     *
     * ⛔ THE EXCLUDED ROWS ARE IN IT (the v1 maze palette declares none, and the
     * branch is written anyway — a list that could not show what a palette
     * CANNOT generate would be the graceful-skip shape wearing a roster's
     * clothes, and slice 6's yield table is expected to produce exclusions).
     */
    const renderRoster = () => {
        const box = $('labRoster');
        box.textContent = '';
        const cat = labCatalogue(state.biome);
        const picked = new Set(state.roster?.axis === 'families' ? state.roster.names : []);
        for (const g of cat.groups) {
            const fam = el('div', 'catFamily');
            const head = el('div', 'catHead');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.className = 'famBox';
            cb.dataset.family = g.family;
            cb.checked = !state.roster || picked.has(g.family);
            lifetimes.current().on(cb, 'change', () => {
                const on = [...document.querySelectorAll('#labRoster .famBox')]
                    .filter((b) => b.checked).map((b) => b.dataset.family);
                /**
                 * ⛔ ALL-TICKED IS **NO RESTRICTION**, not a restriction naming
                 * everything. The two are different questions and
                 * `restrictPalette` names the palette differently for each, so a
                 * page that wrote one when a person meant the other would put a
                 * roster in the payload nobody asked for.
                 */
                const all = on.length === cat.groups.length;
                try {
                    adopt(Object.freeze({
                        ...state,
                        roster: all ? null : { axis: 'families', names: on },
                    }));
                    say(all ? 'the WHOLE roster — no restriction'
                        : `restricted to families [${on.join(', ')}]`);
                } catch (e) {
                    say(e.message, true);
                }
                render();
            });
            head.appendChild(cb);
            head.appendChild(document.createTextNode(` ${g.family}`));
            fam.appendChild(head);
            for (const t of g.templates) {
                const row = el('div', 'catRow');
                row.appendChild(el('b', null, t.name));
                if (t.why) row.appendChild(el('div', 'rj', t.why));
                fam.appendChild(row);
                fam.appendChild(directedForm(t));
            }
            for (const x of g.excluded) {
                const row = el('div', 'catRow excluded');
                row.appendChild(el('b', null, x.name));
                if (x.cause) row.appendChild(el('div', 'rj', x.cause));
                fam.appendChild(row);
            }
            box.appendChild(fam);
        }
        $('labRosterNote').textContent = `${cat.counts.templates} template(s) in `
            + `${cat.counts.families} family(ies)${cat.counts.excluded
                ? `, ${cat.counts.excluded} excluded` : ''}`;
    };

    /**
     * ⛓⛓⛓ VERB 2 — the per-row parameter form and its ATTEMPT button. ⚖ Ruling
     * 1: *"a button to make the generator attempt to generate that specific
     * thing."*
     *
     * ⛔ THE COST IS PRINTED BESIDE THE BUTTON, before it is pressed. A solve is
     * synchronous and uninterruptible, so a budget bounds what is ACCEPTED and
     * never what is SPENT — the number a presser is agreeing to has to be
     * visible at press time.
     */
    const directedForm = (t) => {
        const form = el('div', 'catForm');
        const selects = new Map();
        for (const p of t.params ?? []) {
            const s = document.createElement('select');
            s.dataset.key = p.key;
            /**
             * ⛓ "any" IS A REAL OPTION AND IT IS THE DEFAULT: a directive may
             * leave a parameter to be DRAWN, and what it then RECORDS is the
             * drawn value (`mazeLab.applyDirective`'s two salted streams).
             */
            s.appendChild(new Option('any', ''));
            // ⛓ P2: a template parameter is drawable, so it enumerates (a list is its own array).
            const domain = enumerableValues(p);
            for (const v of domain) s.appendChild(new Option(`${p.key}=${v}`, String(v)));
            form.appendChild(el('span', null, ` ${p.key} `));
            form.appendChild(s);
            selects.set(p.key, { select: s, domain });
        }
        const btn = el('button', null, 'ATTEMPT');
        btn.dataset.template = t.name;
        lifetimes.current().on(btn, 'click', () => {
            const values = {};
            for (const [key, { select, domain }] of selects) {
                if (select.value === '') continue;
                values[key] = domain.find((v) => String(v) === select.value);
            }
            const before = state.record;
            try {
                put(attemptOn({ state, session, takenBack }, {
                    template: t.name,
                    params: values,
                    anchor: null,
                    bound: DIRECTED_ANCHOR_TRIES,
                }, { adapter: labEditAdapter }));
                const d = state.directives[state.directives.length - 1];
                const said = `${d.instance}: ${d.outcome}`
                    + (d.at ? ` at (${d.at.tx},${d.at.ty})` : '')
                    + (d.outcome === 'KEPT' ? ` — ${describeKeptKind(d)}` : '');
                const gone = removedCharactersText(before, state.record, null);
                say(gone === null ? said : besides(said, gone),
                d.outcome !== 'KEPT');
                lastSolve = null;
                clearPlay();
                writeUrl();
            } catch (e) {
                say(e.message, true);
            }
            render();
        });
        form.appendChild(document.createTextNode(' '));
        form.appendChild(btn);
        form.appendChild(el('span', 'cost',
            ` ≤ ${DIRECTED_ANCHOR_TRIES + 1} solves`));
        return form;
    };

    const renderDirectives = () => {
        const box = $('labDirectives');
        box.textContent = '';
        for (const d of state.directives ?? []) {
            const row = el('div', 'dRow');
            row.appendChild(el('b', null, d.instance));
            row.appendChild(document.createTextNode(' '));
            row.appendChild(el('span', d.outcome === 'KEPT' ? 'g' : 'o', d.outcome));
            if (d.at) row.appendChild(el('span', null, ` at (${d.at.tx},${d.at.ty})`));
            row.appendChild(el('div', 'rj',
                d.outcome === 'KEPT'
                    ? describeKeptKind(d)
                    : `${d.anchorsWalked ?? 0} of ${d.anchorsOffered ?? 0} offered anchor(s) `
                        + 'were walked and none was accepted'));
            box.appendChild(row);
        }
        $('labDirectivesNote').textContent = (state.directives ?? []).length
            ? `${state.directives.length} directive(s), in order`
            : 'none — press ATTEMPT on a catalogue row';
    };

    /**
     * ⛓⛓ MAZE LINK WIRES (step 3) — the line under the canvas: the toggle and a sentence naming the groups and every
     * DANGLING token (a button wired to nothing in this room), hidden while no tool is mounted. ⛔ And the overlay is
     * REPAINTED here: a room that arrives without a gesture (a link, a LOAD, a step) would otherwise keep the last
     * room's wires until the next click, the same trap `editorView.repaint` exists for.
     */
    /**
     * ⛓⛓ MAZE SEEDLING LINK — **WHERE THE ROOM ON SCREEN CAME FROM**, keyed by its BASE record. Edits fold from the
     * base (the base object stays), so an edited room keeps its origin; a GENERATE, a LOAD or another link brings a
     * new base and so no origin (or its own). ⛔ Nothing here writes the state, the payload or the bar.
     */
    const seedlingOrigins = new WeakMap();
    const noteSeedlingOrigin = (origin) => {
        if (origin && state?.baseRecord) seedlingOrigins.set(state.baseRecord, origin);
    };
    const seedlingLinkView = () => seedlingLinkFor({
        origin: (state?.baseRecord && seedlingOrigins.get(state.baseRecord)) ?? null,
        /** ⛓ MAZE PASTED ROOM LINK — edits folded in before the save box was copied count too: a paste of an edited
         *  room is still not the ORIGINAL level. */
        edits: (convertedFromOfState(state)?.edits ?? 0) + (state?.edits ?? []).length,
        presetLink: state?.presetLink ?? null,
    });
    /** The line under the identity: the link (new tab) and its notes, or the reason a converted room cannot link. */
    const renderSeedlingLink = () => {
        const line = $('labSeedlingLine');
        if (!line) return null;
        const v = seedlingLinkView();
        line.hidden = !v.shown;
        const a = $('labSeedlingOpen');
        a.hidden = !v.ok;
        if (v.ok) {
            a.href = frontendUrl(v.url);
            a.textContent = v.label;
        } else {
            a.removeAttribute('href');
            a.textContent = '';
        }
        $('labSeedlingNote').textContent = !v.shown ? '' : (v.ok ? v.notes.join(' · ') : v.reason);
        $('labSeedlingNote').className = v.shown && !v.ok ? 'note bad' : 'note';
        return v;
    };

    const renderLinkLine = () => {
        const line = $('labLinkLine');
        if (!line) return;
        const v = linkView();
        line.hidden = v === null;
        $('labLinkNote').textContent = v ? describeLinkGroups(v.groups) : '';
        tool?.repaint();
        setRoomTool?.repaint();
    };

    /**
     * ⛓ TILE-3 — the TILE KIND picker: the declared kinds a press may place (`placeableTileKinds`), the selected one,
     * and how the `?packs=` load went. Outside both enumerated palette boxes (`lab.html`).
     */
    const renderTileKindPick = () => {
        const line = $('labTileKindLine');
        if (!line) return;
        line.hidden = !params?.packs;
        const sel = $('labTileKind');
        const kinds = placeableTileKinds(labTileKinds);
        sel.textContent = '';
        for (const k of kinds) {
            const o = document.createElement('option');
            o.value = k;
            o.textContent = k;
            sel.appendChild(o);
        }
        sel.disabled = kinds.length === 0;
        const current = (setRoomEditor ?? editor)?.selectedTileKind ?? null;
        if (current) sel.value = current;
        $('labTileKindNote').textContent = labPackNote;
    };

    /**
     * ⛓⛓ F3 lab-maze-exits-entry-gates — **D3 AFTER AN EXIT OR GATE OP** (design-14 #5): the op's own sentence, then
     * D3's pocket sentence (⚠) when the edited room has one. Read-only: saves and play keep D3's won't-play gate.
     */
    const sayPocket = (world, result) => {
        if (!result?.ok || !world) return;
        // ⛓ F4 — then what a strike press costs: a signal nobody sends, rules that may ask for more, an export that refuses.
        const lines = [featurePocketWarning(world, result.op), ...(result.applied ? strikeLinesAfter(shownRoom, world, result.op) : [])]
            .filter(Boolean);
        if (lines.length > 0) say([result.description, ...lines].filter(Boolean).join(' '));
    };
    /** ⛓ F4 — the edited room as the page last rendered it: what an op's lines compare with. */
    let shownRoom = null;

    /**
     * ⛓⛓ F3 — **THE EXIT AND ENTRY-GATE TOOLS** (`mazeLabFeatureTools`), in their OWN box beside the palette: the
     * browser rows enumerate `#labPalette` / `#labSetPalette`, one button per `LAB_PALETTE_ENTRIES` row. A tool press
     * builds an op the canvas click applies through the arm's session; Delete exit applies one here, through the same
     * session (`apply`), so its sentence and its undo are the editor's.
     */
    const renderFeatureBox = (box, feature, current, apply, { ruleBox, alone, handRules = () => [] }) => {
        if (!box) return;
        const world = current();
        box.textContent = '';
        const toolButton = (f) => {
            const b = el('button', 'paletteBtn', `${f.glyph} ${f.label}`);
            b.dataset.feature = f.kind;
            if (feature.armed === f.kind) b.classList.add('armed');
            lifetimes.current().on(b, 'click', () => {
                feature.arm(feature.armed === f.kind ? null : f.kind);
                handTool.armed = false; // ⛓ F7: one tool armed at a time
                say(`palette: ${f.label} — click a tile`);
                render();
            });
            return b;
        };
        const applyHere = (op) => {
            if (!op) return null;
            if (op.refused) { sayNow(op.refused, true); return null; } // ⛓ no op, so no render to paint it
            const res = apply(op);
            say(res.description, !res.ok);
            sayPocket(current(), res);
            render();
            return res;
        };
        for (const f of FEATURE_TOOLS) box.appendChild(toolButton(f));
        const del = el('button', 'toolBtn', FEATURE_TOOL_LABELS.deleteExit);
        del.dataset.feature = 'deleteExit';
        del.disabled = !(feature.armed === 'exit' && feature.selectedIn(world));
        lifetimes.current().on(del, 'click', () => {
            applyHere(feature.deleteOp(current()));
        });
        box.appendChild(del);
        const dirSel = document.createElement('select');
        dirSel.dataset.feature = 'gateDir';
        for (const d of GATE_DIRS) {
            const o = document.createElement('option');
            o.value = d;
            o.textContent = `${FEATURE_TOOL_LABELS.dirHint} ${d}`;
            dirSel.appendChild(o);
        }
        dirSel.value = feature.dir;
        lifetimes.current().on(dirSel, 'change', () => { feature.dir = dirSel.value; });
        const gateSel = document.createElement('select');
        gateSel.dataset.feature = 'gate';
        gateSel.style.maxWidth = '90vw'; // ⛓ lab-small-things: a lock's name with its id can be wider than the page
        const choices = gateChoicesOf(world);
        choices.forEach((c, i) => {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = c.label;
            gateSel.appendChild(o);
        });
        if (!choices.some((c) => c.value === feature.gate)) feature.gate = choices[0]?.value ?? null;
        gateSel.value = String(choices.findIndex((c) => c.value === feature.gate));
        lifetimes.current().on(gateSel, 'change', () => { feature.gate = choices[Number(gateSel.value)]?.value ?? null; });
        dirSel.hidden = feature.armed !== 'gate';
        gateSel.hidden = feature.armed !== 'gate';
        box.appendChild(dirSel);
        box.appendChild(gateSel);
        for (const s of STRIKE_TOOLS) box.appendChild(toolButton(s));
        renderStrikeForm(box, feature.strike, current, applyHere);
        for (const m of MECHANISM_TOOLS) {
            box.appendChild(toolButton(m));
            if (m.kind === 'mechLock') box.appendChild(toolButton(RULE_LOCK_TOOL)); // ⛓ F8
        }
        renderMechanismForm(box, feature.mechanism, current, applyHere);
        for (const h of HAZARD_TOOLS) box.appendChild(toolButton(h));
        renderHazardForm(box, feature.hazard, current, applyHere);
        box.appendChild(toolButton(MOVING_HAZARD_TOOL));
        renderMovingHazardForm(box, feature.movingHazard);
        renderRuleLockForm(ruleBox, feature.ruleLock, current, applyHere, alone, handRules);
    };

    /**
     * ⛓ F8 lab-maze-rule-locks — the form of "Lock with a rule", in a box of its own. ⛔ Built again only when what it holds
     * changes: a rebuilt rule editor would lose the field being typed in. Its notes and buttons follow every keystroke.
     */
    const ruleLockForms = new WeakMap();
    const renderRuleLockForm = (box, tool, current, apply, alone, handRules) => {
        const shown = tool.formIn(current(), { alone, handRules: handRules() });
        box.hidden = shown === null;
        const { on } = shown ?? {};
        const key = shown && JSON.stringify([tool.rev, on?.x, on?.y, shown.changeThis, shown.changeAll]);
        const held = ruleLockForms.get(box);
        const lifetime = lifetimes.current();
        if (held?.tool === tool && held.key === key && held.lifetime === lifetime) { held.refresh(); return; }
        box.textContent = '';
        ruleLockForms.delete(box);
        if (shown === null) return;
        const holder = tool.holder(current());
        const editorBox = new RuleTreeEditor(holder, 'rule', { getItemNames: () => lockItemChoices(current()) }, { ruleTypes: RULE_LOCK_KINDS }).getRootElement();
        const heading = el('div', null, shown.heading);
        heading.dataset.feature = 'ruleLockHeading';
        const notes = el('div', 'note');
        notes.dataset.feature = 'ruleLockNotes';
        const buttons = el('div');
        const button = (name, label, press) => {
            const b = el('button', 'toolBtn', label);
            b.dataset.feature = name;
            lifetime.on(b, 'click', press);
            buttons.appendChild(b);
            return b;
        };
        const change = (all) => () => apply(tool.changeOp(current(), all));
        const changes = on ? [
            ...(shown.changeThis ? [button('ruleLockThis', RULE_LOCK_FORM_TEXTS.changeThis, change(false))] : []),
            ...(shown.changeAll > 0 ? [button('ruleLockAll', RULE_LOCK_FORM_TEXTS.changeAll(shown.changeAll), change(true))] : []),
        ] : [];
        if (on) button('ruleLockCancel', RULE_LOCK_FORM_TEXTS.cancel, () => { tool.drop(); render(); });
        const refresh = () => {
            const now = tool.formIn(current(), { alone, handRules: handRules() });
            notes.replaceChildren(...(now?.notes ?? []).map((n) => el('div', null, n)));
            for (const b of changes) b.disabled = now?.on?.changed !== true;
        };
        // ⛓ the shared editor reads a count of 1.5 as 1, and keeps the last JSON it could read: what is on the screen decides
        const read = () => {
            if (current() === null) return; // the room went while a field had the focus: its `change` comes afterwards
            const badCount = [...editorBox.querySelectorAll('input[type="number"]')].some((i) => !/^\d+$/.test(i.value) || Number(i.value) < 1);
            const badText = [...editorBox.querySelectorAll('textarea')].some((a) => { try { return typeof JSON.parse(a.value)?.rule !== 'string'; } catch { return true; } });
            tool.unread = badText ? RULE_LOCK_TEXTS.otherKind() : badCount ? RULE_LOCK_TEXTS.badCount() : null;
            refresh();
            draw();
        };
        for (const type of ['input', 'change', 'click']) lifetime.on(editorBox, type, read);
        box.append(heading, editorBox, notes, buttons);
        ruleLockForms.set(box, { tool, key, lifetime, refresh });
        refresh();
    };

    /** ⛓ F8 — a changed rule of a lock waits in the form: `what` is refused, and the page says so. */
    const ruleLockWaits = () => {
        const [tool, world] = params.source === SOURCES.SET ? [setFeature.ruleLock, setRoomSess?.record()]
            : params.source === SOURCES.EDIT ? [editFeature.ruleLock, session?.record()] : [];
        return tool?.waits(world) === true;
    };
    const refusedOverRuleLock = () => {
        if (!ruleLockWaits()) return false;
        say(RULE_LOCK_FORM_TEXTS.unsaved, true);
        render();
        return true;
    };

    /**
     * ⛓ F8 — the list beside the Item and the Obstacle brush (⚖ the maintainer 2026-12-22, 21ddceee item 2). The select is
     * kept while the palette around it is rebuilt, and keeps the focus, so the arrow keys can walk through it.
     */
    const placesLists = new Map();
    const appendPlaces = (box, type, ed, world) => {
        const pick = type === PALETTE_TYPES.ITEM ? 'selectedItemId' : 'selectedObstacleId';
        const choices = placesChoices(type, world, ed?.[pick]);
        if (choices === null) return null;
        const name = `${box.id}:${type}`;
        if (!placesLists.has(name)) {
            const wrap = el('label', 'note', `${PLACES_LABEL} `);
            const sel = document.createElement('select');
            sel.dataset.places = type;
            wrap.appendChild(sel);
            const list = { wrap, sel, ed: null, key: null, chosen: false };
            sel.addEventListener('change', () => { list.ed[pick] = sel.value; list.chosen = true; });
            placesLists.set(name, list);
        }
        const list = placesLists.get(name);
        if (list.ed !== ed) { list.ed = ed; list.chosen = false; }
        ed[pick] = stillPlaced(choices, ed[pick], list.chosen, new MazeRoomEditor()[pick]);
        const key = JSON.stringify(choices);
        if (list.key !== key) {
            list.sel.replaceChildren(...choices.map((c) => new Option(c.label, c.value)));
            list.key = key;
        }
        list.sel.value = ed[pick];
        box.appendChild(list.wrap);
        return list.sel;
    };
    /** The palette box: one button per entry, `button(entry)`, with the lists beside two of them. */
    const renderPalette = (box, ed, world, button) => {
        const focused = box.contains(document.activeElement) ? document.activeElement : null;
        box.textContent = '';
        for (const e of LAB_PALETTE_ENTRIES) {
            box.appendChild(button(e));
            if (appendPlaces(box, e.type, ed, world) === focused && focused !== null) focused.focus();
        }
    };

    const OTHER = Symbol('other');
    /** The select and the item select of the two tool forms below, appended to `box`. */
    const formFields = (box) => {
        const field = (name, label, choices, value, set, disabled = false) => {
            const wrap = el('label', null, label ? `${label} ` : '');
            wrap.style.marginRight = '8px';
            const sel = document.createElement('select');
            sel.dataset.feature = name;
            choices.forEach((c, i) => sel.appendChild(new Option(c.label, String(i))));
            sel.value = String(choices.findIndex((c) => c.value === value));
            sel.disabled = disabled;
            lifetimes.current().on(sel, 'change', () => { set(choices[Number(sel.value)].value, sel); });
            wrap.appendChild(sel);
            box.appendChild(wrap);
            return sel;
        };
        /** An item select with `Other item…`, which opens a text box for a name the room does not have. */
        const itemField = (name, choices, value, pick, disabled = false, label = STRIKE_TOOL_LABELS.item) => {
            const sel = field(name, label, [...choices, { value: OTHER, label: STRIKE_TOOL_LABELS.otherItem }],
                value, (v) => { if (v === OTHER) { other.hidden = false; other.focus(); } else pick(v); }, disabled);
            const other = document.createElement('input');
            other.type = 'text';
            other.hidden = true;
            other.dataset.feature = `${name}Other`;
            lifetimes.current().on(other, 'change', () => { if (other.value.trim()) pick(other.value.trim()); });
            sel.parentNode.appendChild(other);
        };
        return { field, itemField };
    };

    /**
     * ⛓ F5 lab-maze-mechanisms — the armed mechanism tool's form: what the next click places, or, with a button, trap or pulser
     * selected, that thing's own choices (each change is an op).
     */
    const renderMechanismForm = (box, mech, current, apply) => {
        if (mech.armed === null) return;
        const world = current();
        const { field, itemField } = formFields(box);
        if (mech.armed === 'mechButton') {
            const on = mech.selectedIn(world);
            const latch = on ? on.latch : mech.latch;
            field('buttonLatch', '', [{ value: false, label: MECHANISM_TOOL_LABELS.held }, { value: true, label: MECHANISM_TOOL_LABELS.latched }],
                latch, (v) => { if (on) apply(mech.changeOp(current(), { latch: v })); else { mech.latch = v; render(); } });
            const choices = buttonSignalChoices(world, latch, on);
            if (!on && !choices.some((c) => c.value === mech.signal)) mech.signal = null;
            field('buttonSignal', STRIKE_TOOL_LABELS.signal, choices, on ? on.signal : mech.signal,
                (s) => { if (on) apply(mech.changeOp(current(), { signal: s })); else mech.signal = s; });
        } else if (mech.armed === 'mechDoor') {
            const choices = doorSourceChoices(world);
            if (choices.length === 0) box.appendChild(el('span', null, MECHANISM_TEXTS.nothingToHear()));
            else field('doorSource', MECHANISM_TOOL_LABELS.openedBy, choices, mech.sourceIn(world), (s) => { mech.source = s; });
        } else if (mech.armed === 'mechTrap' || mech.armed === 'mechPulser') {
            const on = mech.selectedIn(world);
            /** A select that changes the selected thing, or else what the next click places. */
            const choose = (name, label, choices, key, mine) => field(name, label, choices, on ? on[key] : mech[mine],
                (v) => { if (on) apply(mech.changeOp(current(), { [key]: v })); else mech[mine] = v; });
            if (mech.armed === 'mechTrap') {
                choose('trapFires', MECHANISM_TOOL_LABELS.fires, [{ value: 'while_active', label: MECHANISM_TOOL_LABELS.whileOn },
                    { value: 'unless_active', label: MECHANISM_TOOL_LABELS.unlessOn }], 'fires', 'fires');
                choose('trapFacing', MECHANISM_TOOL_LABELS.arrowsFly, LOCK_SIDES.map((d) => ({ value: d, label: d })), 'side', 'facing');
            }
            const sources = mech.armed === 'mechTrap' ? doorSourceChoices(world) : pulserSourceChoices(world);
            if (sources.length === 0 && !on) box.appendChild(el('span', null, MECHANISM_TEXTS.nothingToHear()));
            else {
                if (!on) mech.hears = mech.hearsIn(world);
                choose('hears', MECHANISM_TOOL_LABELS.listensTo, sources, 'signal', 'hears');
            }
        } else {
            const items = lockItemChoices(world);
            if (mech.item && !items.includes(mech.item)) items.push(mech.item);
            itemField('lockItem', [{ value: null, label: '' }, ...itemChoicesOf(world, items)], mech.item,
                (v) => { mech.item = v; render(); }, false, MECHANISM_TOOL_LABELS.openedBy);
            field('lockSide', MECHANISM_TOOL_LABELS.opensFrom, LOCK_SIDES.map((d) => ({ value: d, label: d })), mech.side, (d) => { mech.side = d; });
        }
    };

    /**
     * ⛓ F6 lab-maze-pull-tool — Trap that pulls you in: the item the next trap works with, or, with a trap selected, its own item
     * (a change is an op) and the hint that its tiles are changed by a click (P2, P13).
     */
    const renderHazardForm = (box, hazard, current, apply) => {
        if (hazard.armed !== 'hazardPull') return;
        const world = current();
        const { itemField } = formFields(box);
        const on = hazard.selectedIn(world);
        const items = lockItemChoices(world);
        const value = on ? on.item : hazard.item;
        if (value && !items.includes(value)) items.push(value);
        itemField('pullItem', [{ value: null, label: '' }, ...itemChoicesOf(world, items)], value,
            (v) => { if (on) { if (v) apply(hazard.changeOp(current(), v)); } else { hazard.item = v; render(); } }, false, HAZARD_TOOL_LABELS.pullsWith);
        if (on) box.appendChild(el('span', null, HAZARD_TOOL_LABELS.pullHint));
    };

    /** ⛓ lab-moving-hazards — Moving hazard: the path the next click places, the way it goes, and what the lab's walk does not do. */
    const renderMovingHazardForm = (box, tool) => {
        if (tool.armed === null) return;
        const { field } = formFields(box);
        field('hazardPath', MOVING_HAZARD_LABELS.path, HAZARD_PATHS, tool.path, (p) => { tool.path = p; render(); });
        if (tool.hasDir()) field('hazardGoes', MOVING_HAZARD_LABELS.goes, HAZARD_DIR_CHOICES, tool.dir, (d) => { tool.dir = d; });
        box.appendChild(el('span', null, MOVING_HAZARD_LABELS.note));
    };

    /**
     * ⛓ F4 lab-maze-strike-family — the armed strike tool's form. With nothing selected it says what the next click
     * places; with a rock, pole, rope or struck block selected it edits the strike item that thing uses, everywhere, and
     * gives a rock, pole or rope one more or one fewer. With the Strike stance tool, `Strike item` only picks which of the
     * thing's items the stances are for (⚖ the maintainer fb4e95e6).
     */
    const renderStrikeForm = (box, strike, current, apply) => {
        if (strike.armed === null) return;
        const world = current();
        const on = strike.selectedIn(world);
        const { field, itemField } = formFields(box);
        /** An item and key row that writes nothing to the room: `picked` and `key` are the tool's until a press uses them. */
        const pickFields = ([itemName, keyName], offered, picked, key, pick, setKey) => {
            const choices = [{ value: null, label: '' }, ...offered.map((c) => ({ ...c, value: c.action ?? c.item }))];
            const held = world?.actionLib?.[picked?.action];
            const value = held ? picked.action : picked?.action === null ? picked.item : null;
            if (value && !choices.some((c) => c.value === value)) {
                choices.push({ value, action: held ? value : null, item: held ? held.item ?? null : value, label: held ? strikeItemLabel(world, held) : nameWithId(world?.itemLib, value) });
            }
            itemField(itemName, choices, value, (v) => {
                const c = choices.find((o) => o.value === v);
                pick(v === null ? null : { action: c?.action ?? null, item: c ? c.item : v });
                render();
            });
            // an item the room already strikes with keeps its key: select the thing to change it
            field(keyName, STRIKE_TOOL_LABELS.key, STRIKE_KEYS, held ? held.key?.toLowerCase() ?? null : key, setKey, held !== undefined);
        };
        const button = (name, label, press) => {
            const b = el('button', 'toolBtn', label);
            b.dataset.feature = name;
            lifetimes.current().on(b, 'click', press);
            box.appendChild(b);
        };
        if (strike.armed === 'block') {
            field('blockKind', '', [{ value: false, label: STRIKE_TOOL_LABELS.walked }, { value: true, label: STRIKE_TOOL_LABELS.struck }],
                strike.struckBlock, (v) => { strike.struckBlock = v; strike.selected = null; render(); });
        }
        if (on && strike.armed === 'stance') {
            field('strikeItem', STRIKE_TOOL_LABELS.item, on.actions.map((a) => ({ value: a, label: strikeItemLabel(world, world.actionLib?.[a]) })),
                strike.stanceActionIn(world), (a) => { strike.stanceItem = a; render(); });
        } else if (on) {
            for (const action of on.actions) {
                const entry = world.actionLib?.[action];
                const locked = !entry || entry.rule !== undefined;
                const names = [...new Set([entry?.item, ...strikeItemChoices(world).filter((c) => c.action === null).map((c) => c.item)])].filter(Boolean);
                const choices = locked ? [{ value: entry?.item, label: strikeItemLabel(world, entry) }] : itemChoicesOf(world, names);
                itemField('strikeItem', choices, entry?.item, (item) => apply(strike.strikeItemOp(current(), action, { item })), locked);
                field('strikeKey', STRIKE_TOOL_LABELS.key, STRIKE_KEYS, entry?.key?.toLowerCase() ?? null,
                    (key) => apply(strike.strikeItemOp(current(), action, { key })), locked);
                if (on.kind !== 'block') {
                    button('removeStrikeItem', STRIKE_TOOL_LABELS.removeItem, () => apply(strike.removeItemOp(current(), action)));
                }
            }
            if (on.kind !== 'block') {
                pickFields(['addStrikeItem', 'addStrikeKey'], addedItemChoices(world, on.actions), strike.added, strike.addedKey,
                    (s) => strike.pickAdded(current(), s), (key) => { strike.addedKey = key; });
                button('addStrikeItemButton', STRIKE_TOOL_LABELS.addItem, () => {
                    // ⛓ refused (a taken key, a signal's name): the row keeps what was chosen
                    if (apply(strike.addItemOp(current()))?.ok) { strike.pickAdded(current(), null); render(); }
                });
            }
        } else if (strike.armed !== 'stance' && (strike.armed !== 'block' || strike.struckBlock)) {
            pickFields(['strikeItem', 'strikeKey'], strikeItemChoices(world), strike.strike, strike.key,
                (s) => strike.pick(s), (key) => { strike.key = key; });
        }
        if (strike.armed === 'stance') {
            field('strikeFacing', STRIKE_TOOL_LABELS.facing, STRIKE_FACINGS.map((d) => ({ value: d, label: d })), strike.dir, (d) => { strike.dir = d; });
        }
        if (!on && (strike.armed === 'pole' || strike.armed === 'rope')) {
            const choices = signalChoices(world);
            if (!choices.some((c) => c.value === strike.signal)) strike.signal = null;
            field('signal', STRIKE_TOOL_LABELS.signal, choices, strike.signal, (s) => { strike.signal = s; strike.laying = null; });
        }
    };

    const renderEditPanel = () => {
        renderTileKindPick();
        renderPalette($('labPalette'), ensureEditor(), canvasWorld(), (e) => {
            const b = el('button', 'paletteBtn', `${e.glyph} ${e.label}`);
            b.dataset.type = e.type;
            if (editor?.selectedType === e.type && !editFeature.armed) b.classList.add('armed');
            lifetimes.current().on(b, 'click', () => {
                editFeature.arm(null);
                editor.selectType(e.type);
                say(`palette: ${e.label} — click a tile`);
                render();
            });
            return b;
        });
        renderFeatureBox($('labFeatureTools'), editFeature, canvasWorld, (op) => {
            const res = session.apply(op);
            sync();
            if (res.applied) { lastSolve = null; clearPlay(); }
            return res;
        }, { ruleBox: $('labRuleLockForm'), alone: true });
        /**
         * ⛓⛓ SLICE A2 — **THE TOOL BUTTONS ARE A VIEW OF `editorView`'s COMMAND
         * TABLE**, in its own order, each carrying the key the table declares.
         * ⛔ They live in `#labTools` and NOT in `#labPalette`: the browser row
         * ENUMERATES the palette box (one button per `LAB_PALETTE_ENTRIES` row) and
         * a knob dropped into an enumerated container counts as a member — the
         * group-B lesson, and it reds three claims at once.
         */
        const tools = $('labTools');
        tools.textContent = '';
        for (const row of tool?.commands ?? []) {
            if (row.id === undoCommand.id || row.id === redoCommand.id) continue;
            const b = el('button', 'toolBtn', `${row.label}${row.key ? ` (${row.key})` : ''}`);
            b.dataset.tool = row.id;
            if (tool && row.id === tool.tool) b.classList.add('armed');
            lifetimes.current().on(b, 'click', () => { row.run(); render(); });
            tools.appendChild(b);
        }
        /**
         * ⛓⛓ THE NOTE IS `editCore.describeOps` PLUS THE PER-OP SENTENCES. ⛔
         * The head counts TOP-LEVEL ops, which is what UNDO is a count of: a
         * pane that said "14 edits" for a list holding one 14-cell stroke would
         * describe a history with fourteen presses in it and thirteen of them
         * un-undoable. The group sizes ride in the parenthesis.
         */
        $('editNote').textContent = (state.edits ?? []).length
            ? `${describeOps(state.edits.map((e) => e.op))}: `
                + state.edits.map((e) => `#${e.n} ${e.description}`).join(' · ')
            : noEditsText(state);
        $('clipNote').textContent = tool?.clip
            ? `clip: ${tool.clip.w}x${tool.clip.h}`
                + (clipWarnings(tool.clip).length
                    ? ` ⚠ ${clipWarnings(tool.clip).join(' ⚠ ')}` : '')
            : 'no clip — arm RECT and click two opposite corners';
    };

    /**
     * ⛓⛓⛓ SLICE S2b — **THE REPLAY PANEL IS SHARED BY TWO ARMS.** It was inside
     * `renderSolvePanel` while the oracle was the only author of a walk; the
     * MANUAL arm authors one too, and it needs the SAME scrub, the SAME HUD and
     * the SAME strip over the SAME `play`. ⛔ Not copied into the manual panel:
     * two scrubs over one `play.index` would be a second answer to *"which
     * frame is on screen"*, which is the one law this page keeps hardest.
     */
    const renderReplayPanel = () => {
        /**
         * ⛓⛓⛓ THE REPLAY'S OWN LINE — ⚖ design ruling 6 fn. 3. It names the
         * FRAME, the BLOCK LAYOUT at that frame and how many DISTINCT layouts
         * the whole plan visits, because the last number is the one that says
         * whether this level's solve pushes anything at all: a plan that never
         * moves a block visits exactly one.
         */
        const pn = $('playNote');
        const scrub = $('labScrub');
        const strip = $('labInputStrip');
        for (const id of ['labPlayPrev', 'labPlayNext', 'labPlay', 'labPlayReset']) {
            $(id).disabled = !play;
        }
        /**
         * ⛓⛓ THE SCRUB IS REWRITTEN FROM `play` ON EVERY RENDER — it is a VIEW
         * of the index, never a second copy of it. A press of ◀ / ▶ / ⏮, an
         * autoplay tick and a drag all land in `seekFrame()`, and this line is
         * what makes the knob agree with whatever moved it.
         */
        scrub.disabled = !play;
        scrub.max = String(play ? play.frames.length - 1 : 0);
        scrub.value = String(play ? play.index : 0);
        $('labPlayRateNote').textContent = `${playRateMs} ms/frame`;
        strip.textContent = '';
        if (!play) {
            pn.textContent = lastSolve
                ? 'no plan to replay — the solve produced none, or it did not replay through '
                    + 'the engine\'s own `step` (which is a SEAM DEFECT, not an animation '
                    + 'problem).'
                : '';
        } else {
            const f = shownFrame();
            const layouts = new Set(play.frames.map((g) => JSON.stringify(g.blocks))).size;
            /**
             * ⛓⛓ THE LINE PRINTS `shownFrame()` / `overlayBlocks()`, NOT a
             * frame it indexes for itself — a defect MUTANT (b) found in this
             * file. Reading the frame directly made the sentence a SECOND answer
             * to "which layout is on screen": under a build that handed the
             * overlay the level's initial layout the picture showed one thing
             * and this line said another, and it was the LINE that was right.
             * ⛔ One function answers that question, and S1's `turn`,
             * `inventory` and `input` come through the same door.
             * ⚠ `layouts` is deliberately still off the FRAMES: it is a
             * statement about the PLAN, not about the picture.
             */
            const shown = overlayBlocks();
            pn.textContent = `frame ${play.index}/${play.frames.length - 1}`
                + ` · turn ${f.turn}`
                + ` · player (${f.player.x},${f.player.y})`
                + ` · inventory [${f.inventory.join(' ')}]`
                + ` · blocks ${shown === null ? '(this level has none)' : `[${shown.join(' ')}]`}`
                + ` · input: ${describeFrameInput(f)}`
                + ` · ${layouts} DISTINCT block layout(s) over the whole plan`
                + `${layouts > 1 ? ' — the walk PUSHES' : ''}`;
            /**
             * ⛓⛓ THE STRIP — one cell per TURN of the walk, in order, read off
             * the frames' own `input`. ⛔ Not off `lastSolve.plan`: the plan is
             * the ORACLE's spelling of the walk and a hand walk (S2b) has no
             * plan at all, while every author's walk has frames. The lit cell
             * is the one that produced the frame on screen — so frame 0 lights
             * NOTHING, because the start is not an input.
             */
            play.frames.slice(1).forEach((g, i) => {
                const cell = el('button', 'in', stripLetter(g.input));
                cell.title = `frame ${i + 1} — ${describeFrameInput(g)}`;
                if (play.index === i + 1) cell.classList.add('lit');
                if (g.input?.params?.refused === true) cell.classList.add('refused');
                lifetimes.current().on(cell, 'click', () => { stopPlaying(); seekFrame(i + 1); });
                strip.appendChild(cell);
            });
        }
    };

    const renderSolvePanel = () => {
        const note = $('solveNote');
        note.textContent = '';
        // ⛓ The plan is only downloadable as a walk once there IS one.
        $('labSolveDownloadWalk').disabled = !play || play.author !== 'oracle';
        if (!lastSolve) {
            note.appendChild(el('div', 'rj',
                'press SOLVE — the ORACLE runs on the world now on screen (the same '
                + '`mazeOracle` the loop uses, certified by REPLAY through the engine\'s own '
                + '`step`).'));
            return;
        }
        note.appendChild(el('div', lastSolve.verdict === 'SOLVED' ? 'g' : 'o',
            `${lastSolve.verdict}${lastSolve.ticks ? ` in ${lastSolve.ticks} step(s)` : ''}`));
        // ⛔ VERBATIM — the oracle's own sentence, never a paraphrase.
        note.appendChild(el('div', 'rj', `classified by: ${lastSolve.classifiedBy}`));
        if (lastSolve.reasonText) note.appendChild(el('div', 'rj', lastSolve.reasonText));
    };


    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ SLICE S2b — THE MANUAL ARM
     * ══════════════════════════════════════════════════════════════════ */

    const walkSay = (text, bad = false) => { walkNote = text; walkNoteBad = bad; };

    /** `JSON.parse` that answers `null` rather than throwing — the walk box may
     *  hold anything at all, including nothing. */
    const safeJson = (text) => { try { return JSON.parse(text); } catch { return null; } };

    /**
     * ⛓⛓ **THE ONE PLACE THE DRIVE'S FRAMES BECOME THE PICTURE.** The session's
     * `frames` array IS `play.frames` — the same object, appended to — so the
     * element overlay, the frame HUD, the input strip and `__mazeLab.play` all
     * read the live drive through `shownFrame()` and there is no second path.
     * The INDEX moves through `seekFrame()`, the one writer, exactly as ◀ / ▶ /
     * the scrub move it.
     */
    const showWalk = () => {
        if (!walk) return;
        walkReport = {
            moves: walk.moves,
            refused: walk.refused,
            waits: walk.waits,
            reachedGoal: walk.reachedGoal,
            roundTrip: null,
        };
        play = {
            frames: walk.frames,
            index: play?.frames === walk.frames ? play.index : 0,
            playing: false,
            author: 'hand',
        };
        seekFrame(walk.frames.length - 1);
    };

    const startWalk = () => {
        stopPlaying();
        try {
            walk = createWalkSession(state);
        } catch (e) {
            say(e.message, true);
            render();
            return;
        }
        walkReport = null;
        play = null;
        showWalk();
        say('walk STARTED — the arrows / WASD move, SPACE waits. ⛔ There is no UNDO: '
            + 'every press has already run. RESTART re-opens the session.');
        render();
    };

    /**
     * ⛓⛓⛓ **STOP FOLDS, REPLAYS AND REPORTS.** The round trip runs here rather
     * than being offered as a button: it is the acceptance row, and a recording
     * nobody replayed is a recording nobody has any reason to trust. Because
     * both sides are the same `step` from the same `startStateFor`, a mismatch
     * is a SEAM DEFECT and the sentence says so.
     */
    const stopWalk = () => {
        if (!walk) { say('no walk is running — press START', true); render(); return; }
        const doc = walk.fold();
        const roundTrip = walk.roundTrip();
        walkReport = {
            moves: walk.moves,
            refused: walk.refused,
            waits: walk.waits,
            reachedGoal: walk.reachedGoal,
            roundTrip,
        };
        $('labWalkText').value = JSON.stringify(doc, null, 2);
        walkSay(`folded ${doc.actions.length} stored entry(ies) — `
            + `${walk.turns} turn(s), ${walk.refused} refused`);
        say(roundTrip.faithful
            ? `walk STOPPED — the recording replays to the SAME ${walk.frames.length} frame(s) `
                + 'it was driven to (the round trip is the acceptance row)'
            : '⛔ SEAM: the recording does NOT replay to the frames it was driven to — '
                + `${roundTrip.mismatches.length} mismatch(es), first at index `
                + `${roundTrip.mismatches[0]?.at}. Both sides are the same \`step\` from `
                + 'the same boot, so this is a defect and not a difference of opinion.',
        !roundTrip.faithful);
        walk = null;
        render();
    };

    /**
     * ⛓ ONE PRESS. ⛔ Every branch ends in `showWalk()` — including a REFUSED
     * one, which pushes a frame equal to the previous engine state (plan §28:
     * the entry is kept and marked, because a refused turn still ticks hazards
     * and dropping it would shift every later phase).
     */
    const pressWalk = (spec) => {
        if (!walk) return;
        const { entry, reason } = walk.press(spec);
        showWalk();
        walkSay(reason === null
            ? `${describeMazeAction(entry)} — ACCEPTED`
            : `${describeMazeAction(entry)} — REFUSED: ${reason} (the press is KEPT and marked)`,
        reason !== null);
        render();
    };

    /**
     * ⛓⛓ **LOAD A WALK: the LEVEL first, then the actions.** ⛔ In that order and
     * through the EXISTING loaders — `refuseWalkDocument` runs every action past
     * the shared `validateEntry` before a single byte is drawn, `loadPayload` is
     * the page's one level intake (so the level lands UNCERTIFIED like any load),
     * and `framesForActions` is the one stepper. A walk the level will not take
     * REFUSES BY NAME at the first illegal index and NOTHING PARTIAL IS DRAWN:
     * the page keeps the level and the play it already had.
     */
    const loadWalkFromBox = () => {
        let doc = null;
        try {
            doc = JSON.parse($('labWalkText').value);
        } catch (e) {
            walkSay(`⛔ REFUSED — ${e.message}`, true);
            render();
            return;
        }
        const problem = refuseWalkDocument(doc);
        if (problem !== null) {
            walkSay(`⛔ REFUSED — ${problem}`, true);
            render();
            return;
        }
        let loaded = null;
        try {
            loaded = loadPayload(doc.lab.payload);
        } catch (e) {
            walkSay(`⛔ REFUSED — the walk's own level would not load: ${e.message}`, true);
            render();
            return;
        }
        /**
         * ⛓⛓⛓ SLICE R-b — **THE PRECONDITIONS, BEFORE THE FIRST STEP.**
         *
         * ⛔ ONE CALL, HERE, AND THE BRIEF ASKED FOR TWO. §2.4 named "right
         * after `refuseWalkDocument`, before `loadPayload`" AND "in
         * `describeReplayRefusal`'s caller before `framesForActions`" — which in
         * this page are the same function, this one. It sits AFTER `loadPayload`
         * because that is what SUPPLIES the two things the check needs (the
         * world, and the palette the walk boots with) and it draws nothing:
         * `adopt(loaded)` is still below, so a refusal here still leaves the
         * page with the level and the play it already had.
         *
         * ⚠ FOR A LAB WALK THE LEVEL **IS** THE DOCUMENT'S OWN PAYLOAD, so a
         * digest mismatch here is not "the level moved under this recording" —
         * it is a file whose `lab.payload.level` was edited by hand after the
         * walk was recorded. `selfContained` is what makes the sentence say so.
         */
        const stale = refuseReplayPreconditions(doc, {
            world: loaded.record,
            startInventory: loaded.palette?.items ?? null,
            selfContained: true,
        });
        if (stale !== null) {
            walkSay(`⛔ REFUSED — ${stale}`, true);
            render();
            return;
        }
        const frames = framesForActions(loaded, doc.actions);
        if (frames === null) {
            /**
             * ⛔ **NOTHING PARTIAL IS DRAWN, AND THE PAGE KEEPS WHAT IT HAD** —
             * `loaded` was never adopted, so `state`, `play` and the level on
             * screen are untouched and the document's own level is discarded
             * with the refusal. `framesForActions` answers `null` for the whole
             * walk and says nothing about WHERE, so the sentence comes from
             * `describeReplayRefusal`, which walks the EXPANDED actions and
             * names the turn index.
             */
            walkSay(`⛔ REFUSED — ${describeReplayRefusal(loaded, doc.actions)}`, true);
            render();
            return;
        }
        adopt(loaded);
        editor = null;
        lastSolve = null;
        payloadCheck = null;
        stopPlaying();
        walk = null;
        walkReport = null;
        play = { frames, index: 0, playing: false, author: doc.lab.author ?? 'hand' };
        walkSay(`loaded a ${doc.lab.author ?? 'hand'} walk of ${frames.length - 1} turn(s) `
            + `over its own ${state.width}x${state.height} level`);
        say('the walk\'s LEVEL was loaded with it — UNCERTIFIED until SOLVE, like any load');
        render();
    };

    const downloadWalk = (doc, name) => {
        const blob = new Blob([`${JSON.stringify(doc, null, 2)}\n`],
            { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        URL.revokeObjectURL(a.href);
        say(`downloaded ${a.download}`);
    };

    /**
     * ⛓⛓ **THE HUD** — the WALK's own line, beside (never instead of) the frame
     * HUD the replay panel prints. It names the cell the player is on, the
     * counters and the last press with `whyBlocked`'s sentence when it was
     * refused, which is what makes a refusal legible as a fact about the LEVEL
     * rather than as a page that stopped responding.
     */
    const renderManualPanel = () => {
        $('labWalkStart').disabled = walk !== null;
        $('labWalkStop').disabled = walk === null;
        $('labWalkRestart').disabled = false;
        const note = $('manualNote');
        const box = $('walkLoadNote');
        box.textContent = walkNote;
        box.className = walkNoteBad ? 'bad' : 'note';
        if (!walk) {
            note.textContent = walkReport?.roundTrip
                ? 'no walk is running — the last one is folded in the box below, and it '
                    + `${walkReport.roundTrip.faithful ? 'ROUND-TRIPPED' : 'did NOT round-trip'}. `
                    + 'START opens a new session over the level on screen.'
                : 'no walk is running — press START. ⛔ Leaving this arm ends an un-stopped '
                    + 'walk (a STOPPED one survives in the box below); an edit, a rung or a '
                    + 'LOAD ends it too, because the level its frames are frames OF has moved.';
            return;
        }
        const f = shownFrame();
        const last = walk.last;
        note.textContent = `moves ${walk.moves} · waits ${walk.waits} · refused ${walk.refused}`
            + ` · turn ${f.turn} · player (${f.player.x},${f.player.y})`
            + ` · inventory [${f.inventory.join(' ')}]`
            + ` · last: ${last === null ? '—' : `${describeMazeAction(last.entry)} `
                + `${last.reason === null ? 'ACCEPTED' : `REFUSED — ${last.reason}`}`}`
            + (walk.reachedGoal ? ' · ⛳ REACHED THE GOAL' : '');
    };

    /* ══════════════════════════════════════════════════════════════════
     * THE FORM
     * ══════════════════════════════════════════════════════════════════ */

    const FIELDS = [
        ['labSeed', (s) => s.seed],
        ['labWidth', (s) => s.width],
        ['labHeight', (s) => s.height],
        ['labCount', (s) => s.bounds.obstacleTarget],
        ['labTries', (s) => s.bounds.triesPerStep],
        ['labK', (s) => s.bounds.saturationK],
        ['labAnchorTries', (s) => s.bounds.anchorTriesPerCandidate],
        ['labExpansions', (s) => s.budget.maxExpansions],
    ];

    /**
     * ── ⛓⛓⛓ DEDUP M7 — **ONE PARAMETER FORM, THREE CALLERS** ────────────
     *
     * The skeleton's, the element's and the area spec's parameter panes were
     * three copies of the same twenty lines over the same `{key, domain,
     * default, why}` schema (`templateContract.assertParamSchema` is what makes
     * that ONE shape). ⛔ **Lifted HERE and not to `procgenCore/labView.js`**:
     * Seedling mounts a form of this kind too, but its caller is not in this
     * slice — a shared owner is written at the SECOND caller, not before it.
     *
     * ⛓⛓ **`anyOption` IS THE ONE DECLARED DIFFERENCE, AND IT SAYS BOTH HALVES
     * AT ONCE**: the element form prepends "any (draw it)" AND its read skips an
     * unset select — because for an element a parameter the caller NAMES is an
     * override that spends no draw and one they omit is DRAWN, so the form needs
     * a way to say "draw it" and the read must not turn that into a value.
     *
     * ⚠ **AND IT ALSO CARRIES THE PRE-SELECTION RULE, WHICH IS NOT THE SAME ON
     * BOTH ARMS AND MUST NOT BECOME SO.** Without `anyOption` an absent value
     * pre-selects the schema's DEFAULT (`values[key] ?? p.default`, compared
     * with `===`, so a domain number is not matched by its spelling); WITH it
     * there is no default arm at all — an absent value must leave "any (draw
     * it)" selected, and `p.default` (which `assertParamSchema` guarantees is IN
     * the domain) would silently turn every omitted element knob into a NAMED
     * one. The two comparisons are the two copies', unchanged.
     */
    const ANY_OPTION = 'any (draw it)';
    /** ⛓ `skelParam` ⇄ `data-skel-param` — the dataset key and the selector are
     *  the SAME name in the two spellings the DOM uses, derived rather than
     *  written twice. */
    const dataAttrOf = (key) => `data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    /** ⛓ THE KIND'S ROW OF THE CATALOGUE — read by the mount AND the read, which
     *  is the third copy of this `find` the pair carried. */
    const skeletonParamSchema = (kind) => skeletonCatalogue({ simulator: true })
        .find((r) => r.kind === kind)?.params ?? [];

    const mountParamForm = (boxId, attr, schema, { values = {}, anyOption = null } = {}) => {
        const box = $(boxId);
        box.innerHTML = '';
        for (const p of schema) {
            const label = document.createElement('label');
            label.textContent = `${p.key} `;
            label.title = p.why;
            const sel = document.createElement('select');
            sel.dataset[attr] = p.key;
            if (anyOption !== null) sel.appendChild(new Option(anyOption, ''));
            for (const v of enumerableValues(p)) {
                const o = new Option(String(v), String(v));
                const chosen = anyOption !== null
                    ? String(v) === String(values[p.key])
                    : v === (values[p.key] ?? p.default);
                if (chosen) o.selected = true;
                sel.appendChild(o);
            }
            label.appendChild(sel);
            box.appendChild(label);
        }
    };

    const readParamForm = (boxId, attr, schema, { anyOption = null } = {}) => {
        const out = {};
        for (const p of schema) {
            const sel = $(boxId).querySelector(`select[${dataAttrOf(attr)}="${p.key}"]`);
            if (!sel) continue;
            if (anyOption !== null && sel.value === '') continue;
            const v = enumerableValues(p).find((d) => String(d) === sel.value);
            if (v !== undefined) out[p.key] = v;
        }
        return out;
    };

    /**
     * ── ⛓⛓⛓ SLICE 7 — THE KIND'S PARAMETERS, AS A FORM ─────────────────
     *
     * ⛔ MOUNTED FROM THE CATALOGUE'S OWN SCHEMA (the options ARE the declared
     * domain, the pre-selection IS the declared default), and RE-MOUNTED AT
     * DEFAULTS on every kind change rather than merged — `minRoom` is `rooms`'
     * knob and carrying it onto `winding` would be a control writing state
     * nobody reads. ⚠ No "any (draw it)" option: a template parameter may be
     * drawn, a room parameter is chosen.
     */
    const mountSkeletonParams = (kind, values = {}) => mountParamForm(
        'labSkeletonParams', 'skelParam', skeletonParamSchema(kind), { values });
    /** ⛔ TYPED FROM THE DOMAIN — a `<select>` hands back a string and the
     *  state, the payload and the URL all carry the domain's own number. */
    const readSkeletonParams = (kind) => readParamForm(
        'labSkeletonParams', 'skelParam', skeletonParamSchema(kind));

    /**
     * ⛓⛓ THE AREA PANE — the module's own sentence, and a LEGEND with one row
     * per SYMBOL. ⚠ §9.11(6): door counts are not small, so the canvas carries
     * colour only and the symbols are named exactly once, here.
     */
    const renderAreaPane = () => {
        const note = $('labAreaNote');
        const legendBox = $('labAreaLegend');
        legendBox.innerHTML = '';
        note.textContent = '';
        note.className = '';
        const info = state.model?.areas ?? null;
        const req = state.requireResult ?? null;
        // ⛔ VERBATIM — the binding's / the directive's own reason.
        if (req?.refused) {
            note.className = 'refused';
            note.textContent = `⛔ requires ${formatRequireList(req.asked)} — REFUSED: `
                + `${req.refused.reason}. ${req.refused.detail} ⛓ No level is shown, because `
                + 'this run did not produce the one that was asked for.';
            return;
        }
        if (info && info.spec.keys > 0 && !info.ran) {
            note.className = 'refused';
            note.textContent = `⛔ the area graph REFUSED: ${info.refused.reason}. `
                + `${info.refused.detail}`;
            return;
        }
        if (!info?.ran) return;
        note.className = 'ran';
        note.textContent = `areas: ${info.partitionSummary.areaCount} `
            + `(${info.partitionSummary.syntheticCount} synthetic — the 1-cell areas grown on `
            + `the entrance and the goal), ${info.partitionSummary.adjacencyCount} adjacency `
            + `pair(s), ${info.graph.edges.filter((e) => e.kind === 'graphify').length} graphify `
            + `edge(s) (dashed); layer: ${areaLayer}`
            + (req ? ` · requires ${formatRequireList(req.asked)} MET, every symbol STRONG `
                + '(remove the key, keep the doors → the goal is unreachable)' : '');
        for (const row of areaLegend(info)) {
            const box = el('div', 'lg');
            const sw = el('span', 'sw');
            sw.style.background = row.color;
            box.appendChild(sw);
            box.appendChild(el('b', null, row.symbol));
            box.appendChild(el('span', null,
                `${row.doorCount} door(s) on ${row.areas.length} area(s) at key level `
                + `${row.level}; key in ${row.key ? `${row.key.area} (${row.key.x},${row.key.y})`
                    : '(nowhere)'}`));
            legendBox.appendChild(box);
        }
    };

    /**
     * ⛓⛓⛓ THE ELEMENT PANE — the binding's own sentence, and a LEGEND with one
     * row per PLACED GADGET. ⚠ §10.11.5 is why the REFUSAL row exists and is
     * not a fallback: `guard;len=3;turns=1` at 15x15 places on ~38% of seeds
     * and GUARDS on ~7%, so on most seeds THE REFUSAL IS WHAT THIS PAGE HAS TO
     * SAY, and it says it where the gadget would be. ⛔ No bound is widened to
     * make the page look better.
     */
    const renderElementPane = () => {
        const note = $('labElementNote');
        const box = $('labElementLegend');
        box.innerHTML = '';
        note.textContent = '';
        note.className = '';
        const info = state.model?.elements ?? null;
        if (!info || info.spec?.name === DEFAULT_ELEMENTS.name) return;
        if (!info.ran) {
            note.className = 'refused';
            // ⛔ VERBATIM — the binding's own reason and its own detail.
            note.textContent = `⛔ the element REFUSED: ${info.refused.reason}. `
                + `${info.refused.detail}`;
            return;
        }
        note.className = 'ran';
        note.textContent = `elements: ${info.placed.length} gadget(s) placed. ⛓ THE SITE is `
            + 'outlined in pink and the TUNNEL — the cells the CONNECTOR dug to reach the '
            + 'entry port — is shaded violet and dashed, because a 28-cell straight corridor '
            + 'is otherwise read as an artefact of the maze backend. The BLOCK is the square, '
            + 'the BUTTON the ring (FILLED while it is pressed), the guard DOOR the brown '
            + 'border and the FLAG the pennant; the two stubs on the site edge are its PORTS '
            + '(green in, orange out — the exit mouth is SEALED, so the gadget is a '
            + 'one-mouth pocket and its door is a CUT of the level).';
        for (const row of elementLegend(info)) {
            const lg = el('div', 'lg');
            const sw = el('span', 'sw');
            sw.style.background = row.color;
            lg.appendChild(sw);
            lg.appendChild(el('b', null, row.instance));
            lg.appendChild(el('span', null,
                `${row.button} holds ${row.hold} → ${row.door}; `
                + `${row.guards ? `GUARDS ${row.guards}` : 'guards NOTHING on this seed'}; `
                + `len=${row.cost.len} turns=${row.cost.turns} ${row.cost.cells} carved cell(s), `
                + `${row.tunnelCells} tunnel cell(s)`));
            box.appendChild(lg);
        }
    };

    /**
     * ⛓ THE ELEMENT'S PARAMETERS, AS A FORM — mounted from the codec's own
     * schema for the SELECTED HEAD (`paramSchemaFor`, which is the element's
     * own `params` plus the binding's `binds`; there is no third source and
     * nothing is copied), and RE-MOUNTED on a head change rather than merged.
     *
     * ⛓⛓ IT HAS AN "any (draw it)" OPTION AND THE AREA FORM DOES NOT, and that
     * is the one place this form differs from its two siblings: for an element,
     * a parameter the caller NAMES is an override that spends NO draw and one
     * they omit is DRAWN, so `guard` and `guard;len=3` are different runs even
     * when `len` resolves to 3 (`elementSpec.namedParams`). A form with no way
     * to say "draw it" could only ever produce the first kind.
     */
    const mountElementParams = (name, values = {}) => mountParamForm(
        'labElementParams', 'elemParam', paramSchemaFor(name), { values, anyOption: ANY_OPTION });
    /** ⛔ TYPED FROM THE DOMAIN, and an UNSET select contributes NOTHING —
     *  which is exactly how "draw this one" is spelled in the spec. */
    const readElementParams = (name) => readParamForm(
        'labElementParams', 'elemParam', paramSchemaFor(name), { anyOption: ANY_OPTION });

    /**
     * ⛓ THE AREA SPEC'S PARAMETERS, AS A FORM — mounted from the codec's own
     * schema (the options ARE the declared domain, the pre-selection IS the
     * declared default), exactly as the skeleton's params form is.
     */
    const mountAreaParams = (values = {}) => mountParamForm(
        'labAreaParams', 'areaParam', AREA_PARAM_SCHEMA, { values });
    /** ⛔ TYPED FROM THE DOMAIN — a `<select>` hands back a string. */
    const readAreaParams = () => readParamForm('labAreaParams', 'areaParam', AREA_PARAM_SCHEMA);
    /**
     * ⛔ THE DIRECTIVE IS PARSED THROUGH THE ONE CODEC, at the press — an empty
     * box is NO directive (which is what absence means in the URL too), and a
     * misspelled symbol REFUSES by name rather than being dropped.
     */
    const readRequireBox = () => {
        const raw = $('labRequire').value.trim();
        return raw === '' ? null : parseRequireList(raw);
    };

    const fillForm = () => {
        for (const [id, get] of FIELDS) $(id).value = String(get(state));
        $('labBiome').value = state.biome;
        $('labSkeleton').value = state.skeleton?.kind ?? 'empty';
        mountSkeletonParams(state.skeleton?.kind ?? 'empty', state.skeleton?.params ?? {});
        $('labAreas').value = String(state.areas?.keys ?? 0);
        mountAreaParams(state.areas?.params ?? {});
        $('labElements').value = state.elements?.name ?? DEFAULT_ELEMENTS.name;
        mountElementParams(state.elements?.name ?? DEFAULT_ELEMENTS.name,
            state.elements?.params ?? {});
        $('labRequire').value = formatRequireList(state.require);
        $('labAreaLayer').value = areaLayer;
        /** ⛓ S2 — a wall maze on screen puts its recipe back in the wall form (seed/size are the FIELDS above). */
        const wm = wallMazeOfState(state);
        if (wm) {
            $('labWallBiome').value = wm.biome;
            for (const { key } of WALL_MAZE_KNOBS) {
                $(`labWall_${key}`).value = wm.params[key] === undefined ? '' : String(wm.params[key]);
            }
        }
    };

    /**
     * ⛓⛓ S2 — THE WALL MAZE FORM, read at the press (law 1). Seed and size are the Generate panel's own inputs; an
     * EMPTY knob box is an unset knob (`generateMaze`'s own default, which is the panel's default).
     */
    const wallMazeArgs = () => {
        const params = {};
        for (const { key } of WALL_MAZE_KNOBS) {
            const raw = $(`labWall_${key}`).value.trim();
            if (raw !== '') params[key] = Number(raw);
        }
        return {
            biome: $('labWallBiome').value,
            seed: Number($('labSeed').value),
            width: Number($('labWidth').value),
            height: Number($('labHeight').value),
            params,
        };
    };

    /** ⛓ S2 — adopt a wall maze: the ONE place both the press and `?wallmaze=` land. */
    const adoptWallMaze = (args) => {
        adopt(generateWallMaze(args));
        editor = null;
        lastSolve = null;
        clearPlay();
        payloadCheck = null;
        say(`wall maze — the panel's generator: ${wallMazeStatsLine(state.wallMaze.stats)} — UNCERTIFIED until SOLVE`);
    };

    /** The form's numbers, as the next run's arguments. ⛔ The FORM is read at
     *  press time and never cached — a control that edited a local variable is
     *  the defect law 1 exists to end. */
    const formArgs = () => ({
        seed: Number($('labSeed').value),
        biome: $('labBiome').value,
        width: Number($('labWidth').value),
        height: Number($('labHeight').value),
        bounds: {
            obstacleTarget: Number($('labCount').value),
            triesPerStep: Number($('labTries').value),
            saturationK: Number($('labK').value),
            anchorTriesPerCandidate: Number($('labAnchorTries').value),
        },
        budget: { maxExpansions: Number($('labExpansions').value) },
        roster: state.roster,
        /**
         * ⛓ SLICE 5 — READ AT THE PRESS like every other control (law 1). ⛔
         * The SELECT is read, not a variable: a handler that cached the kind
         * early would leave the form comparing a value to itself, which is the
         * defect the read-at-press law exists to end.
         */
        skeleton: normalizeSkeleton({
            kind: $('labSkeleton').value,
            /** ⛓ SLICE 7 — the parameters, read at the press on the same terms. */
            params: readSkeletonParams($('labSkeleton').value),
        }),
        /** ⛓ ELEMENTS SLICE 3 — the graph and the directive, read at the press. */
        areas: normalizeAreaSpec({
            keys: Number($('labAreas').value), params: readAreaParams(),
        }),
        /** ⛓ ELEMENTS ARC 2 SLICE 4 — the gadget, read at the press. */
        elements: normalizeElementSpec({
            name: $('labElements').value, params: readElementParams($('labElements').value),
        }),
        require: readRequireBox(),
    });

    const goTo = (step) => {
        const a = formArgs();
        try {
            adopt(generateStep({ ...a, step }));
            lastSolve = null;
            clearPlay();
            payloadCheck = null;
            say(`step ${step}: ${state.summary
                ? `kept ${state.summary.keptCount}/${step}` : 'the skeleton'}`);
        } catch (e) {
            say(e.message, true);
        }
        writeUrl();
        render();
    };

    /**
     * ⛓ RUN-ALL climbs the ladder one rung at a time so the display updates
     * after EVERY placement — and stops at SATURATION, which is the loop's own
     * answer and not a count this page keeps.
     */
    const runAll = () => {
        const a = formArgs();
        const target = a.bounds.obstacleTarget;
        say(`RUN-ALL to ${target}: ≤ ${ladderCost(a.bounds, WORST_CASE_SOLVE_MS).solves} solves`);
        try {
            for (let k = 1; k <= target; k += 1) {
                adopt(generateStep({ ...a, step: k }));
                if (state.saturated) {
                    say(`SATURATED at step ${k} — ${a.bounds.saturationK} consecutive steps `
                        + 'kept nothing', true);
                    break;
                }
            }
            lastSolve = null;
            clearPlay();
            payloadCheck = null;
        } catch (e) {
            say(e.message, true);
        }
        writeUrl();
        render();
    };

    /* ══════════════════════════════════════════════════════════════════
     * SAVE / LOAD — ⛔ THE PAGE NEVER WRITES fixtures/
     * ══════════════════════════════════════════════════════════════════ */

    const refreshSaveBox = () => {
        $('labText').value = JSON.stringify(labPayload(state), null, 2);
    };

    /**
     * ⛓ DEDUP M13 — **ONE BLOB→ANCHOR→CLICK→REVOKE ON THIS PAGE.** This one and
     * the SET arm's four downloads wrote the idiom twice; `setDownload` is the
     * writer and this is a NAME, a BODY and a note. ⛔ It is declared below (its
     * own docblock says why — the mount-time TDZ) and reached only from a press,
     * which is long after the closure is built.
     */
    const download = () => {
        const name = `maze-seed${state.seed}-step${state.step}`
            + `${(state.edits ?? []).length ? `-e${state.edits.length}` : ''}.json`;
        setDownload(name, `${JSON.stringify(labPayload(state), null, 2)}\n`, 'application/json');
        say(`downloaded ${name}`);
    };

    /**
     * ⛓⛓ MAZE CONVERTED LINK (step 2 of 3) — **`?preset=` + `?region=` → ONE PRESET ROOM**, through
     * `mazeLabPreset.openPresetRegion` (index → rules → sidecar, every refusal by name) and then `loadPayload`, the ONE
     * loader. The state carries `presetLink` so the bar keeps naming the room while it is on screen (`writeUrl`), and
     * a GENERATE press or a LOAD — a state without it — drops it. ⛔ No preset name here: the documents say it all.
     */
    const bootPresetRoom = async ({ preset, region }) => {
        /** ⛓ MAZE SEEDLING LINK — the documents this route fetched, kept so the rules need no second request. */
        const fetched = new Map();
        const link = await openPresetRegion({
            preset,
            region,
            fetchJson: async (path) => {
                const res = await fetch(frontendUrl(path));
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const doc = await res.json();
                fetched.set(path, doc);
                return doc;
            },
        });
        const { sidecar: _sidecar, ...where } = link;
        const origin = seedlingOriginOf({
            payload: link.sidecar.playable_payload, rules: fetched.get(link.path) ?? null, player: link.player,
        });
        adopt(Object.freeze({
            /** ⛓ MAZE PASTED ROOM LINK — when the rules PROVED this room's map, the save box says so (`converted_from`)
             *  and a paste of it links too. ⛔ Only a linkable origin: anything unproven writes nothing. */
            ...withConvertedFrom(loadPayload(link.sidecar), origin),
            presetLink: Object.freeze({ ...where, asked: Object.freeze({ preset, region }) }),
        }));
        noteSeedlingOrigin(origin);
        say(describePresetLink(link));
    };

    /**
     * Shows a room that was just loaded. In EDIT the arm is mounted again, as a mode switch does it, so the armed tool, a
     * marked area and the clip of the room before don't come along.
     */
    const renderLoaded = () => {
        editFeature.ruleLock.drop(); // ⛓ F8: a draft belongs to the room it was made in
        if (params.source === SOURCES.EDIT) mount(SOURCES.EDIT, 'a room was loaded'); else render();
    };

    /** The LOAD area's "open a preset room" line: the same route as the URL, and the bar says so on success. */
    const openPresetFromBox = async () => {
        if (refusedOverRuleLock()) return; // ⛓ F8
        const q = new URLSearchParams(window.location.search);
        q.set('preset', $('labPresetName').value.trim());
        q.set('region', $('labPresetRegion').value.trim());
        q.delete('gen');
        try {
            const asked = readLabParams(`?${q}`);
            await bootPresetRoom(asked);
            params = { ...params, preset: asked.preset, region: asked.region };
        } catch (e) {
            say(e.message, true);
            render();
            return;
        }
        editor = null;
        lastSolve = null;
        clearPlay();
        payloadCheck = null;
        window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
        renderLoaded();
    };

    /** ⛓ Answers for the panel's SEND: undefined, or `{refused}` when the box held no level this page can read. */
    const loadFromBox = () => {
        let refused;
        try {
            const payload = JSON.parse($('labText').value);
            const loaded = adopt(loadPayload(payload));
            /** ⛓ MAZE SEEDLING LINK — a pasted room brings no rules, so a level number in it cannot link (it says so)…
             *  ⛓ MAZE PASTED ROOM LINK — …unless it is this page's own save box from a room whose rules named its map:
             *  its `converted_from` (kept by `loadPayload`) names the map, and the same map test decides. */
            noteSeedlingOrigin(seedlingOriginOf({
                payload: levelOfPayload(payload), convertedFrom: convertedFromOfState(loaded),
            }));
            /** ⛓ MAZE CONVERTED LINK — the box replaced the link's room, so the bar stops naming it. */
            const bar = new URLSearchParams(window.location.search);
            if (bar.has('preset') || bar.has('region')) {
                bar.delete('preset');
                bar.delete('region');
                window.history.replaceState(null, '', `${window.location.pathname}?${bar}`);
            }
            editor = null;
            lastSolve = null;
            clearPlay();
            payloadCheck = null;
            say(`loaded a ${state.width}x${state.height} level with `
                + `${(state.edits ?? []).length} recorded edit(s) — UNCERTIFIED until SOLVE`);
        } catch (e) {
            say(e.message, true);
            refused = { refused: REFUSED_DOCUMENT };
        }
        if (refused) render(); else renderLoaded();
        return refused;
    };

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ EDITOR v3 E2c — THE SET ARM: ONE INTAKE PATH PER DOCUMENT KIND
     * ══════════════════════════════════════════════════════════════════
     *
     * ⛔ **THE PAGE OWNS NO VALIDATOR.** Text goes through
     * `regionLibraryLoader.parseRegionLibrary` and a served pack through
     * `loadServedLibrary`; both return `{ok, library, errors, warnings}` and
     * both run `validateRegionLibrary`, so the sentence a reader gets is the
     * validator's own and there is exactly one of them. An OVERLAY is refused by
     * `mazeSetAdapter.setRecord` (`assertOverlay` names the room, the exit and
     * the rule), for the same reason.
     */

    const setNote = (text, bad = false) => { setLoadNote = text; setLoadBad = bad; };

    /** ⛓ ONE promise, awaited by every path that can hold a library. */
    const ensureSetSchemas = () => {
        if (!setSchemasPromise) {
            setSchemasPromise = Promise.all([
                optionalJson('schema/rules.schema.json', 'the rules schema'),
                optionalJson('schema/region-atlas.schema.json', 'the region-atlas schema'),
            ]).then(([rules, atlas]) => { rulesSchema = rules; atlasSchema = atlas; });
        }
        return setSchemasPromise;
    };

    /**
     * ⛓⛓ **OPEN A SESSION OVER THE HELD PAIR.** ⛔ Re-opened, never edited, when
     * either document is replaced — the same law `adopt` follows for the level:
     * a session that kept its op list across a new library would fold yesterday's
     * presses onto today's rooms.
     *
     * ⛓ The `librarySource`/`overlaySource` the adapter is built with resolve
     * ONLY the held documents and CHECK THE ID (⚖ ruling 2's shape) — a base
     * naming a different `library_id` refuses by name rather than opening
     * against whatever happens to be in hand.
     */
    /**
     * ⛓⛓⛓ DOCUMENT LIBRARY B4 — **THE ATLAS LEAVES THIS ARM WITH ITS OWN FINGERPRINT.** The mount's compile and its
     * `atlasAtDoor` are the maze lab's door (`mazeSetLab.mazeLabAtlasDoor`: `labAtlasDoor`, the Seedling lab's, with
     * the maze's arguments), so every door — rules.json, the bundle, Open in APWorld Editor, the library's version —
     * names `maze-lab-<8 hex>`, a hash over the atlas AND the rooms. Until B4 the id was the library's NAME (or the
     * world's id), so two versions of one set shared it. ⛓ The world arm's ALL-MAZE rules.json (`downloadAllMazeRules`)
     * compiles through this door too, so it names `maze-lab-<8 hex>` rather than the world's id. Its id differs from
     * the flash-default rules' for the same world (the projection strips each region's `substrate`, a different atlas),
     * and both carry the same rooms fingerprint (`tile_space.map_source`).
     */
    const mazeDoor = mazeLabAtlasDoor({ compileRegionAtlas, stampAtlasIdentity, recordOf: () => setSession?.record() ?? null });

    /**
     * ⛓⛓⛓ DOCUMENT LIBRARY B4 — **THE LAB SAVES BY ITSELF**, the Seedling lab's writer (`seedlingDemo/watchLibrary.js`)
     * with the maze profile (`mazeLibrary.js`). The mount's `onSetChange({why})` reaches it: a room CLOSE, a REPORT, a
     * download and the hand-over are numbered versions, an edit is the tab's rolling draft, a selection writes nothing
     * (⚖ the maintainer Q1). ⛔ Imported DYNAMICALLY at the first save, so a page that never saves fetches nothing new, and
     * nothing restores on reload. ONE writer per SET-arm lifetime. A document loaded any other way starts a NEW lineage;
     * one opened from "Recent sets" continues ITS lineage (`libraryOrigin`, set only for that call).
     */
    let libraryWriter = null;
    let libraryWriterLt = null;
    let libraryLoad = null;
    let librarySession = { lineageId: null, parent: null };
    let libraryOrigin = null;
    const libraryRecord = () => setSession?.record() ?? null;
    const withLibrary = () => {
        // ⛓ With another arm on screen the held set can still have to be saved: a host's document is about to replace it
        const lt = setArmLt ?? libraryWriterLt ?? lifetimes.current();
        if (libraryWriterLt === lt && libraryLoad) return libraryLoad;
        libraryWriterLt = lt;
        libraryWriter = null;
        const session = librarySession;
        libraryLoad = import('./mazeLibrary.js').then((m) => {
            if (libraryWriterLt !== lt) return null;
            libraryWriter = m.createMazeLabLibrary({
                lifetime: lt.alive() ? lt : lifetimes.current(),
                schemas: { rulesSchema, atlasSchema },
                getRecord: libraryRecord,
                statusEl: $('editLibraryStatus'),
                session,
                // ⛓ A later writer (the arm left and entered again) goes on in the same lineage
                onLanded: noteLanded,
            });
            return libraryWriter;
        });
        return libraryLoad;
    };
    /** The held set, when it was changed here and exactly this state of it is not in the library yet. */
    const unsavedSet = () => {
        if (!setSession || setSession.ops().length === 0) return null;
        const record = setSession.record();
        return record === librarySession.landed ? null : record;
    };
    const libraryChanged = (why) => {
        if (!why || why === 'select' || why === 'room' || !setSession) return;
        if (libraryWriter && libraryWriterLt === setArmLt) {
            libraryWriter.changed(why);
            return;
        }
        // ⛓ The first save: the record at THIS moment is what a save point saves (an edit's draft reads it when it fires).
        const at = setSession.record();
        const session = setSession;
        withLibrary().then((w) => {
            if (!w) return;
            // ⛔ An edit of a set that has been replaced meanwhile is `openSetSession`'s to save, not a draft of the new one
            if (why === 'op') { if (setSession === session) w.changed(why); } else w.changed(why, at);
        });
    };
    /**
     * ⛓ A new SET SESSION: the old one's unsaved change is on its way to the library first, in ITS lineage, then the writer
     * starts the new one. Not waited for: a person's own load goes on when the save fails, and the library line says so. A
     * host's document waits before it comes here (`keepOwnWork`).
     */
    const openSetSession = () => {
        const old = unsavedSet();
        const writerOfOld = () => (libraryWriter && (setArmLt === null || libraryWriterLt === setArmLt) ? libraryWriter : null);
        // ⛓ In order also while the writer is still being imported
        const loading = old !== null || (libraryLoad !== null && (setArmLt === null || libraryWriterLt === setArmLt)) ? withLibrary() : null;
        const tell = (fn) => {
            const now = writerOfOld();
            if (now) fn(now);
            else loading?.then((w) => { if (w) fn(w); }).catch(() => {});
        };
        if (old !== null) tell((w) => { w.keep(old).catch(() => {}); });
        openSetSessionNow();
        const next = { ...(libraryOrigin ?? { lineageId: null, parent: null }) };
        librarySession = next;
        tell((w) => w.startSession(next, libraryRecord));
    };

    const openSetSessionNow = () => {
        /**
         * ⛓⛓⛓ EDITOR INTEGRATION W4 — **A WORLD OPENS OVER W2's COMPOSITE.**
         * The descriptors are built PER LOAD because two of their halves are
         * facts about the document in hand (the Seedling part's
         * `atlas.mapDocument` names the WORLD; both adapters take the fetched
         * schema), and the ids are the WORLD's own.
         */
        if (heldWorld) {
            const built = worldPartDescriptors({
                world: heldWorld,
                rulesSchema,
                mapDocument: heldWorld.world_id ?? 'world.json',
                tileSize: TILE_SIZE,
                parseOel: parseOelLevel,
                tileTypeForPlacement,
                substrateIdFor,
            });
            if (built.errors.length > 0) {
                throw new Error(`this world's parts cannot be opened — ${built.errors.join(' | ')}`);
            }
            worldParts = built.parts;
            worldDeps = built.deps;
            setAdapter = createWorldSetAdapter({ parts: worldParts });
            const base = { kind: 'world', world_id: heldWorld.world_id ?? null };
            setSession = createSetSession(
                setAdapter, worldRecord(heldWorld, heldWorldDocs), { base });
            opening.follow(followNumbers(setSession, setAdapter));
            return;
        }
        worldParts = null;
        worldDeps = null;
        setAdapter = createMazeSetAdapter({
            rulesSchema,
            librarySource: (id) => (heldLibrary?.library_id === id ? heldLibrary : null),
            overlaySource: (id) => (heldOverlay?.overlay_id === id ? heldOverlay : null),
        });
        const base = { kind: 'library', library_id: heldLibrary.library_id };
        if (heldOverlay?.overlay_id) base.overlay_id = heldOverlay.overlay_id;
        setSession = createSetSession(
            setAdapter, setRecord(heldLibrary, heldOverlay ?? emptyMazeOverlay()), { base });
        opening.follow(followNumbers(setSession, setAdapter));
    };

    /**
     * ⛓⛓ **THE ROOM `<select>` IS THE PAGE'S TO FILL, AND THAT IS THE MOUNT'S
     * OWN DIVISION** — `selectRoom` only ever sets its VALUE (`setEditorView.js`),
     * exactly as `watchViewer.renderSetRooms` fills Seedling's. ⛔ It is filled
     * BEFORE the mount, because `mountSetEditor` ends with `selectRoom(0)` and
     * a `value = '0'` on an empty `<select>` sets nothing.
     */
    /**
     * ⛓⛓ EDITOR INTEGRATION W4 — **ONE ROOM COUNT AND ONE OPTION LIST FOR BOTH
     * DOCUMENTS.** ⛔ Off the ADAPTER's `bounds`/`readCell` rather than off
     * `record().library.entries`: a world's record has no `library` half at all,
     * and every reader of "how many rooms" that reached into one document would
     * be a second place to teach the next one.
     */
    const setRoomCount = () => (setSession ? setAdapter.bounds(setSession.record()).w : 0);

    const setRoomOptions = () => {
        if (!setSession) return [];
        const record = setSession.record();
        return Array.from({ length: setRoomCount() }, (_, i) => {
            const cell = setAdapter.readCell(record, i, 0);
            return {
                value: String(i),
                label: `${i}${cell.room?.name ? ` · ${cell.room.name}` : ''}`
                    + (cell.part ? ` [${cell.part}]` : ''),
            };
        });
    };

    const fillSetRoomSelect = () => {
        const sel = $('editSetRoom');
        if (!sel) return;
        const keep = sel.value;
        sel.innerHTML = '';
        const options = setRoomOptions();
        for (const o of options) sel.appendChild(new Option(o.label, o.value));
        if (keep !== '' && Number(keep) < options.length) sel.value = keep;
        sel.disabled = options.length === 0;
    };

    /**
     * ⛓⛓ **THE CONTROLS ARE ENABLED BY THE PAGE, NOT BY THE MOUNT** — the same
     * division `watchViewer` uses. ⛔ `editRoomClose` is NOT in this roster: the
     * mount owns it and disables it on every render when no room is open, and a
     * page that also wrote it would be a second authority on a control whose
     * state is a fact only the mount has. `editDownloadRules` is the REPORT's,
     * for the same reason.
     *
     * ⛓⛓ `editSetAddRoom` IS IN IT NOW (EDITOR v3 E6b). E2c kept it out with a
     * `title` saying this arm had no blank maze room to mint; E3b landed
     * `blankMazeRoomPayload`, so the sentence stopped being true and both
     * halves of it — the roster comment and the button's own `title` — are
     * retired rather than left as a true-looking claim about a button that
     * works. ⛓ It belongs to THIS roster and not to the mount's, for the same
     * reason every other op button does: whether a library is held is the
     * PAGE's fact.
     */
    const SET_CONTROLS = Object.freeze([
        'editSetRoom', 'editSetGesture', 'editSetDisconnect', 'editSetReport', 'editSetUndo',
        'editSetRuleCommit', 'editSetMarkLocation', 'editSetAddRoom',
        'editDownloadSet', 'editDownloadBundle',
    ]);

    /**
     * ⛓ MAZE WORLD MAP (step A) — the map's controls under a WORLD, which has no map: the toggle is unchecked and
     * DISABLED and the reason is on the line, rather than a checkbox that does nothing. Under a library the shared
     * mount owns them (it binds them only when it was handed a provider).
     */
    const MAP_CONTROLS = ['editSetMapView', 'editSetZoomOut', 'editSetZoomIn', 'editSetZoomFit',
        'editSetMapRelayout', 'editSetDisconnectTool'];
    const syncMapToggle = () => {
        const world = Boolean(heldWorld);
        for (const id of MAP_CONTROLS) { if ($(id)) $(id).disabled = world; }
        if (world && $('editSetMapView')) $('editSetMapView').checked = false;
        if ($('labSetMapWhy')) {
            $('labSetMapWhy').textContent = world
                ? '⛔ NO MAP for a WORLD yet — its rooms are a Seedling level set and a region library, and its '
                    + 'crossings are the world document\'s own list; the map reads one substrate\'s doors. The STRIP '
                    + 'shows the world.'
                : 'on the map: click a room to select it, double-click to open it';
        }
    };

    const enableSetControls = () => {
        const has = Boolean(setSession) && setRoomCount() > 0;
        for (const id of SET_CONTROLS) { if ($(id)) $(id).disabled = !has; }
    };

    /**
     * ⛓ THE PAGE'S BLOB WRITER, handed to the mount so every one of its four
     * downloads lands the same way `#labDownload` does. ⛔ The page NEVER writes
     * a repo path — a blob and a click, like every other download in this arc.
     *
     * ⚠ DECLARED ABOVE ITS READER ON PURPOSE: `remountSetEditor` passes it into
     * the options bag, and a `const` declared below a mount-time call is in its
     * temporal dead zone when the bag is built — `?.` does not help
     * ([[feedback_mount_time_call_hits_tdz]], and `watchViewer`'s `loadZip`
     * carries the same note for the same reason).
     */
    const setDownload = (name, text, type) => {
        const blob = new Blob([text], { type });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ EDITOR v3 E2c — THE ROOM SESSION, INSIDE THE SET ARM'S LIFETIME
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛓ WHAT THE SET EDITOR SEES OF THE OPEN ROOM — `{room, ops, session}`.
     * ⛔ A FUNCTION, because the op count changes with every paint and a
     * captured number would be the count at mount (`watchViewer`'s own note).
     */
    const setRoomSessionNow = () => {
        if (setRoomIndex === null || !setRoomSess) return null;
        const gone = setRoomNow() === null;
        return {
            room: setRoomIndex, ops: setRoomSess.ops().length, session: setRoomSess, gone,
            name: setRoomFollow.name(), canReturn: setRoomFollow.canReturn, closing: setRoomFollow.closing,
            closeRefusal: () => (ruleLockWaits() ? RULE_LOCK_FORM_TEXTS.unsaved : null), // ⛓ F8
        };
    };

    /**
     * ⛓⛓ **THE OPEN ROOM'S NUMBER IN THE SET NOW**, or null: no room is open, or it is gone from the set (⚖ the maintainer
     * 2026-12-21: it stays open with its edits). ⛔ Everything that reads the SET by the open room's number, or compares that number
     * with another room's, asks HERE. `setRoomIndex` alone answers "is a room open", and keeps the last number a gone room had.
     */
    const setRoomNow = () => {
        if (setRoomIndex === null) return null;
        const at = setRoomFollow.now();
        const last = setRoomFollow.last();
        // ⛓ a hand rule being written belongs to the open room, so it goes along
        if (handTool.room === setRoomIndex) handTool.room = last;
        setRoomIndex = last;
        return at;
    };
    const setWhere = () => (heldWorld ? 'world' : 'set');
    /** ⛓ How the page's lines name the open room: `room 2`, or by name once it is gone. */
    const setRoomLabel = () => (setRoomNow() === null ? goneRoomLabel(setRoomFollow.name(), setWhere()) : `room ${setRoomIndex}`);
    /** ⛓ …and what they say instead of "CLOSE it first" while it is gone with edits; else null. */
    const setRoomGoneNow = () => {
        const ops = setRoomSess?.ops().length ?? 0;
        if (setRoomIndex === null || ops === 0 || setRoomNow() !== null) return null;
        return goneWithEditsText(setRoomFollow.name(), ops, setWhere(), setRoomFollow.canReturn());
    };

    /**
     * ⛓ DROP the room session without writing it back — §21.5's DISCARD half. ⛔ EVERY way a room session ends comes
     * through here, and only the set editor's CLOSE button says `closed` (after its fold worked): a host saves on that.
     */
    const discardSetRoom = ({ closed = false, leftOut = [] } = {}) => {
        if (setRoomIndex !== null) opening.roomEnded({ closed, leftOut, placed: placedItemsSince(setRoomItems, setRoomSess.record()) });
        setRoomTool?.destroy();
        setRoomTool = null;
        if (setRoomLt?.alive()) setRoomLt.retire('the set room closed');
        setRoomLt = null;
        setRoomSess = null;
        setRoomIndex = null;
        setRoomFollow = null;
        setRoomEditor = null;
        resetHandTool();
    };

    /**
     * ⛓ EDITOR INTEGRATION W4 — **(the maze library, the entry, the LOCAL index)
     * for a global room**, whichever document is held. ⛔ ONE function, because
     * the base tag names a `library_id` and a room INDEX and both are the
     * PART's under a world.
     */
    const mazeEntryAt = (record, index) => {
        if (!heldWorld) {
            return { library: record.library, entry: record.library.entries[index], local: index };
        }
        const at = partAt(record, index, worldParts, 'openSetRoomAt');
        const library = record.parts[at.part.id];
        return { library, entry: library.entries?.[at.local], local: at.local };
    };

    /**
     * ⛓⛓⛓ DEDUP M11 — **THE CLOSURE'S THREE FACTS, HANDED TO THE ONE RULE.**
     * Both openers carried their own copy of both guards and DISAGREED on the
     * same-index exemption; `mazeSetLab.roomOpenRefusal` is the rule now, its
     * docblock states which reading was taken and why, and it is PURE so a unit
     * runner can ask it. ⛔ What stays here is reading the closure and saying
     * the refusal in each route's OWN words — the two routes close into
     * different documents and only one of them has a frame to point at.
     *
     * @param {number} index
     * @returns {{ok: boolean, why: null|'foreign'|'local'}}
     */
    const canOpenRoom = (index) => {
        const why = roomOpenRefusal({
            // ⛓ -1: a room that is gone from the world has no number, and is still open
            foreignRoomIndex: foreignRoom === null ? null : (foreignNow()?.index ?? -1),
            roomIndex: setRoomIndex === null ? null : (setRoomNow() ?? -1),
            roomOps: setRoomSess?.ops().length ?? 0,
        }, index);
        return { ok: why === null, why };
    };

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — **A ROOM OF THE OTHER SUBSTRATE OPENS IN ITS
     * OWN PAGE, THROUGH W3's ROOM-EDITOR CONTRACT.**
     *
     * ⚖ THE ONE-EDITOR LAW, one document up from the one-renderer law: a
     * Seedling room is edited by `watch.html`'s EDIT arm, and a second Seedling
     * room editor written here would be the thing this whole arc exists to
     * refuse. ⛔ The `page` and the `arm` come off the SUBSTRATE REGISTRY ENTRY
     * (W3 §9.2), never spelled here — `arm` is not the same word on the two
     * pages and this file must not be the second place either is written.
     *
     * ⛔ **THE RETURN IS ONE `replace-room` ADDRESSED GLOBALLY** (§9.6 #2). The
     * envelope hands back the whole SET RECORD the other page is holding; what
     * this world wants is room `local` OF it, re-issued at the GLOBAL index —
     * a `replace-room`, into the room that was opened, wherever it stands by then (`mazeForeignRoom.js`).
     */
    const openForeignRoomAt = (index, cell) => {
        // ⛓ THE NO-OP SUCCESS, which is not a refusal: this room is ALREADY the
        //   one open in the other page, so there is nothing to open.
        if (foreignRoom !== null && foreignNow()?.index === index) return true;
        if (refusedOverRuleLock()) return false; // ⛓ F8
        const can = canOpenRoom(index);
        if (!can.ok) {
            say(can.why === 'foreign'
                ? foreignGoneNow() ?? `⛔ ${foreignLabel()} is already open in the ${foreignRoom.substrate} `
                    + 'editor — CLOSE it there first.'
                : setRoomGoneNow() ?? `⛔ room ${setRoomIndex} is open HERE with ${setRoomSess.ops().length} `
                    + 'unwritten edit(s). CLOSE it into the world first (that is ONE '
                    + '`replace-room`).', true);
            return false;
        }
        const decl = ROOM_EDITOR_DECLARATIONS[cell.substrate] ?? null;
        if (!decl || decl.kind !== 'lab') {
            say(`⛔ room ${index} plays on \`${cell.substrate}\`, and this page knows no LAB `
                + `editor for it. The substrates it can open are `
                + `${Object.keys(ROOM_EDITOR_DECLARATIONS).join(', ')}.`, true);
            return false;
        }
        const at = partAt(setSession.record(), index, worldParts, 'openSetRoomAt');
        const doc = at.part.handoverOf(setSession.record().parts[at.part.id]);
        // ⛓ The world as `mazeForeignRoom.js` reads it: the one this room was opened from
        const held = { session: setSession, adapter: setAdapter, parts: worldParts };
        const opened = openedForeignRoom(held, index);
        const box = $('labSetForeignFrame');
        if (!box) {
            say('⛔ this page has no frame to host the other editor in (`#labSetForeignFrame`)',
                true);
            return false;
        }
        closeForeignRoom(); // ⛓ a frame left from a room that did not open
        box.hidden = false;
        const transport = createPageLabTransport({
            page: decl.page,
            /**
             * ⛓ THE FRAME BOOTS ON THE ARM IT WILL BE ASKED FOR. the Seedling lab
             * panel gives its frame `?source=generate` because a panel is a
             * general host; this one is opening ONE ROOM of ONE document, so it
             * boots on that document's arm and the contract's `navigate` then
             * only has to add the room. ⛔ The word is the registry ENTRY's
             * (`decl.arm`), never spelled here.
             */
            src: `${frontendUrl(`modules/${LAB_PAGE_DIRS[decl.page]}`)}?source=${decl.arm}`,
            mount: box,
            listen: (target, event, handler) => lifetimes.current().on(target, event, handler),
            note: (text, bad) => say(text, bad),
            /**
             * ⛓ THE READOUT IS THE PAGE'S AND ONLY A RENDER WRITES IT. The
             * transport's `ready` is the flush point — *"the frame is loading"*
             * vs *"the document is in it"* — and nothing else on this page
             * repaints when it flips.
             */
            onEvent: () => { render(); },
        });
        const door = openLabRoomEditor({
            page: decl.page,
            arm: decl.arm,
            room: at.local,
            record: doc,
            bus: transport.bus,
            transport,
            onSave: (returned, how) => takeForeignRoom(opened, returned, how),
            // ⛓ The room is no longer there to save: it is released here, its frame goes, and the world can open rooms again
            onLeft: (how) => dropForeignRoom(leftWithoutCloseText(foreignName(), { reopen: false, ...how })),
            onRefused: (why, page) => dropForeignRoom(notOpenedText(foreignName(), page, why), { keepFrame: true }),
        });
        if (!door.ok) {
            transport.dispose();
            box.hidden = true;
            say(`⛔ ${door.why}`, true);
            return false;
        }
        foreignRoom = {
            held, opened, part: at.part.id, substrate: cell.substrate,
            page: decl.page, arm: decl.arm, transport, door,
        };
        say(`OPENED room ${index} ("${cell.room?.name ?? ''}") in the ${decl.page} editor below `
            + '— edit it there and press its CLOSE; the folded room comes back as ONE '
            + '`replace-room` on this world.');
        setUi?.render();
        render();
        return true;
    };

    /** Where the room in the frame stands NOW, `{index, local}`; null when it is gone from the world. */
    const foreignNow = () => foreignRoomNow(foreignRoom.held, foreignRoom.opened);
    /** …and how the page's lines name it. */
    const goneForeignName = () => roomBookOf(foreignRoom.held.session, foreignRoom.held.adapter).nameOf(foreignRoom.opened.token);
    const foreignLabel = () => foreignRoomLabel(foreignRoom.held, foreignRoom.opened);
    /** ⛓ …and what they say instead while it is gone WITH edits, which CLOSE would drop. */
    const foreignGoneNow = () => foreignGoneText(foreignRoom.held, foreignRoom.opened, framedRoomEdits(foreignRoom.transport.iframe));
    const foreignName = () => (foreignNow() === null ? goneForeignName() : `room ${foreignNow().index}`);

    /** ⛓ …and the return leg: the room that was handed out, from the returned document, into the room that was opened. */
    const takeForeignRoom = (opened, returned, how) => {
        const label = foreignLabel();
        const before = setSession.record();
        const done = foldForeignRoom(foreignRoom.held, opened, returned?.set?.rooms ?? returned?.rooms ?? [], how);
        const others = othersNotTaken(foreignRoom.held, opened, returned, done, how);
        closeForeignRoom();
        let line = `${label} came back from the ${foreignSubstrateWas ?? 'other'} editor as ONE \`replace-room\``;
        if (done.what === 'refused') line = `⛔ the room came back and was REFUSED — ${done.why}`;
        else if (done.what === 'unchanged') {
            line = `${label} came back UNCHANGED — the reader closed it with no edit, so no `
                + '`replace-room` was minted (an op that changes nothing is not an edit)';
        }
        say(line, done.what === 'refused');
        setUi?.render();
        // ⛓ after the set's render: its exit list has a line of its own when the picked door is gone, and it stood over this one
        if (done.said.length > 0) line = done.said.join(' ');
        if (others !== null) line = `${line}${line.endsWith('.') ? '' : '.'} ${others}`;
        if (done.said.length > 0 || others !== null) say(line, true);
        fillDoorSelects(); // ⛓ the room may have come back with other doors
        render();
        // ⛓ The save point of any other CLOSE. ⛔ Asked of the record and not of `done.what`, which is also `saved` when only a door was left out
        if (setSession.record() !== before) libraryChanged('close');
    };

    /** ⛓ …and when it ended without a save: nothing is written to this world. */
    const dropForeignRoom = (text, { keepFrame = false } = {}) => {
        if (keepFrame) {
            refusedForeignFrame = foreignRoom?.transport ?? null;
            foreignRoom = null;
        } else closeForeignRoom();
        say(text, true);
        setUi?.render();
        render();
    };

    /** ⛓ Drop the foreign session and its frame — the DISCARD half, §21.5's. */
    const closeForeignRoom = () => {
        if (foreignRoom === null && refusedForeignFrame === null) return;
        refusedForeignFrame?.dispose();
        refusedForeignFrame = null;
        if (foreignRoom !== null) {
            foreignSubstrateWas = foreignRoom.substrate;
            foreignRoom.door?.close?.();
            foreignRoom.transport?.dispose?.();
            foreignRoom = null;
        }
        const box = $('labSetForeignFrame');
        if (box) box.hidden = true;
    };

    /**
     * ⛓⛓⛓ **OPEN ONE ENTRY OF THE LIBRARY, AND IT IS THE ONLY BRIDGE.**
     *
     * ⛔ **A ROOM SESSION ALREADY OPEN IS NOT SILENTLY REPLACED**, in the words
     * `watchViewer` refuses it in: `closeRoomSession` is the ONE way a room's
     * edits reach the library (D1 §20.7), so opening another while one holds
     * edits would drop them — the same loss §21.5 rules about for a renumbering.
     *
     * ⛔ **THE WORLD COMES THROUGH `deserializeMazeWorld`, THE CAPTURE PATH'S
     * SPELLING** (§27.1 #3). `deserializeMazeLevel` accepts the same bytes
     * without a word (§28.5 measured it), so nothing refuses the mistake here —
     * what says it is the CLOSE, where the lab spelling mints an edit out of an
     * untouched room and every exit's `side` comes back `null`.
     */
    const openSetRoomAt = (index) => {
        if (!setSession) return false;
        /**
         * ⛓⛓⛓ EDITOR INTEGRATION W4 — **WHICH EDITOR A ROOM OPENS IN IS THE
         * CELL'S OWN SUBSTRATE**, and this is the one place that decides. A
         * maze room opens IN THIS PAGE exactly as it always has; a Seedling
         * room opens in `watch.html` through W3's room-editor contract, with
         * this page as the HOST (§9.6 #1).
         *
         * ⛔ **THE SUBSTRATE, NOT THE PART.** A world could hold two maze parts
         * one day, and a dispatch on the part id would then have to be told
         * about the second one; a dispatch on `readCell().substrate` is told by
         * the document.
         */
        const openCell = (() => {
            try { return setAdapter.readCell(setSession.record(), index, 0); } catch { return null; }
        })();
        if (heldWorld && openCell && openCell.substrate !== LAB_SUBSTRATE) {
            return openForeignRoomAt(index, openCell);
        }
        if (setRoomNow() !== index && refusedOverRuleLock()) return false; // ⛓ F8
        /**
         * ⛔⛔ §9.6 #3 — **A SEEDLING ROOM OPEN IN THE OTHER PAGE BLOCKS THIS
         * ONE, AND THE STRIP SAYS SO BEFORE IT OPENS.** Each page refuses a
         * second room session while one holds unwritten edits, and a strip that
         * discovered that in the other page's note would be telling the reader
         * about a refusal they cannot see.
         */
        const can = canOpenRoom(index);
        if (!can.ok) {
            say(can.why === 'foreign'
                ? foreignGoneNow() ?? `⛔ ${foreignLabel()} is open in the ${foreignRoom.substrate} editor `
                    + `(${foreignRoom.page}.html, in the frame below). CLOSE it there first — `
                    + 'its edits reach this world through that page\'s own close, as ONE '
                    + '`replace-room`, and opening a second room would leave them with nowhere '
                    + 'to go.'
                : setRoomGoneNow() ?? `⛔ room ${setRoomIndex} is open with ${setRoomSess.ops().length} unwritten `
                    + 'edit(s). CLOSE it into the LIBRARY first (that is ONE `replace-room`), '
                    + 'or its edits go nowhere — a room session is the only place they live '
                    + 'until then.', true);
            return false;
        }
        if (setRoomNow() === index) return true;
        const record = setSession.record();
        const cell = openCell ?? setAdapter.readCell(record, index, 0);
        /**
         * ⛓ EDITOR INTEGRATION W4 — the ENTRY comes out of the cell's own PART
         * under a world, and out of the library when one is held. ⛔ Not
         * `record.library.entries[index]`: a world's record has no `library`
         * half, and its rooms are the parts' CONCATENATED, so the index would be
         * wrong even if there were one.
         */
        const { library, entry, local } = mazeEntryAt(record, index);
        let world;
        try {
            world = deserializeMazeWorldWithKinds(cell.payload);
        } catch (e) {
            say(`⛔ room ${index} ("${entry?.entry_id}") would not open — ${e.message}`, true);
            return false;
        }
        discardSetRoom();
        setRoomIndex = index;
        /**
         * ⛓⛓ F1 lab-maze-interior-exits — **A ROOM WITH INTERIOR EXITS OPENS VIEW-ONLY UNTIL F2** (⚖ design-13 STOP B).
         * It opens and draws; every edit is refused BY NAME at the session (its adapter refuses each op), so a close
         * mints nothing and the room comes back as it went in. The set adapter refuses a changing `replace-room` too
         * (`mazeSetAdapter.viewOnlyRefusal`), so no other route edits it either.
         */
        const viewOnly = viewOnlyRefusal(entry, index);
        const roomAdapter = viewOnly ? viewOnlyEditAdapter(setRoomEditAdapter, viewOnly) : setRoomEditAdapter;
        setRoomItems = new Map(world.items);
        setRoomSess = createEditSession(roomAdapter, world, {
            base: roomBaseTag(library, local, entry),
        });
        /** ⛓ The set's room of now, as this function opens one. The same payload is the same world: a set change elsewhere costs nothing. */
        let read = { payload: cell.payload, world };
        const heldAdapter = setAdapter;
        const heldSession = setSession;
        setRoomFollow = followRoom({
            held: { session: heldSession, adapter: heldAdapter },
            index,
            room: setRoomSess,
            read: (at) => {
                const { payload } = heldAdapter.readCell(heldSession.record(), at, 0);
                if (payload !== read.payload) read = { payload, world: deserializeMazeWorldWithKinds(payload) };
                return read.world;
            },
        });
        /**
         * ⛓ THE PALETTE IS THE ROOM'S OWN. ⛔ Not `ensureEditor()`: that one is
         * built from the LAB LEVEL's libraries, and a library entry brings its
         * own `itemLib`/`obstacleLib` — offering the ladder's items on somebody
         * else's room would let a press place a body the entry cannot hold.
         */
        setRoomEditor = new MazeRoomEditor({
            itemLib: world.itemLib ?? DEFAULT_ITEMS,
            obstacleLib: brushObstacles(world.obstacleLib ?? DEFAULT_OBSTACLES),
        });
        setRoomEditor.setTileKinds(labTileKinds);
        setFeature = createLabFeatureTool();
        setFeature.ruleLock.viewOnly = viewOnly !== null;
        resetHandTool();
        if (editor?.selectedTileKind) setRoomEditor.selectTileKind(editor.selectedTileKind);
        setRoomLt = createLifetime('maze-lab-set-room', ++setRoomLtGen);
        /**
         * ⛓ F7 — **THE HAND RULE TOOL TAKES THE CLICK BEFORE THE ROOM'S EDITOR DOES.** A capture listener on the canvas
         * runs before the editor view's own (bubble) listener; while the tool is armed it reads the cell and stops the
         * event, so no op is built and no stroke starts. Registered on the room's OWN lifetime (F3's lesson).
         */
        setRoomLt.on($('canvas'), 'click', (event) => {
            if (!handTool.armed) return;
            event.stopImmediatePropagation();
            const c = cellAt(event);
            if (!c) { say('that point is outside the room', true); render(); return; }
            handClickAt(c.tx, c.ty);
        }, { capture: true });
        setRoomLt.on($('canvas'), 'mousedown', (event) => {
            if (handTool.armed) event.stopImmediatePropagation();
        }, { capture: true });
        setRoomTool = mountEditorView({
            canvas: $('canvas'),
            session: setRoomSess,
            adapter: roomAdapter,
            // ⛔ THE GEOMETRY STAYS THIS PAGE'S, and it is the SAME `cellAt` the
            //   EDIT arm uses — it reads `canvasWorld()`, which is this room.
            cellAt,
            brushOp: (tx, ty) => (setFeature.armed
                ? setFeature.opAt(setRoomSess.record(), tx, ty) : setRoomEditor.opFor(tx, ty)),
            floodTarget: () => {
                if (setFeature.armed) return null;
                const t = setRoomEditor.selectedType;
                if (t === PALETTE_TYPES.FLOOR) return { tile: 'floor' };
                if (t === PALETTE_TYPES.WALL) return { tile: 'wall' };
                return null;
            },
            pasteOptions,
            clipWarnings,
            /**
             * ⛓⛓⛓ §21.5 — **WHICH SESSION `Ctrl+Z` HITS IS THE DOM'S OWN FOCUS.**
             * This view keeps the DOCUMENT as its key target; the STRIP's view
             * binds to the strip canvas and stops keydown from bubbling. ⛔ So
             * the undo bound here is the ROOM's, and the identity line reads
             * `document.activeElement` to say which one a press will reach.
             */
            commands: [{
                id: UNDO_COMMAND_ID,
                label: 'UNDO one room edit',
                run: () => {
                    const n = setRoomSess.ops().length;
                    if (!setRoomSess.undo()) {
                        say('this room session has nothing to undo', true);
                        return;
                    }
                    say(`UNDO — ${n - 1} room edit(s) remain`);
                    render();
                },
            }],
            lifetime: setRoomLt,
            say: sayNow,
            offRoom: () => 'that point is outside the room — the cell you name is the cell '
                + 'that gets edited, so a click past the edge REFUSES rather than clamping '
                + 'to the last one',
            onChange: ({ result }) => { sayPocket(setRoomSess.record(), result); setUi?.render(); render(); },
            // ⛓ MAZE LINK WIRES (step 3) — the open room's token wires.
            shapes: linkOverlay,
        });
        // ⛓ lab-maze-refused-rooms-fix (⚖ design-11 condition 1) — a room whose access the block-world search cannot
        //   count (a Dark Shield gate) opens and edits, and the lab SAYS it does not analyse its access.
        const countedNote = countedRequirementsNote(world);
        opening.roomOpened(index);
        say(viewOnly
            ? `OPENED room ${index} ("${entry?.entry_id}") VIEW-ONLY — ${viewOnly}`
            : `OPENED room ${index} ("${entry?.entry_id}") — paint on the canvas, then press `
                + 'CLOSE to fold every edit into ONE `replace-room`' + (countedNote ? ` ${countedNote}` : ''));
        /**
         * ⛔ **THE PAGE RENDERS HERE, AND THE MOUNT'S OWN `render()` IS NOT THE
         * SAME ONE.** `editSetRowOpen` calls `openRoomAt` and then the MOUNT's
         * render — which repaints the strip and the identity line and knows
         * nothing about `#canvas`, the room palette or `window.__mazeLab`. A
         * page that waited for its next render would show an opened room on an
         * empty canvas.
         */
        render();
        return true;
    };

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE MAZE ROW'S `gridFor`, BOUND TO THE
     * WORLD'S MAZE PART.**
     *
     * ⛔ `compileRegionAtlas`'s maze row projects a region through the LIBRARY
     * ENTRY its `map_ref` indexes, and in a merged atlas the region ids are
     * NAMESPACED — so the resolver has to split the part off before it can
     * index anything, and a region belonging to the OTHER part answers `null`
     * (its sidecar is the flash builder's, not this row's). It is the same
     * recipe `seedlingDemo/worldChain.test.js` binds for node.
     */
    const worldCompileOptions = () => {
        const mz = (worldParts ?? []).find((p) => p.kind === 'region-library');
        if (!mz) return {};
        return {
            mazeProjection: {
                ...MAZE_CONDITION_DEPS,
                gridFor: (region) => {
                    if (partOfRegion(region.region_id) !== mz.id) return null;
                    const entry = setSession?.record().parts?.[mz.id]?.entries?.[region.map_ref];
                    return entry ? mazeGridFor(entry.payload, { room: region.region_id }) : null;
                },
            },
        };
    };

    /**
     * ⛓⛓⛓ **THE LIFTED MOUNT, OVER THE MAZE'S BINDINGS.** ⛔ Destroy-then-create,
     * and the reason is the one `setEditorView.js`'s own docblock records: a new
     * document REMOUNTS this panel, and a dead mount's listeners survive the
     * remount (they ride the ARM's lifetime, which has not been retired) — the
     * dead one then applies its ops to the OLD session and repaints the OLD
     * `<select>` over the live one ([[feedback_remounted_panel_keeps_old_listeners]]).
     */
    const remountSetEditor = () => {
        setUi?.destroy();
        setUi = null;
        /** ⛔ A NEW DOCUMENT TAKES THE OPEN ROOM WITH IT: the entry a room
         *  session was opened FROM does not survive a different library, and a
         *  session left standing would close into rooms it never came from.
         *  ⛓ EDITOR INTEGRATION W4 — and the FOREIGN one goes with it for the
         *  same reason, frame and all: its door would otherwise fold a room of
         *  the previous document into this one at whatever index it was told. */
        discardSetRoom();
        closeForeignRoom();
        if (!setSession || !setArmLt?.alive()) return;
        fillSetRoomSelect();
        setUi = mountSetEditor({
            lifetime: setArmLt,
            session: setSession,
            adapter: setAdapter,
            /**
             * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE DEPS ARE THE WORLD'S, KEYED BY
             * PART, AND `{}` IS NOT AN EMPTY DEFAULT HERE.**
             *
             * ⛔ The maze needs NOTHING injected to derive (its payloads carry
             * their own worlds), so this was `{}` and had been correct for two
             * slices. A WORLD's Seedling part needs `parseOel`, `tileSize`,
             * `tileTypeForPlacement` and its `atlas.game` — and `reportOver`
             * passes THIS object straight to `deriveAtlasOf`, so `{}` reached
             * `worldPartDescriptors`' carefully-built deps and outvoted them
             * (`d ?? deps` keeps `{}`, which is not nullish). The symptom was
             * the whole REPORT answering *"the atlas does not derive, so there
             * is nothing to compile"* — a page-only failure, because the node
             * rows hand the deps in directly and never go through the mount.
             */
            deps: heldWorld ? worldDeps : {},
            /**
             * ⛓⛓⛓ APWORLD EDITOR HUB, H4c — **THE REVERSE LINK, AND `bridge?.`
             * IS THE WHOLE STANDALONE ANSWER.** `available()` is asked on every
             * paint (the mount's own rule) because this page installs its bridge
             * ASYNCHRONOUSLY, after the first draw and only under `?iframeId=`
             * — a value captured at mount time would say "standalone" for every
             * hosted session there is.
             *
             * ⛓ THE PROVENANCE IS THIS PAGE'S WORD, and it names the ARM: the
             * SET arm holds a region LIBRARY and the WORLD arm a two-part
             * world, and the hub files what it opens under the door it came
             * through.
             */
            apworldEditor: {
                available: () => bridge?.connected === true,
                open: (rules, atlases = []) => bridge?.openInApworldEditor(rules,
                    heldWorld ? 'the maze lab (WORLD arm)' : 'the maze lab (SET arm)', atlases) === true,
            },
            // ⛓ B4: the maze lab's door (its stamped copy is what the rules name and what every door carries)
            compileRegionAtlas: mazeDoor.compileRegionAtlas,
            atlasAtDoor: mazeDoor.atlasAtDoor,
            validateRegionAtlas,
            atlasSchema: atlasSchema ?? undefined,
            /**
             * ⛓ THE BINDINGS ARE `mazeSetLab.js`'s — the SAME object
             * `setEditorView.test.js` drives in node, with the ONE thing it
             * stubs made real: `drawRoomStill` is `drawWorld` on the entry's
             * own world (§27.1 #2 measured that it reads no `window.`).
             *
             * ⛓⛓ EDITOR v3 E6b — **THE BLANK ROOM'S SIZE IS READ AT THE PRESS**,
             * off the page's own two inputs. ⛔ A thunk, not a value: a person
             * may retype the size between presses, and a number captured at
             * mount would mint the size the page had when it loaded.
             * ⛔ No `Number.isInteger` guard and no clamp here — `createWorld`
             * refuses a dimension below 2 by name and its sentence is what
             * `#editSetNote` prints (ONE authority; the `min="2"` on the inputs
             * is a hint to a person, not a check).
             */
            /**
             * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE WORLD'S BINDINGS, OR THE
             * MAZE'S.** ⛔ ONE branch, on the ONE test (`heldWorld`), and both
             * objects come out of `mazeSetLab.js` — the page chooses which
             * document it is editing and knows nothing else about either.
             */
            ...(heldWorld
                ? worldSetBindings({
                    parts: worldParts,
                    deps: worldDeps,
                    rulesSchema,
                    parseOel: parseOelLevel,
                    drawMazeStill: makeDrawRoomStill({ art: labPictures.art }),
                    mazeStillKey: labPictures.stillKey,
                    compileOptions: worldCompileOptions(),
                    gameName: heldWorld.name ?? 'World',
                })
                : mazeSetBindings({
                    rulesSchema,
                    exportDerivations: ensureExportRuns(),
                    openedForWorld: () => heldForWorld,
                    drawRoomStill: makeDrawRoomStill({ art: labPictures.art }),
                    stillKey: labPictures.stillKey,
                    blankSize: () => ({
                        width: Number($('editSetNewW').value),
                        height: Number($('editSetNewH').value),
                    }),
                })),
            /**
             * ⛓ MAZE WORLD MAP (step A) — **ON THE MAP, A MOUNT SENTENCE IS PAINTED WHEN IT IS SAID.** This page's
             * `say` only stores the message and `render()` paints it, and a map gesture (select, a DISCONNECT pick
             * and its preview, a refused CONNECT) re-renders the MOUNT but not the page, so its sentence would wait
             * for the next hover — measured: the status still read the previous Escape's line. ⛔ Map-only, so
             * the strip's status path is byte-for-byte what it was, but for a sentence the mount marks `now` (a refused
             * CLOSE, lab-maze-small-fixes): nothing renders the page after it.
             */
            say: (text, bad = false, { now = false } = {}) => {
                say(text, bad);
                if (now || setUi?.map()) {
                    $('status').textContent = message || '—';
                    $('status').className = messageBad ? 'bad' : 'ok';
                }
            },
            /**
             * ⛓⛓ §21.5's THREE RULES ARRIVE THROUGH THE MOUNT: it computes the
             * renumbering DECISION before the op and calls `discardRoom` /
             * `openRoomAt` itself, so a MOVE UP over an edited open room is
             * discarded loudly and a zero-op one is silently reopened on its new
             * index — the same code that does it on `watch.html`.
             */
            roomSession: setRoomSessionNow,
            openRoomAt: openSetRoomAt,
            discardRoom: discardSetRoom,
            download: setDownload,
            loadZip: () => loadJSZipBrowser({ src: frontendUrl('libs/jszip/jszip.min.js') }),
            /**
             * ⛔ THE PAGE'S OWN `render`, NOT THE MOUNT'S: the mount re-renders
             * itself on every applied op, and what this has to refresh is the
             * PAGE — `window.__mazeLab.set`, the canvas and the LOAD note.
             */
            /**
             * ⛔ THE PAGE'S OWN `render`, NOT THE MOUNT'S — and W4 adds the
             * DOOR's four `<select>`s to it, because a `connect` the strip's own
             * gesture landed moves the DERIVED exits (a displaced door's far
             * endpoint becomes unwired). ⛓ Here and not in `render()`: this
             * fires once per applied op, and `render()` fires on every hover.
             */
            onSetChange: ({ why } = {}) => {
                enableSetControls(); fillDoorSelects(); scheduleExport(); render(); libraryChanged(why);
            },
            /**
             * ⛓⛓ MAZE WORLD MAP (step A) — **THE MAP, FOR A LIBRARY; THE STRIP, FOR A WORLD.** One provider per
             * mount (`mazeSetMap.createMazeSetMap`), so its remembered positions die with the document they were
             * laid out for. ⛔ A WORLD gets none: its rooms are two substrates' documents and its crossings a third
             * list, and no reader of all three exists yet — `syncMapToggle` says so by name.
             */
            overviewMap: heldWorld ? null : createMazeSetMap(),
            overviewMapOn: !heldWorld && params.setView === 'map',
            doc: document,
        });
        syncMapToggle();
        enableSetControls();
        /** ⛓ EDITOR INTEGRATION W4 — the door's four `<select>`s are the PAGE's,
         *  filled after the mount for `fillSetRoomSelect`'s reason one control
         *  over: a `value` set on an empty `<select>` sets nothing. */
        fillDoorSelects();
        // ⛓ F7: a new document — the old one's checks are dropped, this one's hand rules are checked, S15 is wired.
        cancelHandFull();
        handDownloadNote = null;
        scheduleExport();
        installHandDownloadNote();
        /**
         * ⛔ AND THE PAGE'S READOUT IS REDRAWN AFTER THE MOUNT, not only before
         * it: `window.__mazeLab.set.mounted` and `selected` are facts about a
         * mount that did not exist a line ago, and a page whose readout learned
         * about them at the next press would report `mounted: false` to anything
         * that looked in between (C2 met the same shape from the other side).
         */
        render();
    };

    /**
     * ⛓ HOLD A VALIDATED LIBRARY. Takes the loader's OWN result shape, so both
     * doors (`parseRegionLibrary`, `loadServedLibrary`) arrive here unchanged.
     */
    const holdLibrary = (res, how) => {
        if (!res.ok) {
            pendingOriginal = null;
            pendingDestination = null;
            pendingFromEdit = false;
            setNote(`⛔ REFUSED — \`validateRegionLibrary\` says: ${res.errors.join(' · ')}`, true);
            return false;
        }
        /**
         * ⛓ EDITOR INTEGRATION W4 — **A LIBRARY REPLACES A HELD WORLD, and the
         * note says so.** The two are alternatives, never both: a world's parts
         * ARE its documents.
         */
        const droppedWorld = heldWorld;
        heldWorld = null;
        heldWorldDocs = null;
        worldNotes = [];
        heldLibrary = res.library;
        // ⛓ F2 — the host's original rides THIS load only; any other load drops the one held before
        heldOriginal = pendingOriginal;
        pendingOriginal = null;
        const sent = pendingDestination === null ? null : res.library.entries[0]?.payload;
        heldForWorld = sent ? { destination: pendingDestination, payload: structuredClone(sent) } : null;
        pendingDestination = null;
        heldFromEdit = pendingFromEdit;
        pendingFromEdit = false;
        setSource = how;
        try {
            openSetSession();
        } catch (e) {
            /**
             * ⛔ AN OVERLAY HELD FROM AN EARLIER LIBRARY MAY NOT FIT THIS ONE —
             * `setRecord` refuses by name (a link naming a room the new library
             * does not have). ⛓ The LIBRARY is kept and the OVERLAY is dropped,
             * because the rooms are the document a person just chose and the
             * overlay is the one that has gone stale; saying which is dropped is
             * the whole of the fix.
             */
            heldOverlay = null;
            openSetSession();
            remountSetEditor();
            setNote(`LOADED ${heldLibrary.library_id} (${how}) — ⚠ the OVERLAY held before it `
                + `was DROPPED: ${e.message}`, true);
            return true;
        }
        remountSetEditor();
        const otherWarnings = res.warnings.filter((w) => !w.includes(EXIT_POCKET_PREFIX));
        setNote(`LOADED ${heldLibrary.library_id} (${how}) — `
            + (droppedWorld
                ? '⚠ the WORLD held before it was DROPPED (a world\'s parts ARE its documents, '
                  + 'so a library beside one would be a third document nothing names) · '
                : '')
            + `${heldLibrary.entries.length} room(s)`
            + (heldOverlay
                ? `, overlay ${heldOverlay.overlay_id ?? '(unstamped)'}`
                : ', NO overlay (⚠ every LINK, every location and every authored rule lives '
                  + 'there — and for the maze the links ARE the graph, so the REPORT will '
                  + 'refuse the export until one arrives or you draw them here)')
            + (exitPocketNoteOf(res.warnings) ? ` · ${exitPocketNoteOf(res.warnings)}` : '')
            + (otherWarnings.length ? ` ⚠ ${otherWarnings.length} warning(s): ${otherWarnings[0]}`
                : ''), exitPocketNoteOf(res.warnings) !== '');
        return true;
    };

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — **HOLD A WORLD: ITS PARTS FIRST, THEN THE
     * DOCUMENT THAT BINDS THEM.**
     *
     * ⛔ **EACH PART GOES THROUGH ITS OWN VALIDATOR BEFORE THE WORLD IS ASKED
     * ANYTHING** — the level set through Seedling's, the region library through
     * the maze's — because a world that bound a malformed part would report the
     * failure as a WORLD problem, which is a true sentence about the wrong
     * subject. The world then binds them BY `doc_id` (`bindWorldParts`).
     *
     * ⛔ **A WORLD REPLACES THE HELD LIBRARY, LOUDLY.** Its parts ARE the
     * documents; a library left standing beside one would be a third document
     * the manifest does not name, and the strip would have no way to say which
     * of the two it was showing.
     */
    const holdWorld = ({ world, members, how }) => {
        const built = worldPartDescriptors({
            world,
            rulesSchema,
            mapDocument: world.world_id ?? 'world.json',
            tileSize: TILE_SIZE,
            parseOel: parseOelLevel,
            tileTypeForPlacement,
            substrateIdFor,
        });
        if (built.errors.length > 0) {
            setNote(`⛔ NOT LOADED — ${built.errors.join(' · ')}`, true);
            return false;
        }
        /** ⛓ EACH PART'S OWN DOOR, in the world's own declaration order. */
        const validated = [];
        const pocketNotes = [];
        for (const part of built.parts) {
            const member = members.find((m) => m.kind === part.kind);
            if (member === undefined) { validated.push(member); continue; }
            if (part.kind === 'region-library') {
                const res = parseForOpen(JSON.stringify(member.doc));
                pocketNotes.push(...(res.warnings ?? []));
                if (!res.ok) {
                    setNote(`⛔ NOT LOADED — part "${part.id}" is a REGION LIBRARY and `
                        + `\`validateRegionLibrary\` refuses it: ${res.errors.join(' · ')}`, true);
                    return false;
                }
                validated.push({ kind: part.kind, doc: res.library });
            } else {
                const res = validateLevelSet(member.doc);
                if (!res.ok) {
                    setNote(`⛔ NOT LOADED — part "${part.id}" is a LEVEL SET and `
                        + `\`validateLevelSet\` refuses it: ${res.errors.join(' · ')}`, true);
                    return false;
                }
                validated.push({ kind: part.kind, doc: member.doc });
            }
        }
        const bound = bindWorldParts({
            world,
            parts: built.parts,
            members: [...validated.filter(Boolean), ...members.filter((m) => m.kind === 'world')],
        });
        if (!bound.ok) {
            setNote(`⛔ NOT LOADED — ${bound.errors.join(' · ')}`, true);
            return false;
        }
        const previous = { heldWorld, heldWorldDocs, heldLibrary, heldOverlay, heldOriginal, heldForWorld };
        heldWorld = world;
        heldWorldDocs = bound.docs;
        heldLibrary = null;
        heldOverlay = null;
        heldOriginal = null; // ⛓ F2 — a world is another load: the original held beside a library goes
        heldForWorld = null;
        worldNotes = bound.notes;
        setSource = how;
        try {
            openSetSession();
        } catch (e) {
            /** ⛔ EVERY HELD DOCUMENT GOES BACK, not just the world: a refusal
             *  must leave the arm exactly as it found it, and the LIBRARY it was
             *  showing is part of that. */
            ({ heldWorld, heldWorldDocs, heldLibrary, heldOverlay, heldOriginal, heldForWorld } = previous);
            openSetSession();
            remountSetEditor();
            setNote(`⛔ NOT LOADED — this world does not open: ${e.message}`, true);
            return false;
        }
        remountSetEditor();
        const rooms = setRoomCount();
        setNote(`LOADED the world ${world.world_id ?? '(unstamped)'} (${how}) — `
            + `${built.parts.length} part(s) `
            + `${built.parts.map((p) => `"${p.id}" (${p.kind})`).join(' + ')}, `
            + `${rooms} room(s), ${(world.links ?? []).length} crossing(s)`
            + (previous.heldLibrary
                ? ' ⚠ the LIBRARY held before it was DROPPED: a world\'s parts ARE its documents'
                : '')
            + (bound.notes.length ? ` ⚠ ${bound.notes.join(' | ')}` : '')
            + (exitPocketNoteOf(pocketNotes) ? ` · ${exitPocketNoteOf(pocketNotes)}` : ''),
        exitPocketNoteOf(pocketNotes) !== '');
        return true;
    };

    /** ⛓ HOLD AN OVERLAY over the library already held. */
    const holdOverlay = (overlay, how) => {
        /**
         * ⛔ EDITOR INTEGRATION W4 — an overlay has NOTHING TO BE AN OVERLAY OF
         * under a world: a world IS the composite overlay and holds one per
         * PART, keyed by part, inside the world document itself.
         */
        if (heldWorld) {
            setNote('⛔ NOT LOADED — a WORLD is held, and a world IS the composite overlay: it '
                + 'carries ONE overlay per PART, keyed by part, inside the world document. A '
                + 'loose overlay names no part and there is nothing here for it to be an '
                + 'overlay OF. Load its BUNDLE, or load the region library on its own first.',
            true);
            return false;
        }
        if (!heldLibrary) {
            setNote('⛔ NOT LOADED — this is an OVERLAY and no LIBRARY is held. An overlay is '
                + 'keyed by ROOM INDEX into a library, so there is nothing for it to be an '
                + 'overlay OF until one is loaded. Load the library first.', true);
            return false;
        }
        const previous = heldOverlay;
        heldOverlay = overlay;
        try {
            openSetSession();
        } catch (e) {
            heldOverlay = previous;
            openSetSession();
            remountSetEditor();
            setNote(`⛔ NOT LOADED — this overlay does not fit \`${heldLibrary.library_id}\`: `
                + `${e.message}`, true);
            return false;
        }
        remountSetEditor();
        setNote(`LOADED an OVERLAY (${how}) — ${overlay.overlay_id ?? '(unstamped)'}, `
            + `${(overlay.links ?? []).length} link(s) over `
            + `${heldLibrary.entries.length} room(s)`);
        return true;
    };

    /**
     * ⛓⛓⛓ **THE ONE JSON DOOR.** `sniffSetDocument` says which document this is
     * — through `documentBundle.classifyDocument`, the SAME classifier the
     * bundle and Seedling's load box use — and a kind this arm does not load is
     * NAMED rather than called "not a library" (a true sentence about the wrong
     * subject).
     */
    const takeSetJson = (parsed, how, { fromHost = false } = {}) => {
        const sniff = sniffSetDocument(parsed);
        if (sniff.kind === 'library') return holdLibrary(parseForOpen(JSON.stringify(parsed), { fromHost }), how);
        if (sniff.kind === 'overlay') return holdOverlay(parsed, how);
        setNote(`⛔ NOT LOADED — ${sniff.why}`, true);
        return false;
    };

    /**
     * ⛓⛓ **A `.zip` BUNDLE CARRIES BOTH.** ⛔ The library is taken FIRST and the
     * overlay second, in that order and not the archive's: an overlay is keyed
     * by room INDEX into a library, so applying one before its rooms are held
     * would refuse for a reason that is about the ORDER rather than about the
     * documents. ⚠ `region-library` became a bundle member kind in this slice's
     * first commit; before it, `readBundle` reported the library in `notes` as
     * unclassifiable and this branch would have found nothing to take.
     */
    const takeSetBundle = async (bytes, how, { refused = () => false } = {}) => {
        const { members, notes } = await readBundle(bytes, {
            jszip: await loadJSZipBrowser({ src: frontendUrl('libs/jszip/jszip.min.js') }),
        });
        if (refused()) return false;
        const byKind = new Map(members.map((m) => [m.kind, m.doc]));
        /**
         * ⛓⛓⛓ EDITOR INTEGRATION W4 — **A BUNDLE CARRYING A `world` MEMBER IS
         * A WORLD, AND THE WORLD DECIDES.** ⛔ It is checked FIRST and not
         * merged with the library path: a world NAMES its parts, so which
         * documents this bundle's members are is the world's answer and not the
         * archive's — and a bundle carrying a world AND a stray overlay would
         * otherwise load the overlay over a library the world never declared.
         */
        if (byKind.has('world')) return holdWorld({ world: byKind.get('world'), members, how });
        const skipped = members.map((m) => m.kind)
            .filter((k) => k !== 'region-library' && k !== 'overlay');
        if (!byKind.has('region-library') && !byKind.has('overlay')) {
            setNote('⛔ NOTHING TO LOAD in this bundle — it carries '
                + `${members.map((m) => m.kind).join(', ') || 'no recognised member'} and this `
                + 'arm reads a REGION LIBRARY and its OVERLAY. '
                + (notes.length ? notes.join(' | ') : ''), true);
            return false;
        }
        let ok = true;
        if (byKind.has('region-library')) {
            ok = holdLibrary(parseForOpen(JSON.stringify(byKind.get('region-library'))), how);
        }
        if (ok && byKind.has('overlay')) ok = holdOverlay(byKind.get('overlay'), how);
        if (ok && skipped.length) {
            setNote(`${setLoadNote} · ⚠ the ${skipped.join(' and ')} member(s) were NOT loaded: `
                + 'this arm DERIVES both from the library and the overlay', setLoadBad);
        }
        return ok;
    };

    /**
     * ⛓ B4 — A VERSION FROM THE LIBRARY, through the doors a bundle takes: a WORLD (`set` is the world document, its
     * parts beside it named by their bundle kind) → `holdWorld`; a LIBRARY → `holdLibrary`, over its own overlay.
     */
    const takeLibraryVersion = ({ set, overlay = null, others = [] }) => {
        const how = 'Recent sets';
        if (set && typeof set === 'object' && set.parts && Array.isArray(set.links)) {
            return holdWorld({
                world: set,
                members: [{ kind: 'world', doc: set }, ...others.map((o) => ({ kind: o.role, doc: o.doc }))],
                how,
            });
        }
        heldOverlay = overlay;
        const ok = holdLibrary(parseForOpen(JSON.stringify(set)), how);
        if (ok && overlay && heldOverlay !== overlay) return holdOverlay(overlay, how);
        return ok;
    };

    /** The unwritten edits of a room the person opened here: this page's own, or a world's Seedling room in the frame. */
    const ownRoomEdits = () => (setRoomSessionNow()?.ops ?? 0)
        + (foreignRoom === null ? 0 : framedRoomEdits(foreignRoom.transport.iframe));

    /** ⛓ The sentence about that room once it is gone from its set or world, with edits; else null. */
    const ownRoomGone = () => setRoomGoneNow() ?? (foreignRoom === null ? null : foreignGoneNow());

    /** ⚖ the maintainer 2026-12-21 — nor over a room that is open with edits. Asked before anything is saved or replaced. */
    const loadRefusedOverEdits = () => {
        if (ownRoomEdits() === 0) return false;
        const gone = ownRoomGone();
        const why = gone === null ? LOAD_OVER_EDITS_TEXT : overGoneText('set', gone);
        setNote(why, true);
        // ⛓ The lab panel's sentence for a removed room points at the STATUS LINE
        if (gone !== null) say(why, true);
        render();
        return true;
    };

    /** ⛓ F8 (⚖ the maintainer 2026-12-23) — nor over a lock's changed rule, in a room without other edits. */
    const loadRefusedOverRuleLock = () => {
        if (!ruleLockWaits()) return false;
        setNote(RULE_LOCK_FORM_TEXTS.unsaved, true);
        return refusedOverRuleLock();
    };

    /** ⚖ the maintainer 2026-12-20 — a host's room replaces a changed set only once that set is in the library. */
    const keepOwnWork = async () => {
        const safe = await keepUntilSaved({
            unsaved: unsavedSet,
            keep: async (record) => (await withLibrary())?.keep(record) ?? false,
        });
        if (safe) return undefined;
        say(SET_NOT_KEPT_TEXT, true);
        render();
        return { refused: REFUSED_UNSAVED_WORK };
    };

    /**
     * ⚖ the maintainer 2026-12-20 — **THIS PAGE'S OWN LOAD BUTTONS DO NOTHING WHILE ANOTHER PANEL WAITS FOR A ROOM**, and
     * say so. ⚠ Asked at the press AND again when a fetched, unpacked or picked document arrives: the host's room may
     * have opened in between. ⛔ Never asked for the HOST's own document (`loadFromHost`).
     */
    const loadRefusedWhileOpen = () => {
        if (!opening.waits()) return loadRefusedOverEdits() || loadRefusedOverRuleLock();
        const index = opening.waitingRoom();
        const entry = setSession?.record().library?.entries?.[index];
        setNote(setRoomGoneNow() ?? loadRefusedText(entry?.entry_id ?? `room ${index}`), true);
        render();
        return true;
    };

    /** ⛓ The paste box and the file input, through the ONE door above. */
    const loadSetFromBox = async () => {
        if (loadRefusedWhileOpen()) return;
        await ensureSetSchemas();
        if (loadRefusedWhileOpen()) return;
        let parsed;
        try {
            parsed = JSON.parse($('labSetText').value);
        } catch (e) {
            setNote(`⛔ NOT LOADED — this is not JSON (${e.message}). A \`.zip\` BUNDLE has to `
                + 'arrive through Upload: a zip is bytes and this box is text.', true);
            render();
            return;
        }
        takeSetJson(parsed, 'paste');
        render();
    };

    /**
     * ⛓⛓ **THE SERVED PACKS, FILTERED TO WHAT THIS ARM CAN OPEN.**
     * `mazeLibraryRows` drops the bounce and runner packs by their OWN declared
     * `substrates` — offering them would be a picker whose rows refuse on the
     * press, because `deserializeMazeWorld` has nothing to do with a bounce
     * zone's payload.
     */
    const fillLibraryPick = () => {
        const sel = $('labLibraryPick');
        if (!sel) return;
        sel.innerHTML = '';
        for (const row of servedRows ?? []) {
            sel.appendChild(new Option(row.label, row.file));
        }
        sel.disabled = (servedRows ?? []).length === 0;
    };

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — THE CROSS-PART DOOR
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛓⛓ **THE DERIVED EXITS, CACHED ON THE RECORD OBJECT.**
     *
     * ⛔ A `WeakMap` KEYED ON THE RECORD, which is `linksIndexOf`'s trick and is
     * safe for its reason: every op rebuilds the record (copy-on-write, so a
     * refusal leaves the caller's untouched), so an edited world is a DIFFERENT
     * object and misses the cache. There is no invalidation to get wrong.
     * ⛔ AND IT IS WHY THIS IS NOT DONE IN `render()`: deriving a merged atlas
     * is two derivations plus a merge, and `render` runs on every HOVER.
     */
    const doorRowsCache = new WeakMap();
    /**
     * ⛓⛓⛓ **THE PREVIEW THE NOTE IS SHOWING, HELD — NOT RE-DERIVED FOR THE
     * READOUT.** ⛔ Two reasons, and the second is the one that matters: a
     * preview is a full merged-atlas derivation and `render()` runs on every
     * HOVER, so deriving it there would put two derivations on the mouse path;
     * and a readout that ran its OWN would be a second authority whose answer
     * could differ from the sentence on screen. This is written where the note
     * is written, and read where the readout is read.
     */
    let doorPreview = null;
    const doorRows = () => {
        if (!heldWorld || !setSession) return null;
        const record = setSession.record();
        if (!doorRowsCache.has(record)) {
            doorRowsCache.set(record, worldDoorRows(record, worldParts, worldDeps));
        }
        return doorRowsCache.get(record);
    };

    /** ⛓ The endpoint a pair of `<select>`s names, in the WORLD's own words. */
    const doorEndpoint = (roomId, exitId) => {
        const rows = doorRows();
        if (!rows?.ok) return null;
        const room = rows.rows[Number($(roomId)?.value)];
        const exit = $(exitId)?.value ?? '';
        if (!room || exit === '') return null;
        return { part: room.part, room: room.local, exit, global: room.index };
    };

    const doorOneWay = () => {
        const v = $('labDoorOneWay')?.value ?? '';
        return v === '' ? null : v === '1';
    };

    /**
     * ⛓⛓ **THE PREVIEW IS THE DERIVATION'S OWN ANSWER**, not a second model of
     * the displacement rule — W2 shipped that rule's first spelling with a
     * defect precisely because *"only connections whose two endpoints are in the
     * SAME part"* is easy to miss. The sentence a reader gets before the press
     * is the sentence they get after it.
     */
    const renderDoorNote = () => {
        const note = $('labDoorNote');
        if (!note) return;
        const rows = doorRows();
        if (!rows) { note.textContent = ''; return; }
        if (!rows.ok) { note.textContent = `⛔ ${rows.why}`; note.className = 'note bad'; return; }
        const from = doorEndpoint('labDoorFromRoom', 'labDoorFromExit');
        const to = doorEndpoint('labDoorToRoom', 'labDoorToExit');
        const built = worldDoorOp(from, to, doorOneWay());
        doorPreview = { from, to, one_way: doorOneWay(), ...built, displaced: null };
        if (!built.ok) {
            note.textContent = built.why;
            note.className = 'note bad';
            return;
        }
        const preview = worldDoorPreview(setSession.record(), worldParts, worldDeps, built.op);
        doorPreview = { ...doorPreview, displaced: preview.displaced ?? null, previewWhy: preview.why ?? null };
        if (!preview.ok) {
            note.textContent = `⛔ this crossing would be REFUSED — ${preview.why}`;
            note.className = 'note bad';
            return;
        }
        note.textContent = `a CROSSING (object endpoints, `
            + `${built.op.one_way ? 'ONE-WAY' : 'TWO-WAY'}): `
            + `${from.part}/${from.room}/${from.exit} → ${to.part}/${to.room}/${to.exit}`
            + (preview.displaced.length
                ? ` · ⚠ it would DISPLACE ${preview.displaced.length} part-internal `
                  + `connection(s): ${preview.displaced.map((d) => `${d.region}/${d.exit} `
                      + `(was → ${d.was.join('/')})`).join(', ')} — a generated Seedling set has `
                  + 'NO spare exit, so a crossing takes over a door that already leads somewhere '
                  + 'and the far endpoint becomes UNWIRED'
                : ' · it displaces nothing');
        note.className = 'note';
    };

    const fillDoorSelects = () => {
        const rows = doorRows();
        const box = $('labWorldDoorBox');
        if (box) box.hidden = !heldWorld;
        if (!rows?.ok) return;
        for (const [roomId, exitId] of [
            ['labDoorFromRoom', 'labDoorFromExit'], ['labDoorToRoom', 'labDoorToExit'],
        ]) {
            const roomSel = $(roomId);
            const exitSel = $(exitId);
            if (!roomSel || !exitSel) continue;
            const keepRoom = roomSel.value;
            roomSel.innerHTML = '';
            for (const row of rows.rows) {
                roomSel.appendChild(new Option(
                    `${row.index} [${row.part}] ${row.name || ''}`.trim(), String(row.index),
                ));
            }
            if (keepRoom !== '' && Number(keepRoom) < rows.rows.length) roomSel.value = keepRoom;
            const row = rows.rows[Number(roomSel.value)] ?? rows.rows[0];
            const keepExit = exitSel.value;
            exitSel.innerHTML = '';
            for (const exit of row?.exits ?? []) exitSel.appendChild(new Option(exit, exit));
            /** ⛓ A room the derivation DROPPED says so, rather than offering an
             *  empty list that reads as "this room has no doors". */
            exitSel.disabled = (row?.exits ?? []).length === 0;
            if (keepExit !== '' && (row?.exits ?? []).includes(keepExit)) exitSel.value = keepExit;
        }
        renderDoorNote();
    };

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE ALL-MAZE `rules.json` (M2).**
     *
     * ⛔ The `mazeProjection` handed in must answer `gridFor` for EVERY region,
     * because the compiler's built-in maze row now sees both parts: the maze
     * part's grid is its entry's payload and the Seedling part's is built from
     * its ROOM RECORDS through `seedlingMazeProjectionDeps` (W2 §8.7 measured
     * that `roomsOfSet` produces exactly the shape a map document's `levels[]`
     * carry, so no new function is needed). ⛓ The CONDITION vocabulary is the
     * maze's for the maze regions and Seedling's analyzer options for the
     * Seedling ones; they are merged with Seedling's LAST, because a Seedling
     * region's conditions are the ones a maze condition key cannot answer.
     */
    const allMazeProjection = () => {
        const seedPart = (worldParts ?? []).find((p) => p.kind === 'level-set');
        const mzPart = (worldParts ?? []).find((p) => p.kind === 'region-library');
        const record = setSession.record();
        const seedDeps = seedPart
            ? seedlingMazeProjectionDeps({
                mapDoc: { levels: roomsOfSet(record.parts[seedPart.id], parseOelLevel) },
                gameConfig: {},
            })
            : null;
        const mzGridFor = (region) => {
            const entry = record.parts?.[mzPart?.id]?.entries?.[region.map_ref];
            return entry ? mazeGridFor(entry.payload, { room: region.region_id }) : null;
        };
        return {
            ...MAZE_CONDITION_DEPS,
            ...(seedDeps ?? {}),
            gridFor: (region) => (partOfRegion(region.region_id) === mzPart?.id
                ? mzGridFor(region)
                : (seedDeps?.gridFor(region) ?? null)),
        };
    };

    const downloadAllMazeRules = () => {
        if (!heldWorld || !setSession) return;
        let out;
        try {
            out = worldAllMazeRulesJson(setSession, worldDeps, {
                parts: worldParts,
                // ⛓ the maze lab's door: the all-maze rules name `maze-lab-<8 hex>`, as every other door does
                compileRegionAtlas: mazeDoor.compileRegionAtlas,
                mazeProjection: allMazeProjection(),
                gameName: `${heldWorld.name ?? 'World'} (all-maze)`,
            });
        } catch (e) {
            setNote(`⛔ NOT DOWNLOADED — the all-maze projection REFUSED: ${e.message}`, true);
            render();
            return;
        }
        const errors = rulesJsonSchemaErrors(out.rules, rulesSchema ?? undefined);
        if (rulesSchema && errors.length > 0) {
            setNote(`⛔ NOT DOWNLOADED — the all-maze \`rules.json\` does not validate `
                + `(${errors.length} error(s)): ${errors.slice(0, 2).join(' · ')}`, true);
            render();
            return;
        }
        const text = stringifyRulesJson(out.rules, { indent: 2 });
        setDownload('rules.json', text, 'application/json');
        /** ⛓ …AND WHAT IT WROTE IS READABLE — the document AND the exact bytes,
         *  so a row can ask node whether they are the writer's own. */
        window.__editorWorldAllMazeOut = out.rules;
        window.__editorWorldAllMazeBytes = text;
        window.__editorWorldAllMazeReport = out.report;
        /**
         * ⛓⛓⛓ **AND THE PROJECTION'S OWN NOTES ARE PRINTED, NOT JUST ITS
         * COUNTS** ([[reference_seedling_arc_traps]] 844, W5's recon). A maze
         * tile IS a crossing, so one tile can only be ONE door — and a
         * generated Seedling set lands each arrival ON the destination's
         * return door, which is safe in the real engine and an
         * `exit_tile_collision` here. ⛔ The AP graph is untouched when that
         * happens, so `substrates {maze: N}` and *"every region reachable"* are
         * both TRUE while the player is stuck: a download that reported only
         * the counts would be a true sentence about the wrong subject.
         */
        const mazeNotes = out.report.maze_notes ?? [];
        window.__editorWorldAllMazeNotes = mazeNotes;
        setNote(`DOWNLOADED the ALL-MAZE rules.json — substrates `
            + `${JSON.stringify(out.report.substrates)}, ${out.report.ap_regions} AP region(s), `
            + `${out.report.exits} exit(s), ${out.report.locations} location(s)`
            + (mazeNotes.length
                ? ` · ⚠ the PROJECTION reported ${mazeNotes.length} note(s), and they are `
                  + 'where an `exit_tile_collision` shows up — the AP graph stays valid when '
                  + `one happens: ${mazeNotes.slice(0, 3).map((n) => n.kind ?? String(n)).join(', ')}`
                : ' · the projection reported NO notes')
            + `. ⛓ This is the `
            + 'PLAYABLE one: a mixed world does not play in the app yet (a door OUT of a '
            + 'Seedling room is the game\'s own synchronous level change — M1 is an AS3 slice), '
            + 'and every region here compiles through the maze projection the player and the '
            + 'bots already walk.');
        render();
    };

    const applyDoorOp = (built) => {
        if (!built.ok) { say(built.why, true); renderDoorNote(); return; }
        const result = setSession.apply(built.op);
        if (!result.ok) {
            say(`⛔ REFUSED — ${result.description}`, true);
        } else {
            /**
             * ⛓ AND THE DISPLACEMENT IS NAMED AFTER, off the derivation that
             * actually ran — the same reader, the same sentence, one press later.
             */
            const after = worldDoorRows(setSession.record(), worldParts, worldDeps);
            say(`${result.description}${after.ok ? '' : ` ⚠ ${after.why}`}`);
        }
        setUi?.render();
        fillDoorSelects();
        render();
    };

    /**
     * ⛓ THE SET ARM'S OWN PANE — the LOAD box's note and the served picker.
     * ⛔ It does NOT drive the set editor's own render: that mount owns its
     * strip, its forms and its report and re-renders itself on every applied op
     * (`onChange`), and a page that repainted it from here would redraw the
     * whole strip on every hover.
     */
    const renderSetPanel = () => {
        const note = $('labSetLoadNote');
        if (note) {
            note.textContent = setLoadNote || '— nothing loaded yet';
            note.className = setLoadBad ? 'note bad' : 'note';
        }
        fillLibraryPick();
        enableSetControls();
        renderSetRoomBox();
        if (setRoomSess === null || heldWorld || heldFromEdit) renderHandRuleBox(); // ⛓ F7: hidden with no maze room open
        renderHandRulesList(); // ⛓ F7
        /** ⛓ EDITOR INTEGRATION W4 — the door box exists only under a WORLD, and
         *  its selects are refilled here because a `connect` moves the derived
         *  exits (a displaced door's far endpoint becomes unwired). */
        const doorBox = $('labWorldDoorBox');
        if (doorBox) doorBox.hidden = !heldWorld;
        /** ⛓ …and the ALL-MAZE download, for the same reason: under a plain
         *  region library every region already IS `maze`, so a second identical
         *  button would be a second answer to one question. */
        const allMaze = $('labDownloadAllMaze');
        if (allMaze) allMaze.hidden = !heldWorld;
    };

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓ F7 lab-maze-hand-rules — THE HAND RULE TOOL, THE HAND RULES LIST, THE CHECK
     * ══════════════════════════════════════════════════════════════════ */

    const HAND_WORKER_URL = () => new URL('./mazeHandRuleWorker.js', import.meta.url);

    function resetHandTool() {
        handTool.armed = false;
        handTool.room = null;
        handTool.draft = null;
        handTool.isNew = false;
        handTool.editor = null;
        handTool.refusal = null;
        handTool.key = null;
    }

    /** The payload of SET room `room` (a plain region library only: a WORLD's hand rules are not this tool's). */
    const handPayloadOf = (room) => (heldWorld || !setSession || room === null ? null
        : setSession.record()?.library?.entries?.[room]?.payload ?? null);

    /** ⛓ F8: the open room's hand rules (they are the set's; an edit of the room does not touch them). */
    const openHandRules = () => handRulesOf(handPayloadOf(setRoomNow()));

    /** ⛓ lab-maze-export-worker: the page's export runs (one warm worker), made once, on the first SET-arm mount. */
    function ensureExportRuns() {
        exportRuns ??= createExportDerivations({
            workerUrl: new URL('./mazeExportWorker.js', import.meta.url),
            onSettled: exportSettled,
            onProgress: showExportProgress,
        });
        return exportRuns;
    }

    /**
     * ⛓ The progress line (⚖ the maintainer 5ba9428d): written from the worker's posts and once a second while a run
     * goes (the seconds keep moving through a long single step). Touches only its own span — no render, no focus.
     */
    let progressTimer = null;
    function showExportProgress() {
        const span = $('editSetExportProgress');
        const now = params.source === SOURCES.SET ? exportRuns?.progress() : null;
        const text = now ? exportProgressText(now.progress, now.seconds) : '';
        if (span) {
            span.textContent = text;
            span.hidden = text === '';
        }
        if (now && progressTimer === null) {
            progressTimer = setTimeout(() => { progressTimer = null; showExportProgress(); }, 1000);
        }
    }

    /** ⛓ REPORT again (counted: `autoReports` in the readout), as its button does (the mount's own `runReport` + `render`), without a set-change event. */
    let autoReports = 0;
    const rerunReport = () => {
        if (!setUi) return;
        autoReports += 1;
        setUi.runReport();
        setUi.render();
    };

    /** Does the visible REPORT show the export still being worked out? */
    const reportIsPending = () => (setUi?.report()?.rows ?? [])
        .some((r) => r.kind === 'compile' && r.text === EXPORT_PENDING_TEXT);

    /** ⛓ The hand badges, off the export run's result for the held record (the SAME run the report reads). */
    function syncHandFromExport() {
        const record = handCheck.record;
        const any = (record?.library?.entries ?? []).some((e) => handRulesOf(e?.payload).length > 0);
        if (!record || !exportRuns || !any) {
            handCheck.result = null;
            handCheck.checking = false;
            handCheck.error = null;
            return;
        }
        const status = exportRuns.statusOf(record);
        handCheck.checking = status === 'running' || status === 'none';
        handCheck.error = status === 'failed' ? exportRuns.failureOf(record) : null;
        handCheck.result = status === 'done' ? handRuleVerdictsOfResult(exportRuns.peek(record)) : null;
    }

    /**
     * ⛓ EVERY CHANGE OF THE SET RECORD starts its export run (a newer record terminates an older run). The hand-rule
     * badges and the REPORT both read that run: one derivation per change, never two.
     */
    function scheduleExport() {
        const record = !heldWorld && setSession ? setSession.record() : null;
        if (record === handCheck.record) return;
        handCheck.record = record;
        if (record && !heldWorld) ensureExportRuns().request(record);
        syncHandFromExport();
    }

    /**
     * ⛓ A run settled. For the held record: the badges follow, and a REPORT that showed "working out" is run again so the
     * reader sees the finished report (lab-18 note 2: the re-run writes only the report box; no focus, no scroll).
     */
    function exportSettled({ key, status }) {
        const record = handCheck.record;
        if (!record || !exportRuns || exportRuns.keyOf(record) !== key) return;
        syncHandFromExport();
        if (status !== 'cancelled' && reportIsPending()) rerunReport();
        render();
    }

    /** ⛓ Cancel (⚖ 49d38b7b line 3): the worker is terminated; the REPORT says "Stopped" once (line 4). */
    function cancelExport() {
        if (!exportRuns?.cancel()) return;
        syncHandFromExport();
        if (reportIsPending()) rerunReport();
        render();
    }

    const cancelHandFull = () => {
        for (const run of handFull.values()) run.cancel();
        handFull.clear();
    };

    /** After a hand-rule write: the mount's strip, the check, the library's save point (a `replace-room` = a close). */
    const afterHandWrite = () => {
        setUi?.render();
        enableSetControls();
        scheduleExport();
        render();
        libraryChanged('close');
    };

    /** Why the open room cannot take a hand rule now, or null. */
    const handRoomRefusal = () => {
        const goneText = setRoomGoneNow();
        if (goneText) return goneText;
        const payload = handPayloadOf(setRoomNow());
        if (!payload) return 'the hand rule tool works only on a room in a Lab set, not on a whole world';
        if (payload.level !== undefined) return HAND_RULE_SEEDLING_REFUSAL;
        const n = setRoomSess?.ops().length ?? 0;
        if (n > 0) {
            // a hand rule covers the records of the room as the SET holds it, so the room's own edits close first
            return `room ${setRoomIndex} has ${n} unsaved edit(s): close the room and open it again before adding a hand rule.`;
        }
        return null;
    };

    function handClickAt(x, y) {
        const why = handRoomRefusal();
        if (why) {
            handTool.refusal = why;
            say(why, true);
            render();
            return;
        }
        const got = handRuleDraftAt(handPayloadOf(setRoomNow()), x, y);
        if (got.refusal) {
            handTool.refusal = got.refusal;
            say(got.refusal, true);
            render();
            return;
        }
        handTool.room = setRoomIndex;
        handTool.draft = got.draft;
        handTool.isNew = got.isNew;
        handTool.editor = null;
        handTool.refusal = null;
        say(`${got.isNew ? 'NEW' : 'EDITING'} hand rule "${got.draft.id}" at (${x},${y}) — covers `
            + `${got.draft.covers.map((c) => JSON.stringify(c)).join(', ')}; type what crossing it needs, then Save`);
        render();
    }

    const writeHandPayload = (room, payload, what) => {
        const res = setSession.apply({ op: 'replace-room', room, payload });
        if (!res.ok) {
            say(`⛔ ${what} NOT written — ${res.description}`, true);
            render();
            return false;
        }
        afterHandWrite();
        return true;
    };

    const saveHandRule = () => {
        const why = handRoomRefusal();
        if (why || !handTool.draft || handTool.room !== setRoomIndex) {
            if (why) say(why, true);
            render();
            return;
        }
        const next = withHandRule(handPayloadOf(handTool.room), handTool.draft);
        const errors = handRuleShapeErrors(next);
        if (errors.length > 0) {
            say(`⛔ hand rule "${handTool.draft.id}" NOT saved — ${errors.join('; ')}`, true);
            render();
            return;
        }
        if (writeHandPayload(handTool.room, next, `hand rule "${handTool.draft.id}"`)) {
            handTool.isNew = false;
            handTool.key = null;
            say(`hand rule "${handTool.draft.id}" saved in room ${handTool.room} — checking it against the room`);
            render();
        }
    };

    const deleteHandRule = () => {
        if (!handTool.draft || handTool.isNew || setRoomNow() === null || handTool.room !== setRoomIndex) return;
        const { id } = handTool.draft;
        if (writeHandPayload(handTool.room, withoutHandRule(handPayloadOf(handTool.room), id), `deleting hand rule "${id}"`)) {
            handTool.draft = null;
            handTool.editor = null;
            handTool.key = null;
            say(`hand rule "${id}" deleted from room ${setRoomIndex}`);
            render();
        }
    };

    /** The list rows, off the latest check. */
    const handRowsNow = () => (heldWorld || !setSession ? []
        : handRuleRowsOf(setSession.record()?.library?.entries, handCheck.result));
    const handBadgeFor = (row) => handRuleBadgeOf(row, { checking: handCheck.checking || handFull.has(row?.room) });

    /**
     * ⛓ FULL CHECK (S16): the hand-rule worker with `{ignoreStamps: true}` (the export has no clock). Its room's verdict is
     * STAMPED into the room (`stampHandRules`, ONE `replace-room`), so the export trusts it (`trustedStampOf`) while the
     * room is unchanged. ⛔ A room that changed while the check ran is not stamped (its key no longer matches).
     * ⛓ lab-and-or-args: the room is stamped as the export reads it (`partsAsChildren`), or the export would never trust it.
     */
    const fullCheck = (room) => {
        if (handFull.has(room) || heldWorld || !setSession) return;
        const record = setSession.record();
        const payload = partsAsChildren(handPayloadOf(room));
        if (!payload) return;
        const key = handRuleStampKey(payload);
        const run = runHandRuleCheck(record, FULL_CHECK_OPTIONS, { workerUrl: HAND_WORKER_URL() });
        handFull.set(room, run);
        say(`Full check of room ${room} started — ${FULL_CHECK_HINT}`);
        render();
        run.promise.then((answer) => {
            if (handFull.get(room) !== run || answer?.cancelled) return;
            handFull.delete(room);
            const verdict = answer?.error || answer?.refused ? null : roomVerdictOf(answer, room);
            const now = partsAsChildren(handPayloadOf(room));
            if (answer?.error || answer?.refused) {
                say(`⛔ Full check of room ${room}: ${answer.error ?? `the export refuses this set — ${answer.refused}`}`, true);
            } else if (!verdict || !now || handRuleStampKey(now) !== key) {
                say(`Full check of room ${room} finished, NOT stamped: ${!verdict ? 'the export used none of its hand rules'
                    : 'the room changed while it ran'}`, true);
            } else if (writeHandPayload(room, stampHandRules(now, verdict), `the Full check stamp of room ${room}`)) {
                say(`Full check of room ${room}: ${verdict.verdict}${verdict.reason ? ` (${verdict.reason})` : ''} — stamped`);
            }
            handListKey = null;
            render();
        });
    };

    /**
     * ⛓ The tool's box, beside the F3 tools (its OWN box: `#labSetFeatureTools` is enumerated by F3's rows). ⛔ Rebuilt
     * only when what it shows changes: `render()` runs on every hover, and a rebuilt rule editor would lose its input.
     */
    const renderHandRuleBox = () => {
        const box = $('labSetHandRuleTool');
        if (!box) return;
        const show = setRoomSess !== null && !heldWorld && !heldFromEdit;
        box.hidden = !show;
        if (!show) {
            handTool.armed = false; // ⛔ a tool nobody sees never takes a click
            box.textContent = '';
            handTool.key = null;
            return;
        }
        const row = handTool.draft && !handTool.isNew
            ? handRowsNow().find((r) => r.room === handTool.room && r.id === handTool.draft.id) ?? null : null;
        const badge = row ? handBadgeFor(row) : { text: null, title: '' };
        const key = JSON.stringify([handTool.armed, handTool.refusal, handTool.room, handTool.draft?.id ?? null, handTool.isNew]);
        if (key === handTool.key) {
            const b = box.querySelector('[data-handrule="badge"]');
            if (b) { b.textContent = badge.text ?? ''; b.title = badge.title; }
            return;
        }
        handTool.key = key;
        box.textContent = '';
        const arm = el('button', 'paletteBtn', `✎ ${HAND_RULE_TOOL_LABEL}`);
        arm.dataset.handrule = 'arm';
        arm.title = HAND_RULE_TOOL_HINT;
        if (handTool.armed) arm.classList.add('armed');
        lifetimes.current().on(arm, 'click', () => {
            const payload = handPayloadOf(setRoomNow());
            if (payload?.level !== undefined) {
                handTool.armed = false;
                handTool.refusal = HAND_RULE_SEEDLING_REFUSAL;
                say(HAND_RULE_SEEDLING_REFUSAL, true);
                render();
                return;
            }
            handTool.armed = !handTool.armed;
            handTool.refusal = null;
            if (handTool.armed) setFeature.arm(null);
            say(handTool.armed ? `palette: ${HAND_RULE_TOOL_LABEL} — ${HAND_RULE_TOOL_HINT}` : `${HAND_RULE_TOOL_LABEL} disarmed`);
            render();
        });
        box.appendChild(arm);
        const hint = el('span', 'note', HAND_RULE_TOOL_HINT);
        hint.dataset.handrule = 'hint';
        box.appendChild(hint);
        if (handTool.refusal) {
            const r = el('div', 'note bad', handTool.refusal);
            r.dataset.handrule = 'refusal';
            box.appendChild(r);
        }
        const d = handTool.draft;
        if (!d || handTool.room !== setRoomIndex) return;
        const form = el('div', 'line', '');
        form.dataset.handrule = 'form';
        form.appendChild(el('span', 'note', `hand rule "${d.id}" at (${d.at.x},${d.at.y}) — covers `
            + `${d.covers.map((c) => JSON.stringify(c)).join(', ')}${handTool.isNew ? ' (not saved yet)' : ''} `));
        const b = el('span', 'note', badge.text ?? '');
        b.dataset.handrule = 'badge';
        b.title = badge.title;
        form.appendChild(b);
        const side = document.createElement('label');
        side.textContent = `${HAND_RULE_SIDE_LABEL} `;
        const sel = document.createElement('select');
        sel.dataset.handrule = 'side';
        HAND_RULE_SIDE_CHOICES.forEach((c, i) => {
            const o = document.createElement('option');
            o.value = String(i);
            o.textContent = c.label;
            sel.appendChild(o);
        });
        sel.value = String(Math.max(0, HAND_RULE_SIDE_CHOICES.findIndex((c) => c.value === (d.opens_from ?? null))));
        lifetimes.current().on(sel, 'change', () => { d.opens_from = HAND_RULE_SIDE_CHOICES[Number(sel.value)]?.value ?? null; });
        side.appendChild(sel);
        form.appendChild(side);
        // ⛓ The rule, in the APWorld editor's own rule tree, offering only the hand-rule kinds (monotone).
        handTool.editor ??= new RuleTreeEditor(d, 'rule', {}, { ruleTypes: HAND_RULE_KINDS });
        const ruleBox = document.createElement('div');
        ruleBox.dataset.handrule = 'rule';
        ruleBox.appendChild(handTool.editor.getRootElement());
        form.appendChild(ruleBox);
        const save = el('button', 'toolBtn', 'Save hand rule');
        save.dataset.handrule = 'save';
        lifetimes.current().on(save, 'click', saveHandRule);
        form.appendChild(save);
        if (!handTool.isNew) {
            const del = el('button', 'toolBtn', 'Delete hand rule');
            del.dataset.handrule = 'delete';
            lifetimes.current().on(del, 'click', deleteHandRule);
            form.appendChild(del);
        }
        box.appendChild(form);
    };

    /** ⛓ S16: the Hand rules list — one row per hand rule in the set, with its badge, its reason and a Full check. */
    const renderHandRulesList = () => {
        const dl = $('labHandRuleDownloadNote');
        if (dl) dl.textContent = handDownloadNote ?? '';
        const box = $('labHandRules');
        if (!box) return;
        const show = !heldWorld && !!setSession;
        box.hidden = !show;
        if (!show) {
            box.textContent = '';
            handListKey = null;
            return;
        }
        const rows = handRowsNow();
        const key = JSON.stringify([rows, handCheck.checking, handCheck.error, handCheck.result?.refused ?? null, [...handFull.keys()]]);
        if (key === handListKey) return;
        handListKey = key;
        box.textContent = '';
        const head = el('div', 'line', '');
        head.appendChild(el('b', '', HAND_RULES_HEADING));
        head.appendChild(el('span', 'note', ` ${FULL_CHECK_HINT}`));
        box.appendChild(head);
        if (rows.length === 0) {
            box.appendChild(el('div', 'note', '— no hand rule in this set'));
            return;
        }
        const list = document.createElement('ul');
        for (const r of rows) {
            const li = document.createElement('li');
            li.dataset.handRuleRow = `${r.room}:${r.id}`;
            const badge = handBadgeFor(r);
            li.appendChild(el('span', '', `room ${r.room} ("${r.entry_id}") · ${r.id} · `));
            const b = el('span', '', badge.text ?? '—');
            b.dataset.handrule = 'badge';
            b.title = badge.title;
            li.appendChild(b);
            const reason = handRuleReasonText(r);
            if (reason) {
                const rs = el('span', 'note', ` · ${reason}`);
                rs.dataset.handrule = 'reason';
                li.appendChild(rs);
            }
            if (r.source === 'stamp') li.appendChild(el('span', 'note', ' · (Full check stamp)'));
            const btn = el('button', 'toolBtn', FULL_CHECK_LABEL);
            btn.dataset.handrule = 'full';
            btn.title = FULL_CHECK_HINT;
            btn.disabled = handFull.has(r.room);
            lifetimes.current().on(btn, 'click', () => fullCheck(r.room));
            li.appendChild(btn);
            list.appendChild(li);
        }
        box.appendChild(list);
        if (handCheck.error) box.appendChild(el('div', 'note bad', `⛔ ${handCheck.error}`));
        if (handCheck.result?.refused) {
            box.appendChild(el('div', 'note bad', `⛔ the export refuses this set, so its hand rules have no verdict — `
                + `${handCheck.result.refused}`));
        }
    };

    /**
     * ⛓ S15: AFTER a rules download (rules.json, or the bundle that carries it), the confirm names the hand rules the
     * downloaded rules carry that are LOOSER or unverified (`handRuleDownloadNote`, `null` at 0). ⛔ Never blocks it:
     * the note is written after the mount's own press ran. Read off the rules the press wrote (`provenance`).
     */
    const installHandDownloadNote = () => {
        if (!setArmLt?.alive() || handDownloadLt === setArmLt) return;
        handDownloadLt = setArmLt;
        const after = (read) => () => setTimeout(() => {
            handDownloadNote = heldWorld ? null : read();
            render();
        }, 0);
        const rulesBtn = $('editDownloadRules');
        const bundleBtn = $('editDownloadBundle');
        if (rulesBtn) {
            setArmLt.on(rulesBtn, 'click', after(() => {
                const out = window.__editorSetRulesOut;
                return out ? handRuleDownloadNote(provenanceHandRulesOf(out)) : null;
            }));
        }
        if (bundleBtn) {
            setArmLt.on(bundleBtn, 'click', after(() => {
                const rep = setUi?.report();
                return rep?.download?.rules?.allowed ? handRuleDownloadNote(provenanceHandRulesOf(rep.rules)) : null;
            }));
        }
    };

    /**
     * ⛓ The note above the frame. ⛔ While its room is gone from the world the note counts the room's edits, and an edit in the frame
     * tells this page nothing: so it is written again until the room is back or closed.
     */
    let foreignNoteTimer = null;
    const FOREIGN_NOTE_MS = 500;
    const renderForeignNote = () => {
        if (setRoomSess !== null || foreignRoom === null) return;
        const now = foreignNow();
        const text = foreignGoneNow() ?? `${foreignLabel()} (part `
            + `"${foreignRoom.part}"${now === null ? '' : `, room ${now.local} of it`}) is open in the `
            + `${foreignRoom.page} editor in the frame below — its palette, its tools and `
            + 'its `Ctrl+Z` are ITS page\'s, and its CLOSE is what folds the room back here '
            + 'as ONE `replace-room`. ⛔ A second room cannot be opened until it is closed.';
        const note = $('labSetRoomNote');
        if (note.textContent !== text) note.textContent = text;
        if (now !== null || foreignNoteTimer !== null) return;
        const again = lifetimes.current().guard('the note over a removed room', renderForeignNote);
        foreignNoteTimer = setTimeout(() => { foreignNoteTimer = null; again(); }, FOREIGN_NOTE_MS);
    };

    /**
     * ⛓⛓ **THE OPEN ROOM'S PALETTE AND TOOLS** — the EDIT arm's two boxes, in
     * the SET panel and bound to the ROOM's editor. ⛔ Hidden with no room open,
     * because a palette with nothing to paint on is a control that refuses on
     * every press.
     */
    const renderSetRoomBox = () => {
        const box = $('labSetRoomBox');
        if (!box) return;
        box.hidden = setRoomSess === null && foreignRoom === null;
        /**
         * ⛓⛓⛓ EDITOR INTEGRATION W4 — **§21.5's LAW GAINS ONE ROW: THREE
         * SESSIONS CAN EXIST, AND THE THIRD'S KEYS ARE IN ANOTHER PAGE.**
         *
         * The strip's `Ctrl+Z` binds to the strip canvas, a maze room's to this
         * document, and a Seedling room's lives inside `watch.html` — where
         * this page's keydown never reaches and where that page's own identity
         * line already says which of ITS two sessions a press hits. ⛔ Said
         * here rather than left to the reader to work out from the fact that a
         * frame has focus: §21.5's whole rule is that the page NAMES which
         * session an undo will reach, and a page that went quiet the moment a
         * third one existed would be keeping the rule only while it was easy.
         */
        if (setRoomSess === null && foreignRoom !== null) {
            $('labSetPalette').textContent = '';
            $('labSetTools').textContent = '';
            renderForeignNote();
            return;
        }
        if (setRoomSess === null) return;
        renderTileKindPick();
        renderPalette($('labSetPalette'), setRoomEditor, setRoomSess.record(), (e) => {
            const b = el('button', 'paletteBtn', `${e.glyph} ${e.label}`);
            b.dataset.type = e.type;
            if (setRoomEditor?.selectedType === e.type && !setFeature.armed) b.classList.add('armed');
            lifetimes.current().on(b, 'click', () => {
                setFeature.arm(null);
                handTool.armed = false;
                setRoomEditor.selectType(e.type);
                say(`palette: ${e.label} — click a tile of ${setRoomLabel()}`);
                render();
            });
            return b;
        });
        renderFeatureBox($('labSetFeatureTools'), setFeature, () => setRoomSess?.record() ?? null, (op) => setRoomSess.apply(op),
            { ruleBox: $('labSetRuleLockForm'), alone: false, handRules: openHandRules });
        renderHandRuleBox(); // ⛓ F7
        const tools = $('labSetTools');
        tools.textContent = '';
        for (const row of setRoomTool?.commands ?? []) {
            const b = el('button', 'toolBtn', `${row.label}${row.key ? ` (${row.key})` : ''}`);
            b.dataset.tool = row.id;
            if (setRoomTool && row.id === setRoomTool.tool) b.classList.add('armed');
            lifetimes.current().on(b, 'click', () => { row.run(); render(); });
            tools.appendChild(b);
        }
        $('labSetRoomNote').textContent = setRoomGoneNow() ?? `room ${setRoomIndex} — `
            + `${setRoomSess.ops().length} unwritten edit(s); CLOSE folds them into ONE `
            + '`replace-room`';
    };

    /* ══════════════════════════════════════════════════════════════════
     * RENDER
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛓⛓ F2 lab-maze-derived-view-copy — **THE BANNER OVER AN OPEN SEEDLING ROOM** (⚖ the maintainer Q4, 2026-12-07):
     * `mazeDerivedCopy.derivedBannerOf`'s text, the Seedling link decided by `seedlingOriginOf` (from the host's map
     * when it sent one beside a derived room, from a copy's own `converted_from`, else the stated reason), and "Make an
     * editable copy" on a derived room only. Hidden for every other room, with no room open, and under a world.
     */
    let lastBanner = null;
    let lastCopy = null;
    /** ⛓ lab-maze-export-worker: how the last copy was filed ("worker" | "in-process"), for the readout. */
    let lastCopyVia = null;
    const renderDerivedBanner = () => {
        const box = $('labDerivedBanner');
        if (!box) return null;
        const entry = params.source === SOURCES.SET && setSession && !heldWorld && setRoomSess !== null
            && setRoomNow() !== null ? mazeEntryAt(setSession.record(), setRoomIndex).entry : null;
        const beside = heldOriginal && entry && heldOriginal.region_id === entry.entry_id ? heldOriginal : null;
        const b = entry ? derivedBannerOf(entry, beside) : null;
        box.hidden = b === null;
        const a = $('labDerivedLink');
        if (b === null) {
            lastBanner = null;
            $('labDerivedText').textContent = '';
            a.removeAttribute('href');
            a.textContent = '';
            $('labDerivedLinkNote').textContent = '';
            $('labDerivedCopy').hidden = true;
            return null;
        }
        const origin = seedlingOriginOf({ payload: { level: b.level }, rules: null, convertedFrom: b.convertedFrom });
        $('labDerivedText').textContent = b.text;
        a.hidden = !origin?.linkable;
        if (origin?.linkable) {
            a.href = frontendUrl(origin.url);
            a.textContent = seedlingLinkLabel(b.level);
        } else {
            a.removeAttribute('href');
            a.textContent = '';
        }
        $('labDerivedLinkNote').textContent = origin?.linkable ? '' : (origin?.reason ?? '');
        $('labDerivedLinkNote').className = origin?.linkable ? 'note' : 'note bad';
        $('labDerivedCopy').hidden = !b.press;
        lastBanner = {
            kind: b.kind, level: b.level, room: b.room, text: b.text,
            link: origin?.linkable ? a.href : null, linkReason: origin?.linkable ? null : (origin?.reason ?? null),
            press: b.press,
        };
        return lastBanner;
    };

    /**
     * ⛓ F2 — FILE ONE RECORD AS A NEW LAB SET, beside the arm's own writer and never through it, started on a NULL
     * lineage, so the copy is a lineage of its own and the held session's lineage, parent and pending draft are untouched
     * (⚖ design-13 b1). A copy has interior exits, so it is filed as a WON'T-PLAY draft (its export stays refused, D13-2).
     * ⛓ lab-maze-export-worker (lab-18 option (a)): the save runs in a short-lived library worker of its own
     * (`mazeLabCopyFiling.js`), never on this thread — a version save derives the export, which has no time limit now.
     */
    const fileAsNewLabSet = async (library) => {
        const [{ fileCopyAsNewLineage }, { MAZE_LIBRARY_PAGE, MAZE_LIBRARY_PROFILE }, { libraryDbName }, { newTabId }] = await Promise.all([
            import('./mazeLabCopyFiling.js'), import('./mazeLibrary.js'), import('../seedlingDemo/watchLibrary.js'),
            import('../seedlingDemo/watchLibraryCore.js'),
        ]);
        await ensureSetSchemas();
        // ⛓ THE PAGE'S OWN DATABASE, the one its writer and "Recent sets" use (`libraryDbName`, fixed at first use)
        const dbName = libraryDbName();
        const answer = await fileCopyAsNewLineage({
            record: setRecord(library, emptyMazeOverlay()), dbName, schemas: { rulesSchema, atlasSchema },
            source: { page: MAZE_LIBRARY_PAGE, tab_id: newTabId() },
            workerUrl: MAZE_LIBRARY_PROFILE.workerUrl, engine: MAZE_LIBRARY_PROFILE.engine,
        });
        lastCopyVia = answer.via;
        return answer.status === 'saved'
            ? { ok: true, lineageId: answer.lineage_id, entryId: answer.entry_id, draft: answer.draft,
                wontPlay: answer.wontPlay ?? null, dbName }
            : { ok: false, why: answer.why ?? answer.status };
    };

    /**
     * ⛓⛓ F2 — **"MAKE AN EDITABLE COPY"** (⚖ the maintainer Q1 "Refuse, point to preset", Q2 "New Lab set, say where",
     * 2026-12-07). `mazeDerivedCopy.editableCopyPress` makes the copy from the ORIGINAL (the host's, beside the
     * document; or the held payload when it IS the room) or refuses by name (#2 / #3); the copy becomes a NEW one-room
     * Lab set (`fileAsNewLabSet`), named "<room> (editable copy)", and the lab says where it went. ⛔ HOSTED (a host is
     * connected): the held document and its session are not touched — the copy is only filed. STANDALONE: the arm then
     * opens the copy, continuing ITS lineage. Nothing is ever written to a committed preset or a host's document.
     */
    const pressEditableCopy = async () => {
        const index = setRoomNow();
        if (!setSession || heldWorld || setRoomSess === null || index === null) {
            lastCopy = { ok: false, sentence: 'no room of a held library is open' };
            say('⛔ \'Make an editable copy\' — no room of a held library is open. Nothing was copied.', true);
            render();
            return lastCopy;
        }
        const { entry } = mazeEntryAt(setSession.record(), index);
        const made = editableCopyPress({ entry, room: index, original: heldOriginal });
        if (!made.ok) {
            lastCopy = { ok: false, sentence: made.sentence };
            say(`⛔ ${made.sentence}`, true);
            render();
            return lastCopy;
        }
        const parsed = parseRegionLibrary(JSON.stringify(copyLibraryOf(made)));
        if (!parsed.ok) {
            lastCopy = { ok: false, sentence: `the copy does not validate — ${parsed.errors.join(' · ')}` };
            say(`⛔ ${copyInvalidSentence(entry, index, parsed.errors)}`, true);
            render();
            return lastCopy;
        }
        let filed;
        try {
            filed = await fileAsNewLabSet(parsed.library);
        } catch (e) {
            filed = { ok: false, why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` };
        }
        if (!filed.ok) {
            lastCopy = { ok: false, sentence: `the copy could not be filed — ${filed.why}` };
            say(`⛔ ${copyNotFiledSentence(entry, index, filed.why)}`, true);
            render();
            return lastCopy;
        }
        const hosted = bridge?.connected === true;
        lastCopy = {
            ok: true, name: made.name, libraryId: parsed.library.library_id, lineageId: filed.lineageId,
            entryId: filed.entryId, draft: filed.draft, hosted, opened: !hosted, dbName: filed.dbName,
        };
        if (hosted) {
            say(copyFiledSentence(made.name));
            render();
            return lastCopy;
        }
        // ⛓ STANDALONE — the arm opens the copy, continuing the lineage it was filed in (a draft's parent is null)
        libraryOrigin = { lineageId: filed.lineageId, parent: null };
        heldOverlay = null;
        try {
            holdLibrary(parsed, 'Make an editable copy');
        } finally {
            libraryOrigin = null;
        }
        // ⛔ The MOUNT re-renders after `openSetRoomAt` (as the URL path does, MEASURED 2026-10-19): without it the strip
        //   says "no room open" and CLOSE stays disabled. "It is open here." is said only when the room did open.
        const opened = openSetRoomAt(0);
        lastCopy = { ...lastCopy, opened: !!opened };
        if (opened) setUi?.render();
        say(opened ? copyOpenedHereSentence(made.name) : copyFiledSentence(made.name));
        render();
        return lastCopy;
    };

    const render = () => {
        const src = params.source;
        $('generatePanel').hidden = src !== SOURCES.GENERATE;
        $('editPanel').hidden = src !== SOURCES.EDIT;
        $('solvePanel').hidden = src !== SOURCES.SOLVE;
        // ⛓ EDITOR v3 E2c — the fourth panel, hidden on exactly the same terms.
        $('setPanel').hidden = src !== SOURCES.SET;
        // ⛓ S2b — the fifth, and the REPLAY panel that TWO arms share.
        $('manualPanel').hidden = src !== SOURCES.MANUAL;
        $('replayPanel').hidden = src !== SOURCES.SOLVE && src !== SOURCES.MANUAL;
        $('source').value = src;
        // ⛓ lab-maze-export-worker: Cancel shows only while the export's rules are being worked out (⚖ 49d38b7b line 3)
        const cancelBtn = $('editSetExportCancel');
        if (cancelBtn) {
            cancelBtn.hidden = !(src === SOURCES.SET && exportRuns?.running());
            cancelBtn.textContent = EXPORT_CANCEL_LABEL;
        }
        showExportProgress();
        fillForm();
        shownRoom = src === SOURCES.SET ? setRoomSess?.record() ?? null : src === SOURCES.EDIT ? canvasWorld() : null;
        draw();
        renderTrace();
        renderAreaPane();
        renderElementPane();
        if (src === SOURCES.GENERATE) {
            renderRoster();
            renderDirectives();
            /**
             * ⚠ THE BOUNDS ARE READ STRAIGHT OFF THE FIELDS HERE, not through
             * `formArgs()`: that one now also parses the `requires` box, and a
             * REFUSAL while somebody is still typing must not take the whole
             * render down with it. The press is where a malformed directive is
             * reported (and it is, by name).
             */
            const target = {
                obstacleTarget: Number($('labCount').value),
                triesPerStep: Number($('labTries').value),
                saturationK: Number($('labK').value),
                anchorTriesPerCandidate: Number($('labAnchorTries').value),
            };
            $('labNote').textContent = 'RUN-ALL to '
                + `${Number($('labCount').value)} authorises ≤ `
                + `${ladderCost(target, WORST_CASE_SOLVE_MS).solves} solves `
                + '(⚠ a CEILING — the loop keeps its first candidate most of the time).';
        }
        if (src === SOURCES.EDIT) {
            ensureEditor();
            renderEditPanel();
        }
        if (src === SOURCES.SOLVE) renderSolvePanel();
        if (src === SOURCES.SET) renderSetPanel();
        if (src === SOURCES.MANUAL) renderManualPanel();
        if (src === SOURCES.SOLVE || src === SOURCES.MANUAL) renderReplayPanel();
        refreshSaveBox();
        renderLinkLine();

        /**
         * ⛓⛓⛓ S2b — **THE WITNESS CLAUSE, AND `certified` UNTOUCHED.** The
         * sentence is `mazeLabWalk.witnessOf`'s (⚖ §13.1), and the SEAM half of
         * it is printed in the STATUS line, in red, because a page whose oracle
         * refused a level a person then solved is not reporting about the walk
         * any more — it is reporting about itself.
         */
        const witness = witnessOf(state, walkReport);
        $('identity').textContent = describeState(state, lastSolve, witness);
        const seedlingLink = renderSeedlingLink();
        renderDerivedBanner();
        if (witness.seam) say(witness.seam, true);
        $('status').textContent = message || '—';
        $('status').className = messageBad ? 'bad' : 'ok';
        $('detail').textContent = payloadCheck
            ? (payloadCheck.why ?? '?gen= — the page REPRODUCED the payload byte-identically')
            : '';

        window.__mazeLab = {
            source: src,
            url: window.location.search,
            /**
             * ⛓⛓ DEDUP M4 — **THE IDENTITY FIELDS ARE SPREAD, NOT RESTATED.**
             * `mazeLab.labReadoutIdentity` is the projection the base tag, the
             * payload and the URL writer also come off, so a field added there
             * lands here too — which is what the five hand-written copies could
             * not do (`elements` reached four of them). ⛓ It carries
             * `skeleton`/`areas`/`elements`/`require`/`directives`, which used
             * to be written far below beside the things DERIVED from them
             * (`areaGraph`, `elementInfo`, `skeletons`) — those stay where they
             * are, because a spec and what a run DID with it are two facts.
             */
            ...labReadoutIdentity(state),
            stop: state.stop,
            saturated: state.saturated,
            /**
             * ⛓⛓ SLICE 4: DID THIS STATE COME OUT OF THE LOOP, OR OUT OF A
             * PAYLOAD? `loadPayload` sets it and nothing else does.
             *
             * ⛔ Added because a MUTANT found the hole: `check-procgen-lab-
             * hosting.mjs` waited for "step 0, uncertified, zero edits" to
             * decide the host's SEND had landed — and the page's OWN BOOT state
             * satisfies all three (no `?run=`, nothing solved yet). With the
             * resend removed the row still went red, but on the byte
             * comparison rather than on the wait, which is trap 246's shape:
             * a wait a PRE-state can satisfy is not a wait for the claim. This
             * field is the one fact that separates the two.
             */
            loaded: Boolean(state.loaded),
            /** ⛓ MAZE CONVERTED LINK — where a link-opened room came from (`null` for any other level). */
            presetLink: state.presetLink
                ? (({ asked: _a, ...where }) => where)(state.presetLink) : null,
            /** ⛓ S2 — the wall maze on screen: its recipe and the generator's stats line (`null` for any other room). */
            wallMaze: wallMazeOfState(state)
                ? (({ base: _b, ...w }) => ({ ...w, statsLine: w.stats ? wallMazeStatsLine(w.stats) : null }))(
                    wallMazeOfState(state))
                : null,
            /** ⛓ MAZE SEEDLING LINK — what the line under the identity shows (`{shown: false}` for a plain room). */
            seedlingLink,
            identity: $('identity').textContent,
            /**
             * ⛓⛓⛓ SLICE 12 — THE TRI-STATE, PUBLISHED AS IT STANDS. ⚠ It was
             * `Boolean(state.certification)`, which reported `false` after an
             * EDIT where Seedling reported `null` — both protocol-legal
             * (`labProtocol.assertStateChanged` documents the distinction) and
             * slice 11 §16.2 named this page as the side to move. `null` =
             * nobody has asked; `false` = the ORACLE said no, which on this
             * page happens in exactly one place (`certify` on a REFUSED
             * verdict).
             */
            certified: state.certified ?? null,
            edits: (state.edits ?? []).length,
            editLog: (state.edits ?? []).map((e) => e.description),
            /**
             * ⛓⛓⛓ SLICE A2 — **THE OP LIST AS THE PAGE HOLDS IT**, so a
             * browser row can tell a 3-cell STROKE (one entry, one group of 3)
             * from three presses (three entries). ⛔ A count alone cannot: both
             * builds paint the same three cells, and `edits` would read 3 under
             * the mutant that applies a drag's cells one at a time.
             */
            editOps: (state.edits ?? []).map((e) => (e.op?.op === 'group'
                ? { op: 'group', label: e.op.label, members: e.op.ops.length }
                : e.op)),
            editNote: describeOps((state.edits ?? []).map((e) => e.op)),
            /** ⛓ WHICH TOOL IS ARMED, and what the clipboard holds — `null`
             *  outside the EDIT arm, where no tool is mounted. */
            editTool: tool?.tool ?? null,
            editClip: tool?.clip ? { w: tool.clip.w, h: tool.clip.h } : null,
            /** ⛓ B2 — whether a MOVE has already spent the RECT selection. ⚠ A GETTER: the
             *  view marks the clip spent AFTER the move's `onChange` render, so a value
             *  captured at render time would still say `false`. */
            get editClipSpent() { return tool ? tool.clipSpent : null; },
            /**
             * ⛓⛓ MAZE LINK WIRES (step 3) — the wires of the room on the canvas: `null` with no tool mounted; else
             * whether they are drawn, the groups (token, member counts, what a dangling one misses) and the number of
             * shapes handed to the overlay. ⚠ A GETTER: the toggle repaints without a state change.
             */
            get links() {
                const v = linkView();
                return v ? {
                    shown: v.shown,
                    shapes: v.shapes.length,
                    groups: v.groups.map((g) => ({
                        token: g.token, pressers: g.pressers.length, responders: g.responders.length, missing: g.missing,
                    })),
                } : null;
            },
            /**
             * ⛓⛓⛓ EDITOR v3 E2c — **THE SET ARM, AS A CHANNEL A ROW CAN READ.**
             *
             * ⛔ `null` until a LIBRARY is held, and that is not the same as
             * "the arm is not mounted": `source` says HOW the document arrived,
             * so a row can tell a `?library=` boot from a paste — which matters
             * because `?library=` is COPIED FORWARD by the URL writer and a
             * paste afterwards leaves the bar naming a document nobody is
             * editing. ⛔ The counts are read off the SESSION's record, never
             * off `heldLibrary`: the session is where the edits are, and a
             * readout of the loaded document would report the library as it
             * arrived while the strip showed the one being edited.
             */
            set: setSession ? {
                source: setSource,
                /**
                 * ⛓ MAZE WORLD MAP (step A) — the MAP as the mount's last paint left it (`setUi.map()`), `null` with the
                 * strip shown or under a WORLD. ⛔ A GETTER: a zoom, the toggle and RE-LAYOUT repaint without an
                 * `onSetChange`, so a snapshot field would be one press behind (E3 met the same on `watch.html`).
                 */
                get map() { return setUi ? setUi.map() : null; },
                /**
                 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE WORLD, AND THE THREE
                 * FIELDS THAT EXIST ONLY WHEN ONE IS HELD.** ⛔ `null` under a
                 * library rather than absent: a row that could not tell "no
                 * world" from "this field has not landed yet" would read a page
                 * editing a library exactly like one that failed to open a
                 * world. The counts are the SESSION's, like every other field
                 * here — `heldWorld` is the document AS LOADED.
                 */
                world: heldWorld ? {
                    world_id: setSession.record().world.world_id ?? null,
                    name: setSession.record().world.name ?? null,
                    /** ⛓ Per part: what it IS and how many rooms it brought. */
                    parts: worldParts.map((p) => ({
                        id: p.id,
                        kind: p.kind,
                        rooms: p.bounds(p.recordOf(
                            setSession.record().parts[p.id],
                            setSession.record().world.overlays[p.id],
                        )).w,
                        doc_id: p.idOf(setSession.record().parts[p.id]),
                    })),
                    /** ⛓ The CROSSINGS — `world.links`, which is a different
                     *  list from either part's own overlay links. */
                    crossings: (setSession.record().world.links ?? []).map((l) => ({
                        from: l.from, to: l.to, one_way: l.one_way,
                    })),
                    notes: worldNotes,
                } : null,
                /** ⛓ WHICH SUBSTRATE PLAYS EACH ROOM, in strip order, off the
                 *  descriptor — the same read the badge makes. */
                substrates: setSession
                    ? Array.from({ length: setRoomCount() },
                        (_, i) => setAdapter.readCell(setSession.record(), i, 0).substrate ?? null)
                    : null,
                /** ⛓ …and which PART each room belongs to, `null` under a library. */
                parts: setSession
                    ? Array.from({ length: setRoomCount() },
                        (_, i) => setAdapter.readCell(setSession.record(), i, 0).part ?? null)
                    : null,
                library_id: setSession.record().library?.library_id ?? null,
                overlay_id: setSession.record().overlay?.overlay_id ?? null,
                rooms: setRoomCount(),
                links: heldWorld
                    ? (setSession.record().world.links ?? []).length
                        + Object.values(setSession.record().world.overlays ?? {})
                            .reduce((n, o) => n + (o?.links ?? []).length, 0)
                    : (setSession.record().overlay.links ?? []).length,
                locations: heldWorld
                    ? Object.values(setSession.record().world.overlays ?? {})
                        .flatMap((o) => Object.values(o?.rooms ?? {}))
                        .reduce((n, r) => n + (r.locations ?? []).length, 0)
                    : Object.values(setSession.record().overlay.rooms ?? {})
                        .reduce((n, r) => n + (r.locations ?? []).length, 0),
                ops: setSession.ops().length,
                opList: setSession.ops().map((o) => o.op),
                loadNote: $('labSetLoadNote')?.textContent ?? '',
                /** ⛓ WHAT THE PICKER OFFERS — the FILTER is the claim, not a count. */
                servedOffered: (servedRows ?? []).map((r) => r.library_id),
                /** ⛓ Which optional schema actually arrived — a NAMED absence. */
                schemas: { rules: Boolean(rulesSchema), atlas: Boolean(atlasSchema) },
                /**
                 * ⛓⛓ WHAT THE MOUNT ITSELF HOLDS. ⛔ `mounted: false` is a real
                 * state and not a hole: a library can be held while the arm is
                 * not on screen, and a row that could not tell those apart would
                 * read a page that had loaded nothing exactly like one that had.
                 */
                mounted: Boolean(setUi),
                selected: setUi ? setUi.selected : null,
                /**
                 * ⛓⛓⛓ **EDITOR v3 E3a — THE FOUR FIELDS E2c HAD TO DROP ARE
                 * BACK, AND THE SEAM IS WHY THEY CAN BE.**
                 *
                 * §30.7/§30.8: `mountSetEditor` called `onSetChange` BEFORE its
                 * own `render()` on the applied-op path and NOT AT ALL on the
                 * REPORT path, so this snapshot — written by the PAGE's
                 * `render`, which `onSetChange` is what triggers — was written
                 * while the mount's rows, note, identity line and report box
                 * were still the PREVIOUS press's. MEASURED on the two-click
                 * CONNECT: `links` read 1 off the SESSION while a `strip` field
                 * read `linkedFrom: [0,0,0,0]`, one op behind. Four fields were
                 * therefore published NOWHERE rather than published stale.
                 *
                 * ⛔ E3a gave the mount ONE ordering rule — its own `render()`
                 * first, then `onSetChange({why})`, on every path — so what is
                 * derived from the MOUNT is current here too. ⇒ §30.7's rule
                 * (*"a page may publish what it derives from the SESSION, and
                 * nothing it derives from the MOUNT"*) is RETIRED BY NAME: it
                 * was a rule about a broken seam, not about readouts.
                 *
                 * ⛓ `check-maze-lab` keeps ONE DOM read per field beside these,
                 * because THAT is the claim: the readout and the mount's own DOM
                 * must AGREE. A readout that lagged would disagree with the box
                 * on screen, which is exactly what the mutant (the `render()`
                 * put back after the notification) reproduces.
                 */
                strip: setUi ? {
                    rooms: setUi.rows().length,
                    names: setUi.rows().map((r) => r.name),
                    exits: setUi.rows().map((r) => r.exits),
                    linkedFrom: setUi.rows().map((r) => r.linkedFrom),
                    locations: setUi.rows().map((r) => r.locations),
                    rules: setUi.rows().map((r) => r.rules),
                    /**
                     * ⛓⛓ EDITOR v3 E6b — **WHICH CELLS THE PAINTER BADGED.**
                     * ⛔ `setUi.badges()`, not a re-derivation from the record:
                     * trap 722 was exactly the two answers coming apart, and a
                     * readout that computed its own would have agreed with the
                     * record while the strip disagreed with both. On this
                     * substrate every entry carries its world INLINE, so
                     * `mazeSetBindings.sourceKind` is the constant `'record'`
                     * and this reads `[false × rooms]` — a claim the gate makes
                     * rather than a silence (§32.6: the browser ink probes
                     * cannot see the glyph at all).
                     */
                    badges: setUi.badges(),
                    /**
                     * ⛓⛓ EDITOR INTEGRATION W4 — **WHICH SUBSTRATE THE PAINTER
                     * STAMPED ON EACH CELL.** ⛔ `setUi.substrates()`, the
                     * PAINTER's own decision, not a second read of the record —
                     * `badges()`' reason exactly (trap 722): a readout that
                     * derived its own would agree with the record while the
                     * strip disagreed with both. On a LIBRARY it is
                     * `[null × rooms]`, which is the claim its gate makes
                     * rather than a silence.
                     */
                    substrates: setUi.substrates(),
                } : null,
                /**
                 * ⛓ THE NOTE AND THE IDENTITY LINE ARE THE MOUNT'S OWN BOXES —
                 * it writes them and exposes no accessor, so the page reads them
                 * where the mount put them. ⛔ That is NOT a vacuous
                 * cross-check: what the gate compares is a value read AT PAGE
                 * RENDER TIME against the same box read later, and a page that
                 * rendered BEFORE the mount would hold the previous press's
                 * sentence while the box on screen held the current one.
                 */
                note: setUi ? ($('editSetNote')?.textContent ?? '') : null,
                identity: setUi ? ($('editSetIdentity')?.textContent ?? '') : null,
                /**
                 * ⛓⛓ **AND THE REPORT'S VERDICT, OFF `setUi.report()`** — the
                 * mount's own `lastReport`, not a re-run: a readout that ran the
                 * report itself would be a second authority whose atlas derive
                 * cost lands on every page render. `null` until the REPORT
                 * button has been pressed, which is a state a row can assert.
                 */
                report: setUi?.report() ? {
                    rows: setUi.report().rows.map((r) => `[${r.kind}] ${r.text}`),
                    errors: setUi.report().rows.filter((r) => r.severity === 'error').length,
                    rulesAllowed: setUi.report().download.rules.allowed,
                    rulesWhy: setUi.report().download.rules.why ?? null,
                } : null,
                /**
                 * ⛓⛓ THE OPEN ROOM, AS THE PAGE HOLDS IT. ⛔ `openRoomOps` is a
                 * COUNT and `openRoomOpList` is the list, for the reason the
                 * lab's own `editOps` exists: a 3-cell STROKE is ONE entry of
                 * three members and a count alone cannot tell it from three
                 * presses.
                 */
                openRoom: (setRoomNow(), setRoomIndex),
                /**
                 * ⛓⛓ EDITOR INTEGRATION W4 — **AND WHICH PART THAT ROOM IS IN.**
                 * The strip's index is GLOBAL and a part's own is not; a row
                 * that had only the global index could not tell which document
                 * an edit is about to land in, which is the one thing the two
                 * openers differ over.
                 */
                /** ⛓ …it is gone from the set, and `openRoom` is the last number it had. */
                openRoomGone: setRoomIndex !== null && setRoomNow() === null,
                openRoomPart: setRoomNow() === null || !heldWorld ? null
                    : setAdapter.readCell(setSession.record(), setRoomIndex, 0).part,
                openRoomSubstrate: setRoomNow() === null ? null
                    : setAdapter.readCell(setSession.record(), setRoomIndex, 0).substrate ?? null,
                openRoomOps: setRoomSess ? setRoomSess.ops().length : 0,
                openRoomOpList: setRoomSess
                    ? setRoomSess.ops().map((o) => (o.op === 'group'
                        ? { op: 'group', label: o.label, members: o.ops.length } : o))
                    : null,
                /** ⛓ THE IDENTITY TAG the room's edits are edits OF — read off
                 *  the session's own `payload()`, which is the ONE place the
                 *  core carries a base (it never interprets one). */
                openRoomBase: setRoomSess ? setRoomSess.payload().base : null,
                openRoomTool: setRoomTool?.tool ?? null,
                /**
                 * ⛓ F2 lab-maze-derived-view-copy — the open room's features: what its WORLD carries
                 * (`featureCellsOf`) and what the lab's own pass drew of it (`drawn`), so a row compares the two
                 * without reading pixels; and why it is view-only (`mazeDerivedCopy.viewOnlyKindOf`), or null.
                 */
                /** ⛓ F3 — the armed exit / gate tool and what its overlay drew (`{armed, selectedExit, gatesDrawn}`), or null. */
                featureTool: lastToolDraw,
                /**
                 * ⛓ F7 — the hand rule tool (armed, the draft's room/id, the refusal), the check (running or not, its
                 * error, the export's refusal), the list rows with their verdicts, the rooms under a Full check, the
                 * S15 note of the last rules download, and the hand-rule notes of the last REPORT's compile.
                 */
                /** ⛓ lab-maze-export-worker: the export runs' counts (runs, hits, misses, cancels, stale keys, failures). */
                exportWorker: exportRuns ? { ...exportRuns.readout(), autoReports } : null,
                handRules: heldWorld ? null : {
                    tool: {
                        armed: handTool.armed, room: handTool.room, id: handTool.draft?.id ?? null,
                        isNew: handTool.isNew, refusal: handTool.refusal,
                    },
                    checking: handCheck.checking,
                    error: handCheck.error,
                    refused: handCheck.result?.refused ?? null,
                    rows: handRowsNow().map((r) => ({ ...r, badge: handBadgeFor(r).text })),
                    fullCheck: [...handFull.keys()],
                    downloadNote: handDownloadNote,
                    reportNotes: (setUi?.report()?.report?.maze_notes ?? [])
                        .filter((n) => String(n?.kind ?? '').startsWith('hand_rule_'))
                        .map((n) => ({ kind: n.kind, region_id: n.region_id, id: n.id })),
                },
                openRoomFeatures: setRoomSess ? {
                    cells: featureCellsOf(setRoomSess.record()),
                    drawn: lastFeatureDraw,
                    viewOnly: (() => {
                        if (setRoomNow() === null) return null;
                        const { entry } = mazeEntryAt(setSession.record(), setRoomIndex);
                        return viewOnlyKindOf(entry);
                    })(),
                } : null,
                /**
                 * ⛓ F2 — the banner as drawn (kind, level, room, its text, the link's href or the reason it has none,
                 * whether the press is offered), or null; whether a host original is held (never its bytes); and
                 * the last press's answer.
                 */
                derivedBanner: lastBanner,
                heldOriginal: heldOriginal ? { region_id: heldOriginal.region_id } : null,
                copy: lastCopy,
                copyVia: lastCopyVia,
                /**
                 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE THIRD SESSION.** A world
                 * strip can have a maze room open HERE and a Seedling room open
                 * in `watch.html` — never both (§9.6 #3), which is what makes
                 * this a single object and not a list. ⛔ `null` is a real state
                 * and not a hole: a row that could not tell "no foreign room"
                 * from "the frame is up but nothing is in it" would read a
                 * refused open exactly like a successful one.
                 */
                /**
                 * ⛓⛓⛓ EDITOR INTEGRATION W4 — **THE CROSS-PART DOOR CONTROL, AS
                 * A CHANNEL A ROW CAN READ.** ⛔ `null` under a library: the box
                 * does not exist there, and a field that read `{}` would make a
                 * page with no world look like one whose control had emptied.
                 * ⛓ `shape` is the CLAIM — `world` for a crossing (object
                 * endpoints) and `part` for a door the gesture refused as
                 * belonging to one part's own `connect` (array endpoints). A
                 * mutant that always wrote object endpoints reads `world` here
                 * on a same-part pair, which is exactly what the strip's own
                 * gesture is for.
                 */
                worldDoor: heldWorld ? (() => {
                    const rows = doorRows();
                    if (!rows?.ok) return { ok: false, why: rows?.why ?? null, exits: null };
                    return {
                        ok: doorPreview?.ok ?? false,
                        why: doorPreview?.why ?? null,
                        shape: doorPreview?.shape ?? null,
                        from: doorPreview?.from ?? null,
                        to: doorPreview?.to ?? null,
                        one_way: doorPreview?.one_way ?? null,
                        /** ⛓ WHAT EACH ROOM MAY BE CROSSED FROM — the DERIVED
                         *  atlas's exit ids, which is what a world link names
                         *  and is NOT the part's own exit vocabulary. Off the
                         *  record-keyed cache, so a hover costs nothing. */
                        exits: rows.rows.map((r) => ({
                            index: r.index, part: r.part, region_id: r.region_id, exits: r.exits,
                        })),
                        /** ⛓ …and the DISPLACEMENT the press would cause, as the
                         *  PREVIEW computed it — the same answer the note on
                         *  screen is showing, never a second derivation. */
                        displaced: doorPreview?.displaced ?? null,
                        note: $('labDoorNote')?.textContent ?? '',
                    };
                })() : null,
                foreignRoom: foreignRoom ? {
                    index: foreignNow()?.index ?? null,
                    part: foreignRoom.part,
                    local: foreignNow()?.local ?? null,
                    substrate: foreignRoom.substrate,
                    page: foreignRoom.page,
                    arm: foreignRoom.arm,
                    iframeId: foreignRoom.transport.iframeId,
                    /** ⛓ Whether the other page has ANSWERED yet — the flush
                     *  point, and the one fact that separates "the frame is
                     *  loading" from "the document is in it". */
                    connected: foreignRoom.transport.ready(),
                } : null,
            } : null,
            rows: generationRows(state.trace ?? []),
            catalogue: labCatalogue(state.biome),
            /** ⛓ SLICE 5 — the SKELETONS section, beside the template catalogue. */
            skeletons: skeletonCatalogue({ simulator: true }),
            /**
             * ⛓⛓⛓ SLICE 3 — WHAT THE DIRECTIVE'S RUN ANSWERED. ⛔ **NO LEVEL
             * AND NO PAYLOAD WHEN THE DIRECTIVE WAS REFUSED**: a run that did
             * not produce what was asked for has no artifact to hand out, and a
             * readout that offered one anyway would be the page disagreeing
             * with its own refusal box. ⛓ The `require` LIST it answers is up
             * in the identity spread — the ask and the answer are two facts.
             */
            requireResult: state.requireResult ?? null,
            areaGraph: state.model?.areas?.ran
                ? {
                    ran: true,
                    areaCount: state.model.areas.partitionSummary.areaCount,
                    syntheticCount: state.model.areas.partitionSummary.syntheticCount,
                    symbols: state.model.areas.graph.symbols,
                    doors: state.model.areas.doors.length,
                    keys: state.model.areas.keys.length,
                    graphifyEdges: state.model.areas.graph.edges
                        .filter((e) => e.kind === 'graphify').length,
                    solutionPath: state.model.areas.graph.solutionPath,
                }
                : { ran: false, refused: state.model?.areas?.refused ?? null },
            /**
             * ⛓⛓⛓ ARC 5, SLICE 6b — **THE SHORTCUT, AS A CHANNEL A ROW CAN
             * READ.** Slice 5 computed the arc's fifth grade and REACHED it on
             * four generated maze levels, and slice 5's own residue named the
             * gap this closes: the shortcut had no demo-catalogue row because
             * it had no readout to claim on. ⛔ `lengths` is the pair the
             * shortcut law measured (the route with the extra edge OPEN, and
             * with it WALLED), which is the mechanism itself rather than a flag
             * saying it happened — a `shortcut: true` would be an echo of the
             * parameter (trap 269).
             *
             * ⛔ `null` when `shortcut=0` (the default), never `{}`: *nobody
             * asked* and *it was asked and refused* are different facts, and the
             * refusal rides `areaGraph.refused` as every other one does.
             */
            shortcut: state.model?.areas?.shortcut ?? null,
            areaLegend: areaLegend(state.model?.areas ?? null),
            areaLayer,
            areaNote: $('labAreaNote').textContent,
            /**
             * ⛓⛓⛓ ARC 2 SLICE 4 — THE GADGET THE PAGE IS SHOWING. ⛔ `elements`
             * (up in the identity spread) is the SPEC the run was asked for and
             * `elementInfo` is what the BINDING did with it — two fields because
             * they are two facts, and a page that published only the first would
             * let a build that read `?elements=` into the bar and never passed it
             * to the model look exactly like one that did (trap 269, and mutant
             * (a) of that slice is precisely that build).
             */
            /**
             * ⛓⛓ DEDUP M5 — **`elementSummaryOf`'s BLOCK, VERBATIM.** This was
             * a hand projection of `model.elements.placed[]` that dropped
             * `element`, `family`, `drawsBefore`, `drawsAtConstruct`, `binds`,
             * `entryMouth` and `carveOverwrote` — and `drawsBefore` is the one
             * `procgenMaze`'s own docblock says a REBUILD needs (`params` +
             * `drawsBefore` with the seed IS the record). The payload has
             * carried the full block all along, so the readout was the only
             * reader seeing less than the file on disk.
             * ⛔ The guard stays: `elementSummaryOf` reads `model.elements`,
             * which a LOADED level does not have.
             */
            elementInfo: state.model?.elements
                ? elementSummaryOf(state.model)
                : null,
            elementLegend: elementLegend(state.model?.elements ?? null),
            elementNote: $('labElementNote').textContent,
            /**
             * ⛓⛓⛓ **THE REPLAY, AND `blocks` IS THE OVERLAY'S OWN ARGUMENT.**
             * `overlayBlocks()` is called once here and once in `draw()` — the
             * SAME function — so this readout is not a claim about the picture,
             * it IS what the picture was drawn from. That is what lets a
             * browser row assert "the block MOVED between two frames" as a
             * VALUE and have it mean something about the canvas.
             */
            play: play
                ? {
                    index: play.index,
                    frames: play.frames.length,
                    playing: play.playing,
                    /**
                     * ⛓⛓ EVERY ONE OF THESE IS WHAT THE HUD PRINTS, off the
                     * SAME frame (`shownFrame()`) — the widened `overlayBlocks`
                     * law. A build whose HUD read a different frame from the
                     * picture would move this readout too, which is what makes
                     * CLAIM 15's "the HUD names `frames[k].player`" a claim
                     * about the page rather than about a string.
                     */
                    player: shownFrame().player,
                    turn: shownFrame().turn,
                    inventory: [...shownFrame().inventory],
                    input: describeFrameInput(shownFrame()),
                    /** ⛓ Who wrote this walk — `'oracle'` here, `'hand'` at S2b. */
                    author: play.author ?? null,
                    blocks: overlayBlocks(),
                    /** ⛓ How many DISTINCT block layouts the whole plan visits.
                     *  1 means the walk pushes nothing. */
                    layouts: new Set(play.frames.map((f) => JSON.stringify(f.blocks))).size,
                }
                : null,
            /**
             * ⛓⛓⛓ SLICE S2b — **THE HAND WALK.** `null` outside a session; the
             * counters, whether the ORACLE's goal predicate says the walk
             * arrived, and the round trip (⛔ `null` until STOP has run it —
             * a readout that reported one before it was measured would be a
             * page claiming an acceptance row it never ran).
             */
            walk: walkReport
                ? {
                    moves: walkReport.moves,
                    refused: walkReport.refused,
                    waits: walkReport.waits,
                    reachedGoal: walkReport.reachedGoal,
                    roundTrip: walkReport.roundTrip && {
                        faithful: walkReport.roundTrip.faithful,
                        mismatches: walkReport.roundTrip.mismatches,
                    },
                }
                : null,
            level: requireRefusal() ? null : savedLevelOf(state.record),
            trace: state.trace ?? [],
            payload: requireRefusal() ? null : labPayload(state),
            payloadCheck,
            solve: lastSolve && {
                verdict: lastSolve.verdict,
                ticks: lastSolve.ticks,
                classifiedBy: lastSolve.classifiedBy,
                reasonText: lastSolve.reasonText,
            },
            message,
            busy: false,
        };
        lifetimes.announce();
        // ⛓ SLICE 4: the host hears what the readout says, at the same moment
        // and from the same object — a second derivation for the host would be
        // a second answer to "what is this page showing".
        bridge?.announce();
    };

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ EDITOR v3 E2c — MOUNTING THE SET ARM
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛓⛓ **THE TWO OPTIONAL SCHEMAS AND THE SERVED INDEX ARE FETCHED WHEN THIS
     * ARM MOUNTS, AND ONLY THEN.** ⛔ Not at boot: a person who opened
     * `?seed=3&count=4` never asked for a schema or a library index, and slice
     * 3's §10.10(6) promised in writing that this page's module graph and its
     * network are what a GENERATE load needs. ⚠ Every continuation goes through
     * `lt.report`, because an arm can be retired while a fetch is in flight and
     * a late `render()` would repaint a panel the page has moved off.
     */
    const primeSetArm = async (lt) => {
        await ensureSetSchemas();
        if (servedRows === null) {
            try {
                servedRows = mazeLibraryRows(await loadServedIndex(fetch, FRONTEND));
            } catch (e) {
                servedRows = [];
                setNote(`⚠ the served library index would not load (${e.message}) — the picker `
                    + 'is empty and PASTE, UPLOAD and `?library=` are unaffected', true);
            }
        }
        lt.report('the SET arm was retired while its index was in flight', () => { render(); });
    };

    /**
     * ⛓⛓ **ONE FILE INPUT, TWO SHAPES.** A `.zip` is sniffed by its own magic
     * (`PK`), exactly as `presetUI` and `watchViewer` sniff theirs — never by
     * the file's NAME, which a person may have changed and which says nothing
     * about the bytes.
     */
    const uploadSetFile = async (file, lt) => {
        if (loadRefusedWhileOpen()) return;
        await ensureSetSchemas();
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (loadRefusedWhileOpen()) return;
        const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
        try {
            if (isZip) await takeSetBundle(bytes, 'upload (.zip)', { refused: loadRefusedWhileOpen });
            else {
                $('labSetText').value = new TextDecoder().decode(bytes);
                takeSetJson(JSON.parse($('labSetText').value), 'upload');
            }
        } catch (e) {
            setNote(`⛔ REFUSED — ${e.message}`, true);
        }
        lt.report('an upload finished after the SET arm was retired', () => { render(); });
    };

    const mountSetArm = (lt) => {
        setArmLt = lt;
        lt.onRetire(() => {
            setUi?.destroy();
            setUi = null;
            discardSetRoom();
            setArmLt = null;
        });
        // ⛓ A library held at BOOT (`?library=`) predates this arm — mount over it now.
        remountSetEditor();
        lt.on($('labSetLoad'), 'click', loadSetFromBox);
        /**
         * ⛓⛓ DOCUMENT LIBRARY B4 — **RECENT SETS.** Lists the library's sets (the writer's module, loaded on this
         * press) and opens one BY FINGERPRINT through this arm's own doors: a world through `holdWorld` (its part
         * documents beside it, as a bundle's), a library through `holdLibrary` with its overlay. The session it opens
         * continues that set's lineage (`libraryOrigin`, for exactly that call).
         */
        // ⛓ F2 — the banner's "Make an editable copy"
        lt.on($('labDerivedCopy'), 'click', () => { void pressEditableCopy(); });
        // ⛓ lab-maze-export-worker: Cancel stops the export's background run (⚖ the maintainer 49d38b7b line 3)
        lt.on($('editSetExportCancel'), 'click', cancelExport);
        lt.on($('labSetRecent'), 'click', async () => {
            const m = await import('./mazeLibrary.js');
            if (!lt.alive()) return;
            await m.showRecentSets({
                lifetime: lt,
                listEl: $('labSetRecentList'),
                noteEl: $('labSetRecentNote'),
                onOpen: ({ set, overlay, others = [], lineageId, parent }) => {
                    if (loadRefusedWhileOpen()) return false;
                    libraryOrigin = { lineageId, parent };
                    try {
                        return takeLibraryVersion({ set, overlay, others });
                    } finally {
                        libraryOrigin = null;
                        render();
                    }
                },
            });
        });
        /**
         * ⛓⛓ EDITOR INTEGRATION W4 — the CROSS-PART door's five controls. ⛔ The
         * two room `<select>`s refill their exit list on change, because a
         * world's exits are the DERIVED atlas's and belong to the region, not to
         * the strip's selection.
         */
        for (const id of ['labDoorFromRoom', 'labDoorToRoom']) {
            lt.on($(id), 'change', () => { fillDoorSelects(); });
        }
        for (const id of ['labDoorFromExit', 'labDoorToExit', 'labDoorOneWay']) {
            lt.on($(id), 'change', () => { renderDoorNote(); render(); });
        }
        lt.on($('labDoorConnect'), 'click', () => applyDoorOp(worldDoorOp(
            doorEndpoint('labDoorFromRoom', 'labDoorFromExit'),
            doorEndpoint('labDoorToRoom', 'labDoorToExit'),
            doorOneWay(),
        )));
        lt.on($('labDoorDisconnect'), 'click', () => applyDoorOp(worldDoorDisconnectOp(
            doorEndpoint('labDoorFromRoom', 'labDoorFromExit'),
        )));
        lt.on($('labDownloadAllMaze'), 'click', downloadAllMazeRules);
        lt.on($('labSetUpload'), 'change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            uploadSetFile(file, lt);
            // ⛔ Cleared, or picking the SAME file twice fires no `change` event
            //   and the second press would look like a page that stopped working.
            e.target.value = '';
        });
        lt.on($('labLibraryLoad'), 'click', () => {
            if (loadRefusedWhileOpen()) return;
            const file = $('labLibraryPick').value;
            if (!file) {
                setNote('⛔ no served pack is offered — the index names none whose `substrates` '
                    + 'include `maze`', true);
                render();
                return;
            }
            ensureSetSchemas()
                .then(() => loadServedLibrary(fetch, file, { basePath: FRONTEND }))
                .then((res) => lt.report('a served pack arrived after the arm was retired', () => {
                    if (loadRefusedWhileOpen()) return;
                    holdLibrary(res, `served \`${file}\``);
                    render();
                }));
        });
        primeSetArm(lt);
    };

    /* ══════════════════════════════════════════════════════════════════
     * MOUNT ONE ARM
     * ══════════════════════════════════════════════════════════════════ */

    /**
     * ⛔ RETIRE-THEN-CREATE, and the ordering is the whole point: the other
     * order leaves a window in which two arms are both alive and both believe
     * they own the canvas. `createLifetimeHolder.start` enforces it.
     */
    const mount = (source, why) => {
        params = { ...params, source };
        const lt = lifetimes.start(source, why);

        lt.on($('source'), 'change', () => {
            if (refusedOverRuleLock()) return; // ⛓ F8: nor over a lock's changed rule
            // ⚖ the maintainer 2026-12-21: not over a room with edits. `render` puts the menu back
            if (ownRoomEdits() > 0) {
                const gone = ownRoomGone();
                say(gone === null ? SOURCE_OVER_EDITS_TEXT : overGoneText('source', gone), true);
                render();
                return;
            }
            mount($('source').value, `the SOURCE selector chose ${$('source').value}`);
            writeUrl();
        });
        for (const [id] of FIELDS) {
            lt.on($(id), 'change', () => { writeUrl(); });
        }
        lt.on($('labBiome'), 'change', () => { writeUrl(); });
        /**
         * ⛓⛓ SLICE 5 — A KIND CHANGE **RESETS THE LADDER TO THE SKELETON**,
         * and says so. The room is the level's identity every bit as much as
         * the seed: step 3 of a `winding` room followed by step 4 of an `open`
         * one is a display that has never shown a level any single run
         * produces. ⛓ It is the same reset a changed seed causes on the
         * Seedling page, applied to the other half of the identity — and it is
         * spelled as a press (`goTo(0)`) rather than as a flag, so the URL, the
         * form and the level all move together through the one path.
         */
        lt.on($('labSkeleton'), 'change', () => {
            /**
             * ⛓ SLICE 7 — THE PARAMS FORM IS RE-MOUNTED AT DEFAULTS **BEFORE**
             * the press, because `goTo(0)` reads it: a kind change that left
             * `rooms`' `minRoom` select standing would hand `winding` a
             * parameter it does not declare, and the press would refuse.
             */
            mountSkeletonParams($('labSkeleton').value);
            goTo(0);
            say(`skeleton kind: ${$('labSkeleton').value} — RESET to the skeleton, because the `
                + 'room a ladder is built in is part of the level\'s identity');
            render();
        });
        /**
         * ⛓⛓ SLICE 7 — AND A PARAMETER CHANGE RESETS ON EXACTLY THE SAME
         * TERMS. `rooms;minRoom=2` and `rooms;minRoom=4` are two different
         * rooms, so a ladder cannot span them. ⛔ Delegated from the CONTAINER
         * rather than bound per select, because the selects are re-created on
         * every kind change and a per-element listener would be re-bound (or
         * leaked) each time.
         */
        lt.on($('labSkeletonParams'), 'change', (e) => {
            if (!e.target?.dataset?.skelParam) return;
            goTo(0);
            say(`skeleton parameter ${e.target.dataset.skelParam}=${e.target.value} — RESET to `
                + 'the skeleton: a kind parameter builds a DIFFERENT room, exactly as the '
                + 'kind does');
            render();
        });
        /**
         * ⛓⛓⛓ AN AREA-SPEC OR DIRECTIVE CHANGE **RESETS THE LADDER**, on
         * exactly the terms a kind change does: the area graph is built with
         * the MODEL, before pass 2 runs, so `keys=1` at step 3 followed by
         * `keys=2` at step 4 would be a display no single run produces. ⛔ And
         * the directive is a property of the RUN, not of a rung.
         */
        lt.on($('labAreas'), 'change', () => {
            // ⛓ the params form is re-mounted BEFORE the press, because the
            // press reads it (the skeleton form's own lesson).
            mountAreaParams();
            goTo(0);
            say(`areas: ${$('labAreas').value} key(s) — RESET to the skeleton, because the `
                + 'area graph is built with the model, before the loop runs');
            render();
        });
        lt.on($('labAreaParams'), 'change', (e) => {
            if (!e.target?.dataset?.areaParam) return;
            goTo(0);
            say(`area parameter ${e.target.dataset.areaParam}=${e.target.value} — RESET to the `
                + 'skeleton: a graph knob builds a DIFFERENT level');
            render();
        });
        /**
         * ⛓⛓⛓ AN ELEMENT CHANGE **RESETS THE LADDER**, on exactly the terms an
         * area or a kind change does — and the reason is stronger here: the
         * gadget is stamped into the room BEFORE the carve and its draws move
         * the whole room stream, so `elements=none` at step 3 followed by
         * `elements=guard` at step 4 would be a display no single run produces.
         */
        lt.on($('labElements'), 'change', () => {
            // ⛓ the params form is re-mounted BEFORE the press, because the
            // press reads it (the skeleton form's own lesson): a `binds` select
            // left standing from `guard` would be handed to a head that does
            // not declare it, and the press would refuse.
            mountElementParams($('labElements').value);
            goTo(0);
            say(`elements: ${$('labElements').value} — RESET to the skeleton, because an `
                + 'element is stamped into the room BEFORE the carve and its draws move the '
                + 'whole room stream');
            render();
        });
        lt.on($('labElementParams'), 'change', (e) => {
            if (!e.target?.dataset?.elemParam) return;
            goTo(0);
            say(`element parameter ${e.target.dataset.elemParam}=`
                + `${e.target.value === '' ? '(drawn)' : e.target.value} — RESET to the `
                + 'skeleton: a named parameter is an OVERRIDE that spends no draw, so naming '
                + 'one builds a DIFFERENT level from leaving it drawn');
            render();
        });
        lt.on($('labRequire'), 'change', () => {
            goTo(0);
            const asked = $('labRequire').value.trim();
            say(asked === ''
                ? 'no directive — the run is not required to place any symbol'
                : `requires ${asked} — RESET to the skeleton; the directive is MET or the run `
                    + 'is REFUSED (⛔ no bound is widened to meet it, and there is no retry)');
            render();
        });
        /**
         * ⛓ THE LAYER STEPPER — a VIEW control. ⛔ It re-DRAWS and does not
         * regenerate, is not written to the URL, and does not touch the ladder:
         * *"step through the layers"* is a reader building up one picture.
         */
        lt.on($('labAreaLayer'), 'change', () => {
            areaLayer = $('labAreaLayer').value;
            render();
        });
        lt.on($('labAreaLayerNext'), 'click', () => {
            areaLayer = AREA_LAYERS[(AREA_LAYERS.indexOf(areaLayer) + 1) % AREA_LAYERS.length];
            say(`layer: ${areaLayer}`);
            render();
        });
        lt.on($('labStep'), 'click', () => goTo(state.step + 1));
        lt.on($('labRunAll'), 'click', runAll);
        lt.on($('labReset'), 'click', () => goTo(0));
        /**
         * ⛓⛓ S2 — WALL MAZE: the panel's Generate press, on this page. The room opens in EDIT (UNCERTIFIED until
         * SOLVE), through the SAME switch the SOURCE selector makes, and the bar names `?wallmaze=` while it is on
         * screen. ⛔ A refused form (an out-of-range knob or size) says so and changes nothing.
         */
        lt.on($('labWallMaze'), 'click', () => {
            try {
                adoptWallMaze(wallMazeArgs());
            } catch (e) {
                say(e.message, true);
                render();
                return;
            }
            /** ⛔ The bar FIRST: `mount` renders, and the readout it publishes reads the bar as it then stands. */
            $('source').value = SOURCES.EDIT;
            params = { ...params, source: SOURCES.EDIT };
            writeUrl();
            mount(SOURCES.EDIT, 'WALL MAZE opened the panel\'s room in EDIT');
        });
        lt.on($('labRosterAll'), 'click', () => {
            adopt(Object.freeze({ ...state, roster: null }));
            say('the WHOLE roster — no restriction');
            writeUrl();
            render();
        });
        lt.on($('labDirectivesClear'), 'click', () => {
            adopt(Object.freeze({ ...state, directives: Object.freeze([]) }));
            say('directives cleared — press STEP or RUN-ALL to rebuild the level without them');
            writeUrl();
            render();
        });
        lt.on($('labSolve'), 'click', () => {
            try {
                /**
                 * ⛓⛓ SLICE A2 — **ONE SOLVE, AND THE VERDICT GOES INTO THE
                 * SESSION.** It was two (`solveState` then `certify`, which
                 * solves again); `certifyInto` asks the oracle once and writes
                 * the tri-state through `session.setCertified` — ⛔ the ONE
                 * place `false` is reachable on this page.
                 */
                state = certifyInto(state, session);
                lastSolve = state.lastSolve;
                /**
                 * ⛓⛓⛓ AND THE PLAN BECOMES FRAMES — ⚖ design ruling 6 fn. 3.
                 * ⛔ `planFrames` replays through the ENGINE's own `step`, so
                 * the block positions in them are the ones the SOLVER produced
                 * and not a page-side movement model.
                 */
                clearPlay();
                const frames = planFrames(state, lastSolve);
                /**
                 * ⛓ `author` — WHO WROTE THIS WALK. `'oracle'` is the only
                 * value on this arm; slice S2b's hand walk is the second, and
                 * the field exists now so the HUD and the readout do not have
                 * to grow a shape when it lands.
                 */
                play = frames ? { frames, index: 0, playing: false, author: 'oracle' } : null;
                say(`SOLVE: ${lastSolve.verdict}`
                    + (frames ? ` — ${frames.length - 1} frame(s) to replay` : ''),
                lastSolve.verdict !== 'SOLVED');
            } catch (e) {
                say(e.message, true);
            }
            render();
        });
        /**
         * ⛓⛓ THE REPLAY CONTROLS — a STEP-THROUGH first and an autoplay second,
         * in that order on purpose: ⚖ design ruling 6 fn. 3 asks for a
         * step-through, and it is also the only form a browser row can drive
         * without a wall clock. PLAY is an interval over the same index, and it
         * is registered on the LIFETIME's retire hook so an arm switch cannot
         * leave a second one running over the first (trap 259's shape for
         * timers rather than listeners).
         */
        lt.onRetire(() => stopPlaying());
        lt.on($('labPlayPrev'), 'click', () => { stopPlaying(); seekFrame(play.index - 1); });
        lt.on($('labPlayNext'), 'click', () => { stopPlaying(); seekFrame(play.index + 1); });
        lt.on($('labPlayReset'), 'click', () => { stopPlaying(); seekFrame(0); });
        /**
         * ⛓⛓ THE SCRUB. `input` and not `change`, so the picture follows the
         * knob while it is being dragged; and it STOPS PLAY first, exactly as
         * ◀ / ▶ do — a slider and an interval writing the same index would each
         * be undoing the other, and the reader could not tell which one moved.
         */
        lt.on($('labScrub'), 'input', (e) => {
            stopPlaying();
            seekFrame(Number(e.target.value));
        });
        /**
         * ⛓ ARMING THE INTERVAL, in one place — the PLAY press and a RATE
         * change while it is running are the two callers, and a second literal
         * would be a second `PLAY_FRAME_MS` the moment the rate moved.
         *
         * ⛔ THE TICK THAT LANDS ON THE LAST FRAME STOPS THERE — it does not
         * advance and then discover on the NEXT tick that it is done. The
         * difference is observable: a reader (and a browser row) that sees
         * `index` at the last frame would otherwise still find `playing: true`
         * for one interval, which is a readout describing an animation that has
         * nothing left to do.
         */
        const startPlaying = () => {
            if (!play) return;
            play = { ...play, playing: true };
            playTimer = setInterval(lt.guard('the SOLVE replay', () => {
                if (!play) return;
                const next = play.index + 1;
                play = { ...play, index: Math.min(next, play.frames.length - 1) };
                if (next >= play.frames.length - 1) {
                    stopPlaying();
                    say('replay finished — the block is where the plan left it');
                }
                render();
            }), playRateMs);
        };
        /**
         * ⛓ THE PLAY RATE — a VIEW setting (⛔ not in the URL, ⚖ ruling 9). A
         * change WHILE PLAY IS RUNNING restarts the interval, so the number the
         * page prints is the interval that is actually running.
         */
        lt.on($('labPlayRate'), 'input', (e) => {
            playRateMs = Number(e.target.value) || PLAY_FRAME_MS;
            if (play?.playing) { stopPlaying(); startPlaying(); }
            render();
        });
        lt.on($('labPlay'), 'click', () => {
            if (!play) return;
            if (play.playing) {
                stopPlaying();
                say('replay paused');
                render();
                return;
            }
            if (play.index >= play.frames.length - 1) play = { ...play, index: 0 };
            startPlaying();
            say(`replaying the plan at ${playRateMs} ms/frame — the BLOCK moves with `
                + '`state.blocks`');
            render();
        });
        /* ── ⛓⛓⛓ SLICE S2b — THE MANUAL ARM, ON THIS ARM'S OWN LIFETIME ──
         *
         * ⛔ **THE KEYS ARE ON `window`, REGISTERED ON `lt`** — the exact hazard
         * `watchViewer.js:5088-5100` names: a manual arm that bound the keyboard
         * outside a lifetime kept driving after the reader had left it. Here
         * `lifetimes.start` retires this arm before the next one exists, and
         * `lt.on` detaches with it.
         *
         * ⛔ `preventDefault` ON BOUND KEYS ONLY, and ONLY while a session is
         * STARTED: the arrows scroll the page otherwise, SPACE is a page-down,
         * and typing a walk into the box below must never move the player.
         *
         * ⚠ OS KEY-REPEAT IS ACCEPTED — one `keydown` is one entry, which is the
         * panel's own rule (`_handleKeydown`). A held arrow walks, and the
         * recording says exactly what the keyboard sent.
         */
        lt.on(window, 'keydown', (e) => {
            if (params.source !== SOURCES.MANUAL || !walk) return;
            if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) {
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            // ⛓ ITEM ACTIONS: Shift+arrow / Z X C V on a level with an action_lib.
            const spec = keyToMazeEntry(e, state.record?.actionLib);
            if (!spec) return;
            e.preventDefault();
            pressWalk(spec);
        });
        lt.on($('labWalkStart'), 'click', startWalk);
        lt.on($('labWalkStop'), 'click', stopWalk);
        lt.on($('labWalkRestart'), 'click', () => {
            walk = null;
            startWalk();
        });
        lt.on($('labWalkDownload'), 'click', () => {
            const doc = walk ? walk.fold() : safeJson($('labWalkText').value);
            if (doc === null) {
                walkSay('⛔ nothing to download — no walk is running and the box holds no '
                    + 'walk. START one, or paste one in.', true);
                render();
                return;
            }
            downloadWalk(doc, `maze-walk-seed${state.seed}-${doc.lab?.author ?? 'hand'}`
                + `-${doc.actions.length}entry.json`);
            render();
        });
        lt.on($('labWalkLoad'), 'click', loadWalkFromBox);
        lt.on($('labWalkUpload'), 'change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const r = new FileReader();
            r.onload = () => lt.report('a walk upload finished after the arm was retired', () => {
                $('labWalkText').value = String(r.result);
                loadWalkFromBox();
            });
            r.readAsText(file);
            e.target.value = '';
        });
        /**
         * ⛓⛓ **ONE DOCUMENT KIND, TWO AUTHORS.** The SOLVE arm writes the same
         * envelope with `author: 'oracle'` — the oracle's plan through
         * `moveEntry`, folded by the same `projectActions`. ⛔ It is built from a
         * SESSION driven over the plan rather than from a second folder: a
         * download that assembled its own actions would be a third author of the
         * recording shape.
         */
        lt.on($('labSolveDownloadWalk'), 'click', () => {
            if (!lastSolve?.plan?.length) {
                say('no plan to download — press SOLVE first', true);
                render();
                return;
            }
            const session = createWalkSession(state);
            for (const dir of lastSolve.plan) session.press(moveEntry(dir));
            downloadWalk(session.fold('oracle'),
                `maze-walk-seed${state.seed}-oracle-${lastSolve.plan.length}step.json`);
            render();
        });
        lt.on($('labUndo'), 'click', undoCommand.run);
        // ⛓ MAZE LINK WIRES (step 3): the toggle only redraws; it writes nothing.
        if ($('labShowLinks')) lt.on($('labShowLinks'), 'change', () => render());
        if ($('labRedo')) lt.on($('labRedo'), 'click', redoCommand.run);
        lt.on($('labDownload'), 'click', download);
        lt.on($('labLoad'), 'click', () => { if (!refusedOverRuleLock()) loadFromBox(); }); // ⛓ F8
        if ($('labPresetOpen')) lt.on($('labPresetOpen'), 'click', () => { openPresetFromBox(); });
        lt.on($('labUpload'), 'change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (refusedOverRuleLock()) { e.target.value = ''; return; } // ⛓ F8: emptied, so the same file can be chosen again
            const r = new FileReader();
            r.onload = () => lt.report('an upload finished after the arm was retired', () => {
                $('labText').value = String(r.result);
                loadFromBox();
            });
            r.readAsText(file);
        });

        const canvas = $('canvas');
        // ⛓ E2c: the `editing` outline moved to `draw()` — see its docblock. It
        //   is a fact about whether a click paints, and in the SET arm that is
        //   not known until a room is open.
        lt.on(canvas, 'mousemove', (e) => {
            const c = cellAt(e);
            if (c?.tx === hover?.tx && c?.ty === hover?.ty) return;
            hover = c;
            draw();
        });
        lt.on(canvas, 'mouseleave', () => { hover = null; draw(); });
        lt.on(canvas, 'click', (e) => {
            /**
             * ⛓⛓ SLICE 4 — `procgenLab:selectTile` FIRES IN EVERY ARM, and
             * BEFORE the EDIT guard. It is not an edit; it is *"the reader
             * pointed at this cell"*, which is the only thing a host can do
             * anything with (⚖ §3.5's third page→host event). Publishing it
             * only in EDIT would make the event mean "an edit happened" under
             * a name that says otherwise, and the host would have no way to
             * learn that a click in SOLVE was a click at all.
             */
            const clicked = cellAt(e);
            if (clicked) bridge?.selectTile(clicked.tx, clicked.ty);
            /**
             * ⛓⛓⛓ SLICE A2 — **THE EDIT BRANCH IS GONE FROM HERE.**
             * `procgenCore/editorView` owns the tool: one `armed` value, the
             * stroke-as-one-group, rect/paste/flood, Escape and the key map.
             * ⛔ This listener survives because `selectTile` is NOT an edit —
             * it fires in every arm and says *"the reader pointed at this
             * cell"*, which is the only thing a host can act on (⚖ §3.5's
             * third page→host event). Two listeners on one canvas, and they
             * answer two different questions.
             */
        });

        /**
         * ⛓⛓⛓ **THE TOOL IS MOUNTED ONLY IN THE EDIT ARM, ON THIS ARM'S OWN
         * LIFETIME.** ⛔ Retire-then-create means leaving EDIT detaches every
         * listener `editorView` registered — the overlay is taken down by
         * `destroy` on the same retirement, because the element is this file's
         * DOM and not the lifetime's.
         */
        tool = null;
        if (source === SOURCES.EDIT) {
            ensureEditor();
            tool = mountEditorView({
                canvas,
                session: toolSession,
                adapter: labEditAdapter,
                // ⛔ THE GEOMETRY STAYS THIS PAGE'S — `check-maze-lab` claim 5
                //   computes the target cell independently and asserts the tile
                //   it named is the tile that changed.
                cellAt,
                brushOp,
                floodTarget,
                pasteOptions,
                clipWarnings,
                commands: [undoCommand, redoCommand],
                /**
                 * ⛓⛓ MAZE EDITOR TOOLS (B2) — `editorView`'s shared FILL /
                 * CLEAR / MOVE, named by id after the four (`mazeEditTools.js`
                 * has the census, and why the REPLACE paste is not here). FILL
                 * reads `floodTarget` (a tile); CLEAR's scope is `#labClearWhat`.
                 */
                tools: MAZE_EDIT_TOOLS,
                editTools: { fillRefusal: MAZE_FILL_REFUSAL, clearWhat: $('labClearWhat') },
                // ⛓ MAZE LINK WIRES (step 3) — the room's token wires (button → door/trap/pulser), see `linkView`.
                shapes: linkOverlay,
                lifetime: lt,
                say: sayNow,
                offRoom: () => 'that point is outside the room — the cell you name is the cell '
                    + 'that gets edited, so a click past the edge REFUSES rather than clamping '
                    + 'to the last one',
                onChange: ({ result }) => {
                    sync();
                    sayPocket(session.record(), result);
                    if (result?.applied) { lastSolve = null; clearPlay(); }
                    render();
                },
            });
            lt.onRetire(() => { tool?.destroy(); tool = null; });
        }

        render();

        /**
         * ⛓⛓⛓ EDITOR v3 E2c — **THE SET ARM, ON THIS ARM'S OWN LIFETIME.** ⛔ Its
         * LOAD controls, its served index and the shared set-editor mount all
         * ride `lt`, so leaving the arm detaches every one of them — the same
         * retire-then-create the EDIT arm's tool follows.
         *
         * ⛔⛔ **AFTER `render()`, AND THAT IS A DEFECT THIS SLICE'S OWN PROBE
         * FOUND.** `mountSetEditor` paints the strip during mount, and
         * `overviewLayout` sizes it from `overview.parentNode.clientWidth` — which
         * is **0 while `#setPanel` is still `hidden`**, because a hidden element
         * has no layout. MEASURED on the first browser run: the strip came up
         * **72×132** (4 rooms × `OVERVIEW.minCellPx` = 18, the SCROLL floor)
         * instead of the ~300 px cells the stage has room for, with ink in it —
         * so every readout said the strip had drawn and the picture was a
         * quarter of an inch wide. ⇒ the page unhides the panel FIRST and the
         * mount measures a laid-out parent. ⚠ A row asserting only INK could not
         * have seen this; the strip's WIDTH is asserted too.
         */
        if (source === SOURCES.SET) {
            mountSetArm(lt);
            /**
             * ⛓⛓⛓ EDITOR INTEGRATION W3 — **`?room=` OPENS ONE ENTRY, AFTER
             * THE ARM IS MOUNTED.** ⛔ Here and not in `boot()`: `boot` is what
             * FETCHES a `?library=`, and the room session mounts its tool on
             * `#canvas` inside a `#setPanel` the arm has just unhidden — the
             * same laid-out-parent rule the strip pays above. A room opened
             * before the mount would measure a hidden canvas.
             *
             * ⛔ AND `openSetRoomAt` IS THE ONE BRIDGE — the same function the
             * strip's own press calls, so a host-driven room and a hand-clicked
             * one are the same session with the same base tag. It refuses in
             * `say()` when nothing is held, and a `false` here is that refusal
             * already printed.
             */
            if (params.room !== null && params.room !== undefined) {
                // ⛓ The rooms may have moved since the document came with that number. A gone one is told like one that never was
                const room = setSession ? opening.numberNow(params.room) : null;
                if (!setSession) {
                    say(`⛔ ?room=${params.room} — this arm is holding NO region library, so `
                        + 'there is no room to open. Load one first (the LOAD box, Upload, a '
                        + 'served pack, or `?library=`), or send one over `procgenLab:load`.',
                    true);
                    render();
                } else if (room === null || room >= setRoomCount()) {
                    /**
                     * ⛔ THE BOUND IS CHECKED HERE AND NOT INSIDE `openSetRoomAt`:
                     * that function's callers are the strip's own presses, which
                     * can only name a row that exists. A URL can name anything,
                     * and `setAdapter.readCell` would throw on an index the
                     * library does not have — a page-killing answer to a typo.
                     */
                    say(`⛔ ?room=${params.room} — the held `
                        + (heldWorld
                            ? `world "${setSession.record().world.world_id ?? '(unstamped)'}"`
                            : `library "${setSession.record().library.library_id ?? '(unstamped)'}"`)
                        + ` has ${setRoomCount()} room(s), numbered from `
                        + '0. No room was opened.', true);
                    render();
                } else if (!openSetRoomAt(room)) {
                    // ⛓ `openSetRoomAt` printed its own reason (a room already
                    //   open with unwritten edits, or one that would not open).
                    render();
                } else {
                    /**
                     * ⛔ MEASURED 2026-10-19 (region-editor-launch): a room a HOST
                     * opened (`?room=` over `procgenLab:navigate`, the Edit ▸
                     * door) left `#editRoomClose` DISABLED — the strip's own press
                     * re-renders the MOUNT after `openSetRoomAt`, this path did
                     * not, and the mount is what enables CLOSE. So the reader
                     * could not close the room, and the host's Save never came.
                     */
                    setUi?.render();
                }
            }
        }
    };

    /* ══════════════════════════════════════════════════════════════════
     * BOOT
     * ══════════════════════════════════════════════════════════════════ */

    for (const name of MAZE_BIOME_NAMES) {
        $('labBiome').appendChild(new Option(name, name));
    }
    /**
     * ⛓⛓ THE SKELETON SELECTOR — the kinds this page OFFERS, plus the ones it
     * does not, greyed WITH THEIR REASON as the catalogue's exclusion rows are.
     * ⚠ The maze offers every kind, so nothing is greyed HERE today; the
     * disabled branch is written and driven anyway, because it is the branch
     * the Seedling page's copy of this list needs and a list that silently
     * dropped what it cannot offer could not answer *"why not that one?"*.
     */
    /**
     * ⛓ S2 — THE WALL MAZE FORM, mounted from the table and the knob list (never a typed list): every biome id, the
     * panel's default selected, and one number box per `WALL_MAZE_KNOBS` entry, empty = unset.
     */
    for (const [id, entry] of Object.entries(BIOMES)) {
        const opt = new Option(`${id}${id === DEFAULT_WALL_MAZE_BIOME ? ' (the panel\'s default)' : ''}`, id);
        opt.title = entry.description;
        $('labWallBiome').appendChild(opt);
    }
    $('labWallBiome').value = DEFAULT_WALL_MAZE_BIOME;
    for (const knob of WALL_MAZE_KNOBS) {
        const label = document.createElement('label');
        label.append(`${knob.label} `);
        const input = document.createElement('input');
        Object.assign(input, {
            id: `labWall_${knob.key}`, type: 'number', min: String(knob.min), max: String(knob.max), step: '1',
            placeholder: 'default',
        });
        input.style.width = '6em';
        label.append(input);
        $('labWallKnobs').append(label, ' ');
    }
    for (const row of skeletonCatalogue({ simulator: true })) {
        const opt = new Option(`${row.kind}${row.isDefault ? ' (the open room)' : ''}`, row.kind);
        opt.disabled = !row.offered;
        opt.title = row.offered ? row.description : `unavailable here — needs ${row.why}`;
        $('labSkeleton').appendChild(opt);
    }
    /**
     * ⛓ THE AREA CONTROLS' OPTIONS ARE THE CODEC'S OWN DOMAINS — `KEYS_DOMAIN`
     * and `AREA_LAYERS`. ⛔ A hand-typed list here would be a second
     * vocabulary, and the reader would meet whichever one drifted.
     */
    for (const k of KEYS_DOMAIN) {
        $('labAreas').appendChild(new Option(`${k}${k === 0 ? ' (off)' : ''}`, String(k)));
    }
    for (const l of AREA_LAYERS) $('labAreaLayer').appendChild(new Option(l, l));
    mountAreaParams();
    /**
     * ⛓ THE ELEMENT SELECTOR'S OPTIONS ARE THE CODEC'S OWN `ELEMENT_NAMES` —
     * `none` first, because it IS the default and the whole point of ⚖ ruling 5
     * is that it is a head somebody can type rather than a missing value.
     */
    for (const name of ELEMENT_NAMES) {
        $('labElements').appendChild(new Option(
            `${name}${name === DEFAULT_ELEMENTS.name ? ' (off — no element is constructed)' : ''}`,
            name,
        ));
    }
    mountElementParams(DEFAULT_ELEMENTS.name);
    /**
     * ⛓⛓ EDITOR v3 E6b — **THE BLANK ROOM'S DEFAULT SIZE, FROM THE CONSTANT
     * `#labWidth`/`#labHeight` FALL BACK TO.** `readLabParams` reads
     * `MAZE_DEFAULTS.width/height` when `?width=`/`?height=` are absent, and the
     * GENERATE form is then filled from `state`; the SET arm's two inputs are
     * not `state`'s, so they are seeded here — from the SAME frozen object.
     * ⛔ Not typed into `lab.html`: a literal in the markup would be a second
     * answer to *"how big is a maze room"*, and the first slice to move the
     * constant would leave this arm minting a size the rest of the page does
     * not use.
     */
    $('editSetNewW').value = String(MAZE_DEFAULTS.width);
    $('editSetNewH').value = String(MAZE_DEFAULTS.height);
    stamp();

    try {
        params = readLabParams(window.location.search);
    } catch (e) {
        $('status').textContent = e.message;
        $('status').className = 'bad';
        window.__mazeLab = { fatal: e.message };
        return;
    }

    /**
     * ⛓⛓ CONTENT SETS TILE-3 — **THE `?packs=` STACK, LOADED ONCE**: its art and its declared tile kinds
     * (`loadMazeTileArt` with the maze's roles, the panel's own load). A load that fails is said in the picker's note
     * and leaves no kind declared; it never stops the page.
     */
    $('labTileKind')?.addEventListener('change', (e) => {
        editor?.selectTileKind(e.target.value);
        setRoomEditor?.selectTileKind(e.target.value);
    });
    if (params.packs) {
        labPackNote = `loading packs ${params.packs.join(', ')}…`;
        loadMazeTileArt(params.packs, {
            ...browserPackIo(), decode: browserDecoder(), rasterise: browserRasteriser(), contentRoles: MAZE_CONTENT_ROLES,
        }).then((loaded) => {
            labTileKinds = loaded.tileKinds;
            labTileArt = loaded.tileArt;
            const n = placeableTileKinds(labTileKinds).length;
            labPackNote = `packs ${params.packs.join(', ')}: ${n} placeable tile kind${n === 1 ? '' : 's'}`;
            editor?.setTileKinds(labTileKinds);
            setRoomEditor?.setTileKinds(labTileKinds);
            render();
        }, (err) => {
            labPackNote = `⛔ packs ${params.packs.join(', ')} did not load — ${err.message}`;
            render();
        });
    }

    /**
     * ⛓⛓⛓ DEDUP M12 — **ONE FETCH-AND-REFUSE FOR THE TWO BOOT PARAMETERS.**
     * `?library=` and `?world=` said the same law in the same words, differing
     * in the PARAMETER, the NOUN and `text()` vs `arrayBuffer()` — and the
     * possessive in *"an arm with no library/world"* is the parameter's own
     * name, so the sentence is one template with two fillings rather than two
     * sentences that have to be kept in step. ⛔ The refusal text is unchanged,
     * byte for byte: `check-maze-lab`'s CLAIM 17b and CLAIM 21b read it.
     *
     * @param {string} url
     * @param {object} o
     * @param {string} o.param  the URL parameter that named this document
     * @param {string} o.noun   what the address promised, in the refusal's words
     * @param {'text'|'bytes'} o.as  a library is TEXT, a world bundle is BYTES
     */
    const fetchOrRefuse = async (url, { param, noun, as }) => {
        const refuse = (what) => new Error(`?${param}=${url} — ${what}. ⛔ REFUSED rather than `
            + `opened on nothing: the address names a ${noun}, and an arm with no ${param} `
            + 'under a link that names one would be a page saying something the address does '
            + 'not.');
        let res;
        try {
            res = await fetch(url);
        } catch (e) {
            throw refuse(`the fetch FAILED (${e.message})`);
        }
        if (!res.ok) throw refuse(`HTTP ${res.status}`);
        return as === 'bytes' ? new Uint8Array(await res.arrayBuffer()) : res.text();
    };

    /**
     * ⛓⛓⛓ EDITOR v3 E2c — **`?library=` IS `?gen=`'s SIBLING, AND THE TWO
     * FAILURE MODES ARE TOLD APART.**
     *
     * ⛔ A TRANSPORT failure is FATAL, exactly as `?gen=`'s is: the address
     * NAMED a document, the page could not get it, and opening an arm with no
     * library would be a page pretending the link said something else.
     * ⛓ A CONTENT failure is NOT: the fetch worked and the document is what is
     * wrong, so `validateRegionLibrary`'s own sentences go in the arm's LOAD
     * box where every other refusal about a document goes, and the rest of the
     * page still works. Two different facts, two different channels.
     *
     * ⚠ It is not `?gen=`: a library is not reproducible from a seed, so there
     * is nothing to REPRODUCE-and-compare and the page takes it as it stands.
     */
    const bootLibrary = async (url) => {
        holdLibrary(
            parseRegionLibrary(await fetchOrRefuse(url, {
                param: 'library', noun: 'REGION LIBRARY', as: 'text',
            })),
            `?library=${url}`,
        );
    };

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W4 — **`?world=` FETCHES A BUNDLE.** ⛔ Bytes and
     * not text: a world names its parts and travels with them, so the address
     * is a `.zip`. The law is `?library=`'s, said in the same words — a
     * TRANSPORT failure is FATAL BY NAME (the address promised a world and the
     * page has none), and a CONTENT failure goes in the arm's own LOAD box
     * through `takeSetBundle`, which leaves the rest of the page working.
     */
    const bootWorld = async (url) => {
        await takeSetBundle(
            await fetchOrRefuse(url, { param: 'world', noun: 'WORLD BUNDLE', as: 'bytes' }),
            `?world=${url}`,
        );
    };

    const boot = async () => {
        /**
         * ⛓ FIRST, because it is independent of the ladder: `?library=` fills
         * the SET arm and `?seed=`/`?gen=` fill the other three, and a URL is
         * allowed to carry both.
         *
         * ⛓⛓ EDITOR INTEGRATION W4 — **AND `?world=` WINS OVER `?library=`.** A
         * world's parts ARE its documents, so the two cannot both be held; the
         * WORLD is the larger document and the arm SAYS which one it took
         * rather than loading one over the other in whichever order the reader
         * happened to type them.
         */
        if (params.world) {
            await ensureSetSchemas();
            await bootWorld(params.world);
            if (params.library) {
                setNote(`${setLoadNote} · ⚠ \`?library=${params.library}\` was IGNORED — a WORLD `
                    + 'is held and its parts ARE its documents, so a library beside one would '
                    + 'be a third document the world\'s manifest does not name', setLoadBad);
            }
        } else if (params.library) {
            await ensureSetSchemas();
            await bootLibrary(params.library);
        }
        if (params.preset) {
            await bootPresetRoom(params);
            return;
        }
        /** ⛓ S2 — `?wallmaze=` builds the panel's room (the reader refused it beside `?gen=`/`?preset=`). */
        if (params.wallMaze) {
            adoptWallMaze({
                biome: params.wallMaze.biome,
                seed: params.seed,
                width: params.width,
                height: params.height,
                params: params.wallMaze.params,
            });
            return;
        }
        if (params.gen) {
            /**
             * ⛓⛓⛓ `?gen=` REPRODUCES A PAYLOAD AND CHECKS IT, which is a
             * stronger contract than loading one: the page GENERATES from the
             * payload's own seed/bounds/room and compares. ⛔ One path into the
             * page — every level it draws came out of the loop, in the page —
             * and the export becomes a determinism check across node and the
             * browser rather than a picture of a file.
             */
            const res = await fetch(params.gen);
            if (!res.ok) throw new Error(`?gen=${params.gen} — HTTP ${res.status}`);
            const payload = await res.json();
            adopt(generateWithDirectives({
                seed: payload.seed,
                biome: payload.biome ?? DEFAULT_MAZE_BIOME,
                step: payload.bounds?.obstacleTarget ?? 0,
                bounds: payload.bounds,
                budget: payload.budget,
                width: payload.width,
                height: payload.height,
                roster: payload.roster ?? null,
                /**
                 * ⛓⛓⛓ SLICE 12 — **THE PAYLOAD IS THE DIRECTIVE CHANNEL.** It
                 * was `null` here while `?directed=` carried the list; ⚖ §3.9
                 * retired the parameter, so a payload's own `directives` are
                 * replayed, IN ORDER AND AT THE SAME INDICES (the array's order
                 * IS the index, so `directiveSeed`'s index-as-salt is
                 * untouched), through the SAME `applyDirective` the ATTEMPT
                 * button presses. ⚠ A RECORDED directive's `params` are the
                 * RESOLVED values, so the replay spends no draw and the
                 * comparison below can be byte-exact.
                 */
                directed: payload.directives ?? null,
                /**
                 * ⛓ SLICE 5: a payload names the ROOM it was built in, and
                 * reproducing it under a different skeleton would report a
                 * level divergence whose real cause is the question. ⚠ `??` and
                 * not a constant: a payload written before the block existed
                 * names no kind, and that IS the open room.
                 */
                skeleton: payload.skeleton ?? undefined,
                /** ⛓ SLICE 3 — a payload names the GRAPH it was built with. */
                areas: payload.areas ?? undefined,
                /**
                 * ⛓⛓ ARC 2 SLICE 4 — and the GADGET. ⛔ Through
                 * `elementSpecOf` (inside `generateStep`'s normalizer via
                 * `safeElementSpec`? no — here, explicitly), because the two
                 * writers put different shapes under this key: this page's
                 * payload carries the SPEC and `generate-maze-level.mjs --json`
                 * carries `elementSummaryOf`'s block. One reader knows both.
                 */
                elements: elementSpecOf(payload.elements) ?? undefined,
                require: payload.require ?? null,
            }));
            /**
             * ⛓⛓⛓ ARC 2 SLICE 4 — **AND THEN THE EDITS**, in order, through the
             * SAME `applyEditOp` a press uses (constructive §18.2's residue,
             * closed). The order is LADDER → DIRECTIVES → EDITS, which is
             * Seedling's own rule (§16.3) with the maze's third leg finally on
             * it. ⚠ A payload whose edits predate the op shape throws BY NAME
             * from `applyEdits` and the boot's catch prints it — LOAD is the
             * way in for one, and the message says so.
             */
            if ((payload.edits ?? []).length) adopt(applyEdits(state, payload.edits));
            payloadCheck = agreementWithPayload(payload, state);
            say(payloadCheck.agrees
                ? 'the browser REPRODUCED the payload byte-identically — level AND trace'
                : `the payload and this page's generation DIFFER: ${payloadCheck.why}`,
            !payloadCheck.agrees);
            return;
        }
        adopt(generateWithDirectives({
            seed: params.seed,
            biome: params.biome,
            step: stepFromParams(params),
            bounds: params.bounds,
            budget: params.budget,
            width: params.width,
            height: params.height,
            roster: params.roster,
            /**
             * ⛔ SLICE 12 — NO `directed` HERE EITHER: a URL boot is a LADDER,
             * always. A directive reaches this page from the ATTEMPT button or
             * from a payload, and `?directed=` refuses in `readLabParams`.
             */
            /**
             * ⛓⛓ SLICE 5 — AND A DEFECT MY OWN ROW FOUND HERE. `?skeleton=`
             * reached `readLabParams`, the writer echoed it back into the bar
             * and the readout printed it, so three of the five browser claims
             * were green — while THIS call was still missing the argument and
             * the page generated the open room. The one claim that could see it
             * was the byte comparison against node's carved level.
             */
            skeleton: params.skeleton,
            /**
             * ⛓⛓ SLICE 3 — AND THE AREA SPEC AND THE DIRECTIVE REACH THE
             * GENERATOR HERE. ⛔ This is the exact line slice 5's defect was on
             * (`?skeleton=` reached the reader, the bar and the identity line
             * while THIS call was missing the argument, and three of five
             * claims were green on a page generating the open room), so the
             * browser row's `?areas=` claim is a BYTE COMPARISON against node's
             * own level rather than an echo of the parameter.
             */
            areas: params.areas,
            /**
             * ⛓⛓⛓ ARC 2 SLICE 4 — **AND THE ELEMENT SPEC REACHES THE
             * GENERATOR HERE.** ⛔ This is the exact line slice 5's defect and
             * arc-1's mutant (b) both sat on: the parameter reaches
             * `readLabParams`, the writer echoes it into the bar and the
             * identity line prints it, so the ECHO claims go green while THIS
             * call is missing the argument and the page builds a level with no
             * gadget in it. ⇒ the browser row's `?elements=` claim is a BYTE
             * COMPARISON against node's own level, plus a COUNT of the blocks
             * and buttons ON that level, never an echo of the parameter.
             */
            elements: params.elements,
            require: params.require,
        }));
        say(`seed ${params.seed} at step ${stepFromParams(params)}`
            + (params.skeleton?.kind && params.skeleton.kind !== 'empty'
                ? `, skeleton ${params.skeleton.kind}` : ''));
    };

    /* ══════════════════════════════════════════════════════════════════
     * SLICE 4 — WHAT A HOST MAY DO TO THIS PAGE
     * ══════════════════════════════════════════════════════════════════
     *
     * ⛔ TWO VERBS, AND EACH GOES THROUGH THE PAGE'S EXISTING ONE-OF. There is
     * no host-only path into this page: `load` is the LOAD box's own function
     * (so the box shows what was loaded, which is what a reader looking at the
     * panel would expect to find), and `navigate` is `readLabParams` + `boot`
     * + `mount` — the SWITCH arc's law, in place, with no reload.
     */

    /**
     * HOST → PAGE `procgenLab:load`. ⛔ A LOAD BOX'S own function, verbatim —
     * and since EDITOR INTEGRATION W3 the page decides WHICH box by SNIFFING,
     * through the classifier it already had.
     *
     * ⛓⛓⛓ **THE SNIFF IS `sniffSetDocument`, NOT A SECOND TEST.** It is
     * `documentBundle.classifyDocument` — the same answer the SET arm's paste
     * box, the `.zip` bundle reader and Seedling's load box get — so a REGION
     * LIBRARY or an OVERLAY handed over by a host lands in the SET arm's intake
     * and anything else keeps going exactly where it went before. ⛔ A
     * host-only routing test here would be the two-spellings failure at the one
     * boundary this arc keeps paying for.
     *
     * ⚠ BYTE-INERT FOR EVERY EXISTING CLAIM: `check-procgen-lab-hosting.mjs`
     * sends LAB LEVEL payloads, which classify as they always did and go to
     * `#labText` / `loadFromBox()` unchanged.
     *
     * ⛔ AND IT DOES **NOT** RE-NAVIGATE. The SET arm may not be the arm on
     * screen; holding the document is what `procgenLab:navigate ?source=set&room=n`
     * arrives for, one message later. A load that switched arms by itself would
     * make the host's next navigate a second, contradictory decision about what
     * the reader is looking at.
     */
    const loadFromHost = (payload, { original = null, destination = null, send = undefined, opening: edit = null } = {}) => {
        // ⛓ F8: only a press of the panel's SEND is refused, and the panel points at the status line. The host's own loads never are
        if (send !== undefined && refusedOverRuleLock()) return { refused: REFUSED_UNSAVED_WORK };
        const sniff = sniffSetDocument(payload);
        if (sniff.kind === 'library' || sniff.kind === 'overlay') {
            // ⚖ the maintainer 2026-12-21 — the lab panel's SEND is a person's own load too. A panel's Edit ▸ was asked by the bridge
            const refusedWord = () => ({ refused: ownRoomGone() === null ? REFUSED_ROOM_OPEN : REFUSED_UNSAVED_WORK });
            if (loadRefusedOverEdits()) return refusedWord();
            $('labSetText').value = JSON.stringify(payload, null, 2);
            // ⛓ The promise and the verdict are the bridge's: an opening begins when the document is HELD, not before
            return ensureSetSchemas().then(() => {
                if (loadRefusedOverEdits()) return refusedWord(); // edited while the schemas were on their way
                if (send !== undefined && loadRefusedOverRuleLock()) return { refused: REFUSED_UNSAVED_WORK };
                // ⛓ F2 — a VIEW-ONLY room's original, beside the document: held by `holdLibrary` for THIS load only
                pendingOriginal = sniff.kind === 'library' ? original : null;
                pendingDestination = sniff.kind === 'library' ? destination : null;
                pendingFromEdit = sniff.kind === 'library' && edit !== null;
                let taken = false;
                try {
                    taken = takeSetJson(payload, 'the HOST', { fromHost: true });
                } catch (e) {
                    setNote(`⛔ NOT LOADED — ${e.message}`, true);
                } finally {
                    pendingOriginal = null;
                    pendingDestination = null;
                    pendingFromEdit = false;
                }
                // ⛓ The waiting panel's sentence points at the STATUS LINE, and the LOAD box's note is not it
                if (!taken) say(setLoadNote, true);
                render();
                return taken ? undefined : { refused: REFUSED_DOCUMENT };
            });
        }
        heldOriginal = null;
        heldForWorld = null;
        $('labText').value = JSON.stringify(payload, null, 2);
        return loadFromBox();
    };

    /**
     * HOST → PAGE `procgenLab:navigate`. ⛔ `history.replaceState` and NOT an
     * assignment to `location.search`: the latter NAVIGATES, and a hosted page
     * that reloaded itself would drop the iframe's adapter connection with it
     * — the standalone page's law (law 2) with a second reason behind it.
     *
     * ⚠ `?iframeId=`/`?hostOrigin=` are PRESERVED, because they are this
     * frame's address and the host did not send them. A navigate that dropped
     * them would leave a page that still runs but can no longer be reached.
     * ⛓ lab-maze-small-fixes (⚖ the maintainer 2026-12-17, 618b202f) — and so is `?libraryDb=`, the library database a test
     * row gave this page: without it the page fell back to its per-load one. No app address carries it, so a page the
     * app opened keeps the database it always had; a value the host asks for still wins.
     */
    const navigate = async (search) => {
        const asked = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
        const here = new URLSearchParams(window.location.search);
        for (const key of ['iframeId', 'hostOrigin', 'libraryDb']) {
            if (here.has(key) && !asked.has(key)) asked.set(key, here.get(key));
        }
        window.history.replaceState(null, '', `${window.location.pathname}?${asked}`);
        try {
            params = readLabParams(window.location.search);
            await boot();
        } catch (e) {
            // ⛔ RAW TRUTH, on the page: a refused navigate says so where every
            // other refusal on this page says it, and does NOT fall through to
            // a level nobody asked for.
            say(e.message, true);
            render();
            return;
        }
        mount(params.source, 'the HOST navigated');
    };

    /**
     * ⛓⛓⛓ THE BRIDGE IS FETCHED ONLY UNDER `?iframeId=`.
     *
     * ⛔ Not "loaded and inert" — NOT FETCHED. A static import would put
     * `AdapterClient` (and `shared/communicationProtocol.js` with it) into the
     * standalone page's module graph, where it would install a `message`
     * listener on a page that has no host — and slice 3's §10.10(6) promised
     * the opposite in writing. `check-maze-lab.mjs` asserts the graph.
     */
    const installBridge = async () => {
        const iframeId = new URLSearchParams(window.location.search).get('iframeId');
        if (!iframeId) return;
        const mod = await import('./mazeLabBridge.js');
        bridge = await mod.installMazeLabBridge({
            iframeId,
            readout: () => window.__mazeLab,
            load: loadFromHost,
            navigate,
            opening,
            roomEdits: () => setRoomSessionNow()?.ops ?? 0,
            ownRoomEdits,
            roomGoneRefused: (payload, send) => {
                const gone = ownRoomGone();
                if (gone === null) return false;
                say(send === undefined ? gone : overGoneText('set', gone), true);
                render();
                return true;
            },
            keepOwnWork,
            /**
             * ⛓⛓⛓ EDITOR INTEGRATION W3 — **THE SET ARM, FOR THE PAYLOAD.**
             * ⛔ Off the SESSION and the open-room index, not off
             * `window.__mazeLab.set`: the readout carries COUNTS of the record
             * (rooms, links, ops), never the record itself, and a host cannot
             * fold a `replace-room` back into a count. The same law the readout
             * itself states — *"the counts are read off the SESSION's record"*.
             */
            /**
             * ⛔⛔ EDITOR INTEGRATION W4 — **A WORLD DOES NOT RIDE THIS
             * ENVELOPE, AND THE REFUSAL IS THE ENVELOPE'S OWN SENTENCE.**
             * `makeSetRecordEnvelope`'s `substrate` says *what a reader may
             * assume about `record`'s SHAPE — a region library on the maze, a
             * level set on Seedling* — and a WORLD record (`{world, parts}`) is
             * neither. Publishing one under `substrate: 'maze'` would be a true
             * address on a document of the wrong kind, which is the one thing
             * that envelope exists to prevent. ⇒ while a world is held the
             * bridge falls back to the LADDER payload, exactly as it does with
             * nothing loaded, and `window.__mazeLab.set.world` is where a
             * reader learns what this page is editing. A world-shaped envelope
             * is a PROTOCOL addition and belongs to whichever slice gives a
             * host a reason to drive one.
             */
            setArm: () => (setSession && !heldWorld
                ? { room: setRoomNow(), record: setSession.record() }
                : null),
        });
    };

    boot().then(() => {
        mount(params.source, 'the URL');
        // ⚠ AFTER the first mount, so the `ready` the bridge publishes carries
        // a page that has already drawn — §3.5 says `ready` is *"after connect
        // + first render"*, and a host that mirrored a pre-render state would
        // print an identity line for a level nobody could see.
        return installBridge();
    }).catch((e) => {
        // ⛔ RAW TRUTH: a boot that failed says so with its own message and the
        // page does NOT fall back to a level nobody asked for.
        $('status').textContent = e.message;
        $('status').className = 'bad';
        window.__mazeLab = { fatal: e.message };
    });
}

/**
 * ⛓ IS THIS PAGE RUNNING THE CODE THAT IS ON DISK? The dev server is a plain
 * `python -m http.server`, which sends `Last-Modified` and NO `Cache-Control`,
 * so a browser may serve a module from cache without asking. ⛔ A DIAGNOSTIC,
 * not a fix — a hard reload is what changes the answer; this only says which
 * copy is running. (`watch.html`'s `#sourceStamp`, and it cost a round trip
 * there before it existed.)
 */
function stamp() {
    const box = document.getElementById('sourceStamp');
    fetch(new URL('./mazeLabView.js', import.meta.url), { method: 'HEAD' })
        .then((r) => {
            box.textContent = `mazeLabView.js Last-Modified: ${r.headers.get('last-modified')
                ?? '(none sent)'} — if this is older than your edit, hard-reload `
                + '(Ctrl+Shift+R).';
        })
        .catch(() => { box.textContent = 'source stamp unavailable (no HEAD).'; });
}
