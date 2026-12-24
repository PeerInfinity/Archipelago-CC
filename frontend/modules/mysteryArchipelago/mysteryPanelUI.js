// The Mystery Game panel: the mystery clue game's page, framed for the loaded world.
//
// It is an iframe panel with one job. When the loaded world is a mystery case (its
// `slot_data.mystery` names the story), it frames the page for that case, under the iframe id
// `mystery`; the bridge in mysteryArchipelagoLogic.js then answers the page. For any other world
// it frames nothing and says so. It never takes a generic `iframe:loadUrl`: only its own world
// decides what it shows.

import { IframePanelUI } from '../iframePanel/iframePanelUI.js';
import settingsManager from '../../app/core/settingsManager.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import {
  activeRegionIdNow, caseRegionsNow, getModuleEventBus, mysteryFrameNumber, mysteryPageGone, onMysteryFrameAnew,
} from './index.js';
import { currentMysteryBlock } from './mysteryArchipelagoLogic.js';
import { MYSTERY_LOCKS } from './mysterySubstrateLibrary.js';
import { DEFAULT_PAGE_URL, PAGE_URL_SETTING, mysteryPageUrl } from './mysteryPage.js';

/** The id the page is framed under. One mystery page at a time. */
export const MYSTERY_IFRAME_NAME = 'mystery';

export class MysteryPanelUI extends IframePanelUI {
  constructor(container, componentState) {
    super(container, { ...componentState, iframeName: MYSTERY_IFRAME_NAME });
    // The iframe panel makes a new id from this name each time it replaces its frame.
    this.setCustomIframeName(MYSTERY_IFRAME_NAME);
    this.rootElement.classList.add('mystery-panel-container');
    this.rootElement.mysteryPanelUI = this;
    // Closing the panel reaches it only as its container's `destroy` (as exitUI.js listens): see `onUnmount`.
    container?.on?.('destroy', () => this.dispose());
    this.syncToWorld();
  }

  /** The iframe panel's own subscriptions are the generic load commands; this panel takes none. */
  setupEventSubscriptions() {
    const bus = getModuleEventBus();
    // `procgen:activeSubstrateChanged`: the player moved, or a generated world's regions are now known.
    for (const event of ['stateManager:rulesLoaded', 'settings:changed', 'procgen:activeSubstrateChanged']) {
      this.unsubscribeHandles.push(bus.subscribe(event, () => this.syncToWorld()));
    }
    this.unsubscribeHandles.push(onMysteryFrameAnew(() => this.syncToWorld()));
  }

  /** Frame the loaded world's case, or nothing when the world is not a mystery case. */
  async syncToWorld() {
    const turn = (this._syncTurn = (this._syncTurn ?? 0) + 1);
    const pageUrl = await settingsManager.getSetting(PAGE_URL_SETTING, DEFAULT_PAGE_URL);
    if (turn !== this._syncTurn || !this.rootElement) return; // a later call, or disposed, while waiting
    const activeRegionId = activeRegionIdNow();
    const block = currentMysteryBlock({
      staticData: stateManagerProxySingleton.getStaticData(), caseRegions: caseRegionsNow(), activeRegionId,
    });
    // Under the lock `everything` the case is shown only while the player is in its region.
    const shut = !!block && block.lock === MYSTERY_LOCKS.EVERYTHING && block.regionId !== activeRegionId;
    if (!block || shut) {
      if (this.currentUrl) this.unloadIframe();
      this.wantedUrl = null;
      this.showEmptyState(shut ? `This case is read in its office: ${block.regionId}.` : undefined);
      return;
    }
    const url = mysteryPageUrl(block, pageUrl || DEFAULT_PAGE_URL);
    // The same address again is another page all the same when a world was loaded (the same case again) or another
    // game is played on it (a room joined): the page starts in one game and stays in it.
    const frame = mysteryFrameNumber();
    if (url === this.wantedUrl && frame === this.wantedFrame) return;
    this.wantedUrl = url;
    this.wantedFrame = frame;
    this.loadIframe(url);
  }

  /** @param {string} [message] - why nothing is framed; absent: the loaded world holds no case. */
  showEmptyState(message) {
    const contentArea = this.rootElement?.querySelector('.iframe-content');
    if (!contentArea) return;
    contentArea.innerHTML = '<div class="empty-state" style="text-align: center; color: #888; font-style: italic;"></div>';
    const box = contentArea.firstElementChild;
    if (message) {
      box.textContent = message;
    } else {
      box.append('The loaded world is not a mystery case.', document.createElement('br'),
        'Load or connect to a mystery world and its case opens here.');
    }
  }

  /** Every page it drops (replaced, unframed, or with the panel): the bridge must not drive a page not there. */
  unloadIframe(isReplacement = false) {
    mysteryPageGone();
    return super.unloadIframe(isReplacement);
  }

  /**
   * IframePanelUI has no close hook, so its `dispose` never ran when the panel was closed: the frame stayed
   * registered with the iframe adapter and this panel's subscriptions stayed live, a panel opened after it
   * delivered every status of the page twice (measured), and the bridge still counted the closed page as there.
   * Measured too: the close arrives as the container's `destroy` (constructor), not as this `onUnmount`, which
   * is kept for a layout that calls it. Either runs `dispose` once.
   */
  onUnmount() {
    this.dispose();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    mysteryPageGone();
    this.wantedUrl = null;
    super.dispose();
    this.rootElement = null;
  }
}
