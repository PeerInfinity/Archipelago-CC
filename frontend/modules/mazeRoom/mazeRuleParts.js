/**
 * ⛓ lab-and-or-args (⚖ the maintainer 2026-12-24, option A): ONE SPELLING of And and Or in the maze lab.
 *
 * The shared evaluator reads the parts of an And or Or under `args.rules` or under `children`; most of the maze's own
 * readers (the item gates, the hand-rule check) know only `children`. So a rule is rewritten where the lab takes it in:
 * when one is committed (`mazeSetAdapter.setAccessRule`, `mazeHandRuleTool.withHandRule`), when the export takes in a
 * record (`mazeDerivedCopy.derivationViewOf`: a set's, and a world's maze part), and before a Full check saves its verdict.
 * ⛔ The export rewrites BEFORE it looks up a saved hand-rule verdict: that verdict's key holds the hash of the room.
 */

const holdsParts = (v) => (v.rule === 'And' || v.rule === 'Or') && Array.isArray(v.args?.rules);

/**
 * ⛓ `value` (a rule, a room, a whole set record: plain JSON) with every And and Or in it, at any depth, holding its parts
 * under `children`. The SAME object when nothing changes. `args.rules` wins over `children`, as in the evaluator; every
 * other rule kind keeps its `args`.
 */
export function partsAsChildren(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
        const out = value.map(partsAsChildren);
        return out.some((v, i) => v !== value[i]) ? out : value;
    }
    if (holdsParts(value)) {
        const { args: { rules, ...args }, children: _unread, ...rest } = value;
        return partsAsChildren({ ...rest, ...(Object.keys(args).length > 0 ? { args } : {}), children: rules });
    }
    const out = Object.entries(value).map(([k, v]) => [k, partsAsChildren(v)]);
    return out.some(([k, v]) => v !== value[k]) ? Object.fromEntries(out) : value;
}
