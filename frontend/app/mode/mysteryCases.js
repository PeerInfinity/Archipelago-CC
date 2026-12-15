// mysteryCases.js - `?case=<game case id>`: which committed preset a hosted mystery case opens.
//
// Slice MYSTERY-MODE-1 (⚖ the maintainer 2026-12-14, f143f13d-3de1-42a3-8d07-b31c0f9cfdb4): one link per case,
// `?mode=mystery&case=<id>`, listed on the mystery index page. The id is the case's own name in the mystery game
// (the world's `slot_data.mystery.story`); the value is its preset directory under frontend/presets/. The table is
// pinned against the committed presets (mysteryCases.test.js): each entry's rules carry that story, and every story a
// committed preset carries has an entry.
//
// `case=` is read by modeDataLoader.resolveRulesOverride, after `rules=` and `game=`, in any mode.

/** The URL parameter. */
export const CASE_PARAM = 'case';

/** game case id → preset directory (frontend/presets/<dir>). */
export const MYSTERY_CASE_PRESETS = Object.freeze({
  'custom-house-fire': 'mystery_custom_house_fire',
  'noon-bell': 'action_nodes_noon_bell',
  'closing-film': 'action_nodes_closing_film',
  'same-monday': 'action_nodes_same_monday',
  'before-the-poll': 'action_nodes_before_the_poll',
  'last-tide': 'action_nodes_last_tide',
  'count-at-ten': 'action_nodes_count_at_ten',
});

/**
 * The preset directory of a case id, or null for an id the table does not know.
 * @param {string|null|undefined} caseId
 * @returns {string|null}
 */
export function presetForCase(caseId) {
  if (typeof caseId !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(MYSTERY_CASE_PRESETS, caseId) ? MYSTERY_CASE_PRESETS[caseId] : null;
}

/** The console line for an id the table does not know (the boot then loads the mode's default rules). */
export function unknownCaseMessage(caseId) {
  return `Unknown mystery case "${caseId}" in ?${CASE_PARAM}=; loading the mode's default rules. Known cases: ${
    Object.keys(MYSTERY_CASE_PRESETS).join(', ')}`;
}
