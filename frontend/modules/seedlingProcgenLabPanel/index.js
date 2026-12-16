/**
 * seedlingProcgenLabPanel: the Seedling Procgen Lab. One lab per module (slice `procgen-lab-split`,
 * ⚖ the maintainer 2026-12-14). Everything but the substrate is shared and lives
 * in the `procgenLab` module: `../procgenLab/registerLab.js`.
 */

import { labModuleInfo, labPanelClass, registerLabBus } from '../procgenLab/registerLab.js';

export const moduleInfo = labModuleInfo('seedling');

export function register(registrationApi) {
    // ⛓ Spelled here, not in the shared helper: the tutorials' panel census reads
    //   `registerPanelComponent(…)` off each module's own index.js.
    registrationApi.registerPanelComponent('seedlingProcgenLabPanel', labPanelClass('seedling'));
    registerLabBus(registrationApi);
}

/** Nothing to do at initialize: each panel instance owns its own iframe and subscriptions. */
export async function initialize() {}
