/**
 * AN-REC-5: The Closing Film, the second committed TYPED mystery world (`mystery.present: true`; ⚖ the maintainer 2026-12-04
 * "A new world, at least the size of The Noon Bell, and told with a modern voice", and 2026-12-05 "I agree with this
 * plan", which OKs its names). The pins are `fixtures/typedWorldPins.js`, as The Noon Bell's: the graph held to the
 * case's export at the pinned game field by field, the compile byte-identical, the other committed worlds untyped, and
 * the runtime's record of two loops. This file gives the world's two inputs.
 */
import { describeTypedWorld } from './fixtures/typedWorldPins.js';

describeTypedWorld({
    graphPath: 'frontend/modules/actionNodes/graphs/closing-film.json',
    // The one hand reading: the export's first time, and the hour it says.
    firstTimeRead: { id: 't.sat_one', label: 'Saturday, one in the afternoon', start: '13:00' },
    firstLoop: ['booth', 'office'],
});
