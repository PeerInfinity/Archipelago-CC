/**
 * actionNodes/panelSettings — the Action Nodes panel's settings schema. Its own module, so neither `index.js` nor
 * `actionNodesPanel.js` reads the other's bindings at evaluation time (the UI → index import cycle).
 *
 * The schema's `default` IS the default (the settings manager answers it for an unset key).
 */
export const SHOW_COMPLETED_BEFORE_KEY = 'moduleSettings.actionNodes.showCompletedBefore';

export const ACTION_NODES_SETTINGS_SCHEMA = Object.freeze({
    type: 'object',
    properties: Object.freeze({
        showCompletedBefore: Object.freeze({ type: 'boolean', default: true, label: 'Completed before' }),
    }),
});
