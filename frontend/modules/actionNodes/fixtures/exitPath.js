/**
 * actionNodes/fixtures/exitPath — **THE MOVES BETWEEN TWO REGIONS, FROM THE WORLD DATA** (AN-EXITS-1; was
 * travelUnits.js), for the pins and the in-app record rows: restated apart from the model so a check of the record
 * does not read the code it checks.
 *
 * The game's rule (engine/loop.js `pathBetween`; docs/case-format.md § Regions, finding 208): a move is an act of its
 * own, by one exit (`travel.exits`, one per direction); between two regions the path is the cheapest; of those the
 * fewest moves; of those the one whose exits come first in the list (the first that differs). No moves in the same
 * region, in a world without travel, or for a node with no region; null where there is no way.
 *
 * Pure: no registry, no DOM, no I/O (the browser rows import it too).
 * @param {{start: string, exits: {from: string, to: string, cost: number}[]}|undefined} travel
 * @param {string|undefined} from - the region the loop stands in
 * @param {string|undefined} to - the region of the act (undefined: a node with no region)
 * @returns {{from: string, to: string, cost: number, id: string}[]|null} the moves, each with its exit node's id
 */
export function exitPath(travel, from, to) {
    if (!travel || to === undefined || to === from) return [];
    const exits = travel.exits ?? [];
    const paths = [];
    const walk = (at, seen, ix) => {
        if (at === to) { paths.push(ix); return; }
        exits.forEach((x, i) => { if (x.from === at && !seen.includes(x.to)) walk(x.to, [...seen, x.to], [...ix, i]); });
    };
    walk(from, [from], []);
    if (!paths.length) return null;
    const cost = (ix) => ix.reduce((n, i) => n + exits[i].cost, 0);
    paths.sort((a, b) => cost(a) - cost(b) || a.length - b.length
        || (a.find((v, k) => v !== b[k]) ?? 0) - (b.find((v, k) => v !== a[k]) ?? 0));
    return paths[0].map((i) => ({ from: exits[i].from, to: exits[i].to, cost: exits[i].cost, id: `go_${exits[i].from}_${exits[i].to}` }));
}

/** The units the moves of `exitPath` take (0 where there are none). */
export function exitPathUnits(travel, from, to) {
    return (exitPath(travel, from, to) ?? []).reduce((n, m) => n + m.cost, 0);
}
