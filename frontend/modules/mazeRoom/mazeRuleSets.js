/** mazeRoom/mazeRuleSets — the smallest item sets that make a rule true, for the readers that compare rules by them. */
import { HAND_RULE_MAX_INVENTORIES } from './mazeHandRule.js';

/** The smallest item sets that make a readable rule true, as Maps; null past the check's own bound. */
export function smallestSets(rule) {
    const a = rule.args ?? {};
    const children = rule.children ?? [];
    switch (rule.rule) {
        case 'True_': return [new Map()];
        case 'False_': return [];
        case 'Has': return [new Map([[a.item_name, a.count ?? 1]])];
        case 'HasAll': return [new Map((a.item_names ?? []).map((n) => [n, 1]))];
        case 'HasAny': return (a.item_names ?? []).map((n) => new Map([[n, 1]]));
        case 'Or': {
            const out = [];
            for (const c of children) {
                const sets = smallestSets(c);
                if (!sets || out.length + sets.length > HAND_RULE_MAX_INVENTORIES) return null;
                out.push(...sets);
            }
            return out;
        }
        case 'And': {
            let out = [new Map()];
            for (const c of children) {
                const sets = smallestSets(c);
                if (!sets || out.length * sets.length > HAND_RULE_MAX_INVENTORIES) return null;
                out = out.flatMap((m) => sets.map((s) => {
                    const both = new Map(m);
                    for (const [n, k] of s) both.set(n, Math.max(both.get(n) ?? 0, k));
                    return both;
                }));
            }
            return out;
        }
        default: return null;
    }
}
