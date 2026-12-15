/**
 * AN-REC-3: The Noon Bell, the first committed TYPED mystery world (`mystery.present: true`; ⚖ the maintainer 2026-12-03 Q1
 * "Use noon-bell"). The pins are `fixtures/typedWorldPins.js` (shared with The Closing Film, AN-REC-5): the graph held
 * to the case's export at the pinned game field by field, the compile byte-identical, the other committed worlds
 * untyped, and the runtime's record of two loops. This file gives the world's two inputs.
 */
import { describeTypedWorld } from './fixtures/typedWorldPins.js';

describeTypedWorld({
    graphPath: 'frontend/modules/actionNodes/graphs/noon-bell.json',
    // The one hand reading: the export's first time, and the hour it says.
    firstTimeRead: { id: 't.sat_eight', label: 'Saturday, eight o\'clock', start: '08:00' },
    firstLoop: ['counting', 'lodge'],
});
