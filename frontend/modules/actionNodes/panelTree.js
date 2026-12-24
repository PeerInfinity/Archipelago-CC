/**
 * actionNodes/panelTree — **THE TREE OF THE ACTION NODES PANEL**: which action stands under which, and what its line must
 * still say (⚖ the maintainer 2026-12-24, 11bdc014: "A: the tree"; 16b9e22d: "some way to show which actions unlock which
 * other actions").
 *
 *   - an action stands under the action that opens it (`after`); one the start opens stands at the top level;
 *   - opened by several: it stands ONCE, under the first of them in the world's file; its line says "also after …";
 *   - opened from another region: top level, "after …";
 *   - alternative ways in: "after A, or B", under the first way in that leads back to the top level, so that actions that
 *     only open each other are never lost and never listed twice;
 *   - kept back (`keptBack`: the case hides the `after`, or, in a world whose goal is a question, a need is not met): top
 *     level, no words;
 *   - an opener that shows as "???" is written "???"; one the Region Graph does not draw at all is not written.
 *
 * It says only what the Region Graph shows at that moment: a place under an opener, or an opener's name, is a line the
 * graph draws. What an action shuts is never said here.
 *
 * Pure: no registry, no DOM, no I/O.
 */

import { PLACEHOLDER_TEXT } from './nodeCard.js';

/**
 * @param {object} input
 * @param {Array<{id: string, region: number, after: string[][]}>} input.nodes  every action, in the file's order; `after`
 *   the alternative ways in, each the ids that must all be done
 * @param {string} input.start             the start's id (never listed)
 * @param {number|null} input.region       the region to list, or null for a world without regions (every action)
 * @param {(id: string) => 'shown'|'placeholder'|'hidden'} input.visibility
 * @param {(id: string) => boolean} input.keptBack
 * @returns {Array<{id: string, depth: number, under: string|null, ways: string[][]}>} in display order; `ways` the ways in
 *   that may be said (without the start), empty when nothing may or need be
 */
export function actionTree({ nodes, start, region = null, visibility, keptBack }) {
    const order = new Map(nodes.map((n, i) => [n.id, i]));
    const listed = nodes.filter((n) => n.id !== start && (region === null || n.region === region) && visibility(n.id) !== 'hidden');
    const here = new Set(listed.map((n) => n.id));
    const ways = new Map();
    const openers = new Map(); // id → the listed actions that open it, in the file's order
    for (const n of listed) {
        const sets = keptBack(n.id) ? [] : n.after.map((set) => set.filter((a) => a !== start));
        const said = sets.some((set) => !set.length) ? [] : sets; // the start alone opens it
        ways.set(n.id, said.map((set) => set.filter((a) => visibility(a) !== 'hidden')).filter((set) => set.length));
        openers.set(n.id, [...new Set(said.flat())].filter((a) => here.has(a) && a !== n.id).sort((a, b) => order.get(a) - order.get(b)));
    }
    // An opener is taken only when it leads back to the top level without passing through the action itself.
    const parent = new Map();
    const leadsUp = (id, seen) => {
        if (seen.has(id)) return false;
        seen.add(id);
        const up = parent.has(id) ? [parent.get(id)] : openers.get(id);
        return parent.get(id) === null || !up.length || up.some((a) => leadsUp(a, seen));
    };
    for (const n of listed) parent.set(n.id, openers.get(n.id).find((a) => leadsUp(a, new Set([n.id]))) ?? null);

    const out = [];
    const walk = (under, depth) => {
        for (const n of listed) {
            if (parent.get(n.id) !== under) continue;
            out.push({ id: n.id, depth, under, ways: ways.get(n.id) });
            walk(n.id, depth + 1);
        }
    };
    walk(null, 0);
    return out;
}

const waysText = (ways, nameOf) => ways.map((set) => set.map(nameOf).join(' and ')).join(', or ');

/**
 * What a line says beside its place in the tree, or null when the place says it all: "also after B" (it stands under one of
 * several), "after A" (opened from another region), "after A and B, or C" (alternative ways in).
 */
export function lineWords({ under, ways }, nameOf) {
    if (!ways.length) return null;
    if (ways.length > 1) return `after ${waysText(ways, nameOf)}`;
    const rest = ways[0].filter((a) => a !== under);
    if (!rest.length) return null;
    return `${under === null ? '' : 'also '}after ${waysText([rest], nameOf)}`;
}

/** The same in the opened line, always whole: "after Wander", or null. */
export function openedWords({ ways }, nameOf) {
    return ways.length ? `after ${waysText(ways, nameOf)}` : null;
}

/** An opener's name as the player may read it. */
export const openerName = (visibility, nameOf) => (id) => (visibility(id) === 'shown' ? nameOf(id) : PLACEHOLDER_TEXT);
