import { PresetUI, labOriginOf, loadLabVersion } from './presetUI.js';
import eventBus from '../../app/core/eventBus.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';

let _moduleEventBus = null;

export function getModuleEventBus() {
  if (_moduleEventBus) return _moduleEventBus;
  // Fallback wrapper before initialize() runs (e.g., GoldenLayout component creation)
  return {
    publish: (event, data) => eventBus.publish(event, data, 'presets'),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, 'presets'),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, 'presets'),
    publishAs: (event, data, source) => eventBus.publish(event, data, source),
    getAllPublishers: () => eventBus.getAllPublishers(),
    getAllSubscribers: () => eventBus.getAllSubscribers(),
    getAllPublishCounts: () => eventBus.getAllPublishCounts(),
  };
}

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('presetsModule', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[presetsModule] ${message}`, ...data);
  }
}

// --- Module Info ---
export const moduleInfo = {
  name: 'presets',
  title: 'Presets',
  componentType: 'presetsPanel',
  docs: 'docs/json/user/modules/presets.md',
  icon: '⚙️',
  column: 2, // Middle column
  category: 'Data and Configuration Panels',
  description: 'Pick a game and seed to load its rules, with test-result badges per seed, or load a rules file from disk.',
  storage: [
    { key: 'presetUI_toolbar', kind: STORAGE_KINDS.state, label: 'Presets toolbar filters' },
    { key: 'presetUI_view', kind: STORAGE_KINDS.state, label: 'Presets panel view' },
  ],
};

/**
 * Registration function for the Presets module.
 * Registers the panel component and declares event publishing intentions.
 * @param {object} registrationApi - API provided by the initialization script.
 */
export function register(registrationApi) {
  log('info', '[Presets Module] Registering...');

  // Register the panel component, providing the class constructor
  registrationApi.registerPanelComponent('presetsPanel', PresetUI);
  // ⛓ B7 — the Flash panel's "Play it" (an Edit ▸ close's version) loads through the Lab sets list's own Load
  registrationApi.registerPublicFunction(moduleInfo.name, 'loadLabVersion', loadLabVersion);
  // ⛓ F3 — which Lab sets version the loaded rules are (the Flash panel's Edit ▸ continues its lineage)
  registrationApi.registerPublicFunction(moduleInfo.name, 'labOriginOf', labOriginOf);

  // Declare events published by PresetUI on the EventBus
  registrationApi.registerEventBusPublisher('editor:loadJsonData');
  registrationApi.registerEventBusPublisher('files:jsonLoaded');
  registrationApi.registerEventBusPublisher('ui:notification');
  registrationApi.registerEventBusPublisher('rules:loaded');
  // Sphere log chart cells publish these to navigate the spoiler
  // checklist when clicked. activatePanel brings the checklist
  // forward; scrollToSphere is consumed by spoilerChecklistUI to
  // scrollIntoView the matching section.
  registrationApi.registerEventBusPublisher('ui:activatePanel');
  registrationApi.registerEventBusPublisher('spoilerChecklist:scrollToSphere');
  // playback:command publisher + the user:locationCheck /
  // user:regionMove dispatcher receivers that drove the embedded bot
  // moved to playbackBot/index.js when the bot got its own module
  // (Phase 1 of the playback-bot refactor).

  log('info', '[Presets Module] Registration complete.');
}

/**
 * Initialization function for the Presets module.
 * Currently minimal, could be expanded if PresetUI needed injected dependencies.
 * @param {string} moduleId - The unique ID for this module ('presets').
 * @param {number} priorityIndex - The loading priority index.
 * @param {object} initializationApi - API provided by the initialization script.
 */
export async function initialize(moduleId, priorityIndex, initializationApi) {
  log('info', 
    `[Presets Module] Initializing with priority ${priorityIndex}...`
  );

  _moduleEventBus = initializationApi.getEventBus();

  log('info', '[Presets Module] Initialization complete.');

  // No complex cleanup needed for now, return null or empty function
  return null;
}

// No postInitialize needed currently
// export async function postInitialize(initializationApi) { ... }
