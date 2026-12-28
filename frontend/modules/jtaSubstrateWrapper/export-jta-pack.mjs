#!/usr/bin/env node
// Writes the content pack `frontend/packs/jta/` from the committed dataset `datasets/vanilla.json`: the original game's
// content, split into what exists (structure), the words (concepts, text), the numbers and the bindings.
// `jtaPackAssembly.js` is the way back, and the test beside it holds the two together byte for byte.
//
//   node frontend/modules/jtaSubstrateWrapper/export-jta-pack.mjs           # write
//   node frontend/modules/jtaSubstrateWrapper/export-jta-pack.mjs --check   # compare; exit 1 when a file differs
//
// The chain is: the fork's build → export-vanilla-dataset.mjs → vanilla.json → this script. The fork stays the source.
// No timestamps, so an unchanged dataset gives unchanged files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATASET = path.join(HERE, 'datasets', 'vanilla.json');
const PACK_ID = 'jta';
const PACK_DIR = path.join(HERE, '..', '..', 'packs', PACK_ID);

const LICENCE = 'Not open source. Used with the permission of Meneth, non-commercial only. See NOTICE.md.';
const CREDIT = 'Journey to Ascension is a game by Meneth, the original author of this content: https://meneth.github.io/journey-to-ascension/. '
    + 'No endorsement of this project or its uses by Meneth is implied.';
/** The fork's commit whose content tables equal vanilla.json (which was exported at an earlier save version). */
const FORK = Object.freeze({ repo: 'PeerInfinity/journey-to-ascension', commit: '52a57d31fee5f39721b4a426769c52e087c50142' });
const GAME_SOURCE = Object.freeze({
    type: 'game',
    name: 'Journey to Ascension',
    ...FORK,
    files: ['zones.ts', 'skills.ts', 'perks.ts', 'items.ts', 'prestige_upgrades.ts'],
    credit: CREDIT,
    licence: LICENCE,
    extracted_by: 'frontend/modules/jtaSubstrateWrapper/export-jta-pack.mjs --check',
});

const ENERGY = `${PACK_ID}:resource/energy`;
/** The prestige money. An item is called "Divine Spark" too, so this one has its own id. */
const SPARK = `${PACK_ID}:resource/spark-to-spend`;

const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const idOf = (kind, name) => `${PACK_ID}:${kind}/${slugOf(name)}`;

