/**
 * cloudberryDemo — host module for the Cloudberry Kingdom substrate (`cloudberry`).
 *
 * Like bounceDemo and noiz2saSubstrate, it rides flashSubstrate's machinery as shared CODE: the panel
 * class comes from the flash panel factory and the injected bridge is
 * flashSubstrate/bridge.js. What is Cloudberry's own is its identity (panel
 * component, load event, iframe id, playback event) and WHERE the game page lives:
 * a Cloudberry build the user gives the panel, never this repository (⚖ R18).
 *
 * The bridge is injected into the iframe, so the page must be SAME-ORIGIN. ⚖ the maintainer 2026-12-01: the
 * game is the build the USER gives the panel — nothing assumes a hosted site or a local copy, and
 * there is no automatic fallback to either. The panel's build picker (buildPicker.js) takes:
 *   - a dropped ZIP (the fork's scripts/build_wasm_zip.sh output) or its unzipped folder, stored in
 *     this browser's Cache Storage and served by this frontend's own service worker
 *     (zipBuild/sw.js, under ./modules/cloudberryDemo/zipBuild/play/) — the default when one is stored;
 *   - a URL: played where it is when same-origin, COPIED into the store when on another site;
 *   - a path on this server (e.g. ./external/cloudberry/, filled by scripts/setup/fetch-cloudberry-site.mjs);
 *   - an opt-in "remember the choice" toggle (settings), and "forget the stored build".
 * With nothing loaded the panel shows the drop zone and how to build one, and every caller (the
 * panel, build-time generation) gets "No Cloudberry build loaded" in words (buildController.js).
 * The page gets `?embed=1` (the game side of `__swfBridge`), the bridge's event
 * names, and `packs=` this frontend's own art library (the check-coin logo).
 *
 * ⛔ Nothing is fetched before the first Cloudberry region: until then the panel shows
 * `waiting.html` (the game is ~26 MB, and most worlds have no Cloudberry region). The
 * first `cloudberry:loadRegion` readies the chosen build (the service worker, for a stored one) and
 * swaps the iframe to the game page; procgenPlayer re-publishes the active region when its bridge
 * says appReady.
 */

import { createSubstrateIframePanelClass } from '../flashSubstrate/flashSubstratePanel.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { PlaybackProxy } from '../textAdventureSubstrateWrapper/playbackProxy.js';
import settingsManager from '../../app/core/settingsManager.js';
import {
    substrateRegistryEntry,
    setPlaybackProxy,
    CLOUDBERRY_PANEL_COMPONENT_TYPE,
    CLOUDBERRY_LOAD_REGION_EVENT,
    CLOUDBERRY_PLAYBACK_CONTROL_EVENT,
    CLOUDBERRY_IFRAME_ID,
} from './cloudberryLibrary.js';
import { installCloudberryGenerator, localStorageCloudberryStore } from './cloudberryGeneration.js';
import { createFrameGenerator } from './cloudberryGenFrame.js';
import { createHeldWalkTo } from './heldWalkTo.js';
import { describeCloudberryLevel } from './cloudberryStatus.js';

import { createBuildController } from './buildController.js';
import { createBuildPicker } from './buildPicker.js';
import { LEGACY_SITE_URL_KEY, REMEMBER_KEY, SOURCE_KIND_KEY, SOURCE_URL_KEY } from './cloudberrySource.js';

/** Re-resolve the iframe URL (the panel reloads only when it changed). */
const SITE_CHANGED_EVENT = 'cloudberry:siteChanged';

const baseHref = () => (typeof document !== 'undefined' ? document.baseURI : 'http://localhost/');
const abs = (rel) => new URL(rel, baseHref()).href;

let _active = false;        // a Cloudberry region has been entered
let _eventBus = null;

const _controller = createBuildController({
    settings: settingsManager,
    pageHref: baseHref,
    onSiteChanged: () => siteChanged(),
    log: (m) => console.log(`[cloudberryDemo] ${m}`),
});

/** The build controller (the in-app tests drive the picker through it and the DOM). */
export function cloudberryBuildController() { return _controller; }

/** The site the panel iframes now (an absolute URL ending in '/'), or null: no build loaded. */
export function cloudberrySiteUrl() {
    return _controller.currentSite();
}

function iframeSrc() {
    const site = _controller.currentSite();
    if (!_active || !site) {
        const w = new URLSearchParams({ iframeId: CLOUDBERRY_IFRAME_ID, loadRegionEvent: CLOUDBERRY_LOAD_REGION_EVENT });
        return `./modules/cloudberryDemo/waiting.html?${w}`;
    }
    const q = new URLSearchParams({
        embed: '1',
        iframeId: CLOUDBERRY_IFRAME_ID,
        loadRegionEvent: CLOUDBERRY_LOAD_REGION_EVENT,
        playbackControlEvent: CLOUDBERRY_PLAYBACK_CONTROL_EVENT,
        packs: abs('./packs/'),
    });
    // A new build stored at the same place (play/) must still reload the page.
    const stamp = _controller.buildStamp();
    if (stamp) q.set('apccBuild', stamp);
    return `${site}index.html?${q}`;
}

