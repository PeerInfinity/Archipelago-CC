/**
 * mazeLibraryMembers — WHAT ONE LIBRARY SAVE OF THE MAZE LAB HOLDS (document library B4, lab-maze-library-writer).
 *
 * The maze twin of `seedlingDemo/watchLibraryMembers.js`, and the same rule:
 * ⛓ A numbered version is the BUNDLE's members at that moment, built with the mount's OWN functions over the record
 * at the save point — `adapterFns.validateForDownload`, `adapterFns.download`, `reportOver` with the lab's stamping
 * compile, then `atlasAtDoor(rep.atlas, rep.rules)` — and only the kinds a bundle carries (`BUNDLE_KINDS`; the bundle
 * door's own filter, `setEditorView.js`'s BUNDLE press). So a version's fingerprints are the bundle's.
 *
 * Both documents the SET arm holds save:
 *   · a REGION LIBRARY: `set` (the stamped library, `library_id`), `overlay`, `rules`, `atlas`;
 *   · a WORLD: `set` (the stamped world, `world_id`, the parts' overlays inside it), one member per part named by its
 *     bundle kind (`region-library` / `level-set`), `rules`, `atlas`.
 *   `set` is the arm's held document in both, so the lab's "Recent sets" opens either the same way.
 *
 * ⚖ Q2 (the maintainer, 2026-11-22: "Draft, marked won't play"): a save point that finds the set invalid, that compiles no
 * rules saves a DRAFT with `wontPlay: '<why>'`, never a version.
 * ⛓ lab-maze-export-refuse-gates (⚖ the maintainer 5be4aa6b "Won't-play draft", a96041c3 "Name room + feature"): a set
 *   holding a room the wall/open map cannot express (a lock, gate, rock, trap, pull, hazard) compiles no rules, so it
 *   saves a won't-play DRAFT whose `wontPlay` is the export refusal's sentence, naming the room and the feature.
 * ⛓ A DRAFT (an edit, `op`) holds the arm's documents stamped WITHOUT validation, and no rules.
 *
 * ⛔ The atlas is stamped by the maze lab's door (`mazeSetLab.mazeLabAtlasDoor`, over this record's rooms), a fresh
 * door per save, so the page's door memory is never touched. Pure: no DOM, no storage. It runs in the maze library
 * worker (`mazeLibraryWorker.js`) and in vitest.
 */
import { BUNDLE_KINDS } from '../presets/documentBundle.js';
import { reportOver } from '../procgenCore/setEditorCore.js';
import { partOfRegion } from '../procgenCore/worldDerivation.js';
import { createWorldSetAdapter } from '../procgenCore/worldSetAdapter.js';
import { compileRegionAtlas, substrateIdFor } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { TILE_SIZE } from '../seedlingDemo/levelWorld.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { MAZE_CONDITION_DEPS, mazeGridFor } from './mazeAtlasDerivation.js';
import { exitPocketRefusalOf } from './mazeExitPocket.js';
import { createMazeSetAdapter, createSetSession, downloadLibrary } from './mazeSetAdapter.js';
import {
    LAB_SUBSTRATE, mazeLabAtlasDoor, mazeSetBindings, worldDownloadMembers, worldPartDescriptors, worldSetBindings,
} from './mazeSetLab.js';

/** The `substrate` string the maze writer files its versions under (data, never branched on). */
export const MAZE_LIBRARY_SUBSTRATE = LAB_SUBSTRATE;

/** The id key of each bundle kind a maze version carries. */
const ID_KEY = Object.freeze({
    world: 'world_id', 'region-library': 'library_id', 'level-set': 'set_id', overlay: 'overlay_id',
    rules: null, 'region-atlas': 'atlas_id',
});

/** Everything a save needs that does not change per save: the schemas the page fetched (each may be null). */
export function membersContextOf({ rulesSchema = null, atlasSchema = null } = {}) {
    return { rulesSchema, atlasSchema };
}

/**
 * The arm the record is, rebuilt exactly as `mazeLabView.js` builds it (`openSetSession` + `remountSetEditor`):
 * `{session, deps, bindings, isWorld}`.
 */
export function armOf(record, ctx = {}) {
    const rulesSchema = ctx.rulesSchema ?? null;
    if (record?.world) {
        const world = record.world;
        const built = worldPartDescriptors({
            world,
            rulesSchema,
            mapDocument: world.world_id ?? 'world.json',
            tileSize: TILE_SIZE,
            parseOel: parseOelLevel,
            tileTypeForPlacement,
            substrateIdFor,
        });
        if (built.errors.length > 0) throw new Error(`this world's parts cannot be opened — ${built.errors.join(' | ')}`);
        const parts = built.parts;
        const session = createSetSession(createWorldSetAdapter({ parts }), record,
            { base: { kind: 'world', world_id: world.world_id ?? null } });
        const mz = parts.find((p) => p.kind === 'region-library');
        // ⛓ the page's `worldCompileOptions()`: the maze row's `gridFor`, bound to the world's maze part
        const compileOptions = mz ? {
            mazeProjection: {
                ...MAZE_CONDITION_DEPS,
                gridFor: (region) => {
                    if (partOfRegion(region.region_id) !== mz.id) return null;
                    const entry = record.parts?.[mz.id]?.entries?.[region.map_ref];
                    return entry ? mazeGridFor(entry.payload, { room: region.region_id }) : null;
                },
            },
        } : {};
        const bindings = worldSetBindings({
            parts, deps: built.deps, rulesSchema, parseOel: parseOelLevel, compileOptions, gameName: world.name ?? 'World',
        });
        return { session, deps: built.deps, bindings, parts, isWorld: true };
    }
    const session = createSetSession(createMazeSetAdapter({ rulesSchema }), record,
        { base: { kind: 'library', library_id: record?.library?.library_id ?? null } });
    return { session, deps: {}, bindings: mazeSetBindings({ rulesSchema }), parts: null, isWorld: false };
}

