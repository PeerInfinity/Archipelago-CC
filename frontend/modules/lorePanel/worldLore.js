/**
 * lorePanel/worldLore — **WHICH THINGS A WORLD HAS, AND WHERE** (rules document → concept ids). DOM-free.
 *
 *   worldLore(rules, playerId) → { ids: Set, inRegion: Map(region → ids), items: Map(item name → id) }, or null: none
 *
 * It reads ids only, never a displayed name, so a content set that renames things changes nothing:
 *   · a character or thing: the room's `things[].concept`; the information it holds: `things[].info.concept`;
 *   · a gate: the `concept` of an obstacle that stands in the room. A room that lists no obstacles does not record what
 *     its gates are, so the generator's own function is asked (`candidatesFor`: the exit's rule and the world's concept
 *     list), for the exits that lead on, and only an answer of exactly one counts. The gate is in the room its exit leaves;
 *   · an item: the concept whose item this is, if the world's concept list names it.
 * ⛔ A maze room's `itemLib` names the sword whether one lies there or not: it is not read. ⛔ An item's name alone is no
 * proof: other games have a "Progressive Sword" too, with no concept list.
 */
import { candidatesFor } from '../procgenPipeline/conceptSelection.js';
import { RECORDED_CONCEPTS_KEY } from '../procgenPipeline/procgenPipelineEngine.js';
import { CONCEPTS, conceptOfItem } from '../procgenCore/concepts.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

const listOf = (v) => (Array.isArray(v) ? v : []);
const isId = (v) => typeof v === 'string' && v !== '';

function gatesOf(payload, exits, entry, offered) {
    if (Array.isArray(payload.obstacles)) return payload.obstacles.map((o) => payload.obstacleLib?.[o?.id]?.concept);
    return listOf(payload.exits).filter((e) => !e?.isBackExit).map((e) => {
        const rule = listOf(exits).find((x) => x?.name === e?.exitName)?.access_rule;
        const answers = rule && entry ? candidatesFor(rule, entry, { concepts: CONCEPTS, offered }) : [];
        return answers.length === 1 ? answers[0].concept : null;
    });
}

export function worldLore(rules, playerId) {
    const player = String(playerId);
    const offered = listOf(rules?.procgen_metadata?.[player]?.[RECORDED_CONCEPTS_KEY]);
    const inRegion = new Map();
    const items = new Map();
    const ids = new Set();
    for (const [region, sidecar] of Object.entries(rules?.preset_sidecars?.[player] ?? {})) {
        const payload = sidecar?.playable_payload;
        if (!payload) continue;
        const things = listOf(payload.things);
        const here = [...things.map((t) => t?.concept),
            ...gatesOf(payload, rules.regions?.[player]?.[region]?.exits, substrateRegistry.get(sidecar.substrate), offered)].filter(isId);
        if (here.length) inRegion.set(region, [...new Set(here)]);
        for (const id of [...here, ...things.map((t) => t?.info?.concept).filter(isId)]) ids.add(id);
    }
    for (const name of offered.length ? Object.keys(rules.items?.[player] ?? {}) : []) {
        const id = conceptOfItem(name, CONCEPTS);
        if (!offered.includes(id)) continue;
        items.set(name, id);
        ids.add(id);
    }
    return ids.size ? { ids, inRegion, items } : null;
}