// The bot's walk while the game page is not up (the waiting page, or a site swap): heldWalkTo.js.
const _heldWalkTo = createHeldWalkTo();

/** The panel's iframe while it is the game page (not the waiting page). */
function gameFrames() {
    if (typeof document === 'undefined') return [];
    const id = `iframeId=${encodeURIComponent(CLOUDBERRY_IFRAME_ID)}`;
    return [...document.querySelectorAll('iframe')].filter((f) => {
        const src = f.getAttribute('src') ?? '';
        return src.includes(id) && src.includes('embed=1');
    });
}
const gamePageShowing = () => gameFrames().length > 0;

/** The panel's playback proxy: remembers a walkTo the game page cannot hear yet. */
class CloudberryPlaybackProxy extends PlaybackProxy {
    _send(method, args) {
        _heldWalkTo.sent(method, args);
        super._send(method, args);
    }

    /** A reason of its own beside the page's (its menu, a hidden tab): the player's own pause stays. A game still starting hears the last word. */
    standStill(on) {
        this._still = on;
        for (const { contentWindow: page } of gameFrames()) {
            const tell = () => page.__cloudberryEmbed?.pause?.('covered', this._still);
            if (page?.__cloudberryEmbed) tell();
            else page?.addEventListener('cloudberry-embed-ready', tell, { once: true });
        }
    }
}

function siteChanged() {
    _heldWalkTo.pageGone();
    _eventBus?.publish?.(SITE_CHANGED_EVENT, { site: cloudberrySiteUrl() }, 'cloudberryDemo');
}

/** The first Cloudberry region: ready the chosen build, then swap the waiting page for the game. */
function activate() {
    if (_active) return;
    _active = true;
    // No build: the picker is already showing the drop zone (requireSite says so in words).
    _controller.requireSite().catch((err) => console.warn(`[cloudberryDemo] ${err.message}`)).finally(siteChanged);
}

const CloudberryIframePanel = createSubstrateIframePanelClass({
    componentType: CLOUDBERRY_PANEL_COMPONENT_TYPE,
    title: 'Cloudberry Kingdom',
    iframeSrc,
    // Absolute: the game page lives outside this frontend's tree (its own site folder).
    bridgeSrc: abs('./modules/flashSubstrate/bridge.js'),
    moduleName: 'cloudberryDemo',
    reloadEvent: SITE_CHANGED_EVENT,
    // P7a: the Archipelago status strip above the game (flashSubstrate/statusStrip.js); the level's items are Cloudberry's.
    statusStrip: {
        loadRegionEvent: CLOUDBERRY_LOAD_REGION_EVENT,
        playbackControlEvent: CLOUDBERRY_PLAYBACK_CONTROL_EVENT,
        describeLevel: describeCloudberryLevel,
    },
});

/** The iframe panel + the build bar above it and the build picker over it (buildPicker.js). */
export class CloudberryDemoPanel extends CloudberryIframePanel {
    _initializeUI() {
        super._initializeUI();
        this._picker = createBuildPicker(_controller);
        this.rootElement.prepend(this._picker.bar);
        this.rootElement.appendChild(this._picker.overlay);
        _controller.load().catch((err) => console.warn(`[cloudberryDemo] ${err.message}`));
    }

    destroy() {
        this._picker?.destroy();
        this._picker = null;
        super.destroy();
    }
}

export const moduleInfo = {
    name: 'cloudberryDemo',
    title: 'Cloudberry Kingdom',
    componentType: CLOUDBERRY_PANEL_COMPONENT_TYPE,
    icon: '🫐',
    column: 3,
    category: 'Procgen Substrate Panels',
    description: 'Plays each region as a Cloudberry Kingdom level: collect its check coins, then leave by the end door.',
    requires: ['stateManager', 'iframeAdapter'],
};

