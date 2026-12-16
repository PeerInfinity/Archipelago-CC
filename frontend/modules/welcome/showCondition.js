/**
 * showCondition.js — PURE: does the welcome card show on this page load?
 * (S3 frontend first load, design check §3 variant A1.) Imports nothing, so a
 * vitest can hand it every input as a fixture.
 *
 * ⚖ the maintainer 2026-12-08 (liaison-12 uuid d25ebfe1, "Overlay, Adventure behind"):
 * it never shows for test modes, tutorial links or addresses that name a
 * game. It shows only when ALL of these hold:
 *   - the effective mode is `default`;
 *   - the address carries none of SUPPRESSING_PARAMS;
 *   - the world did not come from a restore (RESTORED_RULES_SOURCES);
 *   - the setting `generalSettings.showWelcome` is on.
 * `?welcome=1` forces it and `?welcome=0` suppresses it, ahead of everything else.
 *
 * Each clause is its own branch and its own reason. ⚖ the maintainer 2026-12-10 (uuid
 * bac6b7b0): "Off under automation" (navigator.webdriver → no card; ?welcome=1
 * still forces it) and "Broad list" (SUPPRESSING_PARAMS below, plus a framed
 * page; a plain ?reset=true still shows the card).
 */

/** The setting that "Don't show this again" writes (declared in coreSettingsSchemas.js). */
export const SHOW_WELCOME_SETTING = 'generalSettings.showWelcome';
export const SHOW_WELCOME_DEFAULT = true;

/** `?welcome=1` forces the card, `?welcome=0` suppresses it. */
export const WELCOME_PARAM = 'welcome';

/** The only mode the card shows in. */
export const WELCOME_MODE = 'default';

/**
 * Address parameters that name a game or a start intent: any one suppresses the card.
 * mode (every test mode, and ?mode=reset by the option's literal text), rules / game (a world named
 * by the address), tutorial (a tutorial link), autoConnect / server / playerName (a connect link),
 * metagame (a metagame config), iframe (an iframe panel opened by the address), focusPanel (a
 * panel picked by the address).
 */
export const SUPPRESSING_PARAMS = Object.freeze([
    'mode', 'rules', 'game', 'tutorial', 'autoConnect', 'server', 'playerName', 'metagame', 'iframe', 'focusPanel',
]);

/**
 * The rules sources (modeDataLoader.js `dataSources.rulesConfig.source`) that mean the user's own
 * world came back: `sessionRestore` (generalSettings.restoreLastWorld) and `localStorage` (a mode blob
 * that carries rulesConfig). Every other source (file, fallback, alphabeticalFallback,
 * hardcodedFallback, urlOverride) is the boot's own choice.
 */
export const RESTORED_RULES_SOURCES = Object.freeze(['sessionRestore', 'localStorage']);

/** Why the card is (not) shown; `shown` is true only for FORCED and SHOWN. */
export const REASONS = Object.freeze({
    FORCED: 'forced',              // ?welcome=1
    PARAM_OFF: 'param-off',        // ?welcome=0
    AUTOMATION: 'automation',      // navigator.webdriver (Playwright, Puppeteer, CDP drivers)
    FRAMED: 'framed',              // the app is inside another page's frame
    MODE: 'mode',                  // the effective mode is not `default`
    PARAM: 'param',                // a SUPPRESSING_PARAMS entry is in the address
    RESTORED: 'restored',          // the world came from a restore
    SETTING_OFF: 'setting-off',    // "Don't show this again"
    SHOWN: 'shown',
});

/**
 * @param {object} input
 * @param {string} [input.search]       location.search
 * @param {string} [input.activeMode]   the effective mode (window.G_currentActiveMode)
 * @param {string|null} [input.rulesSource] G_combinedModeData.dataSources.rulesConfig.source
 * @param {boolean} [input.showWelcome] the setting (undefined → SHOW_WELCOME_DEFAULT)
 * @param {boolean} [input.framed]      window.top !== window
 * @param {boolean} [input.webdriver]   navigator.webdriver
 * @returns {{ shown: boolean, reason: string, param?: string }}
 */
export function welcomeDecision({
    search = '',
    activeMode = WELCOME_MODE,
    rulesSource = null,
    showWelcome = SHOW_WELCOME_DEFAULT,
    framed = false,
    webdriver = false,
} = {}) {
    const params = new URLSearchParams(search);
    const forced = params.get(WELCOME_PARAM);
    if (forced === '1') return { shown: true, reason: REASONS.FORCED };
    if (forced === '0') return { shown: false, reason: REASONS.PARAM_OFF };
    if (webdriver) return { shown: false, reason: REASONS.AUTOMATION };
    if (framed) return { shown: false, reason: REASONS.FRAMED };
    if (activeMode !== WELCOME_MODE) return { shown: false, reason: REASONS.MODE };
    const param = SUPPRESSING_PARAMS.find((p) => params.has(p));
    if (param) return { shown: false, reason: REASONS.PARAM, param };
    if (RESTORED_RULES_SOURCES.includes(rulesSource)) return { shown: false, reason: REASONS.RESTORED };
    if ((showWelcome ?? SHOW_WELCOME_DEFAULT) === false) return { shown: false, reason: REASONS.SETTING_OFF };
    return { shown: true, reason: REASONS.SHOWN };
}

/** `welcomeDecision(input).shown`. */
export function shouldShowWelcome(input) {
    return welcomeDecision(input).shown;
}
