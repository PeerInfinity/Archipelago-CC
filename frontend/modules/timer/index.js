// frontend/modules/timer/index.js
import { TimerLogic } from './timerLogic.js';
import { stateManagerProxySingleton } from '../stateManager/index.js'; // For dependency injection


// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('timerModule', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[timerModule] ${message}`, ...data);
  }
}

export const moduleInfo = {
  name: 'timer',
  description: 'The multiplayer test\'s location checker: checks every reachable location at once, again and again. Headless.',
  requires: ['stateManager'],
};

let timerLogicInstance = null;
let dispatcher = null; // Stored from initializationApi
let moduleEventBus = null; // Stored from initializationApi

/**
 * Registration function for the Timer module.
 * @param {object} registrationApi - API provided by the initialization script.
 */
export function register(registrationApi) {
  log('info', `[Timer Module] Registering module: ${moduleInfo.name}`);

  // Register public functions for test access
  registrationApi.registerPublicFunction(
    moduleInfo.name,
    'getTimerLogic',
    () => timerLogicInstance
  );

  // Register events this module publishes
  registrationApi.registerEventBusPublisher('timer:started');
  registrationApi.registerEventBusPublisher('timer:stopped');
  registrationApi.registerEventBusPublisher('timer:progressUpdate');
  registrationApi.registerEventBusPublisher('ui:notification');

  // ADDED: Declare that this module sends 'user:locationCheck' via the dispatcher
  registrationApi.registerDispatcherSender('user:locationCheck', 'bottom', 'first');

  log('info', `[${moduleInfo.name} Module] Registration complete.`);
}

/**
 * Initialization function for the Timer module.
 * @param {string} moduleId - The unique ID for this module.
 * @param {number} priorityIndex - The loading priority index.
 * @param {object} initializationApi - API provided by the initialization script.
 */
export async function initialize(moduleId, priorityIndex, initializationApi) {
  log('info', 
    `[${moduleInfo.name} Module] Initializing with priority ${priorityIndex}... (ID: ${moduleId})`
  );

  dispatcher = initializationApi.getDispatcher();
  log('info', 
    '[Timer Module] dispatcher type from initializationApi:',
    typeof dispatcher,
    dispatcher
  );
  moduleEventBus = initializationApi.getEventBus();

  if (!dispatcher || !moduleEventBus) {
    log('error', 
      `[${moduleInfo.name} Module] Critical error: Dispatcher or EventBus not available.`
    );
    return () => {}; // Return an empty cleanup function
  }

  try {
    timerLogicInstance = new TimerLogic({
      stateManager: stateManagerProxySingleton,
      eventBus: moduleEventBus,
      dispatcher: dispatcher,
      moduleName: moduleInfo.name, // Pass module name for logging
    });

    if (
      timerLogicInstance &&
      typeof timerLogicInstance.initialize === 'function'
    ) {
      timerLogicInstance.initialize();
    } else {
      log('error', 
        `[${moduleInfo.name} Module] timerLogicInstance or its initialize method is problematic.`
      );
    }
  } catch (error) {
    log('error', 
      `[${moduleInfo.name} Module] Error during instantiation or initialization of TimerLogic:`,
      error
    );
  }

  log('info', `[${moduleInfo.name} Module] Initialization complete.`);

  return () => {
    log('info', `[${moduleInfo.name} Module] Cleaning up...`);
    if (
      timerLogicInstance &&
      typeof timerLogicInstance.dispose === 'function'
    ) {
      timerLogicInstance.dispose();
    }
    timerLogicInstance = null;
    dispatcher = null;
    moduleEventBus = null;
  };
}

// No postInitialize needed for this module currently.
// export async function postInitialize(initializationApi) {}