/** The arm's documents as library members (`set` = the held document). */
function documentMembers(arm, downloaded) {
    return downloaded.map((m) => {
        const held = m.kind === (arm.isWorld ? 'world' : 'region-library');
        return { role: held ? 'set' : m.kind, idKey: ID_KEY[m.kind] ?? null, doc: m.doc, kind: m.kind };
    });
}

/** The arm's documents, stamped, WITHOUT validation (a draft). */
function draftDocuments(arm) {
    if (arm.isWorld) {
        return worldDownloadMembers(arm.session, arm.parts, { validate: false }).members
            .filter((m) => BUNDLE_KINDS.includes(m.kind));
    }
    const out = downloadLibrary(arm.session, { validate: false });
    return [{ kind: 'region-library', doc: out.library }, { kind: 'overlay', doc: out.overlay }];
}

const strip = (members) => members.map(({ role, idKey, doc }) => ({ role, idKey, doc }));
const labelOf = (record) => {
    const doc = record?.world ?? record?.library ?? {};
    return doc.name || doc.world_id || doc.library_id || null;
};

/**
 * What a save of `record` writes.
 * @param {object} record  the set session's record at the save point (`{library, overlay}` or `{world, parts}`)
 * @param {'version'|'draft'} kind
 * @returns {{draft: boolean, wontPlay: string|null, members: Array<{role, idKey, doc}>, label: string|null}}
 */
export function librarySaveOf(record, kind, ctx = {}) {
    const arm = armOf(record, ctx);
    const label = labelOf(record);
    const draftOf = (wontPlay) => ({
        draft: true, wontPlay, members: strip(documentMembers(arm, draftDocuments(arm))), label,
    });
    if (kind === 'draft') return draftOf(null);
    /**
     * ⛓ tile-d3-exit-pocket (⚖ the maintainer 2026-12-07, "Won't-play draft"): a maze room holding a target reachable only
     * across another exit (`mazeExitPocket.js`) saves as a won't-play DRAFT naming the room, the target and the exit.
     * Asked FIRST, so the draft carries this sentence and not the download check's wrapper around it.
     */
    const pocket = exitPocketRefusalOf(record);
    if (pocket) return draftOf(pocket);
    const { adapterFns, document, ruleKeys } = arm.bindings;
    const check = adapterFns.validateForDownload(arm.session);
    if (!check.ok) {
        return draftOf(`the ${document.noun} does not validate (${check.errors.length} error(s)): ${check.errors.join(' · ')}`);
    }
    const out = adapterFns.download(arm.session);
    const downloaded = out.members.filter((m) => BUNDLE_KINDS.includes(m.kind)).map((m) => ({ kind: m.kind, doc: m.doc }));
    const door = mazeLabAtlasDoor({ compileRegionAtlas, stampAtlasIdentity, recordOf: () => record });
    const rep = reportOver({
        session: arm.session,
        deps: arm.deps,
        adapterFns,
        document,
        ruleKeys,
        compileRegionAtlas: door.compileRegionAtlas,
        validateRegionAtlas,
        atlasSchema: ctx.atlasSchema ?? undefined,
    });
    if (!rep.download.rules.allowed || !rep.rules) {
        /**
         * ⛓ ⚖ the maintainer a96041c3 ("Name room + feature"): a COMPILE refusal's draft carries the report's compile row — the
         * export refusal's sentence naming the room and the feature (`mazeAtlasDerivation.exportRefusalSentence`) —
         * rather than the report's generic `why`, which is shared with the Seedling lab and stays as it is. Any other
         * refusal (validate, derive, reach) keeps its own `why`. Maze-only: `watchLibraryMembers.js` is untouched.
         */
        const compileRow = rep.rows.find((r) => r.kind === 'compile' && r.severity === 'error');
        return draftOf(`no rules.json compiles: ${compileRow?.text ?? rep.download.rules.why ?? 'the report refused the export'}`);
    }
    const members = [...documentMembers(arm, downloaded), { role: 'rules', idKey: null, doc: rep.rules, kind: 'rules' }];
    if (rep.atlas) {
        members.push({ role: 'atlas', idKey: 'atlas_id', doc: door.atlasAtDoor(rep.atlas, rep.rules), kind: 'region-atlas' });
    }
    return { draft: false, wontPlay: null, members: strip(members), label };
}
