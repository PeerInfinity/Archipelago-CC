/**
 * jtaPackAssembly — a content pack's layers → one jta-dataset document (the form of `datasets/vanilla.json`).
 * The registry entry's `documentAssembler` names it; `packStructure/packResolver.js` loads and calls it.
 *
 * Where each field comes from:
 *   structure  what exists: zones are places, tasks and prestige upgrades are tasks, perks are boons, items resources
 *   words      the names; `text` holds icons, plurals, tooltips, descriptions and the title (`<pack>:title`)
 *   numbers    everything priced per entry. What the format has no path for stands in `economy`: this game's own
 *              constants under their dataset names, and one entry's own number as `<structure id>.<name>`
 *   bindings   the engine's side: list places, task ids, order, skill roles, compiled behaviours, and which two
 *              resources are the run's energy and the prestige money (`money: "energy" | "spark"`)
 *   this file  what is no content: the document's header, and the engine's prestige layers
 *
 * A pack that says what this game cannot do is refused by name. Pure and DOM-free.
 */
import { ContentPackError } from '../contentPacks/contentPackError.js';
import { parseStructureId } from '../packStructure/packStructure.js';
import { PRESTIGE_LAYER_KEYS } from './datasetBehaviors.js';
import { stampDatasetIdentity } from './datasetValidator.js';

const GAME = 'jta';
/** The document's header. The fork's save version is the one the committed dataset was exported at. */
const HEADER = Object.freeze({ baseId: 'vanilla-fork-1.11', generator: 'export-vanilla-dataset.mjs', forkSaveVersion: 'Fork 1.11' });
/** The dataset's `economy` fields a numbers set states (`value_mode` is this form's own). */
const ECONOMY_FIELDS = Object.freeze([
    'base_task_cost', 'zone_cost_exponent', 'boss_cost_exponent', 'xp_base', 'xp_zone_mult', 'level_curve', 'zone_speedup_base',
]);

const fail = (m) => { throw new ContentPackError(`resolve ${GAME}: ${m}`); };

