/**
 * seedlingDemo/modelBuild — **WHICH BUILD THE MODEL SPEAKS FOR** (slice seedling-fidelity-p4hport).
 *
 * ⛓ THE MODEL ASKS THE BUILD, AS `apChestRoster.js` DOES. A build's manifest `capabilities` (`builds.json`) say what
 * its game does; the model reads the same words and picks the arm:
 *   · `bossdraws` (p4h, Seedling `p4h-as3` 0ea17b675a): the nine L57/L112 gameplay sites read `Pattern.vdc` over the
 *     bosses' own counters — `finalBossRng.OwlPatternStream`, `tentacleBeast.TentaclePatternStream` — so every entry
 *     is the same fight and no seed premise or re-entry refusal is owed (`levelRun`);
 *   · anything else: today's seeded `OwlDrawStream` / `TentacleDrawStream`, byte for byte.
 *
 * ⛔ A CALLER THAT NAMES NO BUILD GETS p4h's ANSWER (since P2, the p4g → p4h default move; p4g's before it).
 * `null`/`undefined` capabilities resolve to `modelBuildDefault()`, which is the default build's word list
 * (`P4H_CAPABILITIES`, held equal to `builds.json`'s `role: 'default'` row by `fidelityP4hPort.test.js`; p4g, now a
 * `control`, keeps `P4G_CAPABILITIES`, held equal to its row there too). There is no data path from a tape
 * to this choice: only code passes `capabilities`.
 *
 * ⚠ `setModelBuildDefault` exists for MEASUREMENT ONLY (a vitest setup file that asks a whole test file "what would
 * p4h say"); it returns its own restore. Nothing committed calls it outside a test.
 */

import { BOSS_DRAWS_CAPABILITY } from '../flashPanel/seedlingRandomizerEligibility.js';

/** p4g's (`seedling_bot_ap_p4g`, the default until P2, a `control` since) manifest capabilities, in the manifest's order. */
export const P4G_CAPABILITIES = Object.freeze(['arm', 'apitem', 'hold', 'tag', 'freeze', 'sincebegin', 'bossreport']);

/** The default build (`seedling_bot_ap_p4h`, since P2)'s manifest capabilities, in the manifest's order. */
export const P4H_CAPABILITIES = Object.freeze([...P4G_CAPABILITIES,
    'secondaries', 'apchest', 'activators', 'checkpoint', 'bossdraws', 'sosave']);

/**
 * ⛓ fidelity JSCHEST — THE BUILD THE JS RUNTIME MODELS (⚖ the maintainer 2026-12-31, "Yes, A."): p4g's words plus
 * `apchest`, so an AP chest (`<apitem kind="chest">`) is the Solid chest opened only from the line under it
 * (`Chest.as:62-63` = `APChest.as:75`). ⛓ And `bossdraws` (⚖ the maintainer 2027-01-01, the Owl question's option A):
 * the L57 and L112 fights read p4h's fixed patterns, the same on every entry. This overrides the P2 pin, which had kept
 * both on p4g's seeded draws here. Nothing else of p4h's: no reader words the page does not serve.
 */
export const JS_RUNTIME_MODEL_CAPABILITIES = Object.freeze([...P4G_CAPABILITIES, 'apchest', 'bossdraws']);

let defaultCapabilities = P4H_CAPABILITIES;

/** The capabilities a caller that names no build is answered for (p4h's, unless a measurement swapped them). */
export const modelBuildDefault = () => defaultCapabilities;

/**
 * MEASUREMENT ONLY: answer every caller that names no build as `capabilities` would. Returns the restore.
 * @param {string[]} capabilities
 * @returns {() => void}
 */
export function setModelBuildDefault(capabilities) {
    if (!Array.isArray(capabilities)) throw new TypeError('setModelBuildDefault: capabilities must be an array');
    const was = defaultCapabilities;
    defaultCapabilities = Object.freeze([...capabilities]);
    return () => { defaultCapabilities = was; };
}

/** A caller's capabilities, or the default's when it named none. */
export const resolveModelCapabilities = (capabilities) => (capabilities ?? defaultCapabilities);

/** Does this build read the L57/L112 patterns (`Pattern.vdc`) instead of `Math.random`? */
export const declaresBossDraws = (capabilities) => resolveModelCapabilities(capabilities).includes(BOSS_DRAWS_CAPABILITY);

