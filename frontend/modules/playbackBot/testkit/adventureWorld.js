/**
 * Test kit — a HEADLESS plain world for the Playback Bot's direct play (no browser, no stateManager worker).
 *
 * The WORLD holds the placements: a check hands the bot the item placed there, as the real stateManager does. The
 * bot under test never sees this object's `placements` — it reads only `staticData` (names, exits, rules), the
 * snapshot (checked locations, inventory) and, for the discovery source, the discovery state.
 *
 * Rules are decided by `scripts/procgen/surveyRoute.js` `makeRuleHolds` (the offline evaluator the route tools use).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRuleHolds } from '../../../../scripts/procgen/surveyRoute.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const ADVENTURE_SEED_DIR = join(REPO, 'frontend', 'presets', 'adventure', 'AP_14089154938208861744');

/** The committed Adventure seed-1 rules.json (parsed fresh each call: callers may poison it). */
export function loadAdventureRules() {
    return JSON.parse(readFileSync(join(ADVENTURE_SEED_DIR, 'AP_14089154938208861744_rules.json'), 'utf8'));
}

/** The committed sphere log in `sphereState.getSphereData()`'s shape (state_update rows, player 1). */
export function loadAdventureSphereData() {
    const lines = readFileSync(join(ADVENTURE_SEED_DIR, 'AP_14089154938208861744_sphere_log.jsonl'), 'utf8')
        .split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return lines.filter((l) => l.type === 'state_update').map((l) => {
        const [s, f = '0'] = String(l.sphere_index).split('.');
        return { sphereIndex: Number(s), fractionalIndex: Number(f), locations: l.player_data?.['1']?.sphere_locations ?? [] };
    });
}

/**
 * A world over `rules` (player '1'). `placements` (location → item name) are taken from the rules BEFORE any
 * poisoning; `staticData` is built from the same rules: a Map of regions whose locations carry name, id, event and
 * access_rule — and NO item (the bot's view; `poisonItems` makes reading one throw).
 */
export function makePlainWorld(rules, { poisonItems = false } = {}) {
    const regionsDoc = rules.regions['1'];
    const placements = new Map();
    const regions = new Map();
    for (const [name, region] of Object.entries(regionsDoc)) {
        const locations = (region.locations ?? []).map((l) => {
            if (l.item?.name) placements.set(l.name, l.item.name);
            const view = { name: l.name, id: l.id, event: l.event === true, access_rule: l.access_rule };
            return poisonItems ? poisonProperty(view, 'item', `location "${l.name}"`) : view;
        });
        regions.set(name, { name, exits: (region.exits ?? []).map((e) => ({ ...e })), locations });
    }
    const ruleHolds = makeRuleHolds(rules);
    const world = {
        here: rules.start_regions?.['1']?.default?.[0] ?? 'Menu',
        checked: [],
        items: {},
        published: [],
        staticData: { regions },
        placements,
        ruleHolds: (rule) => ruleHolds(rule, world.items),
        locationOf(name) {
            for (const [region, r] of regions) if (r.locations.some((l) => l.name === name)) return region;
            return null;
        },
        /** The world's answer to a check: lands when the rule holds and the player stands in its region. */
        check(name, regionName) {
            const region = world.locationOf(name);
            if (!region || region !== world.here || regionName !== world.here) return false;
            if (world.checked.includes(name)) return false;
            const loc = regions.get(region).locations.find((l) => l.name === name);
            if (!world.ruleHolds(loc.access_rule)) return false;
            world.checked.push(name);
            const item = placements.get(name);
            if (item) world.items[item] = (world.items[item] ?? 0) + 1;
            return true;
        },
        /** The world's answer to a move: lands when the exit exists here and its rule holds. */
        move(sourceRegion, exitName, targetRegion) {
            if (sourceRegion !== world.here) return false;
            const exit = regions.get(world.here)?.exits.find((e) => e.name === exitName);
            if (!exit || exit.connected_region !== targetRegion || !world.ruleHolds(exit.access_rule)) return false;
            world.here = targetRegion;
            return true;
        },
        snapshot() {
            return { checkedLocations: world.checked.slice(), inventory: { ...world.items } };
        },
    };
    return world;
}

/** A copy of `obj` whose `prop` THROWS on read (the poison test's tripwire). Reads are counted on `obj.__reads`. */
export function poisonProperty(obj, prop, label) {
    const reads = { count: 0 };
    return new Proxy(obj, {
        get(target, key, receiver) {
            if (key === prop) {
                reads.count += 1;
                throw new Error(`POISON: ${label}.${String(prop)} was read`);
            }
            if (key === '__reads') return reads;
            return Reflect.get(target, key, receiver);
        },
        has(target, key) {
            if (key === prop) throw new Error(`POISON: ${label}.${String(prop)} was probed`);
            return Reflect.has(target, key);
        },
    });
}

/** A PathFinder stand-in for the sphere source: BFS over exits whose rule holds NOW (the bot's own pathfinding). */
export function makeBfsPathFinder(world) {
    return {
        findPathWithExits(from, to) {
            const prev = new Map([[from, null]]);
            const queue = [from];
            while (queue.length) {
                const u = queue.shift();
                if (u === to) break;
                for (const e of world.staticData.regions.get(u)?.exits ?? []) {
                    if (prev.has(e.connected_region) || !world.ruleHolds(e.access_rule)) continue;
                    prev.set(e.connected_region, { u, exit: e.name });
                    queue.push(e.connected_region);
                }
            }
            if (!prev.has(to)) return null;
            const steps = [];
            for (let r = to; r !== null; r = prev.get(r)?.u ?? null) {
                steps.unshift({ region: r, exitUsed: prev.get(r)?.exit ?? null });
            }
            return { steps, length: steps.length - 1 };
        },
    };
}
