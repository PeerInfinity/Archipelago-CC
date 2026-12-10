// layoutPresetChoice.js - which layout preset a boot loads.
//
// Frontend first load S4 (⚖ Robert 2026-12-08, liaison-12 uuid d25ebfe1, "All in order, tests full"):
// the `default` preset opens 11 panels and every other panel opens on demand (Quick Launch, ensurePanel).
// TEST MODES KEEP THE FULL LAYOUT: the `full` preset is the old `default` list, unchanged, so the in-app
// rows see the panels they saw before. ⚖ Robert 2026-12-10 (liaison-12 uuids 73db63e6, 43f18627, relayed by js-38):
// automation keeps it too ("Yes, full layout": navigator.webdriver, i.e. every Playwright-driven page, including
// the box/CI scripts that open the plain address), and mobile stays as today ("Keep mobile as today": `full`).
//
// Pure: the caller passes what it read (the activeLayout setting, the mode, the address query), so the
// same decision serves the desktop and the mobile boot and is pinned without a browser.

/** The preset the plain address opens: the small set. */
export const DEFAULT_LAYOUT_PRESET = 'default';

/** Today's full panel list. Test modes get it in place of `default`. */
export const FULL_LAYOUT_PRESET = 'full';

/** `?layoutPreset=<id>` loads that preset whatever else holds. (`?layout=` already means mobile/desktop.) */
export const LAYOUT_PRESET_PARAM = 'layoutPreset';

/** The reasons `resolveLayoutPresetId` reports, for the boot log and the pins. */
export const LAYOUT_PRESET_REASONS = Object.freeze({
    PARAM: 'param',
    TEST_MODE: 'test-mode',
    AUTOMATION: 'automation',
    MOBILE: 'mobile',
    SETTING: 'setting',
});

/** A test mode: every `test*` entry of modes.json (`?mode=test`, `test-substrates`, `test-spoilers`, …). */
export function isTestMode(activeMode) {
    return typeof activeMode === 'string' && activeMode.startsWith('test');
}

/**
 * Decide the layout preset a boot loads.
 *
 * In order:
 * 1. `?layoutPreset=<id>` naming a preset that exists → that preset.
 * 2. the setting is `default` and the mode is a test mode → `full` (when the presets have one).
 * 3. the setting is `default` and the page is driven by automation (navigator.webdriver) → `full`.
 * 4. the setting is `default` on the MOBILE layout → `full`: mobile creates every panel whatever the preset and
 *    takes only their order from it, so `full` keeps the mobile tab order as it was.
 * 5. otherwise the setting, unchanged. An explicit non-default setting (metamath, compact, custom, …) is
 *    never replaced.
 *
 * @param {object} input
 * @param {string} [input.settingId='default'] - the `activeLayout` setting.
 * @param {string} [input.activeMode='default'] - the boot's mode.
 * @param {string} [input.search=''] - `window.location.search`.
 * @param {boolean} [input.webdriver=false] - `navigator.webdriver` (Playwright, Puppeteer, CDP drivers).
 * @param {boolean} [input.mobile=false] - the boot uses the mobile layout.
 * @param {object|null} [input.presets=null] - the loaded layout presets (id → config); null skips the
 *   existence checks.
 * @returns {{ id: string, reason: string }}
 */
export function resolveLayoutPresetId({
    settingId = DEFAULT_LAYOUT_PRESET, activeMode = 'default', search = '', webdriver = false, mobile = false, presets = null,
} = {}) {
    const has = (id) => presets == null || Object.prototype.hasOwnProperty.call(presets, id);
    let forced = null;
    try {
        forced = new URLSearchParams(search || '').get(LAYOUT_PRESET_PARAM);
    } catch {
        forced = null;
    }
    if (forced && has(forced)) return { id: forced, reason: LAYOUT_PRESET_REASONS.PARAM };

    const setting = settingId || DEFAULT_LAYOUT_PRESET;
    if (setting === DEFAULT_LAYOUT_PRESET && has(FULL_LAYOUT_PRESET)) {
        if (isTestMode(activeMode)) return { id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.TEST_MODE };
        if (webdriver) return { id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.AUTOMATION };
        if (mobile) return { id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.MOBILE };
    }
    return { id: setting, reason: LAYOUT_PRESET_REASONS.SETTING };
}
