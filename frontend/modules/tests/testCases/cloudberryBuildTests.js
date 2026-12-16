/**
 * In-app tests for the Cloudberry panel's BUILD (⚖ the maintainer 2026-12-01): a dropped ZIP plays, a reload
 * keeps it, Forget brings the drop zone back, a picked folder plays, a URL plays a served build, the
 * service worker updates without losing the build, and with no build the panel says so in words.
 *
 * ⚖ Rows set their own state: each stores the run's build itself (cloudberryTestBuild.js drops the
 * `--cloudberry-zip` ZIP on the panel) and puts the choice it found back in `finally`. The no-build row
 * is the batch's ONE on-push smoke row (config `batch: "fast"`): it needs no build, so it runs anywhere.
 *
 * "A reload": the in-app runner lives in the page, so it cannot reload it. A row makes what a reload
 * makes — the session's overrides gone (`settingsManager.clearOverride`), a NEW controller reading
 * settings and Cache Storage from scratch — and asserts what that controller would play.
 *
 * Runs only in the test-substrates mode (enabled:false; the full module config).
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { createBuildController, NO_BUILD_MESSAGE } from '../../cloudberryDemo/buildController.js';
import { cloudberryGenerator } from '../../cloudberryDemo/cloudberryGeneration.js';
import { REMEMBER_KEY, SOURCE_KIND_KEY, SOURCE_URL_KEY } from '../../cloudberryDemo/cloudberrySource.js';
import { readZip } from '../../cloudberryDemo/zipBuild/zip.js';
import { buildUrls, ensureWorker, readMeta } from '../../cloudberryDemo/zipBuild/buildStore.js';
import {
    controller, ensureCloudberryTestBuild, gameIframe, panelMounted, picker, refuseWithoutBuild, settled,
    testSiteUrl, testZipFile,
} from '../cloudberryTestBuild.js';

const CATEGORY = 'cloudberrySubstrate';
const SEED = 'AP_14089154938208861744';
const PRESET_RULES = `./presets/cloudberry_sphere_worldgen/${SEED}/${SEED}_rules.json`;
const CONFIGURE_TIMEOUT_MS = 180000;

const visible = (n) => !!n && !n.hidden && n.offsetParent !== null;
const app = () => gameIframe()?.contentWindow?.__cloudberryEmbed?.app ?? null;

/** The choice + remember toggle as found, to put back. */
function saved() {
    const s = controller().state();
    return { choice: s.choice, remember: s.remember };
}
async function putBack(was) {
    const c = controller();
    if (c.state().remember !== was.remember) await c.setRemember(was.remember);
    await c.setChoice(was.choice);
}

/**
 * The committed sphere preset's start region configured and playing in the panel, from `base`. A stored build's
 * page carries its stamp (`apccBuild=`): a page with THIS build's stamp is a page of this build, so its configure
 * counts whenever it came (re-loading the same rules into the same region configures nothing new — the folder row
 * after the URL row measured that). With no stamp (a URL/path build), a configure of this load is required.
 */
async function presetPlays(tc, base) {
    const stamp = controller().buildStamp();
    const before = app()?.configures ?? 0;
    const startSrc = gameIframe()?.src ?? null;
    await tc.loadRulesFromFile(PRESET_RULES);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    const a = await tc.pollForValue(() => {
        const f = gameIframe();
        if (!f || !f.src.startsWith(base)) return null;
        if (stamp && !f.src.includes(`apccBuild=${stamp}`)) return null;
        const x = app();
        if (!x || x.config?.regionId !== 'region_2_2' || !(x.playResult?.ok || x.refusal)) return null;
        if (!stamp && f.src === startSrc && (x.configures ?? 0) <= before) return null;
        return x;
    }, `region_2_2 configured in the Cloudberry panel from ${base}`, CONFIGURE_TIMEOUT_MS, 250);
    tc.reportCondition(a ? `region_2_2 configured and playing from ${base} (${a.refusal ?? `${a.playResult.pieces} pieces`})`
        : `region_2_2 configured in the Cloudberry panel from ${base}`, !!a && !a.refusal);
    return !!a && !a.refusal;
}