/** The dataset document → `{ structure, concepts, text, numbers: { economy, values }, bindings }`, each a table by id. */
export function splitDataset(doc) {
    const structure = {};
    const concepts = {};
    const text = {};
    const values = {};
    const bindings = {};
    const economy = { ...doc.economy, spark_zone_origin: doc.prestige.spark_zone_origin };
    delete economy.value_mode;   // the dataset's form, not a number

    const put = (table, key, value) => {
        if (key in table) throw new Error(`two entries of the dataset get the id "${key}"`);
        table[key] = value;
        return key;
    };
    const price = (id, valuePath, number) => { (values[id] ??= {})[valuePath] = number; };
    /** One thing: its structure entry, the word that presents it (with its other texts) and its binding. */
    const add = (id, { entry, name, texts = {}, binding }) => {
        put(structure, id, entry);
        const slots = {};
        for (const [slot, string] of Object.entries(texts)) if (string != null) slots[slot] = put(text, `${id}/${slot}`, string);
        const word = { kind: entry.kind, name, presents: id };
        if (Object.keys(slots).length) word.text = slots;
        put(concepts, id, word);
        put(bindings, id, binding);
    };

    put(text, `${PACK_ID}:title`, doc.theme.title);
    add(ENERGY, { entry: { kind: 'resource' }, name: 'Energy', binding: { money: 'energy' } });
    add(SPARK, { entry: { kind: 'resource' }, name: 'Divine Spark', binding: { money: 'spark' } });

    // Ids by place in the dataset's lists; a dead place (a placeholder) gets none.
    const idsOf = (list, kind) => list.map((e) => (e.placeholder ? null : idOf(kind, e.name)));
    const skillIds = idsOf(doc.skills, 'stat');
    const perkIds = idsOf(doc.perks, 'boon');
    const itemIds = idsOf(doc.items, 'resource');
    const placeIds = doc.zones.map((zone) => `${PACK_ID}:place/${zone.key}`);
    const taskIds = new Map(doc.zones.flatMap((zone) => zone.tasks).map((task) => [task.id, idOf('task', task.name)]));

    doc.skills.forEach((skill, slot) => {
        const id = skillIds[slot];
        if (!id) return;
        const roles = {};
        for (const [role, skills] of Object.entries(doc.roles)) {
            const at = [].concat(skills).indexOf(slot);
            if (at >= 0) roles[role] = at;
        }
        add(id, {
            entry: { kind: 'stat' }, name: skill.name, texts: { icon: skill.icon },
            binding: { slot, ...(Object.keys(roles).length ? { roles } : {}) },
        });
        economy[`${id}.xp_needed_mult`] = skill.xp_needed_mult;
    });

    /** A perk's or an item's effects: the shared forms go into structure and numbers, the rest into its binding. */
    const splitEffects = (id, effects, lasts) => {
        const modifies = [];
        const results = [];
        const native = [];
        for (const effect of effects) {
            if (effect.kind === 'skill_speed') {
                const part = `results.${skillIds[effect.skill]}`;
                modifies.push({ entry: '*', part, lasts });
                price(id, `modifies.${part}`, { add: effect.add });
            } else if (effect.kind === 'starting_energy' && 'flat' in effect) {
                results.push({ resource: ENERGY, sign: '+' });
                price(id, `results.${ENERGY}`, effect.flat);
            } else if (effect.kind === 'energy_on_consume') {
                const use = `${PACK_ID}:task/use-${id.split('/')[1]}`;
                put(structure, use, {
                    kind: 'task', time: ENERGY, requires: [[{ resource: id, consume: true }]],
                    results: [{ resource: ENERGY, sign: '+' }], limit: true, tags: ['use'],
                });
                price(use, `results.${ENERGY}`, effect.base_amount);
            } else {
                // No path of the format: the number goes into the economy as `<id>.<its name>`.
                const names = Object.keys(effect).filter((field) => typeof effect[field] === 'number');
                if (names.length !== 1) throw new Error(`"${id}": the effect ${JSON.stringify(effect)} has ${names.length} numbers, not one`);
                const [number] = names;
                const { kind, [number]: amount, ...rest } = effect;
                native.push({ kind, number, ...rest });
                economy[`${id}.${number}`] = amount;
            }
        }
        return {
            entry: { ...(modifies.length ? { modifies } : {}), ...(results.length ? { results } : {}) },
            binding: native.length ? { native_effects: native } : {},
        };
    };
    const behaviorOf = (thing) => (thing.behavior ? { behavior: thing.behavior } : {});

    doc.perks.forEach((perk, slot) => {
        const id = perkIds[slot];
        if (!id) return;
        const effects = splitEffects(id, perk.effects, 'always');
        add(id, {
            entry: { kind: 'boon', ...effects.entry }, name: perk.name, texts: { icon: perk.icon, tooltip: perk.tooltip },
            binding: { slot, ...behaviorOf(perk), ...effects.binding },
        });
    });
    doc.items.forEach((item, slot) => {
        const id = itemIds[slot];
        const effects = splitEffects(id, item.effects, 'loop');
        const note = doc.item_groups.note_items.indexOf(slot);
        add(id, {
            entry: { kind: 'resource', ...effects.entry }, name: item.name,
            texts: { plural: item.name_plural, icon: item.icon, tooltip: item.tooltip },
            binding: { slot, ...behaviorOf(item), ...effects.binding, ...(note >= 0 ? { note_item: note } : {}) },
        });
    });

    doc.zones.forEach((zone, at) => {
        add(placeIds[at], { entry: { kind: 'place' }, name: zone.name, binding: { zone: at } });
        zone.tasks.forEach((task, order) => {
            const id = taskIds.get(task.id);
            const skills = task.skills.map((skill) => ({ stat: skillIds[skill] }));
            const results = [...skills];
            if (task.item !== null) results.push({ resource: itemIds[task.item], sign: '+' });
            if (task.perk !== null) results.push({ boon: perkIds[task.perk], when: 'last' });
            if (task.unlocks_task !== null) results.push({ opens: taskIds.get(task.unlocks_task), when: 'last' });
            if (task.type === 'Travel' && placeIds[at + 1]) results.push({ opens: placeIds[at + 1], when: 'last' });
            const consumed = task.use_item === null ? [] : [{ resource: itemIds[task.use_item], consume: true }];
            add(id, {
                entry: {
                    kind: 'task', place: placeIds[at], time: ENERGY, requires: [[...skills, ...consumed]], results, limit: true,
                    ...(task.type === 'Normal' ? {} : { tags: [task.type.toLowerCase()] }),
                },
                name: task.name,
                binding: {
                    id: task.id, order, type: task.type, ...(task.hidden_by_default ? { hidden: true } : {}),
                    ...(task.prestige_layer === null ? {} : { layer: task.prestige_layer }),
                },
            });
            price(id, 'time', task.cost_multiplier);
            price(id, 'limit', task.max_reps);
            for (const { stat } of skills) price(id, `results.${stat}`, task.xp_mult);
        });
    });

    for (const roster of ['unlockables', 'repeatables']) {
        const once = roster === 'unlockables';
        doc.prestige[roster].forEach((upgrade, slot) => {
            const id = `${PACK_ID}:task/upgrade-${slugOf(upgrade.name)}`;
            const opens = upgrade.behavior === 'see_beyond_the_veil'
                ? doc.prestige.sbtv_unlock_task_ids.map((task) => ({ opens: taskIds.get(task), when: 'last' })) : [];
            add(id, {
                entry: {
                    kind: 'task', requires: [[{ resource: SPARK, consume: true }]], ...(opens.length ? { results: opens } : {}),
                    ...(once ? { limit: true } : {}), tags: ['upgrade'],
                },
                name: upgrade.name, texts: { description: upgrade.description },
                binding: { roster, slot, layer: upgrade.layer, behavior: upgrade.behavior },
            });
            if (once) price(id, 'limit', 1);
            price(id, `requires.${SPARK}.min`, once ? upgrade.cost : upgrade.initial_cost);
            if (!once) price(id, `requires.${SPARK}.growth`, upgrade.scaling_exponent);
        });
    }
    return { structure, concepts, text, numbers: { economy, values }, bindings };
}

