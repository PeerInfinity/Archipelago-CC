/**
 * The Cloudberry rows' build (⚖ the maintainer 2026-12-01: the panel plays the build the USER gives it; the
 * e2e is manual and local, with your own ZIP). `npm test -- … --batch=cloudberry --cloudberry-zip=<ZIP>`
 * hands it to the page: the harness (test_json/e2e/app.spec.js) serves it and names it in two page
 * params, `cloudberryTestZip` (the ZIP's bytes) and `cloudberryTestSite` (its unpacked files, a
 * same-origin served build). Without them every row REFUSES BY NAME — never a pass.
 *
 * ⚖ Rows set their own state: `ensureCloudberryTestBuild` DROPS the ZIP on the panel's drop zone (a
 * real `drop` event carrying a File, the path a user's drop takes) unless that very build is already
 * the one stored, and makes the stored build the session's choice with "remember" off.
 */
import appEventBus from '../../app/core/eventBus.js';
import { cloudberryBuildController } from '../cloudberryDemo/index.js';

export const PANEL = 'cloudberryDemoPanel';
/** The name the rows give the dropped ZIP (it is how a row knows the stored build is the run's own). */
export const TEST_ZIP_NAME = 'cloudberry-test-build.zip';
const STORE_TIMEOUT_MS = 120000;

const param = (name) => new URLSearchParams(globalThis.location?.search ?? '').get(name);
/** The run's build ZIP URL / served-site URL (null when the run was given none). */
export const testZipUrl = () => param('cloudberryTestZip');
export const testSiteUrl = () => param('cloudberryTestSite');

/** The panel's GAME iframe (not the waiting page, not the hidden generator frame). */
export function gameIframe() {
    return document.querySelector('iframe[src*="embed=1"][src*="loadRegionEvent"][src*="iframeId=cloudberryDemo"]');
}

export const controller = () => cloudberryBuildController();
export const picker = (name) => document.querySelector(`[data-cbk="${name}"]`);

/** The refusal every row makes with no build handed to the run. */
export function refuseWithoutBuild(tc) {
    const ok = !!testZipUrl();
    tc.reportCondition(ok ? 'this run was given a Cloudberry build (--cloudberry-zip)'
        : 'REFUSED: no Cloudberry build was handed to this run — npm test -- --mode=test-substrates --batch=cloudberry '
            + '--cloudberry-zip=<your build ZIP> (scripts/build_wasm_zip.sh in cloudberry-kingdom-fna-revival)', ok);
    return ok;
}

/** The panel mounted (its drop zone in the DOM). */
export async function panelMounted(tc) {
    appEventBus.publish('ui:activatePanel', { panelId: PANEL }, 'tests');
    const zone = await tc.pollForValue(() => picker('dropzone'), 'the Cloudberry panel\'s drop zone is in the DOM', 15000, 100);
    return zone ?? null;
}

/** Drop `file` on the panel's drop zone, the way a user's drop arrives. */
export function dropFile(zone, file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    zone.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
    zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}

/** The run's ZIP as a File (fetched from the harness route). */
export async function testZipFile() {
    const res = await fetch(testZipUrl(), { cache: 'no-store' });
    if (!res.ok) throw new Error(`the run's build ZIP answered ${res.status}`);
    return new File([await res.blob()], TEST_ZIP_NAME, { type: 'application/zip' });
}

/** Wait until the controller is idle; returns its state. */
export async function settled(tc, label, timeoutMs = STORE_TIMEOUT_MS) {
    return tc.pollForValue(() => { const s = controller().state(); return s.busy ? null : s; }, label, timeoutMs, 200);
}

/**
 * The run's build stored and chosen (remember off). `fresh` drops it again even when it is stored.
 * Returns `{ build }` (the stored build id) or null after a REFUSAL by name.
 */
export async function ensureCloudberryTestBuild(tc, { fresh = false } = {}) {
    if (!refuseWithoutBuild(tc)) return null;
    const c = controller();
    await c.load();
    await c.refresh();
    const zone = await panelMounted(tc);
    if (!zone) return null;
    let s = c.state();
    if (s.remember) await c.setRemember(false);
    if (fresh || s.meta?.sourceName !== TEST_ZIP_NAME) {
        let file;
        try { file = await testZipFile(); } catch (err) {
            tc.reportCondition(`the run's build ZIP is fetched (${err.message})`, false);
            return null;
        }
        const before = s.meta?.added ?? 0;
        dropFile(zone, file);
        s = await tc.pollForValue(() => {
            const x = c.state();
            return !x.busy && (x.error || (x.meta?.sourceName === TEST_ZIP_NAME && x.meta.added !== before)) ? x : null;
        }, 'the dropped ZIP is stored', STORE_TIMEOUT_MS, 200);
        tc.reportCondition(s && !s.error ? `the dropped ZIP is stored (build ${s.meta.build}, ${s.meta.files} files)`
            : `the dropped ZIP is stored (${s?.error ?? 'timed out'})`, !!s && !s.error);
        if (!s || s.error) return null;
    }
    if (c.state().resolved.kind !== 'stored') await c.useStored();
    s = await settled(tc, 'the stored build is chosen');
    const ok = s?.resolved?.kind === 'stored';
    tc.reportCondition(`the panel plays the stored build (${s?.description})`, ok);
    if (!ok) return null;
    await c.requireSite();
    return { build: s.meta.build ?? '' };
}
