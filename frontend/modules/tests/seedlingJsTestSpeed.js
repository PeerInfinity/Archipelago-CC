/**
 * Play a Seedling JS test row at a faster GAME SPEED, and put the setting back after.
 *
 * ⚖ (Robert, 2026-12-03, the test-audit questions, Q1 "Yes"): the Seedling JS test rows run at 4× game speed. ONE row
 * stays at 1× as the real-time control (`seedling-js-runtime-generated-room`: it steers by KEYS on a wall-clock walker,
 * so it is the row that plays the page the way a person does), and the frame-clock rows stay at 1× (they count frames
 * or hold solves on wall time: `solver-keeps-the-frame-clock`, `graphics-one-fade-per-crossing`, `solver-stop-button`).
 *
 * The speed is `flashPanel.seedlingJsSpeed` (`seedlingGameSpeedSettings.js`), which is PRESENTATION ONLY: the run is the
 * same tick sequence at every speed (`jsRuntimeClock.js`). It is set as a SESSION override before the row mounts the
 * page (so the page boots at `?speed=4`) and the panel applies a change live. The person's saved speed is never
 * written: a session override that was there before is put back; otherwise the override is cleared.
 *
 * `runtimeDigest(rt)` is the premise's witness (slice test-audit-seedling-pace, W0): the page's tick-stamped events
 * (type, tick and the tick-exact fields; never a message, which can carry wall-clock times) — equal at 1× and 4× when
 * the speed is presentation only. The wrapper logs it for every page the row ran, so any run is a sample.
 */
import settingsManager from '../../app/core/settingsManager.js';
import { SPEED_SETTING_KEY } from '../flashPanel/seedlingGameSpeedSettings.js';

export const TEST_SEEDLING_JS_SPEED = 4;

/** FNV-1a, 32 bit, hex. */
function fnv(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i += 1) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

const EVENT_FIELDS = ['t', 'type', 'solver', 'state', 'from', 'to', 'level', 'x', 'y', 'tag', 'kind', 'why', 'clear'];

/** One event as tick-exact text: the listed fields only. */
const eventText = (e) => EVENT_FIELDS.map((k) => (e?.[k] === undefined ? '' : String(e[k]))).join(',');

/** The page's events, digested: `{events, lastTick, digest, kinds}` (kinds = the digest with every tick dropped). */
export function runtimeDigest(rt) {
    const events = Array.isArray(rt?.events) ? rt.events : [];
    const text = events.map(eventText).join('|');
    const kinds = events.map((e) => eventText({ ...e, t: undefined })).join('|');
    return { events: events.length, lastTick: events.length ? events[events.length - 1].t : null, digest: fnv(text), kinds: fnv(kinds) };
}

/**
 * Wrap a row's test function: the row runs at `speed` (default `TEST_SEEDLING_JS_SPEED`). While it runs, every JS
 * runtime page the Flash panel mounts is remembered (polled), and its digest is logged at the end.
 */
export function atSeedlingJsTestSpeed(fn, { speed = TEST_SEEDLING_JS_SPEED } = {}) {
    const wrapped = async function atTestSpeed(tc) {
        // the Flash panel's JS page (imported when the row runs: no static edge into the panel's module graph)
        let getRuntime = null;
        try {
            const { getActivePanelInstance } = await import('../flashPanel/index.js');
            getRuntime = () => {
                const p = getActivePanelInstance();
                const el = p ? document.getElementById(p.flashObjectId) : null;
                return el?.contentWindow?.__seedlingJsRuntime ?? null;
            };
        } catch { /* no digest; the row still runs at the speed */ }
        const hadOverride = settingsManager.hasOverride?.(SPEED_SETTING_KEY) === true;
        let before;
        if (hadOverride) {
            try { before = await settingsManager.getSetting(SPEED_SETTING_KEY); } catch { /* cleared below instead */ }
        }
        const seen = [];
        const look = () => {
            try {
                const rt = getRuntime?.() ?? null;
                if (rt && !seen.includes(rt)) seen.push(rt);
            } catch { /* a frame that is gone */ }
        };
        const timer = getRuntime ? setInterval(look, 200) : null;
        try {
            await settingsManager.updateSetting(SPEED_SETTING_KEY, speed, { persist: false });
            tc.log(`game speed = ${speed}× (session override, the test rows' pace)`);
            return await fn(tc);
        } finally {
            if (timer) clearInterval(timer);
            look();
            seen.forEach((rt, i) => {
                const d = runtimeDigest(rt);
                tc.log(`W0-DIGEST page ${i + 1}/${seen.length} at ${speed}×: events ${d.events}, last tick ${d.lastTick}, `
                    + `ticks+events ${d.digest}, events ${d.kinds}`);
            });
            try {
                if (hadOverride && before !== undefined) await settingsManager.updateSetting(SPEED_SETTING_KEY, before, { persist: false });
                else await settingsManager.clearOverride(SPEED_SETTING_KEY);
            } catch { /* best effort */ }
        }
    };
    // the registry tells test functions apart by NAME (`jsSaveIsolation.js` keeps it the same way)
    Object.defineProperty(wrapped, 'name', { value: fn.name });
    return wrapped;
}