/** Assemble the document. `ctx` is the resolver's: `{ exists, structure, words, text, bindings, numbersOf }`. */
export function assembleJtaDataset({ exists, structure, words, text, bindings, numbersOf }) {
    const get = (key) => structure.get(key);
    const bound = (key) => bindings.of(GAME, key) ?? fail(`"${key}" has no ${GAME} binding`);
    const slotOf = (key) => bound(key).slot;

    // ── Words.
    const presenter = (key) => words.presenting(key) ?? fail(`no word names "${key}"`);
    const nameOf = (key) => presenter(key).name;
    const textOf = (key, slot) => {
        const id = presenter(key).text?.[slot];
        return id ? text.string(id) ?? fail(`"${key}" names the text "${id}", which the words do not hold`) : null;
    };

    // ── Numbers: per entry by path, and the economy, where every key has to be used.
    const number = (key, path) => numbersOf(parseStructureId(key).pack)?.value(key, path) ?? fail(`"${key}" has no number "${path}"`);
    const economy = Object.assign({}, ...exists.map((pack) => numbersOf(pack)?.economy));
    const unused = new Set(Object.keys(economy));
    const constant = (name) => {
        unused.delete(name);
        return economy[name] ?? fail(`the economy states no "${name}"`);
    };

    // ── Which entries are what.
    const resources = structure.ofKind('resource');
    const money = (which) => {
        const found = resources.filter((key) => bound(key).money === which);
        return found.length === 1 ? found[0] : fail(`exactly one resource is bound as money "${which}" (found ${found.length})`);
    };
    const energy = money('energy');
    const spark = money('spark');
    const items = resources.filter((key) => key !== energy && key !== spark);
    const skills = structure.ofKind('stat');
    const perks = structure.ofKind('boon');
    const tasks = structure.ofKind('task');
    const useTaskOf = new Map(tasks.filter((key) => get(key).tags?.includes('use')).map((key) => [get(key).requires[0][0].resource, key]));
    const upgrades = (roster) => tasks.filter((key) => bindings.of(GAME, key)?.roster === roster);

    /** The engine's list: every entry at its bound place, and a placeholder at a place no entry has. */
    const inSlots = (keys, make) => {
        const list = [];
        for (const key of keys) {
            const slot = slotOf(key);
            if (!Number.isInteger(slot) || slot < 0) fail(`"${key}" is bound to the place ${JSON.stringify(slot)}`);
            if (list[slot]) fail(`"${key}" is bound to place ${slot}, which another entry has`);
            list[slot] = make(key);
        }
        return Array.from(list, (entry) => entry ?? { placeholder: true });
    };
    const byBinding = (keys, orderOf) => keys.filter((key) => orderOf(bound(key)) !== undefined)
        .sort((a, b) => orderOf(bound(a)) - orderOf(bound(b)));

    const effectsOf = (key) => {
        const entry = get(key);
        const effects = [];
        for (const { part } of entry.modifies ?? []) {
            effects.push({ kind: 'skill_speed', skill: slotOf(part.replace(/^results\./, '')), add: number(key, `modifies.${part}`).add });
        }
        if (entry.kind === 'boon') {
            for (const { resource } of entry.results ?? []) {
                if (resource !== energy) fail(`"${key}" gives "${resource}": a perk gives energy only`);
                effects.push({ kind: 'starting_energy', flat: number(key, `results.${resource}`), scope: 'run' });
            }
        }
        for (const { kind, number: name, ...rest } of bound(key).native_effects ?? []) {
            effects.push({ kind, [name]: constant(`${key}.${name}`), ...rest });
        }
        if (useTaskOf.has(key)) effects.push({ kind: 'energy_on_consume', base_amount: number(useTaskOf.get(key), `results.${energy}`) });
        return effects;
    };

    const taskOf = (key) => {
        const { requires, results = [] } = get(key);
        const { id, type, hidden = false, layer = null } = bound(key);
        const used = requires[0].filter((m) => m.stat).map((m) => m.stat);
        const trained = results.filter((r) => r.stat).map((r) => r.stat);
        if (used.join() !== trained.join()) fail(`"${key}" uses [${used.join(', ')}] and trains [${trained.join(', ')}]: this game trains what a task uses`);
        const xp = [...new Set(used.map((stat) => number(key, `results.${stat}`)))];
        if (xp.length !== 1) fail(`"${key}" gives its skills different XP (${xp.join(', ')}): this game has one number per task`);
        const given = (form) => results.find((r) => r[form])?.[form];
        // A travel task opens the next place too; that is the zones' order, not a field.
        const opened = results.find((r) => r.opens && get(r.opens).kind === 'task')?.opens;
        const consumed = requires[0].find((m) => m.resource)?.resource;
        const place = (entry) => (entry ? slotOf(entry) : null);
        return {
            id, name: nameOf(key), type, skills: used.map(slotOf),
            cost_multiplier: number(key, 'time'), xp_mult: xp[0], max_reps: number(key, 'limit'),
            hidden_by_default: hidden, unlocks_task: opened ? bound(opened).id : null,
            perk: place(given('boon')), item: place(given('resource')), use_item: place(consumed), prestige_layer: layer, theme: null,
        };
    };
    const zones = byBinding(structure.ofKind('place'), (b) => b.zone).map((zone) => ({
        name: nameOf(zone), key: parseStructureId(zone).slug, theme: null,
        tasks: byBinding(tasks.filter((key) => get(key).place === zone), (b) => b.order).map(taskOf),
    }));

    const price = (key, field) => number(key, `requires.${spark}.${field}`);
    const withRole = (role) => byBinding(skills, (b) => b.roles?.[role]).map(slotOf);
    const common = (key) => ({ effects: effectsOf(key), behavior: bound(key).behavior ?? null, theme: null });

    const doc = {
        schema_version: 1,
        dataset_id: HEADER.baseId,
        provenance: { generator: HEADER.generator, fork_save_version: HEADER.forkSaveVersion, seed: null, params_hash: null },
        theme: { title: text.string(`${exists[0]}:title`) ?? fail(`the words hold no "${exists[0]}:title"`), setting: null, tone: [], namebanks: null },
        skills: inSlots(skills, (key) => ({
            name: nameOf(key), icon: textOf(key, 'icon'), xp_needed_mult: constant(`${key}.xp_needed_mult`), theme: null,
        })),
        zones,
        perks: inSlots(perks, (key) => ({ name: nameOf(key), icon: textOf(key, 'icon'), tooltip: textOf(key, 'tooltip'), ...common(key) })),
        items: inSlots(items, (key) => ({
            name: nameOf(key), name_plural: textOf(key, 'plural'), icon: textOf(key, 'icon'), tooltip: textOf(key, 'tooltip'), ...common(key),
        })),
        prestige: {
            layers: PRESTIGE_LAYER_KEYS.map((key) => ({ key, theme: null })),
            unlockables: inSlots(upgrades('unlockables'), (key) => ({
                name: nameOf(key), layer: bound(key).layer, cost: price(key, 'min'),
                description: textOf(key, 'description'), behavior: bound(key).behavior, theme: null,
            })),
            repeatables: inSlots(upgrades('repeatables'), (key) => ({
                name: nameOf(key), layer: bound(key).layer, initial_cost: price(key, 'min'), scaling_exponent: price(key, 'growth'),
                description: textOf(key, 'description'), behavior: bound(key).behavior, theme: null,
            })),
            spark_zone_origin: constant('spark_zone_origin'),
            sbtv_unlock_task_ids: upgrades('unlockables').flatMap((key) => (get(key).results ?? []).map((r) => bound(r.opens).id)),
        },
        roles: {
            ascension_skill: withRole('ascension_skill')[0],
            travel_skill: withRole('travel_skill')[0],
            attunement_skills: withRole('attunement_skills'),
            power_skills: withRole('power_skills'),
            spite_skills: withRole('spite_skills'),
        },
        economy: { ...Object.fromEntries(ECONOMY_FIELDS.map((field) => [field, constant(field)])), value_mode: 'zone_formula' },
        item_groups: { note_items: byBinding(items, (b) => b.note_item).map(slotOf) },
    };
    if (unused.size) fail(`the economy states what this game does not know: ${[...unused].join(', ')}`);
    return stampDatasetIdentity(doc, HEADER.baseId);
}
