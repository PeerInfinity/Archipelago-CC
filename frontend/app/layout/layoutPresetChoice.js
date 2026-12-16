// layoutPresetChoice.js - which layout preset a boot loads.
//
// Frontend first load S4 (⚖ the maintainer 2026-12-08, liaison-12 uuid d25ebfe1, "All in order, tests full"):
// the `default` preset opens 11 panels and every other panel opens on demand (Quick Launch, ensurePanel).
// TEST MODES KEEP THE FULL LAYOUT: the `full` preset is the old `default` list, unchanged, so the in-app
// rows see the panels they saw before. ⚖ the maintainer 2026-12-10 (liaison-12 uuids 73db63e6, 43f18627, relayed by js-38):
// automation keeps it too ("Yes, full layout": navigator.webdriver, i.e. every Playwright-driven page, including
// the box/CI scripts that open the plain address). Mobile resolves exactly as the desktop does (⚖ the maintainer 2026-12-10,
// liaison-12 uuids cbab8746 and fb863981 Q1 "Small default + mode extras", superseding 43f18627 "Keep mobile as today";
// slice frontend-mobile-basics): a phone opens the small set plus the mode's extras; tests and automation keep `full`.
//
// Pure: the caller passes what it read (the activeLayout setting, the mode, the address query), so the
// same decision serves the desktop and the mobile boot and is pinned without a browser.

/** The preset the plain address opens: the small set. */
export const DEFAULT_LAYOUT_PRESET = 'default';

/** Today's full panel list. Test modes get it in place of `default`. */
export const FULL_LAYOUT_PRESET = 'full';

/**
 * A mode with panels of its own adds them to the small set in a preset named `default+<mode>` (⚖ the maintainer
 * 2026-12-10, relayed by js-38: "Check each individually. Give them the 11 plus whatever else they need";
 * `default+loops`, `default+flash`). Chosen by the MODE's name, so a stored setting (`activeLayout: "default"`
 * in a mode blob written before S4) still gets it.
 */
export const MODE_PRESET_PREFIX = `${DEFAULT_LAYOUT_PRESET}+`;

/** The small set or a mode's small set (`default`, `default+loops`, …): what test modes and automation replace. */
export function isSmallPreset(id) {
    return id === DEFAULT_LAYOUT_PRESET || (typeof id === 'string' && id.startsWith(MODE_PRESET_PREFIX));
}

/** `?layoutPreset=<id>` loads that preset whatever else holds. (`?layout=` already means mobile/desktop.) */
export const LAYOUT_PRESET_PARAM = 'layoutPreset';

/** The reasons `resolveLayoutPresetId` reports, for the boot log and the pins. */
export const LAYOUT_PRESET_REASONS = Object.freeze({
    PARAM: 'param',
    TEST_MODE: 'test-mode',
    AUTOMATION: 'automation',
    MODE: 'mode',
    SETTING: 'setting',
});

/** A test mode: every `test*` entry of modes.json (`?mode=test`, `test-substrates`, `test-spoilers`, …). */
export function isTestMode(activeMode) {
    return typeof activeMode === 'string' && activeMode.startsWith('test');
}

/**
 * Decide the layout preset a boot loads. The mobile layout decides the same way (it opens only a small preset's
 * panels; mobileLayoutManager.js).
 *
 * In order:
 * 1. `?layoutPreset=<id>` naming a preset that exists → that preset.
 * 2. the setting is a small set (`default`, `default+<mode>`) and the mode is a test mode → `full` (when the
 *    presets have one).
 * 3. the same, and the page is driven by automation (navigator.webdriver) → `full`.
 * 4. the setting is `default` and a preset `default+<mode>` exists → that preset (the mode's extra panels).
 * 5. otherwise the setting, unchanged. An explicit non-default setting (metamath, compact, custom, …) is
 *    never replaced.
 *
 * @param {object} input
 * @param {string} [input.settingId='default'] - the `activeLayout` setting.
 * @param {string} [input.activeMode='default'] - the boot's mode.
 * @param {string} [input.search=''] - `window.location.search`.
 * @param {boolean} [input.webdriver=false] - `navigator.webdriver` (Playwright, Puppeteer, CDP drivers).
 * @param {boolean} [input.mobile=false] - the boot uses the mobile layout. Recorded by the caller; it does not change
 *   the decision (frontend-mobile-basics).
 * @param {object|null} [input.presets=null] - the loaded layout presets (id → config); null skips the
 *   existence checks.
 * @returns {{ id: string, reason: string }}
 */
export function resolveLayoutPresetId({
    settingId = DEFAULT_LAYOUT_PRESET, activeMode = 'default', search = '', webdriver = false, presets = null,
} = {}) {
    const has = (id) => presets == null || Object.prototype.hasOwnProperty.call(presets, id);
    let forced = null;
    try {
        // A typed `?layoutPreset=default+loops` arrives with its `+` decoded as a space: put it back.
        forced = new URLSearchParams(search || '').get(LAYOUT_PRESET_PARAM)?.replace(/ /g, '+') ?? null;
    } catch {
        forced = null;
    }
    if (forced && has(forced)) return { id: forced, reason: LAYOUT_PRESET_REASONS.PARAM };

    const setting = settingId || DEFAULT_LAYOUT_PRESET;
    if (isSmallPreset(setting) && has(FULL_LAYOUT_PRESET)) {
        if (isTestMode(activeMode)) return { id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.TEST_MODE };
        if (webdriver) return { id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.AUTOMATION };
    }
    const modePreset = `${MODE_PRESET_PREFIX}${activeMode}`;
    if (setting === DEFAULT_LAYOUT_PRESET && presets != null && Object.prototype.hasOwnProperty.call(presets, modePreset)) {
        return { id: modePreset, reason: LAYOUT_PRESET_REASONS.MODE };
    }
    return { id: setting, reason: LAYOUT_PRESET_REASONS.SETTING };
}
