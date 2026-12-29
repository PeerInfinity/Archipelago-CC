/**
 * jtaContentSet — the world's content set (`params.content`) → this game's document, and what the player is told about it.
 * The registry entry's `contentDocument` and `contentNotes` load this file; `procgenPipeline/worldContent.js` calls them.
 *
 * A set presents entries of the pack `jta` under other names. Its `pack.json` may name the last place it has words for
 * (`ends_after`): the document ends there. The document is what a world carries as `jta_dataset`. The numbers stay the
 * original's unless the world names the set under `numbers` too; then the set's own ones win. Only the shuffled spiral with zone locations takes a document from the pipeline, so only there is one made.
 */
import { ContentPackError } from '../contentPacks/contentPackError.js';
import { loadPackStack } from '../contentPacks/contentPacks.js';
import { parseStructureId } from '../packStructure/packStructure.js';
import { resolveContent } from '../packStructure/packResolver.js';
import { stampDatasetIdentity } from './datasetValidator.js';
import { DEFAULT_JTA_PROCGEN_PARAMS } from './jtaProcgenParams.js';

const GAME = 'jta';
const LAYOUT = 'shuffledSpiral';

const fail = (m) => { throw new ContentPackError(m); };
const zoneLocationsOn = (params) => (params?.jtaZoneLocations ?? DEFAULT_JTA_PROCGEN_PARAMS.jtaZoneLocations) !== false;

/** The chosen packs that present something of this game, in stack order. */
async function setsOfThisGame(content, io) {
    if (!content.length) return [];
    const loaded = await loadPackStack(content, { ...io, only: ['concepts'] });
    return loaded.filter((p) => Object.values(p.layers.concepts?.concepts ?? {})
        .some((c) => typeof c.presents === 'string' && c.presents.startsWith(`${GAME}:`)));
}

/** The document ends after the place `endsAfter`; what a later zone held is gone, and nothing points at it. */
function cutAfter(doc, endsAfter, pack) {
    const id = parseStructureId(endsAfter);
    const last = id?.pack === GAME && id.kind === 'place' ? doc.zones.findIndex((z) => z.key === id.slug) : -1;
    if (last < 0) fail(`"${pack}": ends_after names ${JSON.stringify(endsAfter)}, which is no zone of the game`);
    const zones = doc.zones.slice(0, last + 1);
    const present = new Set(zones.flatMap((z) => z.tasks.map((t) => t.id)));
    const { prestige } = doc;
    return {
        ...doc, zones,
        prestige: { ...prestige, sbtv_unlock_task_ids: prestige.sbtv_unlock_task_ids.filter((task) => present.has(task)) },
    };
}

async function documentOf(sets, content, numbers, io) {
    const own = numbers.filter((id) => sets.some((p) => p.id === id));
    const { document } = await resolveContent(GAME, { exists: [GAME], content, numbers: own }, io);
    const ending = sets.findLast((p) => p.pack.ends_after !== undefined);
    const doc = ending ? cutAfter(document, ending.pack.ends_after, ending.id) : document;
    return stampDatasetIdentity(doc, sets.map((p) => p.id).join('-'));
}

/** The world's document under its content set, or null when the set has nothing for this game or the world can't take one. */
export async function jtaContentDocument({ content = [], mode, params } = {}, io) {
    if (mode !== LAYOUT || !zoneLocationsOn(params)) return null;
    const sets = await setsOfThisGame(content, io);
    return sets.length ? documentOf(sets, content, params?.numbers ?? [], io) : null;
}

/** The sentences under the Content set row: where the set has no effect, or ends early. `count` = the world's zones. */
export async function jtaContentNotes({ content = [], mode, params, count = 0 } = {}, io) {
    const sets = await setsOfThisGame(content, io);
    if (!sets.length) return [];
    const name = sets.at(-1).pack.title.split(':')[0];
    if (mode !== LAYOUT) {
        return [`${name} works only with the Shuffled spiral layout. In this one, Journey to Ascension keeps its original names.`];
    }
    if (!zoneLocationsOn(params)) {
        return [`${name} needs Zone locations. Without them, Journey to Ascension keeps its original names.`];
    }
    const { length } = (await documentOf(sets, content, [], io)).zones;
    if (!(count > 0 && count < length)) return [];
    return [`${name} ends in zone ${length}. This world has ${count} Journey to Ascension zone${count === 1 ? '' : 's'}, so it ends earlier.`];
}
