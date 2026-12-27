import { withInitialValues } from '../regionView/clickActions.js';

const sorted = (v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/**
 * Does a panel hold `config` and the first values of the actions registered now? Ask it anew at each poll, and the order does not
 * count: an action registered late (the Flash game's teleports) is added at the end of what the panel holds.
 */
export const holdsClickActions = (held, panelId, config) => !!held
    && JSON.stringify(sorted(held)) === JSON.stringify(sorted(withInitialValues(panelId, config).settings));