export function register(registrationApi) {
    for (const href of ['modules/flashSubstrate/flashSubstrate.css', 'modules/cloudberryDemo/cloudberryDemo.css']) {
        if (typeof document === 'undefined' || document.querySelector(`link[href="${href}"]`)) continue;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
    }
    registrationApi.registerPanelComponent(CLOUDBERRY_PANEL_COMPONENT_TYPE, CloudberryDemoPanel);
    // The panel's path option, for the node instruments (scripts/procgen/cloudberrySite.mjs usePathInFrontend),
    // which play the on-disk copy (fetch-cloudberry-site.mjs) in either boot. Resolves { ok, error, site }.
    registrationApi.registerPublicFunction?.('cloudberryDemo', 'useBuildPath', async (p) => {
        const ok = await _controller.usePath(p);
        if (ok) await _controller.requireSite();
        return { ok, error: _controller.state().error, site: _controller.currentSite() };
    });
    registrationApi.registerDispatcherSender('user:locationCheck', 'bottom', 'first');
    registrationApi.registerDispatcherSender('user:regionMove', 'bottom', 'first');
    registrationApi.registerEventBusPublisher(CLOUDBERRY_LOAD_REGION_EVENT);
    registrationApi.registerEventBusPublisher(CLOUDBERRY_PLAYBACK_CONTROL_EVENT);
    registrationApi.registerEventBusPublisher(SITE_CHANGED_EVENT);
    registrationApi.registerEventBusPublisher('ui:activatePanel');
    registrationApi.registerEventBusSubscriberIntent(CLOUDBERRY_LOAD_REGION_EVENT);
    // The panel's status strip (flashSubstrate/statusStrip.js) listens to these as well.
    for (const ev of ['stateManager:snapshotUpdated', 'game:itemsReceived', 'substrate:botStatus', CLOUDBERRY_PLAYBACK_CONTROL_EVENT]) {
        registrationApi.registerEventBusSubscriberIntent(ev);
    }
    // The panel's build choice (buildController.js). The build itself is in Cache Storage, not here.
    registrationApi.registerSettingsSchema({
        type: 'object',
        properties: {
            sourceKind: {
                type: 'string',
                enum: ['', 'stored', 'url', 'path', 'none'],
                default: '',
                label: 'Cloudberry build source',
                description: 'Which build the Cloudberry panel plays: "stored" (the ZIP/folder you gave it), "url", "path" '
                    + '(on this server), "none"; empty = the stored build when there is one. Set by the panel\'s build '
                    + 'picker; saved only when "Remember this choice" is on.',
            },
            sourceUrl: {
                type: 'string',
                default: '',
                label: 'Cloudberry build URL or path',
                description: 'For the "url" and "path" sources: the build\'s folder, on this page\'s origin (the bridge is injected).',
            },
            rememberSource: {
                type: 'boolean',
                default: false,
                label: 'Remember the Cloudberry build choice',
                description: 'Keep the build source across reloads. A stored build is kept until forgotten either way.',
            },
        },
    });
    if (!substrateRegistry.has(substrateRegistryEntry.id)) {
        substrateRegistry.register(substrateRegistryEntry);
    }
}

export function initialize(_moduleId, _priorityIndex, initializationApi) {
    const eventBus = initializationApi.getEventBus();
    if (!eventBus) return;
    _eventBus = eventBus;

    _controller.load().catch((err) => console.warn(`[cloudberryDemo] ${err.message}`));
    const CHOICE_KEYS = new Set([SOURCE_KIND_KEY, SOURCE_URL_KEY, REMEMBER_KEY, LEGACY_SITE_URL_KEY, '*']);
    eventBus.subscribe('settings:changed', (data) => {
        if (CHOICE_KEYS.has(data?.key)) _controller.settingsChanged().catch(() => {});
    }, 'cloudberryDemo');

    // Its own held walk (heldWalkTo.js, below) re-sends on the GAME page's appReady only, so the base class's re-send is off:
    // the waiting page runs the bridge too, and two re-sends would send the walk twice.
    setPlaybackProxy(new CloudberryPlaybackProxy({
        eventBus, controlEvent: CLOUDBERRY_PLAYBACK_CONTROL_EVENT, resendWalkOnAppReady: false,
    }));
    // The game page's bridge is up: a walkTo sent before it (to the waiting page) goes again. procgenPlayer re-publishes
    // the region on the same appReady; the bridge holds a walkTo until its region is configured, so the order is free.
    eventBus.subscribe('iframe:appReady', (data) => {
        if (data?.iframeId !== CLOUDBERRY_IFRAME_ID || !gamePageShowing()) return;
        const walk = _heldWalkTo.pageReady();
        if (!walk) return;
        console.log(`[cloudberryDemo] the game page is up: sending the bot's walk again (${JSON.stringify(walk[0])})`);
        eventBus.publish(CLOUDBERRY_PLAYBACK_CONTROL_EVENT, { method: 'walkTo', args: walk }, 'cloudberryDemo');
    }, 'cloudberryDemo');

    // Build-time generation (P2b): the pipeline's Cloudberry levels come from a hidden
    // game page on the same site the panel plays, created on the first generation.
    let store = null;
    try { store = localStorageCloudberryStore(globalThis.localStorage); } catch { store = null; }
    installCloudberryGenerator(createFrameGenerator({
        // No build → NoCloudberryBuildError, in words ("No Cloudberry build loaded. Drop your build ZIP…").
        siteUrl: () => _controller.requireSite(),
        buildId: () => _controller.buildId(),
        hasBuild: () => _controller.state().resolved.kind !== 'none',
        packsUrl: abs('./packs/'),
        log: (m) => console.log(`[cloudberryDemo] ${m}`),
    }), { store });

    eventBus.subscribe(CLOUDBERRY_LOAD_REGION_EVENT, () => {
        activate();
        const isFocusLocked = initializationApi.getModuleFunction?.('loops', 'isFocusLocked');
        if (isFocusLocked?.(CLOUDBERRY_PANEL_COMPONENT_TYPE)) return;
        eventBus.publish('ui:activatePanel', { panelId: CLOUDBERRY_PANEL_COMPONENT_TYPE, ensure: false });
    }, 'cloudberryDemo');
}
