/**
 * closability.js — panels the user cannot close (⚖ the maintainer 2026-12-09, Q3 uuid
 * de1838e2: "I want to prevent the quick launch panel from closing").
 *
 * A module opts out of closing with `moduleInfo.closable: false`. Golden Layout
 * v2 reads `isClosable` from the item config only when it builds the item (the
 * tab hides its × and ignores a middle-click; a stack holding such a tab hides
 * its own × too), so every config handed to GL must carry it. That is done in
 * two places, both through this file:
 *   - `installClosabilityGuard` wraps the GL instance's `loadLayout` (boot, the
 *     preset/saved/JSON-panel layout swaps — they all go through the one
 *     instance) and `addItemAtLocation` (behind `addComponent`/`newComponent`);
 *   - panelManager's stack `addItem` (a reopen into its column) sets it itself.
 *
 * ⛔ IMPORTS NOTHING: pure, so module code and the procgen CLIs can import it
 * without pulling in Golden Layout or the panel manager.
 */

/**
 * The component types whose module says `closable: false`.
 * @param {Map<string, { moduleInfo?: object }>} panelComponents centralRegistry.getAllPanelComponents()
 * @returns {Set<string>}
 */
export function unclosableComponentTypes(panelComponents) {
  const types = new Set();
  for (const [componentType, details] of panelComponents ?? []) {
    if (details?.moduleInfo?.closable === false) types.add(componentType);
  }
  return types;
}

/**
 * A copy of a Golden Layout config (a whole layout, one item, or an array of
 * items) in which every component of an unclosable type has `isClosable:
 * false`. Other items are copied unchanged; the input is not mutated.
 * @param {*} config
 * @param {Set<string>} types
 */
export function lockUnclosable(config, types) {
  if (!types || types.size === 0 || config == null || typeof config !== 'object') return config;
  if (Array.isArray(config)) return config.map((item) => lockUnclosable(item, types));
  const out = { ...config };
  if (out.root) out.root = lockUnclosable(out.root, types);
  if (Array.isArray(out.content)) out.content = out.content.map((item) => lockUnclosable(item, types));
  if (out.type === 'component' && types.has(out.componentType)) out.isClosable = false;
  return out;
}

/**
 * Route a GL instance's config entry points through `lockUnclosable`. Idempotent.
 * @param {object} goldenLayout
 * @param {() => Set<string>} getTypes read each call, so a late registration counts
 */
export function installClosabilityGuard(goldenLayout, getTypes) {
  if (!goldenLayout || goldenLayout.__closabilityGuard) return goldenLayout;
  for (const name of ['loadLayout', 'addItemAtLocation']) {
    const original = goldenLayout[name];
    if (typeof original !== 'function') continue;
    goldenLayout[name] = function guarded(config, ...rest) {
      return original.call(this, lockUnclosable(config, getTypes()), ...rest);
    };
  }
  goldenLayout.__closabilityGuard = true;
  return goldenLayout;
}