/** A NEW controller as a reload would make it (the session overrides gone first). */
async function afterReload() {
    for (const k of [SOURCE_KIND_KEY, SOURCE_URL_KEY, REMEMBER_KEY]) await settingsManager.clearOverride(k);
    const fresh = createBuildController({ settings: settingsManager, pageHref: () => document.baseURI });
    await fresh.load();
    return fresh.state();
}

// ── no build: the explicit state (the fast smoke row; needs no build) ──
async function noBuildState(tc) {
    const was = saved();
    try {
        const c = controller();
        await c.load();
        const zone = await panelMounted(tc);
        if (!zone) return tc.getOverallResult();
        await c.setChoice({ kind: 'none' });   // a session choice: a stored build (if any) is kept
        const s = await settled(tc, 'the panel settles on no build', 10000);
        tc.reportCondition('the source is none', s?.resolved?.kind === 'none');
        tc.reportCondition('the picker shows over the panel', visible(picker('picker')));
        tc.reportCondition('it says "No Cloudberry build loaded"', picker('title')?.textContent === 'No Cloudberry build loaded'
            && picker('bar-text')?.textContent === 'No Cloudberry build loaded');
        tc.reportCondition('the drop zone and the ZIP/folder buttons are there', visible(zone) && visible(picker('choose-zip')) && visible(picker('choose-folder')));
        tc.reportCondition('the how-to names build_wasm_zip.sh', /build_wasm_zip\.sh/.test(picker('howto')?.textContent ?? ''));
        tc.reportCondition('no game page is iframed', !gameIframe() && c.currentSite() === null);
        let msg = '';
        try { await c.requireSite(); } catch (err) { msg = err.message; }
        tc.reportCondition(`requireSite says so in words ("${msg.slice(0, 60)}…")`, msg.endsWith(NO_BUILD_MESSAGE));
        // Build-time generation needs the game: it must say so, not 404 or hang.
        const gen = cloudberryGenerator();
        let genMsg = '';
        const t0 = performance.now();
        try { await gen?.generate({}); } catch (err) { genMsg = err.message; }
        tc.reportCondition(`level generation refuses in words within a second (${Math.round(performance.now() - t0)} ms)`,
            !!gen && genMsg.includes('No Cloudberry build loaded') && performance.now() - t0 < 1000);
        tc.reportCondition('no generator frame was made', !document.getElementById('cloudberryGenerator'));
    } catch (err) {
        tc.reportCondition(`no-build row threw: ${err.message}`, false);
    } finally {
        await putBack(was);
    }
    return tc.getOverallResult();
}

// ── a dropped ZIP plays (served by the worker, same-origin, the page controlled) ──
async function dropZipPlays(tc) {
    const was = saved();
    try {
        const ok = await ensureCloudberryTestBuild(tc, { fresh: true });
        if (!ok) return tc.getOverallResult();
        const { play } = buildUrls(document.baseURI);
        tc.reportCondition('the panel plays the stored build under the worker\'s play/', controller().currentSite() === play);
        tc.reportCondition('the bar names the build', (picker('bar-text')?.textContent ?? '').includes(ok.build));
        tc.reportCondition('the picker closed', !visible(picker('picker')));
        if (!(await presetPlays(tc, play))) return tc.getOverallResult();
        tc.reportCondition('the game page is controlled by the build worker',
            !!gameIframe().contentWindow.navigator.serviceWorker?.controller);
    } catch (err) {
        tc.reportCondition(`drop row threw: ${err.message}`, false);
    } finally {
        await putBack(was);
    }
    return tc.getOverallResult();
}