/** A table with one row per entry: small diffs, and a file a person can search. */
const rows = (table) => `{\n${Object.entries(table).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n')}\n }`;

/** Every file of the pack, by its path under the pack's directory. */
export function buildPackFiles(doc) {
    const split = splitDataset(doc);
    const provenance = { sources: { game: GAME_SOURCE }, default: 'game' };
    // The use tasks are no tasks of the game: they are made from its energy items (a use of an item is a task). Their amounts are the game's.
    const withUses = {
        sources: { game: GAME_SOURCE, use: { type: 'derived', from: ['game'], by: 'S5@1' } }, default: 'game', groups: { [`${PACK_ID}:task/use-`]: 'use' },
    };
    const manifest = (source, body) => `{\n "schema_version": 1,\n "provenance": ${JSON.stringify(source, null, 1).replaceAll('\n', '\n ')},\n ${body}\n}\n`;
    const files = {
        'structure/manifest.json': manifest(withUses, `"entries": ${rows(split.structure)}`),
        'concepts/manifest.json': manifest(provenance, `"concepts": ${rows(split.concepts)}`),
        'text/manifest.json': manifest(provenance, `"strings": ${rows(split.text)}`),
        'numbers/manifest.json': manifest(provenance,
            `"sets": { "jta": { "exists": "${PACK_ID}",\n "economy": ${rows(split.numbers.economy)},\n "values": ${rows(split.numbers.values)} } }`),
        'bindings/manifest.json': manifest(provenance, `"bindings": { "jta": ${rows(split.bindings)} }`),
    };
    const layers = Object.fromEntries(Object.keys(files).map((file) => [path.posix.dirname(file), file]));
    files['pack.json'] = `${JSON.stringify({
        schema_version: 1,
        id: PACK_ID,
        title: 'Journey to Ascension, by Meneth: the original game\'s content',
        licence: LICENCE,
        credit: CREDIT,
        source: `${FORK.repo} at ${FORK.commit.slice(0, 7)}, through frontend/modules/jtaSubstrateWrapper/datasets/vanilla.json`,
        layers,
    }, null, 2)}\n`;
    return files;
}

/** The files of `dir` that differ from a fresh build of `doc`, one sentence each: changed, missing or stray. */
export function packDrift(doc, dir = PACK_DIR) {
    const files = buildPackFiles(doc);
    const onDisk = fs.existsSync(dir)
        ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
            .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')) : [];
    const problems = Object.keys(files).filter((file) => !onDisk.includes(file)).map((file) => `${file}: missing`);
    for (const file of onDisk.sort()) {
        if (!(file in files)) problems.push(`${file}: not a file of this pack`);
        else if (fs.readFileSync(path.join(dir, file), 'utf8') !== files[file]) problems.push(`${file}: differs`);
    }
    return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const doc = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
    if (process.argv.includes('--check')) {
        const problems = packDrift(doc);
        for (const problem of problems) console.error(`packs/${PACK_ID}/${problem}`);
        console.log(problems.length ? `--check FAILED: ${problems.length} file(s); run this script without --check` : `--check OK: packs/${PACK_ID} is what vanilla.json gives`);
        process.exitCode = problems.length ? 1 : 0;
    } else {
        for (const [file, content] of Object.entries(buildPackFiles(doc))) {
            fs.mkdirSync(path.dirname(path.join(PACK_DIR, file)), { recursive: true });
            fs.writeFileSync(path.join(PACK_DIR, file), content);
        }
        console.log(`wrote packs/${PACK_ID}: ${Object.keys(buildPackFiles(doc)).length} files`);
    }
}
