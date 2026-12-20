/**
 * apworldEditor/regionBlockInputs — **EVERYTHING A REGION BLOCK ON THE REGIONS TAB IS DRAWN FROM**, in one place
 * (APWORLD-EDITOR-SPEED-1, ⚖ the maintainer 2026-12-19, 64806fbd-b963-4638-a7bb-df67297f62e5).
 *
 * The tab keeps a block whose inputs are the same as when it was drawn, and draws the others again.
 *
 * ➕ **DOES A BLOCK READ SOMETHING NEW? Add it to this file:** to `regionBlockInputs` if it differs per region, to
 * `sharedBlockInputs` if every block reads it. What you forget costs speed and nothing else in two cases: any part of the
 * document other than the two per-region maps, and any field of the panel that no list below names, draws every block
 * when it changes. ⛔ NOT caught that way: a block that reads ANOTHER region's data, a module's own state, or the inside
 * of a Map a listed field holds. Those have to be added by hand.
 */

import { getRegionEditor } from '../procgenPipeline/regionEditors.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { DOCUMENT_KEY_EDITORS } from './documentKeys.js';

/** The document's two per-region maps: compared region by region. Every other key is compared whole. */
const PER_REGION_KEYS = Object.freeze(['regions', 'preset_sidecars']);

/** Panel fields a block reads: `regionBlockInputs` says what each means for one region. */
export const FIELDS_READ_PER_REGION = Object.freeze([
    '_selectedRegion', '_expandedSidecarJson', '_regionGen', '_opRowMessage', '_lostEvents', '_roomVerdicts',
    // read only inside an open JSON view, and a block with one is drawn every time
    '_rulesSchema', '_schemaError', '_schemaPending',
]);

/** Panel fields no block reads: the panel's own frame, other tabs, caches of the document, what is drawn now. */
export const FIELDS_NOT_READ = Object.freeze([
    'container', 'componentState', 'eventBus', 'rootElement', 'tabBar', 'tabButtons', 'statusLabel', 'validationBar', 'issuesExpanded',
    'scrollContainer', 'playerSelect', 'playerSlotsNote', 'applyButton', 'undoButton', 'clearButton', 'reloadButton',
    'downloadButton', 'apworldButton', 'apworldNameInput', 'apworldLossyInput', 'apworldLossyRecord', '_apworldBuilding',
    '_focusHandler', '_keyHandler', 'isInitialized',
    'rawJsonUnsubscribe', 'loadRulesUnsubscribe', 'selectRegionUnsubscribe', 'settingsUnsubscribe', 'sphereLogUnsubscribe',
    '_opMessage', '_mapCache', '_mapMove', '_validationCache', '_sidecarIssueCache', '_nameCache', '_itemList', '_pickerFamily',
    'roomEditorSession', '_regionGenSeeds', '_regionGenTicker', '_regionGenLastRun',
    '_initialise', '_initialiseTicker', '_initialiseLastRun', '_rawDraft', '_rawEdited', 'rawEditorView', 'rawStatus',
    '_expandedKeys', '_sidecarListOpen', '_placementFilter', '_appliedDocs', '_chosenPlayer', '_originSourceName',
    '_drawnRegions', '_touchedBlocks',
]);
const CLASSIFIED = new Set([...FIELDS_READ_PER_REGION, ...FIELDS_NOT_READ, 'rulesDoc']);

/** How full a container is, so that a Map, Set or list that grew in place counts as changed. */
const fillOf = (v) => (v && typeof v === 'object' ? v.size ?? v.length ?? null : null);

/**
 * What every block reads. One difference here, and the whole tab is drawn.
 *
 * @param {object} panel the `ApworldEditorUI`
 * @returns {Array<*>}
 */
export function sharedBlockInputs(panel) {
    const doc = panel.rulesDoc;
    const out = ['document'];
    for (const key of Object.keys(doc)) if (!PER_REGION_KEYS.includes(key)) out.push(key, doc[key]);
    out.push('panel');
    for (const field of Object.keys(panel)) if (!CLASSIFIED.has(field)) out.push(field, panel[field], fillOf(panel[field]));
    // the names every picker offers (a name that is gone reads "(missing)"), in their order
    out.push('names', JSON.stringify([panel._regionNames(), panel._allLocationNames()]));
    // what the room's buttons ask: every registered substrate, its room editor, and whether the pipeline panel is there
    out.push('substrates');
    for (const entry of substrateRegistry.getAll()) out.push(entry);
    const rooms = Object.values(doc.preset_sidecars?.[panel.playerId] ?? {});
    for (const id of new Set(rooms.map((e) => e?.substrate))) out.push(id, getRegionEditor(id) !== null);
    out.push('pipeline', panel._panelRefusal(DOCUMENT_KEY_EDITORS.procgen_metadata?.panelId));
    return out;
}

/**
 * What each region's own block reads besides. `null` = draw this one every time.
 *
 * @param {object} panel the `ApworldEditorUI`
 * @returns {(name: string) => Array<*>|null}
 */
export function regionBlockInputs(panel) {
    const doc = panel.rulesDoc;
    const p = panel.playerId;
    const regions = panel._regions();
    const rooms = doc.preset_sidecars?.[p] ?? {};
    // ⛔ An issue can be about OTHER regions too (two of them on one cell), so the sentences are compared, not the room.
    const issues = new Map();
    for (const i of panel._sidecarIssues()) issues.set(i.region, `${issues.get(i.region) ?? ''}${JSON.stringify(i)}`);
    const lost = panel._lostEventWarnings().filter((w) => w.player === String(p));
    const gen = panel._regionGen;
    const said = panel._opRowMessage;
    return (name) => {
        const key = `${p}|${name}`;
        if (panel._expandedSidecarJson.has(`regions|${key}`)) return null;
        if (gen && String(gen.player) === String(p) && gen.region === name) return null;
        const verdict = panel._roomVerdicts.get(key);
        return [
            regions[name], rooms[name], issues.get(name) ?? '',
            panel._selectedRegion === name,
            said?.sidecar === key ? said : null,
            lost.filter((w) => w.regions.includes(name)).map((w) => `${w.kind} ${w.text}`).join('\n'),
            // ⛔ a verdict counts only for the record it was asked about
            verdict?.doc === doc ? verdict : null,
        ];
    };
}

/** Are two input lists the same, value by value? `null` (draw every time) is never the same as anything. */
export function sameInputs(a, b) {
    return !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}