// ── a reload keeps the stored build; remember ON keeps a URL choice, OFF does not ──
async function reloadRemembers(tc) {
    const was = saved();
    try {
        const ok = await ensureCloudberryTestBuild(tc);
        if (!ok) return tc.getOverallResult();
        const c = controller();
        let r = await afterReload();
        tc.reportCondition(`after a reload the stored build plays (${r.description})`, r.resolved.kind === 'stored' && r.meta?.build === ok.build);

        const site = new URL(testSiteUrl(), document.baseURI).href;
        await c.setRemember(false);
        tc.reportCondition('the URL option loads (remember off)', await c.loadUrl(site));
        r = await afterReload();
        tc.reportCondition('remember OFF: after a reload the URL choice is gone, the stored build plays', r.resolved.kind === 'stored');

        await c.setRemember(true);
        tc.reportCondition('the URL option loads (remember on)', await c.loadUrl(site));
        r = await afterReload();
        tc.reportCondition(`remember ON: after a reload the URL choice comes back (${r.resolved.base})`, r.resolved.kind === 'url' && r.resolved.base === site);
        tc.reportCondition('remember ON is saved, not a session override', (await settingsManager.getSettings())?.moduleSettings?.cloudberryDemo?.rememberSource === true);
    } catch (err) {
        tc.reportCondition(`reload row threw: ${err.message}`, false);
    } finally {
        await putBack({ choice: { kind: '' }, remember: false });
        await putBack(was);
    }
    return tc.getOverallResult();
}

// ── Forget → the drop zone comes back; drop again → it plays again ──
async function forgetShowsDropZone(tc) {
    const was = saved();
    try {
        if (!(await ensureCloudberryTestBuild(tc))) return tc.getOverallResult();
        const c = controller();
        tc.reportCondition('Forget is offered while a build is stored', !!picker('forget') && !picker('forget').hidden);
        picker('forget').click();
        const s = await settled(tc, 'Forget finishes', 20000);
        tc.reportCondition('the store is empty', (await readMeta()) === null && !s?.meta);
        tc.reportCondition('the drop zone is back ("No Cloudberry build loaded")',
            visible(picker('picker')) && visible(picker('dropzone')) && picker('title')?.textContent === 'No Cloudberry build loaded');
        tc.reportCondition('nothing is iframed', c.currentSite() === null);
        const again = await ensureCloudberryTestBuild(tc, { fresh: true });
        tc.reportCondition('a new drop stores it again', !!again);
    } catch (err) {
        tc.reportCondition(`forget row threw: ${err.message}`, false);
    } finally {
        await putBack(was);
    }
    return tc.getOverallResult();
}

// ── the URL option plays a served build where it is ──
async function urlLoadsServedBuild(tc) {
    const was = saved();
    try {
        if (!refuseWithoutBuild(tc)) return tc.getOverallResult();
        const c = controller();
        await c.load();
        if (!(await panelMounted(tc))) return tc.getOverallResult();
        const site = new URL(testSiteUrl(), document.baseURI).href;
        // Through the picker's own field and button.
        picker('url-input').value = site;
        picker('load-url').click();
        const s = await settled(tc, 'the URL loads', 30000);
        tc.reportCondition(`the URL option chose the served build (${s?.resolved?.kind} ${s?.resolved?.base}; ${s?.error || 'no error'})`,
            s?.resolved?.kind === 'url' && s.resolved.base === site && !s.error);
        await c.requireSite();
        await presetPlays(tc, site);
        // A URL with no build there is refused in words, and nothing changes.
        picker('url-input').value = './no-cloudberry-build-here/';
        picker('load-url').click();
        const bad = await settled(tc, 'the bad URL is refused', 30000);
        tc.reportCondition(`a URL with no build is refused in words ("${bad?.error}")`, /No Cloudberry build at/.test(bad?.error ?? '') && bad.resolved.base === site);
    } catch (err) {
        tc.reportCondition(`url row threw: ${err.message}`, false);
    } finally {
        await putBack(was);
    }
    return tc.getOverallResult();
}

