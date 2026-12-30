/**
 * TEST ONLY: one loop's walk WITHOUT the search's merge (`enumerateLoop`): the first plan found to a count vector keeps it,
 * however late it is. What the search must be better than. For graphs whose nodes are all in one region.
 *
 * @returns {Set<number>} the nodes some state performs
 */
import { loopStartState, perform, whyNot } from '../actionModel.js';

export function plainWalk(model, items = {}) {
    const states = [loopStartState(model, items)];
    const seen = new Set([`${states[0].counts}`]);
    const done = new Set();
    for (const s of states) {
        for (let i = 0; i < model.nodes.length; i += 1) {
            if (whyNot(model, s, i)) continue;
            const next = perform(model, s, i);
            if (seen.has(`${next.counts}`)) continue;
            seen.add(`${next.counts}`);
            states.push(next);
            done.add(i);
        }
    }
    return done;
}
