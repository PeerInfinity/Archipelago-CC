/**
 * procgenLab/labModules — **ONE LAB, ONE MODULE, ONE NAME.** The table every
 * caller reads to go from a substrate to its lab panel.
 *
 * Slice `procgen-lab-split` (⚖ the maintainer 2026-12-14, Q1 "Split into two
 * panels"): the labs were ONE module opened twice with `{substrate}` in its
 * componentState. Every catalogue in the app is keyed by module or by
 * componentType (Modules panel, Quick Launch, phone tabs, Mobile Layout, the
 * saved arrangement, `ui:activatePanel`), so the second lab had no entry of its
 * own anywhere: on a phone there was no way to open the Seedling lab at all.
 * Now each lab is its own module and the shared code lives here, in the
 * `procgenLab` module (which owns no panel).
 *
 * ⛔ PURE DATA, NO IMPORTS. `regionEditors.js`, `documentLinks.js` and
 * `labRoomEditor.js` read this, and `labRoomEditor` is imported by the
 * standalone `lab.html`, which must not pull the app's bus into its graph.
 *
 * ⛓ The TITLE is the module title, the desktop tab title, the phone tab label,
 * the Mobile Layout row and the name every refusal tells the reader to open.
 * One string per lab, so those cannot drift apart. `shortName` is the lab inside a sentence (`labOpeningTexts.js`).
 */

/** The module that owns the shared code and the saved lab sets. It has no panel. */
export const SHARED_LAB_MODULE_ID = 'procgenLab';

export const LAB_MODULES = Object.freeze({
    maze: Object.freeze({
        substrate: 'maze',
        moduleId: 'mazeProcgenLabPanel',
        componentType: 'mazeProcgenLabPanel',
        title: 'Maze Procgen Lab',
        shortName: 'maze lab',
        description: 'Shows the maze lab page in the app: send it a level, take its level back, or open it standalone.',
    }),
    seedling: Object.freeze({
        substrate: 'seedling',
        moduleId: 'seedlingProcgenLabPanel',
        componentType: 'seedlingProcgenLabPanel',
        title: 'Seedling Procgen Lab',
        shortName: 'Seedling lab',
        description: 'Shows the Seedling lab page in the app: send it a level, take its level back, or open it standalone.',
    }),
});

/** The lab entry for a substrate (`'maze'` / `'seedling'`), or null. */
export function labModuleFor(substrate) {
    return Object.hasOwn(LAB_MODULES, substrate) ? LAB_MODULES[substrate] : null;
}

/** The lab entry whose module id OR componentType is `id`, or null. */
export function labModuleById(id) {
    return Object.values(LAB_MODULES).find((m) => m.moduleId === id || m.componentType === id) ?? null;
}

/** Every lab panel's componentType, in desktop order (Maze, then Seedling). */
export const LAB_COMPONENT_TYPES = Object.freeze(Object.values(LAB_MODULES).map((m) => m.componentType));
