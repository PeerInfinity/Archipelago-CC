/**
 * procgenCore/levelSetReference.testkit — **THE OLD RULES FILE, MADE ON PURPOSE** (the self-contained lab set, SC1).
 *
 * Since SC1 a lab-written rules.json carries its level set beside the reference (`region_atlas[p].level_set_document` and
 * `atlas_document`), so the rules alone play. The rows whose claim is about rules that carry
 * ONLY the reference (no set reaches the host → slice G's refusal; the document library fills the set; a deleted
 * version → G; a tampered carried set → G) keep that claim by handing over `referenceOnlyRules(rules)`: exactly what a
 * rules.json written before SC1 is. ⛔ One helper, so "an old file" is spelled once.
 * Game-neutral and pure; tests only (vitest and in-app rows).
 */
import { ATLAS_DOCUMENT_KEY } from './carriedAtlas.js';
import { LEVEL_SET_DOCUMENT_KEY } from './levelSetReference.js';

/**
 * A copy of `rules` with every slot's carried documents removed — the level set and the atlas (`atlas_document`) — and
 * the references kept. `rules` is not touched.
 */
export function referenceOnlyRules(rules) {
    const out = structuredClone(rules);
    for (const slot of Object.values(out?.region_atlas ?? {})) {
        if (slot && typeof slot === 'object') {
            delete slot[LEVEL_SET_DOCUMENT_KEY];
            delete slot[ATLAS_DOCUMENT_KEY];
        }
    }
    return out;
}
