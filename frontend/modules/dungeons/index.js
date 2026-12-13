import { DungeonUI } from './dungeonUI.js';
import eventBus, { subscribeWithReplay } from '../../app/core/eventBus.js';
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import { getPanelOpener, whenPanelsCanOpen } from '../../app/core/panelOpener.js';
import { isSmallPreset } from '../../app/layout/layoutPresetChoice.js';
import { createDungeonsTabFollower } from './dungeonsTabFollower.js';

// Helper function for logging
function log(level, message, ...data) {
  if (window.logger) {
    window.logger[level]('DungeonsModule', message, ...data);
  } else {
    console.log(`[DungeonsModule] ${message}`, ...data);
  }
}

// --- Module Info ---
export const moduleInfo = {
  name: 'dungeons',
  title: 'Dungeons',
  componentType: 'dungeonsPanel',
  docs: 'docs/json/user/modules/dungeons.md',
  icon: '🏰',
  column: 3, // Right column
  category: 'Tracker Panels',
  description: 'Each dungeon\'s regions and boss defeat rules, colored by the items you have; click a region to jump to it.',
  requires: ['stateManager', 'commonUI'],
};

class DungeonsModule {
  constructor() {
    this.ui = null;
    log('info', 'Dungeons module instance created.');
  }

  register(registrationApi) {
    registrationApi.registerPanelComponent(
      'dungeonsPanel',
      DungeonUI // Pass the class constructor itself
    );

    // Register EventBus subscriber intentions
    registrationApi.registerEventBusSubscriberIntent('ui:navigateToDungeon');
    registrationApi.registerEventBusSubscriberIntent(
      'stateManager:snapshotUpdated'
    );
    registrationApi.registerEventBusSubscriberIntent('stateManager:ready');
    registrationApi.registerEventBusSubscriberIntent(
      'stateManager:rulesLoaded'
    );
    registrationApi.registerEventBusSubscriberIntent('settings:changed');

    log('info', 'DungeonUI panel component registered.');
  }

  initialize(initializationApi) {
    log('info', 'Dungeons module initialized.');
    // No complex initialization needed for this module at this time
  }
}

const dungeonsModule = new DungeonsModule();

let _moduleEventBus = null;

export function getModuleEventBus() {
  if (_moduleEventBus) return _moduleEventBus;
  // Fallback wrapper before initialize() runs (e.g., GoldenLayout component creation)
  return {
    publish: (event, data) => eventBus.publish(event, data, 'dungeons'),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, 'dungeons'),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, 'dungeons'),
    publishAs: (event, data, source) => eventBus.publish(event, data, source),
    getAllPublishers: () => eventBus.getAllPublishers(),
    getAllSubscribers: () => eventBus.getAllSubscribers(),
    getAllPublishCounts: () => eventBus.getAllPublishCounts(),
  };
}

export function register(registrationApi) {
  dungeonsModule.register(registrationApi);
}

// The Dungeons tab follows the loaded world: open on a world with dungeons, closed on one without, on a small
// preset only (dungeonsTabFollower.js; ⚖ the maintainer 2026-12-13).
export const dungeonsTabFollower = createDungeonsTabFollower({
  getOpener: () => getPanelOpener(),
  getStaticData: () => stateManager.getStaticData?.() ?? null,
  isActive: () => typeof window !== 'undefined' && isSmallPreset(window.G_layoutPresetChoice?.id),
});

export function initialize(moduleId, priorityIndex, initializationApi) {
  _moduleEventBus = initializationApi.getEventBus();
  dungeonsModule.initialize(initializationApi);
  const bus = _moduleEventBus;
  subscribeWithReplay(bus, 'stateManager:rulesLoaded', () => {
    whenPanelsCanOpen(() => {
      dungeonsTabFollower.onRulesLoaded().then((action) => {
        log('info', `Rules loaded: Dungeons tab ${action}.`);
      }, (error) => log('warn', 'Could not open or close the Dungeons tab:', error));
    }, (handler) => subscribeWithReplay(bus, 'app:readyForUiDataLoad', handler));
  });
}