// ── a picked folder plays (the files the folder picker gives, through the same store) ──
async function folderPlays(tc) {
    const was = saved();
    try {
        if (!refuseWithoutBuild(tc)) return tc.getOverallResult();
        const c = controller();
        await c.load();
        if (!(await panelMounted(tc))) return tc.getOverallResult();
        // `<input webkitdirectory>` cannot be filled by a script: the row makes the Files it gives
        // (`webkitRelativePath` = `<folder>/<path>`; here `relPath`, which the store reads first) from the ZIP.
        const entries = await readZip(await testZipFile());
        const files = [];
        for (const e of entries) {
            // eslint-disable-next-line no-await-in-loop
            const f = new File([await e.data()], e.name.split('/').pop());
            f.relPath = `cloudberry-site/${e.name}`;
            files.push(f);
        }
        tc.reportCondition(`the folder (${files.length} files) is stored`, await c.loadFolderFiles(files));
        const s = c.state();
        tc.reportCondition(`its record says folder (${s.meta?.sourceKind} ${s.meta?.sourceName})`, s.meta?.sourceKind === 'folder' && s.meta.sourceName === 'cloudberry-site');
        tc.reportCondition('the panel text says a folder is copied (re-pick after a rebuild)', /pick it again/.test(picker('howto')?.textContent ?? ''));
        await c.requireSite();
        await presetPlays(tc, buildUrls(document.baseURI).play);
    } catch (err) {
        tc.reportCondition(`folder row threw: ${err.message}`, false);
    } finally {
        // The next row stores the run's own ZIP again itself (ensureCloudberryTestBuild: the stored build is not it).
        await putBack(was);
    }
    return tc.getOverallResult();
}

// ── a changed worker takes over without an unregister; the stored build survives ──
async function workerUpdateKeepsBuild(tc) {
    const base = document.baseURI;
    try {
        const ok = await ensureCloudberryTestBuild(tc);
        if (!ok) return tc.getOverallResult();
        const version = `update-test-${Date.now()}`;
        const t0 = performance.now();
        const reg = await ensureWorker(base, { query: `v=${version}`, waitForNew: true, timeoutMs: 90000 });
        tc.reportCondition(`a NEW worker script (?v=${version}) is the active one, with no unregister `
            + `(${Math.round(performance.now() - t0)} ms)`, (reg.active?.scriptURL ?? '').includes(version));
        // The build is still served — by the new worker — to a page under play/.
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;';
        frame.src = `${buildUrls(base).play}build-info.json`;
        document.body.appendChild(frame);
        const text = await tc.pollForValue(() => {
            try { return frame.contentDocument?.body?.textContent?.includes('"build"') ? frame.contentDocument.body.textContent : null; } catch { return null; }
        }, 'play/build-info.json is served after the update', 20000, 200);
        frame.remove();
        let build = null;
        try { build = JSON.parse(text).build; } catch { build = null; }
        tc.reportCondition(`after the update the stored build is still served (build ${build})`, build === ok.build);
        tc.reportCondition('the meta record survived the update', (await readMeta())?.build === ok.build);
    } catch (err) {
        tc.reportCondition(`worker-update row threw: ${err.message}`, false);
    } finally {
        // The plain script back (what the panel registers).
        try {
            const reg = await ensureWorker(base, { waitForNew: true, timeoutMs: 90000 });
            tc.reportCondition('the plain worker script is back', !/[?&]v=/.test(reg.active?.scriptURL ?? ''));
        } catch (err) { tc.reportCondition(`the plain worker is back (${err.message})`, false); }
    }
    return tc.getOverallResult();
}

const ROWS = [
    ['cloudberry-no-build-state', 'Cloudberry: with no build, the panel shows the drop zone and every caller says "No Cloudberry build loaded"', noBuildState],
    ['cloudberry-drop-zip-plays', 'Cloudberry: a ZIP dropped on the panel is stored, served by the build worker, and plays', dropZipPlays],
    ['cloudberry-reload-remembers', 'Cloudberry: a reload keeps the stored build; "remember" keeps a URL choice, and only then', reloadRemembers],
    ['cloudberry-forget-shows-drop-zone', 'Cloudberry: Forget empties the store and brings the drop zone back', forgetShowsDropZone],
    ['cloudberry-url-loads-served-build', 'Cloudberry: the URL option plays a served build where it is; a URL with no build is refused in words', urlLoadsServedBuild],
    ['cloudberry-folder-plays', 'Cloudberry: a picked folder is copied into the store and plays', folderPlays],
    ['cloudberry-worker-update-keeps-build', 'Cloudberry: a changed build worker takes over without an unregister, and the stored build survives', workerUpdateKeepsBuild],
];
for (const [id, name, testFunction] of ROWS) {
    registerTest({ id, name, description: name, testFunction, category: CATEGORY, enabled: false });
}

