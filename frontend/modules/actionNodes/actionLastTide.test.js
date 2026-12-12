/**
 * AN-REGIONS-2: The Last Tide, the third committed TYPED mystery world (`mystery.present: true`) and the first with
 * regions (⚖ the maintainer 2026-12-07 "Also host Last Tide" and "Two steps (Recommended)"; its names OK'd "Yes, use them
 * (Recommended)"). The pins are `fixtures/typedWorldPins.js`, as The Noon Bell's and The Closing Film's: the graph held
 * to the case's export at the pinned game field by field (its regions and travel too), the compile byte-identical, the
 * other committed worlds untyped, and the runtime's record of two loops, each act at its start unit with the way to
 * its region paid first. This file gives the world's two inputs.
 */
import { describeTypedWorld } from './fixtures/typedWorldPins.js';

describeTypedWorld({
    graphPath: 'frontend/modules/actionNodes/graphs/last-tide.json',
    // The one hand reading: the export's first time, and the hour it says.
    firstTimeRead: { id: 't.noon', label: 'Thursday, noon', start: '12:00' },
    // The first act on the quay (where the loop starts), the second in the upper town: a way paid between them.
    firstLoop: ['keybook', 'ask_secretary'],
});
