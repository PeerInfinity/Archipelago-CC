/**
 * The line that says another pack filled in (⚖ the maintainer 2026-12-19). When no room of the pack the plan drew for a
 * place suits it, a room of another ticked pack is used, and the node records that pack (`node.filledBy`, written by
 * the engine's `realiseOneSphereNode`). The line counts; it changes nothing.
 */
import { isLibrarySourceId } from './procgenPipelineEngine.js';
import { SPHERE_STEPS } from './sphereSteps.js';

/**
 * The packs whose number of rooms changed, in the order they were ticked.
 * @param {{substrate: string, filledBy?: string}[]} nodes the tree's nodes
 * @param {{id: string, name: string}[]} packs
 * @returns {{name: string, used: number, planned: number}[]} `planned`: how many places the plan gave the pack, which can
 *   be fewer than asked for: a world can have fewer places
 */
export function packCountChanges(nodes, packs) {
    const count = (id, of) => nodes.filter((n) => of(n) === id).length;
    return packs.map(({ id, name }) => ({
        name,
        used: count(id, (n) => n.filledBy ?? n.substrate),
        planned: count(id, (n) => n.substrate),
    })).filter(({ used, planned }) => used !== planned);
}

/** The line itself, or null when every pack has the number of rooms planned for it. Only the first pack spells out what the numbers are. */
export function fillInSentence(changes) {
    if (changes.length === 0) return null;
    const each = changes.map(({ name, used, planned }, i) => {
        if (i > 0) return `${name} ${used} instead of ${planned}`;
        return `${name} ${used} ${used === 1 ? 'room' : 'rooms'} instead of the planned ${planned}`;
    });
    return `Some rooms didn't fit, so other packs filled in: ${each.join(', ')}.`;
}

/** The line for a pipeline's state (`sphereSteps.js`); null until the world is finished. */
export function sphereFillInLine(env) {
    if (!env?.compile || !env.nodes || env.completed !== SPHERE_STEPS.length - 1) return null;
    const docs = env.config?.substrateConfig ?? {};
    const packs = Object.keys(env.config?.substrateQuotas ?? {}).filter(isLibrarySourceId)
        .map((id) => ({ id, name: docs[id]?.libraryDoc?.name ?? docs[id]?.libraryDoc?.library_id ?? id }));
    return fillInSentence(packCountChanges(env.nodes, packs));
}
