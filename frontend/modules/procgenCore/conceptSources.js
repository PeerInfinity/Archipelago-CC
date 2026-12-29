/**
 * procgenCore/conceptSources — **WHO WROTE THE MECHANIC CONCEPTS** (`concepts.js`): the same provenance block a content
 * pack's layer carries, read by the same `parseProvenance`.
 *
 * ⛔ A file of its own, because `concepts.js` is in the engine closure whose bytes are hashed (the derived-rule table and
 * the hand-rule stamps): a word about its authors there would make every recorded check stale. Nothing in that closure
 * may import this file.
 *
 * Keys: `concept:<id>` for a concept (its id and its relations), `concept:<id>/<instance id>` for one instance's name.
 * What a source rests on is in its `note`: the commit and its Co-Authored-By line. That line says the model took part,
 * not who chose each word. No approval of these words is recorded.
 */
import { parseProvenance, resolveSource } from '../contentPacks/provenance.js';

const CONCEPT_PROVENANCE = parseProvenance({
    sources: {
        table: { type: 'model', model: 'claude-opus-5-5', date: '2026-09-30',
            note: 'the concept table and its relations (2f738abf3e, cc0ff58d63; Co-Authored-By: Claude Opus 5.5)' },
        firstPair: { type: 'model', model: 'claude-opus-4-7', date: '2026-04-21',
            note: 'the first key and door, red (127a42f579; Co-Authored-By: Claude Opus 4.7)' },
        greenAndBlue: { type: 'model', model: 'claude-opus-4-7', date: '2026-04-22',
            note: 'the green and blue keys and doors (96f70867ad; Co-Authored-By: Claude Opus 4.7)' },
        laterColours: { type: 'model', model: 'claude-opus-4-7', date: '2026-04-30',
            note: 'the yellow, purple and orange keys and doors (6ae2c43 of the submodule shared; Co-Authored-By: Claude Opus 4.7)' },
    },
    default: 'table',
    groups: Object.fromEntries(['key', 'door'].flatMap((id) => Object.entries({
        red: 'firstPair', green: 'greenAndBlue', blue: 'greenAndBlue', yellow: 'laterColours', purple: 'laterColours', orange: 'laterColours',
    }).map(([colour, source]) => [`concept:${id}/${id}_${colour}`, source]))),
}, 'app', 'concepts');

/** The source of a concept of the table, or of one instance's name (`instanceId`). */
export function conceptSourceOf(conceptId, instanceId = null) {
    const key = `concept:${conceptId}${instanceId === null ? '' : `/${instanceId}`}`;
    return CONCEPT_PROVENANCE.sources[resolveSource(CONCEPT_PROVENANCE, key)];
}
