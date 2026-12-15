/**
 * procgenLab — **WHAT THE TWO PROCGEN LABS SHARE.** No panel of its own.
 *
 * Slice `procgen-lab-split` (⚖ the maintainer 2026-12-14, Q2: "Make a separate
 * module for the components that the two panels share"). The labs are
 * `mazeProcgenLabPanel` and `seedlingProcgenLabPanel`; each hosts one
 * substrate's standalone lab page in an iframe (`procgenLabPanelUI.js`, here).
 * See `README.md` beside this file.
 *
 * ⛔ THIS MODULE OWNS NO PAGE AND NO PANEL. `mazeRoom/lab.html` and
 * `seedlingDemo/watch.html` are standalone documents that work with no host at
 * all; the lab modules open them, address them, and mirror what they say.
 *
 * What it owns: the saved-lab-sets database, declared ONCE here for every
 * writer (both lab pages write it; the declared-twice pin refuses a second
 * declaration). ⛔ It registers NO bus event: a disabled module is never
 * registered, and the labs must keep working whatever its box says, so each lab
 * registers its own (`registerLab.js`).
 */

import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { SHARED_LAB_MODULE_ID } from './labModules.js';

export const moduleInfo = {
    name: SHARED_LAB_MODULE_ID,
    title: 'Procgen Labs (shared)',
    description: 'What the Maze and Seedling Procgen Labs share: their code and the lab sets you save. It has no panel of its own.',
    storage: [
        { idb: 'archipelago-cc-document-library', kind: STORAGE_KINDS.user, label: 'Lab sets: saved versions and drafts (document library)' },
    ],
};

/** Nothing to register: the labs register their own panels and bus declarations. */
export function register() {}

/** Nothing to initialize: there is no singleton behind the labs. */
export async function initialize() {}
